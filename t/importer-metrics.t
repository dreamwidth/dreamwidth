# t/importer-metrics.t
#
# Tests the importer's backlog gauges (correct counts, a zero for what is empty, and nothing
# at all when a count can't be complete) and that metric labels come from fixed sets.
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
use DBI;
use DW::Test::Importer qw( metrics_of );
use LJ::Test;
use TheSchwartz;
use TheSchwartz::Job;

use DW::Importer::Metrics;
use DW::Importer::Queue;
use DW::Importer::Registry;

my $reg = 'DW::Importer::Registry';

# items of our own, so that the rows counted are only the ones made here
$reg->register_source( name => 'metrictest', kind => 'file' );
$reg->register_item(
    name   => "mt_$_->[0]",
    source => 'metrictest',
    class  => "Test::Metrics::$_->[0]",
    typeid => $_->[1]
) foreach [ busy => 9501 ], [ idle => 9502 ];

sub clear_rows {
    LJ::get_db_writer()->do("DELETE FROM import_items WHERE item IN ('mt_busy', 'mt_idle')");
}
clear_rows();

my @files;

END {
    unlink @files;
    clear_rows();
    $reg->unregister_source('metrictest');
}

# a queue database of its own, as the TheSchwartz configuration for it
sub queue_db {
    my ( $name, $prefix ) = @_;
    my $file = "$LJ::HOME/t-metrics-$name-$$.sqlite";
    unlink $file;
    push @files, $file;

    my $dbh =
        DBI->connect( "dbi:SQLite:dbname=$file", '', '', { RaiseError => 1, PrintError => 0 } );
    open my $fh, '<', "$LJ::HOME/t/data/schema-sqlite.sql" or die $!;
    my $sql = do { local $/; <$fh> };
    $sql =~ s/CREATE TABLE (\w+)/CREATE TABLE $prefix$1/g if $prefix;
    $dbh->do($_) foreach grep { /\S/ } split /;\s*/, $sql;
    $dbh->disconnect;

    return {
        dsn  => "dbi:SQLite:dbname=$file",
        user => '',
        pass => '',
        $prefix ? ( prefix => $prefix ) : ()
    };
}

