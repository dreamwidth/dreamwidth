# t/plack-talkpost-draft-format.t
#
# A comment form redisplaying a submission opens it in rich text, which loads
# whatever images it holds, only if this browser wrote it. Anything can be sent
# from another site, so a draft without good form auth is shown as raw HTML.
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
use HTTP::Request::Common;
use Plack::Test;
use Storable;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Request::Standard;
use LJ::S2;
use LJ::S2::ReplyPage;
use LJ::Talk;
use LJ::Test qw(temp_user with_fake_memcache);
use S2;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

local $LJ::IS_DEV_SERVER              = 1;
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'draftFormatTest';

with_fake_memcache {
    my $u = temp_user();
    $u->update_self( { status => 'A' } );
    $u->set_prop( comment_editor => 'rte1' );
    my $entry = $u->t_post_fake_entry;
    my $body  = '<p>a draft <img src="http://elsewhere.invalid/x.png"></p>';

    # Form auth as handed to this browser, or to another one.
    my $form_auth = sub {
        my ($uniq) = @_;
        local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = $uniq || $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ;
        LJ::set_remote($u);
        delete $LJ::REQ_GLOBAL{form_auth_chal};
        my $auth = LJ::form_auth(1);
        LJ::set_remote(undef);
        return $auth;
    };

    my %fields = (
        journal     => $u->user,
        itemid      => $entry->ditemid,
        usertype    => 'cookieuser',
        cookieuser  => $u->user,
        body        => $body,
        subject     => '',
        subjecticon => 'none',
        prop_editor => 'rte1',
        chrp1       => LJ::Talk::generate_chrp1( $u->userid, $entry->ditemid ),
    );

    test_psgi $app, sub {
        my $cb = shift;

        # The redisplayed form's selected format, after checking its text.
        my $redisplayed = sub {
            my ( $name, $request ) = @_;
            my $html =
                ref $request eq 'HTTP::Request' ? $cb->($request)->decoded_content : $$request;
            my ($select) = $html =~ m!<select[^>]*name=["']prop_editor["'][^>]*>(.*?)</select>!s;
            my ($option) = ( $select || '' ) =~ m!(<option[^>]*\bselected\b[^>]*>)!;
            like( $html, qr/&lt;p&gt;a draft &lt;img src=/, "$name: the draft is all there" );
            return ( $option || '' ) =~ m!value=["']([^"']*)["']! ? $1 : undef;
        };

        my $as   = "?as=" . $u->user;
        my $post = sub { POST "http://localhost/talkpost_do$as", Content => [@_] };

        # The reply page's form for a POST to it, as a reference to its HTML.
        my $replypage = sub {
            DW::Request->reset;
            my $r = DW::Request::Standard->new( POST $entry->url . "?mode=reply", Content => [@_] );
            LJ::set_remote($u);
            local $u->{_s2styleid}   = 0;
            local $u->{_journalbase} = $u->journal_base;

            my $ctx  = [ {}, {}, { userpics_position => 'left' }, {}, [], {} ];
            my $page = LJ::S2::ReplyPage( $u, $u,
                { r => $r, getargs => { mode => 'reply' }, ctx => $ctx, ljentry => $entry } );
            my $html = '';
            local $S2::pout = sub { $html .= join( '', @_ ); };
            S2::Builtin::LJ::ReplyForm__print( $ctx, $page->{form} );
            LJ::set_remote(undef);
            DW::Request->reset;
            return \$html;
        };

        # talkpost_do
        is( $redisplayed->( 'no form auth', $post->(%fields) ),
            'html_raw0', 'no form auth: not rich text' );

        my %unnamed = %fields;
        delete $unnamed{prop_editor};
        is( $redisplayed->( 'no format sent', $post->(%unnamed) ),
            'html_raw0', 'no form auth, no format: not the preferred rich text either' );

        is(
            $redisplayed->(
                'preview', $post->( %fields, lj_form_auth => $form_auth->(), submitpreview => 1 )
            ),
            'rte1',
            'a preview stays in rich text'
        );

        my %nobody = ( %fields, lj_form_auth => $form_auth->() );
        delete $nobody{usertype};
        is( $redisplayed->( 'another error', $post->(%nobody) ),
            'rte1', 'so does one sent back for another reason' );

        # the reply page, which quick reply's "more options" posts to
        is( $redisplayed->( 'reply page', $replypage->(%fields) ),
            'html_raw0', 'reply page, no form auth: not rich text' );
        is(
            $redisplayed->(
                'more options', $replypage->( %fields, lj_form_auth => $form_auth->() )
            ),
            'rte1',
            'more options stays in rich text'
        );

        # back from an OpenID server, which redisplays a draft saved earlier
        my $returned = sub {
            my ( $name, $auth ) = @_;
            my $pendcid = LJ::alloc_user_counter( $u, "C" );
            my $pendkey = LJ::rand_chars(20);
            $u->do(
                "INSERT INTO pendcomments (jid, pendcid, data, datesubmit)"
                    . " VALUES (?, ?, ?, UNIX_TIMESTAMP())",
                undef,
                $u->userid,
                $pendcid,
                Storable::freeze(
                    { form => { %fields, lj_form_auth => $auth }, pendkey => $pendkey }
                )
            );
            die $u->errstr if $u->err;
            return $redisplayed->(
                $name,
                GET "http://localhost/talkpost_do$as&openid.mode=cancel&jid="
                    . $u->userid
                    . "&pendcid=$pendcid&pendkey=$pendkey"
            );
        };

        is( $returned->( "someone else's saved draft", $form_auth->('anotherBrowser') ),
            'html_raw0', "someone else's saved draft: not rich text" );
        is( $returned->( 'own saved draft', $form_auth->() ),
            'rte1', "this browser's saved draft stays in rich text" );
    };
};

done_testing();
