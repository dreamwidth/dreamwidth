#!/usr/bin/perl
#
# DW::CSSCleaner
#
# The two ways to clean an external stylesheet, the Perl cleaner and the private
# Rust service in src/css-cleaner, and how their results are compared
# and recorded while the service is rolled out with DW::ServiceRollout.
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

use LJ::CSS::Cleaner;
use LJ::Hooks;

use Encode ();
use File::Basename qw( dirname );
use File::Temp ();
use HTTP::Request;
use Log::Log4perl;
use LWP::UserAgent;
use MIME::Base64 qw( encode_base64 );
use Time::HiRes ();

my $log = Log::Log4perl->get_logger(__PACKAGE__);

# The service's revision for the default profile in src/css-cleaner/profiles.json.
# Sites running a service with another revision, which includes one with an
# edited default profile, set rust_revision in the rollout config.
our $DEFAULT_REVISION =
      'css-2+lightningcss-1.0.0-alpha.72+extcss+'
    . 'ba99c1a6d62df94f66c44ddb0659c0bfe07a72b4cf852e2c33c5acc2ea6eb14a';

# Seconds allowed for the whole exchange with the service.
our $DEADLINE = 2;

our $DIFF = '/usr/bin/diff';

# What the proxy labels each implementation's output as.
my %CONTENT_TYPE = (
    perl => 'text/css',
    rust => 'text/css; charset=utf-8',
);

