# t/userpic-info-preload.t
#
# Test that comment pages and the reading page fetch the icon info of all
# posters with one memcache lookup, not one per poster, and pick the same
# icons as fetching each poster's icon info on its own.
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
use LJ::Test qw(temp_user with_fake_memcache);
use LJ::S2;
use LJ::Userpic;
use DW::Request::Standard;
use HTTP::Request;
use Scalar::Util qw(reftype);
use Storable qw(dclone);

# Count memcache lookups of icon info (upicinf:<userid> keys).
my %count;
my $counting = 0;
{
    no warnings 'redefine';
    my $has_upicinf = sub {
        return grep { ( ref $_ ? $_->[1] : $_ ) =~ /^upicinf:/ } @_;
    };
    my $get       = \&LJ::MemCache::get;
    my $get_multi = \&LJ::MemCache::get_multi;
    *LJ::MemCache::get = sub {
        $count{get}++ if $counting && $has_upicinf->( $_[0] );
        goto &$get;
    };
    *LJ::MemCache::get_multi = sub {
        $count{get_multi}++ if $counting && $has_upicinf->(@_);
        goto &$get_multi;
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

# Run $code in a fresh request and return its result and the lookup counts.
# With $batch false, LJ::User->preload_userpic_info does nothing, which
# gives the one-poster-at-a-time loading used before.
sub run {
    my ( $batch, $code ) = @_;

    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );

    no warnings 'redefine';
    local *LJ::User::preload_userpic_info = $batch ? \&LJ::User::preload_userpic_info : sub { };
    use warnings 'redefine';

    %count    = ( get => 0, get_multi => 0 );
    $counting = 1;
    my $ret = $code->();
    $counting = 0;

    return ( strip_users($ret), {%count} );
}

# Copy data without attached user objects: their DB handle and cache fields
# depend on what ran before, not on how icons were loaded.
sub strip_users {
    my ($data) = @_;
    if ( ref $data eq 'ARRAY' ) {
        return [ map { strip_users($_) } @$data ];
    }
    if ( ( reftype($data) // '' ) eq 'HASH' ) {
        return {
            map  { $_ => strip_users( $data->{$_} ) }
            grep { $_ ne '_u' && $_ ne 'upost' && $_ ne 'u' } keys %$data
        };
    }
    return $data;
}

my $icon_file = "$ENV{LJHOME}/t/data/userpics/good.jpg";
my $icon_data = do { open( my $fh, '<', $icon_file ) or die $!; local $/; <$fh> };

# a user with one icon, keyword "icon of <user>"
sub user_with_icon {
    my $u    = temp_user();
    my $icon = LJ::Userpic->create( $u, data => \$icon_data );
    $icon->set_keywords( 'icon of ' . $u->user );
    return $u;
}

with_fake_memcache {
    my $journal = temp_user();
    my $entry   = $journal->t_post_fake_entry( subject => 'Entry with comments' );

    # five posters with icons, one of them commenting twice, one poster
    # without icons, and an anonymous comment
    my @posters = map { user_with_icon() } 1 .. 5;
    my $no_icon = temp_user();
    for my $u ( @posters, $posters[0] ) {
        $entry->t_enter_comment( u => $u, picture_keyword => 'icon of ' . $u->user );
    }
    $entry->t_enter_comment( u => $no_icon, picture_keyword => 'no such icon' );
    $entry->t_enter_comment( u => undef );
    my $distinct = @posters + 1;

    my $comments = sub {
        my %users;
        my %pics;
        my @tree = LJ::Talk::load_comments( $journal, undef, 'L', $entry->jitemid,
            { userref => \%users, userpicref => \%pics } );
        my @flat;
        my @todo = @tree;
        while ( my $c = shift @todo ) {
            push @flat, { map { $_ => $c->{$_} } qw(talkid posterid picid pickw) };
            push @todo, @{ $c->{children} || [] };
        }
        return { comments => [ sort { $a->{talkid} <=> $b->{talkid} } @flat ], pics => \%pics };
    };

    for my $cache (qw(warm cold)) {
        run( 1, $comments ) if $cache eq 'warm';
        clear_memcache() if $cache eq 'cold';
        my ( $lazy, $lazy_count ) = run( 0, $comments );
        clear_memcache() if $cache eq 'cold';
        my ( $batch, $batch_count ) = run( 1, $comments );

        my $what = "comments, $cache cache";
        is( scalar @{ $batch->{comments} }, 8, "$what: 8 comments" );
        is_deeply( $batch, $lazy, "$what: batched icons match" );
        is( $lazy_count->{get}, $distinct, "$what: one icon info lookup per poster unbatched" );
        if ( $cache eq 'warm' ) {
            is( $batch_count->{get},       0, "$what: no single icon info lookups batched" );
            is( $batch_count->{get_multi}, 1, "$what: one icon info lookup batched" );
        }
        else {
            # a cold cache leaves each poster to load their own icon info
            is( $batch_count->{get}, $distinct, "$what: posters load their own icon info" );
        }

        # the fixture icons are picked
        my %by_poster = map { $_->{posterid} => $_ } @{ $batch->{comments} };
        for my $u ( $posters[0], $posters[-1] ) {
            my $c = $by_poster{ $u->id };
            is( $c->{pickw}, 'icon of ' . $u->user, "$what: keyword of " . $u->user );
            is(
                $c->{picid},
                LJ::Userpic->new_from_keyword( $u, $c->{pickw} )->picid,
                "$what: icon of " . $u->user
            );
        }
    }

    # icon info already loaded in the request is not fetched again
    {
        my ( undef, $count ) = run(
            1,
            sub {
                $counting = 0;
                $_->get_userpic_info foreach @posters;
                $counting = 1;
                return $comments->();
            }
        );
        is( $count->{get},       0, 'loaded icon info is not fetched again' );
        is( $count->{get_multi}, 1, 'the remaining poster is fetched in a batch' );
    }

    # reading page: entries by journals using their icons
    my $reader = temp_user();
    for my $u (@posters) {
        my $e = $u->t_post_fake_entry( subject => 'Entry by ' . $u->user );
        $e->set_prop( picture_mapid => $u->get_mapid_from_keyword( 'icon of ' . $u->user ) );
        $reader->add_edge( $u, watch => { nonotify => 1 } );
        sleep 1;    # entries posted in the same second have no fixed order
    }
    my $read = sub {
        my $p = LJ::S2::FriendsPage( $reader, $reader,
            { getargs => {}, ctx => {}, view => 'read', header => {} } );
        return $p->{entries};
    };
    run( 1, $read );    # fill memcache
    my ( $lazy,  $lazy_count )  = run( 0, $read );
    my ( $batch, $batch_count ) = run( 1, $read );
    is( scalar @$batch, 5, 'reading page shows 5 entries' );
    is_deeply( $batch, $lazy, 'reading page: batched entries match' );
    is( scalar( grep { $_->{userpic}{url} } @$batch ), 5, 'reading page: entries show icons' );
    is( $lazy_count->{get},        5, 'reading page: one icon info lookup per poster unbatched' );
    is( $batch_count->{get},       0, 'reading page: no single icon info lookups batched' );
    is( $batch_count->{get_multi}, 1, 'reading page: one icon info lookup batched' );

    # A poster whose entry uses the default icon never needs their icon info:
    # it is fetched with the others, but not decoded or loaded from the
    # database, so old-format cached data is left alone as before.
    my $plain = user_with_icon();
    $plain->t_post_fake_entry( subject => 'Entry with the default icon' );
    $reader->add_edge( $plain, watch => { nonotify => 1 } );
    my $plain_key = [ $plain->id, 'upicinf:' . $plain->id ];
    my $decoded   = sub {
        my ($batch) = @_;
        my $calls = 0;
        no warnings 'redefine';
        my $orig = \&LJ::User::get_userpic_info;
        local *LJ::User::get_userpic_info = sub {
            $calls++ if $_[0]->id == $plain->id;
            goto &$orig;
        };
        use warnings 'redefine';
        LJ::MemCache::set( $plain_key, { old => 'format' } );
        my ($entries) = run( $batch, $read );
        return ( $entries, $calls, LJ::MemCache::get($plain_key) );
    };
    my ( $plain_lazy,  $lazy_calls,  $lazy_left )  = $decoded->(0);
    my ( $plain_batch, $batch_calls, $batch_left ) = $decoded->(1);
    is_deeply( $plain_batch, $plain_lazy, 'reading page with a default icon: entries match' );
    is( $lazy_calls,  0, 'default icon: icon info not used unbatched' );
    is( $batch_calls, 0, 'default icon: icon info not used batched' );
    is_deeply( $batch_left, $lazy_left, 'default icon: cached icon info left alone' );

    # a style that shows no icons does not fetch icon info
    {
        no warnings 'redefine';
        local *S2::get_property_value = sub {
            return $_[1] eq 'userpics_position' ? 'none' : $_[1] eq 'num_items_recent' ? 50 : '';
        };
        use warnings 'redefine';
        my ( undef, $count ) = run( 1, $read );
        is( $count->{get_multi} + $count->{get}, 0, 'no icons shown: no icon info lookups' );
    }

    # a style that shows community icons on community entries does not fetch
    # the posters' icon info for them
    {
        my $comm_reader = temp_user();
        my $comm        = LJ::Test::temp_comm();
        $_->t_post_fake_comm_entry( $comm, subject => 'Community entry by ' . $_->user )
            foreach @posters[ 0, 1 ];
        $comm_reader->add_edge( $comm, watch => { nonotify => 1 } );
        no warnings 'redefine';
        local *S2::get_property_value = sub {
            return $_[1] eq 'use_shared_pic' ? 1 : $_[1] eq 'num_items_recent' ? 50 : '';
        };
        use warnings 'redefine';
        my ( $entries, $count ) = run(
            1,
            sub {
                my $p = LJ::S2::FriendsPage( $comm_reader, $comm_reader,
                    { getargs => {}, ctx => {}, view => 'read', header => {} } );
                return $p->{entries};
            }
        );
        is( scalar @$entries,                    2, 'community icons: 2 entries' );
        is( $count->{get_multi} + $count->{get}, 0, 'community icons: no icon info lookups' );
    }

    # with memcache reads turned off, preloaded icon info is not used
    {
        my $u = $posters[2];
        my ($found) = run(
            1,
            sub {
                LJ::User->preload_userpic_info( [$u] );
                my ($icon) = LJ::Userpic->load_user_userpics($u);
                {
                    # change the keyword without clearing the preloaded data
                    no warnings 'redefine';
                    local *LJ::Userpic::delete_cache = sub { };
                    $icon->set_keywords('changed under no_cache');
                }
                local $LJ::MemCache::GET_DISABLED = 1;
                my $picid = $u->get_picid_from_keyword( 'changed under no_cache', 0 );
                $icon->set_keywords( 'icon of ' . $u->user );
                return [ $picid, $icon->picid ];
            }
        );
        is( $found->[0], $found->[1], 'memcache reads off: icon info comes from the database' );
    }

    # an icon change after preloading is seen in the same request
    {
        my $u = $posters[1];
        my ($changed) = run(
            1,
            sub {
                LJ::User->preload_userpic_info( [$u] );
                my ($icon) = LJ::Userpic->load_user_userpics($u);
                $icon->set_keywords('changed keyword');
                return [ $u->get_picid_from_keyword( 'changed keyword', 0 ), $icon->picid ];
            }
        );
        is( $changed->[0], $changed->[1], 'icon change after preloading is seen' );
    }
};

done_testing;
