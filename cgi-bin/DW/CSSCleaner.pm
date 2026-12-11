#!/usr/bin/perl
#
# DW::CSSCleaner
#
# The two ways to clean CSS, the Perl cleaner and the private Rust service in
# src/css-cleaner, and how their results are compared and recorded while the
# service is rolled out with DW::ServiceRollout. /extcss can be answered by
# either one; CSS cleaned elsewhere is only compared.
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

use DW::ServiceRollout;
use DW::Stats;
use LJ::CSS::Cleaner;
use LJ::Hooks;

use Encode ();
use File::Basename qw( dirname );
use File::Temp ();
use HTTP::Request;
use JSON ();
use Log::Log4perl;
use LWP::UserAgent;
use MIME::Base64 qw( encode_base64 decode_base64 );
use Time::HiRes qw( clock_gettime CLOCK_MONOTONIC );
use URI::Escape qw( uri_escape_utf8 );

my $log = Log::Log4perl->get_logger(__PACKAGE__);

# The service's revision for the default profile in src/css-cleaner/profiles.json.
# Sites running a service with another revision, which includes one with an
# edited default profile, set rust_revision in the rollout config.
our $DEFAULT_REVISION =
      'css-3+lightningcss-1.0.0-alpha.72+dw.3+extcss+'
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

# What core2's FriendsPage::print_stylesheets substitutes into
# custom_colors_template, in its order, with made-up values.
my @COLOR_TEMPLATE_VALUES = (
    [ '%%foreground%%' => '#111111' ],
    [ '%%background%%' => '#eeeeee' ],
    [ '%%new%%'        => '.journal-example' ],
);

# Kept for the life of the process so connections are reused.
my $ua;

# Where clean_inline puts what it has cleaned while hold_comparisons is running.
our $held;

sub content_type {
    my ($implementation) = @_;
    return $CONTENT_TYPE{$implementation};
}

sub expected_revision {
    my ($config) = @_;
    return $config->{rust_revision} || $DEFAULT_REVISION;
}

# The %LJ::SERVICE_ROLLOUT entry /extcss runs under. A "css" entry, even a
# disabled one, covers every CSS operation; without one, /extcss alone still
# reads its own.
sub extcss_settings {
    return exists $LJ::SERVICE_ROLLOUT{css} ? 'css' : 'extcss';
}

# The Perl cleaner and URL rewriting, on a stylesheet whose relative URLs have
# been resolved.
sub perl_outcome {
    my ($css) = @_;

    my $clean = LJ::CSS::Cleaner->new->clean($css);

    return {
        ok           => 1,
        body         => _rewrite_urls($clean),
        content_type => $CONTENT_TYPE{perl},
        tags         => _perl_tags( $css, $clean ),
    };
}

