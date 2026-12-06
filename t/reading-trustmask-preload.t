# t/reading-trustmask-preload.t
#
# Test that the reading page fetches the trustmasks of the watched journals
# towards the reader with one memcache lookup, not one per journal with
# locked entries, and shows exactly the same entries as checking each
# journal's trustmask on its own.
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
use LJ::Community;
use LJ::Entry;
use LJ::Test qw( temp_user temp_comm );
use Storable qw( dclone );

# A fake memcache that counts the trustmask keys asked for through get and
# get_multi, and that, like a real server, stores and returns copies.
package CountingMemCache {
    our @ISA = ('LJ::Test::FakeMemCache');

    sub _is_trustmask { my $k = ref $_[0] ? $_[0]->[1] : $_[0]; return $k =~ /^trustmask:/ }

    sub _copy { return ref $_[0] ? Storable::dclone( $_[0] ) : $_[0] }

    sub get {
        my ( $self, $fkey ) = @_;
        $self->{count}{get}++ if _is_trustmask($fkey);
        return _copy( $self->SUPER::get($fkey) );
    }

    sub get_multi {
        my ( $self, @fkeys ) = @_;
        my @tm = grep { _is_trustmask($_) } @fkeys;
        $self->{count}{get_multi}++ if @tm;
        push @{ $self->{batched} }, map { ref $_ ? $_->[1] : $_ } @tm;
        my $ret = $self->SUPER::get_multi(@fkeys);
        return { map { $_ => _copy( $ret->{$_} ) } keys %$ret };
    }

    sub set { my ( $self, $k, $v, @rest ) = @_; return $self->SUPER::set( $k, _copy($v), @rest ) }
    sub add { my ( $self, $k, $v, @rest ) = @_; return $self->SUPER::add( $k, _copy($v), @rest ) }
}

@LJ::MEMCACHE_SERVERS = ("fake");
my $memc = CountingMemCache->new;
LJ::MemCache::set_memcache($memc);

my @clusters = @LJ::CLUSTERS ? @LJ::CLUSTERS : (1);

# Give an entry, and its journal's update time, a fixed log time, so that the
# reading page order is fully determined.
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
}

my $t = time() - 3600;

# post an entry with the given security and allowmask, a minute after the
# previous one; $opts{poster} posts it to the community $u
sub post {
    my ( $u, %opts ) = @_;
    my $poster = $opts{poster} || $u;
    my %req    = (
        mode      => 'postevent',
        ver       => $LJ::PROTOCOL_VER,
        user      => $poster->user,
        event     => "entry " . rand(),
        subject   => 'subject',
        tz        => 'guess',
        security  => $opts{security},
        allowmask => $opts{allowmask} // 0,
    );
    $req{usejournal} = $u->user if $opts{poster};
    my %res;
    LJ::do_request( \%req, \%res, { noauth => 1, nomod => 1, usejournal_okay => 1 } );
    die "Error posting: $res{errmsg}" unless $res{success} eq 'OK';
    my $entry = LJ::Entry->new( $u, jitemid => $res{itemid} );
    set_logtime( $u, $entry, $t += 60 );
    return $entry;
}

# Readers: one trusted by every journal, one in a custom group in some, one
# trusted by none, and a community member.
my $trusted   = temp_user();
my $grouped   = temp_user();
my $untrusted = temp_user();
my @readers   = ( $trusted, $grouped, $untrusted );

# Six personal journals, each with an access-locked entry, an entry locked to
# a custom group, a private entry and a public entry. The grouped reader is in
# the group of journals 0, 2 and 4 only.
my @journals;
foreach my $i ( 0 .. 5 ) {
    my $ju = temp_user( cluster => $clusters[ $i % @clusters ] );
    push @journals, $ju;

    my $groupid = $ju->create_trust_group( groupname => 'group', sortorder => 1 )
        or die "can't create trust group";
    my $groupbit = 1 << $groupid;

    $ju->add_edge( $trusted, trust => {} );
    $ju->add_edge( $grouped, trust => { mask => $i % 2 ? 1 : 1 | $groupbit } );

    post( $ju, security => 'public' );
    post( $ju, security => 'usemask', allowmask => 1 );
    post( $ju, security => 'usemask', allowmask => $groupbit );
    post( $ju, security => 'private' );
}

# A journal that trusts nobody, with a locked entry, and a community with a
# members-only entry that only the trusted reader can see.
my $loner = temp_user();
post( $loner, security => 'usemask', allowmask => 1 );

my $comm = temp_comm();
$trusted->join_community( $comm, 0, 1 );
post( $comm, security => 'usemask', allowmask => 1, poster => $trusted );

foreach my $reader (@readers) {
    $reader->add_edge( $_, watch => {} ) foreach @journals, $loner, $comm;
}

# build a reader's own reading page, returning the entries shown and the
# trustmask lookups it made
sub read_page {
    my ($u) = @_;
    LJ::start_request();
    LJ::Entry->reset_singletons;
    $memc->{count}   = { get => 0, get_multi => 0 };
    $memc->{batched} = [];
    my $reader = LJ::load_userid( $u->id );
    my @items  = $reader->watch_items( remote => $reader, itemshow => 50 );
    return ( [ map { "$_->{journalid}:$_->{jitemid}" } @items ], { %{ $memc->{count} } } );
}

# the same page with each trustmask looked up on its own, as before batching
sub read_page_unbatched {
    my ($u) = @_;
    no warnings 'redefine';
    local *DW::User::Edges::WatchTrust::Loader::_preload_trustmasks = sub { };
    return read_page($u);
}

