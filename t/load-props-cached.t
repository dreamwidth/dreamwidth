# t/load-props-cached.t
#
# Test that LJ::load_props only takes a database reader when a prop list is not cached.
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
use LJ::Test qw(temp_user with_fake_memcache);

my $readers = 0;
{
    no warnings 'redefine';
    my $orig = \&LJ::get_db_reader;
    *LJ::get_db_reader = sub { $readers++; return $orig->(@_) };
}

LJ::load_props(qw(user log talk));
ok( defined $LJ::CACHE_PROP{user}, 'the user prop list is cached' );

with_fake_memcache {
    my $u = temp_user();
    $u->set_prop( timezone => 'Europe/London' );

    LJ::start_request();
    my $fresh = LJ::load_userid( $u->userid );
    $readers = 0;
    $fresh->preload_props('timezone');
    is( $fresh->{timezone}, 'Europe/London', 'the prop is loaded from memcache' );
    is( $readers, 0, 'preload_props takes no reader for a memcache hit' );

    $readers = 0;
    $fresh->preload_props('timezone');
    is( $readers, 0, 'preload_props takes no reader for a prop already loaded' );
};

$readers = 0;
LJ::load_props(qw(user log talk));
is( $readers, 0, 'load_props takes no reader when every list is cached' );

{
    local $LJ::CACHE_PROP{log};
    $readers = 0;
    LJ::load_props(qw(user log));
    is( $readers, 1, 'load_props takes a reader when a list is not cached' );
    ok( $LJ::CACHE_PROP{log}{current_mood}, 'the list is loaded' );
}

ok( !eval { LJ::load_props(qw(user bogus)); 1 }, 'an unknown list is still refused' );
like( $@, qr/invalid property list/, 'with the usual error' );

done_testing;
