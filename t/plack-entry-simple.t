#!/usr/bin/perl
#
# t/plack-entry-simple.t
#
# Simple mode of the entry form: old /update and /editjournal links open it,
# and posting, editing and deleting through its fields store the same entry
# data as the advanced form.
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
use HTML::Form;
use HTTP::Request::Common;
use Plack::Test;
use URI;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::BetaFeatures;
use LJ::Entry;
use LJ::Session;
use LJ::Test qw(temp_user);

plan skip_all => 'Entry integration requires a development server' unless $LJ::IS_DEV_SERVER;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

sub simple_form {
    my ( $content, $base ) = @_;
    return (
        grep {
                   ( $_->attr('id') // '' ) eq 'js-post-entry'
                && ( $_->attr('class') // '' ) =~ /\bentry-simple\b/
        } HTML::Form->parse( $content, $base )
    )[0];
}

sub latest_entry {
    my ($u) = @_;
    my $fresh = LJ::load_userid( $u->id, 1 );
    my ($jitemid) = $fresh->selectrow_array( 'SELECT MAX(jitemid) FROM log2 WHERE journalid=?',
        undef, $fresh->id );
    LJ::Entry::reset_singletons();
    return $jitemid ? LJ::Entry->new( $fresh, jitemid => $jitemid ) : undef;
}

my $owner = temp_user();
$owner->update_self( { status => 'A' } );
my $session = LJ::Session->create( $owner, nolog => 1 );
my $cookie =
      'ljmastersession='
    . $session->master_cookie_string
    . '; ljloggedin='
    . $session->loggedin_cookie_string;
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'entrySimple';

test_psgi $app, sub {
    my $send    = shift;
    my $request = sub {
        my ($req) = @_;
        $req->header( Cookie => $cookie );
        return $send->($req);
    };

    my ( $edit_location, $entry );

    subtest 'an old posting link opens simple mode, which posts the full entry' => sub {
        my $native = $request->( GET '/entry/new' );
        is( $native->code, 200, 'the native editor opens directly without a saved layout' );
        ok( !simple_form( $native->content, 'http://localhost/entry/new' ),
            'the native editor keeps its advanced default' );

        my $res = $request->( GET '/update.bml?subject=Simple+subject' );
        is( $res->code, 302, 'the retired posting page redirects' );
        my $location = URI->new( $res->header('Location') );
        my %query    = $location->query_form;
        is( $location->path, '/entry/new',     'to the native new-entry form' );
        is( $query{mode},    'simple',         'in its simple layout' );
        is( $query{subject}, 'Simple subject', 'carrying the prefilled subject' );

        $res = $request->( GET $location->path_query );
        my $form = simple_form( $res->content, "http://localhost" . $location->path_query );
        ok( $form, 'the simple form renders' ) or return;
        is( $form->value('subject'), 'Simple subject', 'with the subject prefilled' );

        $form->value( event            => 'Simple mode body' );
        $form->value( editor           => 'html_raw0' );
        $form->value( taglist          => 'simple tag' );
        $form->value( current_music    => 'Simple music' );
        $form->value( comment_settings => 'noemail' );
        $form->value( security         => 'private' );
        $res = $request->( $form->click('action:post') );
        is( $res->code, 200, 'posting returns the success page' );

        $entry = latest_entry($owner);
        ok( $entry, 'the entry was created' ) or return;
        is( $entry->subject_raw,           'Simple subject',   'subject stored' );
        is( $entry->event_raw,             'Simple mode body', 'body stored' );
        is( $entry->security,              'private',          'security stored' );
        is( $entry->prop('current_music'), 'Simple music',     'music stored' );
        is( $entry->prop('opt_noemail'),   1,                  'comment setting stored' );
        is( join( ',', $entry->tags ), 'simple tag', 'tags stored' );

        ($edit_location) = $res->content =~ m{href="([^"]*/entry/[^"/]+/\d+/edit[^"]*)"};
        like( $edit_location // '',
            qr/\bmode=simple\b/, 'the success page edits the entry in simple mode too' );
    };

    subtest 'a rejected simple-mode post stays in simple mode with its text' => sub {
        my $before = latest_entry($owner);
        my $res    = $request->( GET '/entry/new?mode=simple' );
        my $form   = simple_form( $res->content, 'http://localhost/entry/new?mode=simple' );
        ok( $form, 'the simple form renders' ) or return;

        $form->value( subject        => 'Rejected subject' );
        $form->value( event          => 'Rejected body' );
        $form->value( trust_datetime => 1 );
        $form->value( entrytime_date => '2026-13-45' );
        $res = $request->( $form->click('action:post') );

        my $again = simple_form( $res->content, 'http://localhost/entry/new?mode=simple' );
        ok( $again, 'the response is the simple form again' ) or return;
        is( $again->value('subject'), 'Rejected subject', 'with the submitted subject' );
        is( $again->value('event'),   'Rejected body',    'and the submitted body' );
        is(
            latest_entry($owner) && latest_entry($owner)->jitemid,
            $before && $before->jitemid,
            'and no entry was created'
        );
    };

    subtest 'the layout switch is remembered for old links' => sub {
        my $res  = $request->( GET '/entry/new?mode=simple' );
        my $form = simple_form( $res->content, 'http://localhost/entry/new?mode=simple' );
        ok( $form, 'the simple form renders' ) or return;
        my $auth = $form->value('lj_form_auth');

        $request->( POST '/__rpc_entryformlayout', [ layout => 'advanced' ] );
        is( LJ::load_userid( $owner->id, 1 )->entryform_layout,
            'simple', 'a switch without the form token is ignored' );

        $request->( POST '/__rpc_entryformlayout',
            [ layout => 'advanced', lj_form_auth => $auth ] );
        is( LJ::load_userid( $owner->id, 1 )->entryform_layout,
            'advanced', 'switching to the advanced layout is stored' );

        $request->( POST '/__rpc_entryformlayout',
            [ layout => "simple\n", lj_form_auth => $auth ] );
        is( LJ::load_userid( $owner->id, 1 )->entryform_layout,
            'advanced', 'an invalid layout is not stored' );

        my $location = URI->new( $request->( GET '/update.bml?style=mine' )->header('Location') );
        is( $location->path, '/entry/new', 'an old posting link still opens the native form' );
        is_deeply(
            { $location->query_form },
            { style => 'mine' },
            'in the advanced layout, keeping the viewing style'
        );

        if ($entry) {
            $location = URI->new(
                $request->( GET '/editjournal.bml?itemid=' . $entry->ditemid )->header('Location')
            );
            is( { $location->query_form }->{mode},
                undef, 'an old edit link opens the advanced layout' );

            $res = $request->( GET '/editjournal' );
            my ($button) = grep { ( $_->action // '' ) =~ m{/entry/[^/]+/\d+/edit$} }
                HTML::Form->parse( $res->content, 'http://localhost/editjournal' );
            ok( $button, 'the entry picker lists the entry' );
            is( $button && $button->find_input('mode'),
                undef, 'and its Edit button opens the advanced layout' );
        }

        $request->( POST '/__rpc_entryformlayout', [ layout => 'simple', lj_form_auth => $auth ] );
        $location = URI->new( $request->( GET '/update' )->header('Location') );
        is( { $location->query_form }->{mode},
            'simple', 'switching back to the simple layout restores it' );
    };

    subtest 'the saved simple layout applies to native entry links' => sub {
        my @paths = ( '/entry/new', '/entry/' . $owner->user . '/new' );
        push @paths, '/entry/' . $owner->user . '/' . $entry->ditemid . '/edit' if $entry;

        for my $path (@paths) {
            my $res = $request->( GET "$path?style=mine" );
            is( $res->code, 303, "$path selects the saved layout" );
            my $location = URI->new( $res->header('Location') // '' );
            is( $location->path, $path, 'the selected layout keeps the same route' );
            is_deeply(
                { $location->query_form },
                { mode => 'simple', style => 'mine' },
                'the selected layout keeps the viewing style'
            );
            my $simple = "$path?mode=simple&style=mine";
            $res = $request->( GET $simple );
            my $form = simple_form( $res->content, "http://localhost$simple" );
            ok( $form, 'the redirected route renders the simple form' ) or next;
            is( { URI->new( $form->action )->query_form }->{mode},
                'simple', 'the form submits in the same layout' );

            my $advanced = "$path?mode=advanced";
            $res = $request->( GET $advanced );
            is( $res->code, 200, 'explicit advanced mode opens directly' );
            ok(
                !simple_form( $res->content, "http://localhost$advanced" ),
                'explicit advanced mode overrides the saved choice'
            );
        }
    };

    subtest 'updatepage beta users get the advanced layout before migration' => sub {
        my $tester = temp_user();
        $tester->update_self( { status => 'A' } );
        my $tester_session = LJ::Session->create( $tester, nolog => 1 );
        my $tester_cookie =
              'ljmastersession='
            . $tester_session->master_cookie_string
            . '; ljloggedin='
            . $tester_session->loggedin_cookie_string;
        my $old_link = sub {
            my $req = GET '/update';
            $req->header( Cookie => $tester_cookie );
            return { URI->new( $send->($req)->header('Location') )->query_form }->{mode};
        };

        local $LJ::BETA_FEATURES{updatepage} = { start_time => 0, end_time => 'Inf' };
        is( $old_link->(), 'simple', 'without the beta, an old link opens the simple layout' );

        LJ::BetaFeatures->add_to_beta( $tester => 'updatepage' );
        is( $old_link->(), undef, 'in the beta, it opens the advanced layout' );

        # following an old link must not rewrite the beta list, even once a
        # beta has expired
        {
            local $LJ::BETA_FEATURES{updatepage}{end_time} = 0;
            is( $old_link->(), undef, 'an expired beta still opens the advanced layout' );
        }
        is( LJ::load_userid( $tester->id, 1 )->prop('betafeatures_list'),
            'updatepage', 'and leaves the beta list alone' );

        ok( $tester->entryform_layout('simple'), 'the beta user switches to simple' );
        is( $old_link->(), 'simple', 'and that choice wins over the beta' );
    };

    subtest 'an old edit link opens simple mode, which saves and deletes the entry' => sub {
        plan skip_all => 'no entry to edit' unless $entry;

        my $res = $request->( GET '/editjournal.bml?itemid=' . $entry->ditemid );
        is( $res->code, 302, 'the retired edit link redirects' );
        my $location = URI->new( $res->header('Location') );
        is(
            $location->path,
            '/entry/' . $owner->user . '/' . $entry->ditemid . '/edit',
            'to the native edit form'
        );
        is( { $location->query_form }->{mode}, 'simple', 'in its simple layout' );

        # The simple layout has no slug field; saving must not clear it.
        $entry->slug('simple-slug');

        $res = $request->( GET $location->path_query );
        my $form = simple_form( $res->content, "http://localhost" . $location->path_query );
        ok( $form, 'the simple edit form renders' ) or return;
        is( $form->value('event'), 'Simple mode body', 'with the stored body' );

        $form->value( subject => 'Simple subject, edited' );
        $res = $request->( $form->click('action:post') );
        is( $res->code, 200, 'saving returns the success page' );
        my $edited = latest_entry($owner);
        is( $edited->subject_raw, 'Simple subject, edited', 'the edited subject is stored' );
        is( $edited->event_raw,   'Simple mode body',       'the body is unchanged' );
        is( $edited->slug,        'simple-slug',            'the custom URL is kept' );

        $res  = $request->( GET $location->path_query );
        $form = simple_form( $res->content, "http://localhost" . $location->path_query );
        $res  = $request->( $form->click('action:delete') );
        is( $res->code,           200,   'deleting returns the success page' );
        is( latest_entry($owner), undef, 'the entry is gone' );
    };

    subtest 'an explicit advanced post keeps its layout on the success page' => sub {
        my $url    = '/entry/new?mode=advanced';
        my $res    = $request->( GET $url );
        my ($form) = grep { ( $_->attr('id') // '' ) eq 'js-post-entry' }
            HTML::Form->parse( $res->content, "http://localhost$url" );
        ok( $form, 'the advanced form renders' ) or return;

        $form->value( subject => 'Advanced override' );
        $form->value( event   => 'Body of the advanced override' );
        $form->value( editor  => 'html_raw0' );
        $res = $request->( $form->click('action:post') );
        is( $res->code, 200, 'posting returns the success page' );
        my ($href) = $res->content =~ m{href="([^"]*/entry/[^"/]+/\d+/edit[^"]*)"};
        like( $href // '', qr/\bmode=advanced\b/, 'the edit link keeps the explicit layout' );
        is( LJ::load_userid( $owner->id, 1 )->entryform_layout,
            'simple', 'posting does not rewrite the saved layout preference' );
    };
};

done_testing;
