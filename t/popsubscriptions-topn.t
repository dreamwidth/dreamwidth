#!/usr/bin/perl
# t/popsubscriptions-topn.t
#
# The popular subscriptions page picks its 500 most popular accounts by
# bucketing the counts, in the same order as the full sort it replaced,
# reading each count once.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use DW::Controller::Manage::Circle::PopSubscriptions;

package CountingHash {
    use parent -norequire, 'Tie::StdHash';
    require Tie::Hash;
    our $fetches = 0;
    sub FETCH { $fetches++; $_[0]->{ $_[1] } }
}

my $top = DW::Controller::Manage::Circle::PopSubscriptions->can('_most_popular');
ok( $top, 'the page has a top-N helper' ) or BAIL_OUT('nothing to test');

# what the page did before: sort every candidate, keep the first 500
sub full_sort {
    my ($count) = @_;
    my @pop = sort { $count->{$b} <=> $count->{$a} } keys %$count;
    return splice( @pop, 0, 500 );
}

srand(20261201);
my %cases = (
    'no candidates'                     => {},
    'one candidate'                     => { 7 => 1 },
    'fewer than 500, all tied'          => { map { $_ => 3 } 1 .. 120 },
    'fewer than 500, few counts'        => { map { $_ => 1 + int( rand 4 ) } 1 .. 400 },
    'ties straddle the 500 cutoff'      => { map { $_ => 1 + int( rand 6 ) } 1 .. 3000 },
    'a large circle, many counts'       => { map { $_ => 1 + int( rand 750 ) } 1 .. 20000 },
    'exactly 500 candidates'            => { map { $_ => 1 + int( rand 10 ) } 1 .. 500 },
    'sparse counts with a single giant' => { ( map { $_ => 1 } 1 .. 700 ), 9999 => 750 },
);

foreach my $name ( sort keys %cases ) {
    my $count = $cases{$name};
    is_deeply( [ $top->( $count, 500 ) ], [ full_sort($count) ], "$name: same list and order" );
}

# Count reads of %count as the stand-in for comparator calls: the sort reads
# two counts per comparison, the buckets read each count once.
my $n = 20000;
tie my %tied, 'CountingHash';
%tied = %{ $cases{'a large circle, many counts'} };

$CountingHash::fetches = 0;
my @before     = full_sort( \%tied );
my $sort_reads = $CountingHash::fetches;

$CountingHash::fetches = 0;
my @after        = $top->( \%tied, 500 );
my $bucket_reads = $CountingHash::fetches;

is_deeply( \@after, \@before, 'same list from a tied hash' );
is( $bucket_reads, $n, "buckets read each of the $n counts once" );
cmp_ok( $sort_reads, '>', 10 * $n, "the full sort read counts $sort_reads times" );
diag("count reads for n=$n: full sort $sort_reads, buckets $bucket_reads");

done_testing();