# jobs given as [ funcname, insert_time ]
sub add_jobs {
    my ( $db, @jobs ) = @_;
    my $client = TheSchwartz->new( databases => [$db] );
    my $dbh    = DBI->connect( $db->{dsn}, '', '', { RaiseError => 1, PrintError => 0 } );
    my $table  = ( $db->{prefix} // '' ) . 'job';
    foreach my $job (@jobs) {
        my $handle = $client->insert( TheSchwartz::Job->new( funcname => $job->[0], arg => {} ) )
            or die 'could not add the job';
        $dbh->do( "UPDATE $table SET insert_time = ? WHERE jobid = ?",
            undef, $job->[1], $handle->jobid );
    }
}

# the gauges for our items from one pass, as metrics_of gives them
sub collect {
    my ( $collector, $client, $now ) = @_;
    no warnings 'redefine';
    local *LJ::theschwartz = sub { return $client };
    return sort grep { /item:mt_/ } metrics_of( sub { $collector->collect( now => $now ) } );
}

my $now = time();

# the queue -------------------------------------------------------------------------------
{
    my @dbs = ( queue_db('one'), queue_db( 'two', 'pfx_' ) );
    add_jobs( $dbs[0], [ 'Test::Metrics::busy', $now - 50 ], [ 'Some::Other', $now - 999 ] );
    add_jobs( $dbs[1], [ 'Test::Metrics::busy', $now - 300 ],
        [ 'Test::Metrics::busy', $now - 10 ] );

    my @sent = collect( DW::Importer::Metrics->new, TheSchwartz->new( databases => \@dbs ), $now );
    is_deeply(
        [ grep { /queue/ } @sent ],
        [
            'dw.importer.queue_jobs=0 item:mt_idle',
            'dw.importer.queue_jobs=3 item:mt_busy',
            'dw.importer.queue_oldest_seconds=0 item:mt_idle',
            'dw.importer.queue_oldest_seconds=300 item:mt_busy',
        ],
        'jobs are counted and aged across every queue database, with zeros for the rest'
    );

    my $down = { dsn => 'dbi:SQLite:dbname=/nonexistent/queue.sqlite', user => '', pass => '' };
    @sent = collect( DW::Importer::Metrics->new,
        TheSchwartz->new( databases => [ $dbs[0], $down ] ), $now );
    is_deeply( [ grep { /queue/ } @sent ],
        [], 'nothing is said about the queue if a database is down' );

    my $broken = queue_db('broken');
    add_jobs( $broken, [ 'Test::Metrics::busy', $now ] );
    DBI->connect( $broken->{dsn}, '', '', { RaiseError => 1 } )->do('DROP TABLE job');
    @sent = collect( DW::Importer::Metrics->new,
        TheSchwartz->new( databases => [ $dbs[0], $broken ] ), $now );
    is_deeply( [ grep { /queue/ } @sent ], [], 'or if one can be reached but not read' );
}

# import items ----------------------------------------------------------------------------
{
    my $dbh    = LJ::get_db_writer();
    my $userid = 0;
    my $row    = sub {
        my ( $item, $status, $age ) = @_;
        $dbh->do(
            'INSERT INTO import_items (userid, item, status, created, last_touch, '
                . 'import_data_id, priority) VALUES (?, ?, ?, ?, ?, 1, 1)',
            undef, ++$userid, $item, $status, $now - $age, $now - $age
        );
    };
    $row->( 'mt_busy', 'init',      10 );
    $row->( 'mt_busy', 'queued',    10 );
    $row->( 'mt_busy', 'queued',    90 * 86400 );
    $row->( 'mt_busy', 'failed',    86400 );
    $row->( 'mt_busy', 'failed',    8 * 86400 );
    $row->( 'mt_busy', 'succeeded', 10 );

    my $client = TheSchwartz->new( databases => [ queue_db('items') ] );
    my @asked;
    no warnings 'redefine';
    local *LJ::get_dbh       = sub { push @asked, [@_]; return $dbh };
    local *LJ::get_db_writer = sub { return $dbh };

    my @sent = collect( DW::Importer::Metrics->new, $client, $now );
    is_deeply( [ grep { /items/ } @sent ], [], 'a database that takes writes is not counted on' );
    is_deeply( \@asked, [ ['slave'] ], 'and only a replica is asked for' );

    local *DW::Importer::Metrics::_is_read_only = sub { 1 };
    my $collector  = DW::Importer::Metrics->new;
    my @unfinished = (
        'dw.importer.items=0 item:mt_busy status:ready',
        'dw.importer.items=0 item:mt_idle status:init',
        'dw.importer.items=0 item:mt_idle status:queued',
        'dw.importer.items=0 item:mt_idle status:ready',
        'dw.importer.items=1 item:mt_busy status:init',
        'dw.importer.items=2 item:mt_busy status:queued',
    );
    my @failed = (
        'dw.importer.items=0 item:mt_idle status:failed_7d',
        'dw.importer.items=1 item:mt_busy status:failed_7d',
    );

    is_deeply(
        [ grep { /items/ } collect( $collector, $client, $now ) ],
        [ sort @unfinished, @failed ],
        'unfinished items and recent failures are counted'
    );
    is_deeply( [ grep { /items/ } collect( $collector, $client, $now + 60 ) ],
        \@unfinished, 'a minute later failures are not counted again' );
    is( scalar( grep { /failed_7d/ } collect( $collector, $client, $now + 900 ) ),
        2, 'but are after fifteen' );

    local *DW::Stats::gauge   = sub { die "stats are broken\n" };
    local *DW::Stats::enabled = sub { 1 };
    local *LJ::theschwartz    = sub { return $client };
    ok( eval { DW::Importer::Metrics->new->collect( now => $now ); 1 },
        'a stats failure does not end a pass' );
}

# nothing is read when nothing would be sent
{
    my $reads = 0;
    no warnings 'redefine';
    local *DW::Stats::enabled            = sub { 0 };
    local *DW::Importer::Queue::all_dbhs = sub { $reads++; return ( 0, 0 ) };
    local *LJ::get_dbh                   = sub { $reads++; return undef };
    DW::Importer::Metrics->new->collect;
    is( $reads, 0, 'no database is asked anything with stats off' );
}

# labels ----------------------------------------------------------------------------------
{
    my @sent = metrics_of(
        sub {
            DW::Importer::Metrics->increment(
                'dw.importer.test',
                1,
                item     => 'someone',
                hostname => 'someone.livejournal.com',
                result   => 'ok someone',
                reason   => 'Password for someone rejected',
                kind     => 'xmlrpc_someone',
                outcome  => 'http_99999',
                status   => 'someone',
                username => 'someone',
            );
        }
    );
    is_deeply(
        \@sent,
        [
                  '+1 dw.importer.test item:unknown hostname:unknown result:unknown reason:other '
                . 'kind:other outcome:error status:unknown'
        ],
        'values outside the fixed sets are replaced, and other labels dropped'
    );
}

done_testing();
