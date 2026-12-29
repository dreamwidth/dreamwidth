# t/export-csv.t
#
# Test journal CSV export of a subject containing a carriage return.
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
use LJ::Test qw( temp_user );
use DW::Controller::Export;

my $u       = temp_user();
my $subject = "first\rsecond";
my $entry   = $u->t_post_fake_entry( subject => $subject, body => 'body' );

my $rows = DW::Controller::Export::_load_buffer(
    $u,
    [ { ritemid => $entry->jitemid } ],
    LJ::get_cluster_reader($u),
    { format => 'csv', encoding => 'utf-8', fields => [qw(subject event)] }
);

is_deeply( $rows, [qq{"$subject",body\n}], 'a bare CR stays inside the quoted subject' );

done_testing();
