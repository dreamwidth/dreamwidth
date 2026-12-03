# t/entry-batch-preload.t
#
# Test that the recent, reading and day pages load entry text and props in
# batches, and that batched loading builds the same entries as loading each
# entry on its own.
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
use LJ::Test qw(temp_user with_fake_memcache);
use LJ::S2;
use DW::Request::Standard;
use HTTP::Request;
use Scalar::Util qw(reftype);
use Storable qw(dclone);

# Count memcache lookups, and DB queries that load entry text or props.
my %count;
my $counting = 0;
{
    no warnings 'redefine';
    my $get       = \&LJ::MemCache::get;
    my $get_multi = \&LJ::MemCache::get_multi;
    my $prepare   = \&DBI::db::prepare;
    *LJ::MemCache::get       = sub { $count{memcache}++ if $counting; goto &$get };
    *LJ::MemCache::get_multi = sub {
        $count{memcache}++ if $counting;
        goto &$get_multi;
    };
    *DBI::db::prepare = sub {
        $count{db}++ if $counting && $_[1] =~ /\bFROM (?:logtext2|logprop2)\b/;
        goto &$prepare;
    };

    # Like a real memcache server, store and return copies, so that changing
    # a loaded value in place does not change what is cached.
    my $copy = sub { ref $_[0] ? dclone( $_[0] ) : $_[0] };
    for my $method (qw(set add replace)) {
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

# Build page data with the real entry code; leave out the S2 page shell
# and JavaScript setup, which do not depend on the entries.
no warnings 'redefine';
local *LJ::S2::Page      = sub { return { base_url => 'https://journal.example', entries => [] } };
local *LJ::S2::Image_std = sub { return {} };
local *LJ::Talk::init_s2journal_js = sub { };
local *S2::get_property_value      = sub { return $_[1] eq 'num_items_recent' ? 50 : '' };
use warnings 'redefine';

# Render one page in a fresh request and return its entries and lookup counts.
# With $batch false, the page's LJ::Entry->preload call does nothing, which
# gives the one-entry-at-a-time loading the pages used before.
sub render {
    my ( $batch, $page, @args ) = @_;

    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );

    no warnings 'redefine';
    local *LJ::Entry::preload       = $batch ? \&LJ::Entry::preload       : sub { };
    local *LJ::Entry::preload_props = $batch ? \&LJ::Entry::preload_props : sub { };
    local *LJ::Entry::preload_text  = $batch ? \&LJ::Entry::preload_text  : sub { };
    use warnings 'redefine';

    %count    = ( memcache => 0, db => 0 );
    $counting = 1;
    my $p = $page->(@args);
    $counting = 0;

    return ( strip_users( $p->{entries} ), {%count} );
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

my %encodings;
LJ::load_codes( { encoding => \%encodings } );
my ($latin1) = grep { $encodings{$_} eq 'iso-8859-1' } keys %encodings;

sub post_entries {
    my ( $u, $n ) = @_;
    my @entries;
    for my $i ( 1 .. $n ) {
        push @entries,
            $u->t_post_fake_entry(
            subject => "Entry $i of $n for " . $u->user,
            body    => "Body $i of $n for " . $u->user . ' with <b>markup</b>',
            );
    }

    # one entry with a comment (replycount), one with props, and one stored
    # in the journal's old ISO-8859-1 encoding, which needs conversion
    $entries[0]->t_enter_comment( u => $u, body => 'A comment' );
    $entries[1]->set_prop( current_location => 'At home' );
    $u->update_self( { oldenc => $latin1 } );
    $u->do(
        'UPDATE logtext2 SET subject=? WHERE journalid=? AND jitemid=?',
        undef, "Entr\xe9e 3 of $n",
        $u->id, $entries[2]->jitemid
    );
    $entries[2]->set_prop( current_location => "Caf\xe9" );
    $entries[2]->set_prop( unknown8bit      => 1 );
    clear_memcache();
    return @entries;
}

sub recent_page {
    my ($u) = @_;
    return LJ::S2::RecentPage( $u, undef, { getargs => {}, ctx => {} } );
}

sub strip_entry {
    my ($entry) = @_;
    return { map { $_ => $entry->{$_} } grep { $_ ne 'u' } keys %$entry };
}

with_fake_memcache {

    # recent page: memcache lookups for 5 and for 20 entries
    my %recent;
    for my $n ( 5, 20 ) {
        my $u       = temp_user();
        my @entries = post_entries( $u, $n );

        render( 1, \&recent_page, $u );    # fill memcache
        my ( $lazy,  $lazy_count )  = render( 0, \&recent_page, $u );
        my ( $batch, $batch_count ) = render( 1, \&recent_page, $u );

        is( scalar @$batch, $n, "recent page shows $n entries" );
        is_deeply( $batch, $lazy, "recent page with $n entries: batched entries match" );

        # props partly cached: logprop present, reply count (rp) missing
        my $rp_key = [ $u->id, 'rp:' . $u->id . ':' . $entries[0]->jitemid ];
        LJ::MemCache::delete($rp_key);
        my ($partial_lazy) = render( 0, \&recent_page, $u );
        LJ::MemCache::delete($rp_key);
        my ($partial) = render( 1, \&recent_page, $u );
        is_deeply( $partial, $partial_lazy,
            "recent page with $n entries: entries match with props partly cached" );
        is_deeply( $partial, $lazy,
            "recent page with $n entries: partly cached entries match fully cached ones" );

        # converting twice would give "Entr\xc3\x83\xc2\xa9e"
        my ($converted) = grep { $_->{subject} =~ /^Entr.*e 3 of/ } @$batch;
        is(
            $converted->{subject},
            "Entr\xc3\xa9e 3 of $n",
            "recent page with $n entries: subject converted once"
        );
        is( $converted->{metadata}{location},
            "Caf\xc3\xa9", "recent page with $n entries: prop converted once" );

        # cold cache: memcache misses fall back to the per-journal DB loaders
        clear_memcache();
        my ( $cold_lazy, $cold_lazy_count ) = render( 0, \&recent_page, $u );
        clear_memcache();
        my ( $cold, $cold_count ) = render( 1, \&recent_page, $u );
        is_deeply( $cold, $cold_lazy, "recent page with $n entries: cold-cache entries match" );
        is_deeply( $cold, $lazy,      "recent page with $n entries: cold and warm entries match" );

        $recent{$n} = { lazy => $lazy_count, batch => $batch_count, cold => $cold_count };
        diag sprintf(
            "recent page, %2d entries: memcache lookups one-by-one=%d batched=%d; "
                . "cold-cache entry text/prop DB queries one-by-one=%d batched=%d",
            $n,
            $lazy_count->{memcache},
            $batch_count->{memcache},
            $cold_lazy_count->{db},
            $cold_count->{db}
        );
    }

    my $slope = sub {
        my ( $mode, $what ) = @_;
        return ( $recent{20}{$mode}{$what} - $recent{5}{$mode}{$what} ) / 15;
    };
    diag sprintf(
        "memcache lookups per extra entry: one-by-one=%.2f batched=%.2f",
        $slope->( 'lazy',  'memcache' ),
        $slope->( 'batch', 'memcache' )
    );

    # The text and props lookups (2 per entry) become one batch each; only
    # per-entry lookups unrelated to text and props (such as tags) remain.
    is( $slope->( 'lazy', 'memcache' ) - $slope->( 'batch', 'memcache' ),
        2, 'batching saves two memcache lookups per entry' );
    cmp_ok( $slope->( 'batch', 'memcache' ),
        '<=', 2, 'at most two memcache lookups per entry remain' );
    is( $slope->( 'cold', 'db' ), 0, 'cold-cache text and prop DB queries do not grow per entry' );

    # reading page: entries from two journals, on different clusters if
    # more than one is configured
    my $reader   = temp_user();
    my @clusters = @LJ::CLUSTERS[ 0, -1 ];
    my @journals = map { temp_user( cluster => $_ ) } @clusters;
SKIP: {
        skip 'only one cluster is configured', 1 unless @LJ::CLUSTERS > 1;
        isnt(
            $journals[0]->clusterid,
            $journals[1]->clusterid,
            'journals are on different clusters'
        );
    }
    for my $ju (@journals) {

        # entries posted in the same second by different journals have no
        # fixed order on the reading page
        sleep 1 if $ju == $journals[1];
        post_entries( $ju, 4 );
        $reader->add_edge( $ju, watch => { nonotify => 1 } );
    }
    my $read = sub {
        return LJ::S2::FriendsPage( $reader, $reader,
            { getargs => {}, ctx => {}, view => 'read', header => {} } );
    };
    render( 1, $read );    # fill memcache
    my ( $lazy,  $lazy_count )  = render( 0, $read );
    my ( $batch, $batch_count ) = render( 1, $read );
    is( scalar @$batch, 8, 'reading page shows 8 entries' );
    my %shown = map { $_->{journal}{username} => 1 } @$batch;
    is( scalar keys %shown, 2, 'reading page shows entries from both journals' );
    is_deeply( $batch, $lazy, 'reading page: batched entries match' );
    cmp_ok(
        $batch_count->{memcache},
        '<=',
        $lazy_count->{memcache} - 2 * 8 + 4,
        'reading page: batching saves memcache lookups'
    );
    diag "reading page, 8 entries in 2 journals: memcache lookups "
        . "one-by-one=$lazy_count->{memcache} batched=$batch_count->{memcache}";

    clear_memcache();
    my ($cold_lazy) = render( 0, $read );
    clear_memcache();
    my ($cold) = render( 1, $read );
    is_deeply( $cold, $cold_lazy, 'reading page: cold-cache entries match' );

    # day page
    my $du          = temp_user();
    my @day_entries = post_entries( $du, 5 );

    # a suspended entry is hidden from the page, and its text is not preloaded
    my $hidden = $du->t_post_fake_entry( subject => 'Hidden entry', body => 'Hidden body' );
    $hidden->set_prop( statusvis => 'S' );
    my ( $year, $month, $day ) = split /\D/, $day_entries[0]->eventtime_mysql;
    my $daypage = sub {
        return LJ::S2::DayPage( $du, undef,
            { getargs => {}, ctx => {}, pathextra => "/$year/$month/$day" } );
    };
    render( 1, $daypage );    # fill memcache
    ( $lazy,  $lazy_count )  = render( 0, $daypage );
    ( $batch, $batch_count ) = render( 1, $daypage );
    is( scalar @$batch, 5, 'day page shows 5 entries' );
    ok( !( grep { $_->{subject} eq 'Hidden entry' } @$lazy, @$batch ),
        'day page hides the suspended entry' );
    is_deeply( $batch, $lazy, 'day page: batched entries match' );
    cmp_ok(
        $batch_count->{memcache},
        '<=',
        $lazy_count->{memcache} - 2 * 5 + 2,
        'day page: batching saves memcache lookups'
    );
    diag "day page, 5 entries: memcache lookups "
        . "one-by-one=$lazy_count->{memcache} batched=$batch_count->{memcache}";
    clear_memcache();
    my ($cold_lazy_day) = render( 0, $daypage );
    clear_memcache();
    my ($cold_day) = render( 1, $daypage );
    is_deeply( $cold_day, $cold_lazy_day, 'day page: cold-cache entries match' );

    # Entry objects: batched and single loads set the same fields, including
    # for a missing entry and a charset-converted entry.
    my $missing_id = $day_entries[-1]->jitemid + 1000;
    my @ids        = ( ( map { $_->jitemid } @day_entries ), $missing_id );
    my $load       = sub {
        my ( $cache, $batch_size ) = @_;
        clear_memcache() if $cache eq 'cold';
        LJ::start_request();
        my @entries = map { LJ::Entry->new( $du, jitemid => $_ ) } @ids;
        my %counts;
        if ($batch_size) {
            local $LJ::Entry::PRELOAD_TEXT_BATCH = $batch_size;
            my @batches;
            no warnings 'redefine';
            my $orig = \&LJ::Entry::_preload_text_batch;
            local *LJ::Entry::_preload_text_batch =
                sub { push @batches, scalar @{ $_[1] }; goto &$orig };
            use warnings 'redefine';
            LJ::Entry->preload_text( [ @entries, @entries ] );
            $counts{batches} = \@batches;
        }

        # (the missing entry looks up its text again, as it always has)
        %count    = ( memcache => 0 );
        $counting = 1;
        $_->_load_text foreach @entries[ 0 .. $#entries - 1 ];
        $counting = 0;
        $entries[-1]->_load_text;
        $counts{load} = {%count};
        return ( [ map { strip_entry($_) } @entries ], \%counts );
    };
    for my $cache (qw(cold warm)) {
        my ($single) = $load->( $cache, 0 );
        for my $batch_size ( 100, 2 ) {
            my ( $batched, $counts ) = $load->( $cache, $batch_size );
            my $what = "$cache cache, batches of $batch_size";
            is_deeply( $batched, $single, "$what: entry fields match" );
            is_deeply(
                $counts->{batches},
                $batch_size == 2 ? [ 2, 2, 2 ] : [6],
                "$what: text fetched in batches"
            );
            is( $counts->{load}{memcache}, 0, "$what: no memcache lookups after preloading" );
            ok( !$batched->[-1]{_loaded_text}, "$what: missing entry has no text loaded" );
            is( $batched->[2]{subject}, "Entr\xc3\xa9e 3 of 5", "$what: subject converted once" );
            is( $batched->[2]{subject_orig}, "Entr\xe9e 3 of 5", "$what: original subject kept" );
            is( $batched->[2]{props}{current_location},
                "Caf\xc3\xa9", "$what: prop converted once" );
        }
    }

    # preload_props respects $PRELOAD_PROPS_BATCH
    {
        clear_memcache();
        LJ::start_request();
        my @entries = map { LJ::Entry->new( $du, jitemid => $_ ) } @ids;
        local $LJ::Entry::PRELOAD_PROPS_BATCH = 2;
        my @prop_batches;
        no warnings 'redefine';
        my $orig = \&LJ::Entry::_preload_props_batch;
        local *LJ::Entry::_preload_props_batch =
            sub { push @prop_batches, scalar @{ $_[1] }; goto &$orig };
        use warnings 'redefine';
        LJ::Entry->preload_props( \@entries );
        is_deeply( \@prop_batches, [ 2, 2, 2 ], 'preload_props fetches in bounded batches' );
    }

    # Hidden/suspended entries whose text is uncached must not trigger
    # get_logtext2 (which dies if the cluster reader is unavailable).
    {
        my $reader2 = temp_user();
        $reader2->add_edge( $du, watch => { nonotify => 1 } );
        my $recent_du = sub {
            return LJ::S2::RecentPage( $du, undef, { getargs => {}, ctx => {} } );
        };
        my $read_du = sub {
            return LJ::S2::FriendsPage( $reader2, $reader2,
                { getargs => {}, ctx => {}, view => 'read', header => {} } );
        };

        # warm memcache for all three pages (including visible entries' text and all props)
        render( 1, $daypage );
        render( 1, $recent_du );
        render( 1, $read_du );

        # evict only the suspended entry's text from memcache
        my $hidden_key = "logtext:" . $du->clusterid . ":" . $du->id . ":" . $hidden->jitemid;
        LJ::MemCache::delete( [ $du->id, $hidden_key ] );

        no warnings 'redefine';
        local *LJ::get_logtext2 = sub { die "cluster reader unavailable\n" };
        use warnings 'redefine';

        for my $case (
            [ 'day page',     $daypage ],
            [ 'recent page',  $recent_du ],
            [ 'reading page', $read_du ],
            )
        {
            my ( $label, $page ) = @$case;
            my $entries = eval { ( render( 1, $page ) )[0] };
            is( $@, '',
                "$label renders cached visible entries when hidden entry text is uncached" );
            is( scalar @{ $entries || [] }, 5, "$label still shows all 5 visible entries" );
        }
    }
};

done_testing;
