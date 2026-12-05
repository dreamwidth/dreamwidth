#!/usr/bin/perl
#
# t/faq-faquses-batch.t
#
# The FAQ browse page records which FAQs a logged-in viewer has seen in
# faquses. Check that a category view records every FAQ shown with one
# write, and that single FAQ and logged-out views record as before.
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
BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user);
use DW::Request;
use DW::Request::Standard;
use DW::Controller::Support::Faq;
use HTTP::Request;

my $dbh = LJ::get_db_writer() or die 'No test database';
my $cat = 'tperf' . LJ::rand_chars(10);
my @faqids;

END {
    if ($dbh) {
        $dbh->do( 'DELETE FROM faquses WHERE faqid = ?', undef, $_ ) foreach @faqids;
        $dbh->do( 'DELETE FROM faq WHERE faqid = ?',     undef, $_ ) foreach @faqids;
        $dbh->do( 'DELETE FROM faqcat WHERE faqcat = ?', undef, $cat );
    }
}

$dbh->do( 'INSERT INTO faqcat (faqcat, faqcatname, catorder) VALUES (?, ?, 999)',
    undef, $cat, 'Test category' );
die $dbh->errstr if $dbh->err;
foreach my $n ( 1 .. 3 ) {
    $dbh->do(
        'INSERT INTO faq (question, answer, sortorder, faqcat, lastmodtime) '
            . 'VALUES (?, ?, ?, ?, NOW())',
        undef, "Question $n?", "Answer $n.", $n, $cat
    );
    die $dbh->errstr if $dbh->err;
    push @faqids, $dbh->{mysql_insertid};
}

# count statements run that write to faquses
my $writes = 0;
{
    no warnings 'redefine';
    my $writes_faquses = qr/^\s*(?:REPLACE|INSERT)\b.*\bfaquses\b/is;
    my $do             = \&DBI::db::do;
    my $execute        = \&DBI::st::execute;
    *DBI::db::do = sub {
        $writes++ if $_[1] =~ $writes_faquses;
        goto &$do;
    };
    *DBI::st::execute = sub {
        $writes++ if $_[0]->{Statement} =~ $writes_faquses;
        goto &$execute;
    };
}

# browse the FAQ page as $u (or logged out); returns the faquses writes
sub browse {
    my ( $u, $query ) = @_;
    LJ::start_request();
    DW::Request->reset;
    DW::Request::Standard->new(
        HTTP::Request->new( GET => "https://www.example.org/support/faqbrowse?$query" ) );
    $u ? LJ::set_remote($u) : LJ::set_remote(undef);
    $writes = 0;
    DW::Controller::Support::Faq::faqbrowse_handler();
    return $writes;
}

sub seen {
    my ($u) = @_;
    my $in = join ', ', ('?') x @faqids;
    return $dbh->selectcol_arrayref(
        "SELECT faqid FROM faquses WHERE userid = ? AND faqid IN ($in) ORDER BY faqid",
        undef, $u->id, @faqids );
}

subtest 'category view' => sub {
    my $u = temp_user();
    is( browse( $u, "faqcat=$cat" ), 1, 'three FAQs shown, one faquses write' );
    is_deeply( seen($u), \@faqids, 'every FAQ shown is recorded for the viewer' );

    $dbh->do( 'UPDATE faquses SET dateview = ? WHERE userid = ?',
        undef, '2020-01-01 00:00:00', $u->id );
    browse( $u, "faqcat=$cat&view=full" );
    my $old =
        $dbh->selectrow_array( 'SELECT COUNT(*) FROM faquses WHERE userid = ? AND dateview < ?',
        undef, $u->id, '2021-01-01' );
    is( $old, 0, 'a second view refreshes the view time of every FAQ' );
    is_deeply( seen($u), \@faqids, 'without adding rows' );
};

subtest 'single FAQ' => sub {
    my $u = temp_user();
    is( browse( $u, "faqid=$faqids[1]" ), 1, 'one faquses write' );
    is_deeply( seen($u), [ $faqids[1] ], 'only that FAQ is recorded' );
};

subtest 'logged out' => sub {
    is( browse( undef, "faqcat=$cat" ), 0, 'nothing is recorded' );
};

subtest 'faquses disabled' => sub {
    local $LJ::DISABLED{faquses} = 1;
    my $u = temp_user();
    is( browse( $u, "faqcat=$cat" ), 0, 'nothing is written' );
    is_deeply( seen($u), [], 'nothing is recorded' );
};

done_testing;
