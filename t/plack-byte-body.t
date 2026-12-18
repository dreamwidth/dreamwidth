#!/usr/bin/perl
# t/plack-byte-body.t
#
# Response bodies that contain Perl character strings must still go out as
# well-formed HTTP: a gzip stream whose CRC and length match its data, and a
# Content-Length that counts bytes.
#
# Authors:
#      Mark Smith <mark@dreamwidth.org>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;
use v5.10;

use Test::More tests => 4;

BEGIN {
    require "$ENV{LJHOME}/cgi-bin/ljlib.pl";
}

use DW::Request::Plack;
use IO::Uncompress::Gunzip qw/ gunzip $GunzipError /;
use Plack::Builder;
use Plack::Middleware::DW::ByteBody;
use Plack::Util;

# UTF-8 bytes for "café" and "日本", as they arrive from the database.
my $cafe_bytes  = "caf\xc3\xa9";
my $nihon_bytes = "\xe6\x97\xa5\xe6\x9c\xac";

# One decoded piece (plain ASCII) joined with byte text upgrades the whole
# string, so each UTF-8 byte becomes its own character.
sub upgraded_page {
    my $decoded = "notice";
    utf8::upgrade($decoded);
    return "<p>$decoded</p><p>$cafe_bytes $nihon_bytes</p>";
}
my $expected_page = "<p>notice</p><p>$cafe_bytes $nihon_bytes</p>";

subtest 'to_bytes' => sub {
    plan tests => 6;

    my $bytes = "plain $cafe_bytes";
    is( Plack::Middleware::DW::ByteBody::to_bytes($bytes), $bytes, 'byte strings are unchanged' );

    my $out = Plack::Middleware::DW::ByteBody::to_bytes( upgraded_page() );
    ok( !utf8::is_utf8($out), 'upgraded string comes back as bytes' );
    is( $out, $expected_page, 'upgraded UTF-8 bytes are restored, not encoded twice' );

    # A character above 0xFF can only come from decoded text.
    my $wide = "\x{65e5}\x{672c} $cafe_bytes";
    $out = Plack::Middleware::DW::ByteBody::to_bytes($wide);
    ok( !utf8::is_utf8($out), 'string with wide characters comes back as bytes' );
    is( $out, "$nihon_bytes $cafe_bytes", 'wide characters are UTF-8 encoded, the rest kept' );

    is( Plack::Middleware::DW::ByteBody::to_bytes(undef), undef, 'undef passes through' );
};

# The same order as app.psgi: Deflater outside ByteBody. The app counts
# characters for Content-Length, as a length()-based producer would.
my $page          = upgraded_page() . "\x{65e5}\x{672c}";
my $expected_body = $expected_page . $nihon_bytes;
my $app           = builder {
    enable 'Deflater', content_type => ['text/html'];
    enable 'DW::ByteBody';
    sub {
        [
            200, [ 'Content-Type' => 'text/html; charset=utf-8', 'Content-Length' => length $page ],
            [$page]
        ];
    };
};

sub run_app {
    my ($ae) = @_;
    my $env = {
        REQUEST_METHOD    => 'GET',
        PATH_INFO         => '/',
        SCRIPT_NAME       => '',
        QUERY_STRING      => '',
        SERVER_NAME       => 'www.example.com',
        SERVER_PORT       => 80,
        HTTP_HOST         => 'www.example.com',
        'psgi.version'    => [ 1, 1 ],
        'psgi.url_scheme' => 'http',
        'psgi.input'      => do { open my $fh, '<', \''; $fh },
        'psgi.errors'     => \*STDERR,
        'psgi.streaming'  => 1,
        ( defined $ae ? ( HTTP_ACCEPT_ENCODING => $ae ) : () ),
    };

    my ( $res, $body ) = ( undef, '' );
    my $psgi = $app->($env);
    my $done = sub {
        $res = shift;
        if ( defined $res->[2] ) {
            Plack::Util::foreach( $res->[2], sub { $body .= $_[0] } );
            return;
        }
        return Plack::Util::inline_object(
            write => sub { $body .= $_[0] if defined $_[0] },
            close => sub { }
        );
    };
    ref $psgi eq 'CODE' ? $psgi->($done) : $done->($psgi);
    return ( Plack::Util::headers( $res->[1] ), $body );
}

subtest 'gzip stream is valid' => sub {
    plan tests => 3;

    my ( $h, $body ) = run_app('gzip');
    is( $h->get('Content-Encoding'), 'gzip', 'response is gzipped' );
    my $plain;
    ok( gunzip( \$body => \$plain, Strict => 1 ), 'gzip CRC and length check' )
        or diag $GunzipError;
    is( $plain, $expected_body, 'decompresses to the original bytes' );
};

subtest 'uncompressed Content-Length counts bytes' => sub {
    plan tests => 3;

    my ( $h, $body ) = run_app(undef);
    ok( !utf8::is_utf8($body), 'body is bytes' );
    is( $body,                     $expected_body, 'body is the original bytes' );
    is( $h->get('Content-Length'), length $body,   'Content-Length matches the body' );
};

subtest 'DW::Request::Plack counts bytes' => sub {
    plan tests => 3;

    my $env = {
        REQUEST_METHOD    => 'GET',
        PATH_INFO         => '/',
        SCRIPT_NAME       => '',
        QUERY_STRING      => '',
        SERVER_NAME       => 'www.example.com',
        SERVER_PORT       => 80,
        HTTP_HOST         => 'www.example.com',
        'psgi.version'    => [ 1, 1 ],
        'psgi.url_scheme' => 'http',
        'psgi.input'      => do { open my $fh, '<', \''; $fh },
        'psgi.errors'     => \*STDERR,
    };
    DW::Request->reset;
    my $r = DW::Request::Plack->new($env);
    $r->status(200);
    $r->print( upgraded_page() );
    $r->print("\x{65e5}\x{672c}");
    my $res  = $r->res;
    my $body = join '', @{ $res->[2] };
    ok( !utf8::is_utf8($body), 'printed body is bytes' );
    is( $body, $expected_page . $nihon_bytes, 'printed body is the original bytes' );
    is(
        Plack::Util::header_get( $res->[1], 'Content-Length' ),
        length( $expected_page . $nihon_bytes ),
        'Content-Length counts bytes'
    );
};
