# t/reading-log2lt-multiget.t
#
# Check that building a reading page (watch_items) fetches the per-journal
# log2lt memcache blobs in batches with get_multi, rather than one get per
# watched journal, and that the items are the same whether the cache is warm
# or cold.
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
use LJ::Entry;
use LJ::Test qw( temp_user );

# A fake memcache that counts the log2lt keys asked for through get and
# get_multi.
package CountingMemCache {
    our @ISA = ('LJ::Test::FakeMemCache');

    sub _is_log2lt { my $k = ref $_[0] ? $_[0]->[1] : $_[0]; return $k =~ /^log2lt:/ }

    sub get {
        my ( $self, $fkey ) = @_;
        $self->{count}{get}++ if _is_log2lt($fkey);
        return $self->SUPER::get($fkey);
    }

    sub get_multi {
        my ( $self, @fkeys ) = @_;
        my $n = grep { _is_log2lt($_) } @fkeys;
        if ($n) {
            $self->{count}{get_multi}++;
            push @{ $self->{count}{multi_sizes} }, $n;
        }
        return $self->SUPER::get_multi(@fkeys);
    }
}

@LJ::MEMCACHE_SERVERS = ("fake");

my @clusters = @LJ::CLUSTERS ? @LJ::CLUSTERS : (1);

# Give a journal's single entry, and the journal's update time, a fixed log
# time, so that the reading page order is fully determined (posts made in the
# same second would tie and come back in a random order).
sub set_logtime {
    my ( $u, $entry, $t ) = @_;
    my $dbcm = LJ::get_cluster_master($u) or die "no cluster master";
    $dbcm->do(
        "UPDATE log2 SET rlogtime=? WHERE journalid=? AND jitemid=?",
        undef, $LJ::EndOfTime - $t,
        $u->id, $entry->jitemid
    ) or die $dbcm->errstr;
    my $dbh = LJ::get_db_writer();
    $dbh->do( "UPDATE userusage SET timeupdate=FROM_UNIXTIME(?) WHERE userid=?", undef, $t, $u->id )
        or die $dbh->errstr;
    LJ::MemCache::delete( [ $u->id, "tu:" . $u->id ] );
}

sub make_journal {
    my ( $i, $t, %opts ) = @_;
    my $ju    = temp_user( cluster => $clusters[ $i % @clusters ] );
    my $entry = $ju->t_post_fake_entry( security => $opts{security} || 'public' );
    set_logtime( $ju, $entry, $t );
    return [ $ju->id, $entry->jitemid ];
}

# 30 watched journals with one public entry each, newest first, one minute apart
my $base = time() - 3600;
my @public;
push @public, make_journal( $_, $base - $_ * 60 ) foreach 0 .. 29;

# 10 more journals whose only entries are private, newer than all of the above
my @private;
push @private, make_journal( $_, $base + ( 10 - $_ ) * 60, security => 'private' ) foreach 0 .. 9;

my $reader = temp_user();
$reader->add_edge( LJ::load_userid( $_->[0] ), watch => {} ) foreach @public;

my $reader2 = temp_user();
$reader2->add_edge( LJ::load_userid( $_->[0] ), watch => {} ) foreach @private, @public[ 0 .. 4 ];

# build the reading page items, returning them with the log2lt fetch counts
sub read_page {
    my ( $memc, $u, %args ) = @_;
    LJ::start_request();
    LJ::Entry->reset_singletons;
    $memc->{count} = { get => 0, get_multi => 0, multi_sizes => [] };
    my @items = LJ::load_userid( $u->id )->watch_items( remote => $u, %args );
    my %count = %{ $memc->{count} };
    return ( [ map { [ $_->{journalid}, $_->{jitemid} ] } @items ], \%count, \@items );
}

