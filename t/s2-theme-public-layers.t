# t/s2-theme-public-layers.t
#
# Test that loading a system theme does not query the viewing user's own S2 layers.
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
use LJ::Customize;
use LJ::S2;
use LJ::S2Theme;
use LJ::Test qw(temp_user);

my $dbh   = LJ::get_db_writer();
my $sysid = LJ::get_userid('system') or plan skip_all => 'no system user in the test database';
my @layers;

sub add_layer {
    my ( $userid, $b2lid, $type, %info ) = @_;
    $dbh->do( 'INSERT INTO s2layers (b2lid, userid, type) VALUES (?,?,?)',
        undef, $b2lid, $userid, $type );
    die $dbh->errstr if $dbh->err;
    my $id = $dbh->{mysql_insertid};
    push @layers, $id;
    $dbh->do( 'INSERT INTO s2info (s2lid, infokey, value) VALUES (?,?,?)',
        undef, $id, $_, $info{$_} )
        foreach keys %info;
    return $id;
}

END {
    LJ::S2::delete_layer($_) foreach @layers;
    LJ::S2::get_public_layers( { force => 1 } ) if @layers;
}

my $uniq   = "t3publayers$$";
my $core   = add_layer( $sysid, 0, 'core', type => 'core', redist_uniq => "$uniq-core/layout" );
my $layout = add_layer(
    $sysid, $core, 'layout',
    type        => 'layout',
    name        => 'Public Layout',
    redist_uniq => "$uniq-pub/layout"
);
my $theme = add_layer(
    $sysid, $layout, 'theme',
    type        => 'theme',
    name        => 'Public Theme',
    redist_uniq => "$uniq-pub/theme"
);
LJ::S2::get_public_layers( { force => 1 } );

my $u           = temp_user();
my $user_layout = add_layer( $u->userid, $core, 'layout', type => 'layout', name => 'Own Layout' );
my $user_theme =
    add_layer( $u->userid, $user_layout, 'theme', type => 'theme', name => 'Own Theme' );

# Count lookups of the viewing user's own layers.
my $user_lookups = 0;
{
    no warnings 'redefine';
    my $orig = \&LJ::S2::get_layers_of_user;
    *LJ::S2::get_layers_of_user = sub {
        $user_lookups++ if LJ::want_userid( $_[0] ) == $u->userid;
        return $orig->(@_);
    };
}

# A fresh request and user object, as on a journal view.
sub load_theme {
    my ($themeid) = @_;
    LJ::start_request();
    my $viewer = LJ::load_userid( $u->userid );
    $user_lookups = 0;
    my $obj = LJ::S2Theme->new( themeid => $themeid, user => $viewer, undef_if_missing => 1 );
    return ( $obj, $user_lookups );
}

subtest 'system theme' => sub {
    my ( $obj, $lookups ) = load_theme($theme);
    ok( $obj, 'the theme loads' );
    is( $lookups,          0,                  "the user's own layers are not loaded" );
    is( $obj->layoutid,    $layout,            'the theme uses the public layout' );
    is( $obj->coreid,      $core,              'the core comes from the public layers' );
    is( $obj->layout_name, 'Public Layout',    'the layout name comes from the public layers' );
    is( $obj->layout_uniq, "$uniq-pub/layout", 'the theme is on a system layout' );
    ok( !$obj->is_custom, 'the theme is not custom' );

    LJ::start_request();
    $user_lookups = 0;
    is(
        LJ::Customize->get_layout_name( $layout, user => LJ::load_userid( $u->userid ) ),
        'Public Layout',
        'get_layout_name finds the public layout name'
    );
    is( $user_lookups, 0, "get_layout_name does not load the user's own layers" );
};

