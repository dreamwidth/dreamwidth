#!/usr/bin/perl
#
# t/feed-not-modified-skips-text.t
#
# A conditional feed request that ends in 304 Not Modified must not load the
# entry bodies, and the full feed must be unchanged.
#
# Authors:
#     SAPHID <saphid@users.noreply.github.com>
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
use HTTP::Date qw(str2time time2str);
use HTTP::Request::Common qw(GET);
use Plack::Test;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user);
use DW::Controller::Journal;
use DW::Request::Plack;

my $u = temp_user();
$u->update_self( { status => 'A' } );
$u->t_post_fake_entry( subject => 'Conditional feed subject' );
my $base = 'http://localhost/data';

# Same HTTP-level harness as t/plack-journal-feeds.t: the normal Plack request
# object, without the vhost policy that sits outside feed rendering.
my $app = sub {
    my ($env) = @_;
    DW::Request->reset;
    LJ::start_request();
    my $r = DW::Request::Plack->new($env);
    $r->status(200);
    my $ret = DW::Controller::Journal->render(
        user => $u->user,
        uri  => $r->uri,
        args => $r->query_string,
    );
    $r->status($ret) if defined $ret && !ref $ret && $ret > 0;
    return $ret if ref $ret;
    return $r->res;
};

no warnings 'redefine';
local *DW::Routing::call = sub { return undef };
local *LJ::get_cap       = sub { return $_[1] eq 'userdomain' ? 1 : 0 };

# Count entry-body loads, passing every call through to the real loader.
my $text_loads   = 0;
my $get_logtext2 = \&LJ::get_logtext2;
local *LJ::get_logtext2 = sub { $text_loads++; return $get_logtext2->(@_) };

# lastBuildDate/updated is the wall-clock time of the request, so it is the
# only part of two full renders that may legitimately differ.
sub stable_body {
    my $body = $_[0];
    $body =~ s{<lastBuildDate>[^<]*</lastBuildDate>}{<lastBuildDate/>}g;
    $body =~ s{(<feed\b.*?<updated>)[^<]*(</updated>)}{$1$2}s;
    return $body;
}

test_psgi $app, sub {
    my $cb = shift;

    foreach my $type (qw( rss atom )) {
        $text_loads = 0;
        my $full = $cb->( GET "$base/$type" );
        is( $full->code, 200, "$type: unconditional request renders" );
        like( $full->content, qr/This is a test post from/, "$type: feed includes the body" );
        is( $text_loads, 1, "$type: unconditional request loads entry bodies once" );

        my $last_modified = $full->header('Last-Modified');
        ok( $last_modified,                 "$type: feed sends Last-Modified" );
        ok( !defined $full->header('ETag'), "$type: feed sends no ETag" );

        $text_loads = 0;
        my $current = $cb->( GET "$base/$type", 'If-Modified-Since' => $last_modified );
        is( $current->code,    304, "$type: current If-Modified-Since returns 304" );
        is( $current->content, '',  "$type: 304 has no body" );
        is( $current->header('Last-Modified'), $last_modified, "$type: 304 repeats Last-Modified" );
        is( $text_loads, 0, "$type: 304 does not load entry bodies" );

        $text_loads = 0;
        my $older = time2str( str2time($last_modified) - 86400 );
        my $stale = $cb->( GET "$base/$type", 'If-Modified-Since' => $older );
        is( $stale->code, 200, "$type: older If-Modified-Since renders the feed" );
        is( $text_loads,  1,   "$type: changed feed loads entry bodies once" );
        is( $stale->header('Last-Modified'),
            $last_modified, "$type: changed feed sends the same Last-Modified" );
        is(
            $stale->header('Content-Type'),
            $full->header('Content-Type'),
            "$type: changed feed sends the same Content-Type"
        );
        is(
            stable_body( $stale->content ),
            stable_body( $full->content ),
            "$type: changed feed body matches the unconditional body"
        );
    }
};

done_testing;
