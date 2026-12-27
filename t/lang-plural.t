# t/lang-plural.t
#
# Test plural selection when a child language inherits fewer forms than it uses.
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

use LJ::Lang;

for my $case ( [ lv => 0 ], [ ru => 11 ], [ pl => 1000012 ] ) {
    my ( $lang, $count ) = @$case;
    is( LJ::Lang::resolve_plural( $lang, { num => $count }, 'num', 'day|days' ),
        'days', "$lang keeps the inherited plural for $count" );
}

is( LJ::Lang::resolve_plural( 'ru', { num => 22 }, 'num', 'one|few|many' ),
    'few', 'keep the selected middle form' );
is( LJ::Lang::resolve_plural( 'ru', { num => 111 }, 'num', 'one|few|many' ),
    'many', 'use the third form when supplied' );
is( LJ::Lang::resolve_plural( 'ru', { num => 111 }, 'num', 'one|few|' ),
    '', 'preserve an explicitly empty third form' );

done_testing();
