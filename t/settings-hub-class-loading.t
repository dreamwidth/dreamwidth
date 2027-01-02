#!/usr/bin/perl
# t/settings-hub-class-loading.t
#
# The settings hub loads each category's setting classes without compiling a
# string eval per class on every view, renders the same settings, skips
# classes that can't be loaded, and never runs a class name as code.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use Test::More;
use File::Path ();
use File::Temp ();

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use DW::Controller::SettingsHub;
use LJ::Test qw(temp_user temp_comm);

# Every string eval compiles as "(eval N)" with N counting up, so the number
# of string evals between two probes is the difference less the probe itself.
sub eval_seq { my $f = eval '__FILE__'; return ( $f =~ /\(eval (\d+)\)/ )[0] }

sub string_evals_in {
    my ($code) = @_;
    my $before = eval_seq();
    my @res    = $code->();
    return ( eval_seq() - $before - 1, @res );
}

# what the hub rendered before: every class that loads and wants to render
sub reference_settings {
    my ( $u, $category ) = @_;
    return grep { eval "use $_; 1" && $_->should_render($u) } @{ $category->{settings} };
}

my $user = temp_user();
my $comm = temp_comm();

foreach my $u ( $user, $comm, undef ) {
    my $who        = $u ? $u->journaltype : 'logged out';
    my %categories = DW::Controller::SettingsHub::_categories($u);

    # logged out, the hub only shows the display category
    foreach my $cat ( $u ? sort keys %categories : 'display' ) {
        my $category = $categories{$cat};
        my $nclasses = scalar @{ $category->{settings} };

        # first view in this process loads the classes
        my ( undef, @first ) =
            string_evals_in(
            sub { DW::Controller::SettingsHub::_settings_for_category( $u, $category ) } );
        my ( $evals, @again ) =
            string_evals_in(
            sub { DW::Controller::SettingsHub::_settings_for_category( $u, $category ) } );

        is( $evals, 0, "$who/$cat: no string evals for $nclasses loaded classes" );
        is_deeply( \@again, \@first, "$who/$cat: same settings on every view" );
        is_deeply(
            \@first,
            [ reference_settings( $u, $category ) ],
            "$who/$cat: same settings as loading each class with use"
        );
    }
}

# a class that can't be loaded is skipped, every time: a missing module, and
# one that fails to compile (which leaves an undefined %INC entry)
my $libdir = File::Temp::tempdir( CLEANUP => 1 );
File::Path::make_path("$libdir/DW/Setting");
open my $fh, '>', "$libdir/DW/Setting/BrokenFixture.pm" or die $!;
print $fh "package DW::Setting::BrokenFixture;\nsub should_render { 1 }\nsub {\n";
close $fh;
local @INC = ( $libdir, @INC );

my $broken = {
    settings => [
        qw(DW::Setting::NoSuchSettingClass DW::Setting::BrokenFixture LJ::Setting::Display::Email)],
};
foreach my $view ( 1 .. 2 ) {
    is_deeply(
        [ DW::Controller::SettingsHub::_settings_for_category( $user, $broken ) ],
        ['LJ::Setting::Display::Email'],
        "view $view: missing and broken classes skipped"
    );
}
ok( exists $INC{'DW/Setting/BrokenFixture.pm'}, 'broken class was attempted' );

# a class name is never run as code
our $ran = 0;
my $injected = { settings => [ 'strict; $main::ran = 1; #', 'LJ::Setting::Display::Email' ] };
my @settings = eval { DW::Controller::SettingsHub::_settings_for_category( $user, $injected ) };
is( $ran, 0, 'injected class name not executed' );
is_deeply( \@settings, ['LJ::Setting::Display::Email'], 'injected class name skipped' );

done_testing();
