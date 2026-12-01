# t/s2-entry-poster-preload.t
#
# Test that the recent and day pages of a community load the users who posted
# its entries with one memcache lookup per page, not one per poster, and show
# the same entries as loading each poster on its own.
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

# Count memcache lookups and database queries that load any of the posters.
my %posterid;
my %count;
my $counting = 0;
{
    no warnings 'redefine';
    my $has_poster = sub {
        return grep { ( ref $_ ? $_->[1] : $_ ) =~ /^userid:(\d+)$/ && $posterid{$1} } @_;
    };
    my $get       = \&LJ::MemCache::get;
    my $get_multi = \&LJ::MemCache::get_multi;
    my $raw       = \&LJ::_load_user_raw;
    *LJ::MemCache::get = sub {
        $count{memcache}++ if $counting && $has_poster->( $_[0] );
        goto &$get;
    };
    *LJ::MemCache::get_multi = sub {
        $count{memcache}++ if $counting && $has_poster->(@_);
        goto &$get_multi;
    };

    # Calls to the user row loader, not SQL statements: for up to ten ids it
    # reads each row with its own HANDLER statement on one connection.
    *LJ::_load_user_raw = sub {
        my $ids = ref $_[2] ? $_[2] : [ $_[2] ];
        $count{db}++ if $counting && $_[1] eq 'userid' && grep { $posterid{$_} } @$ids;
        goto &$raw;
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
local *S2::get_property_value      = sub { return $_[1] eq 'num_items_recent' ? 50 : '' };
use warnings 'redefine';

# Render one page in a fresh request for $remote and return its entries and
# the lookup counts.  With $batch false, the page builders' LJ::load_userids
# call does nothing, which gives the one-poster-at-a-time loading the pages
# used before.
sub render {
    my (%args) = @_;
    my ( $batch, $remote, $page ) = @args{qw(batch remote page)};

    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );
    LJ::set_remote($remote);

    my $load_userids = \&LJ::load_userids;
    no warnings 'redefine';
    local *LJ::load_userids = sub {
        return {} if !$batch && ( caller(0) )[1] =~ m{/LJ/S2/(?:Recent|Day)Page\.pm$};
        goto &$load_userids;
    };
    use warnings 'redefine';

    %count    = ( memcache => 0, db => 0 );
    $counting = 1;
    my $p = $page->($remote);
    $counting = 0;

    return ( strip_users( $p->{entries} ), {%count} );
}

# Copy page data without the attached user objects: their DB handle and
# cache fields depend on what ran before, not on how users were loaded.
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

with_fake_memcache {
    my $comm   = temp_comm();
    my $member = temp_user();
    $member->join_community($comm);

    # Five posters with two entries each, one entry of each visible only to
    # members.  One poster is suspended, so only viewers allowed to see
    # suspended content see their entries, and one is expunged.
    my @posters = map { temp_user() } 1 .. 5;
    $posterid{ $_->id } = 1 foreach @posters;
    for my $poster (@posters) {
        for my $security (qw(public friends)) {
            $poster->t_post_fake_comm_entry(
                $comm,
                subject  => "$security entry by " . $poster->user,
                security => $security,
            );
        }
    }
    $posters[3]->set_statusvis('S');
    $posters[4]->set_statusvis('X');

    my ( $year, $month, $day ) =
        split /\D/, LJ::Entry->new( $comm, jitemid => 1 )->eventtime_mysql;
    my %pages = (
        'recent page' => sub { LJ::S2::RecentPage( $comm, $_[0], { getargs => {}, ctx => {} } ) },
        'day page'    => sub {
            LJ::S2::DayPage( $comm, $_[0],
                { getargs => {}, ctx => {}, pathextra => "/$year/$month/$day" } );
        },
    );

    for my $name ( sort keys %pages ) {
        my $page = $pages{$name};
        for my $viewer ( [ 'logged-out viewer', undef, 4 ], [ 'member', $member, 8 ] ) {
            my ( $who, $remote, $shown ) = @$viewer;
            for my $cache (qw(warm cold)) {
                render( batch => 1, remote => $remote, page => $page ) if $cache eq 'warm';
                clear_memcache() if $cache eq 'cold';
                my ( $lazy, $lazy_count ) = render( batch => 0, remote => $remote, page => $page );
                clear_memcache() if $cache eq 'cold';
                my ( $batch, $batch_count ) =
                    render( batch => 1, remote => $remote, page => $page );

                my $what = "$name, $who, $cache cache";
                is( scalar @$batch, $shown, "$what: shows $shown entries" );
                ok(
                    !( grep { $_->{subject} =~ $posters[3]->user } @$batch ),
                    "$what: hides entries by the suspended poster"
                );
                is_deeply( $batch, $lazy, "$what: batched entries match" );
                is( $lazy_count->{memcache},  5, "$what: one poster lookup per poster unbatched" );
                is( $batch_count->{memcache}, 1, "$what: one poster lookup for the page batched" );

                if ( $cache eq 'cold' ) {
                    is( $lazy_count->{db},  5, "$what: one user loader call per poster unbatched" );
                    is( $batch_count->{db}, 1, "$what: one user loader call for the page batched" );
                }
            }
        }
    }
};

done_testing();
