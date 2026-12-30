# t/talk-load-comments-flat.t
#
# Check that flat pagination preserves the thread context of a reply.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Request::Standard;
use HTTP::Request;
use LJ::Comment;
use LJ::JSON;
use LJ::S2;
use LJ::Talk;
use LJ::Test qw( temp_user );

my $journal = temp_user();
my $entry   = $journal->t_post_fake_entry;
my $root    = $entry->t_enter_comment;
my $parent  = $root->t_reply;
my $reply   = $parent->t_reply;

local $LJ::TALK_PAGE_SIZE    = 2;
local $LJ::TALK_THREAD_POINT = 2;

my $opts       = { flat => 1, view => $reply->dtalkid };
my $parent_url = $parent->url;

LJ::start_request();
my @page = LJ::Talk::load_comments( $journal, undef, 'L', $entry->jitemid, $opts );

is( $opts->{out_page}, 2, 'the reply starts the second flat page' );
is_deeply( [ map { $_->{talkid} } @page ], [ $reply->jtalkid ], 'only the reply is on that page' );

my $comment = LJ::Comment->new( $journal, jtalkid => $reply->jtalkid );
is( $comment->parent_url,   $parent_url,    'parent link targets the reply on the previous page' );
is( $comment->threadrootid, $root->jtalkid, 'the original comment remains the thread root' );

# Render a reply and a top-level comment together with the off-page parent uncached.
my $top = $entry->t_enter_comment;
my ( $reply_id, $parent_id, $top_id ) = map { $_->dtalkid } ( $reply, $parent, $top );
LJ::start_request();
DW::Request->reset;
my $r = DW::Request::Standard->new(
    HTTP::Request->new( GET => 'http://localhost/' . $entry->ditemid . '.html' ) );
my $ctx = [];
local $LJ::S2::CURR_CTX = $ctx;
LJ::Talk::invalidate_talk2row_memcache( $journal->id, $parent->jtalkid );
my $reads = 0;
local $LJ::_T_GET_TALK2_ROW_DB = sub { $reads++ };
my $page = LJ::S2::EntryPage(
    $journal, undef,
    {
        getargs      => { view => 'flat', page => 2 },
        ctx          => $ctx,
        r            => $r,
        ljentry      => $entry,
        need_cmtinfo => 1,
    }
);
is( $reads, 0, 'rendering the flat page needs no separate comment row reads' );
my ($json) = $page->{LJ_cmtinfo} =~ /var LJ_cmtinfo = (.+)/;
my $info = from_json($json);
is( $info->{$reply_id}{parent}, $parent_id, 'comment data points to the off-page parent' );
ok( exists $info->{$top_id}{parent} && !defined $info->{$top_id}{parent},
    'a top-level comment has a null parent' );

my $offpage = LJ::Comment->new( $journal, jtalkid => $parent->jtalkid );
is( $offpage->dtalkid, $parent_id, 'the parent itself can still be loaded' );
ok( $reads, 'explicitly loading the uncached parent registers a row read' );

done_testing();
