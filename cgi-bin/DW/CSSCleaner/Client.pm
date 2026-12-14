#!/usr/bin/perl
#
# DW::CSSCleaner::Client
#
# HTTP transport and reply validation for the private CSS cleaner. The caller
# decides when to send work and what to do with each result.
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

package DW::CSSCleaner::Client;

use strict;
use v5.10;

use HTTP::Request;
use JSON ();
use Log::Log4perl;
use LWP::UserAgent;
use MIME::Base64 qw( encode_base64 decode_base64 );
use Time::HiRes qw( clock_gettime CLOCK_MONOTONIC );
use URI::Escape qw( uri_escape_utf8 );

my $log = Log::Log4perl->get_logger('DW::CSSCleaner');

# Reuse connections for the life of the process.
my $ua;

# A single reply includes whatever profile and revision the service reported,
# even on failure. The body is usable only when there is no error.
sub clean {
    my ( $deadline, $kind, $url, $css, %opts ) = @_;
    my ( $wanted, $compare ) = @opts{qw( profile compare )};
    my $query = defined $wanted ? '?profile=' . uri_escape_utf8($wanted) : '';
    my ( $res, $error ) = _post( $deadline, $url, "$kind$query", 'text/css', $css, $compare );

    my $problem;
    if ( !$res ) {
        $problem = $error || 'no response';
    }
    elsif ( _aborted($res) ) {
        $problem = $res->header('X-Died') || 'response aborted';
    }
    elsif ( $res->code != 200 ) {
        $problem = $res->status_line;
    }
    elsif ( $res->content_type ne 'text/css'
        || uc( $res->content_type_charset // '' ) ne 'UTF-8' )
    {
        $problem = 'unexpected content type';
    }
    elsif ( !$res->header('X-DW-CSS-Policy-Revision') ) {
        $problem = 'no policy revision';
    }
    elsif ( defined $wanted && ( $res->header('X-DW-CSS-Profile') // '' ) ne $wanted ) {
        $problem = 'unexpected profile';
    }
    elsif ( _incomplete($res) ) {
        $problem = 'incomplete body';
    }

    my $status = _answered($res) ? $res->code : undef;

    # what the response says about itself, kept even when it is not usable
    my %said;
    if ($res) {
        my $revision = $res->header('X-DW-CSS-Policy-Revision');
        my $profile  = $res->header('X-DW-CSS-Profile');
        $said{revision} = $revision if defined $revision;
        $said{profile}  = $profile  if defined $profile;
    }

    if ($problem) {
        $problem = _error_text($problem);
        $log->warn("CSS cleaner request failed: $problem");
        return { %said, error => $problem, status => $status };
    }

    $said{comparison} = $res->header('X-DW-CSS-Comparison') if $compare;
    return { %said, body => $res->content, status => $status };
}

# Each item supplies id, kind and body, plus optional profile and compare.
# Return replies by ID, a metric status and elapsed seconds. Replies follow
# clean() and can include duration_seconds, comparison and normalized bytes.
# Ignore unknown IDs. A missing, repeated or invalid reply fails only its item.
# Transport and envelope failures become errors for all items without retrying.
sub batch {
    my ( $deadline, $url, $items ) = @_;

    my $started  = clock_gettime(CLOCK_MONOTONIC);
    my @exchange = eval { _exchange_batch( $deadline, $url, $items ) };
    my ( $replies, $status, $problem ) = @exchange ? @exchange : ( undef, 'error', "$@" );
    my $seconds = clock_gettime(CLOCK_MONOTONIC) - $started;

    if ( defined $problem ) {
        $problem = _error_text($problem);
        $log->warn("CSS cleaner batch failed: $problem");
        $replies = { map { ( $_->{id} => { error => $problem, status => undef } ) } @$items };
    }
    else {
        my $unusable = grep { defined $_->{error} } values %$replies;
        $status = 'partial' if $unusable;
    }

    return ( $replies, $status, $seconds );
}

sub _batch_body {
    my ( $json, $items ) = @_;
    return $json->encode(
        {
            items => [
                map {
                    +{
                        id          => $_->{id},
                        kind        => $_->{kind},
                        body_base64 => encode_base64( $_->{body}, '' ),
                        $_->{compare}         ? ( compare => JSON::true )    : (),
                        defined $_->{profile} ? ( profile => $_->{profile} ) : (),
                    }
                } @$items
            ]
        }
    );
}

sub _exchange_batch {
    my ( $deadline, $url, $items ) = @_;
    my $json = JSON->new->utf8->canonical;
    my ( $res, $error ) =
        _post( $deadline, $url, 'batch', 'application/json', _batch_body( $json, $items ) );
    return (
        undef,
        ( $error =~ /deadline exceeded/ ? 'timeout' : 'transport_error' ),
        $error || 'no response'
    ) unless _answered($res);
    return ( undef, 'transport_error', $res->header('X-Died') || 'response aborted' )
        if _aborted($res);
    return ( undef, 'http_error',       'batch ' . $res->status_line ) if $res->code != 200;
    return ( undef, 'invalid_response', 'unexpected content type' )
        if $res->content_type ne 'application/json';
    return ( undef, 'invalid_response', 'incomplete body' )
        if _incomplete($res);

    my $document = eval { $json->decode( $res->content ) };
    return ( undef, 'invalid_response', 'batch response is not JSON' ) unless defined $document;
    return ( undef, 'invalid_response', 'batch response has no items' )
        unless ref $document eq 'HASH' && ref $document->{items} eq 'ARRAY';

    return ( _pair_replies( $json, $items, $document->{items} ), 'ok' );
}

# Match only by string ID. Missing or duplicate replies affect that ID alone.
sub _pair_replies {
    my ( $json, $items, $results ) = @_;
    my %sent = map { $_->{id} => $_ } @$items;
    my ( %entry, %repeated );
    for my $item (@$results) {
        next unless ref $item eq 'HASH';
        my $id = $item->{id};
        next if !defined $id || ref $id;

        # A hash lookup stringifies numbers. Check how JSON represents the
        # decoded scalar before Perl uses it as a key.
        next unless $json->encode( [$id] ) =~ /\A\["/ && exists $sent{$id};
        if   ( exists $entry{$id} ) { $repeated{$id} = 1 }
        else                        { $entry{$id}    = $item }
    }

    my %replies;
    for my $id ( keys %sent ) {
        $replies{$id} =
              $repeated{$id} ? +{ error => 'repeated batch item' }
            : !$entry{$id}   ? +{ error => 'missing batch item' }
            :                  +{ _batch_reply( $entry{$id}, $sent{$id} ) };
    }
    return \%replies;
}

# What one batch item says, as a reply clean would have made from the same
# answer on its own, or an error for an item which does not hold to the protocol.
# What the item says about its revision and profile is kept even when the item is
# not usable.
sub _batch_reply {
    my ( $item, $sent ) = @_;

    my $string = sub { return defined $_[0] && !ref $_[0] && length $_[0] };
    my $number = sub {
        return defined $_[0] && !ref $_[0] && $_[0] =~ /\A\d+(?:\.\d+)?(?:[eE][+-]?\d+)?\z/;
    };

    my $seconds = $item->{duration_seconds};
    my $status  = $item->{status};
    return ( error => 'invalid batch item: duration' ) unless $number->($seconds);
    return ( error => 'invalid batch item: status' )
        unless defined $status && !ref $status && $status =~ /\A[1-9][0-9]{2}\z/;

    if ( $status != 200 ) {
        my $code = $item->{error};
        return ( error => "invalid batch item: status $status" )
            unless grep { $_ == $status } 400, 404, 422, 500;
        return ( error => 'invalid batch item: error code' )
            unless defined $code && !ref $code && $code =~ /\A[a-z0-9_]{1,64}\z/;
        return (
            error            => "batch item $status: $code",
            status           => $status + 0,
            duration_seconds => $seconds + 0
        );
    }

    my %said = ( status => 200, duration_seconds => $seconds + 0 );
    $said{revision} = $item->{revision} if $string->( $item->{revision} );
    $said{profile}  = $item->{profile}  if $string->( $item->{profile} );
    my $bad = sub { return ( %said, error => $_[0] ) };

    my $encoded = $item->{body_base64};
    return $bad->('invalid batch item: body') unless defined $encoded && !ref $encoded;
    my $body = decode_base64($encoded);
    return $bad->('invalid batch item: body encoding')
        unless encode_base64( $body, '' ) eq $encoded;

    return $bad->('no policy revision') unless exists $said{revision};
    return $bad->('unexpected profile')
        unless exists $said{profile}
        && ( !defined $sent->{profile} || $said{profile} eq $sent->{profile} );

    if ( $sent->{compare} ) {
        $said{comparison} = $item->{comparison};
        my $normalized = $item->{normalized_base64};
        if ( defined $normalized && !ref $normalized ) {
            my $bytes = decode_base64($normalized);
            $said{normalized} = $bytes if encode_base64( $bytes, '' ) eq $normalized;
        }
    }
    return ( %said, body => $body );
}

sub _post {
    my ( $deadline, $url, $path, $type, $body, $compare ) = @_;
    ( my $base = $url // '' ) =~ s!/+$!!;

    # LJ::get_useragent refuses private addresses, where this service lives.
    $ua //= LWP::UserAgent->new(
        keep_alive        => 1,
        max_redirect      => 0,
        protocols_allowed => [ 'http', 'https' ],
    );
    $ua->timeout($deadline);

    my $res = eval {
        my $req = HTTP::Request->new(
            POST => "$base/v1/css/$path",
            [ 'Content-Type' => $type ], $body
        );
        $req->header( 'X-DW-CSS-Compare' => 1 ) if $compare;
        _request_with_deadline( $req, $deadline );
    };
    return ( $res, $@ );
}

# LWP synthesizes a response when it cannot connect.
sub _answered {
    my ($res) = @_;
    return $res && ( $res->header('Client-Warning') // '' ) ne 'Internal response';
}

sub _aborted {
    my ($res) = @_;
    return $res->header('Client-Aborted') || $res->header('X-Died');
}

sub _incomplete {
    my ($res) = @_;
    return defined $res->content_length && $res->content_length != length $res->content;
}

sub _error_text {
    my ($problem) = @_;
    $problem =~ s/\s+/ /g;
    $problem =~ s/ $//;
    return $problem;
}

# LWP's timeout only limits inactivity, so a slow trickle needs a timer. Any
# alarm already pending in this process is honored and then re-armed.
sub _request_with_deadline {
    my ( $req, $deadline ) = @_;

    my $outer   = Time::HiRes::alarm(0);
    my $started = Time::HiRes::time();
    my ( $res, $expired, $error );

    {
        local $SIG{ALRM} = sub { $expired = 1; die "deadline exceeded\n" };
        $res = eval {
            Time::HiRes::alarm( $outer && $outer < $deadline ? $outer : $deadline );
            $ua->request($req);
        };
        $error = $@;
        Time::HiRes::alarm(0);
    }

    if ($outer) {
        my $left = $outer - ( Time::HiRes::time() - $started );
        Time::HiRes::alarm( $left > 0 ? $left : 0.001 );
    }

    # LWP traps the die itself in places, so the flag is what counts
    die "deadline exceeded\n" if $expired;
    die $error if $error;
    return $res;
}

1;
