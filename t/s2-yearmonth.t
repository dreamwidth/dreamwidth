# t/s2-yearmonth.t
#
# Test S2 calendar navigation across years with and without entries.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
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

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::S2;

my $base = 'https://journal.example';
my $page = {
    _u          => { _journalbase => $base },
    _day_counts => {
        2022 => { 4  => { 1  => 1 }, 12 => { 31 => 1 } },
        2024 => { 12 => { 31 => 1 } },
        2025 => { 1  => { 1  => 1 } },
        2027 => { 1  => { 1  => 1 }, 9 => { 1 => 1 } },
    },
};

my $dec = LJ::S2::YearMonth( $page, { year => 2024, month => 12 }, 0 );
my $jan = LJ::S2::YearMonth( $page, { year => 2025, month => 1 },  0 );

is( $dec->{next_url}, "$base/2025/01/", 'December links forward to January' );
is( $jan->{prev_url}, "$base/2024/12/", 'January links back to December' );
is( $dec->{prev_url}, "$base/2022/12/", 'previous link finds the last active month before 2023' );
is( $jan->{next_url}, "$base/2027/01/", 'next link finds the first active month after 2026' );

is_deeply( $dec->{next_date}, LJ::S2::Date( 2025, 1,  0 ), 'next date matches January' );
is_deeply( $jan->{prev_date}, LJ::S2::Date( 2024, 12, 0 ), 'previous date matches December' );

done_testing();
