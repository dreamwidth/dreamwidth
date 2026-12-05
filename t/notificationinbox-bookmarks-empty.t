# t/notificationinbox-bookmarks-empty.t
#
# An inbox with no bookmarks caches its empty bookmark list. Check that the
# cached empty list is used instead of querying the database again, and that
# adding and removing bookmarks afterwards is still seen.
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
use LJ::Event::AddedToCircle;
use LJ::NotificationInbox;
use LJ::Test qw( temp_user );

@LJ::MEMCACHE_SERVERS = ("fake");
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

# count bookmark list queries
my $selects = 0;
{
    no warnings 'redefine';
    my $prepare = \&DBI::db::prepare;
    *DBI::db::prepare = sub {
        $selects++ if $_[1] =~ /SELECT qid FROM notifybookmarks/;
        return $prepare->(@_);
    };
}

my $u        = temp_user();
my $from     = temp_user();
my @journals = map { temp_user() } 1 .. 3;
my $uid      = $u->id;

my @qids =
    map {
    $u->notification_inbox->enqueue( event => LJ::Event::AddedToCircle->new( $_, $from, 2 ) )->qid
    } @journals;

# a new request, as for each inbox page view
my $inbox;

sub new_request {
    LJ::start_request();
    $u     = LJ::load_userid($uid);
    $inbox = $u->notification_inbox;
    $_->event foreach $inbox->items;
    $selects = 0;
}

sub bookmarks_ok {
    my ( $want, $label ) = @_;
    is_deeply( [ sort { $a <=> $b } map { $_->qid } $inbox->bookmark_items ],
        $want, "bookmarked items $label" );
    is( $inbox->bookmark_count, scalar @$want, "unread bookmark count $label" );
    is_deeply( [ grep { $inbox->is_bookmark($_) } @qids ], $want, "is_bookmark $label" );
}

# the first view finds no bookmarks in the database and caches that
new_request();
bookmarks_ok( [], 'with no bookmarks' );
is( $selects, 1, 'memcache cold: the bookmark list is read from the database' );

# memcache warm: the cached empty list is used
new_request();
bookmarks_ok( [], 'with no bookmarks, memcache warm' );
is( $selects, 0, 'memcache warm: the empty bookmark list is not read from the database' );

# a bookmark added in this request is seen in this request and the next
$inbox->add_bookmark( $qids[1] );
bookmarks_ok( [ $qids[1] ], 'after adding one in the same request' );
new_request();
bookmarks_ok( [ $qids[1] ], 'in the request after adding one' );

# removing it caches the empty list again
$inbox->remove_bookmark( $qids[1] );
bookmarks_ok( [], 'after removing it in the same request' );
new_request();
bookmarks_ok( [], 'in the request after removing it' );
new_request();
bookmarks_ok( [], 'with the empty list cached again' );
is( $selects, 0, 'the empty list is cached again' );

# adding a bookmark when the empty list was loaded in this request
$inbox->add_bookmark( $qids[2] );
bookmarks_ok( [ $qids[2] ], 'after adding one to a cached empty list' );

# and in a later request with only the cached key to go on
LJ::start_request();
$u = LJ::load_userid($uid);
$u->notification_inbox->add_bookmark( $qids[0] );
new_request();
bookmarks_ok( [ @qids[ 0, 2 ] ], 'after adding one in another request' );

# a bookmark is seen even if restoring its item to the inbox fails
$inbox->remove_bookmark($_) foreach @qids;
new_request();
bookmarks_ok( [], 'after removing them all' );
new_request();
bookmarks_ok( [], 'with the empty list cached for the last time' );
is( $selects, 0, 'the empty list is cached for the last time' );
{
    no warnings 'redefine';
    local *LJ::NotificationInbox::ensure_queued = sub { die "archive unavailable\n" };
    ok( !eval { $inbox->add_bookmark( $qids[1] ); 1 }, 'adding a bookmark dies after storing it' );
    like( $@, qr/archive unavailable/, 'it dies restoring the item' );
}
new_request();
bookmarks_ok( [ $qids[1] ], 'in the request after the failed add' );

done_testing();
