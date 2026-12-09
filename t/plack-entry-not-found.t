# t/plack-entry-not-found.t
#
# Entry URLs must not reveal whether a hidden entry exists, and thread arguments
# must reach comment links only as thread ids.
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

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Request::Standard;
use LJ::Test qw(temp_user temp_comm with_fake_memcache);

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

my $owner    = temp_user();
my $stranger = temp_user();
my $public   = $owner->t_post_fake_entry( body => 'PUBLIC_MARKER' );
my $private  = $owner->t_post_fake_entry( body => 'PRIVATE_MARKER', security => 'private' );
$private->slug('hidden-slug');
$public->slug('public-slug');
my $date = substr( $private->eventtime_mysql, 0, 10 );
$date =~ s!-!/!g;

my $base    = 'http://localhost/users/' . $owner->user;
my $missing = ( $private->jitemid + 100 ) * 256 + 1;
my $wrong   = ( $public->jitemid << 8 ) + ( ( $public->anum + 1 ) % 256 );

# Comments on the public entry that $stranger can't see, keyed by why, as dtalkids.
my $commenter = temp_user();
my $suspended = temp_user();
my $shown     = $public->t_enter_comment( u => $commenter, body => 'LIVE_COMMENT_MARKER' );
my $screened  = $public->t_enter_comment( u => $commenter, state => 'S' );
my $deleted   = $public->t_enter_comment( u => $commenter );
$deleted->delete;
my $by_suspended = $public->t_enter_comment( u => $suspended );
$suspended->update_self( { statusvis => 'S' } );    # set_statusvis would also write userlog
my $elsewhere      = $private->t_enter_comment( u => $owner );
my $anum           = $public->anum;
my %hidden_comment = (
    screened           => $screened->dtalkid,
    deleted            => $deleted->dtalkid,
    suspended          => $by_suspended->dtalkid,
    'on another entry' => $elsewhere->jtalkid * 256 + $anum,
    'wrong anum'       => $shown->jtalkid * 256 + ( $anum + 1 ) % 256,
);
my $missing_comment = ( $elsewhere->jtalkid + 100 ) * 256 + $anum;

# A community with open membership and one hidden entry. The join prompt depends
# only on the journal and viewer, so a hidden and a missing entry in the same
# community must render identically; a person journal offers no join prompt.
my $comm  = temp_comm();
my $admin = temp_user();
LJ::set_rel( $comm, $admin, 'A' );
my $comm_entry = $admin->t_post_fake_entry(
    usejournal      => $comm->user,
    usejournal_okay => 1,
    security        => 'private',
    body            => 'COMM_PRIVATE_MARKER',
);
my $comm_user    = $comm->user;
my $comm_base    = "http://localhost/users/$comm_user";
my $comm_hidden  = '/' . $comm_entry->ditemid . '.html';
my $comm_missing = '/' . ( ( $comm_entry->jitemid + 100 ) * 256 + 1 ) . '.html';

my @hidden = (
    '/' . $private->ditemid . '.html',
    "/$missing.html",
    "/$wrong.html",
    "/$date/hidden-slug.html",
    "/$date/no-such-slug.html",
    '/1999/01/01/hidden-slug.html',
    '/1999/01/01/public-slug.html',
    '/' . $private->ditemid . '.html?mode=reply',
    "/$missing.html?mode=reply",
    "/$date/hidden-slug.html?thread=" . $elsewhere->dtalkid,
    "/$date/hidden-slug.html?replyto=" . $elsewhere->dtalkid,
    map { '/' . $public->ditemid . ".html?edit=$_" } $missing_comment,
    sort values %hidden_comment,
);

# Per-request form tokens and the requested URL (in returnto links) legitimately
# differ, and Perl's hash order shuffles attributes, JSON keys and query args, so
# compare each line's tokens.
sub normalized {
    my ($body) = @_;
    $body =~ s!https?://localhost/[^"'\s]*!RETURNTO!g;
    $body =~ s/(name="lj_form_auth" value=")[^"]*/$1/g;
    $body =~ s/(name="returnto" value=")[^"]*/$1/g;
    return join "\n", map { join ' ', sort split /[\s,{}]+/ } split /\n/, $body;
}

