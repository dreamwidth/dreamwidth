#!/usr/bin/perl
#
# t/genstats-newbyday.t
#
# Check that a targeted users refresh updates the daily registration counts.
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

use Test::More tests => 2;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use File::Temp qw(tempdir);
use LJ::Stats;

our %maint;
require "$ENV{LJHOME}/bin/maint/stats.pl";

# Keep all readers and writers on the connection with the temporary tables.
my $dbh = LJ::Stats::get_db("dbh");
foreach my $table (qw(stats partialstats partialstatsdata user userusage)) {

    # MySQL rejects CREATE TEMPORARY TABLE t LIKE t as a duplicate alias.
    my ( undef, $ddl ) = $dbh->selectrow_array("SHOW CREATE TABLE $table");
    $ddl =~ s/^CREATE TABLE/CREATE TEMPORARY TABLE/ or die "Unexpected schema for $table";
    $dbh->do($ddl) or die $dbh->errstr;
}
$dbh->do( "INSERT INTO user (userid, user, name, clusterid, dversion) "
        . "VALUES (1, 'first', 'First', 1, 1), (2, 'second', 'Second', 1, 1)" )
    or die $dbh->errstr;
$dbh->do("INSERT INTO userusage (userid, timecreate) VALUES (1, '2025-12-31'), (2, '2026-01-01')")
    or die $dbh->errstr;
$dbh->do("INSERT INTO stats VALUES ('newbyday', '2025-12-31', 1)") or die $dbh->errstr;

local $LJ::HTDOCS = tempdir( CLEANUP => 1 );
mkdir "$LJ::HTDOCS/stats" or die "mkdir: $!";
{
    no warnings 'redefine';
    local *LJ::Stats::get_db = sub { $dbh };
    local @LJ::CLUSTERS      = (1);
    local @LJ::PRIVATE_STATS = ();
    open my $log, '>', \my $output or die $!;
    my $stdout = select $log;
    $maint{genstats}->('users');
    select $stdout;
}

is( $dbh->selectrow_array("SELECT MAX(statkey) FROM stats WHERE statcat='newbyday'"),
    '2026-01-01', 'the graph data includes the next registration day' );
open my $file, '<', "$LJ::HTDOCS/stats/stats.txt" or die $!;
is_deeply(
    [ grep { /^newbyday\t/ } <$file> ],
    [ "newbyday\t2025-12-31\t1\n", "newbyday\t2026-01-01\t1\n" ],
    'the stats export includes both days across the year boundary'
);
