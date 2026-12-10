#!/usr/bin/perl
#
# t/plack-entry-syntax.t
#
# The entry forms' "Enable HTML syntax highlighting" checkbox: both layouts
# offer it, off until chosen, and the choice is stored when an entry is posted
# or saved in an HTML format, for the next New and Edit form.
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

use LJ::Entry;
use LJ::Session;
use LJ::Test qw(temp_user);

plan skip_all => 'Entry integration requires a development server' unless $LJ::IS_DEV_SERVER;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

sub account {
    my $u = temp_user();
    $u->update_self( { status => 'A' } );
    my $session = LJ::Session->create( $u, nolog => 1 );
    my $cookie =
          'ljmastersession='
        . $session->master_cookie_string
        . '; ljloggedin='
        . $session->loggedin_cookie_string;
    return ( $u, $cookie );
}

sub stored { return LJ::load_userid( $_[0]->id, 1 )->entryform_syntax_highlight }

sub entry_form {
    my ( $content, $base ) = @_;
    return ( grep { ( $_->attr('id') // '' ) eq 'js-post-entry' }
            HTML::Form->parse( $content, $base ) )[0];
}

# the fields of a form request, as name and value pairs
sub fields {
    my ($req) = @_;
    my $uri = URI->new( '', 'http' );
    $uri->query( $req->content );
    my @all = $uri->query_form;
    return map { [ splice @all, 0, 2 ] } 1 .. @all / 2;
}

my ( $owner, $cookie )       = account();
my ( $other, $other_cookie ) = account();
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'entrySyntax';

# the entry saved by the first post, edited by the later ones
my $ditemid;

test_psgi $app, sub {
    my $send    = shift;
    my $request = sub {
        my ( $req, $as ) = @_;
        $req->header( Cookie => $as // $cookie ) unless defined $as && $as eq '';
        return $send->($req);
    };

    # the entry form at a path: its form, and the checkbox in it
    my $open = sub {
        my ( $path, $as ) = @_;
        my $res  = $request->( GET($path), $as );
        my $form = entry_form( $res->content, "http://localhost$path" );
        return ( $form, $form && $form->find_input( 'syntax_highlight', 'checkbox' ), $res );
    };
    my $new_path  = sub { "/entry/new?mode=$_[0]" };
    my $edit_path = sub { '/entry/' . $owner->user . "/$ditemid/edit?mode=$_[0]" };

    # Fill in and send the form: a format, and the checkbox ticked (1), unticked
    # (0) or, with undef, not in the form at all.
    my $send_form = sub {
        my ( $path, $format, $tick, %opts ) = @_;
        my ( $form, $box ) = $open->($path);
        return unless $form;
        $form->action("http://localhost$path");
        $form->value( event  => 'syntax body' ) unless $opts{empty};
        $form->value( editor => $format );
        $form->value( lj_form_auth => $opts{auth} ) if defined $opts{auth};
        $box->value( $tick ? 1 : undef ) if $box;
        my $req = $form->click( $opts{action} // 'action:post' );

        if ( !defined $tick ) {
            my @sent = grep { $_->[0] ne 'syntax_highlight' } fields($req);
            $req = POST( $req->uri, \@sent );
        }
        return $request->($req);
    };

    my $saved_entry = sub {
        my ($res) = @_;
        my ($url) = $res->content =~ m{/entry/[^"/]+/(\d+)/edit};
        return $url;
    };

    subtest 'highlighting is off until chosen, in both layouts' => sub {
        is( stored($owner), 0, 'a new account has it off' );
        for my $mode (qw( simple advanced )) {
            my ( $form, $box ) = $open->( $new_path->($mode) );
            ok( $box,         "the $mode form has the checkbox" ) or next;
            ok( !$box->value, 'unticked' );
        }
        my ( $form, $box ) = $open->( $new_path->('advanced'), '' );
        ok( $box && !$box->value, 'unticked when logged out' );
    };

    subtest 'a post in an HTML format stores the choice for the next New form' => sub {
        for my $mode (qw( simple advanced )) {
            for my $format (qw( html_raw0 html_casual1 )) {
                my $what = "$mode, $format";
                my $res  = $send_form->( $new_path->($mode), $format, 1 );
                is( $res->code,     200, "posted, $what" );
                is( stored($owner), 1,   "ticked is stored, $what" );
                for my $shown (qw( simple advanced )) {
                    my ( undef, $box ) = $open->( $new_path->($shown) );
                    ok( $box && $box->value, "the $shown form shows it ticked, $what" );
                }

                $res = $send_form->( $new_path->($mode), $format, 0 );
                is( stored($owner), 0, "unticked is stored, $what" );
                for my $shown (qw( simple advanced )) {
                    my ( undef, $box ) = $open->( $new_path->($shown) );
                    ok( $box && !$box->value, "the $shown form shows it unticked, $what" );
                }
            }
        }
        is( stored($other), 0, 'and it is nobody else\'s' );
        my ( undef, $box ) = $open->( $new_path->('advanced'), $other_cookie );
        ok( $box && !$box->value, 'whose form is unticked' );
        $ditemid = $saved_entry->( $send_form->( $new_path->('simple'), 'html_raw0', 0 ) );
        ok( $ditemid, 'one of the entries is there to edit' );
    };

    subtest 'saving an edit in an HTML format stores the choice for the next Edit form' => sub {
        for my $mode (qw( simple advanced )) {
            my $res = $send_form->( $edit_path->($mode), 'html_casual1', 1 );
            is( $res->code,     200, "saved, $mode" );
            is( stored($owner), 1,   "ticked is stored, $mode" );
            for my $shown (qw( simple advanced )) {
                my ( undef, $box ) = $open->( $edit_path->($shown) );
                ok( $box && $box->value, "the $shown edit form shows it ticked, $mode" );
                ( undef, $box ) = $open->( $new_path->($shown) );
                ok( $box && $box->value, "and so does the $shown new form, $mode" );
            }

            $send_form->( $edit_path->($mode), 'html_raw0', 0 );
            is( stored($owner), 0, "unticked is stored, $mode" );
            for my $shown (qw( simple advanced )) {
                my ( undef, $box ) = $open->( $edit_path->($shown) );
                ok( $box && !$box->value, "the $shown edit form shows it unticked, $mode" );
            }
        }
    };

    subtest 'a post in another format leaves what was chosen, ticked or not' => sub {
        for my $format (qw( markdown0 rte1 )) {
            for my $remembered ( 1, 0 ) {
                $owner->entryform_syntax_highlight($remembered);
                for my $where ( [ new => $new_path ], [ edit => $edit_path ] ) {
                    my ( $name, $path ) = @$where;
                    for my $tick ( 1, 0 ) {
                        my $what = "$name in $format, remembered $remembered, box $tick";
                        my $res  = $send_form->( $path->('advanced'), $format, $tick );
                        is( $res->code,     200,         "posted, $what" );
                        is( stored($owner), $remembered, "unchanged, $what" );
                    }
                }
            }
        }
    };

    subtest 'a form without the checkbox leaves what was chosen' => sub {
        for my $remembered ( 1, 0 ) {
            $owner->entryform_syntax_highlight($remembered);
            $send_form->( $new_path->('advanced'), 'html_raw0', undef );
            is( stored($owner), $remembered, "a new entry, remembered $remembered" );
            $send_form->( $edit_path->('advanced'), 'html_raw0', undef );
            is( stored($owner), $remembered, "an edit, remembered $remembered" );
        }
    };

    subtest 'deleting an HTML entry leaves the preference alone' => sub {
        $owner->entryform_syntax_highlight(1);
        $send_form->( $edit_path->('advanced'), 'html_raw0', 0, action => 'action:delete' );
        LJ::Entry::reset_singletons();
        ok( !LJ::Entry->new( $owner, ditemid => $ditemid )->valid, 'entry was deleted' );
        is( stored($owner), 1, 'Delete did not remember the unchecked box' );
    };

    subtest 'only a post that was accepted stores it' => sub {
        $owner->entryform_syntax_highlight(0);

        my $res = $send_form->( $new_path->('advanced'), 'html_raw0', 1, empty => 1 );
        is( stored($owner), 0, 'an entry with no text is not posted' );
        my $form = entry_form( $res->content, 'http://localhost/entry/new' );
        my $box  = $form && $form->find_input( 'syntax_highlight', 'checkbox' );
        ok( $box && $box->value, 'and its form is shown again with the box as it was ticked' );

        $send_form->( $new_path->('simple'), 'html_raw0', 1, auth => 'nonsense' );
        is( stored($owner), 0, 'nor is one sent with a bad form token' );

        $send_form->( $new_path->('simple'), 'html_raw0', 1 );
        is( stored($owner), 1, 'while the same post with its own token is' );
    };
};

done_testing();
