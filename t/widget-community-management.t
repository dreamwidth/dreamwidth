# t/widget-community-management.t
#
# Test that the community management widget reads the cached settings and
# queue counts of all the remote's communities with one memcache lookup, not
# one per community and count, and shows the same communities and counts.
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
use LJ::Test qw(temp_user temp_comm with_fake_memcache);
use DW::Request::Standard;
use DW::Widget::CommunityManagement;
use HTTP::Request;
use Storable qw(dclone);

my $COUNT_KEY = qr/^(?:commsettings|mqcount|pendingmemct):/;

# Count memcache lookups of community settings and queue counts.
my %count;
my $counting = 0;
{
    no warnings 'redefine';
    my $wanted = sub {
        grep { ( ref $_ ? $_->[1] : $_ ) =~ $COUNT_KEY } @_;
    };
    my $get       = \&LJ::MemCache::get;
    my $get_multi = \&LJ::MemCache::get_multi;
    *LJ::MemCache::get = sub {
        $count{get}++ if $counting && $wanted->( $_[0] );
        goto &$get;
    };
    *LJ::MemCache::get_multi = sub {
        $count{get_multi}++ if $counting && $wanted->(@_);
        goto &$get_multi;
    };

    # and the database reads they fall back to
    my $prepare = \&DBI::db::prepare;
    *DBI::db::prepare = sub {
        $count{db}++ if $counting && $_[1] =~ /\bFROM\s+(?:community|modlog|authactions)\b/i;
        goto &$prepare;
    };

    # Like a real memcache server, store and return copies, so that changing
    # a loaded value in place does not change what is cached.
    my $copy = sub { ref $_[0] ? dclone( $_[0] ) : $_[0] };
    for my $method (qw(set add replace)) {
        my $orig = \&{"LJ::Test::FakeMemCache::$method"};
        no strict 'refs';
        *{"LJ::Test::FakeMemCache::$method"} =
            sub { return $orig->( $_[0], $_[1], $copy->( $_[2] ), @_[ 3 .. $#_ ] ) };
    }
    my $fake_get = \&LJ::Test::FakeMemCache::get;
    *LJ::Test::FakeMemCache::get = sub { return $copy->( $fake_get->(@_) ) };
    my $fake_get_multi = \&LJ::Test::FakeMemCache::get_multi;
    *LJ::Test::FakeMemCache::get_multi = sub {
        my $ret = $fake_get_multi->(@_);
        return { map { $_ => $copy->( $ret->{$_} ) } keys %$ret };
    };
}

# the cached settings and counts, by memcache key
sub cached_counts {
    my $data = LJ::MemCache::get_memcache()->{data};
    return { map { $_ => $data->{$_} } grep { $_ =~ $COUNT_KEY } keys %$data };
}

sub clear_counts {
    my $data = LJ::MemCache::get_memcache()->{data};
    delete $data->{$_} foreach grep { $_ =~ $COUNT_KEY } keys %$data;
}

# Render the widget for $remote in a fresh request and return its HTML and
# the lookup counts.  With $batch false, the widget's batch lookup finds
# nothing, so each community's settings and counts are looked up one by one,
# as the widget did before.
sub render {
    my ( $batch, $remote ) = @_;

    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );
    LJ::set_remote($remote);

    no warnings 'redefine';
    local *LJ::User::get_comm_management_cache_multi = sub { return {} }
        unless $batch;
    use warnings 'redefine';

    %count    = ( get => 0, get_multi => 0, db => 0 );
    $counting = 1;
    my $html = DW::Widget::CommunityManagement->render_body;
    $counting = 0;

    return ( $html, {%count} );
}

with_fake_memcache {
    my $remote = temp_user();
    my $poster = temp_user();

    my $add_comm = sub {
        my (%opts) = @_;
        my $cu = temp_comm();
        LJ::set_rel( $cu, $remote, 'A' ) if $opts{admin};
        LJ::set_rel( $cu, $remote, 'M' ) if $opts{moderator};
        LJ::set_rel( $cu, $poster, 'A' );
        $cu->set_comm_settings( $poster,
            { membership => $opts{membership}, postlevel => 'members' } );
        $cu->comm_join_request( temp_user() ) for 1 .. ( $opts{join_requests} || 0 );
        for my $modid ( 1 .. ( $opts{queued_entries} || 0 ) ) {
            $cu->do(
                "INSERT INTO modlog (journalid, modid, posterid, subject, logtime) "
                    . "VALUES (?, ?, ?, ?, NOW())",
                undef, $cu->id, $modid, $poster->id, "queued entry $modid"
            );
        }
        return $cu;
    };

    # Five communities the remote helps run.  Each pending count is read
    # only where the remote can act on it (members of moderated communities
    # for admins, entries for moderators), and suspended communities are
    # left out.
    my @comms = (
        $add_comm->(
            admin          => 1,
            moderator      => 1,
            membership     => 'moderated',
            join_requests  => 2,
            queued_entries => 1
        ),
        $add_comm->( moderator => 1, membership => 'open',      queued_entries => 3 ),
        $add_comm->( admin     => 1, membership => 'moderated', join_requests  => 1 ),
        $add_comm->( admin     => 1, membership => 'open',      join_requests  => 1 ),
        $add_comm->( admin     => 1, membership => 'moderated', join_requests  => 1 ),
    );
    $comms[4]->set_statusvis('S');

    for my $cache (qw(warm cold)) {
        render( 1, $remote ) if $cache eq 'warm';
        clear_counts() if $cache eq 'cold';
        my ( $lazy, $lazy_count ) = render( 0, $remote );
        my $lazy_cached = cached_counts();
        clear_counts() if $cache eq 'cold';
        my ( $batch, $batch_count ) = render( 1, $remote );

        my $what = "$cache cache";
        is( $batch, $lazy, "$what: same widget HTML" );
        is_deeply( cached_counts(), $lazy_cached, "$what: same values cached" );
        like( $batch, qr/\Q${\ $comms[$_]->user }\E/, "$what: lists community $_" ) for 0 .. 2;
        unlike( $batch, qr/\Q${\ $comms[$_]->user }\E/, "$what: leaves out community $_" ) for 3, 4;
        is( $lazy_count->{get},        8, "$what: one lookup per setting or count before" );
        is( $batch_count->{get},       0, "$what: no single lookups batched" );
        is( $batch_count->{get_multi}, 1, "$what: one lookup for the widget batched" );
        is(
            $batch_count->{db},
            $cache eq 'warm' ? 0 : $lazy_count->{db},
            "$what: same database reads batched"
        );
    }
};

done_testing();
