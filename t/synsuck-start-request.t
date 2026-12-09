# t/synsuck-start-request.t
#
# Test that a SynSuck job keeps the request scope DW::TaskQueue gives it: the
# feed user and the global master handle loaded at the start of the job are
# reused for the whole feed check, and the check still posts, edits and skips
# the same entries.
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

use Test::More tests => 22;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use HTTP::Response;
use DW::Task::SynSuck;
use LJ::Test qw(temp_feed);

# _T_CONFIG has no memcache servers; use the in-process fake so user loads
# reach memcache and can be counted
@LJ::MEMCACHE_SERVERS = ("fake");
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

# serve a local fixture instead of fetching over the network
my ( $status, $body ) = ( 200, '' );
{

    package FakeUA;
    sub new { bless {}, shift }
    sub agent       { }
    sub ssl_opts    { }
    sub add_handler { }

    sub request {
        my ( $self, $req ) = @_;
        my $res = HTTP::Response->new($status);
        $res->header( 'Content-Type' => 'application/rss+xml' );
        $res->request($req);
        $res->content($body) if $status == 200;
        return $res;
    }
}

my ( @gets, @validated, @posts );
{
    no warnings 'redefine';
    *LJ::get_useragent = sub { FakeUA->new };

    # record what each check asks the protocol to do, by syn_id
    my $do_request = \&LJ::Protocol::do_request;
    *LJ::Protocol::do_request = sub {
        my ( $cmd, $req ) = @_;
        push @posts, "$cmd $req->{props}->{syn_id}";
        return $do_request->(@_);
    };

    my $get   = \&LJ::Test::FakeMemCache::get;
    my $multi = \&LJ::Test::FakeMemCache::get_multi;
    *LJ::Test::FakeMemCache::get = sub {
        push @gets, LJ::Test::FakeMemCache::_key( $_[1] );
        return $get->(@_);
    };
    *LJ::Test::FakeMemCache::get_multi = sub {
        my $self = shift;
        push @gets, map { LJ::Test::FakeMemCache::_key($_) } @_;
        return $multi->( $self, @_ );
    };

    my $bad = \&DBI::Role::connection_bad;
    *DBI::Role::connection_bad = sub {
        push @validated, $_[0];
        return $bad->(@_);
    };
}

# item dates are fixed for the whole test so unchanged items digest the same
my $now = time();

sub rss_item {
    my ( $guid, $text, $age ) = @_;
    my $date = LJ::time_to_http( $now - $age );
    return
          "<item><title>Item $guid</title><link>http://example.com/$guid</link>"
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

# Runs one feed check the way DW::TaskQueue does: a fresh request scope, then
# the task. Returns the feed user's memcache keys read and the number of times
# the global master handle was validated during the job.
sub run_job {
    my ($feed) = @_;

    LJ::start_request();
    @gets      = ();
    @validated = ();
    @posts     = ();
    my $rv = DW::Task::SynSuck->new( { userid => $feed->id } )->work;
    is( $rv, DW::Task::COMPLETED, "job completed" );

    my $master = LJ::get_db_writer();
    my ( $id, $user ) = ( $feed->id, $feed->user );
    my @user_gets   = grep { $_ eq "userid:$id" || $_ eq "uidof:$user" } @gets;
    my $master_vals = grep { $_ == $master } @validated;
    return ( \@user_gets, $master_vals );
}

# syn_id => event text for every entry in the feed's journal
sub entries {
    my ($feed) = @_;
    my $p    = LJ::get_prop( "log", "syn_id" );
    my $rows = $feed->selectall_arrayref(
        "SELECT jitemid, value FROM logprop2 WHERE journalid=? AND propid=?",
        undef, $feed->id, $p->{id} );
    my %got;
    foreach my $row (@$rows) {
        my $entry = LJ::Entry->new( $feed, jitemid => $row->[0] );
        ( $got{ $row->[1] } ) = $entry->event_raw =~ m!</p>(.*?)<p!;
    }
    return \%got;
}

sub laststatus {
    my ($feed) = @_;
    return LJ::get_db_writer()
        ->selectrow_array( "SELECT laststatus FROM syndicated WHERE userid=?", undef, $feed->id );
}

my $feed = temp_feed();
my $day  = 86400;

note("first check: three new items and one too old to post");
{
    $body = rss(
        rss_item( 'a',   'alpha',   3 * 3600 ),
        rss_item( 'b',   'bravo',   2 * 3600 ),
        rss_item( 'c',   'charlie', 3600 ),
        rss_item( 'old', 'stale',   30 * $day ),
    );
    my ( $user_gets, $master_vals ) = run_job($feed);

    is_deeply(
        entries($feed),
        { a => 'alpha', b => 'bravo', c => 'charlie' },
        "new items posted, old item skipped"
    );
    is_deeply( \@posts, [ 'postevent a', 'postevent b', 'postevent c' ], "three posts" );
    is( laststatus($feed),  'ok', "status ok" );
    is( scalar @$user_gets, 1,    "feed user read from memcache once (@$user_gets)" );
    is( $master_vals,       1,    "global master validated once per job" );
}

note("second check: items already seen, one changed, one new");
{
    $body = rss(
        rss_item( 'a',   'alpha',          3 * 3600 ),
        rss_item( 'b',   'bravo, revised', 2 * 3600 ),
        rss_item( 'c',   'charlie',        3600 ),
        rss_item( 'd',   'delta',          600 ),
        rss_item( 'old', 'stale',          30 * $day ),
    );
    my ( $user_gets, $master_vals ) = run_job($feed);

    is_deeply(
        entries($feed),
        { a => 'alpha', b => 'bravo, revised', c => 'charlie', d => 'delta' },
        "changed item edited in place, new item posted, seen items left alone"
    );
    is_deeply( \@posts, [ 'editevent b', 'postevent d' ], "one edit, one post" );
    is( laststatus($feed),  'ok', "status ok" );
    is( scalar @$user_gets, 1,    "feed user read from memcache once (@$user_gets)" );
    is( $master_vals,       1,    "global master validated once per job" );
}

note("third check: nothing new");
{
    my ( $user_gets, $master_vals ) = run_job($feed);
    is( scalar keys %{ entries($feed) }, 4, "no entries added" );
    is_deeply( \@posts, [], "nothing posted or edited" );
    is( laststatus($feed),  'nonew', "status nonew" );
    is( scalar @$user_gets, 1,       "feed user read from memcache once" );
}

note("fourth check: not modified");
{
    $status = 304;
    my ( $user_gets, $master_vals ) = run_job($feed);
    is_deeply( \@posts, [], "nothing posted or edited" );
    is( laststatus($feed),  'notmodified', "status notmodified" );
    is( scalar @$user_gets, 1,             "feed user read from memcache once (@$user_gets)" );
    is( $master_vals,       1,             "global master validated once per job" );
}
