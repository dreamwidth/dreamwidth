# t/talk-frozen-replycount.t
#
# Test that loading an entry's comments from the database counts frozen
# comments in its reply count, as loading them from memcache does, so a
# correct cached reply count doesn't set off a reply count repair.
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
use LJ::Talk;
use LJ::Test qw(temp_user with_fake_memcache);

# Count reply count repairs.
my $fixups = 0;
{
    no warnings 'redefine';
    my $fixup = \&LJ::Talk::fixup_logitem_replycount;
    *LJ::Talk::fixup_logitem_replycount = sub { $fixups++; goto &$fixup };
}

with_fake_memcache {
    my $u       = temp_user();
    my $entry   = $u->t_post_fake_entry;
    my $jid     = $u->id;
    my $jitemid = $entry->jitemid;

    # one approved, one frozen and one screened comment: the reply count
    # includes approved and frozen comments
    my $approved = $entry->t_enter_comment;
    my $frozen   = $entry->t_enter_comment;
    my $screened = $entry->t_enter_comment( state => 'S' );
    LJ::Talk::freeze_comments( $u, 'L', $jitemid, 0, [ $frozen->jtalkid ] );

    my $talk2_key = [ $jid, "talk2:$jid:L:$jitemid" ];
    my $rp_key    = [ $jid, "rp:$jid:$jitemid" ];
    my $stored_count = sub {
        $u->selectrow_array( "SELECT replycount FROM log2 WHERE journalid=? AND jitemid=?",
            undef, $jid, $jitemid );
    };

    # Load the comments with $replycount cached as the reply count, from the
    # database ($cache 'cold') or memcache ('warm'), and return the comment
    # states and the number of repairs.
    my $load = sub {
        my ( $cache, $replycount ) = @_;
        LJ::Talk::get_talk_data( $u, 'L', $jitemid );    # fill the cache
        LJ::MemCache::delete($talk2_key) if $cache eq 'cold';
        LJ::MemCache::delete("rp_fixed:$jid:L:$jitemid:$_") for 0 .. 10;
        LJ::MemCache::set( $rp_key, $replycount );
        $fixups = 0;
        my $data = LJ::Talk::get_talk_data( $u, 'L', $jitemid );
        return ( { map { $_ => $data->{$_}{state} } keys %$data }, $fixups );
    };

    my %states = (
        $approved->jtalkid => 'A',
        $frozen->jtalkid   => 'F',
        $screened->jtalkid => 'S',
    );
    for my $cache (qw(cold warm)) {
        my ( $data, $repairs ) = $load->( $cache, 2 );
        is_deeply( $data, \%states, "$cache cache: all comments loaded" );
        is( $repairs,                   0, "$cache cache: correct reply count is not repaired" );
        is( LJ::MemCache::get($rp_key), 2, "$cache cache: reply count kept" );

        # a wrong cached count is still repaired, counting the frozen comment
        ( $data, $repairs ) = $load->( $cache, 1 );
        is( $repairs,                   1, "$cache cache: wrong reply count is repaired" );
        is( LJ::MemCache::get($rp_key), 2, "$cache cache: repaired reply count" );
        is( $stored_count->(),          2, "$cache cache: repaired stored reply count" );
    }
};

done_testing();