# The cleaner either returns the stylesheet untouched or replaces it with a
# comment saying why.
sub _perl_tags {
    my ( $css, $clean ) = @_;

    return ['perl_result:pass']
        unless $clean ne $css && $clean =~ m!\A/\* suspect CSS: (.*) \*/\z!s;

    my $why = $1;
    my ($reason) = map { $_->[1] } grep { $why =~ $_->[0] } @REJECT_REASONS;
    return [ 'perl_result:reject', 'perl_reject_reason:' . ( $reason // 'other' ) ];
}

# The service on the same input, then $finish on what it returns (by default the
# same URL rewriting). Never dies: a failure is an outcome with ok false.
#
#   declarations - css is a declaration list, not a stylesheet
#   fragment     - css gets the service's fragment check, which parses nothing
#   fragment_input - whether Perl was given bytes or characters
#   profile      - the service profile to ask for, instead of its default
#   reply        - the service's reply, already had from a batch, instead of
#                  calling it now
sub rust_outcome {
    my ( $config, $css, $finish, %opts ) = @_;
    $finish //= \&_rewrite_urls;
    my $clean =
          $opts{fragment}     ? \&clean_fragment
        : $opts{declarations} ? \&clean_declarations
        :                       \&clean_stylesheet;

    # only the default stylesheet profile has a revision to expect
    my $expected =
        $opts{declarations} || $opts{fragment} || defined $opts{profile}
        ? undef
        : expected_revision($config);
    my %got     = ( expected_revision => $expected );
    my $outcome = eval {
        my $reply = $opts{reply} // $clean->(
            $config->{rust_url}, $css,
            profile => $opts{profile},
            input   => $opts{fragment_input}
        );
        @got{qw( status revision profile )} = @$reply{qw( status revision profile )};

        return { %got, ok => 0, error => $reply->{error}, tags => ['rust_result:error'] }
            if defined $reply->{error};

        my @tags;
        if ( $opts{fragment} ) {
            @tags = ("rust_result:$reply->{result}");
            push @tags, "rust_reject_reason:$reply->{reason}" if defined $reply->{reason};
        }
        else {
            @tags = ( 'rust_result:' . ( length $reply->{body} ? 'nonempty' : 'empty' ) );
            push @tags,
                'rust_revision:' . ( $reply->{revision} eq $expected ? 'expected' : 'unexpected' )
                if defined $expected;
        }

        return {
            %got,
            ok           => 1,
            body         => $finish->( $reply->{body}, $reply->{result} ),
            content_type => $CONTENT_TYPE{rust},
            tags         => \@tags,
        };
    };
    return $outcome if $outcome;

    my $error = "$@";
    $log->warn("CSS cleaner failed: $error");
    return { %got, ok => 0, error => $error, tags => ['rust_result:error'] };
}

sub _rewrite_urls {
    my ($css) = @_;
    LJ::Hooks::run_hook( 'css_cleaner_transform', \$css );
    return $css;
}

# Cleans one stylesheet, declaration list or other CSS value with the caller's
# Perl cleaner and returns that, which is all that happens without an enabled "css"
# rollout. When the rollout samples the call, the service is also given the same
# input and the two results are compared. The service never answers here,
# whatever rust_primary_pct says.
#
# The comparison is made before returning, except under hold_comparisons, which
# puts it off and makes it with the rest of its scope, in one request. Otherwise a pending process timer is the caller's time limit, so
# there is no comparison at all.
#
#   operation    - names this source in metrics, the discrepancy log and the
#                  "css" rollout's profiles
#   css          - the CSS, as the caller holds it
#   cleaner      - the Perl cleaner the caller uses
#   declarations - css is a declaration list, as in a style attribute
#   rewrite_urls - the caller runs css_cleaner_transform on cleaned CSS
#   precleaned   - css can contain output of an earlier Perl cleaning pass
#   color_template - css is a custom_colors_template. What is returned is still
#                  the cleaned template; only the comparison fills it in.
#   fragment     - also compare this cleaning with the service's fragment check,
#                  on css as it is, under the name "<operation>_fragment". It is
#                  sampled on its own and the Perl cleaner still runs once. Unless
#                  the rollout's profiles name one, a cleaner which is not
#                  LJ::CSS::Cleaner asks for the "fragment-plain" profile.
sub clean_inline {
    my ( $operation, $css, $cleaner, %opts ) = @_;

    my $method = $opts{declarations} ? 'clean_property' : 'clean';
    my $tags;
    my $perl = sub {
        my $clean = $cleaner->$method($css);
        $tags = _perl_tags( $css, $clean ) if defined $css;
        return $opts{rewrite_urls} ? _rewrite_urls($clean) : $clean;
    };

    # an absent or empty value holds nothing to compare
    return $perl->() unless defined $css && length $css;

    my $config = $held ? $held->{config} : $LJ::SERVICE_ROLLOUT{css};
    return $perl->() unless ref $config eq 'HASH' && $config->{enabled};
    return $perl->() if !$held && _timer_pending();

    # what this one cleaning is compared as, with the options that differ
    my @comparisons = ( { operation => $operation } );
    if ( $opts{fragment} ) {
        my %fragment = ( fragment => 1, declarations => 0, color_template => 0 );

        # the service's default fragment profile matches LJ::CSS::Cleaner
        $fragment{default_profile} = 'fragment-plain'
            unless $cleaner->isa('LJ::CSS::Cleaner');
        push @comparisons, { operation => "${operation}_fragment", opts => \%fragment };
    }
    my %shared = %opts;
    delete $shared{fragment};

    # No eval here: it could swallow the die of a time limit which is running.
    if ($held) {
        $_->{sampled} = DW::ServiceRollout::sample_shadow($config) for @comparisons;
        my $keep    = grep { $_->{sampled} } @comparisons;
        my $started = clock_gettime(CLOCK_MONOTONIC);
        my $output  = $perl->();
        push @{ $held->{calls} },
            {
            comparisons => \@comparisons,
            css         => $keep ? $css : undef,
            output      => $keep ? $output : undef,
            tags        => $tags,
            opts => { %shared, primary_seconds => clock_gettime(CLOCK_MONOTONIC) - $started },
            };
        return $output;
    }

    my ( $ran, $output, $perl_error );
    {
        # s2_run looks at its own $@ after end_css has run
        local ( $@, $!, $? );

        # Time just the original cleaning and hook, before preparing either
        # comparison. Both observations use this duration and outcome.
        my $started = clock_gettime(CLOCK_MONOTONIC);
        $ran        = eval { $output = $perl->(); 1 };
        $perl_error = $@ unless $ran;
        my $seconds = clock_gettime(CLOCK_MONOTONIC) - $started;
        my $control = sub {
            die $perl_error unless $ran;
            return { ok => 1, body => $output, tags => $tags };
        };

        for my $comparison (@comparisons) {
            my $name     = $comparison->{operation};
            my $shadowed = eval {
                _shadow(
                    $name, $css, $control, %shared,
                    %{ $comparison->{opts} || {} },
                    primary_seconds => $seconds
                );
                1;
            };
            $log->warn("$name: comparison not run: $@") if $ran && !$shadowed;
        }
    }

    # the Perl cleaner's own failures are still the caller's
    die $perl_error unless $ran;
    return $output;
}

# Runs $code, collecting what clean_inline compares instead of comparing it,
# and returns a sub which sends everything collected in one request to the
# service and records the comparisons. The caller runs that sub once $code has
# finished and its own time limit is gone; if $code dies, nothing is compared.
# Neither the service nor diff uses any of the time $code is allowed, at the
# price of the caller finishing later.
#
# Inside another scope the returned sub adds the accepted cleanings to the
# outer scope's request. The outer scope has already checked the caller's timer.
# Otherwise a timer already pending here limits more than $code, so the returned
# sub compares nothing.
#
# The returned sub never dies, and leaves $@, $! and $? as they were.
sub hold_comparisons {
    my ($code) = @_;

    my $parent = $held;
    my $config = $parent ? $parent->{config} : $LJ::SERVICE_ROLLOUT{css};
    unless ( ref $config eq 'HASH' && $config->{enabled} ) {
        $code->();
        return sub { return };
    }

    my $limited = !$parent && _timer_pending();
    my @calls;
    {
        local $held = {
            calls  => \@calls,
            config => $limited ? undef : $config,
        };
        $code->();
    }

    if ($parent) {
        return sub {
            push @{ $parent->{calls} }, splice @calls;
            return;
        };
    }

    return sub {
        return if $limited || _timer_pending();

        local ( $@, $!, $? );
        eval { _compare_held( \@calls ); 1 } or $log->warn("CSS comparisons not run: $@");
        return;
    };
}

# Compares what a scope collected. Every sampled comparison goes to the service
# in a single batch, never one request each, and the results are then recorded one
# by one exactly as an immediate comparison would be.
sub _compare_held {
    my ($calls) = @_;

    my $config = $LJ::SERVICE_ROLLOUT{css};
    my @items;
    my @jobs;
    for my $call (@$calls) {
        for my $comparison ( @{ $call->{comparisons} } ) {
            my %opts = ( %{ $call->{opts} }, %{ $comparison->{opts} || {} } );
            my $job  = { call => $call, comparison => $comparison, opts => \%opts };
            push @jobs, $job;
            next unless $comparison->{sampled};

            # an item which can't be made is incomplete, never a request of its own
            my $made = eval {
                my $item = {
                    id   => '' . ( @items + 1 ),
                    kind => $opts{fragment} ? 'fragment'
                    : $opts{declarations} ? 'declarations'
                    : 'stylesheet',
                    profile => _comparison_profile( $config, $comparison->{operation}, %opts ),
                    body    => _service_input( $call->{css}, %opts ),
                };
                $item->{input} = utf8::is_utf8( $call->{css} ) ? 'characters' : 'bytes'
                    if $opts{fragment};
                push @items, $item;
                $job->{item} = $item;
                1;
            };
            $job->{error} = "batch item not made: $@" unless $made;
        }
    }

    my ( $replies, $transport_seconds ) =
        @items && ref $config eq 'HASH' && $config->{enabled}
        ? _batch( $config->{rust_url}, \@items )
        : ( {}, 0 );

    for my $job (@jobs) {
        my ( $call, $comparison ) = @$job{qw( call comparison )};
        my $name = $comparison->{operation};

        # the Perl cleaner already ran; hand back what it made then
        my $control = sub {
            return { ok => 1, body => $call->{output}, tags => $call->{tags} };
        };
        my %batched;
        if ( $comparison->{sampled} ) {
            my $reply = $job->{item} && $replies->{ $job->{item}{id} };
            $reply ||= { error => $job->{error} // 'no batch reply' };
            %batched = (
                rust_reply     => $reply,
                prepared_input => $job->{item} ? $job->{item}{body} : undef,
                shadow_seconds => $reply->{duration_seconds}
                    // ( $job->{item} ? $transport_seconds : 0 ),
            );
        }

        my $shadowed = eval {
            _shadow(
                $name, $call->{css}, $control, %{ $job->{opts} },
                sampled => $comparison->{sampled},
                %batched
            );
            1;
        };
        $log->warn("$name: comparison not run: $@") unless $shadowed;
    }
    return;
}

# Whether an alarm() or other real-time timer is counting down in this process.
sub _timer_pending {
    my ($left) = Time::HiRes::getitimer( Time::HiRes::ITIMER_REAL() );
    return $left > 0;
}

# Reports one cleaning to the "css" rollout, if that is enabled, and compares it
# when sampled. $control returns the Perl cleaner's outcome; primary_seconds says
# how long the cleaning took if it happened before this.
sub _shadow {
    my ( $operation, $css, $control, %opts ) = @_;

    my $rollout = DW::ServiceRollout->new( $operation, 'css' ) or return;

    my $profile = _comparison_profile( $rollout->config, $operation, %opts );
    my $sampled = $opts{sampled} // DW::ServiceRollout::sample_shadow( $rollout->config );

    # A color template is not a stylesheet until it is filled in. Perl's side is
    # its cleaned template filled in; the service cleans the template as written,
    # filled in first.
    my $input;
    if ($sampled) {
        $input = $opts{prepared_input} // _service_input( $css, %opts );
        my $perl = $control;
        $control = sub {
            my $outcome = $perl->();
            my $body    = $outcome->{body};
            $body = _fill_color_template($body) if $opts{color_template};
            $outcome->{body} = _bytes($body);
            return $outcome;
        };
    }

    my $rust = sub {
        my $characters = utf8::is_utf8($css);
        my $finish     = sub {
            my ( $body, $fragment_result ) = @_;

            # A rejection is a UTF-8 diagnostic even if the input was bytes.
            if ( $opts{fragment} ) {
                if ( $characters || $fragment_result eq 'reject' ) {
                    die "invalid UTF-8 in fragment response\n" unless utf8::decode($body);
                }
            }
            elsif ($characters) {
                $body = Encode::decode( 'UTF-8', $body );
            }
            return _bytes( $opts{rewrite_urls} ? _rewrite_urls($body) : $body );
        };
        my $outcome = rust_outcome(
            $rollout->config, $input, $finish,
            declarations   => $opts{declarations},
            fragment       => $opts{fragment},
            fragment_input => $characters ? 'characters' : 'bytes',
            profile        => $profile,
            reply          => $opts{rust_reply}
        );

        # nothing is served over HTTP here
        delete $outcome->{content_type};
        return $outcome;
    };

    $rollout->run(
        calls           => { perl => $control, rust => $rust },
        primary_seconds => $opts{primary_seconds},
        shadow_seconds  => $opts{shadow_seconds},
        sampled         => $sampled,
        compare         => \&compare_inline,
        record          => sub {
            my ( $perl, $rust ) = @_;
            my $record = replay_record(
                prepared        => $input,
                perl            => $perl,
                rust            => $rust,
                discrepancy_log => $rollout->config->{discrepancy_log},
            );
            $record->{kind} =
                  $opts{fragment}     ? 'fragment'
                : $opts{declarations} ? 'declarations'
                :                       'stylesheet';
            $record->{requested_profile} = $profile if defined $profile;

            # Perl's rules for spaces, words and case depend on this
            $record->{input_was_characters} = utf8::is_utf8($css) ? 1 : 0 if $opts{fragment};
            $record->{input_may_include_perl_cleaned_css} = 1 if $opts{precleaned};
            if ( $opts{color_template} ) {
                $record->{expanded_template} = 1;
                $record->{expansion}         = { map { @$_ } @COLOR_TEMPLATE_VALUES };
                $record->{input_base64}      = encode_base64( _bytes($css), '' );
            }
            return $record;
        },
    );
    $rollout->finish('success');
    return;
}

# The profile a comparison asks the service for, if it names one.
sub _comparison_profile {
    my ( $config, $operation, %opts ) = @_;
    return ( $config->{profiles} || {} )->{$operation} // $opts{default_profile};
}

# What the service is given for $css: bytes, with a color template filled in.
sub _service_input {
    my ( $css, %opts ) = @_;
    return _bytes( $opts{color_template} ? _fill_color_template($css) : $css );
}

# A copy of a color template with every placeholder replaced, wherever it is.
sub _fill_color_template {
    my ($css) = @_;
    for (@COLOR_TEMPLATE_VALUES) {
        my ( $placeholder, $value ) = @$_;
        $css =~ s/\Q$placeholder\E/$value/g;
    }
    return $css;
}

# A copy of a string as bytes: characters are encoded as UTF-8, and a string
# which already holds bytes is left as it is.
sub _bytes {
    my ($string) = @_;
    utf8::encode($string) if utf8::is_utf8($string);
    return $string;
}

# These send a stylesheet, a declaration list or any piece of CSS, as bytes, to
# the service at $url. They return a hashref with the bytes it answered with
# (possibly empty) in body, the service's policy revision and the name of the
# profile it says it used, or with error set if there is no usable response. With
# profile => $name the service is asked for that profile, and a response which
# does not say it used it is not usable.
#
# A stylesheet and a declaration list come back cleaned, as UTF-8. A fragment
# comes back with result "pass" and the bytes sent, or result "reject", a reason
# and the comment which replaces them.
sub clean_stylesheet {
    my ( $url, $css, %opts ) = @_;
    return _clean( $url, 'stylesheet', $css, $opts{profile} );
}

sub clean_declarations {
    my ( $url, $css, %opts ) = @_;
    return _clean( $url, 'declarations', $css, $opts{profile} );
}

sub clean_fragment {
    my ( $url, $css, %opts ) = @_;
    return _clean( $url, 'fragment', $css, $opts{profile}, $opts{input} // 'bytes' );
}

# What a fragment response says was done, or nothing if it does not say it in a
# form this knows. The reasons are the ones Perl's rejections are counted under.
sub _fragment_verdict {
    my ($res)  = @_;
    my $result = $res->header('X-DW-CSS-Fragment-Result') // '';
    my $reason = $res->header('X-DW-CSS-Reject-Reason');

    return ( result => 'pass' ) if $result eq 'pass' && !defined $reason;
    return ( result => 'reject', reason => $reason )
        if $result eq 'reject' && defined $reason && grep { $_->[1] eq $reason } @REJECT_REASONS;
    return;
}

sub _clean {
    my ( $url, $kind, $css, $wanted, $input ) = @_;

    ( my $base = $url // '' ) =~ s!/+$!!;
    my $fragment = $kind eq 'fragment';
    my @params;
    push @params, 'profile=' . uri_escape_utf8($wanted) if defined $wanted;
    push @params, 'input=' . uri_escape_utf8($input)    if $fragment;
    my $query = @params ? '?' . join( '&', @params ) : '';

    _user_agent();

    my $res = eval {
        my $req = HTTP::Request->new(
            POST => "$base/v1/css/$kind$query",
            [ 'Content-Type' => $fragment ? 'application/octet-stream' : 'text/css' ], $css
        );
        _request_with_deadline($req);
    };
    my $error = $@;

    my ( $problem, %verdict );
    if ( !$res ) {
        $problem = $error || 'no response';
    }
    elsif ( $res->header('Client-Aborted') || $res->header('X-Died') ) {
        $problem = $res->header('X-Died') || 'response aborted';
    }
    elsif ( $res->code != 200 ) {
        $problem = $res->status_line;
    }
    elsif (
          $fragment
        ? $res->content_type ne 'application/octet-stream'
        : $res->content_type ne 'text/css'
        || uc( $res->content_type_charset // '' ) ne 'UTF-8'
        )
    {
        $problem = 'unexpected content type';
    }
    elsif ( !$res->header('X-DW-CSS-Policy-Revision') ) {
        $problem = 'no policy revision';
    }
    elsif ( defined $wanted && ( $res->header('X-DW-CSS-Profile') // '' ) ne $wanted ) {
        $problem = 'unexpected profile';
    }
    elsif ( defined $res->content_length && $res->content_length != length $res->content ) {
        $problem = 'incomplete body';
    }
    elsif ( $fragment && !( %verdict = _fragment_verdict($res) ) ) {
        $problem = 'no fragment result';
    }
    elsif ( $fragment && ( $res->header('X-DW-CSS-Fragment-Input') // '' ) ne $input ) {
        $problem = 'unexpected fragment input mode';
    }

    # when it can't connect, LWP makes up a response of its own
    my $status = $res
        && ( $res->header('Client-Warning') // '' ) ne 'Internal response' ? $res->code : undef;

    # what the response says about itself, kept even when it is not usable
    my %said;
    if ($res) {
        my $revision = $res->header('X-DW-CSS-Policy-Revision');
        my $profile  = $res->header('X-DW-CSS-Profile');
        $said{revision} = $revision if defined $revision;
        $said{profile}  = $profile  if defined $profile;
    }

    if ($problem) {
        $problem =~ s/\s+/ /g;
        $problem =~ s/ $//;
        $log->warn("CSS cleaner request failed: $problem");
        return { %said, error => $problem, status => $status };
    }

    return { %said, %verdict, body => $res->content, status => $status };
}

# The agent for the service, with the deadline for one exchange.
sub _user_agent {

    # Not LJ::get_useragent: its default agent refuses private addresses, which
    # is where this service lives.
    $ua //= LWP::UserAgent->new(
        keep_alive        => 1,
        max_redirect      => 0,
        protocols_allowed => [ 'http', 'https' ],
    );
    $ua->timeout($DEADLINE);
    return $ua;
}

# Sends every item, each a hashref of id, kind, profile (if any), body and, for a
# fragment, input, to the service's batch route in one request, with the one
# deadline for all of them. Returns a hashref of replies by id, each shaped like
# what clean_stylesheet, clean_declarations and clean_fragment return and also
# holding the service's own duration_seconds when it said, and the seconds the
# exchange took. Never dies, and never sends a second request: a failure of the
# exchange, or of an item, is an error in the replies concerned.
#
# A reply is paired with its item by id alone. An id the response does not hold
# exactly once, or holds with anything this does not accept, is an error for that
# item only; an id which was not sent is ignored. Only a response which is not a
# batch at all fails every item.
sub _batch {
    my ( $url, $items ) = @_;

    my $started  = clock_gettime(CLOCK_MONOTONIC);
    my @exchange = eval { _exchange_batch( $url, $items ) };
    my ( $replies, $status, $problem ) = @exchange ? @exchange : ( undef, 'error', "$@" );
    my $seconds = clock_gettime(CLOCK_MONOTONIC) - $started;

    my $unusable = 0;
    if ( defined $problem ) {
        $problem =~ s/\s+/ /g;
        $problem =~ s/ $//;
        $log->warn("CSS cleaner batch failed: $problem");
        $replies = { map { ( $_->{id} => { error => $problem, status => undef } ) } @$items };
    }
    else {
        $unusable = grep { defined $_->{error} } values %$replies;
        $status   = 'partial' if $unusable;
    }

    my @tags = ("status:$status");
    DW::Stats::increment( 'dw.css_cleaner.batch.call', 1, \@tags );
    DW::Stats::distribution( 'dw.css_cleaner.batch.duration_seconds',
        sprintf( '%.6f', $seconds ), \@tags );
    DW::Stats::distribution( 'dw.css_cleaner.batch.items', scalar @$items, \@tags );

    return ( $replies, $seconds );
}

# One exchange for _batch. Returns the replies by id and 'ok', or no replies, a
# bounded word for what went wrong and the problem in words. An exception is
# _batch's to report.
sub _exchange_batch {
    my ( $url, $items ) = @_;

    ( my $base = $url // '' ) =~ s!/+$!!;
    my $json = JSON->new->utf8->canonical;
    my $body = $json->encode(
        {
            items => [
                map {
                    +{
                        id          => $_->{id},
                        kind        => $_->{kind},
                        body_base64 => encode_base64( $_->{body}, '' ),
                        defined $_->{profile} ? ( profile => $_->{profile} ) : (),
                        defined $_->{input}   ? ( input   => $_->{input} )   : (),
                    }
                } @$items
            ]
        }
    );

    _user_agent();
    my $res = eval {
        _request_with_deadline(
            HTTP::Request->new(
                POST => "$base/v1/css/batch",
                [ 'Content-Type' => 'application/json' ], $body
            )
        );
    };
    my $error = $@;

    # when it can't connect, LWP makes up a response of its own
    my $answered = $res && ( $res->header('Client-Warning') // '' ) ne 'Internal response';
    return (
        undef,
        ( $error =~ /deadline exceeded/ ? 'timeout' : 'transport_error' ),
        $error || 'no response'
    ) unless $answered;
    return ( undef, 'transport_error', $res->header('X-Died') || 'response aborted' )
        if $res->header('Client-Aborted') || $res->header('X-Died');
    return ( undef, 'http_error',       'batch ' . $res->status_line ) if $res->code != 200;
    return ( undef, 'invalid_response', 'unexpected content type' )
        if $res->content_type ne 'application/json';
    return ( undef, 'invalid_response', 'incomplete body' )
        if defined $res->content_length && $res->content_length != length $res->content;

    my $document = eval { $json->decode( $res->content ) };
    return ( undef, 'invalid_response', 'batch response is not JSON' ) unless defined $document;
    return ( undef, 'invalid_response', 'batch response has no items' )
        unless ref $document eq 'HASH' && ref $document->{items} eq 'ARRAY';

    my %sent = map { $_->{id} => $_ } @$items;
    my ( %entry, %repeated );
    for my $item ( @{ $document->{items} } ) {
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
    return ( \%replies, 'ok' );
}

# What one batch item says, as a reply _clean would have made from the same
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

    my @fields = qw( input fragment_result reject_reason );
    my %verdict;
    if ( $sent->{kind} eq 'fragment' ) {
        my ( $input, $result, $reason ) = @$item{@fields};
        return $bad->('unexpected fragment input mode')
            unless defined $input && !ref $input && $input eq $sent->{input};
        return $bad->('no fragment result') unless defined $result && !ref $result;
        return $bad->('no fragment result') if defined $reason     && ref $reason;
        if ( $result eq 'pass' && !defined $reason ) {
            %verdict = ( result => 'pass' );
        }
        elsif ( $result eq 'reject' && defined $reason && grep { $_->[1] eq $reason }
            @REJECT_REASONS )
        {
            %verdict = ( result => 'reject', reason => $reason );
        }
        else {
            return $bad->('no fragment result');
        }
    }
    elsif ( grep { exists $item->{$_} } @fields ) {
        return $bad->('invalid batch item: fragment fields on a typed item');
    }

    return ( %said, %verdict, body => $body );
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

# A stylesheet inside a page has no response of its own to label it, so only the
# bytes can differ.
sub compare_inline {
    my ( $perl, $rust ) = @_;

    return { result => 'exact' } if $perl->{body} eq $rust->{body};
    return { result => 'different', differences => ['body'] };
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

# What the discrepancy log keeps about one comparison: enough to run either
# cleaner again without fetching, with exact bytes in base64.
#
#   url      - the stylesheet's URL, if it was fetched
#   response - and then the origin's HTTP::Response
#   prepared - what both cleaners were given
sub replay_record {
    my (%args) = @_;

    my $output = sub {
        my ($outcome) = @_;
        my %record =
            map { $_ => $outcome->{$_} }
            qw( ok error status duration_seconds content_type profile revision expected_revision
            tags );
        if ( defined $outcome->{body} ) {
            $record{encoding}    = _encoding($outcome) if $outcome->{content_type};
            $record{body_base64} = encode_base64( $outcome->{body}, '' );
        }
        return \%record;
    };

    my @origin;
    if ( my $res = $args{response} ) {
        @origin = (
            source_url        => _text( $args{url} ),
            source_url_base64 => encode_base64( $args{url}, '' ),
            origin            => {
                status         => $res->code,
                content_type   => scalar $res->header('Content-Type'),
                pragma         => scalar $res->header('Pragma'),
                client_aborted => scalar $res->header('Client-Aborted'),
            },
            input_base64 => encode_base64( $res->content, '' ),
        );
    }

    my ( $perl, $rust ) = @args{qw( perl rust )};
    my @delta;
    @delta = ( delta => delta( $perl->{body}, $rust->{body}, dirname( $args{discrepancy_log} ) ) )
        if $perl->{ok} && $rust->{ok};

    return {
        @delta,
        @origin,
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
