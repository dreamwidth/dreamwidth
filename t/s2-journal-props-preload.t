#!/usr/bin/perl
#
# t/s2-journal-props-preload.t
#
# Rendering a journal page loads the journal's and the viewer's userprops in
# one memcache round trip each, rather than one round trip per prop.
#
# Authors:
#     SAPHID <saphid@users.noreply.github.com>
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
use LJ::Test qw(temp_user with_fake_memcache);
use LJ::S2;
use DW::Request::Standard;

# The test database has no S2 layers: compile core2 and a minimal layout as
# system layers, and give the journal a style that uses them.
my $system = LJ::load_user('system') or plan skip_all => 'no system user';
my $dbh    = LJ::get_db_writer();
my @layerids;

sub system_layer {
    my ( $type, $parent, $source ) = @_;
    $dbh->do( 'INSERT INTO s2layers (b2lid, userid, type) VALUES (?, ?, ?)',
        undef, $parent, $system->id, $type );
    my $id = $dbh->{mysql_insertid} or die 'no layer id';
    push @layerids, $id;

    my $err;
    LJ::S2::layer_compile( { s2lid => $id, b2lid => $parent, userid => $system->id, type => $type },
        \$err, { s2ref => \$source } )
        or die "compile $type: $err";
    return $id;
}

my $core_source = do {
    open my $fh, '<', "$ENV{LJHOME}/styles/core2.s2" or die "core2.s2: $!";
    local $/;
    <$fh>;
};
my $core   = system_layer( core => 0, $core_source );
my $layout = system_layer(
    layout => $core,
    qq{layerinfo "type" = "layout";\n} . qq{layerinfo "name" = "Props preload test layout";\n}
);

my $journal = temp_user();
my $viewer  = temp_user();
$_->update_self( { status => 'A' } ) foreach $journal, $viewer;

# The navigation strip shows the logged-in viewer's session.
my %sessid = map { $_->id => LJ::Session->create( $_, nolog => 1 )->id } $journal, $viewer;

my $styleid = LJ::S2::create_style( $journal, 'props preload' ) or die 'no style';
LJ::S2::set_style_layers( $journal, $styleid, core => $core, layout => $layout );
$journal->set_prop( stylesys => 2 );
$journal->set_prop( s2_style => $styleid );

END {
    LJ::S2::delete_user_style( $journal, $styleid ) if $styleid;
    LJ::S2::delete_layer($_) foreach @layerids;
}

my $entry = $journal->t_post_fake_entry( subject => 'Props preload entry' );
$journal->t_post_fake_entry( subject => "Props preload filler $_" ) foreach 1 .. 2;

# Count memcache round trips that fetch userprops, per user.
my %uprop_trips;
{
    no warnings 'redefine';
    my $get_multi = \&LJ::MemCache::get_multi;
    *LJ::MemCache::get_multi = sub {
        my %uids;
        foreach my $key (@_) {
            my $name = ref $key ? $key->[1] : $key;
            $uids{$1} = 1 if $name =~ /^uprop:(\d+):/;
        }
        $uprop_trips{$_}++ foreach keys %uids;
        return $get_multi->(@_);
    };
}

sub render {
    my ( $view, $remote ) = @_;
    my $path = $view eq 'entry' ? '/' . $entry->ditemid . '.html' : '/';

    LJ::start_request();
    DW::Request->reset;
    my $r = DW::Request::Standard->new(
        HTTP::Request->new( GET => 'http://localhost/users/' . $journal->user . $path ) );
    if ($remote) {
        $remote = LJ::load_userid( $remote->id );
        $remote->{_session} = LJ::Session->instance( $remote, $sessid{ $remote->id } );
    }
    LJ::set_remote($remote);

    my %opts = ( r => $r, pathextra => $view eq 'entry' ? $path : '' );
    $opts{ljentry} = $entry if $view eq 'entry';

    %uprop_trips = ();
    my $html = LJ::make_journal( $journal->user, $view, $remote, \%opts );
    return ( $html, {%uprop_trips} );
}

with_fake_memcache {

    # The viewer wants comment links that mark new comments (nc=). On main
    # only the recent and reading pages load that option before rendering,
    # so the entry page must not start adding nc= to its links.
    $viewer->set_prop( opt_nctalklinks => 1 );
    $entry->t_enter_comment( u => temp_user() );

    # first renders fill memcache, so the counted renders are warm
    foreach my $view (qw( lastn read entry )) {
        render( $view, $viewer );
        render( $view, undef );
    }

    # The reading page lists subscriptions, not the journal's own entries.
    my %shows = (
        lastn => qr/Props preload entry/,
        read  => qr/<title>[^<]*Reading/,
        entry => qr/Props preload entry/,
    );

    foreach my $view (qw( lastn read entry )) {
        my ( $html, $trips ) = render( $view, $viewer );
        like( $html, $shows{$view}, "$view: page renders" );
        unlike( $html, qr/Error running style/, "$view: style runs cleanly" );
        is( $trips->{ $journal->id }, 1, "$view: journal props in one round trip" );
        is( $trips->{ $viewer->id },  1, "$view: viewer props in one round trip" );
        like( $html, qr/[?&](?:amp;)?nc=1\b/, "$view: comment links mark new comments" )
            if $view eq 'lastn';
        unlike( $html, qr/[?&](?:amp;)?nc=\d/, "$view: comment links do not mark new comments" )
            if $view eq 'entry';

        ( $html, $trips ) = render( $view, undef );
        like( $html, $shows{$view}, "$view: logged-out page renders" );
        is( $trips->{ $journal->id }, 1, "$view: logged out, journal props in one round trip" );
    }

    # On your own journal the same user is both journal and viewer, so its
    # journal and viewer props are one round trip.
    my ( $html, $trips ) = render( 'lastn', $journal );
    like( $html, $shows{lastn}, 'own journal renders' );
    is( $trips->{ $journal->id }, 1, 'own journal: one round trip' );

    # The icons page reads the viewer's icons-page style preference before
    # rendering (the minimal layout here cannot print an icons page).
    render( 'icons', $viewer );
    ( $html, $trips ) = render( 'icons', $viewer );
    is( $trips->{ $viewer->id }, 1, 'icons: viewer props in one round trip' );
};

done_testing;
