#!/usr/bin/perl
# t/esn-email-timeactive-memo.t
#
# An email notification job looks up the recipient's last-active time once,
# still sends the same email, and sees writes from mark_user_active and new
# values after a request boundary.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use DW::Task::ESN::ProcessSub;
use LJ::Event;
use LJ::Test qw(temp_user);

unless ( LJ::is_enabled('esn') ) {
    plan skip_all => "ESN is disabled";
    exit 0;
}

no warnings 'redefine';

local @LJ::MEMCACHE_SERVERS = ("fake");
my $pre_mem = LJ::MemCache::get_memcache();
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );
END { LJ::MemCache::set_memcache($pre_mem) if $pre_mem }

my $rcpt    = temp_user();
my $journal = temp_user();

my $set_active = sub {
    my ( $u, $when ) = @_;
    $u->do(
        "REPLACE INTO clustertrack2 SET userid=?, timeactive=?, clusterid=?, "
            . "accountlevel=0, journaltype=?",
        undef, $u->id, $when, $u->clusterid, $u->journaltype
    );
    LJ::MemCache::set( [ $u->id, "timeactive:" . $u->id ], $when, 86400 );
};
my $earlier = time() - 3 * 86400;
$set_active->( $rcpt, $earlier );

my @timeactive_gets;
my $orig_get = \&LJ::Test::FakeMemCache::get;
local *LJ::Test::FakeMemCache::get = sub {
    my $key = LJ::Test::FakeMemCache::_key( $_[1] );
    push @timeactive_gets, $key if $key eq "timeactive:" . $rcpt->id;
    goto &$orig_get;
};

my $subsc = $rcpt->subscribe(
    event   => "JournalNewEntry",
    method  => "Email",
    journal => $journal,
);
ok( $subsc, "subscribed to the journal by email" );

# posting fires events of its own; keep them out of the task queue
my $entry;
{
    local *DW::TaskQueue::dispatch = sub { 1 };
    $entry = $journal->t_post_fake_entry( subject => 'timeactive memo', body => 'memo body' );
}
ok( $entry, "posted an entry" );

my $evt = LJ::Event::JournalNewEntry->new($entry);
my @emails;
local $LJ::_T_EMAIL_NOTIFICATION = sub { push @emails, [ $_[0]->id, $_[1] ] };

LJ::start_request();
@timeactive_gets = ();
my $task = DW::Task::ESN::ProcessSub->new( $rcpt->id, $subsc->id, [ $evt->raw_params ] );
is( $task->work, DW::Task::COMPLETED, "ProcessSub job completed" );

is( scalar @emails, 1,         "one email sent" );
is( $emails[0][0],  $rcpt->id, "to the subscriber" );
like( $emails[0][1], qr/timeactive memo/, "about the new entry" );
is( scalar @timeactive_gets, 1, "timeactive:<uid> fetched from memcache once per job" );

# mark_user_active writes a new time: the same request sees it
my $u = LJ::load_userid( $rcpt->id );
is( $u->get_timeactive, $earlier, "memoised value before activity" );
LJ::MemCache::delete( "rate:tracked:" . $rcpt->id );
ok( LJ::mark_user_active( $u, 'test' ), "marked the user active" );
cmp_ok( $u->get_timeactive, '>', $earlier, "activity in this request is seen" );

# another process updates memcache: the next request sees it
LJ::MemCache::set( [ $rcpt->id, "timeactive:" . $rcpt->id ], $earlier - 60, 86400 );
LJ::start_request();
@timeactive_gets = ();
$u               = LJ::load_userid( $rcpt->id );
is( $u->get_timeactive,      $earlier - 60, "new request reads memcache again" );
is( scalar @timeactive_gets, 1,             "one get in the new request" );
is( $u->get_timeactive,      $earlier - 60, "repeat call in the request" );
is( scalar @timeactive_gets, 1,             "repeat call is memoised" );

# memcache miss falls back to clustertrack2, as before
LJ::MemCache::delete( [ $rcpt->id, "timeactive:" . $rcpt->id ] );
LJ::start_request();
my $row = $rcpt->selectrow_array( "SELECT timeactive FROM clustertrack2 WHERE userid=?",
    undef, $rcpt->id );
is( LJ::load_userid( $rcpt->id )->get_timeactive, $row, "miss reads clustertrack2" );

# no_cache still reads the database, even with a value kept for the request
$rcpt->do( "UPDATE clustertrack2 SET timeactive=? WHERE userid=?", undef, $row - 5, $rcpt->id );
is( LJ::load_userid( $rcpt->id )->get_timeactive, $row, "kept value without no_cache" );
is( LJ::DB::no_cache( sub { LJ::load_userid( $rcpt->id )->get_timeactive } ),
    $row - 5, "no_cache reads clustertrack2" );

# no_cache finding the row gone: later reads in the request see that too
$rcpt->do( "DELETE FROM clustertrack2 WHERE userid=?", undef, $rcpt->id );
is( LJ::DB::no_cache( sub { LJ::load_userid( $rcpt->id )->get_timeactive } ),
    undef, "no_cache after the row is gone: undef" );
is( LJ::load_userid( $rcpt->id )->get_timeactive, '', "next read: memcache's empty value" );

# a user who has never been active: undef, then what memcache stored for it
my $never = temp_user();
LJ::start_request();
$never = LJ::load_userid( $never->id );
is( $never->get_timeactive, undef, "no clustertrack2 row: undef" );
is( $never->get_timeactive, '',    "no clustertrack2 row, repeat: memcache's empty value" );

$subsc->delete;

done_testing();
