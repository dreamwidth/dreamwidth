#!/usr/bin/perl
#
# t/s2-journal-props-preload.t
#
# Rendering a journal page loads the journal's and the viewer's rendering-only
# userprops in one batched memcache round trip per user (two total including the
# initial style/status check), rather than one round trip per prop, and defers
# that batch until after early returns (redirects, suspended/deleted errors).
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

    my %expected_viewer_trips = (
        lastn => 3,    # viewing style + Page/JS batch + RecentPage opt_nctalklinks batch
        read  => 3,    # viewing style + Page/JS batch + FriendsPage batch after 304 check
        entry => 3,    # viewing style + Page/JS/entry batch + load_comments opt_echi_display
    );

    foreach my $view (qw( lastn read entry )) {
        my ( $html, $trips ) = render( $view, $viewer );
        like( $html, $shows{$view}, "$view: page renders" );
        unlike( $html, qr/Error running style/, "$view: style runs cleanly" );
        is( $trips->{ $journal->id }, 2, "$view: journal props in two round trips" );
        is(
            $trips->{ $viewer->id },
            $expected_viewer_trips{$view},
            "$view: viewer props in $expected_viewer_trips{$view} round trips"
        );
        like( $html, qr/[?&](?:amp;)?nc=1\b/, "$view: comment links mark new comments" )
            if $view eq 'lastn';
        unlike( $html, qr/[?&](?:amp;)?nc=\d/, "$view: comment links do not mark new comments" )
            if $view eq 'entry';

        ( $html, $trips ) = render( $view, undef );
        like( $html, $shows{$view}, "$view: logged-out page renders" );
        is( $trips->{ $journal->id }, 2, "$view: logged out, journal props in two round trips" );
    }

    # On your own journal the same user is both journal and viewer, so the
    # deferred journal and viewer rendering props load in one combined batch.
    my ( $html, $trips ) = render( 'lastn', $journal );
    like( $html, $shows{lastn}, 'own journal renders' );
    is( $trips->{ $journal->id }, 2, 'own journal: two round trips total' );

    # The icons page reads the viewer's icons-page style preference before
    # rendering (the minimal layout here cannot print an icons page).
    render( 'icons', $viewer );
    ( $html, $trips ) = render( 'icons', $viewer );
    is( $trips->{ $viewer->id }, 2, 'icons: viewer props in two round trips' );

    subtest 'early returns skip rendering-only viewer props' => sub {
        my $imagelinks_prop = LJ::get_prop( 'user', 'opt_imagelinks' )
            or die 'no opt_imagelinks prop';
        my $imageundef_prop = LJ::get_prop( 'user', 'opt_imageundef' )
            or die 'no opt_imageundef prop';
        my $stats_prop = LJ::get_prop( 'user', 'exclude_from_own_stats' )
            or die 'no exclude_from_own_stats prop';
        my $iconstyle_prop = LJ::get_prop( 'user', 'opt_viewiconstyle' )
            or die 'no opt_viewiconstyle prop';
        my $echi_prop = LJ::get_prop( 'user', 'opt_echi_display' )
            or die 'no opt_echi_display prop';

        my $nocomments_entry = $journal->t_post_fake_entry( subject => 'Comments disabled entry' );
        $nocomments_entry->set_prop( opt_nocomments => 1 );
        {
            LJ::start_request();
            DW::Request->reset;
            my $path = '/' . $nocomments_entry->ditemid . '.html';
            my $r    = DW::Request::Standard->new(
                HTTP::Request->new( GET => 'http://localhost/users/' . $journal->user . $path ) );
            my $remote = LJ::load_userid( $viewer->id );
            $remote->{_session} = LJ::Session->instance( $remote, $sessid{ $viewer->id } );
            LJ::set_remote($remote);
            LJ::make_journal( $journal->user, 'entry', $remote,
                { r => $r, pathextra => $path, ljentry => $nocomments_entry } );
        }

        my $suspended = temp_user();
        $suspended->update_self( { status => 'A', statusvis => 'S' } );
        $suspended->set_prop( stylesys => 2 );

        # Warm the suspended journal's initial props so only viewer's opt_imagelinks misses cache.
        {
            LJ::start_request();
            DW::Request->reset;
            my $r = DW::Request::Standard->new(
                HTTP::Request->new( GET => 'http://localhost/users/' . $suspended->user . '/' ) );
            my $remote = LJ::load_userid( $viewer->id );
            LJ::set_remote($remote);
            my $sv = 0;
            LJ::make_journal( $suspended->user, 'lastn', $remote,
                { r => $r, pathextra => '', handle_with_siteviews_ref => \$sv } );
        }

        my $viewer_cluster_down = sub {
            my ($orig) = @_;
            return sub {
                my $target = $_[0];
                return undef if LJ::isu($target) && $target->id == $viewer->id;
                return $orig->(@_);
            };
        };

        no warnings 'redefine';
        local *LJ::get_cluster_master = $viewer_cluster_down->( \&LJ::get_cluster_master );
        local *LJ::get_cluster_reader = $viewer_cluster_down->( \&LJ::get_cluster_reader );

        # Evict rendering-only viewer props; Page/viewing-style props remain cached.
        LJ::MemCache::delete(
            [ $viewer->id, "uprop:" . $viewer->id . ":" . $imagelinks_prop->{id} ] );
        LJ::MemCache::delete(
            [ $viewer->id, "uprop:" . $viewer->id . ":" . $imageundef_prop->{id} ] );

        # 1) Empty ?tag= redirects to /tag/ without touching viewer's unavailable cluster.
        LJ::start_request();
        DW::Request->reset;
        my $r_tag = DW::Request::Standard->new(
            HTTP::Request->new( GET => 'http://localhost/users/' . $journal->user . '/?tag=' ) );
        my $remote_tag = LJ::load_userid( $viewer->id );
        LJ::set_remote($remote_tag);
        my %tag_opts = ( r => $r_tag, pathextra => '', getargs => { tag => '' } );
        eval { LJ::make_journal( $journal->user, 'lastn', $remote_tag, \%tag_opts ) };
        is( $@, '', '?tag= redirect does not throw when viewer cluster is unavailable' );
        like( $tag_opts{redir} // '', qr{/tag/$}, '?tag= redirects to /tag/' );

        # 2) Suspended journal returns 403 without touching viewer's unavailable cluster.
        LJ::start_request();
        DW::Request->reset;
        my $r_susp = DW::Request::Standard->new(
            HTTP::Request->new( GET => 'http://localhost/users/' . $suspended->user . '/' ) );
        my $remote_susp = LJ::load_userid( $viewer->id );
        LJ::set_remote($remote_susp);
        my $sv        = 0;
        my %susp_opts = ( r => $r_susp, pathextra => '', handle_with_siteviews_ref => \$sv );
        eval { LJ::make_journal( $suspended->user, 'lastn', $remote_susp, \%susp_opts ); };
        is( $@, '', 'suspended journal does not throw when viewer cluster is unavailable' );
        is( $r_susp->status,            403,         'suspended journal sets 403 status' );
        is( $susp_opts{handler_return}, $r_susp->OK, 'suspended journal handled cleanly' );

        # 3) Recent entries page does not fetch opt_viewiconstyle from viewer's cluster.
        LJ::MemCache::delete(
            [ $viewer->id, "uprop:" . $viewer->id . ":" . $iconstyle_prop->{id} ] );
        my ($lastn_html) = eval { render( 'lastn', $viewer ) };
        is( $@, '',
            'recent page does not throw when opt_viewiconstyle misses and cluster is down' );
        like(
            $lastn_html // '',
            qr/<title>[^<]*Recent Entries/,
            'recent page renders past preload_props when opt_viewiconstyle misses'
        );

        # 4) Entry page with comments disabled does not fetch opt_echi_display.
        LJ::MemCache::delete( [ $viewer->id, "uprop:" . $viewer->id . ":" . $echi_prop->{id} ] );
        LJ::start_request();
        DW::Request->reset;
        my $nc_path = '/' . $nocomments_entry->ditemid . '.html';
        my $r_nc    = DW::Request::Standard->new(
            HTTP::Request->new( GET => 'http://localhost/users/' . $journal->user . $nc_path ) );
        my $remote_nc = LJ::load_userid( $viewer->id );
        $remote_nc->{_session} = LJ::Session->instance( $remote_nc, $sessid{ $viewer->id } );
        LJ::set_remote($remote_nc);
        my $nc_html = eval {
            LJ::make_journal( $journal->user, 'entry', $remote_nc,
                { r => $r_nc, pathextra => $nc_path, ljentry => $nocomments_entry } );
        };
        is( $@, '',
'comments-disabled entry does not throw when opt_echi_display misses and cluster is down'
        );
        like(
            $nc_html // '',
            qr/Comments disabled entry/,
            'comments-disabled entry renders past preload_props when opt_echi_display misses'
        );

        # 6) Archive page never reads the viewer's shortcut settings; a failed
        # batch must not stop it rendering while the viewer's cluster is down.
        # The reading page reads opt_shortcuts itself, so put it back afterwards.
        my $shortcuts_prop = LJ::get_prop( 'user', 'opt_shortcuts' )
            or die "no opt_shortcuts userprop";
        my $shortcuts_key = [ $viewer->id, "uprop:" . $viewer->id . ":" . $shortcuts_prop->{id} ];
        my $shortcuts_val = LJ::MemCache::get($shortcuts_key);
        LJ::MemCache::delete($shortcuts_key);
        my ($archive_html) = eval { render( 'archive', $viewer ) };
        LJ::MemCache::set( $shortcuts_key, $shortcuts_val ) if defined $shortcuts_val;
        is( $@, '', 'archive page does not throw when opt_shortcuts misses and cluster is down' );
        unlike(
            $archive_html // '',
            qr/Error preparing to run|No database handle/,
            'archive page renders past a failed batch when opt_shortcuts misses'
        );
        like( $archive_html // '', qr/<title>/, 'archive page has a title' );

        # 5) Reading-page If-Modified-Since 304 skips the new batch (including
        # opt_imageundef and exclude_from_own_stats) when viewer's cluster is unavailable.
        LJ::MemCache::delete( [ $viewer->id, "uprop:" . $viewer->id . ":" . $stats_prop->{id} ] );
        LJ::start_request();
        DW::Request->reset;
        my $r_read = DW::Request::Standard->new(
            HTTP::Request->new( GET => 'http://localhost/users/' . $journal->user . '/read' ) );
        my $remote_read = LJ::load_userid( $viewer->id );
        $remote_read->{_session} = LJ::Session->instance( $remote_read, $sessid{ $viewer->id } );
        LJ::set_remote($remote_read);
        my %read_opts = (
            r         => $r_read,
            pathextra => '',
            header    => { 'If-Modified-Since' => LJ::time_to_http( time() + 60 ) },
        );
        eval { LJ::make_journal( $journal->user, 'read', $remote_read, \%read_opts ); };
        is( $@, '',
            'reading page 304 does not throw when opt_imageundef misses and cluster is down' );
        is( $read_opts{handler_return}, 304, 'reading page returns 304 Not Modified' );

    };
};

done_testing;
