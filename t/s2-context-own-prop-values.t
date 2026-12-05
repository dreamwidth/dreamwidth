# t/s2-context-own-prop-values.t
#
# Test that rendering with a style doesn't change the property values of its
# loaded layers, which later requests in the same process share.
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
use Storable ();
use POSIX    ();

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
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

# compile in a child process, as update-db does, so this process loads the
# layers from s2compiled like a web worker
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
    my ( $parent, $type, $source ) = @_;
    my $lid;
    if ( $type eq 'core' ) {
        $dbh->do( "INSERT INTO s2layers (b2lid, userid, type) VALUES (0, ?, 'core')",
            undef, $sysid );
        $lid = $dbh->{mysql_insertid};
    }
    else {
        $lid = LJ::S2::create_layer( $sysid, $parent, $type );
    }
    die "Cannot create $type layer" unless $lid;
    push @layers, $lid;
    compile_layer( $lid, $source );
    return $lid;
}

# the theme's prop_init writes into an array core2 sets, and its own
# plain-escaped array value contains a newline
my $core   = new_layer( 0,     'core',   slurp('styles/core2.s2') );
my $layout = new_layer( $core, 'layout', slurp('styles/venture/layout.s2') );
my $theme = new_layer( $layout, 'theme',
          'layerinfo "type" = "theme"; '
        . 'set entry_datetime_format_group = [ "line one\\nline two" ]; '
        . 'function prop_init() { $*reverse_sortorder_group[0] = "changed by prop_init"; }' );
my @style = ( $core, $layout, $theme );
my $u     = temp_user();

LJ::S2::load_layers(@style);
ok( S2::layer_loaded($_), "layer $_ loaded" ) for @style;

# keep the layers loaded for both renders: on a dev server they otherwise
# reload after a second, which would hide a shared change
$S2::Domains{$S2::CurrentDomain}{layer}{$_} = time() + 3600 for @style;
my %layerset =
    map { $_ => Storable::dclone( $S2::Domains{$S2::CurrentDomain}{layerset}{$_} || {} ) } @style;

# two requests in one process, within the layer cache max age
my @rendered;
for ( 1 .. 2 ) {
    DW::Request->reset;
    DW::Request::Standard->new( HTTP::Request->new( GET => $u->journal_base . '/' ) );
    my $ctx = LJ::S2::s2_context( sub { ( core => $core, layout => $layout, theme => $theme ) },
        u => $u );
    ok( $ctx, 's2_context returned a context' ) or BAIL_OUT('no S2 context');
    is( $ctx->[S2::PROPS]{reverse_sortorder_group}[0], 'changed by prop_init', 'prop_init ran' );
    push @rendered, $ctx->[S2::PROPS]{entry_datetime_format_group}[0];
}
is( $rendered[0], 'line one<br />line two', 'first context escapes the value' );
is( $rendered[1], $rendered[0],             'second context escapes it the same way' );
is_deeply( $S2::Domains{$S2::CurrentDomain}{layerset}{$_} || {},
    $layerset{$_}, "layer $_ property values unchanged by rendering" )
    for @style;

# a layer can set a property to an object of its own class (S2::Object)
my $obj  = S2::Object->new('Fixture');
my $ctx  = [];
my $orig = { obj => $obj, list => [$obj] };
$ctx->[S2::PROPS] = {%$orig};
LJ::S2::own_prop_values($ctx);
for my $copy ( $ctx->[S2::PROPS]{obj}, $ctx->[S2::PROPS]{list}[0] ) {
    isa_ok( $copy, 'S2::Object', 'copied object' );
    isnt( $copy, $obj, 'object property value is a copy' );
}
$ctx->[S2::PROPS]{obj}{field} = 'changed';
ok( !exists $obj->{field}, 'changing the copy leaves the layer value alone' );

done_testing();
