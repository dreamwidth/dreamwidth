# t/notificationinbox-delete-all-batch.t
#
# LJ::NotificationInbox::delete_all deletes every item in a folder except the
# bookmarked ones. Check that it deletes them in batches and expires the inbox
# caches once per batch, and that the items, the unread count, the folder
# counts and the database all agree afterwards.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw( temp_user );
use LJ::NotificationInbox;
use LJ::NotificationItem;
use LJ::Event::AddedToCircle;
use LJ::Event::Birthday;
use LJ::Event::UserMessageRecvd;

@LJ::MEMCACHE_SERVERS = ("fake");
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

# count the queue DELETEs, the qids they cover and the inbox cache deletes
my ( $deletes, $deleted_qids, $cache_deletes ) = ( 0, 0, 0 );
my $fail_delete;    # make this DELETE fail
my $fail_mode = 'error';    # by returning a database error, or 'die'
{
    no warnings 'redefine';
    my $orig_do = \&DBI::db::do;
    *DBI::db::do = sub {
        my ( $dbh, $sql, $attr, @bind ) = @_;
        if ( $sql =~ m{^DELETE (?:/\*[^*]*\*/ )?FROM notifyqueue } ) {
            $deletes++;
            if ( $fail_delete && $deletes == $fail_delete ) {
                die "test exception\n" if $fail_mode eq 'die';
                $dbh->set_err( 1, 'test failure' );
                return undef;
            }
            $deleted_qids += @bind - 1;    # userid, then the qids
        }
        return $orig_do->(@_);
    };
    my $orig_delete = \&LJ::MemCache::delete;
    *LJ::MemCache::delete = sub {
        $cache_deletes++ if ref $_[0] eq 'ARRAY' && $_[0]->[1] =~ /^inbox:(?:newct:)?\d+$/;
        return $orig_delete->(@_);
    };
}

sub delete_all {
    my ( $u, $view ) = @_;
    ( $deletes, $deleted_qids, $cache_deletes ) = ( 0, 0, 0 );
    my @ret = $u->notification_inbox->delete_all($view);
    return ( { deletes => $deletes, qids => $deleted_qids, cache_deletes => $cache_deletes },
        [ map { $_->{qid} } @ret ] );
}

my $u     = temp_user();
my $other = temp_user();

# Insert the items directly: enqueue would take a few queries for each.
my $qid = 0;

sub add_items {
    my ( $class, $state, $n ) = @_;
    my $etypeid = $class->etypeid;
    my @rows    = map {
        ++$qid;
        [ $u->id, $qid, $other->id, $etypeid, $qid, 0, $state, time() - 100_000 + $qid ]
    } 1 .. $n;
    $u->do(
        'INSERT INTO notifyqueue (userid, qid, journalid, etypeid, arg1, arg2, state, createtime) '
            . 'VALUES '
            . join( ',', ('(?,?,?,?,?,?,?,?)') x @rows ),
        undef,
        map { @$_ } @rows
    );
    die $u->errstr if $u->err;
    $u->notification_inbox->expire_cache;
    return ( $qid - $n + 1 .. $qid );
}

my @circle   = add_items( 'LJ::Event::AddedToCircle',    'N', 1001 );
my @birthday = add_items( 'LJ::Event::Birthday',         'N', 1 );
my @messages = add_items( 'LJ::Event::UserMessageRecvd', 'N', 2 );

my $bookmarked = $circle[10];
ok( $u->notification_inbox->add_bookmark($bookmarked), 'bookmark one circle item' );

my $db_qids = sub {
    return $u->selectcol_arrayref( "SELECT qid FROM notifyqueue WHERE userid=? ORDER BY qid",
        undef, $u->id );
};

# start each step as a new request with the inbox and unread count cached
sub new_request {
    LJ::start_request();
    $u = LJ::load_userid( $u->id );
    $u->notification_inbox->items;
    $u->notification_inbox->unread_count;
}

new_request();
is( $u->notification_inbox->unread_count, 1004, 'all items are unread' );

# The circle folder lists AddedToCircle and Birthday items twice: as circle
# items and again as encircled or birthday items. delete_all returns both
# copies.
my @circle_deleted = ( ( grep { $_ != $bookmarked } @circle, @circle ), @birthday, @birthday );
my ( $counts, $returned ) = delete_all( $u, 'circle' );
is_deeply(
    $counts,
    { deletes => 3, qids => 1001, cache_deletes => 6 },
    'circle folder: 1001 items deleted in 3 DELETEs with one cache expiry each'
);
is_deeply(
    [ sort { $a <=> $b } @$returned ],
    [ sort { $a <=> $b } @circle_deleted ],
    'returns the qids of the deleted folder items'
);

