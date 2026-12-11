# t/plack-api-inbox.t
#
# Access, visibility, read state and paging of the REST inbox endpoints.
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

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use lib "$ENV{LJHOME}/t/lib";
use DW::Test::API;

use LJ::Comment;
use LJ::Event::AddedToCircle;
use LJ::Event::JournalNewComment;
use LJ::Test qw(temp_user);

my ( $u,     $key )       = api_user();
my ( $other, $other_key ) = api_user();
my $author = temp_user();

my $inbox_path = '/journals/' . $u->user . '/inbox';

# Reload what an API request may have changed or must not serve from cache.
sub reset_caches {
    LJ::start_request();
    LJ::Entry->reset_singletons;
    LJ::Comment->reset_singletons;
    delete $u->{_notification_inbox};
    delete $u->{_inbox_items};
}

sub request {
    my (@args) = @_;
    reset_caches();
    return api_request(@args);
}

sub enqueue {
    my ($event) = @_;
    reset_caches();
    return $u->notification_inbox->enqueue( event => $event )->qid;
}

my $entry   = $author->t_post_fake_entry( subject => 'Walk', body => 'Entry text' );
my $parent  = $entry->t_enter_comment( u => $u, body => 'Parent text' );
my $comment = $entry->t_enter_comment(
    u      => $author,
    body   => "First<br><br>Secr\xc3\xa9t",
    parent => $parent
);
my $comment_id = enqueue( LJ::Event::JournalNewComment->new($comment) );
my $circle_id  = enqueue( LJ::Event::AddedToCircle->new( $u, $author, 2 ) );

subtest 'credentials and ownership' => sub {
    my ($res) = request( GET => $inbox_path );
    is( $res->code, 401, 'no key' );
    ($res) = request( PUT => "$inbox_path/items/$comment_id/read", json => { is_read => \1 } );
    is( $res->code, 401, 'no key for a write' );

    ($res) = request( GET => $inbox_path, key => $other_key );
    is( $res->code, 403, "another account's key can't list" );
    ($res) = request( GET => "$inbox_path/items/$comment_id", key => $other_key );
    is( $res->code, 403, "another account's key can't open an item" );
    ($res) = request(
        PUT  => "$inbox_path/items/$comment_id/read",
        key  => $other_key,
        json => { is_read => \1 }
    );
    is( $res->code, 403, "another account's key can't mark an item" );
    my ( undef, $body ) = request( GET => "$inbox_path/items/$comment_id", key => $key );
    ok( !$body->{item}{is_read}, 'and the item is still unread' );

    # naming your own account doesn't reach someone else's item ids
    my $own_path = '/journals/' . $other->user . '/inbox';
    my ( undef, $list ) = request( GET => $own_path, key => $other_key );
    is_deeply( $list->{items}, [], "another account sees none of these items" );
    ($res) = request( GET => "$own_path/items/$comment_id", key => $other_key );
    is( $res->code, 410, "can't open another account's item" );
    ($res) = request(
        PUT  => "$own_path/items/$comment_id/read",
        key  => $other_key,
        json => { is_read => \1 }
    );
    is( $res->code, 410, "can't mark another account's item" );
};

subtest 'reading and read state' => sub {
    my ( $res, $body ) = request( GET => "$inbox_path/items/$comment_id", key => $key );
    is( $res->code, 200, 'item opens' );

    # the test client doesn't decode, so non-ASCII arrives as UTF-8 bytes
    is( $body->{body},          "First\n\nSecr\xc3\xa9t", 'plain text with paragraph breaks' );
    is( $body->{context}{text}, 'Parent text',            'parent comment is the context' );

    ( undef, $body ) = request( GET => $inbox_path, key => $key );
    ok( !grep( { $_->{is_read} } @{ $body->{items} } ), 'GETs leave everything unread' );

    ( $res, $body ) = request(
        PUT  => "$inbox_path/items/$comment_id/read",
        key  => $key,
        json => { is_read => \1 }
    );
    is( $res->code, 200, 'marked read' );
    ok( $body->{is_read}, 'read confirmed' );
    ( undef, $body ) = request( GET => $inbox_path, key => $key, query => { folder => 'unread' } );
    is_deeply( [ map { $_->{id} } @{ $body->{items} } ], ["$circle_id"], 'unread folder filters' );

    ( undef, $body ) = request(
        PUT  => "$inbox_path/items/$comment_id/read",
        key  => $key,
        json => { is_read => \0 }
    );
    ok( !$body->{is_read}, 'marked unread again' );

    ($res) = request( GET => $inbox_path, key => $key, query => { folder => 'nope' } );
    is( $res->code, 400, 'unknown folder' );
};

