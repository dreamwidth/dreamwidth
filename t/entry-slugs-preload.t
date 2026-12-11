# t/entry-slugs-preload.t
#
# Test that the recent, reading, day and month pages load the slugs used in
# entry links with one memcache lookup per page, not one per entry, and build
# the same links as loading each entry's slug on its own.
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
use DW::Request::Standard;
use HTTP::Request;
use Scalar::Util qw(reftype);
use Storable qw(dclone);

# Count memcache lookups of entry slugs (logslug:<journalid>:<jitemid> keys)
# and database queries of the logslugs table.
my %count;
my $counting = 0;
{
    no warnings 'redefine';
    my $has_logslug = sub {
        return grep { ( ref $_ ? $_->[1] : $_ ) =~ /^logslug:/ } @_;
    };
    my $get       = \&LJ::MemCache::get;
    my $get_multi = \&LJ::MemCache::get_multi;
    my $prepare   = \&DBI::db::prepare;
    *LJ::MemCache::get = sub {
        $count{get}++ if $counting && $has_logslug->( $_[0] );
        goto &$get;
    };
    *LJ::MemCache::get_multi = sub {
        $count{get_multi}++ if $counting && $has_logslug->(@_);
        goto &$get_multi;
    };
    *DBI::db::prepare = sub {
        $count{db}++ if $counting && $_[1] =~ /\bFROM logslugs\b/;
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

sub clear_memcache { LJ::MemCache::get_memcache()->{data} = {} }

# the cached slugs, by memcache key
sub cached_slugs {
    my $data = LJ::MemCache::get_memcache()->{data};
    return { map { $_ => $data->{$_} } grep { /^logslug:/ } keys %$data };
}

# Build page data with the real entry code; leave out the S2 page shell
# and JavaScript setup, which do not depend on the entries.
no warnings 'redefine';
local *LJ::S2::Page      = sub { return { base_url => 'https://journal.example', entries => [] } };
local *LJ::S2::Image_std = sub { return {} };
local *LJ::Talk::init_s2journal_js = sub { };
local *S2::get_property_value      = sub { return $_[1] eq 'num_items_recent' ? 50 : '' };
use warnings 'redefine';

# Render one page in a fresh request for $remote and return its entries and
# the lookup counts.  With $batch false, the page's LJ::Entry->preload_slugs
# call does nothing, which gives the one-entry-at-a-time loading the pages
# used before.
sub render {
    my (%args) = @_;
    my ( $batch, $remote, $page ) = @args{qw(batch remote page)};

    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );
    LJ::set_remote($remote);

    no warnings 'redefine';
    local *LJ::Entry::preload_slugs = $batch ? \&LJ::Entry::preload_slugs : sub { };
    use warnings 'redefine';

    %count    = ( get => 0, get_multi => 0, db => 0 );
    $counting = 1;
    my $p = $page->($remote);
    $counting = 0;

    return ( strip_users( $p->{entries} ), {%count} );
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

# entry links, by subject
sub links_by_subject {
    my ($entries) = @_;
    return { map { $_->{subject} => $_->{permalink_url} } @$entries };
}

# Post $n entries: every fourth is visible only to trusted users, and all but
# every third have a slug.
sub post_entries {
    my ( $u, $n ) = @_;
    my @entries;
    for my $i ( 1 .. $n ) {
        my $entry = $u->t_post_fake_entry(
            subject  => "Entry $i of $n for " . $u->user,
            security => $i % 4 == 0 ? 'friends' : 'public',
        );
        $entry->slug("entry-$i-of-$n") unless $i % 3 == 0;
        push @entries, $entry;
    }
    clear_memcache();
    return @entries;
}

with_fake_memcache {
    my $u       = temp_user();
    my $trusted = temp_user();
    $u->add_edge( $trusted, trust => { nonotify => 1 } );
    my @entries = post_entries( $u, 20 );

    my $recent = sub { LJ::S2::RecentPage( $u, $_[0], { getargs => {}, ctx => {} } ) };
    for my $viewer ( [ 'logged-out viewer', undef, 15 ], [ 'trusted viewer', $trusted, 20 ] ) {
        my ( $who, $remote, $shown ) = @$viewer;
        for my $cache (qw(warm cold)) {
            render( batch => 1, remote => $remote, page => $recent ) if $cache eq 'warm';
            clear_memcache() if $cache eq 'cold';
            my ( $lazy, $lazy_count ) = render( batch => 0, remote => $remote, page => $recent );
            my $lazy_cached = cached_slugs();
            clear_memcache() if $cache eq 'cold';
            my ( $batch, $batch_count ) = render( batch => 1, remote => $remote, page => $recent );

            my $what = "recent page, $who, $cache cache";
            is( scalar @$batch, $shown, "$what: shows $shown entries" );
            is_deeply( $batch,         $lazy,        "$what: batched entries match" );
            is_deeply( cached_slugs(), $lazy_cached, "$what: same slugs cached" );
            is( $lazy_count->{get},        $shown, "$what: one slug lookup per entry unbatched" );
            is( $batch_count->{get},       0,      "$what: no single slug lookups batched" );
            is( $batch_count->{get_multi}, 1,      "$what: one slug lookup for the page batched" );
            if ( $cache eq 'cold' ) {
                is( $lazy_count->{db},  $shown, "$what: one slug query per entry unbatched" );
                is( $batch_count->{db}, 1,      "$what: one slug query for the page batched" );
            }

            # the fixture slugs are used in the links
            my $links = links_by_subject($batch);
            like(
                $links->{ "Entry 1 of 20 for " . $u->user },
                qr{/\d{4}/\d\d/\d\d/entry-1-of-20\.html$},
                "$what: link uses the slug"
            );
            like( $links->{ "Entry 3 of 20 for " . $u->user },
                qr{/\d+\.html$}, "$what: link without a slug uses the entry id" );
        }
    }

    # a slug changed in the same request is used in later links
    {
        LJ::start_request();
        my $entry = LJ::Entry->new( $u, jitemid => $entries[0]->jitemid );
        LJ::Entry->preload_slugs( [$entry] );
        is( $entry->slug, 'entry-1-of-20', 'preloaded slug' );
        $entry->slug('a-new-slug');
        LJ::Entry->preload_slugs( [$entry] );
        like( $entry->url, qr{/a-new-slug\.html$}, 'preload keeps a slug changed since' );
        $entry->slug('entry-1-of-20');
    }

    # a slug cached by another request after the slug query is not overwritten
    {
        clear_memcache();
        LJ::start_request();
        my $entry = LJ::Entry->new( $u, jitemid => $entries[0]->jitemid );
        my $key   = [ $u->id, 'logslug:' . $u->id . ':' . $entry->jitemid ];
        no warnings 'redefine';
        my $orig = \&LJ::User::selectall_arrayref;
        local *LJ::User::selectall_arrayref = sub {
            my $rows = $orig->(@_);
            LJ::MemCache::set( $key, 'saved-meanwhile' );
            return $rows;
        };
        use warnings 'redefine';
        LJ::Entry->preload_slugs( [$entry] );
        is( LJ::MemCache::get($key), 'saved-meanwhile', 'preload keeps a slug cached meanwhile' );
    }

    # if the slug query fails, each entry loads its own slug
    {
        clear_memcache();
        my ($lazy) = render( batch => 0, remote => $trusted, page => $recent );
        clear_memcache();
        no warnings 'redefine';
        my $orig = \&LJ::User::selectall_arrayref;
        local *LJ::User::selectall_arrayref = sub {
            return undef if $_[1] =~ /\bFROM logslugs\b/;
            goto &$orig;
        };
        use warnings 'redefine';
        my ( $batch, $count ) = render( batch => 1, remote => $trusted, page => $recent );
        is_deeply( $batch, $lazy, 'recent page, slug query fails: entries match' );
        is( $count->{get}, 20, 'recent page, slug query fails: entries load their own slugs' );
    }

    # reading page: entries from two journals, on different clusters if more
    # than one is configured
    my $reader   = temp_user();
    my @journals = map { temp_user( cluster => $_ ) } @LJ::CLUSTERS[ 0, -1 ];
    for my $ju (@journals) {

        # entries posted in the same second by different journals have no
        # fixed order on the reading page
        sleep 1 if $ju == $journals[1];
        post_entries( $ju, 4 );
        $reader->add_edge( $ju, watch => { nonotify => 1 } );
    }
    my $read = sub {
        return LJ::S2::FriendsPage( $reader, $reader,
            { getargs => {}, ctx => {}, view => 'read', header => {} } );
    };
    for my $cache (qw(warm cold)) {
        render( batch => 1, remote => $reader, page => $read ) if $cache eq 'warm';
        clear_memcache() if $cache eq 'cold';
        my ( $lazy, $lazy_count ) = render( batch => 0, remote => $reader, page => $read );
        clear_memcache() if $cache eq 'cold';
        my ( $batch, $batch_count ) = render( batch => 1, remote => $reader, page => $read );
        my $what = "reading page, $cache cache";
        is( scalar @$batch, 6, "$what: shows 6 public entries" );
        is_deeply( $batch, $lazy, "$what: batched entries match" );
        is( $lazy_count->{get},        6, "$what: one slug lookup per entry unbatched" );
        is( $batch_count->{get},       0, "$what: no single slug lookups batched" );
        is( $batch_count->{get_multi}, 1, "$what: one slug lookup for the page batched" );
        is( $batch_count->{db},        2, "$what: one slug query per journal batched" )
            if $cache eq 'cold';
    }

    # day and month pages
    my ( $year, $month, $day ) = split /\D/, $entries[0]->eventtime_mysql;
    my %pages = (
        day => sub {
            return LJ::S2::DayPage( $u, $_[0],
                { getargs => {}, ctx => {}, pathextra => "/$year/$month/$day" } );
        },
        month => sub {
            my $p = LJ::S2::MonthPage( $u, $_[0],
                { getargs => {}, ctx => {}, pathextra => "/$year/$month" } );
            return { entries => [ map { @{ $_->{entries} } } @{ $p->{days} } ] };
        },
    );
    for my $name ( sort keys %pages ) {
        for my $viewer ( [ 'logged-out viewer', undef, 15 ], [ 'trusted viewer', $trusted, 20 ] ) {
            my ( $who, $remote, $shown ) = @$viewer;
            my $what = "$name page, $who";
            my ( $lazy, $lazy_count ) =
                render( batch => 0, remote => $remote, page => $pages{$name} );
            my ( $batch, $batch_count ) =
                render( batch => 1, remote => $remote, page => $pages{$name} );
            is( scalar @$batch, $shown, "$what: shows $shown entries" );
            is_deeply( $batch, $lazy, "$what: batched entries match" );
            is( $lazy_count->{get},        $shown, "$what: one slug lookup per entry unbatched" );
            is( $batch_count->{get},       0,      "$what: no single slug lookups batched" );
            is( $batch_count->{get_multi}, 1,      "$what: one slug lookup for the page batched" );
        }
    }
};

done_testing;
