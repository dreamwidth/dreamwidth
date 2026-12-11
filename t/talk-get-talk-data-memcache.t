# t/talk-get-talk-data-memcache.t
#
# On a warm cache, LJ::Talk::get_talk_data reads an entry's packed comment
# list and its reply count from memcache. Check that it reads both in one
# memcache request, that it returns the same comment data as a database load,
# and that a reply count that disagrees with the comments still gets fixed.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Comment;
use LJ::Talk;
use LJ::Test qw( temp_user );

@LJ::MEMCACHE_SERVERS = ("fake");
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

my $u       = temp_user();
my $poster  = temp_user();
my $entry   = $u->t_post_fake_entry;
my $jid     = $u->userid;
my $jitemid = $entry->jitemid;

my $c1 = $entry->t_enter_comment( u => $poster );
$entry->t_enter_comment( u => $poster, state => 'S' );    # screened
my $c3 = $c1->t_reply;                                    # anonymous, frozen below
my $c4 = $entry->t_enter_comment( u => $poster );         # deleted below
$c4->t_reply( u => $u );                                  # keeps c4 as a stub
LJ::Talk::freeze_comments( $u, 'L', $jitemid, 0, [ $c3->jtalkid ] );
$c4->delete;

my $blobkey = [ $jid, "talk2:$jid:L:$jitemid" ];
my $rpkey   = [ $jid, "rp:$jid:$jitemid" ];
my $approved_or_frozen = 3;                               # c1, c3 and c4's reply

my $replycount_in_db = sub {
    my $dbcr = LJ::get_cluster_def_reader($u);
    return $dbcr->selectrow_array( 'SELECT replycount FROM log2 WHERE journalid=? AND jitemid=?',
        undef, $jid, $jitemid );
};

# the comment data as the database has it
LJ::MemCache::delete($blobkey);
my $from_db = LJ::Talk::get_talk_data( $u, 'L', $jitemid );
is( scalar keys %$from_db, 5, 'loaded all five comments from the database' );
is( $replycount_in_db->(), $approved_or_frozen, 'reply count is right before the checks' );

subtest 'a warm read is one memcache request' => sub {
    my ( @gets, @multis );
    no warnings 'redefine';
    my $get   = \&LJ::MemCache::get;
    my $multi = \&LJ::MemCache::get_multi;
    local *LJ::MemCache::get = sub {
        push @gets, map { ref $_ ? $_->[1] : $_ } @_;
        return $get->(@_);
    };
    local *LJ::MemCache::get_multi = sub {
        push @multis, [ sort map { ref $_ ? $_->[1] : $_ } @_ ];
        return $multi->(@_);
    };

    my $from_cache = LJ::Talk::get_talk_data( $u, 'L', $jitemid );

    is( scalar @gets, 0, 'no single-key memcache gets' );
    is_deeply(
        \@multis,
        [ [ sort $blobkey->[1], $rpkey->[1] ] ],
        'one multi-get for the comment list and the reply count'
    );
    is_deeply( $from_cache, $from_db, 'memcache gives the same comment data as the database' );
};

subtest 'a wrong cached reply count is fixed' => sub {
    $u->do( 'UPDATE log2 SET replycount=99 WHERE journalid=? AND jitemid=?',
        undef, $jid, $jitemid );
    LJ::MemCache::set( $rpkey, 99 );

    LJ::Talk::get_talk_data( $u, 'L', $jitemid );

    is( $replycount_in_db->(), $approved_or_frozen, 'log2 reply count recounted' );
};

subtest 'a right cached reply count is left alone' => sub {

    # log2 is wrong but memcache agrees with the comments, so no recount runs
    $u->do( 'UPDATE log2 SET replycount=77 WHERE journalid=? AND jitemid=?',
        undef, $jid, $jitemid );
    LJ::MemCache::set( $rpkey, $approved_or_frozen );

    LJ::Talk::get_talk_data( $u, 'L', $jitemid );

    is( $replycount_in_db->(), 77, 'no recount when the cached reply count matches' );
};

done_testing();