# the item fields that the cached and rebuilt paths both fill in. (allowmask is
# left out: a public entry decoded from the blob has $LJ::PUBLICBIT where the
# rebuilt row has the database's 0, which was already so before batching.)
sub key_fields {
    my ($items) = @_;
    my @fields = qw( journalid ownerid jitemid itemid posterid rlogtime eventtime
        security clusterid alldatepart system_alldatepart );
    return [
        map {
            my $it = $_;
            +{ map { $_ => $it->{$_} } @fields }
        } @$items
    ];
}

my @expect20 = @public[ 0 .. 19 ];

note("reading page with 30 watched journals, 20 items");
{
    my $memc = CountingMemCache->new;
    LJ::MemCache::set_memcache($memc);

    # cold: every blob is a miss and checks memcache before taking GET_LOCK and under the lock
    my ( $cold, $cold_count, $cold_items ) = read_page( $memc, $reader, itemshow => 20 );
    is_deeply( $cold, \@expect20, "cold cache: newest entry from each of 20 journals, in order" );
    is( $cold_count->{get_multi}, 1, "cold cache: one log2lt get_multi" );
    is_deeply( $cold_count->{multi_sizes}, [20], "cold cache: multi-get asks for 20 journals" );
    is( $cold_count->{get}, 40, "cold cache: each miss rechecks cache before and under the lock" );
    is( scalar( grep { defined LJ::MemCache::get( [ $_->[0], "log2lt:$_->[0]" ] ) } @public ),
        20, "cold cache: rebuilt blobs stored for the 20 journals read" );

    # warm: everything comes from the one multi-get
    my ( $warm, $warm_count, $warm_items ) = read_page( $memc, $reader, itemshow => 20 );
    is_deeply( $warm, \@expect20, "warm cache: same items in the same order" );
    is( $warm_count->{get},       0, "warm cache: no per-journal log2lt gets" );
    is( $warm_count->{get_multi}, 1, "warm cache: one log2lt get_multi" );
    is_deeply( key_fields($warm_items), key_fields($cold_items),
        "warm and cold items have the same fields" );

    # skip counts towards the journals the loop can read
    my ( $skipped, $skip_count ) = read_page( $memc, $reader, itemshow => 10, skip => 5 );
    is_deeply( $skipped, [ @public[ 5 .. 14 ] ], "skip 5: items 6 to 15" );
    is( $skip_count->{get},       0, "skip 5: no per-journal log2lt gets" );
    is( $skip_count->{get_multi}, 1, "skip 5: one log2lt get_multi" );

    # a page larger than the watch list reads every journal
    my ( $all, $all_count ) = read_page( $memc, $reader, itemshow => 50 );
    is_deeply( $all, \@public, "itemshow 50: one item from all 30 journals" );
    is( $all_count->{get},       20, "itemshow 50: only the 10 journals not read before miss" );
    is( $all_count->{get_multi}, 1,  "itemshow 50: one log2lt get_multi" );
    is_deeply( $all_count->{multi_sizes}, [30], "itemshow 50: multi-get asks for 30 journals" );

    # a deep page doesn't fetch more than a batch's worth of journals at once
    {
        local $DW::Logic::LogItems::LOG2LT_BATCH_MAX = 12;
        my ( $deep, $deep_count ) = read_page( $memc, $reader, itemshow => 5, skip => 20 );
        is_deeply( $deep, [ @public[ 20 .. 24 ] ], "capped batch, skip 20: items 21 to 25" );
        is_deeply(
            $deep_count->{multi_sizes},
            [ 12, 12, 6 ],
            "capped batch: 12 journals at a time"
        );
    }

    # a stale blob (update time newer than the blob's) is rebuilt as before, and
    # remaining prefetched hits from before the rebuild are refreshed in one get_multi
    my $stale_jid = $public[0]->[0];
    my $dbh       = LJ::get_db_writer();
    $dbh->do( "UPDATE userusage SET timeupdate=FROM_UNIXTIME(?) WHERE userid=?",
        undef, $base + 30, $stale_jid );
    LJ::MemCache::delete( [ $stale_jid, "tu:$stale_jid" ] );
    my ( $stale, $stale_count ) = read_page( $memc, $reader, itemshow => 20 );
    is_deeply( $stale, \@expect20, "stale blob: same items" );
    is( $stale_count->{get}, 2,
        "stale blob: only the stale journal re-reads before and under lock" );
    is( $stale_count->{get_multi}, 2, "stale blob: refreshes remaining batch after DB rebuild" );
}

