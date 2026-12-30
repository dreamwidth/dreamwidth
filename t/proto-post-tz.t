# t/proto-post-tz.t
#
# Test entry timestamps for signed HHMM offsets in postevent.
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
use Test::MockTime qw(set_fixed_time restore_time);

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Entry;
use LJ::Protocol;
use LJ::Test qw(temp_user);

my $u = temp_user();
set_fixed_time(1709164800);    # 2024-02-29 00:00 UTC

for my $case (
    [ '-0330', '2024-02-28 20:30:00' ],
    [ '+0530', '2024-02-29 05:30:00' ],
    [ '+0545', '2024-02-29 05:45:00' ],
    )
{
    my ( $tz, $expected ) = @$case;
    my $err = 0;
    my $res =
        LJ::Protocol::do_request( 'postevent',
        { username => $u->user, ver => 1, event => "Posted at $tz", tz => $tz },
        \$err, { noauth => 1 } );
    ok( $res && $res->{itemid}, "posted with $tz" ) or do { diag($err); next };
    my $entry = LJ::Entry->new( $u, jitemid => $res->{itemid} );
    is( $entry->eventtime_mysql, $expected, "entry stores local time for $tz" );
}

restore_time();
done_testing();
