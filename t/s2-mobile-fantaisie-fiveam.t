# t/s2-mobile-fantaisie-fiveam.t
#
# Test narrow-screen stylesheets for Fantaisie and Five AM.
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
use S2;
use S2::Compiler;

my $compiler = S2::Compiler->new( {} );
S2::set_domain('test-mobile-fantaisie-fiveam');

sub read_style {
    my ($file) = @_;
    open my $source, '<', "$ENV{LJHOME}/styles/$file" or die "Cannot open $file: $!";
    local $/;
    return <$source>;
}

sub load_style {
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

sub declarations_for {
    my ( $css, $selector ) = @_;
    my $declarations = '';
    while ( $css =~ /\s*([^{}]+?)\s*\{([^{}]*)\}/g ) {
        my ( $selectors, $body ) = ( $1, $2 );
        $declarations .= $body if grep { $_ eq $selector } split /\s*,\s*/, $selectors;
    }
    return $declarations;
}

sub layout_css {
    my ($context) = @_;
    my $css = '';
    local $S2::pout   = sub { $css .= join '', @_ };
    local $S2::pout_s = $S2::pout;
    S2::run_code( $context, 'print_stylesheet()' );
    $css =~ s{/\*.*?\*/}{}gs;
    return $css;
}

sub mobile_css {
    my ( $css, $breakpoint ) = @_;
    my ($mobile) = $css =~
        /\@media only screen and \(max-width: \Q$breakpoint\E\)\s*\{((?:[^{}]*\{[^{}]*\})*\s*)\}/;
    return $mobile // '';
}

load_style( 1, 'core', read_style('core2.s2') );
my $layer_id           = 1;
my %default_breakpoint = ( fantaisie => '45em', fiveam => '51em' );
for my $layout (qw(fantaisie fiveam)) {
    subtest $layout => sub {
        my $layout_id = ++$layer_id;
        load_style( $layout_id, 'layout',
            read_style('core2base/layout.s2') . read_style("$layout/layout.s2") );
        my $breakpoint = $default_breakpoint{$layout};
        my $css        = layout_css( S2::make_context( 1, $layout_id ) );
        my $mobile     = mobile_css( $css, $breakpoint );
        ok( length $mobile, "emits a narrow-screen stylesheet at $breakpoint" );

        my $user_id = ++$layer_id;
        load_style( $user_id, 'user',
            'layerinfo type = "user"; set medium_breakpoint_width = "37em";' );
        my $custom =
            mobile_css( layout_css( S2::make_context( 1, $layout_id, $user_id ) ), '37em' );
        like( declarations_for( $custom, '#canvas' ),
            qr/\bmargin-inline:\s*0;/, 'narrow-screen gutters follow a custom column breakpoint' );

        my $static_reply = '.comment-thread > .dwexpcomment[style*="margin-left:"]';
        my $static_cap =
            qr/\bmargin-left:\s*min\(calc\(\(var\(--comment-depth\)\s*-\s*1\)\s*\*\s*25px\),
                \s*50px,\s*20%\)\s*!important\s*;/x;
        like( declarations_for( $mobile, $static_reply ),
            $static_cap, 'caps the static inline indent while preserving shallow replies' );
        like( declarations_for( $custom, $static_reply ),
            $static_cap, 'the static indent cap follows a custom column breakpoint' );
        my @static_rules = $css =~ /\Q$static_reply\E\s*\{/g;
        is( scalar @static_rules, 1, 'caps the static indent only on narrow screens' );

        my $responsive_id = ++$layer_id;
        load_style( $responsive_id, 'user', <<'S2' );
layerinfo type = "user";
set comment_indent_style = "responsive";
set comment_indent_limit_mobile = 30;
S2
        my $responsive_css = layout_css( S2::make_context( 1, $layout_id, $responsive_id ) );
        my $responsive     = mobile_css( $responsive_css, $breakpoint );

        my $desktop_indent = '.comment-thread.comment-depth-indent-desktop';
        like( declarations_for( $responsive, $desktop_indent ),
            qr/\bmargin-left:\s*0;/, 'prevents desktop indents at the shared breakpoint' );

        my $mobile_indent = '.comment-thread.comment-depth-indent-mobile:not(.comment-depth-1)';
        like(
            declarations_for( $responsive, $mobile_indent ),
            qr/\bmargin-left:\s*min\(10px,\s*70px\s*\/\s*max\(1,
                \s*var\(--comment-indent-limit-mobile\)\s*-\s*1\)\)\s*;/x,
            'bounds the total responsive indent even with a high mobile depth limit'
        );
        for my $selector ( $desktop_indent, $mobile_indent ) {
            my @rules = $responsive_css =~ /\Q$selector\E\s*\{/g;
            is( scalar @rules, 1, "$selector is only overridden on narrow screens" );
            is( declarations_for( $mobile, $selector ),
                '', "$selector adds no nested margins in static mode" );
        }

        my $canvas = declarations_for( $mobile, '#canvas' );
        like( $canvas, qr/\bmargin-inline:\s*0;/, 'disables full-page side margins' );
        like( declarations_for( $mobile, '.comment-wrapper' ),
            qr/\bmin-width:\s*0;/, 'nested comments can shrink to fit their indented column' );
        my $gutter = $layout eq 'fantaisie' ? declarations_for( $mobile, '#content' ) : $canvas;
        like( $gutter, qr/\bpadding-inline:\s*[1-9]\d?px;/, 'uses fixed-width gutters' );
        if ( $layout eq 'fantaisie' ) {
            like( $gutter, qr/\bmargin-inline:\s*0;/, 'removes the percentage content margins' );
            for my $selector ( '.navigation', '.page-top .inner' ) {
                like( declarations_for( $mobile, $selector ),
                    qr/\bmargin-inline:\s*0;/, "$selector ornament stays inside the page" );
            }
            my $module = declarations_for( $mobile, '#content .module' );
            like( $module, qr/\bmax-width:\s*100%;/, 'fixed-width modules can shrink to fit' );
            like( $module, qr/\bbox-sizing:\s*border-box;/, 'module width includes its padding' );
            unlike( declarations_for( $mobile, '.page-read .has-userpic .entry-content' ),
                qr/\bpadding/, 'reading-page text keeps its column beside the userpic' );
        }
        else {
            is( declarations_for( $mobile, '.has-userpic .entry .contents' ),
                '', 'entry text keeps its column beside the userpic' );
            like( declarations_for( $mobile, '.entry .datetime' ),
                qr/\bfloat:\s*none;/,
                'timestamp does not compete with the entry subject for width' );
        }

        for my $kind (qw(entry comment)) {
            like(
                declarations_for( $mobile, ".$kind .header" ),
                qr/\boverflow-wrap:\s*break-word;/,
                "$kind header wraps long subjects"
            );
            unlike( declarations_for( $mobile, ".$kind-content" ),
                qr/\bclear:/, "$kind text starts beside the userpic" );
        }

        for my $kind (qw(entry comment module)) {
            my $content = declarations_for( $mobile, ".$kind-content" );
            like( $content, qr/\bmax-width:\s*100%;/, "$kind content is bounded by its parent" );
            like( $content, qr/\bbox-sizing:\s*border-box;/, "$kind width includes its padding" );
        }

        # Where text wraps around a floated userpic, the box holding both must be
        # the one that scrolls. Five AM's entry column does not wrap a float, and
        # its userpic hangs outside .contents, so there the text scrolls itself.
        my $entry_scroller =
            $layout eq 'fantaisie' ? '.entry .contents > .inner' : '.entry-content';
        for my $selector ( $entry_scroller, '.comment .contents > .inner', '.module-content' ) {
            like(
                declarations_for( $mobile, $selector ),
                qr/\boverflow-x:\s*auto;/,
                "$selector scrolls wide content"
            );
        }
        unlike( declarations_for( $mobile, '.comment-content' ),
            qr/\boverflow-x:/, 'comment text can wrap around the userpic' );
    };
}

done_testing;
