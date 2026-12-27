# t/parsefeed-dates.t
#
# Test date selection when feed entries supply more than one timestamp.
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

use lib "$ENV{LJHOME}/cgi-bin";
use LJ::ParseFeed;

my $rss = <<'RSS';
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Dates</title>
    <link>https://example.org/</link>
    <description>Dates</description>
    <item>
      <title>Partial date</title>
      <pubDate>Thu, 03 Feb 2011 17:00:43 -0800</pubDate>
      <dc:date>2011-02-03</dc:date>
    </item>
    <item>
      <title>Complete date</title>
      <pubDate>Thu, 03 Feb 2011 17:00:43 -0800</pubDate>
      <dc:date>2011-02-03T15:30:45+05:30</dc:date>
    </item>
    <item><title>Undated</title></item>
  </channel>
</rss>
RSS

my ( $rss_feed, $rss_error ) = LJ::ParseFeed::parse_feed($rss);
is( $rss_error, undef, 'Parsed RSS' );
is_deeply(
    [ map { $_->{time} } @{ $rss_feed->{items} } ],
    [ '2011-02-03 17:00', '2011-02-03 15:30:45', undef ],
    'Only a usable dc:date overrides pubDate, and undated items stay undated'
);

my $atom = <<'ATOM';
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <summary>Partial date</summary>
    <published>2011-02-03</published>
    <updated>2011-02-04T01:00:43+05:30</updated>
  </entry>
  <entry>
    <summary>Complete date</summary>
    <published>2011-02-03T15:30:45-08:00</published>
    <updated>2011-02-04T01:00:43Z</updated>
  </entry>
  <entry><summary>Undated</summary></entry>
</feed>
ATOM

my ( $atom_feed, $atom_error ) = LJ::ParseFeed::parse_feed($atom);
is( $atom_error, undef, 'Parsed Atom' );
is_deeply(
    [ map { $_->{time} } @{ $atom_feed->{items} } ],
    [ '2011-02-04 01:00', '2011-02-03 15:30', undef ],
    'Atom prefers a usable published time, falls back to updated, and leaves undated entries alone'
);

done_testing();