# the entries each reader can see, worked out from the entries themselves
sub visible_entries {
    my ($u) = @_;
    my @want;
    foreach my $ju ( @journals, $loner, $comm ) {
        my @entries = map { LJ::Entry->new( $ju, jitemid => $_->{itemid} ) }
            $ju->recent_items( clusterid => $ju->clusterid, itemshow => 50, viewall => 1 );
        push @want, map { $_->journalid . ':' . $_->jitemid }
            grep { $_->visible_to($u) } @entries;
    }
    return [ sort @want ];
}

note 'the readers see different entries';
{
    # six public entries each; access-locked ones from the journals that
    # trust them; group-locked ones from journals 0, 2 and 4 for the grouped
    # reader; and the community's members-only entry for the member
    is( scalar @{ visible_entries($trusted) },   6 + 6 + 1, 'trusted reader' );
    is( scalar @{ visible_entries($grouped) },   6 + 6 + 3, 'grouped reader' );
    is( scalar @{ visible_entries($untrusted) }, 6,         'untrusted reader' );
}

note 'the same entries, batched or not, with cold and warm caches';
foreach my $reader (@readers) {
    my $name = $reader == $trusted ? 'trusted' : $reader == $grouped ? 'grouped' : 'untrusted';

    $memc->{data} = {};
    my ($cold_unbatched) = read_page_unbatched($reader);
    my ($warm_unbatched) = read_page_unbatched($reader);

    $memc->{data} = {};
    my ($cold_batched) = read_page($reader);
    my ($warm_batched) = read_page($reader);

    is_deeply( $cold_batched, $cold_unbatched, "$name reader, cold cache: same entries" );
    is_deeply( $warm_batched, $warm_unbatched, "$name reader, warm cache: same entries" );
    is_deeply(
        [ sort @$warm_batched ],
        visible_entries($reader),
        "$name reader: shows exactly the entries visible to them"
    );
}

note 'trustmask lookups';
{
    my $n = grep { $_->trustmask($trusted) } @journals;
    is( $n, 6, 'six journals trust the reader' );

    $memc->{data} = {};
    read_page($trusted);    # fill memcache

    my ( undef, $before ) = read_page_unbatched($trusted);
    is( $before->{get}, 7, 'unbatched: one get per personal journal with locked entries' );

    my ( undef, $after ) = read_page($trusted);
    is( $after->{get},       0, 'batched: no single gets' );
    is( $after->{get_multi}, 1, 'batched: one get_multi' );
    note
"trustmask gets: before $before->{get}, after $after->{get} + $after->{get_multi} get_multi";

    # a journal missing from memcache is still looked up on its own
    LJ::MemCache::delete(
        [ $journals[3]->id, "trustmask:" . $journals[3]->id . ":" . $trusted->id ] );
    my ( $items, $count ) = read_page($trusted);
    is( $count->{get}, 1, 'a memcache miss falls back to its own lookup' );
    is_deeply( [ sort @$items ], visible_entries($trusted), 'and the page is the same' );
}

note 'a trust change after the preload is seen';
{
    $memc->{data} = {};
    read_page($trusted);    # fill memcache

    LJ::start_request();
    my $reader = LJ::load_userid( $trusted->id );
    $reader->preload_trustmasks_from( map { $_->id } @journals );

    my $ju = LJ::load_userid( $journals[1]->id );
    $ju->remove_edge( $reader, trust => {} );
    is( $ju->trustmask($reader), 0, 'removed trust is seen in the same request' );

    my @items = $reader->watch_items( remote => $reader, itemshow => 50 );
    my %shown = map { $_->{journalid} => 1 } grep { $_->{security} eq 'usemask' } @items;
    ok( !$shown{ $ju->id }, "the journal's locked entries are no longer shown" );

    $ju->add_edge( $reader, trust => {} );
    is( $ju->trustmask($reader), 1, 'restored trust is seen in the same request' );
}

note 'a value preloaded before LJ::DB::no_cache is not used inside it';
{
    my $ju     = $journals[0];
    my $memkey = [ $ju->id, "trustmask:" . $ju->id . ":" . $trusted->id ];
    LJ::MemCache::set( $memkey, 0 );    # stale: the journal trusts the reader

    LJ::start_request();
    my $reader = LJ::load_userid( $trusted->id );
    $reader->preload_trustmasks_from( $ju->id );
    is( LJ::DB::no_cache( sub { $ju->trustmask($reader) } ), 1, 'no_cache reads the database' );
    is( $ju->trustmask($reader), 1, 'and the request keeps the database value' );
    LJ::MemCache::delete($memkey);
}

note 'journals not updated within the page window are not preloaded';
{
    my $old = temp_user();
    $old->add_edge( $trusted, trust => {} );
    $t = time() - 3600 * 24 * 30;
    post( $old, security => 'usemask', allowmask => 1 );
    $trusted->add_edge( $old, watch => {} );

    $memc->{data} = {};
    read_page($trusted);    # fill memcache
    LJ::MemCache::set( [ $old->id, "trustmask:" . $old->id . ":" . $trusted->id ], 1 );

    my ( $items, $count ) = read_page($trusted);
    my $oldkey = "trustmask:" . $old->id . ":" . $trusted->id;
    ok( @{ $memc->{batched} }, 'the page preloads trustmasks' );
    ok( !grep( { $_ eq $oldkey } @{ $memc->{batched} } ), 'but not for the old journal' );
    ok( !grep( { /^@{[ $old->id ]}:/ } @$items ),         "the old journal's entry is not shown" );
}

done_testing();
