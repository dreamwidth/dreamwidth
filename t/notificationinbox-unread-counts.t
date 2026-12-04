# t/notificationinbox-unread-counts.t
#
# The inbox folder counts only count unread items. Check that they look up
# the event class of unread items only, and that the counts stay right as
# items are marked read, deleted, bookmarked and unbookmarked.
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
use LJ::Event::AddedToCircle;
use LJ::Event::RemovedFromCircle;
use LJ::Event::UserMessageSent;
use LJ::NotificationInbox;
use LJ::Test qw( temp_user );

# count event class lookups on loaded events
my $class_lookups = 0;
{
    no warnings 'redefine';
    my $class = \&LJ::Event::class;
    *LJ::Event::class = sub {
        $class_lookups++ if ref $_[0];
        return $class->(@_);
    };
}

my $u        = temp_user();
my $from     = temp_user();
my @journals = map { temp_user() } 1 .. 3;
my $uid      = $u->id;

# five AddedToCircle and three RemovedFromCircle items, and a sent message,
# which the 'all' folder leaves out
my $n = 0;
my @qids;
foreach my $evclass ( ('LJ::Event::AddedToCircle') x 5, ('LJ::Event::RemovedFromCircle') x 3 ) {
    my $evt = $evclass->new( $journals[ $n++ % 3 ], $from, 2 );
    push @qids, $u->notification_inbox->enqueue( event => $evt )->qid;
}
push @qids,
    $u->notification_inbox->enqueue( event => LJ::Event::UserMessageSent->new( $u, 1, $from ) )
    ->qid;

# start a new request with four unread items: sent messages are queued as
# read, but can be marked unread
LJ::start_request();
$u = LJ::load_userid($uid);
my $inbox = $u->notification_inbox;
$_->mark_read foreach grep {
           $_->qid != $qids[0]
        && $_->qid != $qids[4]
        && $_->qid != $qids[6]
        && $_->qid != $qids[8]
} $inbox->items;
LJ::NotificationItem->new( $u, $qids[8] )->mark_unread;

my @count_subs = qw(
    all_event_count friend_event_count circle_event_count entrycomment_event_count
    pollvote_event_count usermsg_recvd_event_count usermsg_sent_event_count
    communitymembership_event_count sitenotices_event_count bookmark_count
);

# what each count should be, from the rows in notifyqueue and notifybookmarks
sub expected {
    my $rows = $u->selectall_arrayref( "SELECT qid, etypeid, state FROM notifyqueue WHERE userid=?",
        undef, $uid );
    my %bookmarked =
        map { $_ => 1 }
        @{ $u->selectcol_arrayref( "SELECT qid FROM notifybookmarks WHERE userid=?", undef, $uid )
        };
    my %unread;
    $unread{ LJ::Event->class( $_->[1] ) }++ foreach grep { $_->[2] eq 'N' } @$rows;
    my $sum = sub {
        my $total = 0;
        $total += $unread{"LJ::Event::$_"} || 0 foreach @_;
        return $total;
    };
    return {
        all_event_count => $sum->( map { s/^LJ::Event:://r } keys %unread ) -
            ( $unread{'LJ::Event::UserMessageSent'} || 0 ),
        friend_event_count        => $sum->( LJ::NotificationInbox::friend_event_list() ),
        circle_event_count        => $sum->( LJ::NotificationInbox::circle_event_list() ),
        entrycomment_event_count  => $sum->( LJ::NotificationInbox::entrycomment_event_list() ),
        pollvote_event_count      => $sum->('PollVote'),
        usermsg_recvd_event_count => $sum->('UserMessageRecvd'),
        usermsg_sent_event_count  => $sum->('UserMessageSent'),
        communitymembership_event_count =>
            $sum->( LJ::NotificationInbox::communitymembership_event_list() ),
        sitenotices_event_count => $sum->( LJ::NotificationInbox::sitenotices_event_list() ),
        bookmark_count          => scalar grep { $_->[2] eq 'N' && $bookmarked{ $_->[0] } } @$rows,
    };
}

sub counts_ok {
    my ($label) = @_;
    my %got = map { $_ => $inbox->$_ } @count_subs;
    is_deeply( \%got, expected(), "folder counts are right $label" );
}

# load the items and their events first, as an inbox page does
$_->event foreach $inbox->items;

# every count looks up the class of the unread items only
foreach my $sub ( grep { /_event_count$/ } @count_subs ) {
    $class_lookups = 0;
    $inbox->$sub;
    is( $class_lookups, 4, "$sub looks up the class of the 4 unread items, not all 9" );
}
counts_ok('with 4 unread items');
is( $inbox->circle_event_count,       3, 'three unread circle items' );
is( $inbox->usermsg_sent_event_count, 1, 'one unread sent message' );
is( $inbox->all_event_count,          3, 'the sent message is not counted in all' );

# change the inbox in the same request
LJ::NotificationItem->new( $u, $qids[0] )->mark_read;
counts_ok('after marking an item read');

LJ::NotificationItem->new( $u, $qids[1] )->mark_unread;
counts_ok('after marking an item unread');

LJ::NotificationItem->new( $u, $qids[6] )->delete;
counts_ok('after deleting an unread item');

$inbox->add_bookmark( $qids[4] );
$inbox->add_bookmark( $qids[2] );
counts_ok('after bookmarking items');
is( $inbox->bookmark_count, 1, 'one unread bookmark' );

$inbox->remove_bookmark( $qids[4] );
counts_ok('after removing a bookmark');
is( $inbox->bookmark_count, 0, 'no unread bookmarks' );

is( $inbox->all_event_count, 2, 'two unread items are left' );

done_testing();