my $inbox = $u->notification_inbox;
is( $inbox->unread_count,              3, 'unread count is the messages and bookmark' );
is( $inbox->circle_event_count,        1, 'circle folder counts the bookmarked item' );
is( $inbox->usermsg_recvd_event_count, 2, 'message folder count is unchanged' );
is_deeply(
    [ sort { $a <=> $b } map { $_->qid } $inbox->items ],
    [ $bookmarked, @messages ],
    'inbox lists the bookmark and the messages'
);
is_deeply( $db_qids->(), [ $bookmarked, @messages ], 'database agrees' );
is(
    scalar( grep { !%$_ } map { LJ::NotificationItem->new( $u, $_ ) } @circle_deleted ),
    scalar @circle_deleted,
    'deleted item objects are emptied'
);

new_request();
$inbox = $u->notification_inbox;
is( $inbox->unread_count, 3, 'next request still counts 3 unread' );
is_deeply(
    [ sort { $a <=> $b } map { $_->qid } $inbox->items ],
    [ $bookmarked, @messages ],
    'next request lists the same items'
);

( $counts, $returned ) = delete_all( $u, 'all' );
is_deeply(
    $counts,
    { deletes => 1, qids => 2, cache_deletes => 2 },
    'all folders: the 2 messages deleted in one DELETE, bookmark kept'
);
is_deeply( [ sort { $a <=> $b } @$returned ], \@messages, 'returns the message qids' );
is( $u->notification_inbox->unread_count,    1, 'unread count is the bookmark' );
is( $u->notification_inbox->all_event_count, 1, 'all folder counts the bookmark' );
is_deeply( $db_qids->(), [$bookmarked], 'database has only the bookmark' );

new_request();
( $counts, $returned ) = delete_all( $u, 'all' );
is_deeply(
    $counts,
    { deletes => 0, qids => 0, cache_deletes => 0 },
    'only a bookmark left: no DELETE and no cache expiry'
);
is_deeply( $returned, [], 'nothing returned' );

( $counts, $returned ) = delete_all( $u, 'bookmark' );
is_deeply(
    $counts,
    { deletes => 1, qids => 1, cache_deletes => 2 },
    'bookmark folder deletes the bookmarked item'
);
is( $u->notification_inbox->unread_count, 0, 'unread count is zero' );
is_deeply( $db_qids->(), [], 'database has no items' );

# If a later DELETE fails, the earlier ones are done: the inbox caches must
# not keep listing their items, and their objects must be emptied.
foreach my $mode (qw( error die )) {
    @circle = add_items( 'LJ::Event::AddedToCircle', 'N', 600 );
    new_request();
    ok( LJ::MemCache::get( [ $u->id, 'inbox:' . $u->id ] ), "$mode: item list is cached" );
    my %held = map { $_ => LJ::NotificationItem->new( $u, $_ ) } @circle;
    ( $fail_delete, $fail_mode ) = ( 2, $mode );
    ok( !eval { delete_all( $u, 'circle' ); 1 },
        "$mode: delete_all dies when the second DELETE fails" );
    like( $@, $mode eq 'die' ? qr/^test exception$/ : qr/test failure/, "$mode: with that error" );
    $fail_delete = undef;
    is( LJ::MemCache::get( [ $u->id, 'inbox:' . $u->id ] ),
        undef, "$mode: item list cache expired" );
    is( LJ::MemCache::get( [ $u->id, 'inbox:newct:' . $u->id ] ),
        undef, "$mode: unread count cache expired" );
    is( scalar @{ $db_qids->() }, 100, "$mode: the first 500 items are deleted" );
    my %left  = map  { $_ => 1 } @{ $db_qids->() };
    my @wrong = grep { $left{$_} ? !$held{$_}->valid : %{ $held{$_} } } sort keys %held;
    is_deeply( \@wrong, [], "$mode: held items are emptied exactly when deleted" );

    new_request();
    is( scalar( $u->notification_inbox->items ), 100, "$mode: next request lists the items left" );
    is( $u->notification_inbox->unread_count,    100, "$mode: and counts them" );
    $u->notification_inbox->delete_all('circle');
}

done_testing;
