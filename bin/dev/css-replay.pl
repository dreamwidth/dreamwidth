#!/usr/bin/perl
#
# bin/dev/css-replay.pl - Group and replay private CSS shadow logs offline.
#
# Authors:
#      Mark Smith <mark@dreamwidth.org>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use Digest::SHA qw(sha256_hex);
use Getopt::Long qw(GetOptions);
use HTTP::Request;
use IO::Handle;
use JSON ();
use LWP::UserAgent;
use MIME::Base64 qw(decode_base64 encode_base64);
use List::Util qw(min max);

my $json = JSON->new->utf8->canonical;

# Check the wire type before a hash lookup can stringify a numeric id.
sub string {
    return defined $_[0] && !ref $_[0] && $json->encode( [ $_[0] ] ) =~ /\A\["/;
}

sub bytes {
    my ($encoded) = @_;
    return unless string($encoded) && $encoded !~ /[^A-Za-z0-9+\/=]/;
    my $body = decode_base64($encoded);
    return unless encode_base64( $body, '' ) eq $encoded;
    return $body;
}

sub label {
    return string( $_[0] ) && $_[0] =~ /\A[a-zA-Z0-9_.+-]+\z/;
}

sub seconds {
    return defined $_[0] && !ref $_[0] && $_[0] =~ /\A[0-9]+(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?\z/;
}

sub add_record {
    my ( $groups, $line, $diff, $replay ) = @_;
    my $record = $json->decode($line);
    my ( $operation, $kind, $profile, $time, $rust ) =
        @$record{qw(operation kind requested_profile time rust)};
    my $result      = $record->{comparison}{result};
    my $differences = $record->{comparison}{differences} // [];
    die unless ref $differences eq 'ARRAY' && !grep { !label($_) } @$differences;
    my $input = bytes( $record->{prepared_base64} );
    die unless defined $input && label($operation) && label($result);
    $kind //= 'stylesheet' if $operation eq 'extcss';
    die unless defined $kind && $kind =~ /\A(?:stylesheet|declarations)\z/;
    die unless seconds($time);
    die if defined $profile && !string($profile);
    $rust //= {};
    die unless ref $rust eq 'HASH';

    for ( @$rust{qw(profile revision)} ) {
        die if defined && !label($_);
    }

    my $body = bytes( $rust->{body_base64} );
    die if defined $rust->{body_base64} && !defined $body;
    my $ok = $rust->{ok};
    die if defined $ok && $ok !~ /\A[01]\z/;
    my $state =
          !defined $ok   ? 'missing'
        : !$ok           ? 'error'
        : !defined $body ? 'missing'
        : length $body   ? 'nonempty'
        :                  'empty';
    my $variant = {
        profile  => $rust->{profile},
        revision => $rust->{revision},
        body     => $state,
        defined $body ? ( body_sha256 => sha256_hex($body) ) : (),
    };

    my $key = {
        sha256            => sha256_hex($input),
        operation         => $operation,
        result            => $result,
        kind              => $kind,
        requested_profile => $profile,
    };
    my $group = $groups->{ $json->encode($key) } //= {
        %$key,
        first => 0 + $time,
        last  => 0 + $time,
        $replay ? ( prepared => $record->{prepared_base64} ) : (),
    };
    $group->{first} = min( $group->{first}, 0 + $time );
    $group->{last}  = max( $group->{last}, 0 + $time );
    $group->{count}++;
    $group->{difference_counts}{ join '+', sort @$differences }++ if @$differences;
    my $original = $group->{originals}{ $json->encode($variant) } //= $variant;
    $original->{count}++;

    if ( $diff && !$group->{delta} ) {
        my $delta = $record->{delta};
        $group->{delta} = $delta
            if ref $delta eq 'HASH' && ( $delta->{format} // '' ) =~ /\A(?:unified|summary)\z/;
    }
    return $state ne 'missing';
}

sub read_log {
    my ( $groups, $fh, $diff, $replay ) = @_;
    my $errors = 0;
    while ( my $line = <$fh> ) {
        $errors++ unless eval { add_record( $groups, $line, $diff, $replay ) };
    }
    die "Cannot read CSS log\n" if $fh->error;
    return $errors;
}

sub post_batch {
    my ( $url, $items ) = @_;
    my $request = HTTP::Request->new(
        POST => "$url/v1/css/batch",
        [ 'Content-Type' => 'application/json' ], $json->encode( { items => $items } )
    );

    # Private input must stay on loopback, including when a proxy is configured.
    my $ua       = LWP::UserAgent->new( env_proxy => 0 );
    my $response = $ua->simple_request($request);
    die unless $response->code == 200 && $response->content_type eq 'application/json';
    return $json->decode( $response->content );
}

sub replay_batch {
    my ( $groups, $post ) = @_;
    my ( @items, %sent );
    for my $group (@$groups) {
        my $id = '' . scalar @items;
        $sent{$id} = $group;
        my $profile = $group->{requested_profile};
        push @items,
            {
            id          => $id,
            kind        => $group->{kind},
            body_base64 => delete $group->{prepared},
            defined $profile ? ( profile => $profile ) : (),
            };
    }
    my $reply = eval { $post->( \@items ) };
    my %answers;
    if ( ref $reply eq 'HASH' && ref $reply->{items} eq 'ARRAY' ) {
        for my $answer ( @{ $reply->{items} } ) {
            next unless ref $answer eq 'HASH';
            my $id = $answer->{id};
            next unless string($id) && exists $sent{$id};
            $answers{$id} = exists $answers{$id} ? undef : $answer;
        }
    }

    my $errors = 0;
    for my $id ( keys %sent ) {
        my $group   = $sent{$id};
        my $item    = $answers{$id};
        my $body    = bytes( $item->{body_base64} );
        my $profile = $group->{requested_profile};
        my $status  = $item->{status} // '';
        unless ( $status eq '200'
            && seconds( $item->{duration_seconds} )
            && !defined $item->{error}
            && defined $body
            && label( $item->{revision} )
            && label( $item->{profile} )
            && ( !defined $profile || $profile eq $item->{profile} ) )
        {
            $group->{replay} = { body => 'error' };
            $group->{replay}{status} = 0 + $status if $status =~ /\A(?:400|404|422|500)\z/;
            $errors++;
            next;
        }
        $group->{replay} = {
            body     => length $body ? 'nonempty' : 'empty',
            profile  => $item->{profile},
            revision => $item->{revision},
        };
        my $digest = sha256_hex($body);
        for my $original ( values %{ $group->{originals} } ) {
            for my $field (qw(profile revision)) {
                $original->{comparison}{$field} =
                      !defined $original->{$field}           ? 'unknown'
                    : $original->{$field} eq $item->{$field} ? 'same'
                    :                                          'changed';
            }
            $original->{comparison}{body} =
                  $original->{body} =~ /\A(?:error|missing)\z/ ? 'unknown'
                : $original->{body_sha256} eq $digest          ? 'same'
                :                                                'changed';
        }
    }
    return $errors;
}

sub main {
    my ( $url, $diff );
    GetOptions( 'service=s' => \$url, 'diff' => \$diff )
        or die "Usage: css-replay.pl [--service http://127.0.0.1:8190] [--diff] [FILE ...]\n";
    if ( defined $url ) {
        die "Expected a loopback HTTP service URL\n"
            unless $url =~ s!\A(http://(?:127\.0\.0\.1|\[::1\])(?::[0-9]+)?)/?\z!$1!;
    }

    my ( %groups, $errors );
    for my $path ( @ARGV ? @ARGV : ('-') ) {
        my $fh;
        if ( $path eq '-' ) { $fh = \*STDIN }
        else                { open $fh, '<:raw', $path or die "Cannot open CSS log\n" }
        $errors += read_log( \%groups, $fh, $diff, defined $url );
    }
    warn "$errors malformed or incomplete log records\n" if $errors;
    my @groups = map { $groups{$_} }
        sort { $groups{$b}{count} <=> $groups{$a}{count} || $a cmp $b } keys %groups;
    if ( defined $url ) {
        warn "Replay precedes URL rewriting. Recorded Rust output includes the hook.\n";
        while (@groups) {
            my @batch = splice @groups, 0, 100;
            $errors += replay_batch( \@batch, sub { post_batch( $url, @_ ) } );
            report($_) for @batch;
        }
    }
    else {
        report($_) for @groups;
    }
    return $errors ? 1 : 0;
}

sub report {
    my ($group) = @_;
    my $originals = delete $group->{originals};
    $group->{originals} = [ map { $originals->{$_} } sort keys %$originals ];
    my $profile = $group->{requested_profile};
    if ( defined $profile && !label($profile) ) {
        $group->{requested_profile} = 'sha256:' . sha256_hex( $json->encode( [$profile] ) );
    }
    print $json->encode($group), "\n";
}

exit main() unless caller;
1;
