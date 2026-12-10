#!/usr/bin/perl
#
# t/plack-entry-stale-spellcheck.t
#
# An entry form left open from when it had a Spell check button can still
# submit it. That must redisplay the form without posting or saving.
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

use Test::More;
use HTTP::Request::Common;
use HTML::Form;
use Plack::Test;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Entry;
use LJ::Session;
use LJ::Test qw(temp_user);

plan skip_all => 'Entry integration requires a development server' unless $LJ::IS_DEV_SERVER;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

my $owner = temp_user();
$owner->update_self( { status => 'A' } );
my $entry = $owner->t_post_fake_entry(
    subject  => 'Stored subject',
    body     => 'Stored body',
    security => 'private',
);
my $session = LJ::Session->create( $owner, nolog => 1 );
my $cookie =
      'ljmastersession='
    . $session->master_cookie_string
    . '; ljloggedin='
    . $session->loggedin_cookie_string;
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'staleSpellcheck';

sub entry_count {
    my ($count) =
        $owner->selectrow_array( 'SELECT COUNT(*) FROM log2 WHERE journalid=?', undef, $owner->id );
    return $count;
}

sub entry_form {
    return ( grep { ( $_->attr('id') || '' ) eq 'js-post-entry' }
            HTML::Form->parse( $_[0], 'http://localhost/entry/new' ) )[0];
}

test_psgi $app, sub {
    my $send    = shift;
    my $request = sub {
        my ($req) = @_;
        $req->header( Cookie => $cookie );
        return $send->($req);
    };

    # Fill in the form at $path and submit it with the old button.
    my $spellcheck = sub {
        my ($path) = @_;
        my $form = entry_form( $request->( GET $path )->content )
            or BAIL_OUT("missing entry form at $path");
        $form->action("http://localhost$path");
        $form->value( subject => 'Unfinished subject' );
        $form->value( event   => 'Unfinished <b>body</b>' );
        $form->push_input( submit => { name => 'action:spellcheck', value => 'Spell check' } );
        return $request->( $form->click('action:spellcheck') );
    };

    my $retains_input = sub {
        my ( $res, $name ) = @_;
        my $form = entry_form( $res->content );
        ok( $form, "$name: the form is shown again" ) or return;
        is( $form->value('subject'), 'Unfinished subject',     "$name: subject is kept" );
        is( $form->value('event'),   'Unfinished <b>body</b>', "$name: body is kept" );
    };

    my $before = entry_count();
    my $res    = $spellcheck->('/entry/new');
    is( entry_count(), $before, 'new: no entry is posted' );
    $retains_input->( $res, 'new' );

    $res = $spellcheck->( '/entry/' . $owner->user . '/' . $entry->ditemid . '/edit' );
    LJ::Entry::reset_singletons();
    my $fresh = LJ::Entry->new( $owner, ditemid => $entry->ditemid );
    is( $fresh->subject_raw, 'Stored subject', 'edit: stored subject is unchanged' );
    is( $fresh->event_raw,   'Stored body',    'edit: stored body is unchanged' );
    $retains_input->( $res, 'edit' );
};

done_testing;
