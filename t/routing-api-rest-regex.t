# t/routing-api-rest-regex.t
#
# Test that REST API endpoints are stored with precompiled patterns, and that
# API URIs still resolve to the same endpoint and path arguments.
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

use DW::Routing;

my @versions = sort keys %DW::Routing::api_rest_endpoints;
ok( !exists $DW::Routing::api_rest_endpoints{98}, "v98 is free for the replacement check" );
ok( scalar @versions,                             "REST endpoints are registered" );

# Every registered endpoint carries a compiled pattern, so a request does not
# compile one per endpoint from a string.
foreach my $ver (@versions) {
    my $eps = $DW::Routing::api_rest_endpoints{$ver};
    my @patterns =
        ref $eps eq 'ARRAY'
        ? map { $_->{regex} } @$eps
        : keys %$eps;
    my $compiled = grep { ref $_ eq 'Regexp' } @patterns;
    ok( scalar @patterns, "v$ver has REST endpoints" );
    is( $compiled, scalar @patterns, "v$ver: every REST endpoint has a compiled pattern" );
    my %seen;
    is( scalar( grep { !$seen{$_}++ } @patterns ), scalar @patterns, "v$ver: no pattern twice" );
}

# Registering the same pattern again replaces the endpoint, as the hash did.
DW::Routing->register_api_rest_endpoint( '^/zz-replace/([^/]+)$', 'first',  {}, version => 98 );
DW::Routing->register_api_rest_endpoint( '^/zz-replace/([^/]+)$', 'second', {}, version => 98 );
{
    my $opts = DW::Routing->get_call_opts( uri => '/api/v98/zz-replace/x' );
    is( $opts->{__hash}->{sub}, 'second', "the later registration wins" );
    is_deeply( $opts->subpatterns, ['x'], "and gets the path argument" );
    my $eps = $DW::Routing::api_rest_endpoints{98};
    is( ref $eps eq 'ARRAY' ? scalar @$eps : scalar keys %$eps, 1, "only one endpoint is kept" );
}

# uri => [ API path name, path arguments ], or undef for no match. A path with
# no arguments gets (1), the list value of a successful match with no groups.
my @table = (
    [ '/api/v1/spec'                 => [ '/spec',                           [1] ] ],
    [ '/api/v1/comments/screening'   => [ '/comments/screening',             [1] ] ],
    [ '/api/v1/comments/settings'    => [ '/comments/settings',              [1] ] ],
    [ '/api/v1/users/bob/icons'      => [ '/users/{username}/icons',         ['bob'] ] ],
    [ '/api/v1/users/bob/icons/12'   => [ '/users/{username}/icons/{picid}', [ 'bob', 12 ] ] ],
    [ '/api/v1/journals/bob/entries' => [ '/journals/{username}/entries',    ['bob'] ] ],
    [
        '/api/v1/journals/bob/entries/34' =>
            [ '/journals/{username}/entries/{entry_id}', [ 'bob', 34 ] ]
    ],
    [ '/api/v1/journals/bob/accesslists' => [ '/journals/{username}/accesslists', ['bob'] ] ],
    [
        '/api/v1/journals/bob/accesslists/5' =>
            [ '/journals/{username}/accesslists/{accesslistid}', [ 'bob', 5 ] ]
    ],
    [ '/api/v1/journals/bob/tags'          => [ '/journals/{username}/tags',          ['bob'] ] ],
    [ '/api/v1/journals/bob/xpostaccounts' => [ '/journals/{username}/xpostaccounts', ['bob'] ] ],
    [ '/api/v1/journals/bob/inbox'         => [ '/journals/{username}/inbox',         ['bob'] ] ],
    [
        '/api/v1/journals/bob/inbox/items/7' =>
            [ '/journals/{username}/inbox/items/{item_id}', [ 'bob', 7 ] ]
    ],
    [
        '/api/v1/journals/bob/inbox/items/7/read' =>
            [ '/journals/{username}/inbox/items/{item_id}/read', [ 'bob', 7 ] ]
    ],
    [ '/api/v1/users/bob/icons/notanumber' => undef ],
    [ '/api/v1/users/bob/icons/12/extra'   => undef ],
    [ '/api/v1/nothing/here'               => undef ],
    [ '/api/v99/spec'                      => undef ],
);

foreach my $row (@table) {
    my ( $uri, $want ) = @$row;
    my $opts = DW::Routing->get_call_opts( uri => $uri );
    if ($want) {
        ok( $opts, "$uri resolves" ) or next;
        is( $opts->{__hash}->{class}->{path}->{name}, $want->[0], "$uri goes to $want->[0]" );
        is_deeply( $opts->subpatterns, $want->[1], "$uri path arguments" );
    }
    else {
        ok( !$opts, "$uri does not resolve" );
    }
}

done_testing();
