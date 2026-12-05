# t/userpic-alttext-preload.t
#
# Test that the entry page fetches the icon lists of its comment posters,
# which the icons' alt and title text need, with one memcache lookup rather
# than one per poster, and that the icons, alt text and title text are the
# same as loading each poster's icons on their own.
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
use Storable qw(dclone);

# Count memcache lookups of icon lists (userpic2:<userid> keys).
my %count;
my $counting = 0;
{
    no warnings 'redefine';
    my $has_userpic2 = sub {
        return grep { ( ref $_ ? $_->[1] : $_ ) =~ /^userpic2:/ } @_;
    };
    my $get       = \&LJ::MemCache::get;
    my $get_multi = \&LJ::MemCache::get_multi;
    *LJ::MemCache::get = sub {
        $count{get}++ if $counting && $has_userpic2->( $_[0] );
        goto &$get;
    };
    *LJ::MemCache::get_multi = sub {
        $count{get_multi}++ if $counting && $has_userpic2->(@_);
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

# Icons with the same image are the same icon, so give each of a user's
# icons its own file.
sub icon {
    my ( $u, %opts ) = @_;
    my $file = "$ENV{LJHOME}/t/data/userpics/" . ( $opts{file} || 'good.jpg' );
    my $data = do { open( my $fh, '<', $file ) or die "$file: $!"; local $/; <$fh> };
    my $icon = LJ::Userpic->create( $u, data => \$data );
    $icon->set_keywords( $opts{keywords} )       if defined $opts{keywords};
    $icon->set_description( $opts{description} ) if defined $opts{description};
    $icon->make_default                          if $opts{default};
    return $icon;
}

# Render the entry page's comments in a fresh request and return each
# comment's icon and the icon-list lookup counts. With $batch false,
# LJ::Userpic->preload_user_userpics does nothing, which gives the
# one-poster-at-a-time loading used before.
sub render {
    my ( $batch, $journal, $entry ) = @_;

    LJ::start_request();
    LJ::Entry->reset_singletons;
    LJ::Userpic->reset_singletons;
    DW::Request->reset;
    my $r = DW::Request::Standard->new(
        HTTP::Request->new( GET => 'http://localhost/' . $entry->ditemid . '.html' ) );

    no warnings 'redefine';
    local *LJ::Userpic::preload_user_userpics =
        $batch ? \&LJ::Userpic::preload_user_userpics : sub { };
    use warnings 'redefine';

    my $ctx = [];
    local $LJ::S2::CURR_CTX = $ctx;

    %count    = ( get => 0, get_multi => 0 );
    $counting = 1;
    my $page = LJ::S2::EntryPage(
        $journal, undef,
        {
            getargs => {},
            ctx     => $ctx,
            r       => $r,
            ljentry => LJ::Entry->new( $journal, jitemid => $entry->jitemid )
        }
    );
    $counting = 0;

    my @icons;
    my @todo = @{ $page->{comments} };
    while ( my $c = shift @todo ) {
        push @todo, @{ $c->{replies} || [] };
        my $pic = $c->{userpic};
        push @icons,
            [
            $c->{talkid},
            $pic
            ? map { $_ // '' } @$pic{qw( url width height alttext )},
            $pic->{extra}{title}
            : ()
            ];
    }
    return ( [ sort { $a->[0] <=> $b->[0] } @icons ], {%count} );
}

with_fake_memcache {
    my $journal = temp_user();
    my $entry   = $journal->t_post_fake_entry( subject => 'Entry with comments' );

    # a poster commenting with a keyword and a description
    my $kw = temp_user();
    icon( $kw, keywords => 'smile', description => 'A smiling face & more' );
    $entry->t_enter_comment( u => $kw, picture_keyword => 'smile' );

    # a poster commenting with their default icon
    my $def = temp_user();
    icon( $def, keywords => 'other' );
    icon( $def, keywords => 'main', description => 'My default', default => 1, file => 'good.png' );
    $entry->t_enter_comment( u => $def );

    # a poster whose icon has no keywords, picked by its pic# keyword
    my $nokw     = temp_user();
    my $nokw_pic = icon( $nokw, description => 'No keywords here' );
    $entry->t_enter_comment( u => $nokw, picture_keyword => 'pic#' . $nokw_pic->picid );

    # a poster using different icons in two comments, one without a description
    my $two = temp_user();
    icon( $two, keywords => 'first', description => 'First icon' );
    icon( $two, keywords => 'second', default => 1, file => 'good.png' );
    my $c1 = $entry->t_enter_comment( u => $two, picture_keyword => 'first' );
    $entry->t_enter_comment( u => $two, picture_keyword => 'second', parent => $c1 );

    # a poster without icons, and an anonymous comment
    my $plain = temp_user();
    $entry->t_enter_comment( u => $plain );
    $entry->t_enter_comment( u => undef );

    my $with_icons = 4;    # distinct posters whose comments show icons

    for my $cache (qw(warm cold)) {
        render( 1, $journal, $entry ) if $cache eq 'warm';
        clear_memcache() if $cache eq 'cold';
        my ( $lazy, $lazy_count ) = render( 0, $journal, $entry );
        clear_memcache() if $cache eq 'cold';
        my ( $batch, $batch_count ) = render( 1, $journal, $entry );

        my $what = "$cache cache";
        is( scalar @$batch,                     7, "$what: 7 comments" );
        is( scalar( grep { @$_ > 1 } @$batch ), 5, "$what: 5 comments show icons" );
        is_deeply( $batch, $lazy, "$what: same icons, alt text and title text" );
        is( $lazy_count->{get}, $with_icons, "$what: unbatched, one icon list lookup per poster" );

        if ( $cache eq 'warm' ) {
            is( $batch_count->{get},       0, "$what: batched, no single icon list lookups" );
            is( $batch_count->{get_multi}, 1, "$what: batched, one icon list lookup" );
            note "userpic2 gets: before $lazy_count->{get}, "
                . "after $batch_count->{get} + $batch_count->{get_multi} get_multi";
        }
        else {
            # a cold cache leaves each poster to load their own icon list
            is( $batch_count->{get}, $with_icons, "$what: posters load their own icon lists" );
        }

        my %alt  = map { $_->[0] => $_->[4] } grep { @$_ > 1 } @$batch;
        my @alts = sort values %alt;
        like( "@alts", qr/A smiling face &amp; more \(smile\)/, "$what: keyword alt text" );
        like( "@alts", qr/My default \(Default\)/,              "$what: default icon alt text" );
        like( "@alts", qr/No keywords here \(pic#\d+\)/,        "$what: icon without keywords" );
        like( "@alts", qr/First icon \(first\)/, "$what: first comment-specific icon" );
        like( "@alts", qr/: \(second\)/,         "$what: icon without description" );
    }

    # an icon change after the preload is seen
    {
        LJ::start_request();
        my $u = LJ::load_userid( $kw->id );
        LJ::Userpic->preload_user_userpics( [$u] );
        my ($pic) = grep { $_->keywords eq 'smile' } LJ::Userpic->load_user_userpics($u);
        LJ::start_request();
        $u = LJ::load_userid( $kw->id );
        LJ::Userpic->preload_user_userpics( [$u] );
        LJ::Userpic->new( $u, $pic->picid )->set_description('Changed');
        LJ::Userpic->reset_singletons;
        is(
            LJ::Userpic->new( $u, $pic->picid )->description,
            'Changed',
            'a description change after the preload is seen'
        );
    }

    # a preloaded icon list is not used when memcache reads are turned off
    {
        LJ::start_request();
        my $u = LJ::load_userid( $kw->id );
        my ($pic) = grep { $_->keywords eq 'smile' } LJ::Userpic->load_user_userpics($u);
        $u->do(
            "UPDATE userpic2 SET description=? WHERE userid=? AND picid=?",
            undef, 'Only in the database',
            $u->id, $pic->picid
        );
        LJ::start_request();
        LJ::Userpic->reset_singletons;
        $u = LJ::load_userid( $kw->id );
        LJ::Userpic->preload_user_userpics( [$u] );
        my $desc = LJ::DB::no_cache( sub { LJ::Userpic->new( $u, $pic->picid )->description } );
        is( $desc, 'Only in the database', 'no_cache reads the icon list from the database' );
        LJ::Userpic->new( $u, $pic->picid )->set_description('Changed');
    }

    # icon lists already loaded in the request are not fetched again
    {
        LJ::start_request();
        my @us = map { LJ::load_userid( $_->id ) } $kw, $def;
        LJ::Userpic->load_user_userpics($_) foreach @us;
        %count    = ( get => 0, get_multi => 0 );
        $counting = 1;
        LJ::Userpic->preload_user_userpics( \@us );
        $counting = 0;
        is( $count{get_multi}, 0, 'loaded icon lists are not fetched again' );
    }
};

done_testing();
