# t/reading-page-order.t
#
# Check reading page boundaries when journal updates and entry times differ.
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

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Test qw(temp_user);
use LJ::Entry;

my $reader   = temp_user();
my @journals = sort { $a->id <=> $b->id } map { temp_user() } 1 .. 3;
my $dbh      = LJ::get_db_writer();
my $time     = time() - 60;

# Scan the journals in reverse ID order, as if the last two journals had
# newer posts that were deleted. Their remaining first posts tie on all
# timestamps and on the journal-local entry ID.
foreach my $i ( 0 .. $#journals ) {
    my $journal = $journals[$i];
    my $id      = $journal->id;
    my $entry   = $journal->t_post_fake_entry();
    my $stamp   = $i == 0 ? $time : $time - 1;
    my $date    = LJ::mysql_time( $stamp, 1 );
    my $reverse = $LJ::EndOfTime - $stamp;
    $journal->do(
        'UPDATE log2 SET eventtime = ?, logtime = ?, revttime = ?, rlogtime = ?
         WHERE journalid = ? AND jitemid = ?',
        undef, $date, $date, $reverse, $reverse, $id, $entry->jitemid
    ) or die $journal->errstr;
    $dbh->do( 'UPDATE userusage SET timeupdate = FROM_UNIXTIME(?) WHERE userid = ?',
        undef, $time + $i, $id )
        or die $dbh->errstr;
    LJ::MemCache::delete( [ $id, "tu:$id" ] );
    LJ::MemCache::delete( [ $id, "log2lt:$id" ] );
    $reader->add_edge( $journal, watch => {} );
}

my @expected = map { $_->id } @journals;
my @all      = $reader->watch_items( itemshow => 3, skip => 0 );
is_deeply( [ map { $_->{ownerid} } @all ], \@expected, 'Journal ID breaks cross-journal ties' );

# S2 asks for one more item than it displays to decide whether to link back.
my @pages;
foreach my $skip ( 0 .. 2 ) {
    my @items = $reader->watch_items( itemshow => 2, skip => $skip );
    push @pages, $items[0]->{ownerid};
}
is_deeply( \@pages, \@expected, 'One-entry pages show each post once, newest first' );

done_testing();
