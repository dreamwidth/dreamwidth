# t/plack-api-entry-mood.t
#
# Test mood changes through the REST entries API.
#
# Authors:
#      Dreamwidth contributors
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

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use lib "$ENV{LJHOME}/t/lib";
use DW::Test::API;

my ( $owner, $key ) = api_user();
my $base = '/journals/' . $owner->user . '/entries';
my ( $res, $body ) = api_request(
    POST => $base,
    key  => $key,
    json => { text => 'original', current_mood => 'ready for tea' }
);
is( $res->code, 200, 'posted with a custom mood' );
my $path = "$base/$body->{entry_id}";

sub edit_and_read_mood {
    my ($changes) = @_;
    my ($edit)    = api_request( POST => $path, key => $key, json => $changes );
    is( $edit->code, 200, 'edit succeeded' );
    my ( $read, $entry ) = api_request( GET => $path, key => $key );
    is( $read->code, 200, 'read back the entry' );
    return $entry->{current_mood};
}

is( edit_and_read_mood( { text => 'edited' } ), 'ready for tea', 'omitted mood is kept' );
is( edit_and_read_mood( { current_mood => 'happy' } ), 'happy', 'built-in replaces custom mood' );
ok( fresh_entry( $owner, $body->{entry_id} )->prop('current_moodid'), 'built-in mood has an ID' );
is( edit_and_read_mood( { current_mood => '' } ), undef, 'empty mood clears a built-in mood' );

done_testing;
