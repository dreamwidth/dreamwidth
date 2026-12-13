# t/service-rollout.t
#
# DW::ServiceRollout: which implementation answers, when the other one runs,
# what is counted and what is logged.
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

use Test::More;

use File::Temp ();
use IO::Select;
use IO::Socket::INET;
use JSON ();

BEGIN { require "$ENV{LJHOME}/t/lib/ljtestlib.pl"; }

use DW::ServiceRollout;
use DW::Stats;

# receive what would go to the stats agent
my $stats = IO::Socket::INET->new( Proto => 'udp', LocalAddr => '127.0.0.1' ) or die "udp: $!";
DW::Stats::setup( '127.0.0.1', $stats->sockport );

sub metrics {
    my $select = IO::Select->new($stats);
    my @got;
    while ( $select->can_read(0.2) ) {
        $stats->recv( my $datagram, 65536 );
        push @got, $datagram;
    }
    return @got;
}

my $dir = File::Temp->newdir;

sub records {
    my $path = "$dir/log.jsonl.$$";
    return () unless -e $path;
    open my $fh, '<', $path or die "open $path: $!";
    my @records = map { JSON->new->utf8->decode($_) } <$fh>;
    unlink $path;
    return @records;
}

my %called;

# runs one request through a rollout configured with %config
sub run_one {
    my ( $config, %args ) = @_;
    local $LJ::SERVICE_ROLLOUT{test} =
        { enabled => 1, discrepancy_log => "$dir/log.jsonl", %$config };

    my $rollout = DW::ServiceRollout->new('test');
    $rollout->choose_primary( $args{key} // 'key' );

    my %outcome = ( perl => $args{perl}, rust => $args{rust} );
    %called = ();
    return $rollout->run(
        calls => {
            map {
                my $name = $_;
                $name => sub {
                    $called{$name}++;
                    my $outcome = $outcome{$name} // { ok => 1, body => 'same' };
                    return ref $outcome eq 'CODE' ? $outcome->() : {%$outcome};
                };
            } qw( perl rust )
        },
        compare => $args{compare} // sub {
            return { result => $_[0]{body} eq $_[1]{body} ? 'exact' : 'different' };
        },
        record => $args{record} // sub {
            return { rust_error => $_[1]{error}, rust_duration_seconds => $_[1]{duration_seconds} };
        },
    );
}

# enabling
{
    local %LJ::SERVICE_ROLLOUT;
    is( DW::ServiceRollout->new('test'), undef, 'not configured' );
    $LJ::SERVICE_ROLLOUT{test} = { rust_primary_pct => 100, shadow_pct => 100 };
    is( DW::ServiceRollout->new('test'), undef, 'configured but not enabled' );
}

# choosing the primary
{
    my $choose = sub {
        my ( $pct, $key ) = @_;
        local $LJ::SERVICE_ROLLOUT{test} = { enabled => 1, rust_primary_pct => $pct };
        return DW::ServiceRollout->new('test')->choose_primary($key);
    };
    my @keys = map { "http://example.com/$_.css" } 1 .. 1000;

    is( scalar( grep { $choose->( 0, $_ ) eq 'rust' } @keys ), 0, '0 percent is nothing' );
    is( scalar( grep { $choose->( 100, $_ ) eq 'rust' } @keys ), 1000,
        '100 percent is everything' );

    my @at10 = grep { $choose->( 10, $_ ) eq 'rust' } @keys;
    ok( @at10 > 50 && @at10 < 150, 'about 10 percent of keys' );
    is( scalar( grep { $choose->( 50, $_ ) eq 'rust' } @at10 ),
        scalar @at10, 'which stay on Rust as the percentage rises' );
}

# enabled alone is Perl only
{
    my $result = run_one( {} );
    is( $result->{body}, 'same', 'answered' );
    is_deeply( \%called, { perl => 1 }, 'only Perl ran' );
}

# the other implementation runs only when sampled, and never answers
{
    run_one( { shadow_pct => 0 } );
    is_deeply( \%called, { perl => 1 }, 'no shadow at 0 percent' );

    my $result = run_one( { shadow_pct => 100 }, rust => { ok => 1, body => 'other' } );
    is_deeply( \%called, { perl => 1, rust => 1 }, 'forward comparison' );
    is( $result->{body}, 'same', 'Perl answered' );
    my ($record) = records();
    is_deeply(
        [ @$record{qw( primary shadow )}, $record->{comparison}{result} ],
        [ 'perl', 'rust', 'different' ],
        'the difference was logged'
    );

    $result = run_one( { rust_primary_pct => 100, shadow_pct => 100 },
        rust => { ok => 1, body => 'other' } );
    is_deeply( \%called, { perl => 1, rust => 1 }, 'reverse comparison' );
    is( $result->{body},          'other', 'Rust answered' );
    is( ( records() )[0]{shadow}, 'perl',  'with Perl as the shadow' );

    run_one( { shadow_pct => 100 } );
    is_deeply( [ records() ], [], 'matching results are not logged' );
}

