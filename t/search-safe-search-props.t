# t/search-safe-search-props.t
#
# Interest and directory search read the props they filter and display on from
# memcache in one round trip, and still show the same accounts.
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

use DateTime;
use HTTP::Request::Common;
use Plack::Test;
use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user temp_comm);
use LJ::Directory::Results;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

local $LJ::DISABLED{adult_content}    = 0;
local $LJ::DISABLED{safe_search}      = 0;
local $LJ::DISABLED{community_themes} = 0;

# viewers whose safe_search level reaches a flag's level stop seeing it
local %LJ::CONTENT_FLAGS = (
    concepts => { safe_search_level => 11 },
    explicit => { safe_search_level => 1 },
);
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'safeSearchProps';

local @LJ::MEMCACHE_SERVERS = ('fake');
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

# Count memcache fetches of userprop keys: calls and keys per call.
my @uprop_fetches;
{
    no warnings 'redefine';
    my $orig_multi = \&LJ::Test::FakeMemCache::get_multi;
    my $orig_get   = \&LJ::Test::FakeMemCache::get;
    *LJ::Test::FakeMemCache::get_multi = sub {
        my ( $self, @keys ) = @_;
        my $n = grep { LJ::Test::FakeMemCache::_key($_) =~ /^uprop:/ } @keys;
        push @uprop_fetches, $n if $n;
        return $orig_multi->(@_);
    };
    *LJ::Test::FakeMemCache::get = sub {
        my ( $self, $key ) = @_;
        push @uprop_fetches, 1 if LJ::Test::FakeMemCache::_key($key) =~ /^uprop:/;
        return $orig_get->(@_);
    };
}

my $interest = 'safesearch' . time() . $$;
my %rating;
my @accounts;
my @levels = ( undef, 'concepts', 'explicit' );
for my $i ( 0 .. 11 ) {
    my $u = $i % 4 == 3 ? temp_comm() : temp_user();
    $u->update_self( { name => "Search result $i" } );
    my $level = $levels[ $i % 3 ];
    $u->set_prop( adult_content => $level )     if $level;
    $u->set_prop( journaltitle  => "Title $i" ) if $i % 2;
    $u->set_prop( comm_theme    => "Theme $i" ) if $u->is_comm && $i % 2;
    $u->set_interests( [$interest] );
    $rating{ $u->user } = $level // 'none';
    push @accounts, $u;
}

my $strict = temp_user();
$strict->set_prop( init_bdate  => DateTime->now->subtract( years => 30 )->ymd );
$strict->set_prop( safe_search => 7 );
my $open = temp_user();
$open->set_prop( init_bdate  => DateTime->now->subtract( years => 30 )->ymd );
$open->set_prop( safe_search => 'none' );

my %expected = (
    'logged out'       => [ grep { $rating{$_} eq 'none' } sort keys %rating ],
    'safe search 7'    => [ grep { $rating{$_} ne 'explicit' } sort keys %rating ],
    'safe search none' => [ sort keys %rating ],
);
my %viewer_arg = (
    'logged out'       => '',
    'safe search 7'    => '&as=' . $strict->user,
    'safe search none' => '&as=' . $open->user,
);

