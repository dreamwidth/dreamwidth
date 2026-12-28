#!/usr/bin/perl
#
# t/opml.t
#
# Check that reading list exports round-trip through an XML reader.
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
use utf8;

use Encode qw(encode_utf8);
use HTTP::Request;
use Test::More;
use XML::LibXML;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Request::Standard;
use DW::Template;

DW::Request::Standard->new( HTTP::Request->new( GET => 'http://www.example.org/tools/opml' ) );

my $title = 'Café & 茶';
my $url   = 'https://example.org/feed?a=1&b=2';

for my $email ( undef, 'reader@example.org' ) {
    my $xml = DW::Template->template_string(
        'tools/opml.tt',
        {
            u             => { user => 'reader', name => 'Reader' },
            email_visible => $email,
            uids          => [ { title => encode_utf8($title), feed => $url } ],
        },
        { no_sitescheme => 1 }
    );

    my $doc = eval { XML::LibXML->load_xml( string => $xml ) };
    unless ($doc) {
        fail('reading list is well-formed XML');
        diag $@;
        next;
    }
    is_deeply(
        [ map { $_->textContent } $doc->findnodes('/opml/head/ownerEmail') ],
        $email ? [$email] : [],
        'owner email is included only when visible'
    );

    my @outlines = $doc->findnodes('/opml/body/outline');
    is_deeply(
        [ map { [ $_->getAttribute('text'), $_->getAttribute('xmlUrl') ] } @outlines ],
        [ [ $title, $url ] ],
        'the feed label and URL survive export exactly once'
    );
}

done_testing;
