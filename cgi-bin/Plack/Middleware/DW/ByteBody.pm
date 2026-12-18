#!/usr/bin/perl
#
# Plack::Middleware::DW::ByteBody
#
# Makes sure every response body chunk is a byte string before it reaches
# Plack::Middleware::Deflater and the server. A Perl character string in the
# body makes Deflater compress one byte form of the text while it computes the
# gzip CRC and length from another, so the stream fails its integrity check,
# and makes length()-based Content-Length values count characters instead of
# bytes.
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

package Plack::Middleware::DW::ByteBody;

use strict;
use v5.10;

use parent qw/ Plack::Middleware /;
use Plack::Util;

# Return a byte string for $str. Page text is normally UTF-8 bytes; when one
# piece of it is a character string, Perl upgrades the whole page and each of
# those UTF-8 bytes becomes a character in 0x80-0xFF. Downgrading turns them
# back into the original bytes. Characters above 0xFF can only have come from
# decoded text, so they are encoded as UTF-8 first.
sub to_bytes {
    my ($str) = @_;
    return $str unless defined $str && utf8::is_utf8($str);

    $str =~ s/([^\x00-\xff]+)/my $c = $1; utf8::encode($c); $c/ge;
    utf8::downgrade($str);
    return $str;
}

sub call {
    my ( $self, $env ) = @_;

    my $res = $self->app->($env);
    return $self->response_cb(
        $res,
        sub {
            my ($res) = @_;
            my $body = $res->[2];

            # Streaming response: convert each chunk as it is written.
            return sub { to_bytes( $_[0] ) }
                unless defined $body;

            # Filehandle bodies are read from disk and are already bytes.
            return unless ref $body eq 'ARRAY';
            return unless grep { defined $_ && utf8::is_utf8($_) } @$body;

            $res->[2] = [ map { to_bytes($_) } @$body ];

            my $h = Plack::Util::headers( $res->[1] );
            if ( $h->exists('Content-Length') ) {
                my $len = 0;
                $len += length $_ for grep { defined } @{ $res->[2] };
                $h->set( 'Content-Length' => $len );
            }
            return;
        }
    );
}

1;
