#!/usr/bin/perl
#
# DW::Importer::Metrics
#
# The content importer's metrics: the labels they may carry, and the backlog gauges.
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

package DW::Importer::Metrics;

=head1 NAME

DW::Importer::Metrics - Send the importer's metrics and measure its backlog

=head1 DESCRIPTION

Importer metrics are aggregates only. Every label is sent through here, which replaces a
value that is not one of a fixed set (or, for C<item> and C<hostname>, not in
L<DW::Importer::Registry>), so nothing about a user, an import or a message can become a
label. Sending never dies, and a dry run sends nothing.

=over

=item C<dw.worker.importer.job_completed> (counter: item, result, hostname, reason)

=item C<dw.worker.importer.job_duration_seconds> (timing: item, result, hostname)

How jobs ended, and how long they took. See L<DW::Importer::Job>.

=item C<dw.importer.source_request> (counter: kind, outcome, hostname)

=item C<dw.importer.source_request_seconds> (timing: kind, outcome, hostname)

The importer's attempts at the source site; redirects LWP follows and resends SOAP makes
inside one call are one attempt. Comment exports served from the cache are not requests.

=item C<dw.importer.items_imported> (counter: item, hostname)

Confirmed writes of new entries, comments, icons, tags and trust edges.

=item C<dw.importer.queue_jobs>, C<dw.importer.queue_oldest_seconds> (gauges: item)

=item C<dw.importer.items> (gauge: item, status)

The backlog, measured by C<bin/worker/importer-metrics>.

=back

=cut

use strict;
use warnings;

use Log::Log4perl;

use DW::Importer::Queue;
use DW::Importer::Registry;
use DW::Stats;

my $log = Log::Log4perl->get_logger(__PACKAGE__);

# set (with local) for the length of a dry run
our $DRY_RUN;

my @UNFINISHED_STATUSES   = qw( init ready queued );
my $FAILED_INTERVAL       = 15 * 60;
my $FAILED_WINDOW_SECONDS = 7 * 86400;

my %XMLRPC_KIND = map { $_ => "xmlrpc_$_" }
    qw( consolecommand getchallenge getevents getfriends getusertags sessiongenerate );

my %KIND =
    map { $_ => 1 } values %XMLRPC_KIND, qw( xmlrpc_other comment_meta comment_body page );
my %RESULT = map { $_ => 1 } qw( ok fail temp_fail cancelled decline );
my %REASON = map { $_ => 1 } qw( connect timeout source_error auth db other );
my %STATUS = map { $_ => 1 } @UNFINISHED_STATUSES, 'failed_7d';

my %LABEL = (
    item     => sub { DW::Importer::Registry->item( $_[0] )                ? $_[0] : 'unknown' },
    hostname => sub { DW::Importer::Registry->source_for_hostname( $_[0] ) ? $_[0] : 'unknown' },
    result   => sub { $RESULT{ $_[0] }                                     ? $_[0] : 'unknown' },
    reason   => sub { $REASON{ $_[0] }                                     ? $_[0] : 'other' },
    kind     => sub { $KIND{ $_[0] }                                       ? $_[0] : 'other' },
    status   => sub { $STATUS{ $_[0] }                                     ? $_[0] : 'unknown' },
    outcome  => sub {
        $_[0] =~ /\A(?:ok|timeout|connect_fail|error|http_[1-5][0-9][0-9])\z/ ? $_[0] : 'error';
    },
);

=head1 Sending

=head2 C<< DW::Importer::Metrics->increment( $metric, $count, label => $value, ... ) >>

=head2 C<< DW::Importer::Metrics->timing( $metric, $milliseconds, label => $value, ... ) >>

=head2 C<< DW::Importer::Metrics->gauge( $metric, $level, label => $value, ... ) >>

Like their L<DW::Stats> namesakes, with the labels checked. A label with an unknown name
is dropped.

=cut

