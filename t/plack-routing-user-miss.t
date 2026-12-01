# t/plack-routing-user-miss.t
#
# A journal page on a user subdomain looks for a user route twice for the same
# path: once in app.psgi and again in DW::Controller::Journal->render. Check
# that the second search is skipped when the first found nothing, and that
# every journal URL form still gets the same response.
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
use HTTP::Request::Common;
use Plack::Test;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Request::Standard;
use DW::Routing;
use JSON;
use LJ::Test qw( temp_user temp_comm );

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

my %u = (
    plain     => temp_user(),
    community => temp_comm(),
    target    => temp_user(),
    renamed   => temp_user(),
    suspended => temp_user(),
    deleted   => temp_user(),
    expunged  => temp_user(),
    purged    => temp_user(),
);
$u{renamed}->update_self( { journaltype => 'R' } );
$u{renamed}->set_prop( renamedto => $u{target}->user );
$u{suspended}->update_self( { statusvis => 'S' } );
$u{deleted}->update_self(   { statusvis => 'D' } );
$u{expunged}->update_self(  { statusvis => 'X' } );

my %name = map { $_ => $u{$_}->user } keys %u;
my %base = map { $_ => $u{$_}->journal_base } keys %u;
$u{purged}->delete_and_purge_completely;
LJ::MemCache::delete("uidof:$name{purged}");

my @urls;
foreach my $who ( sort keys %u ) {
    my $sub = $base{$who};
    ( my $shouty = $sub ) =~ s{//([^.]+)}{//\U$1};
    push @urls, map { "$sub$_" } qw( / /read /profile /2026/ /tag/foo /1234.html
        /data/edges /guidelines /__rpc_ctxpopup );
    push @urls, "$shouty/";
    push @urls, map { "http://localhost$_" } "/~$name{$who}/", "/~$name{$who}/read",
        "/users/$name{$who}/", "/users/$name{$who}/profile", "/~$name{$who}/data/edges";
}
push @urls, "https://no-such-user-here.$LJ::USER_DOMAIN/", 'http://localhost/~no_such_user_here/';

# The test DB has no S2 layers, so stop at the renderer and show what reached it.
no warnings 'redefine';
local *LJ::make_journal = sub {
    my ( $user, $view ) = @_;
    return "JOURNAL[" . ( ref $user ? $user->user : $user ) . "|$view]";
};
my $lookups      = 0;
my $orig_lookup  = \&DW::Routing::get_call_opts;
my $without_memo = sub {
    my $class     = shift;
    my $call_opts = $class->get_call_opts(@_);
    return $class->call_hash($call_opts) if defined $call_opts;
    return undef;
};
local *DW::Routing::get_call_opts = sub { $lookups++; return $orig_lookup->(@_) };
use warnings 'redefine';

my $json = JSON->new->canonical;

sub fetch {
    my ( $cb, $url ) = @_;
    LJ::start_request();
    $lookups = 0;
    my $res  = $cb->( GET $url );
    my $body = $res->content;

    # Hash order (attributes, JSON keys) and per-process counters vary between
    # two renders of the same page, so put them in a fixed form.
    $body =~ s/(lj_form_auth"? value=")[^"]+/$1X/g;
    $body =~ s/"form_auth":"[^"]+"/"form_auth":"X"/g;
    $body =~ s/LJWidget_\d+/LJWidget_N/g;
    $body =~
        s/(Object\.assign\(\w+, )(\{.*?\})(\);)/$1 . $json->encode( $json->decode($2) ) . $3/ge;
    $body =~ s{<(\w+)((?:\s+[\w:-]+=(?:"[^"]*"|'[^']*'))+)(\s*/?)>}
        {"<$1 " . join( ' ', sort $2 =~ /([\w:-]+=(?:"[^"]*"|'[^']*'))/g ) . "$3>"}ge;
    $body =~ s/(name='chal' type='hidden' value=')[^']+/$1X/g;

    # the not-found page picks a random heading
    $body =~ s{<h1>[^<]*</h1>}{<h1>X</h1>}g if $res->code == 404;

    return ( join( "\n", $res->code, $res->header('Location') // '-', $body ), $lookups );
}

test_psgi $app, sub {
    my $cb = shift;

    foreach my $url (@urls) {
        my ( $response, $count ) = fetch( $cb, $url );

        my ( $before, $before_count );
        {
            no warnings 'redefine';
            local *DW::Routing::call = $without_memo;
            ( $before, $before_count ) = fetch( $cb, $url );
        }
        is( $response, $before, "$url: same response" );

        # a second search only happens on subdomain pages the routes miss
        my $skipped = $before_count - $count;
        ok( $skipped == 0 || $skipped == 1, "$url: at most one search skipped" );
    }

    my ( $page, $count ) = fetch( $cb, "$base{plain}/" );
    like( $page, qr/^200\n-\nJOURNAL\[$name{plain}\|\]/, 'subdomain journal page renders' );
    is( $count, 1, 'subdomain journal page searches the routes once' );

    ( $page, $count ) = fetch( $cb, "http://localhost/~$name{plain}/" );
    like( $page, qr/^200\n-\nJOURNAL\[$name{plain}\|\]/, 'path journal page renders' );
    is( $count, 2, 'path journal page searches app then user routes' );

    ( $page, $count ) = fetch( $cb, "$base{plain}/data/edges" );
    like( $page, qr/^404\n/, 'user route on a subdomain still runs' );
    is( $count, 1, 'user route found on the first search' );
};

# Only calls with a username and a path remember misses: an API path missed
# without a version is still found with one in the same request.
{
    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://www.example.test/' ) );
    no warnings 'redefine';
    local *DW::Routing::call_hash = sub { return 'HIT' };
    is( DW::Routing->call( role => 'api', uri => '/file/new' ),
        undef, 'API path without a version' );
    is( DW::Routing->call( role => 'api', uri => '/file/new', apiver => 1 ),
        'HIT', 'same API path with a version still matches' );
}

# A matched user route runs again even when its handler returned undef, and a
# miss on one path does not hide a route on another.
{
    LJ::start_request();
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://www.example.test/' ) );
    my $runs = 0;
    no warnings 'redefine';
    local *DW::Routing::call_hash = sub { $runs++; return undef };
    DW::Routing->call( username => $name{plain}, uri => '/no-such-route' );
    DW::Routing->call( username => $name{plain}, uri => '/data/edges' ) for 1 .. 2;
    is( $runs, 2, 'matched handler that returned undef runs both times' );
}

done_testing();