# Test DBs do not install S2 styles; the stub marks where rendering would start.
my $renders = 0;
with_fake_memcache {
    no warnings 'redefine';
    local *LJ::make_journal = sub { $renders++; return 'JOURNAL_RENDERED' };

    test_psgi $app, sub {
        my $cb = shift;

        for my $as ( 'nobody_exists', $stranger->user ) {
            my $reference;
            for my $path (@hidden) {
                my $url = $base . $path . ( $path =~ /\?/ ? '&' : '?' ) . "as=$as";
                my $res = $cb->( GET $url );
                is( $res->code, 404, "$as: $path is 404" );
                unlike(
                    $res->content,
                    qr/PRIVATE_MARKER|PUBLIC_MARKER|JOURNAL_RENDERED/,
                    "$as: $path shows no entry"
                );
                my $body = normalized( $res->content );
                $reference //= $body;
                is( $body, $reference, "$as: $path matches the other hidden URLs" );
            }
        }
        is( $renders, 0, 'hidden entries never reach the journal renderer' );

        # The adult interstitial would otherwise answer for any URL it can resolve.
        local $LJ::DISABLED{adult_content} = 0;
        $owner->set_prop( adult_content => 'explicit' );
        for my $path (@hidden) {
            my $res =
                $cb->( GET $base . $path . ( $path =~ /\?/ ? '&' : '?' ) . 'as=nobody_exists' );
            is( $res->code, 404, "adult journal: $path is 404, not the interstitial" );
        }
        $owner->set_prop( adult_content => 'none' );

        # The login form shows only to logged-out viewers.
        my $person = $base . '/' . $private->ditemid . '.html';
        my $out    = $cb->( GET "$person?as=nobody_exists" );
        my $in     = $cb->( GET "$person?as=" . $stranger->user );
        like( $out->content, qr/id="protected_login"/, 'logged-out viewer sees the login form' );
        unlike( $in->content, qr/id="protected_login"/, 'logged-in viewer sees no login form' );
        unlike( $in->content, qr/Change login options/, 'logged-in viewer sees no login panel' );

        # A community the viewer could join offers the join link, the same for a
        # hidden entry and a missing one; a person journal offers none.
        my $join = qr/id="join-community"/;
        unlike( $in->content, $join, 'person journal offers no join link' );
        my %comm_body;
        for my $path ( $comm_hidden, $comm_missing ) {
            my $res = $cb->( GET "$comm_base$path?as=" . $stranger->user );
            is( $res->code, 404, "community $path is 404" );
            unlike( $res->content, qr/COMM_PRIVATE_MARKER/, "community $path shows no entry" );
            like( $res->content, $join, "community $path offers the join link" );
            like(
                $res->content,
                qr{/circle/\Q$comm_user\E/edit},
                "community $path join link targets the community"
            );
            $comm_body{$path} = normalized( $res->content );
        }
        is(
            $comm_body{$comm_hidden},
            $comm_body{$comm_missing},
            'community hidden and missing entries render identically'
        );

        for (
            [ $owner,    '/' . $private->ditemid . '.html' ],
            [ $owner,    "/$date/hidden-slug.html" ],
            [ $owner,    '/' . $public->ditemid . '.html?replyto=' . $screened->dtalkid ],
            [ $stranger, '/' . $public->ditemid . '.html?replyto=' . $shown->dtalkid ],
            )
        {
            my ( $viewer, $path ) = @$_;
            my $res =
                $cb->( GET $base . $path . ( $path =~ /\?/ ? '&' : '?' ) . 'as=' . $viewer->user );
            is( $res->code, 200, "$viewer->{user}: $path renders" );
            like( $res->content, qr/JOURNAL_RENDERED/,
                "$viewer->{user}: $path reaches the renderer" );
        }

        # Other pages that take a comment or entry id from the URL.
        my $as      = 'as=' . $stranger->user;
        my $journal = $owner->user;
        my %by_id   = (
            "/go?redir_type=threadroot&journal=$journal&talkid=" => $missing_comment,
            "/talkscreen?mode=unscreen&journal=$journal&talkid=" => $missing_comment,
            "/delcomment?journal=$journal&id="                   => $missing_comment,
            "/manage/tracking/comments?journal=$journal&talkid=" => $missing_comment,
            "/manage/tracking/entry?journal=$journal&itemid="    => $missing,
        );
        local $LJ::DISABLED{esn} = 0;
        for my $page ( sort keys %by_id ) {
            my $is_entry = $page =~ /itemid=$/;
            my $get      = sub { $cb->( GET "http://localhost$page$_[0]&$as" ) };
            my $expected = $get->( $by_id{$page} );
            my $ref      = normalized( $expected->content );
            my @ids      = $is_entry ? ( $private->ditemid, $wrong ) : sort values %hidden_comment;
            for my $id (@ids) {
                my $res = $get->($id);
                is( $res->code, $expected->code, "$page$id: same status as missing" );
                is( normalized( $res->content ), $ref, "$page$id: same body as missing" );
            }
            my $visible = $get->( $is_entry ? $public->ditemid : $shown->dtalkid );
            isnt( normalized( $visible->content ), $ref, "$page: a visible id differs" );
        }
    };

    # The comment loader can still fall back when a caller allows missing threads.
    for my $viewer ( undef, $stranger ) {
        my $load = sub {
            [
                LJ::Talk::load_comments(
                    $owner, $viewer, 'L', $public->jitemid, { thread => $_[0] >> 8 }
                )
            ];
        };
        my $ref = $load->($missing_comment);
        for my $why ( grep { $_ ne 'wrong anum' } sort keys %hidden_comment ) {
            is_deeply( $load->( $hidden_comment{$why} ), $ref, "thread: $why is like missing" );
        }
    }

    # Replying to or editing a comment through talkpost_do.
    for my $viewer ( undef, $stranger ) {
        my $reply_errors = sub {
            my @errors;
            LJ::Talk::Post::prepare_and_validate_comment(
                { replyto => $_[0] >> 8, subject => 'subject', body => 'body' },
                $viewer, $public, 0, \@errors );
            return \@errors;
        };
        my $ref = $reply_errors->($missing_comment);
        for my $why ( grep { $_ ne 'wrong anum' } sort keys %hidden_comment ) {
            is_deeply( $reply_errors->( $hidden_comment{$why} ),
                $ref, "reply: $why is like missing" );
        }
    }
    LJ::set_remote($stranger);
    my $edit_error = sub {
        ( LJ::Talk::Post::edit_comment( { entry => $public, editid => $_[0] } ) )[1];
    };
    for my $why ( sort keys %hidden_comment ) {
        is(
            $edit_error->( $hidden_comment{$why} ),
            $edit_error->($missing_comment),
            "edit: $why is like missing"
        );
    }
};

