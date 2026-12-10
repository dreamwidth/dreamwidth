#!/usr/bin/perl
#
# t/plack-entry-repairable-markup.t
#
# Unclosed or misnested tags don't stop the native entry form from saving: the
# source is stored as written and the success page warns. Markup the cleaner
# can't repair still saves nothing. Deleting an entry ignores the submitted body.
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
use HTML::TokeParser;
use Plack::Test;
use Storable;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Entry;
use LJ::Session;
use LJ::Test qw(temp_comm temp_user);

plan skip_all => 'Entry integration requires a development server' unless $LJ::IS_DEV_SERVER;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

my @repairable =
    ( '<cut><b>One<blockquote>Q</blockquote><b>Two</b>', '<b><i>x</b></i>', 'x <b>y', );
my $fatal = '<b>before <span broken!>after';

my $warned = qr/Unclosed tag\(s\) in entry:.*?<strong>&lt;(?:b|i|cut)&gt;<\/strong>/s;

sub unbalanced_tags {
    my ($html) = @_;
    my %void = map { $_ => 1 } qw( br hr img input wbr );
    my @open;
    my $parser = HTML::TokeParser->new( \$html );
    while ( my $token = $parser->get_token ) {
        my ( $type, $tag ) = @$token;
        if ( $type eq 'S' ) {
            push @open, $tag unless $void{$tag};
        }
        elsif ( $type eq 'E' ) {
            return "</$tag> out of order" unless @open && pop(@open) eq $tag;
        }
    }
    return join ' ', @open;
}

sub entry_ids {
    my ($journal) = @_;
    return @{
        $journal->selectcol_arrayref( 'SELECT jitemid FROM log2 WHERE journalid=? ORDER BY jitemid',
            undef, $journal->id )
    };
}

sub fresh_entry {
    my ( $journal, $jitemid ) = @_;
    LJ::Entry::reset_singletons();
    return LJ::Entry->new( $journal, jitemid => $jitemid );
}

sub queued_events {
    my ($comm) = @_;
    my $rows =
        LJ::get_cluster_master($comm)
        ->selectcol_arrayref( 'SELECT request_stor FROM modblob WHERE journalid=? ORDER BY modid',
        undef, $comm->id );
    return [ map { Storable::thaw($_)->{event} } @$rows ];
}

my $poster = temp_user();
$poster->update_self( { status => 'A' } );
my $community = temp_comm();
LJ::set_rel( $community, $poster, 'P' );
my $moderated = temp_comm();
$moderated->set_prop( moderated => 1 );
LJ::set_rel( $moderated, $poster, 'P' );

my $session = LJ::Session->create( $poster, nolog => 1 );
my $cookie =
      'ljmastersession='
    . $session->master_cookie_string
    . '; ljloggedin='
    . $session->loggedin_cookie_string;
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'repairableMarkup';

