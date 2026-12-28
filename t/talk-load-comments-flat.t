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
use LJ::Comment;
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

done_testing();
