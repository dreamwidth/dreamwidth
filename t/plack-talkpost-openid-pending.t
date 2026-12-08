# t/plack-talkpost-openid-pending.t
#
# A comment set aside while its OpenID commenter visits their identity server
# can only be resumed with the secret handed out in that trip's return_to, not
# by anyone who guesses its journal and pending id.
#
# Authors:
#      Mark Smith <mark@dreamwidth.org>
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
use Hash::MultiValue;
use Storable;
use URI;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user with_fake_memcache);
use DW::Controller::Talk;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

my $owner = temp_user();
$owner->update_self( { status => 'A' } );
my $entry = $owner->t_post_fake_entry;

# Stand-ins for the identity server: the first trip hands back a check_url
# carrying our return_to; the way back reports that the commenter cancelled.
my $return_to;
{

    package FakeIdentity;
    sub claimed_url { 'https://id.example/commenter' }

    sub check_url {
        my ( $self, %args ) = @_;
        $return_to = $args{return_to};
        return 'https://id.example/check';
    }

    package FakeConsumer;
    sub claimed_identity { bless {}, 'FakeIdentity' }
    sub user_cancel { 1 }
}

no warnings 'redefine';
local *LJ::OpenID::consumer      = sub { bless {}, 'FakeConsumer' };
local *LJ::OpenID::blocked_hosts = sub { my $no = 0; \$no };
use warnings 'redefine';

# An OpenID commenter submits a reply, which is set aside until they return.
my %form = (
    journal  => $owner->user,
    itemid   => $entry->ditemid,
    usertype => 'openid',
    oidurl   => 'https://id.example/commenter!',    # "!": stay logged in
    subject  => 'PENDING_SUBJECT',
    body     => 'PENDING_BODY_TOKEN',
);

# The comment page hands over its POST as a Hash::MultiValue, which is what
# gets saved; a plain hash would not show how the form comes back.
my ( $ok, $auth ) =
    DW::Controller::Talk::authenticate_user_and_mutate_form( Hash::MultiValue->new(%form),
    undef, $owner );
ok( $ok && $auth->{check_url}, 'commenter is sent to their identity server' );

my %back = URI->new($return_to)->query_form;
ok( $back{jid} && $back{pendcid}, 'return_to names the pending comment' );
like( $back{pendkey} // '', qr/^\w{20}$/, 'and carries a secret for it' );

# What comes back must include what was worked out from the form before the
# trip: the login the commenter asked for and their cleaned-up identity.
my $saved = Storable::thaw(
    scalar $owner->selectrow_array(
        'SELECT data FROM pendcomments WHERE jid=? AND pendcid=?', undef,
        $back{jid},                                                $back{pendcid}
    )
);
is( $saved->{form}{exptype}, 'long',                         'saved: the login asked for' );
is( $saved->{form}{oidurl},  'https://id.example/commenter', 'saved: the cleaned-up identity' );
is( $saved->{form}{body},    'PENDING_BODY_TOKEN',           'saved: the comment' );

my $restored = sub {
    my ( $cb, %query ) = @_;
    my $uri = URI->new('/talkpost_do');
    $uri->query_form( 'openid.mode' => 'cancel', %query );
    my $res = $cb->( GET $uri, Host => 'www.dreamwidth.test' );

    # Resumed, the comment goes back through authentication, which sends a
    # cancelled OpenID commenter round to their identity server again.
    return $res->is_redirect;
};

with_fake_memcache {
    test_psgi $app, sub {
        my $cb = shift;

        my %guess = ( jid => $back{jid}, pendcid => $back{pendcid} );
        ok( !$restored->( $cb, %guess ), 'no secret: the pending comment is not resumed' );
        ok(
            !$restored->( $cb, %guess, pendkey => 'x' x 20 ),
            'wrong secret: the pending comment is not resumed'
        );
        ok( $restored->( $cb, %back ), 'the secret from return_to resumes it' );

        # A comment set aside before secrets existed can't be resumed either.
        my $pendcid = LJ::alloc_user_counter( $owner, 'C' );
        $owner->do(
            'INSERT INTO pendcomments (jid, pendcid, data, datesubmit) '
                . 'VALUES (?, ?, ?, UNIX_TIMESTAMP())',
            undef, $owner->id, $pendcid, Storable::nfreeze( {%form} )
        );
        ok( !$restored->( $cb, jid => $owner->id, pendcid => $pendcid, pendkey => 'x' x 20 ),
            'a pending comment without a secret is not resumed' );
    };
};

done_testing();
