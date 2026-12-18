# t/entry-tags-preload.t
#
# Test that the recent, reading, day and month pages load entry tags with one
# memcache lookup per page, not one per entry, and show the same tags as
# loading each entry's tags on its own.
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

# Count memcache lookups of entry tags (logtag:<journalid>:<jitemid> keys).
my %count;
my $counting = 0;
{
    no warnings 'redefine';
    my $has_logtag = sub {
        return grep { ( ref $_ ? $_->[1] : $_ ) =~ /^logtag:/ } @_;
    };
    my $get       = \&LJ::MemCache::get;
    my $get_multi = \&LJ::MemCache::get_multi;
    *LJ::MemCache::get = sub {
        $count{get}++ if $counting && $has_logtag->( $_[0] );
        goto &$get;
    };
    *LJ::MemCache::get_multi = sub {
        $count{get_multi}++ if $counting && $has_logtag->(@_);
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
# and JavaScript setup, which do not depend on the entries.  Tag
# compatibility mode also adds each entry's tags to its text.
no warnings 'redefine';
local *LJ::S2::Page = sub {
    $_[1]->{enable_tags_compatibility} = 1;
    return { base_url => 'https://journal.example', entries => [] };
};
local *LJ::S2::Image_std           = sub { return {} };
local *LJ::Talk::init_s2journal_js = sub { };
local *S2::get_property_value      = sub { return $_[1] eq 'num_items_recent' ? 50 : '' };
local *LJ::S2::get_tags_text = sub {
    return ' Tags: ' . join( ', ', map { $_->{name} } @{ $_[1] } );
};
use warnings 'redefine';

# Render one page in a fresh request for $remote and return its entries, the
# lookup counts, and the request-cached tag list of each journal afterwards.
# With $batch false, the page's LJ::Entry->preload_tags call does nothing,
# which gives the one-entry-at-a-time loading the pages used before.
# $before runs in the request before the page is built.
sub render {
    my (%args) = @_;
    my ( $batch, $remote, $page, $before ) = @args{qw(batch remote page before)};

    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );
    LJ::set_remote($remote);

    no warnings 'redefine';
    local *LJ::Entry::preload_tags = $batch ? \&LJ::Entry::preload_tags : sub { };
    use warnings 'redefine';

    $before->() if $before;
    %count    = ( get => 0, get_multi => 0 );
    $counting = 1;
    my $p = $page->($remote);
    $counting = 0;

    my %usertags = map {
        my $tags = DW::Cache->request->get( 'usertags', $_->{journal}{_u}->id );
        ( $_->{journal}{username} => [ sort keys %{ $tags || {} } ] )
    } @{ $p->{entries} };

    return ( strip_users( $p->{entries} ), {%count}, \%usertags );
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

# tag names shown on each entry, by subject
sub tags_by_subject {
    my ($entries) = @_;
    return {
        map {
            $_->{subject} => [ map { $_->{name} } @{ $_->{tags} } ]
        } @$entries
    };
}

# Post $n entries: every fourth is visible only to trusted users and has a
# "secret" tag, every fifth has no tags, the rest share "common".
sub post_entries {
    my ( $u, $n ) = @_;
    my @entries;
    for my $i ( 1 .. $n ) {
        my $locked = $i % 4 == 0;
        my $entry  = $u->t_post_fake_entry(
            subject  => "Entry $i of $n for " . $u->user,
            security => $locked ? 'friends' : 'public',
        );
        my @tags = $i % 5 == 0 ? () : ( 'common', "tag $i", $locked ? 'secret' : () );
        LJ::Tags::update_logtags( $u, $entry->jitemid,
            { set_string => join( ', ', @tags ), remote => $u } )
            if @tags;
        push @entries, $entry;
    }
    clear_memcache();
    return @entries;
}

sub recent_page {
    my ( $u, $remote ) = @_;
    return LJ::S2::RecentPage( $u, $remote, { getargs => {}, ctx => {} } );
}

with_fake_memcache {
    my $u       = temp_user();
    my $trusted = temp_user();
    my $other   = temp_user();
    $u->add_edge( $trusted, trust => { nonotify => 1 } );
    my @entries = post_entries( $u, 20 );

    my $recent = sub { recent_page( $u, @_ ) };
    for my $viewer ( [ 'logged-out viewer', undef, 15 ], [ 'trusted viewer', $trusted, 20 ] ) {
        my ( $who, $remote, $shown ) = @$viewer;
        for my $cache (qw(warm cold)) {
            render( batch => 1, remote => $remote, page => $recent ) if $cache eq 'warm';
            clear_memcache() if $cache eq 'cold';
            my ( $lazy, $lazy_count, $lazy_usertags ) =
                render( batch => 0, remote => $remote, page => $recent );
            clear_memcache() if $cache eq 'cold';
            my ( $batch, $batch_count, $batch_usertags ) =
                render( batch => 1, remote => $remote, page => $recent );

            my $what = "recent page, $who, $cache cache";
            is( scalar @$batch, $shown, "$what: shows $shown entries" );
            is_deeply( $batch,          $lazy,          "$what: batched entries match" );
            is_deeply( $batch_usertags, $lazy_usertags, "$what: request tag cache matches" );
            is( $lazy_count->{get_multi},  $shown, "$what: one tag lookup per entry unbatched" );
            is( $batch_count->{get_multi}, 1,      "$what: one tag lookup for the page batched" );
            is( $batch_count->{get},       0,      "$what: no single tag lookups batched" );

            # the fixture tags are shown, and only on entries the viewer sees
            my $tags = tags_by_subject($batch);
            is_deeply(
                $tags->{ "Entry 1 of 20 for " . $u->user },
                [ 'common', 'tag 1' ],
                "$what: public entry shows its tags"
            );
            is_deeply( $tags->{ "Entry 5 of 20 for " . $u->user }, [], "$what: untagged entry" );
            if ($remote) {
                is_deeply(
                    $tags->{ "Entry 4 of 20 for " . $u->user },
                    [ 'common', 'secret', 'tag 4' ],
                    "$what: locked entry shows its tags"
                );
                my ($locked) = grep { $_->{subject} eq "Entry 4 of 20 for " . $u->user } @$batch;
                like(
                    $locked->{text},
                    qr/ Tags: common, secret, tag 4$/,
                    "$what: tags appended to text"
                );
            }
            else {
                ok( !( grep { $_ eq 'secret' } map { @$_ } values %$tags ),
                    "$what: no locked tags shown" );
            }
        }

        # A tag view filters the journal's request-cached tag list for the
        # viewer (LJ::Tags::get_usertags deletes from it) before the page is
        # built.  Batching must show the same tags and leave the same list.
        my $filter = sub { LJ::Tags::get_usertags( $u, { remote => $remote } ) };
        my ( $lazy, undef, $lazy_usertags ) =
            render( batch => 0, remote => $remote, page => $recent, before => $filter );
        my ( $batch, undef, $batch_usertags ) =
            render( batch => 1, remote => $remote, page => $recent, before => $filter );
        is_deeply( $batch, $lazy, "recent page, $who, after tag filtering: entries match" );
        is_deeply( $batch_usertags, $lazy_usertags,
            "recent page, $who, after tag filtering: request tag cache matches" );
    }

    # smaller batches: one lookup per batch
    {
        local $LJ::Entry::PRELOAD_TAGS_BATCH = 7;
        my ($lazy) = render( batch => 0, remote => $trusted, page => $recent );
        my ( $batch, $count ) = render( batch => 1, remote => $trusted, page => $recent );
        is_deeply( $batch, $lazy, 'recent page, batches of 7: entries match' );
        is( $count->{get_multi}, 3, 'recent page, batches of 7: three tag lookups' );
    }

    # if loading the tags in a batch fails, each entry loads its own
    {
        my ($lazy) = render( batch => 0, remote => $trusted, page => $recent );
        no warnings 'redefine';
        my $orig  = \&LJ::Tags::get_logtagsmulti;
        my $calls = 0;
        local *LJ::Tags::get_logtagsmulti = sub { return undef if $calls++ == 0; goto &$orig };
        use warnings 'redefine';
        my ( $batch, $count ) = render( batch => 1, remote => $trusted, page => $recent );
        is_deeply( $batch, $lazy, 'recent page, batch load fails: entries match' );
        is( $count->{get_multi}, 20, 'recent page, batch load fails: entries load their own tags' );
    }

    # preloaded tags are used once, so later lookups see tag changes
    {
        LJ::start_request();
        my $entry = LJ::Entry->new( $u, jitemid => $entries[0]->jitemid );
        LJ::Entry->preload_tags( [$entry] );
        my $tags = $entry->take_preloaded_logtags;
        is_deeply(
            [ sort values %{ $tags->{ $entry->jitemid } } ],
            [ 'common', 'tag 1' ],
            'take_preloaded_logtags returns the entry tags'
        );
        is( $entry->take_preloaded_logtags, undef, 'take_preloaded_logtags returns them once' );
    }

    # a batch over two journals on one cluster, one of whose tag lists is
    # already loaded in the request, must not add that journal's counts again
    {
        my ( $warm, $cold ) = map { temp_user( cluster => $LJ::CLUSTERS[0] ) } 1 .. 2;
        my @batch = ( post_entries( $warm, 2 ), post_entries( $cold, 2 ) );
        LJ::start_request();
        my $uses = sub {
            my $tags = LJ::Tags::get_usertags($warm);
            return { map { $tags->{$_}{name} => $tags->{$_}{uses} } keys %$tags };
        };
        my $before = $uses->();
        is( $before->{common}, 2, 'warm journal: tag counts loaded' );
        LJ::Entry->preload_tags(
            [ map { LJ::Entry->new( $_->journal, jitemid => $_->jitemid ) } @batch ] );
        is_deeply( $uses->(), $before, 'warm journal: batch keeps its tag counts' );
    }

    # if loading the keywords of two journals at once fails, neither is
    # cached as having no tags, and their entries load their own tags
    {
        my @two   = map { temp_user( cluster => $LJ::CLUSTERS[0] ) } 1 .. 2;
        my @batch = map { post_entries( $_, 2 ) } @two;
        LJ::start_request();
        no warnings 'redefine';
        my $orig = \&DBI::db::selectall_arrayref;
        local *DBI::db::selectall_arrayref = sub {
            return $_[0]->set_err( 1, 'combined keyword query failed' )
                if $_[1] =~ /FROM userkeywords WHERE userid IN \(\d+,\d+\)/;
            goto &$orig;
        };
        use warnings 'redefine';
        my @entries = map { LJ::Entry->new( $_->journal, jitemid => $_->jitemid ) } @batch;
        LJ::Entry->preload_tags( \@entries );
        is( $entries[0]->take_preloaded_logtags,
            undef, 'keyword lookup fails: tags left to get_logtags' );
        is( LJ::MemCache::get( [ $two[0]->id, 'tags:' . $two[0]->id ] ),
            undef, 'keyword lookup fails: no tags cached' );
        my $jitemid = $entries[0]->jitemid;
        is_deeply(
            [ sort values %{ LJ::Tags::get_logtags( $two[0], $jitemid )->{$jitemid} } ],
            [ 'common', 'tag 1' ],
            'keyword lookup fails: get_logtags loads the tags'
        );
    }

    # likewise if there is no database reader for the keywords
    {
        my $u     = temp_user( cluster => $LJ::CLUSTERS[0] );
        my @batch = post_entries( $u, 1 );
        LJ::start_request();
        no warnings 'redefine';
        my $orig  = \&LJ::get_cluster_def_reader;
        my $calls = 0;
        local *LJ::get_cluster_def_reader = sub { return undef unless $calls++; goto &$orig };
        use warnings 'redefine';
        my $entry = LJ::Entry->new( $u, jitemid => $batch[0]->jitemid );
        LJ::Entry->preload_tags( [$entry] );
        is( $entry->take_preloaded_logtags, undef, 'no keyword reader: tags left to get_logtags' );
        is( LJ::MemCache::get( [ $u->id, 'tags:' . $u->id ] ),
            undef, 'no keyword reader: no tags cached' );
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
        $ju->add_edge( $reader, trust => { nonotify => 1 } );
    }
    my $read = sub {
        return LJ::S2::FriendsPage( $reader, $reader,
            { getargs => {}, ctx => {}, view => 'read', header => {} } );
    };
    render( batch => 1, remote => $reader, page => $read );    # fill memcache
    my ( $lazy,  $lazy_count )  = render( batch => 0, remote => $reader, page => $read );
    my ( $batch, $batch_count ) = render( batch => 1, remote => $reader, page => $read );
    is( scalar @$batch, 8, 'reading page shows 8 entries' );
    is( scalar( grep { $_ eq 'secret' } map { @$_ } values %{ tags_by_subject($batch) } ),
        2, 'reading page shows the locked entries tags' );
    is_deeply( $batch, $lazy, 'reading page: batched entries match' );
    is( $lazy_count->{get_multi},  8, 'reading page: one tag lookup per entry unbatched' );
    is( $batch_count->{get_multi}, 1, 'reading page: one tag lookup for the page batched' );

    # if the batch could not load one journal's tag list, that journal's
    # entries load their own tags
    {
        my $failed = $journals[1]->id;
        no warnings 'redefine';
        my $orig = \&LJ::Tags::get_usertagsmulti;
        local *LJ::Tags::get_usertagsmulti = sub {
            my $res = $orig->(@_);
            if ( @_ > 1 ) {
                delete $res->{$failed};
                DW::Cache->request->remove( 'usertags', $failed );
            }
            return $res;
        };
        use warnings 'redefine';
        my ($partial) = render( batch => 1, remote => $reader, page => $read );
        is_deeply( $partial, $lazy, 'reading page, one tag list fails: entries match' );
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
            is( $lazy_count->{get_multi},  $shown, "$what: one tag lookup per entry unbatched" );
            is( $batch_count->{get_multi}, 1,      "$what: one tag lookup for the page batched" );
        }
    }
};

done_testing;
