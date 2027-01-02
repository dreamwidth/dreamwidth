# t/s2-daypage-absorb-rows.t
#
# Test that the day page keeps the log2 rows it selects on its entries, so it
# does not fetch each entry's row again, and shows the same entries as when it
# fetched them one by one.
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
use LJ::S2;
use DW::Request::Standard;
use HTTP::Request;
use Scalar::Util qw(reftype);
use Storable qw(dclone);

# Count fetches of single log2 rows.
my $row_fetches = 0;
my $counting    = 0;
{
    no warnings 'redefine';
    my $get_log2_row = \&LJ::get_log2_row;
    *LJ::get_log2_row = sub {
        $row_fetches++ if $counting;
        goto &$get_log2_row;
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

sub clear_memcache { LJ::MemCache::get_memcache()->{data} = {} }

# Build page data with the real entry code; leave out the S2 page shell
# and JavaScript setup, which do not depend on the entries.
no warnings 'redefine';
local *LJ::S2::Page      = sub { return { base_url => 'https://journal.example', entries => [] } };
local *LJ::S2::Image_std = sub { return {} };
local *LJ::Talk::init_s2journal_js = sub { };
local *S2::get_property_value      = sub { return '' };
use warnings 'redefine';

# Render the day page of $u for $remote in a fresh request and return its
# entries and the number of single row fetches.  With $absorb false, the day
# page does not keep the rows it selects on its entries, which gives the
# one-entry-at-a-time row loading it used before.
sub render {
    my (%args) = @_;
    my ( $absorb, $u, $remote, $date ) = @args{qw(absorb u remote date)};

    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );
    LJ::set_remote($remote);

    my $absorb_row = \&LJ::Entry::absorb_row;
    no warnings 'redefine';
    local *LJ::Entry::absorb_row = sub {
        return if !$absorb && ( caller(0) )[1] =~ m{/LJ/S2/DayPage\.pm$};
        goto &$absorb_row;
    };
    use warnings 'redefine';

    $row_fetches = 0;
    $counting    = 1;
    my $p = LJ::S2::DayPage( $u, $remote,
        { getargs => {}, ctx => {}, pathextra => $date, r => DW::Request->get } );
    $counting = 0;

    return ( strip_users( $p->{entries} ), $row_fetches );
}

# Copy page data without the attached user objects: their DB handle and
# cache fields depend on what ran before, not on how entries were loaded.
sub strip_users {
    my ($data) = @_;
    if ( ref $data eq 'ARRAY' ) {
        return [ map { strip_users($_) } @$data ];
    }
    if ( ( reftype($data) // '' ) eq 'HASH' ) {
        return { map { $_ => strip_users( $data->{$_} ) } grep { $_ ne '_u' } keys %$data };
    }
    return $data;
}

sub date_of {
    my ($entry) = @_;
    my ( $year, $month, $day ) = split /\D/, $entry->eventtime_mysql;
    return "/$year/$month/$day";
}

# Compare the day page with and without kept rows for each viewer, with warm
# and cold caches.  $viewers is a list of
# [ name, remote, entries shown, entries listed (including hidden ones) ].
sub check_page {
    my ( $name, $u, $date, $viewers ) = @_;
    for my $viewer (@$viewers) {
        my ( $who, $remote, $shown, $listed ) = @$viewer;
        for my $cache (qw(warm cold)) {
            my %page = ( u => $u, remote => $remote, date => $date );
            render( absorb => 0, %page ) if $cache eq 'warm';
            clear_memcache() if $cache eq 'cold';
            my ( $lazy, $lazy_fetches ) = render( absorb => 0, %page );
            clear_memcache() if $cache eq 'cold';
            my ( $kept, $kept_fetches ) = render( absorb => 1, %page );

            my $what = "$name, $who, $cache cache";
            is( scalar @$kept, $shown, "$what: shows $shown entries" );
            is_deeply( $kept, $lazy, "$what: entries match" );
            is( $lazy_fetches, $listed, "$what: one row fetch per listed entry before" );
            is( $kept_fetches, 0,       "$what: no row fetches with kept rows" );
        }
    }
}

with_fake_memcache {

    # personal journal: public, trusted-only, private and custom-group
    # entries with no group (shown as private), and a suspended public entry
    # that the page hides from everyone but the owner
    my $u       = temp_user();
    my $trusted = temp_user();
    $u->add_edge( $trusted, trust => { nonotify => 1 } );
    my @entries = (
        $u->t_post_fake_entry( subject => 'Public entry' ),
        $u->t_post_fake_entry( subject => 'Trusted entry', security => 'friends' ),
        $u->t_post_fake_entry( subject => 'Private entry', security => 'private' ),
        $u->t_post_fake_entry( subject => 'No-group entry', security => 'usemask' ),
    );
    my $hidden = $u->t_post_fake_entry( subject => 'Hidden entry' );
    $hidden->set_prop( statusvis => 'S' );
    my $nogroup = LJ::Entry->new( $u, jitemid => $entries[3]->jitemid );
    is( $nogroup->security,  'usemask', 'fixture: custom-group entry' );
    is( $nogroup->allowmask, 0,         'fixture: with no group' );

    check_page(
        'personal day page',
        $u,
        date_of( $entries[0] ),
        [
            [ 'logged-out viewer', undef,    1, 2 ],
            [ 'trusted viewer',    $trusted, 2, 3 ],
            [ 'owner',             $u,       5, 5 ],
        ]
    );

    # community: posts by two members, one only for members
    my $comm   = temp_comm();
    my $member = temp_user();
    $member->join_community($comm);
    my $poster       = temp_user();
    my @comm_entries = (
        $poster->t_post_fake_comm_entry( $comm, subject => 'Community entry' ),
        $member->t_post_fake_comm_entry(
            $comm,
            subject  => 'Members entry',
            security => 'friends'
        ),
    );
    check_page(
        'community day page',
        $comm,
        date_of( $comm_entries[0] ),
        [ [ 'logged-out viewer', undef, 1, 1 ], [ 'member', $member, 2, 2 ] ]
    );

    # DayPage must read from the definitive cluster reader so absorbed rows
    # cannot resurrect a deleted entry from a lagging replica.
    {
        my ( $def_reads, $replica_reads ) = ( 0, 0 );
        my $orig_def = \&LJ::get_cluster_def_reader;
        my $orig_rep = \&LJ::get_cluster_reader;
        no warnings 'redefine';
        local *LJ::get_cluster_def_reader = sub {
            $def_reads++ if ( caller(0) )[1] =~ m{/LJ/S2/DayPage\.pm$};
            goto &$orig_def;
        };
        local *LJ::get_cluster_reader = sub {
            $replica_reads++ if ( caller(0) )[1] =~ m{/LJ/S2/DayPage\.pm$};
            goto &$orig_rep;
        };
        use warnings 'redefine';

        render( absorb => 1, u => $u, remote => $u, date => date_of( $entries[0] ) );
        is( $def_reads,     1, 'DayPage uses definitive cluster reader' );
        is( $replica_reads, 0, 'DayPage does not read absorbed rows from replica' );
    }

    # When the site makes the definitive reader a replica, DayPage keeps no
    # rows and confirms each listed entry through LJ::get_log2_row instead.
    {
        local $LJ::DEF_READER_ACTUALLY_SLAVE{ $u->clusterid } = 1;
        my %page = ( u => $u, remote => $u, date => date_of( $entries[0] ) );
        my ( $lazy, $lazy_fetches ) = render( absorb => 0, %page );
        my ( $kept, $kept_fetches ) = render( absorb => 1, %page );
        is_deeply( $kept, $lazy, 'replica definitive reader: entries match' );
        is( $kept_fetches, 5, 'replica definitive reader: one row fetch per listed entry' );
    }

    # Absorbing raw log2 rows keeps can_tellafriend and group_names consistent
    # with memcached rows for zero-group usemask and private-with-mask entries.
    {
        my $gnum = $u->create_trust_group( groupname => 'close' );
        my $mask = 1 << $gnum;

        # Simulate a private entry whose log2.allowmask still carries group bits
        # (e.g. from journal minimum security overriding custom group selection).
        my $priv_with_mask =
            $u->t_post_fake_entry( subject => 'Private with stale mask', security => 'private' );
        my $dbcm = LJ::get_cluster_master($u);
        $dbcm->do( 'UPDATE log2 SET allowmask=? WHERE journalid=? AND jitemid=?',
            undef, $mask, $u->userid, $priv_with_mask->jitemid );
        my $custom_entry =
            $u->t_post_fake_entry( subject => 'Custom group entry', security => 'usemask' );
        $dbcm->do( 'UPDATE log2 SET allowmask=? WHERE journalid=? AND jitemid=?',
            undef, $mask, $u->userid, $custom_entry->jitemid );

        render( absorb => 1, u => $u, remote => $u, date => date_of( $entries[0] ) );

        my $absorbed_nogroup = LJ::Entry->new( $u, jitemid => $entries[3]->jitemid );
        ok( !$absorbed_nogroup->can_tellafriend($u),
            'can_tellafriend is false for absorbed usemask entry with allowmask 0' );

        my $absorbed_custom = LJ::Entry->new( $u, jitemid => $custom_entry->jitemid );
        ok( $absorbed_custom->can_tellafriend($u),
            'can_tellafriend stays true for absorbed usemask entry with a group' );
        like( $absorbed_custom->group_names,
            qr/close/, 'group_names still shows trust group for absorbed usemask entry' );

        my $absorbed_priv = LJ::Entry->new( $u, jitemid => $priv_with_mask->jitemid );
        is( $absorbed_priv->group_names,
            '', 'group_names is empty for absorbed private entry even with non-zero allowmask' );
    }

    # During a primary outage, DayPage falls back to the replica, skips
    # absorbing rows, and renders only entries whose existence and current
    # visibility can be confirmed through LJ::get_log2_row.
    {
        my $fu               = temp_user();
        my $warm_ok          = $fu->t_post_fake_entry( subject => 'Warm public entry' );
        my $uncached         = $fu->t_post_fake_entry( subject => 'Uncached entry' );
        my $warm_now_private = $fu->t_post_fake_entry( subject => 'Locked in cache entry' );

        # Populate memcache for $warm_ok (public) and $warm_now_private (now
        # private in cache while the replica row still reads public), leaving
        # $uncached absent from memcache.
        clear_memcache();
        LJ::get_log2_row( $fu, $warm_ok->jitemid );
        my $priv_row    = LJ::get_log2_row( $fu, $warm_now_private->jitemid );
        my $packed_priv = pack(
            $LJ::LOGMEMCFMT,
            $priv_row->{posterid},
            LJ::mysqldate_to_time( $priv_row->{eventtime}, 1 ),
            LJ::mysqldate_to_time( $priv_row->{logtime},   1 ),
            0,    # allowmask 0 unpacks as security => 'private'
            $priv_row->{ditemid},
        );
        LJ::MemCache::set(
            [ $fu->userid, "log2:" . $fu->userid . ":" . $warm_now_private->jitemid ],
            $packed_priv );

        # Warm the caches needed to render $warm_ok and day navigation without
        # touching the primary, leaving $uncached's log2 row absent from memcache.
        $fu->get_daycounts(undef);
        LJ::get_logtext2( $fu, $warm_ok->jitemid );
        LJ::load_log_props2( $fu->userid, [ $warm_ok->jitemid ] );

        no warnings 'redefine';
        local *LJ::get_cluster_def_reader = sub { return undef };
        use warnings 'redefine';

        my ( $fallback_entries, $fallback_fetches ) =
            render( absorb => 1, u => $fu, remote => undef, date => date_of($warm_ok) );
        is( scalar @$fallback_entries,
            1, 'replica fallback renders only warm-confirmed visible entry' );
        is(
            $fallback_entries->[0]->{subject},
            'Warm public entry',
            'replica fallback renders the confirmed visible entry'
        );
        is( $fallback_fetches, 3,
            'replica fallback confirms candidates via get_log2_row instead of absorbing' );
    }
};

done_testing();
