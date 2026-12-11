#!/usr/bin/perl
#
# t/plack-journal-feeds.t
#
# Journal feeds render through the Plack journal controller with native requests.
#
# Authors:
#     Mark Smith <mark@dreamwidth.org>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#
use strict;
use warnings;

use Compress::Zlib qw(memGunzip);
use Test::More;
use HTTP::Request::Common qw(GET HEAD);
use Plack::Test;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user);

my $u = temp_user();
$u->update_self( { status => 'A' } );
my $entry = $u->t_post_fake_entry(
    subject => 'Adapter feed subject',
    event   => 'Adapter feed body',
);
local $LJ::USER_DOMAIN                  = 'example.org';
local $LJ::DOMAIN_WEB                   = 'www.example.org';
local $LJ::DOMAIN                       = 'example.org';
local $LJ::CAP_DEF{userdomain}          = 1;
local $LJ::CAP{1}->{friendsfriendsview} = 1;
my $journal = 'http://' . $u->user . '.example.org';
my $base    = "$journal/data";

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

test_psgi $app, sub {
    my $cb    = shift;
    my $first = $cb->( GET "$base/rss" );
    is( $first->code, 200, 'RSS renders through the Plack journal controller' );
    like( $first->header('Content-Type') || '', qr{text/xml;\s*charset=utf-8}i,
        'RSS is UTF-8 XML' );
    like( $first->content, qr/Adapter feed subject/, 'RSS includes the public entry' );

    for my $feed (qw(rss atom)) {
        my $res = $cb->( GET "$base/$feed", 'Accept-Encoding' => 'gzip' );
        is( $res->code,                       200,    "$feed responds successfully" );
        is( $res->header('Content-Encoding'), 'gzip', "$feed negotiates gzip" );
        like(
            memGunzip( $res->content ) // '',
            qr/Adapter feed subject/,
            "$feed gzip decodes to a feed containing the public entry"
        );

        my $conditional = $cb->(
            GET "$base/$feed",
            'Accept-Encoding'   => 'gzip',
            'If-Modified-Since' => $res->header('Last-Modified'),
        );
        is( $conditional->code,    304, "$feed conditional request returns not-modified status" );
        is( $conditional->content, '',  "$feed not-modified response has no body" );
        like( $conditional->header('Vary') // '',
            qr/\bAccept-Encoding\b/i, "$feed not-modified response still varies by encoding" );
    }

    # Warm the shared S2 style before reading its modification time.
    $cb->( GET "$journal/res/0/stylesheet" );
    for my $path ( '/res/0/stylesheet', '/read', '/network' ) {
        my $res = $cb->( GET "$journal$path", 'Accept-Encoding' => 'gzip' );
        is( $res->code,                       200,    "$path responds successfully" );
        is( $res->header('Content-Encoding'), 'gzip', "$path negotiates gzip" );
        my $modified = $res->header('Last-Modified');
        ok( $modified, "$path has a last-modified time" ) or next;

        # Reading and network pages revalidate against the current time bucket.
        $modified = LJ::time_to_http( time() + 60 ) unless $path =~ m{/stylesheet$};
        my $conditional = $cb->(
            GET "$journal$path",
            'Accept-Encoding'   => 'gzip',
            'If-Modified-Since' => $modified,
        );
        is( $conditional->code, 304, "$path conditional request returns not-modified status" );
        is( length( $conditional->content ), 0, "$path not-modified response has no body" );
        like( $conditional->header('Vary') // '',
            qr/\bAccept-Encoding\b/i, "$path not-modified response still varies by encoding" );
    }

    my $gzip = $cb->( GET "$journal/", 'Accept-Encoding' => 'gzip' );
    is( $gzip->header('Content-Encoding'), 'gzip', 'Journal HTML negotiates gzip' );
    like(
        memGunzip( $gzip->content ) // '',
        qr/Adapter feed subject/,
        'Journal gzip decodes to a page containing the public entry'
    );

    my $head = $cb->( HEAD "$journal/", 'Accept-Encoding' => 'gzip' );
    is( $head->code,                       200,    'Journal HEAD responds successfully' );
    is( $head->header('Content-Encoding'), 'gzip', 'Journal HEAD negotiates gzip' );
    is( $head->content,                    '',     'Journal HEAD has no body' );
    if ( defined( my $length = $head->header('Content-Length') ) ) {

        # Journal pages include per-request data, so their compressed size can vary.
        cmp_ok( $length, '>', 20, 'Journal HEAD length exceeds an empty gzip stream' );
    }
};

done_testing;