# nothing about the shadow reaches the caller
{
    for my $case (
        [ 'shadow failure' => { rust => { ok => 0, error => 'unreachable' } } ],
        [
            'shadow exception' => {
                rust => sub { die "boom\n" }
            }
        ],
        [
            'comparison exception' => {
                compare => sub { die "boom\n" }
            }
        ],
        )
    {
        my ( $name, $args ) = @$case;
        my $result = run_one( { shadow_pct => 100 }, %$args );
        my ($record) = records();
        is( $result->{body},               'same',       "$name: primary unchanged" );
        is( $record->{comparison}{result}, 'incomplete', "$name: logged as incomplete" );
        ok( defined $record->{rust_duration_seconds}, "$name: shadow duration retained" );
    }

    my $result = run_one(
        { shadow_pct => 100 },
        rust   => { ok => 1, body => 'other' },
        record => sub { die "boom\n" }
    );
    is( $result->{body}, 'same', 'record failure: primary unchanged' );

    metrics();
    $result = run_one( { shadow_pct => 100, discrepancy_log => "$dir/missing/log" },
        rust => { ok => 1, body => 'other' } );
    is( $result->{body}, 'same', 'unwritable log: primary unchanged' );
    ok( ( grep { /^dw\.service_rollout\.record:1\|c\|.*result:error/ } metrics() ), 'and counted' );
}

# a primary exception is still the caller's to handle
{
    my $survived = eval {
        run_one( { shadow_pct => 100 }, perl => sub { die "cleaner broke\n" } );
        1;
    };
    ok( !$survived, 'primary exception passed on' );
    like( $@, qr/cleaner broke/, 'unchanged' );
}

# the log is private
{
    run_one( { shadow_pct => 100 }, rust => { ok => 1, body => 'other' } );
    is( ( stat "$dir/log.jsonl.$$" )[2] & 0077, 0, 'no access for others' );
    records();
}

for my $result (qw( equivalent uncomparable )) {
    metrics();
    run_one( { shadow_pct => 100 }, compare => sub { return { result => $result } } );
    my @got = metrics();
    is( scalar( grep { /\.compare:1.*result:$result/ } @got ), 1, "count $result" );
    is( scalar( () = records() ), $result eq 'equivalent' ? 0 : 1, "logging for $result" );
}

# metrics
{
    metrics();
    run_one(
        { shadow_pct => 100 },
        perl => { ok => 1, body => 'a', tags => ['perl_result:pass'] },
        rust => { ok => 0, tags => ['rust_result:error'] }
    );
    my @got  = metrics();
    my $find = sub {
        my ($pattern) = @_;
        return scalar grep { /$pattern/ } @got;
    };
    is(
        $find->(
            qr/\.call:1\|c\|#.*role:primary,implementation:perl,result:success,perl_result:pass/),
        1,
        'primary call'
    );
    is(
        $find->(qr/\.call:1\|c\|#.*role:shadow,implementation:rust,result:error,rust_result:error/),
        1, 'shadow call'
    );
    is( $find->(qr/\.compare:1\|c\|#operation:test,primary:perl,result:incomplete/),
        1, 'comparison' );
    is( $find->(qr/\.call_duration_seconds:\d+\.\d+\|d\|#/), 2, 'both calls timed in seconds' );
    records();

    local $LJ::SERVICE_ROLLOUT{test} = { enabled => 1 };
    my $rollout = DW::ServiceRollout->new('test');
    $rollout->record_lookup(0);
    $rollout->record_lookup(1);
    $rollout->finish('success');
    @got = metrics();
    is( $find->(qr/\.opportunity:1\|c/),                                     2, 'opportunities' );
    is( $find->(qr/\.cache_hit:1\|c/),                                       1, 'hits' );
    is( $find->(qr/\.request_duration_seconds:[\d.]+\|d\|#.*mode:unpaired/), 1, 'unpaired time' );
}

done_testing;
