# t/upcoming-birthdays.t
#
# Test upcoming birthday ordering and cache rollover at calendar boundaries.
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

use Test::More tests => 4;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DateTime;
use LJ::Test qw(temp_user with_fake_memcache);

sub watch_birthday {
    my ( $owner, $date ) = @_;
    my $friend = temp_user();
    $owner->add_edge( $friend, watch => { nonotify => 1 } );
    $friend->set_prop( 'opt_showbday',  'D' );
    $friend->set_prop( 'opt_sharebday', 'A' );
    $friend->do( "REPLACE INTO birthdays (userid, nextbirthday) VALUES (?, ?)",
        undef, $friend->id, LJ::mysqldate_to_time( $date, 1 ) )
        or die $friend->errstr;
    return $friend;
}

with_fake_memcache {

    # Advance notifications have already moved both birthdays to the following year.
    my $owner = temp_user();
    my $dec   = watch_birthday( $owner, '2025-12-31 05:00:00' );
    my $jan   = watch_birthday( $owner, '2026-01-01 03:00:00' );

    my $now = DateTime->new( year => 2024, month => 12, day => 31, hour => 18, time_zone => 'UTC' );
    no warnings 'redefine';
    local *LJ::User::time_now = sub { $now->clone };

    my $both = [ [ 12, 31, $dec->user ], [ 1, 1, $jan->user ] ];
    is_deeply( [ $owner->get_birthdays( months_ahead => 1 ) ],
        $both, "today's birthday stays ahead of New Year's Day all evening" );
    is_deeply( [ $owner->get_birthdays( full => 1 ) ],
        $both, "the year includes today's birthday exactly once, first" );

    $now->add( hours => 6 );
    is_deeply(
        [ $owner->get_birthdays( months_ahead => 1 ) ],
        [ [ 1, 1, $jan->user ] ],
        "the cached list drops yesterday at midnight"
    );

    $now = DateTime->new( year => 2024, month => 1, day => 31, time_zone => 'UTC' );
    my $other = temp_user();
    my $leap  = watch_birthday( $other, '2024-02-29 09:00:00' );
    watch_birthday( $other, '2024-03-01 02:00:00' );
    is_deeply(
        [ $other->get_birthdays( months_ahead => 1 ) ],
        [ [ 2, 29, $leap->user ] ],
        'one month from January 31 includes leap day but stops there'
    );
};
