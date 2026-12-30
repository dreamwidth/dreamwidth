#!/usr/bin/perl
#
# t/xpost-failure.t
#
# Crosspost failure notifications must store and return UTF-8 bytes.
#
# Authors:
#     SAPHID <saphid@users.noreply.github.com>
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
use Storable qw/ nfreeze thaw /;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Event::XPostFailure;
use LJ::Test qw/ temp_user /;

my $u     = temp_user();
my $chars = "Failed: caf\x{e9} \x{2603}";
my $bytes = "Failed: caf\xc3\xa9 \xe2\x98\x83";
my $ascii = 'Failed';
utf8::upgrade($ascii);

for my $case (
    [ 'decoded error', $chars, $bytes ],
    [ 'UTF-8 bytes',   $bytes, $bytes ],
    [ 'decoded ASCII', $ascii, 'Failed' ],
    )
{
    my ( $label, $input, $expected ) = @$case;
    my $event  = LJ::Event::XPostFailure->new( $u, 1, 256, $input );
    my $status = $u->selectrow_array(
        'SELECT status FROM import_status WHERE userid = ? AND import_status_id = ?',
        undef, $u->id, $event->arg1 );
    my $stored = thaw($status)->{errmsg};
    is( $stored, $expected, "$label stored intact" );
    ok( !utf8::is_utf8($stored), "$label stored as bytes" );
    is( $event->errmsg, $expected, "$label returned intact" );
    ok( !utf8::is_utf8( $event->errmsg ), "$label returned as bytes" );
}

# Older notifications kept the character flag in the frozen status.
my $sid = LJ::alloc_user_counter( $u, 'Z' );
my $old = nfreeze( { acctid => 1, ditemid => 256, errmsg => $chars } );
$u->do( 'INSERT INTO import_status (userid, import_status_id, status) VALUES (?, ?, ?)',
    undef, $u->id, $sid, $old );
my $event = LJ::Event->new_from_raw_params( LJ::Event::XPostFailure->etypeid, $u->id, $sid, 0 );
is( $event->errmsg, $bytes, 'existing notification returns the original error as UTF-8' );
ok( !utf8::is_utf8( $event->errmsg ), 'existing notification returns bytes' );

done_testing();