note("journals with no visible entries make the loop read past the first batch");
{
    my $memc = CountingMemCache->new;
    LJ::MemCache::set_memcache($memc);

    my ( $cold, $cold_count ) = read_page( $memc, $reader2, itemshow => 5 );
    is_deeply( $cold, [ @public[ 0 .. 4 ] ], "cold cache: private-only journals skipped" );

    my ( $warm, $warm_count ) = read_page( $memc, $reader2, itemshow => 5 );
    is_deeply( $warm, [ @public[ 0 .. 4 ] ], "warm cache: same items" );
    is( $warm_count->{get}, 0, "warm cache: no per-journal log2lt gets" );
    is_deeply( $warm_count->{multi_sizes}, [ 5, 5, 5 ], "warm cache: three batches of 5" );
}

note("daily reading page does not use the log2lt cache");
{
    my $memc = CountingMemCache->new;
    LJ::MemCache::set_memcache($memc);
    my $daily = temp_user();
    my $dbh   = LJ::get_db_writer();
    foreach my $j ( @public[ 0 .. 2 ] ) {
        $daily->add_edge( LJ::load_userid( $j->[0] ), watch => {} );

        # the daily page only lists journals created before the day shown
        $dbh->do(
            "UPDATE userusage SET timecreate=FROM_UNIXTIME(?) WHERE userid=?",
            undef, $base - 30 * 86400,
            $j->[0]
        ) or die $dbh->errstr;
    }
    local $LJ::T_HAS_ALL_CAPS = 1;
    my ( $items, $count ) = read_page( $memc, $daily, itemshow => 20, events_date => $base - 3600 );
    is_deeply( $items, [ @public[ 0 .. 2 ] ], "daily page: entries from the day shown" );
    is( $count->{get} + $count->{get_multi}, 0, "daily page: no log2lt cache reads" );
}

subtest 'invalidation during earlier journal rebuild is observed' => sub {
    my $memc = CountingMemCache->new;
    LJ::MemCache::set_memcache($memc);

    my $j1 = temp_user( cluster => $clusters[0] );
    my $e1 = $j1->t_post_fake_entry( security => 'public' );
    set_logtime( $j1, $e1, $base + 200 );

    my $j2 = temp_user( cluster => $clusters[0] );
    my $e2 = $j2->t_post_fake_entry( security => 'public' );
    set_logtime( $j2, $e2, $base + 100 );

    my $r = temp_user();
    $r->add_edge( $j1, watch => {} );
    $r->add_edge( $j2, watch => {} );

    # Warm both blobs, then evict j1 so j1 hits DB while j2 is prefetched in the same batch.
    read_page( $memc, $r, itemshow => 10 );
    LJ::MemCache::delete( [ $j1->id, "log2lt:" . $j1->id ] );

    # While j1 is being processed on its cache miss, make j2's entry private via log2_do.
    my $flipped = 0;
    no warnings 'redefine';
    my $orig_recent = \&LJ::get_log2_recent_log;
    local *LJ::get_log2_recent_log = sub {
        my $res = $orig_recent->(@_);
        if ( !$flipped && LJ::want_userid( $_[0] ) == $j1->id ) {
            $flipped = 1;
            my $err;
            $j2->log2_do( \$err,
                "UPDATE log2 SET security='private', allowmask=0 WHERE journalid=? AND jitemid=?",
                $j2->id, $e2->jitemid );
            die $err if $err;
        }
        return $res;
    };
    use warnings 'redefine';

    my ($items) = read_page( $memc, $r, itemshow => 10 );
    is_deeply(
        $items,
        [ [ $j1->id, $e1->jitemid ] ],
        'j2 entry made private during j1 rebuild is not returned from stale prefetched blob'
    );
};

