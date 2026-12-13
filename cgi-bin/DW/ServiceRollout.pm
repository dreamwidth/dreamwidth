#!/usr/bin/perl
#
# DW::ServiceRollout
#
# Moves one operation from its Perl implementation to a Rust service by
# percentage: which implementation answers, whether the other one also runs for
# comparison, the metrics for both, and a log of the requests where they differ.
# The caller owns the calls themselves, the comparison and any caching.
#
# Each operation is configured in %LJ::SERVICE_ROLLOUT, under its own name or
# under an entry it shares with related operations:
#
#   enabled          - nothing here happens unless this is true
#   rust_primary_pct - 0 to 100: keys whose response comes from Rust
#   shadow_pct       - 0 to 100: calls that also run the other implementation
#   discrepancy_log  - path prefix for the JSON Lines log; each process appends
#                      to "<prefix>.<pid>"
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

package DW::ServiceRollout;

use strict;
use v5.10;

use DW::Stats;

use Digest::SHA1 ();
use Fcntl qw( O_WRONLY O_APPEND O_CREAT );
use JSON ();
use Log::Log4perl;
use Math::Random::Secure ();
use Time::HiRes qw( clock_gettime CLOCK_MONOTONIC );

my $log = Log::Log4perl->get_logger(__PACKAGE__);

my %OTHER = ( perl => 'rust', rust => 'perl' );

