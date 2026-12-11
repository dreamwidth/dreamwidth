# t/importer-controller.t
#
# Tests the queue depth the importer page shows, which is read from the
# TheSchwartz job queue.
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
use DBI;
use LJ::Test qw( with_fake_memcache );
use TheSchwartz;
use TheSchwartz::Job;

use DW::Controller::Importer;

my @files;
END { unlink @files }

sub make_queue_db {
    my ( $name, $prefix ) = @_;
    $prefix //= '';
    my $file = "$LJ::HOME/t-controller-queue-$name-$$.sqlite";
    unlink $file;
    push @files, $file;

    my $dbh =
        DBI->connect( "dbi:SQLite:dbname=$file", '', '', { RaiseError => 1, PrintError => 0 } );
    open my $fh, '<', "$LJ::HOME/t/data/schema-sqlite.sql" or die $!;
    my $sql = do { local $/; <$fh> };
    $sql =~ s/\bCREATE TABLE (\w+)/CREATE TABLE ${prefix}$1/g if length $prefix;
    $dbh->do($_) foreach grep { /\S/ } split /;\s*/, $sql;
    $dbh->disconnect;
    return $file;
}

my $queue = 'DW::Controller::Importer';

sub enqueue {
    my ( $funcname, $uniqkey ) = @_;
    my $job = TheSchwartz::Job->new(
        funcname  => $funcname,
        uniqkey   => $uniqkey,
        arg       => {},
        run_after => time() - 60,
    );
    LJ::theschwartz()->insert($job) or die "could not enqueue $funcname";
}

with_fake_memcache {
    is_deeply( DW::Controller::Importer::get_queue(), {}, 'an empty queue has no depths' );

    LJ::MemCache::delete('importer_queue_depth');
    enqueue( 'DW::Worker::ContentImporter::LiveJournal::Entries',  'lj_entries-1' );
    enqueue( 'DW::Worker::ContentImporter::LiveJournal::Entries',  'lj_entries-2' );
    enqueue( 'DW::Worker::ContentImporter::LiveJournal::Comments', 'lj_comments-1' );
    enqueue( 'DW::Worker::SomethingElse',                          'other-1' );

    is_deeply(
        DW::Controller::Importer::get_queue(),
        { entries => 2, comments => 1 },
        'depth is counted per importer worker, ignoring other queues'
    );
};

# when the queue database cannot be reached the page still renders, with no depths
with_fake_memcache {
    no warnings 'redefine';
    local *LJ::theschwartz = sub { return undef };
    my $depth = DW::Controller::Importer::get_queue();
    is( ref $depth,          'HASH', 'an unreachable queue yields a hash, not an error string' );
    is( scalar keys %$depth, 0,      'with no entries' );
};

# prefixed tables (the stock global schema) and empty-prefix tables both report queue depths
with_fake_memcache {
    my $prefixed   = make_queue_db( 'prefixed', 'sch_' );
    my $unprefixed = make_queue_db('unprefixed');

    my $prefixed_spec =
        { dsn => "dbi:SQLite:dbname=$prefixed", user => '', pass => '', prefix => 'sch_' };
    my $unprefixed_spec =
        { dsn => "dbi:SQLite:dbname=$unprefixed", user => '', pass => '', prefix => '' };

    my $prefixed_client   = TheSchwartz->new( databases => [$prefixed_spec] );
    my $unprefixed_client = TheSchwartz->new( databases => [$unprefixed_spec] );
    my $combined_client   = TheSchwartz->new( databases => [ $prefixed_spec, $unprefixed_spec ] );

    $prefixed_client->insert(
        TheSchwartz::Job->new(
            funcname  => 'DW::Worker::ContentImporter::LiveJournal::Entries',
            uniqkey   => 'lj_entries-prefixed-1',
            arg       => {},
            run_after => time() - 60,
        )
    ) or die 'could not enqueue prefixed entries job';
    $unprefixed_client->insert(
        TheSchwartz::Job->new(
            funcname  => 'DW::Worker::ContentImporter::LiveJournal::Comments',
            uniqkey   => 'lj_comments-unprefixed-1',
            arg       => {},
            run_after => time() - 60,
        )
    ) or die 'could not enqueue unprefixed comments job';

    no warnings 'redefine';
    local *LJ::theschwartz = sub { return $combined_client };
    is_deeply(
        DW::Controller::Importer::get_queue(),
        { entries => 1, comments => 1 },
        'get_queue counts due jobs across prefixed and empty-prefix queue databases'
    );
};

done_testing();
