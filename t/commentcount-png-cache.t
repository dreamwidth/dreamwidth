#!/usr/bin/perl
#
# t/commentcount-png-cache.t
#
# The comment-count image is rendered once per count and served from cache
# after that; a new count renders a new image.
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
use LJ::Test qw(temp_user routing_request with_fake_memcache);
use Image::Magick;
use DW::Controller::CommentCount;

# Count renders, passing every call through to ImageMagick.
my $renders = 0;
{
    no warnings qw(redefine once);
    my $new = Image::Magick->can('new');
    *Image::Magick::new = sub { $renders++; return $new->(@_) };
}

sub fetch {
    my ($query) = @_;
    my $r = routing_request("http://www.example.com/tools/commentcount?$query");
    is( $r->status, 200, "$query: image served" );
    return $r->response_content;
}

# Pixel signature, so a fresh render can be compared with a cached copy:
# ImageMagick stamps each PNG with its creation time.
sub signature {
    my $image = Image::Magick->new;
    $renders--;
    $image->BlobToImage( $_[0] );
    return $image->Get('signature');
}

with_fake_memcache {
    $renders = 0;
    my $first  = fetch('samplecount=23');
    my $second = fetch('samplecount=23');
    like( $first, qr/^\x89PNG/, 'response is a PNG' );
    is( $renders, 1,      'same count twice renders once' );
    is( $second,  $first, 'same count twice gives identical bytes' );

    $renders = 0;
    is( fetch('samplecount=23'), $first, 'later request gets the same bytes' );
    is( $renders,                0,      '... without rendering' );

    $renders = 0;
    my $other = fetch('samplecount=24');
    is( $renders, 1, 'a different count renders' );
    isnt( signature($other), signature($first), 'a different count gives a different image' );

    LJ::MemCache::delete('commentcount_png:23');
    my $fresh = fetch('samplecount=23');
    is( signature($fresh), signature($first), 'cached image matches a fresh render' );

    # samplecount is user input: anything that is not a plain count is
    # rendered as before but never stored.
    $renders = 0;
    fetch('samplecount=abc') for 1 .. 2;
    is( $renders, 2, 'non-numeric samplecount renders every time' );
    ok( !defined LJ::MemCache::get('commentcount_png:abc'), '... and is not stored' );

    # A failed render is served as before but not cached, and an empty
    # cached value is a miss.
    {
        no warnings 'redefine';
        local *DW::Controller::CommentCount::render_png = sub { return "" };
        my $r = routing_request("http://www.example.com/tools/commentcount?samplecount=31");
        is( $r->response_content, '', 'failed render serves an empty body' );
    }
    ok( !defined LJ::MemCache::get('commentcount_png:31'), '... and is not stored' );
    LJ::MemCache::set( 'commentcount_png:32', '', 86400 );
    $renders = 0;
    like( fetch('samplecount=31'), qr/^\x89PNG/, 'next request after a failed render renders' );
    like( fetch('samplecount=32'), qr/^\x89PNG/, 'an empty cached value is re-rendered' );
    is( $renders, 2, '... both rendered' );

    # A real entry: the key follows the entry's reply count.
    my $u     = temp_user();
    my $entry = $u->t_post_fake_entry;
    my $query = 'user=' . $u->user . '&ditemid=' . $entry->ditemid;

    $renders = 0;
    my $zero = fetch($query);
    is( signature($zero), signature( fetch('samplecount=0') ), 'entry with no replies shows 0' );
    is( $renders, 1, '... rendered once for both requests' );

    $entry->t_enter_comment( u => $u );
    $renders = 0;
    my $one = fetch($query);
    is( $renders, 1, 'a new reply count renders a new image' );
    is( signature($one), signature( fetch('samplecount=1') ), '... showing the new count' );
};

# Without memcache every request renders, as before.
{
    local @LJ::MEMCACHE_SERVERS = ();
    LJ::MemCache::init();
    $renders = 0;
    like( fetch('samplecount=7'), qr/^\x89PNG/, 'no memcache: image served' ) for 1 .. 2;
    is( $renders, 2, 'no memcache: rendered each time' );
}

done_testing;
