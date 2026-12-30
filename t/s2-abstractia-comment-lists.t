# t/s2-abstractia-comment-lists.t
#
# Check Abstractia comment list indentation beside a left userpic in Chrome.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::S2;
use S2;
use S2::Compiler;

plan skip_all => 'Requires the devcontainer screenshot tools'
    unless -x '/usr/bin/google-chrome-stable'
    && -d '/opt/dw-screenshot/node_modules/puppeteer-core';

my $compiler = S2::Compiler->new( {} );
S2::set_domain('test-abstractia-comment-lists');

sub load_style_layer {
    my ( $id, $type, $source ) = @_;
    my $compiled;
    $compiler->compile_source(
        {
            type           => $type,
            source         => \$source,
            output         => \$compiled,
            layerid        => $id,
            builtinPackage => 'S2::Builtin::LJ',
        }
    );
    S2::load_layer( $id, $compiled, 0 );
}

sub read_style {
    my ($file) = @_;
    open my $source, '<', "$ENV{LJHOME}/styles/$file" or die "Cannot open $file: $!";
    local $/;
    return <$source>;
}

load_style_layer( 1, 'core',   read_style('core2.s2') );
load_style_layer( 2, 'layout', read_style('abstractia/layout.s2') );
load_style_layer( 3, 'user',   'layerinfo type = "user"; set userpics_position = "left";' );

my $ctx = S2::make_context( 1, 2, 3 );
LJ::S2::populate_system_props($ctx);
open my $browser, '|-', 'node', "$ENV{LJHOME}/t/browser/abstractia-comment-lists.js"
    or die "Cannot start browser check: $!";
{
    local $S2::pout   = sub { print {$browser} @_ };
    local $S2::pout_s = $S2::pout;
    S2::run_code( $ctx, 'Page::print_default_stylesheet()', { _type => 'Page' } );
}
ok( close($browser), 'Comment lists retain their marker space and hanging indent beside an icon' );
done_testing;
