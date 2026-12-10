#!/usr/bin/perl
#
# t/plack-inbox-actions.t
#
# Regression tests for inbox actions over form POST and RPC.
#
# Authors:
#     Mark Smith <mark@dreamwidth.org>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#
use strict;
use warnings;

use HTTP::Request::Common;
use Plack::Test;
use Test::More;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Event::AddedToCircle;
use LJ::Event::Birthday;
use LJ::JSON qw(from_json to_json);
use LJ::Session;
use LJ::Test qw(temp_user);

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

sub form_token {
    my ($content) = @_;
    return $1 if $content =~ /name=['"]lj_form_auth['"][^>]*value=['"]([^'"]+)/;
    return;
}

local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'inboxActions';

my $u = temp_user();
$u->update_self( { status => 'A' } );
my $session = LJ::Session->create( $u, nolog => 1 );
my $cookie =
      'ljmastersession='
    . $session->master_cookie_string
    . '; ljloggedin='
    . $session->loggedin_cookie_string;

test_psgi $app, sub {
    my $send  = shift;
    my $cb    = sub { my $req = shift; $req->header( Cookie => $cookie ); return $send->($req); };
    my $token = form_token( $cb->( GET '/inbox' )->content );
    ok( $token, 'inbox index supplies a CSRF token' );

    # The view name selects an inbox method; it must never reach string eval.
    $main::INBOX_VIEW_INJECTION_CANARY = 0;
    my $res = $cb->(
        POST '/__rpc_inbox_actions',
        'Content-Type' => 'application/json',
        Content        => to_json(
            {
                action             => 'delete_all',
                confirm_delete_all => 1,
                view               => 'items; $main::INBOX_VIEW_INJECTION_CANARY = 1; #',
                page               => 1,
                itemid             => 0,
                lj_form_auth       => $token,
            }
        ),
    );
    ok( from_json( $res->content )->{success}, 'the crafted request reaches the action handler' );
    is( $main::INBOX_VIEW_INJECTION_CANARY, 0, 'a crafted view name cannot execute code' );

    my $other        = temp_user();
    my $inbox        = $u->notification_inbox;
    my $circle_event = LJ::Event::AddedToCircle->new( $other, $u, 2 );
    my $unflagged    = $inbox->enqueue( event => $circle_event )->qid;
    my $flagged      = $inbox->enqueue( event => $circle_event )->qid;
    my $birthday     = $inbox->enqueue( event => LJ::Event::Birthday->new($other) )->qid;
    ok( $inbox->add_bookmark($flagged), 'flag one item in the target folder' );

    my $qids = sub {
        return $u->selectcol_arrayref( 'SELECT qid FROM notifyqueue WHERE userid=? ORDER BY qid',
            undef, $u->id );
    };

    $cb->(
        POST '/inbox',
        Content => [ delete_all => 1, view => 'encircled', lj_form_auth => $token ]
    );
    is_deeply(
        $qids->(),
        [ $unflagged, $flagged, $birthday ],
        'an unconfirmed inbox form POST leaves all items intact'
    );

    my $delete_all = sub {
        return from_json(
            $cb->(
                POST '/__rpc_inbox_actions',
                'Content-Type' => 'application/json',
                Content        => to_json(
                    {
                        action       => 'delete_all',
                        view         => 'encircled',
                        lj_form_auth => $token,
                        @_,
                    }
                ),
            )->content
        );
    };
    my $unconfirmed = $delete_all->();
    ok(
        $unconfirmed->{errors} && !$unconfirmed->{success},
        'RPC rejects an unconfirmed Delete All'
    );
    is_deeply(
        $qids->(),
        [ $unflagged, $flagged, $birthday ],
        'an unconfirmed RPC leaves all items intact'
    );

    $delete_all->( confirm_delete_all => 1, lj_form_auth => 'invalid' );
    is_deeply(
        $qids->(),
        [ $unflagged, $flagged, $birthday ],
        'confirmation cannot replace form authentication'
    );

    ok( $delete_all->( confirm_delete_all => 1 )->{success}, 'confirmed RPC succeeds' );
    is_deeply(
        $qids->(),
        [ $flagged, $birthday ],
        'confirmed Delete All preserves the flagged item and the other folder'
    );

    $cb->(
        POST '/inbox',
        Content => [ delete => 1, "check_$birthday" => $birthday, lj_form_auth => $token ]
    );
    is_deeply( $qids->(), [$flagged],
        'the form can still delete a selected item without confirmation' );
};

done_testing;
