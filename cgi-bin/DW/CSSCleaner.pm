#!/usr/bin/perl
#
# DW::CSSCleaner
#
# Client for the private CSS cleaner service in rust/services/css-cleaner.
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

package DW::CSSCleaner;

use strict;
use v5.10;

use HTTP::Request;
use Log::Log4perl;
use LWP::UserAgent;
use Time::HiRes ();

my $log = Log::Log4perl->get_logger(__PACKAGE__);

# Matches POLICY_REVISION in the service. Sites running a service with another
# revision set $LJ::CSS_CLEANER_REVISION.
our $DEFAULT_REVISION = 'extcss-1+lightningcss-1.0.0-alpha.72';

# Seconds allowed for the whole exchange with the service.
our $DEADLINE = 2;

# Kept for the life of the process so connections are reused.
my $ua;

sub enabled {
    return $LJ::CSS_CLEANER_URL ? 1 : 0;
}

sub expected_revision {
    return $LJ::CSS_CLEANER_REVISION || $DEFAULT_REVISION;
}

# Sends a stylesheet, as bytes, to the service. Returns the cleaned UTF-8 bytes
# (possibly empty) and the service's policy revision, or an empty list if there
# is no usable response.
sub clean_stylesheet {
    my ($css) = @_;

    ( my $base = $LJ::CSS_CLEANER_URL ) =~ s!/+$!!;

    # Not LJ::get_useragent: its default agent refuses private addresses, which
    # is where this service lives.
    $ua //= LWP::UserAgent->new(
        keep_alive        => 1,
        max_redirect      => 0,
        protocols_allowed => [ 'http', 'https' ],
    );
    $ua->timeout($DEADLINE);

    my $res = eval {
        my $req = HTTP::Request->new(
            POST => "$base/v1/css/stylesheet",
            [ 'Content-Type' => 'text/css' ], $css
        );
        _request_with_deadline($req);
    };
    my $error = $@;

    my $problem;
    if ( !$res ) {
        $problem = $error || 'no response';
    }
    elsif ( $res->header('Client-Aborted') || $res->header('X-Died') ) {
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
    elsif ( defined $res->content_length && $res->content_length != length $res->content ) {
        $problem = 'incomplete body';
    }

    if ($problem) {
        $problem =~ s/\s+/ /g;
        $problem =~ s/ $//;
        $log->warn("CSS cleaner request failed: $problem");
        return;
    }

    return ( $res->content, scalar $res->header('X-DW-CSS-Policy-Revision') );
}

# LWP's timeout only limits inactivity, so a slow trickle needs a timer. Any
# alarm already pending in this process is honored and then re-armed.
sub _request_with_deadline {
    my ($req) = @_;

    my $outer   = Time::HiRes::alarm(0);
    my $started = Time::HiRes::time();
    my ( $res, $expired, $error );

    {
        local $SIG{ALRM} = sub { $expired = 1; die "deadline exceeded\n" };
        $res = eval {
            Time::HiRes::alarm( $outer && $outer < $DEADLINE ? $outer : $DEADLINE );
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