subtest "user's own theme" => sub {
    my ( $obj, $lookups ) = load_theme($user_theme);
    ok( $obj, 'the theme loads' );
    cmp_ok( $lookups, '>', 0, "the user's own layers are loaded" );
    is( $obj->layoutid,    $user_layout, "the theme uses the user's layout" );
    is( $obj->coreid,      $core,        "the core comes from the user's layout" );
    is( $obj->layout_name, 'Own Layout', "the layout name comes from the user's layers" );
    ok( !$obj->is_system_layout, 'the layout is not a system layout' );
    ok( $obj->is_custom,         'the theme is custom' );

    LJ::start_request();
    is( LJ::Customize->get_layout_name( $user_layout, user => LJ::load_userid( $u->userid ) ),
        'Own Layout', "get_layout_name finds the user's layout name" );

    # load_by_layoutid looks the user's layout up in the public layers first,
    # which leaves an empty entry for it in that shared hash
    LJ::start_request();
    my @themes = LJ::S2Theme->load_by_layoutid( $user_layout, LJ::load_userid( $u->userid ) );
    my ($own) = grep { $_->themeid == $user_theme } @themes;
    ok( $own, "load_by_layoutid finds the user's theme" );
    is( $own && $own->coreid, $core, "load_by_layoutid's theme has the user's layout's core" );
    is( $own && $own->layout_name, 'Own Layout', "load_by_layoutid's theme has the layout name" );
    is( LJ::Customize->get_layout_name( $user_layout, user => LJ::load_userid( $u->userid ) ),
        'Own Layout', "get_layout_name still finds the user's layout name" );
};

subtest "public uniq alias numbered like the user's layout" => sub {

    # the public layers hash keys layers by uniq as well as id
    my $other_core = add_layer( $sysid, 0, 'core', type => 'core', redist_uniq => "$uniq-core2" );
    add_layer(
        $sysid, $other_core, 'layout',
        type        => 'layout',
        name        => 'Alias Layout',
        redist_uniq => $user_layout
    );
    LJ::S2::get_public_layers( { force => 1 } );

    my ($obj) = load_theme($user_theme);
    is( $obj->coreid,      $core,        "the core comes from the user's layout" );
    is( $obj->layout_name, 'Own Layout', "the layout name comes from the user's layers" );

    LJ::start_request();
    is( LJ::Customize->get_layout_name( $user_layout, user => LJ::load_userid( $u->userid ) ),
        'Own Layout', "get_layout_name finds the user's layout name" );
};

subtest 'S2LID_REMAP populated still repairs user layers' => sub {
    my $retired_layout = add_layer(
        $sysid, $core, 'layout',
        type        => 'layout',
        name        => 'Retired Layout',
        redist_uniq => "$uniq-retired/layout"
    );
    my $stale_user_layer =
        add_layer( $u->userid, $retired_layout, 'user', type => 'user', name => 'Stale User' );

    local %LJ::S2LID_REMAP = ( $retired_layout => $layout );

    my ( $obj, $lookups ) = load_theme($theme);
    ok( $obj, 'the public theme loads when S2LID_REMAP is populated' );
    cmp_ok( $lookups, '>', 0, "the user's layers are loaded when S2LID_REMAP is populated" );
    my $repaired = LJ::S2::load_layer( $dbh, $stale_user_layer );
    is( $repaired->{b2lid}, $layout, 'S2Theme->new repairs remapped user layer parent' );

    my $stale_user_layer2 =
        add_layer( $u->userid, $retired_layout, 'user', type => 'user', name => 'Stale User 2' );
    LJ::start_request();
    $user_lookups = 0;
    is(
        LJ::Customize->get_layout_name( $layout, user => LJ::load_userid( $u->userid ) ),
        'Public Layout',
        'get_layout_name finds the public layout name when S2LID_REMAP is populated'
    );
    cmp_ok( $user_lookups, '>', 0,
        "get_layout_name loads the user's layers when S2LID_REMAP is populated" );
    my $repaired2 = LJ::S2::load_layer( $dbh, $stale_user_layer2 );
    is( $repaired2->{b2lid}, $layout, 'get_layout_name repairs remapped user layer parent' );
};

done_testing;