# Returns the rollout for one request, or undef when the operation's rollout is
# not enabled. The request is timed from here. $settings names the
# %LJ::SERVICE_ROLLOUT entry to read, if it is not the operation's name; metrics,
# the log and the choice of primary still go by the operation.
sub new {
    my ( $class, $operation, $settings ) = @_;

    my $config = $LJ::SERVICE_ROLLOUT{ $settings // $operation };
    return undef unless $config && $config->{enabled};

    return bless {
        operation => $operation,
        config    => $config,
        primary   => 'perl',
        paired    => 0,
        started   => clock_gettime(CLOCK_MONOTONIC),
    }, $class;
}

sub config {
    return $_[0]->{config};
}

sub sample_shadow {
    my ($config) = @_;
    my $pct = $config->{shadow_pct} // 0;
    return 0 if $pct <= 0;
    return 1 if $pct >= 100;

    # A sampling decision made inside S2 must not change its random sequence.
    return Math::Random::Secure::rand(100) < $pct;
}

# Chooses which implementation answers for $key (bytes). A key keeps its choice
# for a given percentage, and a key on Rust stays there as the percentage rises.
sub choose_primary {
    my ( $self, $key ) = @_;

    my $hash   = Digest::SHA1::sha1_hex("$self->{operation} $key");
    my $bucket = hex( substr( $hash, 0, 8 ) ) / 2**32 * 100;          # [0, 100)

    return $self->{primary} =
        $bucket < ( $self->{config}{rust_primary_pct} // 0 ) ? 'rust' : 'perl';
}

# Counts a request which could have used either implementation, and whether the
# caller's cache answered it instead.
sub record_lookup {
    my ( $self, $hit ) = @_;
    $self->_count('opportunity');
    $self->_count('cache_hit') if $hit;
    return;
}

# Runs the primary implementation and returns its outcome. When this call is
# sampled, then also runs the other one and compares; nothing about that second
# run changes what is returned.
#
#   calls   - { perl => sub, rust => sub }, each returning an outcome hashref:
#             ok, tags (arrayref of metric tags, bounded values only), and
#             whatever the caller needs
#   compare - sub( $perl, $rust ), called when both are ok, returning
#             { result => 'exact' | 'equivalent' | 'different' | 'uncomparable', ... }
#   record  - sub( $perl, $rust ), returning a hashref of what to log
#   primary_seconds - when the primary ran before this and its sub only returns
#             that outcome: how long it took, which counts as its call duration
#             and as part of the request's time
#   shadow_seconds - when the shadow ran before this and its sub only returns
#             that outcome: how long it took, which counts as its call duration
#   sampled - the shadow sampling decision, when made before calling run
sub run {
    my ( $self, %args ) = @_;

    my $primary = $self->{primary};
    my $seconds = $args{primary_seconds};
    $self->{started} -= $seconds if defined $seconds;
    my $result = $self->_call( $primary, 'primary', $args{calls}{$primary}, $seconds );

    return $result unless $args{sampled} // sample_shadow( $self->{config} );
    $self->{paired} = 1;

    my $shadow = $OTHER{$primary};
    my %outcome;
    $outcome{$primary} = $result;
    $outcome{$shadow} =
        eval { $self->_call( $shadow, 'shadow', $args{calls}{$shadow}, $args{shadow_seconds} ) }
        // { ok => 0, error => "$@", tags => ["${shadow}_result:error"] };

    unless ( eval { $self->_compare( \%outcome, %args ); 1 } ) {
        $log->warn("$self->{operation}: comparison failed: $@");
    }

    return $result;
}

# Reports the request's total time. $how is a bounded word for how it ended.
sub finish {
    my ( $self, $how ) = @_;
    $self->_distribution(
        'request_duration_seconds',
        clock_gettime(CLOCK_MONOTONIC) - $self->{started},
        "mode:" . ( $self->{paired} ? 'paired' : 'unpaired' ),
        "outcome:$how"
    );
    return;
}

# Times and counts one implementation call. A primary exception reaches the
# caller. A shadow exception becomes an unsuccessful comparison outcome.
sub _call {
    my ( $self, $implementation, $role, $code, $seconds ) = @_;

    my $started = clock_gettime(CLOCK_MONOTONIC);
    my $outcome = eval { $code->() };
    my $error   = $@;
    $seconds //= clock_gettime(CLOCK_MONOTONIC) - $started;

    my @tags = (
        "role:$role",
        "implementation:$implementation",
        "result:" . ( $outcome && $outcome->{ok} ? 'success' : 'error' )
    );
    $self->_distribution( 'call_duration_seconds', $seconds, @tags );
    $self->_count( 'call', @tags,
        $outcome ? @{ $outcome->{tags} || [] } : "${implementation}_result:error" );

    if ( !$outcome ) {
        die $error if $role eq 'primary';
        $outcome = { ok => 0, error => "$error", tags => ["${implementation}_result:error"] };
    }
    $outcome->{duration_seconds} = $seconds;
    return $outcome;
}

sub _compare {
    my ( $self, $outcome, %args ) = @_;
    my ( $perl, $rust ) = @$outcome{qw( perl rust )};

    my $comparison;
    if ( $perl->{ok} && $rust->{ok} ) {
        $comparison = eval { $args{compare}->( $perl, $rust ) };
        $log->warn("$self->{operation}: comparison failed: $@") unless $comparison;
    }
    $comparison //= { result => 'incomplete' };

    $self->_count(
        'compare',
        "result:$comparison->{result}",
        map { @{ $_->{tags} || [] } } $perl, $rust
    );

    return
           if $comparison->{result} eq 'exact'
        || $comparison->{result} eq 'equivalent'
        || !$self->{config}{discrepancy_log};

    my $written = eval {
        $self->_write_record(
            {
                %{ $args{record}->( $perl, $rust ) },
                operation  => $self->{operation},
                time       => Time::HiRes::time(),
                primary    => $self->{primary},
                shadow     => $OTHER{ $self->{primary} },
                comparison => $comparison,
            }
        );
        1;
    };
    $log->warn("$self->{operation}: discrepancy not logged: $@") unless $written;
    $self->_count( 'record', "result:" . ( $written ? 'written' : 'error' ) );
    return;
}

# One file per process, so records from other workers can't interleave with a
# long one. The records hold user data: the file is private to the web user.
sub _write_record {
    my ( $self, $record ) = @_;

    my $path = "$self->{config}{discrepancy_log}.$$";
    my $line = JSON->new->utf8->canonical->encode($record) . "\n";

    sysopen my $fh, $path, O_WRONLY | O_APPEND | O_CREAT, 0600 or die "open $path: $!\n";
    my $done = 0;
    while ( $done < length $line ) {
        $done += syswrite( $fh, $line, length($line) - $done, $done ) // die "write $path: $!\n";
    }
    close $fh or die "close $path: $!\n";
    return;
}

sub _tags {
    my ( $self, @tags ) = @_;
    return [ "operation:$self->{operation}", "primary:$self->{primary}", @tags ];
}

sub _count {
    my ( $self, $name, @tags ) = @_;
    DW::Stats::increment( "dw.service_rollout.$name", 1, $self->_tags(@tags) );
    return;
}

sub _distribution {
    my ( $self, $name, $seconds, @tags ) = @_;
    DW::Stats::distribution( "dw.service_rollout.$name", sprintf( '%.6f', $seconds ),
        $self->_tags(@tags) );
    return;
}

1;