subtest 'adult content is not quoted as context' => sub {
    my $adult = $author->t_post_fake_entry( body => 'Explicit text' );
    $adult->set_prop( adult_content => 'explicit' );
    my $reply = $adult->t_enter_comment( u => $author, body => 'Reply' );
    my $id    = enqueue( LJ::Event::JournalNewComment->new($reply) );

    my ( undef, $body ) = request( GET => "$inbox_path/items/$id", key => $key );
    is( $body->{body}, 'Reply', 'the comment itself is given' );
    ok( !exists $body->{context}, 'the entry is not quoted' );

    reset_caches();
    my $nested    = $adult->t_enter_comment( u => $author, body => 'Nested', parent => $reply );
    my $nested_id = enqueue( LJ::Event::JournalNewComment->new($nested) );
    ( undef, $body ) = request( GET => "$inbox_path/items/$nested_id", key => $key );
    ok( !exists $body->{context}, 'nor is the parent comment' );
    reset_caches();
    $u->notification_inbox->delete_from_queue( LJ::NotificationItem->new( $u, $nested_id ) );

    reset_caches();
    $u->notification_inbox->delete_from_queue( LJ::NotificationItem->new( $u, $id ) );
};

subtest 'visibility is rechecked' => sub {
    reset_caches();
    LJ::Comment->new( $author, jtalkid => $parent->jtalkid )->delete;
    my ( undef, $body ) = request( GET => "$inbox_path/items/$comment_id", key => $key );
    is( $body->{context}{text},   'Entry text',  'a deleted parent gives way to the entry' );
    is( $body->{context}{author}, $author->user, 'and none of the parent is reported' );

    reset_caches();
    LJ::update_user( $author, { statusvis => 'S' } );

    ( undef, $body ) = request( GET => "$inbox_path/items/$comment_id", key => $key );
    is( $body->{body}, undef, 'no body once hidden' );
    ok( !exists $body->{context}, 'no context' );
    ok( !grep( { exists $body->{item}{$_} } qw( summary url actor journal ) ),
        'no preview or identifying fields' );

    LJ::update_user( $author, { statusvis => 'V' } );

    reset_caches();
    LJ::Comment->new( $author, jtalkid => $comment->jtalkid )->delete;
    my ($res) = request( GET => "$inbox_path/items/$comment_id", key => $key );
    is( $res->code, 410, 'deleted comment is gone' );
    ( undef, $body ) = request( GET => $inbox_path, key => $key );
    is_deeply( [ map { $_->{id} } @{ $body->{items} } ], ["$circle_id"], 'and not listed' );
};

subtest 'paging' => sub {
    enqueue( LJ::Event::AddedToCircle->new( $u, $author, 2 ) ) for 1 .. 29;

    my ( undef, $first ) = request( GET => $inbox_path, key => $key );
    ok( $first->{next_cursor}, 'there is a second page' );

    enqueue( LJ::Event::AddedToCircle->new( $u, $other, 2 ) );
    my ( undef, $second ) =
        request( GET => $inbox_path, key => $key, query => { cursor => $first->{next_cursor} } );
    ok( !$second->{next_cursor}, 'second page is the last' );

    my %seen;
    $seen{ $_->{id} }++ foreach @{ $first->{items} }, @{ $second->{items} };
    is( scalar keys %seen, 30, 'every older item once' );
    ok( !grep( { $_ > 1 } values %seen ), 'no repeats after a new arrival' );
};

done_testing();
