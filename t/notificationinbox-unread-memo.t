# t/notificationinbox-unread-memo.t
#
# Test that the inbox unread count is read from memcache once per request,
# and that changes to the inbox within the request are still seen.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Test qw(temp_user);
use LJ::NotificationInbox;
use LJ::NotificationItem;
use LJ::Event::AddedToCircle;

my $u  = temp_user();
my $u2 = temp_user();
my $q  = $u->notification_inbox;

# Count memcache reads of the unread count key.
my $gets = 0;
{
    no warnings 'redefine';
    my $orig = \&LJ::MemCache::get;
    *LJ::MemCache::get = sub {
        my $key = $_[0];
        $gets++ if ref $key eq 'ARRAY' && $key->[1] =~ /^inbox:newct:/;
        return $orig->(@_);
    };
}

sub gets_for (&) {
    my $code = shift;
    $gets = 0;
    my $ret = $code->();
    return ( $ret, $gets );
}

my $item1 = $q->enqueue( event => LJ::Event::AddedToCircle->new( $u, $u2, 1 ) );
my $item2 = $q->enqueue( event => LJ::Event::AddedToCircle->new( $u, $u2, 2 ) );
ok( $item1 && $item2, "enqueued two items" );

LJ::start_request();
$u = LJ::load_userid( $u->id );
$q = $u->notification_inbox;

my ( $count, $n ) = gets_for { $q->unread_count };
is( $count, 2, "two unread items" );
is( $n,     1, "first call reads memcache once" );

( $count, $n ) = gets_for { $q->unread_count };
is( $count, 2, "second call gives the same count" );
is( $n,     0, "second call in the same request does not read memcache" );

# Marking an item read in the same request changes the count.
LJ::NotificationItem->new( $u, $item1->qid )->mark_read;
( $count, $n ) = gets_for { $q->unread_count };
is( $count, 1, "count drops after mark_read" );

LJ::NotificationItem->new( $u, $item1->qid )->mark_unread;
is( $q->unread_count, 2, "count rises after mark_unread" );

# A new item in the same request changes the count.
my $item3 = $q->enqueue( event => LJ::Event::AddedToCircle->new( $u, $u2, 1 ) );
is( $q->unread_count, 3, "count rises after enqueue" );

# Deleting an item in the same request changes the count.
$item3->delete;
is( $q->unread_count, 2, "count drops after delete" );

$q->mark_all_read('all');
is( $q->unread_count, 0, "count is zero after mark_all_read" );

# A new request reads memcache again.
LJ::start_request();
$u = LJ::load_userid( $u->id );
( $count, $n ) = gets_for { $u->notification_inbox->unread_count };
is( $count, 0, "count is still zero in a new request" );
is( $n,     1, "a new request reads memcache again" );

done_testing();
