# t/popular-feed-name.t
#
# The popular feeds list should show the complete feed name as text.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

use strict;
use warnings;

use HTML::TokeParser;
use HTTP::Request;
use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use DW::Request::Standard;
use DW::Template;
use LJ::Test qw(temp_user temp_feed);

my $reader = temp_user();
my $feed   = temp_feed();
my $name   = 'A guide to <em> and <strong>';

LJ::start_request();
DW::Request::Standard->new( HTTP::Request->new( GET => 'https://www.example.org/feeds/' ) );
LJ::set_remote($reader);

my $html = DW::Template->template_string(
    'feeds/index.tt',
    {
        remote  => $reader,
        poplist => [
            {
                user  => $feed->user,
                u     => $feed,
                name  => $name,
                url   => 'https://example.org/feed.xml',
                count => 12,
            }
        ],
    },
    {}
);

my $text = HTML::TokeParser->new( \$html )->get_trimmed_text('/body');
like( $text, qr/\Q$name\E/, 'the reader sees the literal tag names in the feed title' );

done_testing();