# Why the Perl cleaner rejected a stylesheet, from the comment it puts in its
# place.
my @REJECT_REASONS = (
    [ qr/^low bytes$/            => 'low_bytes' ],
    [ qr/^start HTML tag\?$/     => 'html_open_tag' ],
    [ qr/^close HTML tag$/       => 'html_close_tag' ],
    [ qr/^backslash hex$/        => 'backslash_hex' ],
    [ qr/^import rule$/i         => 'import_rule' ],
    [ qr/^charset rule$/i        => 'charset_rule' ],
    [ qr/^found irregular &#$/   => 'irregular_entity' ],
    [ qr/^potential scripting: / => 'scripting' ],
);

# Kept for the life of the process so connections are reused.
my $ua;

sub content_type {
    my ($implementation) = @_;
    return $CONTENT_TYPE{$implementation};
}

sub expected_revision {
    my ($config) = @_;
    return $config->{rust_revision} || $DEFAULT_REVISION;
}

# The Perl cleaner and URL rewriting, on a stylesheet whose relative URLs have
# been resolved.
sub perl_outcome {
    my ($css) = @_;

    my $clean = LJ::CSS::Cleaner->new->clean($css);

    # it either returns the stylesheet untouched or replaces it with a comment
    my @tags = ('perl_result:pass');
    if ( $clean ne $css && $clean =~ m!\A/\* suspect CSS: (.*) \*/\z!s ) {
        my $why = $1;
        my ($reason) = map { $_->[1] } grep { $why =~ $_->[0] } @REJECT_REASONS;
        @tags = ( 'perl_result:reject', 'perl_reject_reason:' . ( $reason // 'other' ) );
    }

    return {
        ok           => 1,
        body         => _rewrite_urls($clean),
        content_type => $CONTENT_TYPE{perl},
        tags         => \@tags,
    };
}

# The service and the same URL rewriting, on the same input. Never dies: a
# failure is an outcome with ok false.
sub rust_outcome {
    my ( $config, $css ) = @_;

    my $expected = expected_revision($config);
    my $outcome  = eval {
        my $reply = clean_stylesheet( $config->{rust_url}, $css );
        my %got   = ( status => $reply->{status}, expected_revision => $expected );

        return { %got, ok => 0, error => $reply->{error}, tags => ['rust_result:error'] }
            if defined $reply->{error};

        return {
            %got,
            ok           => 1,
            body         => _rewrite_urls( $reply->{body} ),
            content_type => $CONTENT_TYPE{rust},
            revision     => $reply->{revision},
            tags         => [
                'rust_result:' .   ( length $reply->{body}           ? 'nonempty' : 'empty' ),
                'rust_revision:' . ( $reply->{revision} eq $expected ? 'expected' : 'unexpected' ),
            ],
        };
    };
    return $outcome if $outcome;

    $log->warn("CSS cleaner failed: $@");
    return {
        ok                => 0,
        error             => "$@",
        expected_revision => $expected,
        tags              => ['rust_result:error']
    };
}

sub _rewrite_urls {
    my ($css) = @_;
    LJ::Hooks::run_hook( 'css_cleaner_transform', \$css );
    return $css;
}

# Sends a stylesheet, as bytes, to the service at $url. Returns a hashref with
# the cleaned UTF-8 bytes (possibly empty) in body and the service's policy
# revision, or with error set if there is no usable response.
sub clean_stylesheet {
    my ( $url, $css ) = @_;

    ( my $base = $url // '' ) =~ s!/+$!!;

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

    # when it can't connect, LWP makes up a response of its own
    my $status = $res
        && ( $res->header('Client-Warning') // '' ) ne 'Internal response' ? $res->code : undef;

    if ($problem) {
        $problem =~ s/\s+/ /g;
        $problem =~ s/ $//;
        $log->warn("CSS cleaner request failed: $problem");
        return { error => $problem, status => $status };
    }

    return {
        body     => $res->content,
        revision => scalar $res->header('X-DW-CSS-Policy-Revision'),
        status   => $status,
    };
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

# Exact means the same bytes, read the same way. There is deliberately no
# allowance for two serializations of the same rules.
sub compare {
    my ( $perl, $rust ) = @_;

    my @differences;
    push @differences, 'body' if $perl->{body} ne $rust->{body};

    # ASCII reads the same whether or not the response names UTF-8. Anything
    # else might not: an unlabelled stylesheet takes its encoding from the page.
    push @differences, 'encoding'
        if _encoding($perl) ne _encoding($rust)
        && "$perl->{body}$rust->{body}" =~ /[^\x00-\x7f]/;

    return { result => 'exact' } unless @differences;
    return { result => 'different', differences => \@differences };
}

# The encoding the response itself declares: a byte order mark outranks the
# charset parameter.
sub _encoding {
    my ($outcome) = @_;
    my $body = $outcome->{body};

    return 'utf-8'    if $body =~ /\A\xef\xbb\xbf/;
    return 'utf-16be' if $body =~ /\A\xfe\xff/;
    return 'utf-16le' if $body =~ /\A\xff\xfe/;
    return lc $1      if $outcome->{content_type} =~ /;\s*charset=([\w-]+)/i;
    return 'unlabelled';
}

# A readable account of how two bodies differ, for the discrepancy log.
sub delta {
    my ( $perl, $rust, $directory ) = @_;

    my $diff = eval { _unified_diff( $directory, $perl, $rust ) };
    return { format => 'unified', text => _text($diff) } if defined $diff;

    $log->warn("could not diff stylesheets: $@");
    my ($same)   = ( $perl ^ $rust ) =~ /\A(\0*)/;
    my ($offset) = sort { $a <=> $b } length($same), length($perl), length($rust);
    return {
        format                  => 'summary',
        first_difference_offset => $offset,
        perl_length             => length $perl,
        rust_length             => length $rust,
    };
}

sub _unified_diff {
    my $directory = shift;
    my @files     = map {
        my $file = File::Temp->new( DIR => $directory );
        binmode $file;
        print {$file} $_ or die "write: $!\n";
        close $file or die "close: $!\n";
        $file;
    } @_;

    local $SIG{CHLD} = 'DEFAULT';
    open my $diff, '-|', $DIFF, '-a', '-u', '--label', 'perl', '--label', 'rust',
        map { $_->filename } @files
        or die "run $DIFF: $!\n";
    binmode $diff;
    my $output = do { local $/; <$diff> }
        // '';

    # status 1 only means the files differ
    close $diff;
    die "$DIFF exited with status $?\n" unless $? == 0 || $? == 1 << 8;
    return $output;
}

# What the discrepancy log keeps about one request: enough to run either cleaner
# again without fetching, with exact bytes in base64.
#
#   url      - the stylesheet's URL
#   response - the origin's HTTP::Response
#   prepared - what both cleaners were given
sub replay_record {
    my (%args) = @_;
    my $res = $args{response};

    my $output = sub {
        my ($outcome) = @_;
        my %record =
            map { $_ => $outcome->{$_} }
            qw( ok error status duration_seconds content_type revision expected_revision tags );
        if ( defined $outcome->{body} ) {
            $record{encoding}    = _encoding($outcome);
            $record{body_base64} = encode_base64( $outcome->{body}, '' );
        }
        return \%record;
    };

    my ( $perl, $rust ) = @args{qw( perl rust )};
    my @delta;
    @delta = ( delta => delta( $perl->{body}, $rust->{body}, dirname( $args{discrepancy_log} ) ) )
        if $perl->{ok} && $rust->{ok};

    return {
        @delta,
        source_url        => _text( $args{url} ),
        source_url_base64 => encode_base64( $args{url}, '' ),
        origin            => {
            status         => $res->code,
            content_type   => scalar $res->header('Content-Type'),
            pragma         => scalar $res->header('Pragma'),
            client_aborted => scalar $res->header('Client-Aborted'),
        },
        input_base64    => encode_base64( $res->content,   '' ),
        prepared_base64 => encode_base64( $args{prepared}, '' ),
        perl            => $output->($perl),
        rust            => $output->($rust),
    };
}

# Bytes as readable text; malformed UTF-8 is replaced.
sub _text {
    my ($bytes) = @_;
    return Encode::decode( 'UTF-8', "$bytes" );
}

1;
