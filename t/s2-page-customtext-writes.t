# t/s2-page-customtext-writes.t
#
# Test that building an S2 Page does not rewrite unchanged custom text userprops.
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
use HTTP::Request;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Request::Standard;
use LJ::Test qw(temp_user with_fake_memcache);
use LJ::S2;
use S2;
use S2::Compiler;

my $compiler = S2::Compiler->new( {} );
S2::set_domain('test-page-customtext-writes');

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

my $core = do {
    open my $source, '<', "$ENV{LJHOME}/styles/core2.s2" or die "Cannot open core2.s2: $!";
    local $/;
    <$source>;
};
load_style_layer( 1, 'core', $core );
load_style_layer( 2, 'user',
    'layerinfo type = "user"; set text_module_customtext = "Notes from the layer";' );
load_style_layer( 3, 'user', 'layerinfo type = "user"; set text_module_customtext_content = "0";' );

# Count the statements set_prop sends to the clustered userprop tables.
my $writes = 0;
{
    no warnings 'redefine';
    my $do = \&DBI::db::do;
    *DBI::db::do = sub {
        $writes++
            if $_[1] =~ /^\s*(?:REPLACE|DELETE|INSERT|UPDATE)\b.*\buserprop(?:lite2|blob)\b/si;
        return $do->(@_);
    };
}

# Build the Page the way a journal view does, then print its custom text module.
sub view {
    my ( $u, @layers ) = @_;
    LJ::start_request();
    DW::Request->reset;
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://www.dw.test/' ) );
    $u = LJ::load_userid( $u->userid );
    $u->{_journalbase} = 'https://journal.example';

    my $ctx    = S2::make_context( 1, @layers );
    my $before = $writes;
    my $page   = LJ::S2::Page( $u, { ctx => $ctx, getargs => {} } );
    my $count  = $writes - $before;

    my $html = '';
    local $LJ::S2::CURR_PAGE = $page;
    local $LJ::S2::CURR_CTX  = $ctx;
    local $S2::pout          = sub {
        $html .= join '', map { $_ // '' } @_;
    };
    local $S2::pout_s = $S2::pout;
    S2::run_code( $ctx, 'print_module_customtext()' );
    return ( $count, $html, $page );
}

sub stored {
    my ( $u, $prop ) = @_;
    LJ::start_request();
    return LJ::load_userid( $u->userid )->prop($prop);
}

subtest 'journal without custom text' => sub {
    my $u = temp_user();
    my ( $first_writes,  $first_html,  $first_page )  = view($u);
    my ( $second_writes, $second_html, $second_page ) = view($u);

    is( $first_writes,  1,           'the first view stores only the default title' );
    is( $second_writes, 0,           'the second view writes no userprops' );
    is( $second_html,   $first_html, 'both views print the same custom text module' );
    is( $second_page->{customtext_title}, 'Custom Text', 'the page uses the layer default title' );
    is( $second_page->{customtext_url}     // '', '', 'the page has no custom text link' );
    is( $second_page->{customtext_content} // '', '', 'the page has no custom text content' );
    like( $second_html, qr/Custom Text/, 'the module prints the default title' );
    is( stored( $u, 'customtext_title' ), 'Custom Text', 'the default title is still stored' );
};

subtest 'journal with its own custom text' => sub {
    my $u = temp_user();
    $u->set_prop( customtext_title   => 'My links' );
    $u->set_prop( customtext_url     => 'https://example.com/links' );
    $u->set_prop( customtext_content => '<b>Hello</b>' );
    my ( $first_writes,  $first_html )  = view($u);
    my ( $second_writes, $second_html ) = view($u);

    is( $first_writes,  0,           'the first view writes no userprops' );
    is( $second_writes, 0,           'the second view writes no userprops' );
    is( $second_html,   $first_html, 'both views print the same custom text module' );
    like( $second_html, qr/My links/,     'the module prints the custom title' );
    like( $second_html, qr{<b>Hello</b>}, 'the module prints the custom content' );
};

subtest 'layer title still replaces the stored default' => sub {
    my $u = temp_user();
    $u->set_prop( customtext_title => 'Custom Text' );
    my ( $first_writes,  $first_html )  = view( $u, 2 );
    my ( $second_writes, $second_html ) = view( $u, 2 );

    is( $first_writes, 1, 'the first view stores the layer title' );
    is(
        stored( $u, 'customtext_title' ),
        'Notes from the layer',
        'the layer title replaces the stored default'
    );
    is( $second_writes, 0,           'the second view writes no userprops' );
    is( $second_html,   $first_html, 'both views print the same custom text module' );
    like( $second_html, qr/Notes from the layer/, 'the module prints the layer title' );
};

subtest 'layer content that set_prop stores as nothing' => sub {
    my $u = temp_user();
    view( $u, 3 );
    my ( $writes, $html, $page ) = view( $u, 3 );

    is( $writes, 0, 'a later view writes no userprops' );
    is( stored( $u, 'customtext_content' ) // '', '', 'no content is stored' );
    is( $page->{customtext_content} // '', '', 'the page has no custom text content' );
};

subtest 'empty custom text read from memcache' => sub {
    with_fake_memcache {
        my $u = temp_user();
        view($u);
        my ( $writes, $html, $page ) = view($u);

        is( $writes, 0, 'a later view writes no userprops' );
        ok( !defined $page->{customtext_url},     'the page has no custom text link' );
        ok( !defined $page->{customtext_content}, 'the page has no custom text content' );
    };
};

done_testing;
