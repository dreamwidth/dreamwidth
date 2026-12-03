# t/s2-revalidate-stale-layers.t
#
# Test that LJ::S2::load_layers keeps stale system layers whose compiled code
# is unchanged, instead of fetching and evaluating them again.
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
use Scalar::Util qw(refaddr);
use POSIX       ();
use Time::HiRes ();

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Request::Standard;
use LJ::S2;
use LJ::Test qw(temp_user);

my $dbh   = LJ::get_db_writer();
my $sysid = LJ::get_userid('system')
    or plan skip_all => 'No system user in the test database';

my @layers;
END { LJ::S2::delete_layer($_) for reverse @layers; }

sub slurp {
    my $path = "$ENV{LJHOME}/$_[0]";
    open my $fh, '<', $path or die "Cannot open $path: $!";
    local $/;
    return <$fh>;
}

# compile in a child process, as update-db and the layer editor do in
# processes other than the web worker that renders with the layer
sub compile_layer {
    my ( $lid, $source ) = @_;
    my $layer = LJ::S2::load_layer( $dbh, $lid ) or die "No layer $lid";
    LJ::DB::disconnect_dbs();
    my $pid = fork;
    die "fork: $!" unless defined $pid;
    unless ($pid) {
        my $err = '';
        my $ok  = LJ::S2::layer_compile( $layer, \$err, { s2ref => \$source } );
        print STDERR "compile of $lid failed: $err\n" unless $ok;
        POSIX::_exit( $ok ? 0 : 1 );
    }
    waitpid $pid, 0;
    die "Compiling layer $lid failed" if $?;
    $dbh = LJ::get_db_writer();
}

sub new_layer {
    my ( $owner, $parent, $type, $source ) = @_;
    my $lid;
    if ( $type eq 'core' ) {
        $dbh->do( "INSERT INTO s2layers (b2lid, userid, type) VALUES (0, ?, 'core')",
            undef, $owner );
        $lid = $dbh->{mysql_insertid};
    }
    else {
        $lid = LJ::S2::create_layer( $owner, $parent, $type );
    }
    die "Cannot create $type layer" unless $lid;
    push @layers, $lid;
    compile_layer( $lid, $source );
    return $lid;
}

# pretend the compiled rows were written well before this worker loads them,
# as they are for deployed system styles
sub backdate {
    my ( $lid, $secs ) = @_;
    $dbh->do( "UPDATE s2compiled SET comptime = comptime - ? WHERE s2lid = ?", undef, $secs, $lid );
    my $userid = LJ::S2::get_layer_owners($lid)->{$lid}->{userid};
    if ( $userid != $sysid ) {
        my $u = LJ::load_userid($userid);
        $u->do( "UPDATE s2compiled2 SET comptime = comptime - ? WHERE s2lid = ?",
            undef, $secs, $lid );
        LJ::MemCache::delete( [ $lid, "s2c:$lid" ] );
    }
}

sub comptime_of {
    return $dbh->selectrow_array( "SELECT comptime FROM s2compiled WHERE s2lid = ?", undef, $_[0] );
}

# make loaded layers look older than the process cache max age, without sleeping
sub age {
    $S2::Domains{$S2::CurrentDomain}{layer}{$_} = time() - 61
        for grep { $S2::Domains{$S2::CurrentDomain}{layer}{$_} } @_;
}

sub info_ref { refaddr( $S2::Domains{$S2::CurrentDomain}{layerinfo}{ $_[0] } || {} ) }

