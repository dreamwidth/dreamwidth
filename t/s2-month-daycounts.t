# t/s2-month-daycounts.t
#
# Month navigation must work with unordered calendar day counts.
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
use LJ::Test qw(temp_user with_fake_memcache);
use LJ::S2;
use DW::Request::Standard;
use HTTP::Request;

with_fake_memcache {
    my $u   = temp_user();
    my $uid = $u->id;
    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );

    # The grouped day-count query has no ORDER BY. Two days in the same
    # month can arrive apart, with nearer months before or after farther ones.
    LJ::MemCache::set(
        [ $uid, "dayct2:$uid:p" ],
        [
            [ 2023, 12, 31, 1 ],
            [ 2024, 3,  1,  1 ],
            [ 2023, 12, 1,  1 ],
            [ 2023, 11, 30, 1 ],
            [ 2024, 2,  29, 1 ],
        ]
    );

    no warnings 'redefine';
    local *LJ::S2::Page           = sub { return {} };
    local *S2::get_property_value = sub { return 0 };
    use warnings 'redefine';

    my $page = LJ::S2::MonthPage( $u, undef,
        { getargs => {}, ctx => {}, pathextra => '/2024/01/', vhost => '' } );

    like( $page->{prev_url}, qr{/2023/12/$}, 'empty January links back to December' );
    like( $page->{next_url}, qr{/2024/02/$}, 'empty January links forward to February' );
    is_deeply(
        [ map { $_->{redir_key} } @{ $page->{months} } ],
        [qw(202311 202312 202402 202403)],
        'the month picker lists each occupied month once in chronological order'
    );
};

done_testing;