{
    # Use the real S2 page builders with a minimal context, since the test
    # database has no installed journal styles.
    no warnings 'redefine';
    local *LJ::make_journal = sub {
        my ( $user, $mode, $remote, $opts ) = @_;
        $opts->{getargs} = $opts->{r}->get_args;
        $opts->{ctx}     = [];
        local $LJ::S2::CURR_CTX = $opts->{ctx};
        my $u = LJ::load_user($user);
        if ( $mode eq 'reply' ) {
            my $page = LJ::S2::ReplyPage( $u, $remote, $opts );
            return $page && $page->{replyto}->{text};
        }
        my $page = LJ::S2::EntryPage( $u, $remote, $opts );
        return unless $page;
        return join '', $page->{entry}->{text}, map { $_->{text} } @{ $page->{comments} };
    };

    test_psgi $app, sub {
        my $cb           = shift;
        my $as           = 'as=' . $stranger->user;
        my $comments_url = $public->url( anchor => 'comments' );
        my $get          = sub {
            my ($url) = @_;
            $url =~ s/#.*$//;
            return $cb->( GET "$url&$as" );
        };

        for my $route (qw(thread replyto)) {
            my $link = $route eq 'thread' ? 'thread_url' : 'reply_url';

            my $missing = $get->( $public->url . "?$route=$missing_comment" );
            is( $missing->code, 404, "$route: missing comment is unavailable" );
            like( $missing->header('Cache-Control') // '',
                qr/\bno-store\b/, "$route: unavailable comment response cannot be stored" );
            like( $missing->content, qr{href="\Q$comments_url\E"},
                "$route: unavailable comment offers the entry's comments" );
            my $reference = normalized( $missing->content );
            for my $why ( sort keys %hidden_comment ) {
                my $url =
                      $why eq 'deleted'
                    ? $deleted->$link
                    : $public->url . "?$route=$hidden_comment{$why}";
                my $res = $get->($url);
                is( $res->code, 404, "$route: $why comment is unavailable" );
                is( normalized( $res->content ), $reference, "$route: $why looks like missing" );
            }

            my $res = $get->( $shown->$link );
            is( $res->code, 200, "$route: a visible comment can still be opened" );
            like( $res->content, qr/LIVE_COMMENT_MARKER/,
                "$route: the visible comment is rendered" );
        }

        for my $readonly ( $stranger, $owner ) {
            $readonly->update_self( { statusvis => 'O' } );
            my $res = $get->( $deleted->reply_url );
            is( $res->code, 404, 'deleted reply is unavailable even when posting is disabled' );
            like( $res->content, qr{href="\Q$comments_url\E"},
                'read-only route offers the entry comments for a deleted reply target' );
            $res = $get->( $shown->reply_url );
            is( $res->code, 403, 'live reply still respects the read-only posting restriction' );
            $readonly->update_self( { statusvis => 'V' } );
        }

        $public->set_prop( statusvis => 'S' );
        my $suspended_view = $cb->( GET $deleted->reply_url . "&as=" . $owner->user );
        is( $suspended_view->code, 404,
            'author sees unavailable reply on a readable suspended entry' );
        like( $suspended_view->content, qr{href="\Q$comments_url\E"},
            'unavailable reply links back to the readable entry' );
        $public->set_prop( statusvis => 'V' );

        my $ordinary = $get->( $deleted->reply_url . '&viewall=1' );
        like( $ordinary->content, qr{href="\Q$comments_url\E"},
            'an unauthorized viewall argument is omitted from the public fallback' );

        my $staff = temp_user();
        ok( $staff->grant_priv( canview => '*' ), 'staff viewer can use viewall' );
        my $dbh        = LJ::get_db_writer();
        my $audit_rows = sub {
            return $dbh->selectcol_arrayref(
"SELECT notes FROM statushistory WHERE userid = ? AND adminid = ? AND shtype = 'viewall'",
                undef, $owner->id, $staff->id
            );
        };
        $elsewhere->delete;
        my $private_reply    = $elsewhere->reply_url;
        my $private_comments = $private->url( anchor => 'comments' );
        for my $viewer ( $stranger, $staff ) {
            my $viewall = $viewer->equals($staff) ? '' : '&viewall=1';
            my $res     = $cb->( GET "$private_reply&as=" . $viewer->user . $viewall );
            is( $res->code, 404, 'unavailable private reply without authorized viewall is 404' );
            unlike(
                $res->content,
                qr{href="\Q$private_comments\E"},
                'unavailable private reply does not disclose the entry link'
            );
        }
        is_deeply( $audit_rows->(), [], 'ordinary requests produce no privileged view audit' );

        my $audit_note =
              'entry: '
            . $owner->user
            . ', itemid: '
            . $private->jitemid
            . ', statusvis: '
            . $owner->statusvis;
        my @expected_audits;
        my $private_entry = $private->url;
        for my $route (qw(thread replyto)) {
            my $res =
                $cb->(GET "$private_entry?$route="
                    . $elsewhere->dtalkid
                    . '&viewall=1&as='
                    . $staff->user );
            is( $res->code, 404, "$route: privileged view of unavailable private comment is 404" );
            like( $res->header('Cache-Control') // '',
                qr/\bno-store\b/, "$route: the privileged response cannot be stored" );
            push @expected_audits, $audit_note;
            is_deeply( $audit_rows->(), \@expected_audits,
                "$route: privileged request is audited" );

            my ($fallback) = $res->content =~ m{href="(\Q$private_entry\E[^"#]*)#comments"};
            is( $fallback, "$private_entry?viewall=1",
                "$route: fallback keeps authorized viewall" );
            my $separator = ( $fallback // '' ) =~ /\?/ ? '&' : '?';
            my $destination_url =
                ( $fallback // $private_entry ) . $separator . 'as=' . $staff->user;
            my $destination = $cb->( GET $destination_url );
            is( $destination->code, 200, "$route: the fallback opens the private entry" );
            like( $destination->content, qr/PRIVATE_MARKER/,
                "$route: the private entry is rendered" );
            push @expected_audits, $audit_note;
            is_deeply( $audit_rows->(), \@expected_audits,
                "$route: fallback access is also audited" );
        }
        $dbh->do( 'DELETE FROM statushistory WHERE userid = ? AND adminid = ?',
            undef, $owner->id, $staff->id );

        $public->set_prop( opt_nocomments => 1 );
        my $res = $get->( $deleted->thread_url );
        is( $res->code, 404, 'deleted thread is unavailable after comments are disabled' );
        like( $res->content, qr{href="\Q$comments_url\E"},
            'offer the entry even with comments disabled' );
        $public->set_prop( opt_nocomments => 0 );
    };
}

# Thread arguments are copied into the comment links on an entry page.
my $payload = q{"><b>};
for my $get ( { destination_thread => $payload }, { thread => $shown->dtalkid . $payload } ) {
    my ($arg) = keys %$get;
    LJ::start_request();
    DW::Request->reset;
    my $r = DW::Request::Standard->new(
        HTTP::Request->new( GET => 'http://localhost/' . $public->ditemid . '.html' ) );
    my $ctx = [];
    local $LJ::S2::CURR_CTX = $ctx;
    my $page = LJ::S2::EntryPage( $owner, undef,
        { getargs => $get, ctx => $ctx, r => $r, ljentry => $public } );
    my @links = map { ( $_->{js_expand_url}, $_->{reply_url} ) } @{ $page->{comments} };
    ok( scalar @links, "$arg: entry page has comment links" );
    unlike( join( ' ', @links ), qr/[<>"]/, "$arg: comment links keep only the thread id" );
}

done_testing();