# count layer evaluations (compiled code calls S2::register_layer first) and
# compiled blobs handed over for loading, on either load path
my ( %evals, %fetches );
{
    no warnings 'redefine';
    my $register = \&S2::register_layer;
    *S2::register_layer = sub { $evals{ $_[0] }++; goto &$register };
    my $load = \&S2::load_layer;
    *S2::load_layer = sub { $fetches{ $_[0] }++; goto &$load };
    my $from_db = \&S2::load_layers_from_db;
    *S2::load_layers_from_db = sub { $fetches{ $_ + 0 }++ for @_[ 1 .. $#_ ]; goto &$from_db };
}
sub reset_counts { %evals = (); %fetches = () }

my $core   = new_layer( $sysid, 0,     'core',   slurp('styles/core2.s2') );
my $layout = new_layer( $sysid, $core, 'layout', slurp('styles/venture/layout.s2') );
my $theme  = new_layer( $sysid, $layout, 'theme',
    'layerinfo "type" = "theme"; layerinfo "name" = "Before";' );

my $u    = temp_user();
my $user = new_layer( $u->userid, $layout, 'user', 'layerinfo "type" = "user";' );

backdate( $_, 3600 ) for $core, $layout, $theme, $user;
my @lids = ( $core, $layout, $theme, $user );

# a fresh worker loads everything from the database
reset_counts();
my $first = LJ::S2::load_layers(@lids);
ok( S2::layer_loaded($_), "layer $_ loaded" ) for @lids;
is( $evals{$_}, 1, "layer $_ evaluated once on first load" ) for @lids;
is( S2::get_layer_info( $theme, 'name' ), 'Before', 'theme code loaded' );
my %ref = map { $_ => info_ref($_) } @lids;

note sprintf "compiled sizes: core2 %d bytes, venture layout %d bytes", map {
    $dbh->selectrow_array( "SELECT LENGTH(compdata) FROM s2compiled WHERE s2lid = ?", undef, $_ )
} $core, $layout;

subtest 'unchanged stale system layers are kept' => sub {
    age(@lids);
    reset_counts();
    my $before = time();
    is( LJ::S2::load_layers(@lids), $first, 'same max comptime returned' );
    for my $lid ( $core, $layout, $theme ) {
        is( $fetches{$lid} // 0, 0, "system layer $lid compiled blob not fetched" );
        is( $evals{$lid}   // 0, 0, "system layer $lid not evaluated again" );
        is( info_ref($lid), $ref{$lid}, "system layer $lid keeps its loaded data" );
        cmp_ok( S2::layer_load_time($lid), '>=', $before, "layer $lid load time renewed" )
            if defined &S2::layer_load_time;
    }
    is( $evals{$user}, 1, 'user layer still takes the memcache/cluster reload path' );
    ok( S2::layer_loaded($_), "layer $_ still loaded" ) for @lids;
};

subtest 'a recompiled system layer is reloaded' => sub {
    compile_layer( $theme, 'layerinfo "type" = "theme"; layerinfo "name" = "After";' );
    age(@lids);
    reset_counts();
    my $maxtime = LJ::S2::load_layers(@lids);
    is( $evals{$theme}, 1, 'recompiled theme evaluated again' );
    is( S2::get_layer_info( $theme, 'name' ), 'After', 'new theme code is used' );
    is( S2::layer_loaded($theme), comptime_of($theme), 'new comptime recorded' );
    is( $maxtime, comptime_of($theme), 'max comptime includes reloaded system theme' );
    is( $evals{$_} // 0, 0, "unchanged layer $_ not evaluated again" ) for $core, $layout;

    # system-only reload (e.g. stylesheet): unchanged core must not hide reloaded theme's comptime
    my $bumped = comptime_of($theme) + 5;
    $dbh->do( "UPDATE s2compiled SET comptime = ? WHERE s2lid = ?", undef, $bumped, $theme );
    age( $core, $layout, $theme );
    reset_counts();
    is( LJ::S2::load_layers( $core, $layout, $theme ),
        $bumped, 'system-only reload returns the reloaded theme comptime' );

    $dbh->do( "UPDATE s2compiled SET comptime = comptime + 1 WHERE s2lid = ?", undef, $layout );
    age(@lids);
    reset_counts();
    LJ::S2::load_layers(@lids);
    is( $evals{$layout},    1, 'layout with a changed comptime evaluated again' );
    is( $evals{$core} // 0, 0, 'core not evaluated again' );
};

subtest 'a recompile in the same second is reloaded' => sub {

    # different compiled code with the comptime of the loaded copy, as two
    # compiles within one second (or a lagging replica) would leave it
    my $comptime = S2::layer_loaded($theme);
    compile_layer( $theme, 'layerinfo "type" = "theme"; layerinfo "name" = "Same second";' );
    $dbh->do( "UPDATE s2compiled SET comptime = ? WHERE s2lid = ?", undef, $comptime, $theme );
    age(@lids);
    reset_counts();
    LJ::S2::load_layers(@lids);
    is( $evals{$theme}, 1, 'theme with new code and the same comptime evaluated again' );
    is( S2::get_layer_info( $theme, 'name' ), 'Same second', 'new theme code is used' );
};

subtest 'a deleted system layer is unloaded' => sub {
    LJ::S2::delete_layer($theme);
    @layers = grep { $_ != $theme } @layers;
    age(@lids);
    reset_counts();
    LJ::S2::load_layers(@lids);
    ok( !S2::layer_loaded($theme), 'deleted theme unloaded' );
    is( $evals{$theme} // 0, 0, 'deleted theme not evaluated' );
    ok( S2::layer_loaded($_), "layer $_ still loaded" ) for $core, $layout;
};

subtest 'stylesheet ETag invalidates on same-second recompile and layer deletion' => sub {
    my $css_theme = new_layer( $sysid, $layout, 'theme',
        'layerinfo "type" = "theme"; layerinfo "name" = "CSS v1";' );

    # Make the theme older than core/layout so max(comptime) comes from core/layout
    my $max_base =
          comptime_of($core) > comptime_of($layout)
        ? comptime_of($core)
        : comptime_of($layout);
    my $theme_ts = $max_base - 600;
    $dbh->do( "UPDATE s2compiled SET comptime = ? WHERE s2lid = ?", undef, $theme_ts, $css_theme );

    my $style_cb = sub {
        return ( core => $core, layout => $layout, theme => $css_theme );
    };

    my $fetch_ctx = sub {
        my (%hdrs) = @_;
        DW::Request->reset;
        my $req = HTTP::Request->new( GET => 'http://localhost/res/1/stylesheet' );
        $req->header( $_ => $hdrs{$_} ) for keys %hdrs;
        my $r   = DW::Request::Standard->new($req);
        my $ctx = LJ::S2::s2_context( $style_cb, use_modtime => 1 );
        return ( $ctx, $r );
    };

    # 1) Initial request returns context + ETag + Last-Modified
    my ( $ctx1, $r1 ) = $fetch_ctx->();
    ok( $ctx1, 'initial stylesheet context created' );
    my $etag1    = $r1->header_out('ETag');
    my $lastmod1 = $r1->header_out('Last-Modified');
    like( $etag1 // '', qr/^"[0-9a-f]{32}"$/, 'ETag header set on stylesheet response' );
    ok( $lastmod1, 'Last-Modified header set on stylesheet response' );

    # 2) If-Modified-Since alone does not return 304
    my ( $ctx_ims, $r_ims ) = $fetch_ctx->( 'If-Modified-Since' => $lastmod1 );
    ok( $ctx_ims, 'If-Modified-Since alone does not return 304' );

    # 3) Matching If-None-Match returns 304 even after stale revalidation
    age( $core, $layout, $css_theme );
    my ( $ctx_304, $r_304 ) = $fetch_ctx->( 'If-None-Match' => $etag1 );
    ok( !$ctx_304, 'matching If-None-Match returns undef (304)' );
    like( $r_304->status_line // '', qr/^304\b/, 'status line is 304 Not Modified' );

    # 4) Same-second recompile of the older theme changes the ETag (no stale 304)
    compile_layer( $css_theme, 'layerinfo "type" = "theme"; layerinfo "name" = "CSS v2";' );
    $dbh->do( "UPDATE s2compiled SET comptime = ? WHERE s2lid = ?", undef, $theme_ts, $css_theme );
    age( $core, $layout, $css_theme );
    my ( $ctx2, $r2 ) = $fetch_ctx->( 'If-None-Match' => $etag1, 'If-Modified-Since' => $lastmod1 );
    ok( $ctx2, 'same-second theme recompile bypasses stale 304' );
    my $etag2 = $r2->header_out('ETag');
    isnt( $etag2, $etag1, 'ETag changes after same-second recompile' );

    # 5) Deleting the older theme leaves max(comptime) unchanged but changes the ETag
    LJ::S2::delete_layer($css_theme);
    @layers = grep { $_ != $css_theme } @layers;
    age( $core, $layout, $css_theme );
    my ( $ctx3, $r3 ) = $fetch_ctx->( 'If-None-Match' => $etag2, 'If-Modified-Since' => $lastmod1 );
    ok( $ctx3, 'deleting older theme bypasses stale 304' );
    my $etag3 = $r3->header_out('ETag');
    isnt( $etag3, $etag2, 'ETag changes after theme layer deletion' );
};

# timings for the stale-layer path: core2 + layout, aged before every call
{
    my $n = 10;
    my $t = 0;
    for ( 1 .. $n ) {
        age( $core, $layout );
        my $t0 = [Time::HiRes::gettimeofday];
        LJ::S2::load_layers( $core, $layout );
        $t += Time::HiRes::tv_interval($t0);
    }
    diag sprintf "stale core2+layout load_layers: %.2f ms/call over %d calls", 1000 * $t / $n, $n;
}

done_testing();
