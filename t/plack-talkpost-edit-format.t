# t/plack-talkpost-edit-format.t
#
# Editing a comment from before comments recorded their format: the edit form
# offers the format the comment renders in, not the editor's preference, so
# saving it unchanged leaves it looking as it did. Naming a comment in a
# submission tells someone who may not edit it nothing about it.
#
# Authors:
#      Mark Smith <mark@qq.is>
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
use HTTP::Request;
use HTTP::Request::Common;
use Plack::Test;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Request::Standard;
use LJ::Comment;
use LJ::S2;
use LJ::S2::ReplyPage;
use LJ::Talk;
use LJ::Test qw(temp_user with_fake_memcache);
use S2;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

local $LJ::IS_DEV_SERVER              = 1;
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'editFormatTest';

no warnings 'redefine';
my $run_hooks = \&LJ::Hooks::run_hooks;
local *LJ::Hooks::run_hooks = sub {
    return if $_[0] eq 'spam_check';
    return $run_hooks->(@_);
};
use warnings 'redefine';

with_fake_memcache {
    my $u = temp_user();
    $u->update_self( { status => 'A' } );
    $u->add_to_class('paid_user');    # enables edit_comments cap
    $u->set_prop( comment_editor => 'rte1' );

    my $entry = $u->t_post_fake_entry;

    # A comment with no editor prop, as left on $date.
    my $comment_from = sub {
        my ( $date, %props ) = @_;
        my $comment = $entry->t_enter_comment(
            u    => $u,
            body => "line one\nline two for \@" . $u->user . " $date",
        );
        $comment->set_prop( $_ => $props{$_} ) for keys %props;
        $u->do(
            "UPDATE talk2 SET datepost=? WHERE journalid=? AND jtalkid=?",
            undef, "$date 12:00:00",
            $u->userid, $comment->jtalkid
        );
        die $u->errstr if $u->err;

        LJ::MemCache::delete( [ $u->userid, "talk2row:" . $u->userid . ":" . $comment->jtalkid ] );
        return $comment->dtalkid;
    };

    # The format a comment form has selected.
    my $selected = sub {
        my ($html)   = @_;
        my ($select) = $html =~ m!<select[^>]*name=["']prop_editor["'][^>]*>(.*?)</select>!s;
        my ($option) = ( $select || '' ) =~ m!(<option[^>]*\bselected\b[^>]*>)!;
        my ($value)  = ( $option || '' ) =~ m!value=["']([^"']*)["']!;
        return $value;
    };

    # The edit form's preselected format.
    my $edit_form;
    my $offered = sub {
        my ($comment) = @_;
        my $dtalkid = $comment->dtalkid;

        DW::Request->reset;
        my $r = DW::Request::Standard->new(
            HTTP::Request->new( GET => "/" . $entry->ditemid . ".html?mode=reply&edit=$dtalkid" ) );
        LJ::set_remote($u);

        local $u->{_s2styleid}   = 0;
        local $u->{_journalbase} = $u->journal_base;

        my $ctx  = [ {}, {}, { userpics_position => 'left' }, {}, [], {} ];
        my $page = LJ::S2::ReplyPage(
            $u, $u,
            {
                r       => $r,
                getargs => { mode => 'reply', edit => $dtalkid },
                ctx     => $ctx,
                ljentry => $entry,
            }
        );
        my $html = '';
        local $S2::pout = sub { $html .= join( '', @_ ); };
        S2::Builtin::LJ::ReplyForm__print( $ctx, $page->{form} );
        LJ::set_remote(undef);

        $edit_form = $html;
        return $selected->($html);
    };

    my @dtalkids = (
        $comment_from->('2018-03-04'),
        $comment_from->( '2021-03-04', import_source    => 'livejournal.com/x/1' ),
        $comment_from->( '2018-03-04', opt_preformatted => 1 ),
        $comment_from->('2021-03-04'),
    );

    # How the old one renders when nothing about it has been loaded yet, before
    # the edit form (or anything else) has touched it.
    LJ::Comment->reset_singletons;
    my $before = LJ::Comment->new( $u, dtalkid => $dtalkids[0] )->body_html;
    like( $before, qr/line two for \@\Q@{[ $u->user ]}\E/, 'rendered cold: no @mention link' );

    LJ::Comment->reset_singletons;
    my ( $old, $imported, $raw, $recent ) =
        map { LJ::Comment->new( $u, dtalkid => $_ ) } @dtalkids;

    my $reason = 'a private reason for editing';
    $raw->set_prop( edit_reason => $reason );

    is( $offered->($old),      'html_casual0', 'a comment from before @mentions' );
    is( $offered->($imported), 'html_casual0', 'an imported comment' );
    is( $offered->($raw),      'html_raw0',    'a preformatted comment' );
    is( $offered->($recent),   'html_casual1', 'a later comment' );

    $offered->($raw);
    like( $edit_form, qr/value=["']\Q$reason\E["']/, "the editor's form holds the edit reason" );

    # Someone who can't edit a comment gets the same form naming it as not.
    my $viewer = temp_user();
    $viewer->update_self( { status => 'A' } );
    $viewer->set_prop( comment_editor => 'markdown0' );

    my $screened = $comment_from->( '2018-03-04', opt_preformatted => 1 );
    LJ::Talk::screen_comment( $u, $entry->jitemid,
        LJ::Comment->new( $u, dtalkid => $screened )->jtalkid );
    my $other_entry = $u->t_post_fake_entry;
    my $elsewhere   = $other_entry->t_enter_comment( u => $u, body => 'on another entry' );
    $elsewhere->set_prop( opt_preformatted => 1 );
    $elsewhere->set_prop( edit_reason      => $reason );

    # taken now: the requests below drop the comment objects
    my @cases = (
        [ "another user's comment",  $raw->dtalkid ],
        [ 'a screened comment',      $screened ],
        [ "another entry's comment", $elsewhere->dtalkid ],
    );

    test_psgi $app, sub {
        my $cb = shift;

        # Rejected for lack of form auth, so redisplayed with what was sent.
        my $redisplay = sub {
            my (%extra) = @_;
            my $res = $cb->(
                POST "http://localhost/talkpost_do?as=" . $viewer->user,
                Content => [
                    journal     => $u->user,
                    itemid      => $entry->ditemid,
                    usertype    => 'cookieuser',
                    cookieuser  => $viewer->user,
                    body        => 'hello',
                    subjecticon => 'none',
                    %extra,
                ],
            );
            return $res->decoded_content;
        };

        is( $selected->( $redisplay->() ), 'markdown0', "the viewer's own format" );

        foreach my $case (@cases) {
            my ( $name, $dtalkid ) = @$case;
            my $html = $redisplay->( editid => $dtalkid );
            is( $selected->($html), 'markdown0', "$name: its format isn't offered" );
            unlike( $html, qr/\Q$reason\E/, "$name: nor its edit reason" );
        }
    };

    # Saving what the form offers renders the same.
    test_psgi $app, sub {
        my $cb     = shift;
        my $format = $offered->($old);

        LJ::set_remote($u);
        delete $LJ::REQ_GLOBAL{form_auth_chal};
        my $form_auth = LJ::form_auth(1);
        LJ::set_remote(undef);

        my $res = $cb->(
            POST "http://localhost/talkpost_do?as=" . $u->user,
            Content => [
                lj_form_auth => $form_auth,
                chrp1        => LJ::Talk::generate_chrp1( $u->userid, $entry->ditemid ),
                journal      => $u->user,
                itemid       => $entry->ditemid,
                parenttalkid => 0,
                replyto      => 0,
                editid       => $old->dtalkid,
                usertype     => 'cookieuser',
                cookieuser   => $u->user,
                subject      => $old->subject_orig,
                body         => $old->body_orig,
                subjecticon  => 'none',
                prop_editor  => $format,
            ],
        );
        LJ::Comment->reset_singletons;
        my $saved = LJ::Comment->new( $u, dtalkid => $old->dtalkid );
        is( $saved->prop('editor'), $format, 'the save went through' );
        is( $saved->body_html,      $before, 'and the comment renders as it did' );
    };
};

done_testing();
