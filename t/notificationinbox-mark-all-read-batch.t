# t/notificationinbox-mark-all-read-batch.t
#
# LJ::NotificationInbox::mark_all_read marks every unread item in a folder as
# read. Check that it updates the unread items in batches with one unread
# count invalidation per batch, and that the items, the unread count, the folder counts
# and the database all agree afterwards.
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

# count the state UPDATEs, the qids they cover and the unread count deletes
my ( $updates, $updated_qids, $unread_deletes ) = ( 0, 0, 0 );
my $fail_update;    # make this UPDATE fail
my $fail_mode = 'error';    # by returning a database error, or 'die'
{
    no warnings 'redefine';
    my $orig_do = \&DBI::db::do;
    *DBI::db::do = sub {
        my ( $dbh, $sql, $attr, @bind ) = @_;
        if ( $sql =~ m{^UPDATE (?:/\*[^*]*\*/ )?notifyqueue SET state} ) {
            $updates++;
            if ( $fail_update && $updates == $fail_update ) {
                die "test exception\n" if $fail_mode eq 'die';
                $dbh->set_err( 1, 'test failure' );
                return undef;
            }
            $updated_qids += @bind - 2;    # state and userid, then the qids
        }
        return $orig_do->(@_);
    };
    my $orig_delete = \&LJ::MemCache::delete;
    *LJ::MemCache::delete = sub {
        $unread_deletes++ if ref $_[0] eq 'ARRAY' && $_[0]->[1] =~ /^inbox:newct:/;
        return $orig_delete->(@_);
    };
}

sub mark_all_read {
    my ( $u, $view ) = @_;
    ( $updates, $updated_qids, $unread_deletes ) = ( 0, 0, 0 );
    $u->notification_inbox->mark_all_read($view);
    return { updates => $updates, qids => $updated_qids, unread_deletes => $unread_deletes };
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
}

add_items( 'LJ::Event::AddedToCircle',    'N', 1203 );
add_items( 'LJ::Event::AddedToCircle',    'R', 2 );
add_items( 'LJ::Event::Birthday',         'N', 1 );
add_items( 'LJ::Event::UserMessageRecvd', 'N', 3 );

my $db_unread = sub {
    return $u->selectrow_array( "SELECT COUNT(*) FROM notifyqueue WHERE userid=? AND state='N'",
        undef, $u->id );
};

# start each step as a new request with the unread count cached
sub new_request {
    LJ::start_request();
    $u = LJ::load_userid( $u->id );
    $u->notification_inbox->unread_count;
}

new_request();
is( $u->notification_inbox->unread_count, 1207, 'all unread items are counted' );

# The circle folder lists AddedToCircle and Birthday items twice: as circle
# items and again as encircled or birthday items.
is_deeply(
    mark_all_read( $u, 'circle' ),
    { updates => 3, qids => 1204, unread_deletes => 3 },
    'circle folder: 1204 unread items marked read in 3 UPDATEs, one count delete each'
);

my $inbox = $u->notification_inbox;
is( $inbox->unread_count,              3, 'unread count drops to the messages left' );
is( $inbox->circle_event_count,        0, 'circle folder count is zero' );
is( $inbox->usermsg_recvd_event_count, 3, 'message folder count is unchanged' );
is( scalar( grep { $_->unread } $inbox->circle_items ), 0, 'circle items are read' );
is( $db_unread->(), 3, 'database has the messages left unread' );

new_request();
$inbox = $u->notification_inbox;
is( $inbox->unread_count,       3, 'next request still counts 3 unread' );
is( $inbox->circle_event_count, 0, 'next request still has no unread circle items' );

is_deeply(
    mark_all_read( $u, 'all' ),
    { updates => 1, qids => 3, unread_deletes => 1 },
    'all folders: the 3 unread messages marked read in one UPDATE'
);
is( $u->notification_inbox->unread_count,    0, 'unread count is zero' );
is( $u->notification_inbox->all_event_count, 0, 'all folder count is zero' );
is( $db_unread->(),                          0, 'database has no unread items' );

new_request();
is_deeply(
    mark_all_read( $u, 'all' ),
    { updates => 0, qids => 0, unread_deletes => 0 },
    'nothing unread: no UPDATE and no count delete'
);

# a single item still marks read and unread on its own
new_request();
my ($item) = $u->notification_inbox->items;
( $updates, $updated_qids, $unread_deletes ) = ( 0, 0, 0 );
$item->mark_unread;
is_deeply(
    [ $updates, $updated_qids, $unread_deletes ],
    [ 1,        1,             1 ],
    'mark_unread updates one item'
);
is( $u->notification_inbox->unread_count, 1, 'unread count follows mark_unread' );
$item->mark_read;
is( $u->notification_inbox->unread_count, 0, 'unread count follows mark_read' );
is( $db_unread->(),                       0, 'database agrees' );

# If a later UPDATE fails, the earlier ones are stored: the unread count,
# cached or not, must not keep the old number.
foreach my $mode (qw( error die )) {
    add_items( 'LJ::Event::AddedToCircle', 'N', 600 );
    new_request();
    my $unread = $db_unread->();
    is( $u->notification_inbox->unread_count, $unread, "$mode: new unread items are counted" );
    ok( LJ::MemCache::get( [ $u->id, 'inbox:newct:' . $u->id ] ), "$mode: unread count is cached" );
    ( $fail_update, $fail_mode ) = ( 2, $mode );
    ok( !eval { mark_all_read( $u, 'all' ); 1 },
        "$mode: mark_all_read dies when the second UPDATE fails" );
    like( $@, $mode eq 'die' ? qr/^test exception$/ : qr/test failure/, "$mode: with that error" );
    $fail_update = undef;
    is( $db_unread->(), $unread - 500, "$mode: the first 500 items are stored" );
    is( LJ::MemCache::get( [ $u->id, 'inbox:newct:' . $u->id ] ),
        undef, "$mode: unread count cache expired" );
    is(
        $u->notification_inbox->unread_count,
        $unread - 500,
        "$mode: the same request counts the items left unread"
    );
    new_request();
    is(
        $u->notification_inbox->unread_count,
        $unread - 500,
        "$mode: the next request counts the items left unread"
    );
}

done_testing;
