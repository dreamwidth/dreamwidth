#!/usr/bin/perl
#
# DW::Logic::Importer
#
# This module provides logic for various importer front-end functions.
#
# Authors:
#      Janine Smith <janine@netrophic.com>
#
# Copyright (c) 2009 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

package DW::Logic::Importer;

use strict;
use Digest::MD5 qw/ md5_hex /;
use DW::Importer::Registry;
use DW::Pay;
use Storable;

# runs per page of an account's import history
use constant IMPORTS_PER_PAGE => 10;

=head1 API

=head2 C<<DW::Logic::Importer->get_import_data( $u, id1, [ id2, id3 ] )>>

Get import data for this user for all provided import ids

=cut

sub get_import_data {
    my ( $class, $u, @ids ) = @_;

    return [] unless @ids;

    my $dbh = LJ::get_db_writer()
        or die "No database.";

    my $qs = join ",", map { "?" } @ids;

    # FIXME: memcache this
    my $imports = $dbh->selectall_arrayref(
"SELECT import_data_id, hostname, username, usejournal, password_md5, options FROM import_data WHERE userid = ? AND import_data_id IN ( $qs ) "
            . "ORDER BY import_data_id ASC",
        undef, $u->id, @ids
    );

    foreach my $import ( @{ $imports || [] } ) {
        $import->[5] = Storable::thaw( $import->[5] ) || {}
            if $import->[5];
    }

    return $imports;
}

=head2 C<<DW::Logic::Importer->get_import_data_for_user>>

Get the latest import data for this user

=cut

sub get_import_data_for_user {
    my ( $class, $u ) = @_;

    my $dbh = LJ::get_db_writer()
        or die "No database.";

    # load up their most recent (active) import
    # FIXME: memcache this
    my $imports = $dbh->selectall_arrayref(
'SELECT import_data_id, hostname, username, usejournal, password_md5, options FROM import_data WHERE userid = ? '
            . 'ORDER BY import_data_id DESC LIMIT 1',
        undef, $u->id
    );

    $imports->[0]->[5] = Storable::thaw( $imports->[0]->[5] ) || {}
        if $imports && $imports->[0] && $imports->[0]->[5];

    return $imports;
}

=head2 C<<DW::Logic::Importer->get_import_items( $u, id1, [ id2, id3... ] )>>

Get import items for this user for all provided import ids.

=cut

sub get_import_items {
    my ( $class, $u, @importids ) = @_;

    return {} unless @importids;

    my $dbh = LJ::get_db_writer()
        or die "No database.";

    my $qs = join ",", map { "?" } @importids;

    my $import_items = $dbh->selectall_arrayref(
"SELECT import_data_id, item, status, created, last_touch FROM import_items WHERE userid = ? AND import_data_id IN ( $qs )",
        undef, $u->id, @importids
    );

    my %ret;
    foreach my $import_item (@$import_items) {
        my ( $id, $item, $status, $created, $last_touch ) = @$import_item;
        $ret{$id}->{$item} = {
            status     => $status,
            created    => $created,
            last_touch => $last_touch,
        };
    }

    return \%ret;
}

=head2 C<<DW::Logic::Importer->get_import_id_page( $u, [ focus => $id, before => $id, after => $id ] )>>

One page of the ids of this user's imports that have items, newest first. At most one cursor
is used, the first of these that is a whole number:

=over

=item focus - the page that starts at this import

=item before - the imports older than this id

=item after - the imports newer than this id, nearest to it

=back

With no usable cursor, when there is nothing older than C<before>, or when C<after> has no
more than a page above it, this is the newest page.

Returns a hashref: C<ids>; C<newer> and C<older>, whether there are imports beyond that end
of the page; and C<missing>, the C<focus> id if the user has no such import (C<ids> is then
the newest page).

=cut