sub results_section {
    my ($html)  = @_;
    my ($list)  = $html =~ m{(<ul class='contentlist'>.*?</ul>)}s;
    my ($count) = $html =~ m{<h3>(.*?)</h3>}s;
    return ( $count // '' ) . ( $list // '' );
}

sub shown_users {
    my ($section) = @_;
    return [ sort grep { exists $rating{$_} } $section =~ /\blj:user=['"]?([\w-]+)/g ];
}

my %pages;
test_psgi $app, sub {
    my $cb = shift;
    for my $mode (qw( batched unbatched )) {
        no warnings 'redefine';
        local *LJ::User::preload_props_from_memcache = sub { }
            if $mode eq 'unbatched';
        for my $viewer ( sort keys %viewer_arg ) {
            my $url = "http://localhost/interests?int=$interest$viewer_arg{$viewer}";
            $cb->( GET $url );    # warm memcache
            @uprop_fetches = ();
            my $res = $cb->( GET $url );
            is( $res->code, 200, "$mode, $viewer: search page renders" );
            my $section = results_section( $res->content );
            $pages{$mode}{$viewer} = $section;
            is_deeply( shown_users($section), $expected{$viewer},
                "$mode, $viewer: safe search shows the expected accounts" );

            note("$mode, $viewer: userprop fetch sizes: @uprop_fetches");
            next unless $mode eq 'batched';

            # 12 results: adult_content, then journaltitle and comm_theme for the page,
            # plus the viewer's own props; before batching this was one fetch per prop
            cmp_ok( scalar @uprop_fetches, '<=', 5, "$viewer: userprops fetched in batches" );
            ok( ( grep { $_ == 12 } @uprop_fetches ), "$viewer: adult_content in one fetch" );
        }
    }
};

# An identity-only search drops every result by type before safe search, so
# no adult_content is fetched for them.
test_psgi $app, sub {
    my $cb  = shift;
    my $url = "http://localhost/interests?int=$interest&type=I";
    $cb->( GET $url );
    @uprop_fetches = ();
    is( $cb->( GET $url )->code, 200, 'identity-only search page renders' );
    is_deeply( \@uprop_fetches, [], 'identity-only search fetches no userprops' );
};

# With nothing to fetch, the prefill needs no database (for the prop list).
{
    my $loaded = LJ::load_userid( $accounts[0]->id );
    $loaded->prop('adult_content');
    no warnings 'redefine';
    local *LJ::load_props = sub { die "no database\n" };
    ok( eval { LJ::User->preload_props_from_memcache( [], 'adult_content' ); 1 },
        'prefill of no users needs no database' );
    ok( eval { LJ::User->preload_props_from_memcache( [$loaded], 'adult_content' ); 1 },
        'prefill of loaded props needs no database' );
}

for my $viewer ( sort keys %viewer_arg ) {
    is(
        $pages{batched}{$viewer},
        $pages{unbatched}{$viewer},
        "$viewer: results are identical with and without the memcache prefill"
    );
}

subtest 'directory results' => sub {
    my @ids = map { $_->id } @accounts;
    for my $viewer ( undef, $strict, $open ) {
        my %seen;
        for my $mode (qw( batched unbatched )) {
            no warnings 'redefine';
            local *LJ::User::preload_props_from_memcache = sub { }
                if $mode eq 'unbatched';
            LJ::start_request();
            LJ::set_remote( $viewer ? LJ::load_userid( $viewer->id ) : undef );
            @uprop_fetches = ();
            my @users = LJ::Directory::Results->new( userids => \@ids, format => 'simple' )->users;
            $seen{$mode} = [ map { $_->user } @users ];

            if ( $mode eq 'batched' ) {
                my $per_user = grep { $_ == 1 } @uprop_fetches;
                is( $per_user, $viewer ? 1 : 0, 'adult_content is not fetched per user' )
                    or diag("userprop fetch sizes: @uprop_fetches");
            }
        }
        is_deeply( $seen{batched}, $seen{unbatched}, 'directory filter keeps the same users' );
    }
};

subtest 'accounts no search shows' => sub {
    my $young = temp_user();
    $young->update_self( { bdate => DateTime->now->subtract( years => 13 )->ymd } );
    my $suspended = temp_user();
    $suspended->update_self( { statusvis => 'S' } );
    LJ::start_request();
    LJ::set_remote(undef);
    @uprop_fetches = ();
    my @users = LJ::Directory::Results->new(
        userids => [ $young->id, $suspended->id ],
        format  => 'simple'
    )->users;
    is( scalar @users, 0, 'directory shows neither' );
    is_deeply( \@uprop_fetches, [], 'and fetches no userprops for them' );
};

done_testing;
