# t/synsuck-master-selects.t
#
# Test that a SynSuck job does not read the failcount from syndicated when the
# check resets it anyway (304 not modified), and that failures still escalate
# from the failcount stored when they happen.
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

# serve a local fixture instead of fetching over the network
my ( $status, $body ) = ( 200, '' );
my $during_fetch;    # runs while the fake request is in flight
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
        $during_fetch->() if $during_fetch;
        $res->content($body) if $status == 200;
        return $res;
    }
}

# count the statements that reach the database (selectrow_array and friends
# go through prepare; do without bind values does not)
my ( @sql, @posts );
{
    no warnings 'redefine';
    *LJ::get_useragent = sub { FakeUA->new };

    foreach my $m (qw(prepare do)) {
        my $orig = \&{"DBI::db::$m"};
        no strict 'refs';
        *{"DBI::db::$m"} = sub { push @sql, $_[1]; goto &$orig };
    }

    # record what each check asks the protocol to do, by syn_id
    my $do_request = \&LJ::Protocol::do_request;
    *LJ::Protocol::do_request = sub {
        my ( $cmd, $req ) = @_;
        push @posts, "$cmd $req->{props}->{syn_id}";
        return $do_request->(@_);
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
# the task. Returns the number of SELECTs on syndicated during the job.
sub run_job {
    my ($feed) = @_;

    LJ::start_request();
    @sql   = ();
    @posts = ();
    my $rv = DW::Task::SynSuck->new( { userid => $feed->id } )->work;
    is( $rv, DW::Task::COMPLETED, "job completed" );
    return scalar grep { /^\s*SELECT\b.*\bsyndicated\b/si } @sql;
}

sub row {
    my ($feed) = @_;
    return LJ::get_db_writer()
        ->selectrow_hashref( "SELECT laststatus, failcount FROM syndicated WHERE userid=?",
        undef, $feed->id );
}

sub set_failcount {
    my ( $feed, $n ) = @_;
    LJ::get_db_writer()
        ->do( "UPDATE syndicated SET failcount=? WHERE userid=?", undef, $n, $feed->id );
}

my $feed = temp_feed();
my $day  = 86400;

note("success: new items");
{
    set_failcount( $feed, 2 );
    $body = rss(
        rss_item( 'a',   'alpha', 2 * 3600 ),
        rss_item( 'b',   'bravo', 3600 ),
        rss_item( 'old', 'stale', 30 * $day ),
    );
    is( run_job($feed), 2, "two syndicated SELECTs: the job's row and checknext" );
    is_deeply( \@posts, [ 'postevent a', 'postevent b' ], "new items posted, old item skipped" );
    is_deeply( row($feed), { laststatus => 'ok', failcount => 0 }, "status ok, failcount reset" );
}

note("success: seen, changed and new items");
{
    $body = rss(
        rss_item( 'a',   'alpha',          2 * 3600 ),
        rss_item( 'b',   'bravo, revised', 3600 ),
        rss_item( 'c',   'charlie',        600 ),
        rss_item( 'old', 'stale',          30 * $day ),
    );
    is( run_job($feed), 2, "two syndicated SELECTs" );
    is_deeply( \@posts, [ 'editevent b', 'postevent c' ], "changed item edited, new item posted" );
    is_deeply( row($feed), { laststatus => 'ok', failcount => 0 }, "status ok" );

    is( run_job($feed), 2, "two syndicated SELECTs with nothing new" );
    is_deeply( \@posts, [], "nothing posted" );
    is_deeply( row($feed), { laststatus => 'nonew', failcount => 0 }, "status nonew" );
}

note("not modified resets failcount without reading it");
{
    $status = 304;
    set_failcount( $feed, 3 );
    is( run_job($feed), 2, "two syndicated SELECTs: no failcount read" );
    is_deeply( \@posts, [], "nothing posted" );
    is_deeply(
        row($feed),
        { laststatus => 'notmodified', failcount => 0 },
        "status notmodified, failcount reset"
    );
}

note("HTTP error escalates from the failcount stored when it fails");
{
    # failcount is reset (e.g. by a synurl edit) while the fetch is in flight
    $status = 500;
    set_failcount( $feed, 3 );
    $during_fetch = sub { set_failcount( $feed, 0 ) };
    is( run_job($feed), 3, "three syndicated SELECTs: the job's row, checknext and failcount" );
    is_deeply( row($feed), { laststatus => 'parseerror', failcount => 1 }, "failcount escalated" );
    $during_fetch = undef;
    set_failcount( $feed, 4 );
}

note("parse error escalates from the stored failcount");
{
    $status = 200;
    $body   = '<rss version="2.0"><channel><title>broken</channel></rss>';
    is( run_job($feed), 3, "three syndicated SELECTs: the job's row, checknext and failcount" );
    is_deeply( row($feed), { laststatus => 'parseerror', failcount => 5 }, "failcount escalated" );
}

