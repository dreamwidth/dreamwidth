# t/user-prop-accessors.t
#
# Test that LJ::User::prop sends props with their own accessors to those
# accessors, and that it no longer builds a lookup hash on every call.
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
use B;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Test qw(temp_user);

my $u = temp_user();

# Accessor props go through their accessors: a retired stored value is read
# the way the accessor reads it, not raw.
$u->set_prop( entry_editor2 => 'rte0' );
is( $u->prop('entry_editor2'), 'rte1', 'entry_editor2 is read through its accessor' );
$u->set_prop( comment_editor => 'rte0' );
is( $u->prop('comment_editor'),
    $DW::Formats::default_format, 'comment_editor is read through its accessor' );

# Other props are read raw.
$u->set_prop( opt_whatemailshow => 'A' );
{
    my $raw  = 0;
    my $orig = \&LJ::User::raw_prop;
    no warnings 'redefine';
    local *LJ::User::raw_prop = sub { $raw++; return $orig->(@_) };

    is( $u->prop('opt_whatemailshow'), 'A', "plain prop gives its stored value" );
    is( $raw,                          1,   "plain prop is read raw" );
}

# Count the ops in prop() that build a hash: an anonymous hash and the map that
# fills it ran on every call before the accessor list moved to file scope.
sub count_ops {
    my ( $op, $name ) = @_;
    return 0 unless $op && $$op;
    my $n = $op->name eq $name ? 1 : 0;
    if ( $op->flags & B::OPf_KIDS ) {
        for ( my $kid = $op->first ; $$kid ; $kid = $kid->sibling ) {
            $n += count_ops( $kid, $name );
        }
    }
    return $n;
}

my $root = B::svref_2object( \&LJ::User::prop )->ROOT;
is( count_ops( $root, 'anonhash' ), 0, "prop builds no anonymous hash per call" );
is( count_ops( $root, 'mapwhile' ), 0, "prop runs no map per call" );

done_testing();