sub get_import_id_page {
    my ( $class, $u, %args ) = @_;

    my $dbh = LJ::get_db_writer()
        or die "No database.";

    # one id more than a page holds, to tell whether there is anything past it
    my $select = sub {
        my ( $order, $where, @bind ) = @_;
        my $ids = $dbh->selectcol_arrayref(
            "SELECT DISTINCT import_data_id FROM import_items WHERE userid = ? $where "
                . "ORDER BY import_data_id $order LIMIT "
                . ( IMPORTS_PER_PAGE + 1 ),
            undef, $u->id, @bind
        );
        die $dbh->errstr . "\n" if $dbh->err;
        return @$ids;
    };
    my $exists = sub {
        my ( $comparison, $id ) = @_;
        my $found = $dbh->selectrow_array(
            "SELECT 1 FROM import_items WHERE userid = ? AND import_data_id $comparison ? LIMIT 1",
            undef, $u->id, $id
        );
        die $dbh->errstr . "\n" if $dbh->err;
        return $found ? 1 : 0;
    };

    my ($cursor) = grep { ( $args{$_} // '' ) =~ /\A[0-9]+\z/ } qw( focus before after );
    $cursor //= '';
    my $at = $args{$cursor};

    my @ids;
    my %page = ( newer => 0, older => 0, missing => undef );

    if ( $cursor eq 'focus' ) {
        @ids = $select->( 'DESC', 'AND import_data_id <= ?', $at );
        if ( @ids && $ids[0] == $at ) {
            $page{newer} = $exists->( '>', $at );
        }
        else {
            $page{missing} = $at;
            @ids = ();
        }
    }
    elsif ( $cursor eq 'before' ) {
        @ids = $select->( 'DESC', 'AND import_data_id < ?', $at );
        $page{newer} = $exists->( '>', $ids[0] ) if @ids;
    }
    elsif ( $cursor eq 'after' ) {
        my @above = $select->( 'ASC', 'AND import_data_id > ?', $at );
        if ( @above > IMPORTS_PER_PAGE ) {
            pop @above;
            @ids = reverse @above;
            $page{newer} = 1;
            $page{older} = $exists->( '<', $ids[-1] );
        }
    }

    @ids = $select->( 'DESC', '' ) unless @ids;

    if ( @ids > IMPORTS_PER_PAGE ) {
        pop @ids;
        $page{older} = 1;
    }

    return { %page, ids => \@ids };
}

=head2 C<<DW::Logic::Importer->get_import_items_for_user( $u, id1, [ id2, id3... ] )>>

Get latest import item for this user. Includes import data.

=cut

sub get_import_items_for_user {
    my ( $class, $u ) = @_;

    my $imports = DW::Logic::Importer->get_import_data_for_user($u);
    my %items;

    my $has_items = 0;
    foreach my $import (@$imports) {
        my ( $importid, $host, $username, $usejournal, $password ) = @$import;
        $items{$importid} = {
            host       => $host,
            user       => $username,
            pw         => $password,
            usejournal => $usejournal,
            items      => DW::Logic::Importer->get_import_items( $u, $importid )->{$importid},
        };

        $has_items = 1 if scalar keys %{ $items{$importid}->{items} };
    }

    return $has_items ? \%items : {};
}

=head2 C<<DW::Logic::Importer->allowed_sources>>

The sites a user can currently import from, as hashrefs with C<name>, C<url> (the
hostname) and C<display_name>, plus the C<source> they belong to.

=cut

sub allowed_sources {
    my $class = shift;

    return map {
        { %$_, url => $_->{hostname} }
    } DW::Importer::Registry->enabled_sites;
}

sub set_import_data_for_user {
    my ( $class, $u, %opts ) = @_;

    my $hn = $opts{hostname};
    my $un = $opts{username};
    my $pw = $opts{password};
    my $uj = $opts{usejournal};

    return "Did not pass hostname, username, and password."
        unless $hn && $un && $pw;

    my %allowed = map { $_->{url} => 1 } $class->allowed_sources;
    return "Hostname '$hn' is not an allowed import source."
        unless $allowed{$hn};

    my $dbh = LJ::get_db_writer()
        or return "Unable to connect to database.";

    my $id = LJ::alloc_user_counter( $u, "I" ) or return "Can't get id for import data.";
    $dbh->do(
"INSERT INTO import_data (userid, import_data_id, hostname, username, usejournal, password_md5) VALUES (?, ?, ?, ?, ?, ?)",
        undef, $u->id, $id, $hn, $un, $uj, md5_hex($pw)
    );
    return $dbh->errstr if $dbh->err;

    # this is a hack, but we use it until we get a better frontend.  we abort all
    # existing import jobs if they schedule a new one.  this won't actually stop any
    # TheSchwartz jobs that are in progress, of course, but that should be okay
    $dbh->do(
        q{UPDATE import_items SET status = 'aborted'
          WHERE userid = ? AND status IN ('init', 'ready', 'queued')},
        undef, $u->id
    );

    return undef;
}

sub set_import_data_options_for_user {
    my ( $class, $u, %opts ) = @_;

    my $id = delete $opts{import_data_id};
    return unless %opts;

    my $data = Storable::nfreeze( \%opts );

    my $dbh = LJ::get_db_writer()
        or return "Unable to connect to database.";

    $dbh->do( "UPDATE import_data SET options = ? WHERE userid = ? AND import_data_id = ?",
        undef, $data, $u->id, $id );

    return $dbh->errstr if $dbh->err;

    return undef;
}

sub set_import_items_for_user {
    my ( $class, $u, %opts ) = @_;

    my $item = $opts{item};
    my $id   = $opts{id} + 0;

    return "Did not pass item and id."
        unless ref $item eq 'ARRAY' && $id > 0;

    my $dbh = LJ::get_db_writer()
        or return "Unable to connect to database.";

    # paid accounts get higher priority than free ones
    my $account_type = DW::Pay::get_account_type($u);
    my $priority     = 100;
    if ( $account_type eq "seed" || $account_type eq "premium" ) {
        $priority = 400;
    }
    elsif ( $account_type eq 'paid' ) {
        $priority = 300;
    }

    $dbh->do(
"INSERT INTO import_items (userid, item, status, created, last_touch, import_data_id, priority) "
            . "VALUES (?, ?, ?, UNIX_TIMESTAMP(), 0, ?, ?)",
        undef, $u->id, $item->[0], $item->[1], $id, $priority
    );
    return $dbh->errstr if $dbh->err;

    return "";
}

1;
