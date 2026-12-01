# t/s2-monthpage-preload.t
#
# Test that the month page loads entry props and text in batches, and that it
# builds the same entries as loading each entry on its own.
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
use LJ::Test qw( temp_user temp_comm with_fake_memcache );
use LJ::Community;
use LJ::S2;
use DW::Request::Standard;
use HTTP::Request;
use Scalar::Util qw( reftype );
use Storable qw( dclone );

# Count memcache requests that ask for entry rows (log2), props (logprop)
# or text (logtext), split into single gets and multi-gets.
my %count;
my $counting = 0;
{
    no warnings 'redefine';
    my $tally = sub {
        my ( $how, @keys ) = @_;
        return unless $counting;
        my %seen;
        foreach my $key (@keys) {
            my $k = ref $key ? $key->[1] : $key;
            $seen{$1}++ if $k =~ /^(log2|logprop|logtext):/;
        }
        $count{"$_ $how"}++ foreach keys %seen;
        $count{"$_ $how keys"} += $seen{$_} foreach keys %seen;
    };
    my $get       = \&LJ::MemCache::get;
    my $get_multi = \&LJ::MemCache::get_multi;
    *LJ::MemCache::get       = sub { $tally->( 'get',   $_[0] );          goto &$get };
    *LJ::MemCache::get_multi = sub { $tally->( 'multi', @_[ 0 .. $#_ ] ); goto &$get_multi };

    # Like a real memcache server, store and return copies, so that changing
    # a loaded value in place does not change what is cached.
    my $copy = sub { ref $_[0] ? dclone( $_[0] ) : $_[0] };
    for my $method (qw( set add replace )) {
        my $orig = \&{"LJ::Test::FakeMemCache::$method"};
        no strict 'refs';
        *{"LJ::Test::FakeMemCache::$method"} =
            sub { return $orig->( $_[0], $_[1], $copy->( $_[2] ), @_[ 3 .. $#_ ] ) };
    }
    my $fake_get = \&LJ::Test::FakeMemCache::get;
    *LJ::Test::FakeMemCache::get = sub { return $copy->( $fake_get->(@_) ) };
    my $fake_get_multi = \&LJ::Test::FakeMemCache::get_multi;
    *LJ::Test::FakeMemCache::get_multi = sub {
        my $ret = $fake_get_multi->(@_);
        return { map { $_ => $copy->( $ret->{$_} ) } keys %$ret };
    };
}

sub clear_memcache { LJ::MemCache::get_memcache()->{data} = {} }

# Build page data with the real entry code; leave out the S2 page shell,
# which does not depend on the entries.
no warnings 'redefine';
local *LJ::S2::Page      = sub { return { base_url => 'https://journal.example' } };
local *LJ::S2::Image_std = sub { return { name     => $_[0] } };
local *S2::get_property_value = sub { return '' };
use warnings 'redefine';

# Render the month in a fresh request and return its days and lookup counts.
# With $batch false, the month page's own props and text loading does
# nothing, so each entry loads them itself, as the page did before.
sub month_page {
    my ( $batch, $u, $remote ) = @_;

    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );
    LJ::set_remote($remote);

    no warnings 'redefine';
    local *LJ::Entry::preload_props = sub { }
        unless $batch;
    local *LJ::Entry::preload_text = sub { }
        unless $batch;
    use warnings 'redefine';

    %count    = ();
    $counting = 1;
    my $p = LJ::S2::MonthPage( $u, $remote, { getargs => {}, ctx => {}, pathextra => '/2026/02' } );
    $counting = 0;

    return ( strip_users( $p->{days} ), {%count} );
}

# Copy page data without the attached user objects: their DB handle and
# cache fields depend on what ran before, not on how entries were loaded.
sub strip_users {
    my ($data) = @_;
    if ( ref $data eq 'ARRAY' ) {
        return [ map { strip_users($_) } @$data ];
    }
    if ( ( reftype($data) // '' ) eq 'HASH' ) {
        return { map { $_ => strip_users( $data->{$_} ) } grep { $_ ne '_u' } keys %$data };
    }
    return $data;
}

sub shown {
    my ($days) = @_;
    return [ map { $_->{subject} } map { @{ $_->{entries} } } @$days ];
}

# Move an entry into February 2026, on the given day.
sub move_to_february {
    my ( $entry, $day ) = @_;
    my $time = sprintf '2026-02-%02d 10:%02d:00', $day, $entry->jitemid % 60;
    $entry->journal->do(
        'UPDATE log2 SET eventtime=?, year=2026, month=2, day=? WHERE journalid=? AND jitemid=?',
        undef, $time, $day, $entry->journalid, $entry->jitemid );
}

my %encodings;
LJ::load_codes( { encoding => \%encodings } );
my ($latin1) = grep { $encodings{$_} eq 'iso-8859-1' } keys %encodings;

my $owner    = temp_user();
my $friend   = temp_user();
my $stranger = temp_user();
$owner->add_edge( $friend, trust => { nonotify => 1 } );

# 30 entries across the month with every kind of security, one with a
# comment, one with a prop, one suspended, and one stored in the journal's
# old ISO-8859-1 encoding, which needs converting
my @security = ( [ security => 'public' ], [ security => 'private' ], [ security => 'friends' ], );
my @entries;
for my $i ( 1 .. 30 ) {
    my $entry = $owner->t_post_fake_entry(
        subject => "Entry $i",
        body    => "Body $i with <b>markup</b>",
        @{ $security[ $i % @security ] }
    );
    move_to_february( $entry, ( $i * 7 ) % 28 + 1 );
    push @entries, $entry;
}
$owner->do( 'UPDATE log2 SET allowmask=2 WHERE journalid=? AND jitemid=?',
    undef, $owner->id, $entries[4]->jitemid );    # custom group
$owner->do( 'UPDATE log2 SET allowmask=0 WHERE journalid=? AND jitemid=?',
    undef, $owner->id, $entries[7]->jitemid );    # custom with no group

# a private entry stored with a custom group's bit: a cached row drops the
# mask, a database row shows the group's name to the owner
my $groupid = $owner->create_trust_group( groupname => 'Close', sortorder => 1 )
    or die "can't create trust group";
my $masked = $owner->t_post_fake_entry( subject => 'Private with a mask', security => 'private' );
move_to_february( $masked, 3 );
$owner->do(
    'UPDATE log2 SET allowmask=? WHERE journalid=? AND jitemid=?',
    undef, 1 << $groupid,
    $owner->id, $masked->jitemid
);
$entries[0]->t_enter_comment( u => $owner, body => 'A comment' );
$entries[1]->set_prop( current_location => 'At home' );
$entries[5]->set_prop( statusvis        => 'S' );         # public
$owner->update_self( { oldenc => $latin1 } );
$owner->do( 'UPDATE logtext2 SET subject=? WHERE journalid=? AND jitemid=?',
    undef, "Entr\xe9e 4", $owner->id, $entries[3]->jitemid );
$entries[3]->set_prop( unknown8bit => 1 );

# a community whose entries include one by a poster who was later suspended
my $comm   = temp_comm();
my $member = temp_user();
my $gone   = temp_user();
foreach my $poster ( $member, $gone ) {
    LJ::set_rel( $comm, $poster, 'P' );
    $poster->join_community( $comm, 1, 1 );
    for my $i ( 1 .. 2 ) {
        my $entry = $poster->t_post_fake_entry(
            subject         => "Community entry $i by " . $poster->user,
            usejournal      => $comm->user,
            usejournal_okay => 1,
        );
        move_to_february( $entry, $i + 10 );
    }
}
$gone->update_self( { statusvis => 'S' } );

with_fake_memcache {
    foreach my $case (
        [ 'owner',                $owner, $owner ],
        [ 'trusted',              $owner, $friend ],
        [ 'stranger',             $owner, $stranger ],
        [ 'logged out',           $owner, undef ],
        [ 'community',            $comm,  $member ],
        [ 'community logged out', $comm,  undef ],
        )
    {
        my ( $name, $u, $remote ) = @$case;

        # each way of loading starts from an empty cache, then runs again
        # on the cache that left
        clear_memcache();
        my ($cold_lazy) = month_page( 0, $u, $remote );
        my ( $lazy, $lazy_count ) = month_page( 0, $u, $remote );
        clear_memcache();
        my ($cold) = month_page( 1, $u, $remote );
        my ( $batch, $batch_count ) = month_page( 1, $u, $remote );
        is_deeply( $cold,  $cold_lazy, "$name, cold cache: batched entries match" );
        is_deeply( $batch, $lazy,      "$name, warm cache: batched entries match" );

        my $n = @{ shown($batch) };
        is( $batch_count->{'log2 get'}, $lazy_count->{'log2 get'}, "$name: rows load as before" );
        is( $batch_count->{'logprop multi'},      1,  "$name: props in one multi-get" );
        is( $batch_count->{'logtext multi'},      1,  "$name: text in one multi-get" );
        is( $batch_count->{'logtext multi keys'}, $n, "$name: text only of entries shown" );
        is( ( $batch_count->{'logprop get'} // 0 ) + ( $batch_count->{'logtext get'} // 0 ),
            0, "$name: no single props or text lookups" );
        diag sprintf "%-20s %2d entries: warm-cache memcache requests before %s; after %s", $name,
            $n, join( ', ', map { "$_=$lazy_count->{$_}" } sort keys %$lazy_count ),
            join( ', ', map { "$_=$batch_count->{$_}" } sort keys %$batch_count );

        if ( $name eq 'owner' ) {
            is( $n, 31, 'owner sees all 31 entries' );
            my ($groups) = map { $_->{metadata}{groups} // '' }
                grep { $_->{subject} eq 'Private with a mask' } map { @{ $_->{entries} } } @$batch;
            is( $groups, '', 'private entry stored with a mask shows no group' );
            my ($converted) =
                grep { $_->{subject} =~ /^Entr.+e 4$/ } map { @{ $_->{entries} } } @$batch;
            is( $converted->{subject}, "Entr\xc3\xa9e 4", 'subject converted once' );
        }
        if ( $name eq 'stranger' ) {
            ok( ( grep  { $_ eq 'Entry 3' } @{ shown($batch) } ), 'public entry is shown' );
            ok( !( grep { $_ eq 'Entry 6' } @{ shown($batch) } ), 'suspended entry is hidden' );
        }
        if ( $name eq 'community' ) {
            is( $n, 2, 'suspended poster\'s community entries are hidden' );
            is( $batch_count->{'logprop multi keys'}, 2, 'and their props are not loaded' );
        }
    }
};

done_testing;
