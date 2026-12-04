#!/usr/bin/perl
# t/synsuck-timeactive-multi.t
#
# The feed readership probe looks up its watchers' last-active times in
# memcache with one get_multi, and still classifies feeds the same way.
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

use LJ::SynSuck;
use LJ::Test qw(temp_user temp_feed with_fake_memcache);

my $now  = time();
my $idle = $now - 400 * 86400;

with_fake_memcache {
    no warnings 'redefine';

    my $set_active = sub {
        my ( $u, $when ) = @_;
        $u->do(
            "REPLACE INTO clustertrack2 SET userid=?, timeactive=?, clusterid=?, "
                . "accountlevel=0, journaltype=?",
            undef, $u->id, $when, $u->clusterid, $u->journaltype
        );
        LJ::MemCache::set( [ $u->id, "timeactive:" . $u->id ], $when, 86400 );
    };

    my ( @gets, @multi_keys, $multi_calls );
    my $orig_get   = \&LJ::Test::FakeMemCache::get;
    my $orig_multi = \&LJ::Test::FakeMemCache::get_multi;
    local *LJ::Test::FakeMemCache::get = sub {
        my $key = LJ::Test::FakeMemCache::_key( $_[1] );
        push @gets, $key if $key =~ /^timeactive:/;
        goto &$orig_get;
    };
    local *LJ::Test::FakeMemCache::get_multi = sub {
        my @keys = grep { /^timeactive:/ } map { LJ::Test::FakeMemCache::_key($_) } @_[ 1 .. $#_ ];
        if (@keys) {
            $multi_calls++;
            push @multi_keys, @keys;
        }
        goto &$orig_multi;
    };
    my $classify = sub {
        my ($feed) = @_;
        LJ::start_request();
        @gets        = @multi_keys = ();
        $multi_calls = 0;
        return LJ::SynSuck::readership( LJ::load_userid( $feed->id ) );
    };

    my $feed    = temp_feed();
    my @readers = map { temp_user() } 1 .. 5;
    foreach my $r (@readers) {
        $set_active->( $r, $idle );
        $r->add_edge( $feed, watch => { nonotify => 1 } ) or die "unable to watch";
    }
    my $gone = temp_user();
    $gone->add_edge( $feed, watch => { nonotify => 1 } ) or die "unable to watch";
    $set_active->( $gone, $now );
    $gone->set_deleted;
    LJ::memcache_kill( $gone->id, 'userid' );

    is( $classify->($feed), 'all_inactive', 'idle watchers: all_inactive' );
    is( scalar @gets,       0,              'no single timeactive gets' );
    is( $multi_calls,       1,              'one get_multi' );
    is_deeply(
        [ sort @multi_keys ],
        [ sort map { 'timeactive:' . $_->id } @readers ],
        'for every visible watcher, not the deleted one'
    );

    # a watcher missing from memcache is loaded from the database
    my $cold = $readers[2];
    LJ::MemCache::delete( [ $cold->id, 'timeactive:' . $cold->id ] );
    is( $classify->($feed), 'all_inactive', 'cold watcher: still all_inactive' );
    is_deeply( \@gets, [ 'timeactive:' . $cold->id ], 'one single get, for the cold watcher' );
    is( LJ::MemCache::get( [ $cold->id, 'timeactive:' . $cold->id ] ),
        $idle, 'cold watcher cached again' );

    # an active watcher anywhere in the probe set makes the feed active
    $set_active->( $readers[3], $now - 86400 );
    is( $classify->($feed), 'active', 'one recent watcher: active' );

    # a cold, recently active watcher is found through the database
    $set_active->( $readers[3], $idle );
    $set_active->( $readers[4], $now - 3600 );
    LJ::MemCache::delete( [ $readers[4]->id, 'timeactive:' . $readers[4]->id ] );
    is( $classify->($feed), 'active', 'cold recent watcher: active' );

    # a watcher with no clustertrack2 row falls back to the creation time
    my $new_feed = temp_feed();
    my $fresh    = temp_user();
    $fresh->add_edge( $new_feed, watch => { nonotify => 1 } ) or die "unable to watch";
    is( $classify->($new_feed), 'active', 'never-active new account: active' );
    is( $classify->($new_feed), 'active', 'and again from its cached empty value' );
};

done_testing();
