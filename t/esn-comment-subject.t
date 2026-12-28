#!/usr/bin/perl
# t/esn-comment-subject.t
#
# Check that comment notifications distinguish a zero subject from an empty one.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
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

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Test qw(temp_user);
use LJ::Event;

# Render notifications directly without queuing any for delivery.
no warnings 'redefine';
local *DW::TaskQueue::dispatch = sub { 1 };

my $journal = temp_user();
my $reader  = temp_user();
my $entry   = $journal->t_post_fake_entry;
my $comment = $entry->t_enter_comment( u => $reader );
my $event   = LJ::Event::JournalNewComment->new($comment);

# t_enter_comment supplies a random subject for both '' and '0'.
$comment->set_subject_and_body( '0', 'Comment body' );
like( $event->as_email_subject($journal), qr/^0\b/, 'email subject starts with the comment title' );
like( LJ::strip_html( $event->as_html($journal) ), qr/\b0\b/, 'inbox shows the comment title' );
like( $event->as_email_string($journal), qr/\s0\s*$/m,  'plain text includes the comment title' );
like( $event->as_email_html($journal),   qr/>\s*0\s*</, 'HTML includes the comment title' );

my $subscription = $reader->subscribe(
    event   => 'JournalNewComment',
    method  => 'Inbox',
    journal => $journal,
    arg1    => $entry->ditemid,
    arg2    => $comment->jtalkid,
);
like( LJ::strip_html( $subscription->as_html ), qr/\b0\b/, 'thread subscription shows the title' );

$comment->set_subject_and_body( '', 'Comment body' );
like( $event->as_email_subject($journal), qr/^\S/, 'an empty subject gets a default description' );
unlike( $event->as_html($journal), qr/\s""\s/, 'an empty subject adds no quoted title' );

done_testing();
