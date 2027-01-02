#!/usr/bin/perl
#
# t/plack-tracking-entry.t
#
# Check the comment choices offered by the entry tracking form.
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

use Test::More;
use HTML::Form;
use HTTP::Request::Common;
use Plack::Test;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Session;
use LJ::Subscription::Pending;
use LJ::Test qw(temp_user);

plan skip_all => 'Entry tracking requires a development server' unless $LJ::IS_DEV_SERVER;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

local @LJ::NOTIFY_TYPES = ('LJ::NotificationMethod::Inbox');
my $viewer  = temp_user();
my $journal = temp_user();
$viewer->update_self(  { status => 'A' } );
$journal->update_self( { status => 'A' } );
my $entry = $journal->t_post_fake_entry( body => 'Tracked entry' );
my $other = $journal->t_post_fake_entry( body => 'Untracked entry' );
my $session = LJ::Session->create( $viewer, nolog => 1 );
my $cookie =
      'ljmastersession='
    . $session->master_cookie_string
    . '; ljloggedin='
    . $session->loggedin_cookie_string;

my $pending = sub {
    my ( $post, $event ) = @_;
    return LJ::Subscription::Pending->new(
        $viewer,
        journal => $journal,
        event   => $event,
        arg1    => $post->ditemid,
        flags   => LJ::Subscription::TRACKING,
    );
};

my $top = $pending->( $entry, 'JournalNewComment::TopLevel' )->commit;

test_psgi $app, sub {
    my $send          = shift;
    my $tracking_form = sub {
        my ($post) = @_;
        my $path = '/manage/tracking/entry?journal=' . $journal->user . '&itemid=' . $post->ditemid;
        my $res  = $send->( GET $path, Cookie => $cookie );
        is( $res->code, 200, 'entry tracking page renders' );
        my ($form) = grep { defined $_->find_input('post_to_settings_page') }
            HTML::Form->parse( $res->content, 'http://localhost' . $path );
        return $form;
    };

    my $form = $tracking_form->($entry);
    my $all  = $form->find_input( $pending->( $entry, 'JournalNewComment' )->freeze, 'checkbox' );
    ok( $form->value( $top->freeze ), 'saved top-level tracking stays checked' );
    ok( $all && !defined $all->value, 'all comments stays unchecked for top-level tracking' );

    my $fresh = $tracking_form->($other);
    ok(
        $fresh->value( $pending->( $other, 'JournalNewComment' )->freeze ),
        'all comments is still the default on another entry'
    );
};

done_testing;
