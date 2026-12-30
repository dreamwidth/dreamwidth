#!/usr/bin/perl
# t/tags-merge.t
#
# Test merging into an existing tag by its canonical name.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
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

use LJ::Test qw(temp_user);
use LJ::Tags;

my $u     = temp_user();
my $entry = $u->t_post_fake_entry( subject => 'Draft', body => 'Notes' );
LJ::Tags::create_usertag( $u, 'drafts, ideas, work notes' ) or die 'Could not create tags';
LJ::Tags::update_logtags( $u, $entry->jitemid, { set_string => 'drafts', remote => $u } )
    or die 'Could not tag entry';

my $err;
ok( !LJ::Tags::merge_usertags( $u, 'work  notes', \$err, 'drafts', 'ideas' ),
    'cannot merge into an unselected existing tag' );
is_deeply( [ $entry->tags ], ['drafts'], 'rejected merge leaves the entry unchanged' );

ok(
    LJ::Tags::merge_usertags( $u, 'work  notes', \$err, 'drafts', 'work notes' ),
    'extra spaces in the destination still match the selected tag'
);
is_deeply( [ $entry->tags ], ['work notes'], 'entry moves to the existing tag' );

done_testing;