subtest 'prefetched miss rechecks memcache before taking GET_LOCK' => sub {
    my $memc = CountingMemCache->new;
    LJ::MemCache::set_memcache($memc);

    my $j = temp_user( cluster => $clusters[0] );
    my $e = $j->t_post_fake_entry( security => 'public' );
    set_logtime( $j, $e, $base + 300 );

    # Populate memcache for $j, then simulate a prefetched miss while GET_LOCK would time out.
    LJ::start_request();
    LJ::get_log2_recent_log( $j, $j->clusterid, $base + 300, $LJ::EndOfTime, 0 );

    no warnings 'redefine';
    my $orig_selectrow = \&DBI::db::selectrow_array;
    local *DBI::db::selectrow_array = sub {
        return 0 if defined $_[1] && $_[1] =~ /GET_LOCK/;
        goto &$orig_selectrow;
    };
    use warnings 'redefine';

    my $miss = undef;
    my $rows = LJ::get_log2_recent_log( $j, $j->clusterid, $base + 300, $LJ::EndOfTime, 0, \$miss );
    is( scalar @{ $rows || [] }, 1,           'prefetched miss hits memcache before GET_LOCK' );
    is( $rows->[0]{jitemid},     $e->jitemid, 'returned entry matches cached blob' );
};

subtest 'batch stops at $lastmax cutoff once page is full' => sub {
    my $memc = CountingMemCache->new;
    LJ::MemCache::set_memcache($memc);

    # j_new has 3 recent entries; j_mid is between them; j_old is older than j_new's 3rd entry.
    my $j_new = temp_user( cluster => $clusters[0] );
    my @e_new =
        map {
        $j_new->t_post_fake_entry( security => 'public', subject => "new $_", body => "b $_" )
        } 1 .. 3;
    set_logtime( $j_new, $e_new[0], $base + 500 );
    set_logtime( $j_new, $e_new[1], $base + 480 );
    set_logtime( $j_new, $e_new[2], $base + 460 );
    my $dbh = LJ::get_db_writer();
    $dbh->do(
        "UPDATE userusage SET timeupdate=FROM_UNIXTIME(?) WHERE userid=?",
        undef, $base + 500,
        $j_new->id
    );
    LJ::MemCache::delete( [ $j_new->id, "tu:" . $j_new->id ] );

    my $j_mid = temp_user( cluster => $clusters[0] );
    my $e_mid = $j_mid->t_post_fake_entry( security => 'public' );
    set_logtime( $j_mid, $e_mid, $base + 470 );

    my $j_old1 = temp_user( cluster => $clusters[0] );
    my $e_old1 = $j_old1->t_post_fake_entry( security => 'public' );
    set_logtime( $j_old1, $e_old1, $base + 400 );

    my $j_old2 = temp_user( cluster => $clusters[0] );
    my $e_old2 = $j_old2->t_post_fake_entry( security => 'public' );
    set_logtime( $j_old2, $e_old2, $base + 390 );

    my $r = temp_user();
    $r->add_edge( $_, watch => {} ) for $j_new, $j_mid, $j_old1, $j_old2;

    read_page( $memc, $r, itemshow => 10 );

    # Evict j_new so batch 1 (size 3: j_new, j_mid, j_old1) discards hits after j_new rebuilds,
    # leaving @items == 3 ($lastmax = base+460). Batch 2 starting at j_mid must stop before j_old1.
    LJ::MemCache::delete( [ $j_new->id, "log2lt:" . $j_new->id ] );
    my ( $items, $count ) = read_page( $memc, $r, itemshow => 3 );
    is( scalar @$items, 3, 'full page of 3 items returned' );
    is_deeply(
        $count->{multi_sizes},
        [ 3, 1 ],
'second batch after page fills fetches only j_mid and stops before journals older than $lastmax'
    );
};

done_testing();
