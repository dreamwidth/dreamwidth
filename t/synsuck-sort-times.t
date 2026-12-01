#!/usr/bin/perl
#
# t/synsuck-sort-times.t
#
# LJ::SynSuck::parse_items_from_feed sorts a dated feed's items by time.
# Check that it works out each item's time once, and that the order is
# unchanged, including items with the same time and items with no date.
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
use LJ::SynSuck;
use LJ::ParseFeed;
use POSIX qw(strftime);

my $parses = 0;
{
    no warnings 'redefine';
    my $orig = \&LJ::mysqldate_to_time;
    *LJ::mysqldate_to_time = sub { $parses++; goto &$orig };
}

# an RSS feed; each item is [ title, epoch, pubDate string, or undef ]
sub feed {
    my @items = map {
        my ( $title, $time ) = @$_;
        $time = strftime( '%a, %d %b %Y %H:%M:%S GMT', gmtime $time )
            if defined $time && $time =~ /^\d+$/;
        my $date = defined $time ? "<pubDate>$time</pubDate>" : '';
        "<item><title>$title</title><link>http://example.test/$title</link>"
            . "<description>Item $title</description>$date</item>"
    } @_;
    return qq{<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Sort test</title><link>http://example.test/</link>
<description>Sort test</description>@items</channel></rss>};
}

sub titles {
    [ map { $_->{subject} } @_ ]
}

# what the comparator in main sorted into, as the reference order
sub reference_order {
    my ( $content, $num ) = @_;
    my ($feed) = LJ::ParseFeed::parse_feed($content);
    my @items = reverse @{ $feed->{items} };
    no warnings 'uninitialized';    # undated items compare as 0, as before
    @items =
        sort { LJ::mysqldate_to_time( $a->{time} ) <=> LJ::mysqldate_to_time( $b->{time} ) } @items
        if $items[0]->{time};
    splice( @items, 0, @items - $num ) if @items > $num;
    return @items;
}

sub parse {
    my ( $content, $num ) = @_;
    $parses = 0;
    no warnings 'uninitialized';
    my ( $ok, $rv ) = LJ::SynSuck::parse_items_from_feed( $content, $num );
    die $rv->{message} || $rv->{type} unless $ok;
    return ( $parses, @{ $rv->{items} } );
}

my $t0 = 1_700_000_000;

subtest 'time parses' => sub {

    # 64 items, newest first as feeds usually are, with some sharing a time
    my $n       = 64;
    my $content = feed( map { [ "i$_", $t0 - int( $_ / 3 ) * 3600 ] } 1 .. $n );
    my ( $calls, @items ) = parse( $content, 20 );
    is( $calls,        $n, "each of the $n items' time is worked out once" );
    is( scalar @items, 20, 'and the newest 20 are kept' );
    is_deeply( titles(@items), titles( reference_order( $content, 20 ) ), 'in the same order' );

    # and a feed in no particular order
    $content = feed( map { [ "r$_", $t0 + ( ( $_ * 37 ) % 61 ) * 60 ] } 1 .. $n );
    ($calls) = parse( $content, 20 );
    is( $calls, $n, 'a shuffled feed also works out each time once' );
};

subtest 'order is unchanged' => sub {
    my %cases = (
        'shuffled times with ties' =>
            [ map { [ "s$_", $t0 + ( ( $_ * 37 ) % 11 ) * 60 ] } 1 .. 40 ],
        'undated items among dated ones' =>
            [ map { [ "u$_", $_ % 4 ? $t0 + ( ( $_ * 13 ) % 7 ) * 60 : undef ] } 1 .. 30 ],
        'oldest first'      => [ map { [ "o$_", $t0 + $_ * 60 ] } 1 .. 25 ],
        'all the same time' => [ map { [ "t$_", $t0 ] } 1 .. 25 ],
    );
    foreach my $case ( sort keys %cases ) {
        my $content = feed( @{ $cases{$case} } );
        foreach my $num ( 20, 100 ) {
            my ( undef, @items ) = parse( $content, $num );
            is_deeply(
                titles(@items),
                titles( reference_order( $content, $num ) ),
                "$case, keeping $num"
            );
        }
    }
};

subtest 'feeds that are not sorted' => sub {

    # the feed is only sorted when its last item has a date
    my $content = feed( [ 'a', $t0 + 60 ], [ 'b', $t0 ], [ 'c', undef ] );
    my ( $calls, @items ) = parse( $content, 20 );
    is( $calls, 0, 'no times are worked out' );
    is_deeply( titles(@items), [qw( c b a )], 'and the items stay in reverse feed order' );
};

subtest 'a single item' => sub {

    # the feed parser lets an hour of 25 through, and working out its time
    # dies; a lone item was never compared, so its time was never needed
    my ( $calls, @items ) = parse( feed( [ 'x', 'Mon, 01 Jan 2024 25:00:00 GMT' ] ), 20 );
    is( $calls, 0, 'has no time worked out' );
    is_deeply( titles(@items), ['x'], 'and is returned' );
};

done_testing;
