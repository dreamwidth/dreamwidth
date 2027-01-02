#!/usr/bin/perl
#
# t/check-rel-request-cache.t
#
# LJ::check_rel answers repeated questions about the same edge from the
# request cache, and edge changes in the same request are seen at once.
#
# Authors:
#     SAPHID <saphid@users.noreply.github.com>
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
use LJ::Test qw(temp_user with_fake_memcache);

# Count memcache reads, passing every call through.
my $reads = 0;
{
    no warnings qw(redefine once);
    my $get       = \&LJ::MemCache::get;
    my $get_multi = \&LJ::MemCache::get_multi;
    *LJ::MemCache::get       = sub { $reads++; return $get->(@_) };
    *LJ::MemCache::get_multi = sub { $reads++; return $get_multi->(@_) };
}

my $u      = temp_user();
my $target = temp_user();
my $other  = temp_user();

# 'A' is a global reluser edge; 'hide_comm_assoc' a clustered reluser2 edge.
foreach my $type (qw( A hide_comm_assoc )) {

    with_fake_memcache {
        local $LJ::DISABLED{memcache_reluser} = 0;

        LJ::start_request();
        ok( LJ::set_rel( $u, $target, $type ), "$type: edge set" );

        LJ::start_request();
        $reads = 0;
        is( LJ::check_rel( $u, $target, $type ), 1, "$type: edge found from memcache" );
        is( $reads, 2, "$type: first check reads memcache (get_multi + get)" );

        $reads = 0;
        is( LJ::check_rel( $u, $target, $type ), 1, "$type: repeat check finds the edge" );
        is( $reads, 0, "$type: repeat check in the same request skips memcache" );

        is( LJ::check_rel( $u, $other, $type ), 0, "$type: missing edge is not found" );
        is( LJ::check_rel( $u, $other, $type ), 0, "$type: ... twice" );

        # Changes in this request are seen by the next check.
        LJ::clear_rel( $u, $target, $type );
        is( LJ::check_rel( $u, $target, $type ), 0, "$type: clear_rel seen in the same request" );
        LJ::set_rel( $u, $target, $type );
        $reads = 0;
        is( LJ::check_rel( $u, $target, $type ), 1, "$type: set_rel seen in the same request" );
        is( $reads, 0, "$type: ... from the value just written, not memcache" );

        LJ::clear_rel_multi( [ $u, $target, $type ] );
        is( LJ::check_rel( $u, $target, $type ), 0, "$type: clear_rel_multi seen" );
        LJ::set_rel_multi( [ $u, $target, $type ] );
        is( LJ::check_rel( $u, $target, $type ), 1, "$type: set_rel_multi seen" );

        # A check that missed memcache and read the database is cached too.
        is( LJ::check_rel( $u, $other, $type ), 0, "$type: other edge not there" );
        LJ::set_rel( $u, $other, $type );
        is( LJ::check_rel( $u, $other, $type ), 1, "$type: new edge seen" );
        LJ::clear_rel( $u, $other, $type );

        # A change made elsewhere (another process) shows up in the next request.
        LJ::set_rel( $u, $target, $type );
        is( LJ::check_rel( $u, $target, $type ), 1, "$type: cached in this request" );
        LJ::MemCache::set(
            [
                $u->id,
                "rel:" . $u->id . ":" . $target->id . ":" . ( LJ::get_reluser_id($type) || $type )
            ],
            [ 0, time() + 1 ]
        );
        LJ::start_request();
        is( LJ::check_rel( $u, $target, $type ), 0, "$type: start_request drops the cached value" );

        LJ::clear_rel( $u, $target, $type );
    };

    # Without memcache the database answer is request-cached as before, and
    # edge changes still show up in the same request. (With memcache, a
    # wildcard clear is only seen once the modtime it sets is newer than the
    # edge, a whole-second check outside the request cache.)
    {
        local @LJ::MEMCACHE_SERVERS = ();
        LJ::start_request();
        is( LJ::check_rel( $u, $target, $type ), 0, "$type, no memcache: no edge" );
        LJ::set_rel( $u, $target, $type );
        is( LJ::check_rel( $u, $target, $type ), 1, "$type, no memcache: set_rel seen" );
        LJ::clear_rel( $u, $target, $type );
        is( LJ::check_rel( $u, $target, $type ), 0, "$type, no memcache: clear_rel seen" );
        LJ::set_rel_multi( [ $u, $target, $type ] );
        is( LJ::check_rel( $u, $target, $type ), 1, "$type, no memcache: set_rel_multi seen" );
        LJ::clear_rel( $u, '*', $type );
        is( LJ::check_rel( $u, $target, $type ), 0, "$type, no memcache: clear_rel(u, *) seen" );

        # clear_rel('*', target) only works for global (single-letter) types
        next if LJ::get_reluser_id($type);
        LJ::set_rel( $u, $target, $type );
        is( LJ::check_rel( $u, $target, $type ), 1, "$type, no memcache: edge back" );
        LJ::clear_rel( '*', $target, $type );
        is( LJ::check_rel( $u, $target, $type ),
            0, "$type, no memcache: clear_rel(*, target) seen" );
    }
}

done_testing;