sub increment {
    my ( $class, $metric, $count, @labels ) = @_;
    _send( sub { DW::Stats::increment( $metric, $count, _tags(@labels) ) } );
}

sub timing {
    my ( $class, $metric, $milliseconds, @labels ) = @_;
    _send( sub { DW::Stats::timing( $metric, $milliseconds, _tags(@labels) ) } );
}

sub gauge {
    my ( $class, $metric, $level, @labels ) = @_;
    _send( sub { DW::Stats::gauge( $metric, $level, _tags(@labels) ) } );
}

sub _tags {
    my @labels = @_;

    my @tags;
    while ( my ( $name, $value ) = splice( @labels, 0, 2 ) ) {
        push @tags, "$name:" . $LABEL{$name}->( $value // '' ) if $LABEL{$name};
    }
    return \@tags;
}

# $@ is the caller's: it may be about to rethrow it
sub _send {
    my ($code) = @_;
    return if $DRY_RUN;

    local $@;
    eval        { $code->(); 1 }
        or eval { $log->warn("Unable to send an importer metric: $@") };
    return;
}

=head2 C<< DW::Importer::Metrics->xmlrpc_kind( $method ) >>

The C<kind> label of an XML-RPC method, given with or without C<LJ.XMLRPC.>.

=cut

sub xmlrpc_kind {
    my ( $class, $method ) = @_;
    ( my $name = $method // '' ) =~ s/\ALJ\.XMLRPC\.//;
    return $XMLRPC_KIND{$name} || 'xmlrpc_other';
}

=head1 Backlog

=head2 C<< DW::Importer::Metrics->new >>

A collector, which remembers when it last counted failures.

=cut

sub new {
    my ($class) = @_;
    return bless {}, $class;
}

=head2 C<< $collector->collect( now => $epoch ) >>

Sends the backlog gauges, with a zero for every registered item that has nothing. A gauge
that can't be read completely is not sent, so that it never reads as zero:

=over

=item *

C<queue_jobs> and C<queue_oldest_seconds> need every TheSchwartz database;

=item *

C<items> for the unfinished statuses, and every 15 minutes C<failed_7d> (failed in the
last seven days), are counted on a read-only replica or not at all.

=back

Does nothing if stats are not being collected.

=cut

sub collect {
    my ( $self, %opts ) = @_;
    return unless DW::Stats::enabled();
    my $now = $opts{now} // time();

    $self->_try( 'the queue', sub { $self->_collect_queue($now) } );

    my $dbr;
    $self->_try( 'the replica', sub { $dbr = $self->_replica_dbh } );
    return unless $dbr;

    $self->_try( 'unfinished items', sub { $self->_collect_unfinished($dbr) } );

    return if defined $self->{failed_at} && $now - $self->{failed_at} < $FAILED_INTERVAL;
    $self->{failed_at} = $now;
    $self->_try( 'failed items', sub { $self->_collect_failed( $dbr, $now ) } );
    return;
}

sub _try {
    my ( $self, $what, $code ) = @_;
    eval { $code->(); 1 }
        or $log->error("Unable to measure $what: $@");
}

sub _collect_queue {
    my ( $self, $now ) = @_;

    my %item_of_class = map { $_->{class} => $_->{name} } DW::Importer::Registry->items;
    my @classes       = sort keys %item_of_class;

    my ( %count, %oldest, @errors );
    my ( $reached, $configured ) = DW::Importer::Queue->all_dbhs(
        sub {
            my ( $dbh, $prefix ) = @_;

            eval {
                my $funcs = _rows(
                    $dbh,
                    "SELECT funcid, funcname FROM ${prefix}funcmap WHERE funcname IN ("
                        . join( ',', ('?') x @classes ) . ')',
                    @classes
                );
                my %item_of_func = map { $_->[0] => $item_of_class{ $_->[1] } } @$funcs;

                if (%item_of_func) {
                    my @funcids = keys %item_of_func;
                    my $rows    = _rows(
                        $dbh,
                        "SELECT funcid, COUNT(*), MIN(insert_time) FROM ${prefix}job "
                            . 'WHERE funcid IN ('
                            . join( ',', ('?') x @funcids )
                            . ') GROUP BY funcid',
                        @funcids
                    );
                    foreach my $row (@$rows) {
                        my ( $funcid, $jobs, $inserted ) = @$row;
                        my $item = $item_of_func{$funcid};
                        $count{$item} += $jobs;
                        $oldest{$item} = $inserted
                            if defined $inserted
                            && ( !defined $oldest{$item} || $inserted < $oldest{$item} );
                    }
                }
                1;
            } or push @errors, $@;
        }
    );

    die "not every TheSchwartz database could be read: @errors\n"
        if @errors || !$configured || $reached < $configured;

    foreach my $item ( map { $_->{name} } DW::Importer::Registry->items ) {
        my $age = defined $oldest{$item} && $now > $oldest{$item} ? $now - $oldest{$item} : 0;
        $self->gauge( 'dw.importer.queue_jobs', $count{$item} || 0, item => $item );
        $self->gauge( 'dw.importer.queue_oldest_seconds', $age, item => $item );
    }
}

sub _rows {
    my ( $dbh, $sql, @bind ) = @_;
    my $rows = $dbh->selectall_arrayref( $sql, undef, @bind );
    die $dbh->errstr . "\n" if $dbh->err || !$rows;
    return $rows;
}

# never the master: these counts are not worth any load there
sub _replica_dbh {
    my ($self) = @_;

    my $dbr = LJ::get_dbh('slave');
    return $dbr if $dbr && $self->_is_read_only($dbr);

    $log->warn('No read-only replica is available, so import items are not counted');
    return undef;
}

sub _is_read_only {
    my ( $self, $dbh ) = @_;
    my ($read_only) = $dbh->selectrow_array('SELECT @@innodb_read_only');
    return $read_only ? 1 : 0;
}

sub _collect_unfinished {
    my ( $self, $dbr ) = @_;

    my $rows = _rows(
        $dbr,
        'SELECT /*+ MAX_EXECUTION_TIME(5000) */ item, status, COUNT(*) FROM import_items '
            . 'WHERE status IN ('
            . join( ',', ('?') x @UNFINISHED_STATUSES )
            . ') GROUP BY item, status',
        @UNFINISHED_STATUSES
    );
    my %count;
    $count{ $_->[0] }->{ $_->[1] } = $_->[2] foreach @$rows;

    foreach my $item ( map { $_->{name} } DW::Importer::Registry->items ) {
        $self->gauge(
            'dw.importer.items',
            $count{$item}->{$_} || 0,
            item   => $item,
            status => $_
        ) foreach @UNFINISHED_STATUSES;
    }
}

sub _collect_failed {
    my ( $self, $dbr, $now ) = @_;

    my $rows = _rows(
        $dbr,
        'SELECT /*+ MAX_EXECUTION_TIME(5000) */ item, COUNT(*) FROM import_items '
            . "WHERE status = 'failed' AND last_touch >= ? GROUP BY item",
        $now - $FAILED_WINDOW_SECONDS
    );
    my %count = map { $_->[0] => $_->[1] } @$rows;

    $self->gauge(
        'dw.importer.items',
        $count{$_} || 0,
        item   => $_,
        status => 'failed_7d'
    ) foreach map { $_->{name} } DW::Importer::Registry->items;
}

=head1 AUTHORS

=over

=item Mark Smith <mark@dreamwidth.org>

=back

=head1 COPYRIGHT AND LICENSE

Copyright (c) 2026 by Dreamwidth Studios, LLC.

This program is free software; you may redistribute it and/or modify it under
the same terms as Perl itself. For a copy of the license, please reference
'perldoc perlartistic' or 'perldoc perlgpl'.

=cut

1;
