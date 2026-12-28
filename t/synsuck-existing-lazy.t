# t/synsuck-existing-lazy.t
#
# Test that a SynSuck feed check only reads the journal's existing syn_id
# entries when it has an item to post, and still edits changed items in place
# instead of posting them again.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use Test::More tests => 30;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use HTTP::Response;
use LJ::SynSuck;
use LJ::Test qw(temp_feed);

# count the statements that reach the database (selectrow_array and friends
# go through prepare; do without bind values does not)
my ( @sql, @posts );
{
    no warnings 'redefine';

    # record what each check asks the protocol to do, by syn_id
    my $do_request = \&LJ::Protocol::do_request;
    *LJ::Protocol::do_request = sub {
        my ( $cmd, $req ) = @_;
        push @posts, "$cmd " . ( $req->{props}->{syn_id} // $req->{props}->{syn_link} );
        return $do_request->(@_);
    };

    foreach my $m (qw(prepare do)) {
        my $orig = \&{"DBI::db::$m"};
        no strict 'refs';
        *{"DBI::db::$m"} = sub { push @sql, $_[1]; goto &$orig };
    }
}

# item dates are fixed for the whole test so unchanged items digest the same
my $now = time();

sub rss_item {
    my ( $guid, $text, $age, $link ) = @_;
    my $date = LJ::time_to_http( $now - $age );
    $link //= "http://example.com/$guid";
    return
          "<item><title>Item $guid</title><link>$link</link>"
        . "<guid isPermaLink=\"false\">$guid</guid><pubDate>$date</pubDate>"
        . "<description>$text</description></item>";
}

sub rss {
    return
          q{<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel>}
        . q{<title>Fixture feed</title><link>http://example.com/</link>}
        . q{<description>Fixture</description>}
        . join( '', @_ )
        . q{</channel></rss>};
}

sub process_feed {
    my ( $feed, $body ) = @_;

    # each check runs in its own request, as it does in the worker
    LJ::start_request();
    my $urow = LJ::get_db_writer()->selectrow_hashref(
        "SELECT u.user, s.userid, s.synurl, s.lastmod, s.etag, s.numreaders, s.checknext "
            . "FROM user u, syndicated s WHERE u.userid=s.userid AND s.userid=?",
        undef, $feed->id
    );
    my $res = HTTP::Response->new(200);
    $res->header( 'Content-Type' => 'application/rss+xml' );

    @sql   = ();
    @posts = ();
    return LJ::SynSuck::process_content( $urow, [ $res, $body ] );
}

# Return the number of times the check read existing syn_id/syn_link entries.
sub check {
    ok( process_feed(@_), "feed processed" );
    return scalar grep { /\bFROM logprop2 WHERE journalid=\? AND propid=\?/ } @sql;
}

# syn_id => [ event text, ... ] for every entry in the feed's journal
sub entries {
    my ($feed) = @_;
    LJ::start_request();    # don't read entry text cached before the last check
    my $p    = LJ::get_prop( "log", "syn_id" );
    my $rows = $feed->selectall_arrayref(
        "SELECT jitemid, value FROM logprop2 WHERE journalid=? AND propid=?",
        undef, $feed->id, $p->{id} );
    my %got;
    foreach my $row (@$rows) {
        my $entry = LJ::Entry->new( $feed, jitemid => $row->[0] );
        my ($text) = $entry->event_raw =~ m!</p>(.*?)<p!;
        push @{ $got{ $row->[1] } }, $text;
    }
    return \%got;
}

sub synitems {
    my ($feed) = @_;
    return LJ::get_db_writer()
        ->selectrow_array( "SELECT COUNT(*) FROM synitem WHERE userid=?", undef, $feed->id );
}

my $feed = temp_feed();
my $day  = 86400;

note("first check: three new items and one too old to post");
{
    my $body = rss(
        rss_item( 'a',   'alpha',   3 * 3600 ),
        rss_item( 'b',   'bravo',   2 * 3600 ),
        rss_item( 'c',   'charlie', 3600 ),
        rss_item( 'old', 'stale',   30 * $day ),
    );
    is( check( $feed, $body ), 1, "existing entries read once" );
    is_deeply( \@posts, [ 'postevent a', 'postevent b', 'postevent c' ], "three posts" );
    is_deeply(
        entries($feed),
        { a => ['alpha'], b => ['bravo'], c => ['charlie'] },
        "new items posted, old item skipped"
    );

    is( check( $feed, $body ), 0, "existing entries not read when nothing is new" );
    is_deeply( \@posts, [], "nothing posted or edited on the repeat" );
}

note("second check: items already seen, one changed, one new");
{
    my $body = rss(
        rss_item( 'a', 'alpha', 3 * 3600 ),
        rss_item( 'b',   'bravo, revised', 2 * 3600, 'http://example.com/b-moved' ),
        rss_item( 'c',   'charlie',        3600 ),
        rss_item( 'd',   'delta',          600 ),
        rss_item( 'old', 'stale',          30 * $day ),
    );
    is( check( $feed, $body ), 1, "existing entries read once for two new items" );
    is_deeply( \@posts, [ 'editevent b', 'postevent d' ], "changed item edited, new item posted" );
    is_deeply(
        entries($feed),
        { a => ['alpha'], b => ['bravo, revised'], c => ['charlie'], d => ['delta'] },
        "changed item edited in place rather than posted again"
    );

    is( check( $feed, $body ), 0, "existing entries not read when nothing is new" );
    is_deeply( \@posts, [], "nothing posted or edited on the repeat" );
}

note("a new item too old to post is recorded, so the existing entries are read first");
{
    my $body = rss( rss_item( 'a', 'alpha', 3 * 3600 ), rss_item( 'older', 'stale', 20 * $day ) );
    is( check( $feed, $body ), 1, "existing entries read for an item not in synitem" );
    is_deeply( \@posts, [], "nothing posted" );
}

note("a failed read of the existing entries does not lose the item");
{
    my $body = rss( rss_item( 'e', 'echo', 300 ) );
    {
        # the read fails without dying, as cluster handles don't raise errors
        no warnings 'redefine';
        my $orig = \&DBI::db::prepare;
        local *DBI::db::prepare = sub {
            my ( $dbh, $sql, @rest ) = @_;
            $sql =~ s/FROM logprop2 (WHERE journalid=\? AND propid=\?)/FROM no_such_table $1/;
            return $orig->( $dbh, $sql, @rest );
        };
        local $SIG{__WARN__} = sub { };
        ok( !eval { check( $feed, $body ); 1 }, "the check fails" );
    }
    check( $feed, $body );
    is_deeply( \@posts, ['postevent e'], "and the item is posted when it is retried" );
}

note("feed without guids matches entries by link");
{
    my $item = sub {
        my ( $n, $text ) = @_;
        my $date = LJ::time_to_http( $now - 3600 * $n );
        return "<item><title>Item $n</title><link>http://example.com/l$n</link>"
            . "<pubDate>$date</pubDate><description>$text</description></item>";
    };
    my $linkfeed = temp_feed();
    check( $linkfeed, rss( $item->( 2, 'two' ), $item->( 1, 'one' ) ) );
    is( check( $linkfeed, rss( $item->( 2, 'two' ), $item->( 1, 'one' ) ) ),
        0, "existing entries not read when nothing is new" );
    is( check( $linkfeed, rss( $item->( 2, 'two' ), $item->( 1, 'one, revised' ) ) ),
        1, "existing entries read for a changed item" );
    is_deeply( \@posts, ['editevent http://example.com/l1'], "changed item edited by link" );
}

note("retrying the same feed after a temporary posting failure");
{
    my $journal = temp_feed();
    my $body    = rss(
        rss_item( 'saved',    'one',   300 ),
        rss_item( 'retry',    'two',   200 ),
        rss_item( 'rejected', 'three', 100 ),
        rss_item( 'unclear',  'four',  50 ),
    );
    {
        no warnings 'redefine';
        my $do_request = \&LJ::Protocol::do_request;
        local *LJ::Protocol::do_request = sub {
            my ( $cmd, $req, $err ) = @_;
            my $id = $req->{props}->{syn_id};
            return LJ::Protocol::fail( $err, 503 ) if $id eq 'retry';       # lock unavailable
            return LJ::Protocol::fail( $err, 409 ) if $id eq 'rejected';    # post too large
            return LJ::Protocol::fail( $err, 501, 'logtext' ) if $id eq 'unclear';
            return $do_request->(@_);
        };
        ok( !process_feed( $journal, $body ), "first check reports a posting error" );
    }
    check( $journal, $body );
    is_deeply( \@posts, ['postevent retry'], "only the lock failure is retried" );
    is_deeply(
        entries($journal),
        { saved => ['one'], retry => ['two'] },
        "the retry recovers the missing entry without duplicating its neighbor"
    );
}
