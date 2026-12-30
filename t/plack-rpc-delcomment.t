# t/plack-rpc-delcomment.t
#
# Inline comment deletion and feedback when a second tab repeats the action.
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
use HTTP::Request::Common;
use Plack::Test;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::JSON;
use LJ::Lang;
use LJ::Test qw(temp_user with_fake_memcache);

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

local $LJ::IS_DEV_SERVER              = 1;
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'delcommentTest';

my $owner = temp_user();
$owner->update_self( { status => 'A' } );
my $entry   = $owner->t_post_fake_entry;
my $comment = $entry->t_enter_comment( u => $owner );
my $journal = $owner->user;
my $url =
      "http://localhost/__rpc_delcomment?as=$journal&jsmode=1&json=1"
    . "&journal=$journal&id="
    . $comment->dtalkid;

with_fake_memcache {
    test_psgi $app, sub {
        my $request = shift;

        LJ::set_remote($owner);
        delete $LJ::REQ_GLOBAL{form_auth_chal};
        my $token = LJ::form_auth(1);
        LJ::set_remote(undef);

        my $submit = sub {
            my $res = $request->( POST $url, Content => [ confirm => 1, lj_form_auth => $token ] );
            is( $res->code, 200, 'inline deletion returns an HTTP success response' );
            return from_json( $res->decoded_content );
        };

        my $first = $submit->();
        like( $first->{msg}, qr/deleted/i, 'first request confirms deletion' );

        my $retry = $submit->();
        like( $retry->{error}, qr/already been deleted/i,
            'second request explains the stale page' );
        ok( !LJ::Lang::is_missing_string( $retry->{error} ), 'widget receives a usable error' )
            or diag( $retry->{error} // 'No error returned' );
    };
};

done_testing();
