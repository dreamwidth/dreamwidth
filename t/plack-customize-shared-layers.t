#!/usr/bin/perl
#
# t/plack-customize-shared-layers.t
#
# Rendering the Modules customizer must not change the loaded core layer,
# which later requests in the same process share.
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
use HTTP::Request::Common;
use Plack::Test;
use Storable ();
BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user);

# This integration test uses the devcontainer database with compiled themes.
plan skip_all => 'Customization integration requires a development server'
    unless $LJ::IS_DEV_SERVER;
my $public = LJ::S2::get_public_layers();
plan skip_all => 'Install the ciel/indil S2 theme for customization integration tests'
    unless $public->{'ciel/indil'} && $public->{core2};
local $LJ::DEFAULT_STYLE = { core => 'core2', layout => 'ciel/layout', theme => 'ciel/indil' };
my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';
local $LJ::IS_DEV_SERVER              = 1;
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'customizeShared';
my $u    = temp_user();
my $core = $public->{core2}->{s2lid};

sub form_token {
    my ($content) = @_;
    my ($token)   = $content =~ /name=['"]lj_form_auth['"][^>]*value=['"]([^'"]+)/;
    return $token;
}

sub core_data {
    my $domain = $S2::Domains{$S2::CurrentDomain};
    return Storable::dclone(
        { prop => $domain->{layerprop}{$core} || {}, set => $domain->{layerset}{$core} || {} } );
}

test_psgi $app, sub {
    my $cb = shift;

    # give the journal its own style and user layer
    my $options = '/customize/options?as=' . $u->user . '&authas=' . $u->user;
    my $res     = $cb->( GET "$options&group=customcss" );
    $cb->(
        POST "$options&group=customcss",
        Content => [
            lj_form_auth                     => form_token( $res->content ),
            'Widget[S2PropGroup]_custom_css' => '/* shared layers fixture */',
        ]
    );
    ok( LJ::load_user( $u->user, 'force' )->prop('s2_style'), 'journal has its own style' );

    # keep core loaded as it is now for the rest of the test, so neither a
    # reload nor a revalidation replaces it while we compare
    LJ::S2::load_layers($core);
    ok( S2::layer_loaded($core), 'core loaded' );
    $S2::Domains{$S2::CurrentDomain}{layer}{$core} = time() + 3600;
    my $before = core_data();

    for my $n ( 1, 2 ) {
        $res = $cb->( GET "$options&group=modules" );
        ok( $res->is_success, "modules customizer renders ($n)" );
        like( $res->content, qr/module_navlinks/, "modules customizer lists navlinks ($n)" );
    }
    my $after = core_data();
    is_deeply( $after->{prop}, $before->{prop}, 'core property definitions unchanged' );
    is_deeply( $after->{set},  $before->{set},  'core property values unchanged' );
};
done_testing;
