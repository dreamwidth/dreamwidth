#!/usr/bin/perl
#
# t/plack-inbox-lazy-load.t
#
# The inbox page shows one page of notifications, so it should load the
# comments for that page only, not for every notification in the inbox.
#
# Authors:
#     SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#
use strict;
use warnings;

use HTTP::Request::Common;
use Plack::Test;
use Test::More;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Event::JournalNewComment;
use LJ::Session;
use LJ::Test qw(temp_user);

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

my $COMMENTS  = 60;
my $PAGE_SIZE = 15;    # $DW::Controller::Inbox::PAGE_LIMIT

my $owner  = temp_user();
my $poster = temp_user();
$_->update_self( { status => 'A' } ) foreach $owner, $poster;

my $entry = $owner->t_post_fake_entry( subject => 'lazy inbox entry' );
my $inbox = $owner->notification_inbox;
my $base  = time() - 3600;

# Comments 46-60 (shown on page 1) reply to comments 1-15 (shown on page 4),
# so page 1 also needs parent comments that are not on that page.
my %comment;
foreach my $n ( 1 .. $COMMENTS ) {
    my $comment = $entry->t_enter_comment(
        u       => $poster,
        subject => sprintf( 'lazyprobe%02d', $n ),
        body    => "lazy inbox comment $n",
        ( $n > 45 ? ( parent => $comment{ $n - 45 } ) : () ),
    );
    $comment{$n} = $comment;
    my $item = $inbox->enqueue( event => LJ::Event::JournalNewComment->new($comment) )
        or die "Unable to queue notification $n";

    # Give each notification its own time, so the page order is fixed:
    # the newest (highest-numbered) notifications come first.
    $owner->do( 'UPDATE notifyqueue SET createtime=? WHERE userid=? AND qid=?',
        undef, $base + $n, $owner->id, $item->qid );
}
$inbox->expire_cache;
LJ::start_request();

my $session = LJ::Session->create( $owner, nolog => 1 );
my $cookie =
      'ljmastersession='
    . $session->master_cookie_string
    . '; ljloggedin='
    . $session->loggedin_cookie_string;

# Record the size of each batch of comment rows the request asks for.
my @batches;
{
    no warnings 'redefine';
    my $orig = \&LJ::Talk::get_talk2_row_multi;
    *LJ::Talk::get_talk2_row_multi = sub { push @batches, scalar @_; return $orig->(@_) };
}

sub probes_on_page {
    my ($content) = @_;
    my %seen;
    $seen{$1} = 1 while $content =~ /lazyprobe(\d\d)/g;
    return join ',', sort keys %seen;
}

test_psgi $app, sub {
    my $send = shift;
    my $cb   = sub { my $req = shift; $req->header( Cookie => $cookie ); return $send->($req); };

    # Page 1: the 15 replies load in one batch, then their 15 parents in one.
    @batches = ();
    my $res = $cb->( GET '/inbox' );
    ok( $res->is_success, 'GET /inbox succeeds' ) or diag $res->status_line;
    note "comment row batches for GET /inbox: [@batches]";
    is_deeply(
        \@batches,
        [ $PAGE_SIZE, $PAGE_SIZE ],
        "GET /inbox loads the page's comments, then their parents, one batch each"
    );
    is(
        probes_on_page( $res->decoded_content ),
        join( ',', map { sprintf '%02d', $_ } 46 .. 60 ),
        'page 1 shows the 15 newest comment notifications'
    );

    # Page 4: 15 top-level comments, one batch.
    @batches = ();
    $res     = $cb->( GET '/inbox?page=4' );
    ok( $res->is_success, 'GET /inbox?page=4 succeeds' ) or diag $res->status_line;
    note "comment row batches for GET /inbox?page=4: [@batches]";
    is_deeply( \@batches, [$PAGE_SIZE], "page 4 loads its $PAGE_SIZE comments in one batch" );
    is(
        probes_on_page( $res->decoded_content ),
        join( ',', map { sprintf '%02d', $_ } 1 .. 15 ),
        'page 4 shows the 15 oldest comment notifications'
    );
};

done_testing;