test_psgi $app, sub {
    my $send    = shift;
    my $request = sub {
        my ($req) = @_;
        $req->header( Cookie => $cookie );
        return $send->($req);
    };

    no warnings qw(redefine once);
    local *LJ::Event::CommunityModeratedEntryNew::fire = sub { 1 };

    my $entry_form = sub {
        my ($path) = @_;
        my ($form) =
            grep { $_->find_input('event') && $_->find_input('action:post') }
            HTML::Form->parse( $request->( GET $path )->content, "http://localhost$path" );
        die "no entry form at $path" unless $form;
        $form->action("http://localhost$path");
        return $form;
    };

    # Submits the real entry form served at $path with the given field values.
    my $submit = sub {
        my ( $path, %fields ) = @_;
        my $form = $entry_form->($path);

        # Community forms disable backdating; send it anyway to be refused.
        $form->find_input('entrytime_outoforder')->disabled(0)
            if $fields{entrytime_outoforder};
        $form->value( $_ => $fields{$_} ) foreach sort keys %fields;
        return $request->( $form->click('action:post') )->decoded_content;
    };

    subtest 'repairable markup is saved as written, with a warning' => sub {
        foreach my $source (@repairable) {
            my %before = map { $_ => 1 } entry_ids($poster);
            my $page   = $submit->( '/entry/new', event => $source );
            my @new    = grep { !$before{$_} } entry_ids($poster);
            is( scalar @new, 1, "posted: $source" ) or next;
            like( $page, qr/Your update was successful/, 'the success page is shown' );
            like( $page, $warned, 'it warns, quoting the escaped source' );

            my $entry = fresh_entry( $poster, $new[0] );
            is( $entry->event_raw, $source, 'the new entry stores the source unchanged' );
            is( unbalanced_tags( $entry->event_html ), '', 'the displayed entry is balanced' );
        }

        my $existing = $poster->t_post_fake_entry( body => 'original body' );
        my $path     = '/entry/' . $poster->user . '/' . $existing->ditemid . '/edit';
        foreach my $source (@repairable) {
            my $page  = $submit->( $path, event => $source );
            my $entry = fresh_entry( $poster, $existing->jitemid );
            is( $entry->event_raw, $source, "edit stores the source unchanged: $source" );
            like( $page, qr/Your edit was successful/, 'the edit success page is shown' );
            like( $page, $warned, 'it warns' );
            is( unbalanced_tags( $entry->event_html ), '', 'the edited entry displays balanced' );
        }
    };

    subtest 'Delete ignores entry markup and still requires form auth' => sub {
        foreach my $body ( @repairable, $fatal ) {
            my $existing = $poster->t_post_fake_entry( body => $repairable[2] );
            my $path     = '/entry/' . $poster->user . '/' . $existing->ditemid . '/edit';
            my $form     = $entry_form->($path);
            my $token    = $form->value('lj_form_auth');
            $form->value( event        => $body );
            $form->value( lj_form_auth => '' );
            my $refused = $request->( $form->click('action:delete') );
            ok( scalar( grep { $_ == $existing->jitemid } entry_ids($poster) ),
                'a missing form token cannot delete the entry' );
            my ($returned) = grep { $_->find_input('event') }
                HTML::Form->parse( $refused->content, "http://localhost$path" );
            is( $returned && $returned->value('event'),
                $body, 'a refused delete redisplays the submitted body' );

            $form->value( lj_form_auth => $token );
            $request->( $form->click('action:delete') );
            ok(
                !grep( { $_ == $existing->jitemid } entry_ids($poster) ),
                "an authorized delete removes the entry with submitted body $body"
            );
        }
    };

    subtest 'irreparable markup saves nothing' => sub {
        my @before = entry_ids($poster);
        my $page   = $submit->( '/entry/new', event => $fatal );
        is_deeply( [ entry_ids($poster) ], \@before, 'no entry is posted' );
        like( $page, qr/Irreparable invalid markup/, 'the form reports the fatal error' );

        my $existing = $poster->t_post_fake_entry( body => 'untouched body' );
        my $path     = '/entry/' . $poster->user . '/' . $existing->ditemid . '/edit';
        $page = $submit->( $path, event => $fatal );
        is(
            fresh_entry( $poster, $existing->jitemid )->event_raw,
            'untouched body',
            'the entry is not updated'
        );
        like( $page, qr/Irreparable invalid markup/, 'the edit form reports the fatal error' );

        $submit->( '/entry/new?usejournal=' . $moderated->user, event => $fatal );
        is_deeply( queued_events($moderated), [], 'nothing enters the moderation queue' );
    };

    subtest 'a moderated post is queued as written, with confirmation and warning' => sub {
        my $source = $repairable[0];
        my $page   = $submit->( '/entry/new?usejournal=' . $moderated->user, event => $source );
        is_deeply( queued_events($moderated), [$source], 'the queued body is unchanged' );
        is_deeply( [ entry_ids($moderated) ], [], 'nothing is published yet' );
        like( $page, qr/Your entry is in the moderation queue/, 'the confirmation is shown' );
        like( $page, $warned, 'with the markup warning' );
    };

    # Communities refuse backdated entries, so the form accepts these and the
    # save itself fails.
    subtest 'a refused save shows no markup warning' => sub {
        my $new_path = '/entry/new?usejournal=' . $community->user;
        my $page     = $submit->( $new_path, event => 'x <b>y', entrytime_outoforder => 1 );
        is_deeply( [ entry_ids($community) ], [], 'no entry is posted' );
        unlike( $page, qr/Unclosed tag/, 'no warning for the refused post' );

        $submit->( $new_path, event => 'original body' );
        my ($jitemid) = entry_ids($community);
        my $existing = fresh_entry( $community, $jitemid );
        my $path     = '/entry/' . $community->user . '/' . $existing->ditemid . '/edit';
        $page = $submit->( $path, event => 'x <b>y', entrytime_outoforder => 1 );
        is(
            fresh_entry( $community, $jitemid )->event_raw,
            'original body',
            'the entry is not updated'
        );
        unlike( $page, qr/Unclosed tag/, 'no warning for the refused edit' );
    };

    # Runs last: it suspends the poster.
    subtest 'a delete still spam checks the submitted body' => sub {
        my $existing = $poster->t_post_fake_entry( body => 'original body' );
        my $form = $entry_form->( '/entry/' . $poster->user . '/' . $existing->ditemid . '/edit' );
        $form->value( event => 'http://spam.example.com/' );

        local *LJ::load_include = sub { $_[0] eq 'spamblocklist' ? 'spam.example.com' : '' };
        $request->( $form->click('action:delete') );
        ok( LJ::load_userid( $poster->id, 'force' )->is_suspended, 'the poster is suspended' );
    };
};

done_testing;
