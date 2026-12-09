# t/synsuck-https.t
#
# HTTPS feed checks and creation through the safe user agent.
#
# Authors:
#      Mark Smith <mark@dreamwidth.org>
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use HTTP::Request::Common qw(GET POST);
use HTTP::Response;
use IO::Socket::INET;
use Plack::Test;
use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Feed;
use LJ::SynSuck;
use LJ::Test qw(temp_feed temp_user);

my $rss = q{<?xml version="1.0"?><rss version="2.0"><channel>
    <title>Fixture</title><link>https://example.test/</link><description>Feed</description>
    <item><title>News</title><link>https://example.test/news</link><guid>news</guid>
    <description>News</description></item></channel></rss>};

my $proxy = 'http://127.0.0.1:3128';
local %LJ::IMPORTER_PROXY = ( '127.0.0.3' => $proxy );

my ( @attempts, @sent );
my $alpn;
my $serve         = sub { response( 200, $rss, ETag => '"https"' ) };
my $get_useragent = \&LJ::get_useragent;
no warnings 'redefine';
local *LJ::get_useragent = sub {
    my $ua = $get_useragent->(@_);
    $ua->whitelisted_hosts( '127.0.0.3', '127.0.0.2' );
    $ua->add_handler(
        request_prepare => sub {
            push @attempts, $_[0]->uri->as_string;
            return;
        }
    );

    # Stop after routing and the private-host guard, before any network access.
    $ua->add_handler(
        request_send => sub {
            my ( $req, $ua ) = @_;
            push @sent, $req;
            $alpn = $ua->ssl_opts('SSL_alpn_protocols');
            return $serve->($req);
        }
    );
    return $ua;
};

sub response {
    my ( $status, $body, @headers ) = @_;
    my $res = HTTP::Response->new( $status, undef, \@headers, $body );
    $res->protocol('HTTP/1.1');
    return $res;
}

sub seed_feed {
    my ( $host, $scheme, $path ) = @_;
    my $feed = temp_feed();
    $path //= '/' . $feed->user;
    my $url = "$scheme://$host$path";
    LJ::get_db_writer()->do( 'UPDATE syndicated SET synurl=?, etag=?, lastmod=? WHERE userid=?',
        undef, $url, '"http"', 1700000000, $feed->id );
    return ( $feed, $url );
}

sub check_feed {
    my ($feed) = @_;
    @attempts = @sent = ();
    LJ::SynSuck::update_feed( LJ::Feed::synrow_select( userid => $feed->id ) );
    return LJ::Feed::synrow_select( userid => $feed->id );
}

subtest 'valid HTTPS feed through the configured proxy' => sub {
    my ($feed) = seed_feed( '127.0.0.3', 'http' );
    my $https  = 'https://127.0.0.3/' . $feed->user;
    my $row    = check_feed($feed);
    is_deeply( \@attempts, [$https], 'checked HTTPS once' );
    is( $sent[0]->{proxy}, $proxy, 'used the configured proxy' );
    is_deeply( $alpn, ['http/1.1'], 'offered HTTP/1.1 ALPN' );
    ok( !$sent[0]->header('If-None-Match') && !$sent[0]->header('If-Modified-Since'),
        'HTTPS probe omitted the HTTP validators' );
    is( $row->{synurl}, $https,    'stored HTTPS after processing the feed' );
    is( $row->{etag},   '"https"', 'stored the HTTPS validator' );
};

subtest 'only a local transport failure falls back to HTTP' => sub {

    # Release the port so the real HTTPS connection gets a refusal.
    my $port =
        IO::Socket::INET->new( LocalAddr => '127.0.0.2', LocalPort => 0, Listen => 1 )->sockport;
    my ( $feed, $http ) = seed_feed( "127.0.0.2:$port", 'http', '/feed' );
    my $https = "https://127.0.0.2:$port/feed";
    $serve = sub {
        return response( 304, '' ) if $_[0]->uri->scheme eq 'http';
        return;
    };
    my $row = check_feed($feed);
    is_deeply( \@attempts, [ $https, $http ], 'failed HTTPS retried over HTTP once' );
    ok( !$sent[0]->{proxy} && !$sent[1]->{proxy}, 'unconfigured host stayed direct' );
    is( $sent[1]->header('If-None-Match'), '"http"', 'fallback kept the original ETag' );
    is(
        $sent[1]->header('If-Modified-Since'),
        LJ::time_to_http(1700000000),
        'fallback kept the original timestamp'
    );
    is( $row->{laststatus}, 'notmodified', 'fallback response completed the check' );
    is( $row->{synurl},     $http,         'stored URL stayed HTTP' );

    $serve = sub {
        my $res = response( 500, 'Server error', 'Client-Warning' => 'Internal response' );
        $res->message("Can't connect to 127.0.0.2:$port");
        return $res;
    };
    check_feed($feed);
    is_deeply( \@attempts, [$https], 'server HTTP error did not trigger fallback' );
};

subtest 'private-host denial stays in force' => sub {
    my ($feed) = seed_feed( '127.0.0.1', 'http' );
    check_feed($feed);
    is_deeply(
        \@attempts,
        [ 'https://127.0.0.1/' . $feed->user ],
        'guard rejection did not trigger fallback'
    );
    is_deeply( \@sent, [], 'guard blocked the transport' );
};

subtest 'URL upgrades require a valid HTTPS feed and a free URL' => sub {
    my ( $http_feed, $http ) = seed_feed( '127.0.0.3', 'http' );
    seed_feed( '127.0.0.3', 'https', '/' . $http_feed->user );
    $serve = sub { response( 200, $rss, ETag => '"https"' ) };
    my $row = check_feed($http_feed);
    is( $row->{laststatus}, 'ok',     'the HTTP account still received feed entries' );
    is( $row->{synurl},     $http,    'the HTTP account kept its URL' );
    is( $row->{etag},       '"http"', 'the HTTP account kept its validator' );

    my ( $feed, $url ) = seed_feed( '127.0.0.3', 'http' );
    my $target = 'http://127.0.0.3/downgraded';
    $serve = sub {
        return response( 302, '', Location => $target )
            if $_[0]->uri->path eq '/' . $feed->user;
        return response( 200, $rss );
    };
    is( check_feed($feed)->{synurl}, $url, 'redirect back to HTTP left the URL unchanged' );

    $serve = sub { response( 200, '<!doctype html><html><title>Not a feed</title></html>' ) };
    is( check_feed($feed)->{synurl}, $url, 'an HTML response left the URL unchanged' );

    $serve = sub {
        return response( 302, '', Location => 'https://127.0.0.2/redirected' )
            if $_[0]->uri->path eq '/' . $feed->user;
        return response( 200, $rss );
    };
    $url =~ s/^http:/https:/;
    is( check_feed($feed)->{synurl}, $url, 'an HTTPS redirect upgrades the original URL' );
};

subtest 'feed creation reuses direct matches and discovered HTTPS feeds' => sub {
    my $app = do "$ENV{LJHOME}/app.psgi";
    die $@ unless ref $app eq 'CODE';
    local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'feedHttpsTest';
    local $LJ::DOMAIN                     = 'test.dw';
    local $LJ::ADMIN_EMAIL                = 'admin@test.dw';
    my $user = temp_user();
    my ( $http_feed, $http ) = seed_feed( '127.0.0.3', 'http' );
    seed_feed( '127.0.0.3', 'https', '/' . $http_feed->user );
    my ( $https_feed, $https ) = seed_feed( '127.0.0.3', 'https' );
    ( my $discovered = $https ) =~ s/^https:/http:/;
    my $page_path = '/page-' . $user->user;
    my $page_url  = "http://127.0.0.3$page_path";
    my $base      = 'http://localhost/feeds/?as=' . $user->user;

    $serve = sub {
        return response( 200, $rss ) if $_[0]->uri->path ne $page_path;
        return response( 200,
            qq{<link rel="alternate" type="application/rss+xml" href="$discovered">} );
    };
    test_psgi $app, sub {
        my ($send)      = @_;
        my $direct      = $send->( GET "$base&url=" . LJ::eurl($http) );
        my $direct_user = $http_feed->user;
        like(
            $direct->header('Location') // '',
            qr{/circle/\Q$direct_user\E/edit},
            'exact HTTP account wins over the HTTPS match'
        );

        my $existing   = $send->( GET "$base&url=" . LJ::eurl($discovered) );
        my $https_user = $https_feed->user;
        like(
            $existing->header('Location') // '',
            qr{/circle/\Q$https_user\E/edit},
            'HTTP URL reuses the existing HTTPS account'
        );

        my $form = $send->( GET "$base&url=" . LJ::eurl($page_url) );
        my ($token) = $form->content =~ /name=['"]lj_form_auth['"][^>]*value=['"]([^'"]+)/;
        ok( $token, 'feed naming form supplied a token' ) or return;

        my $acct = $user->user . 'x';
        my $add  = sub {
            $send->(
                POST $base,
                Content => [
                    'action:addcustom' => 1,
                    acct               => $acct,
                    userid             => $user->id,
                    lj_form_auth       => $token,
                    synurl             => $page_url,
                ]
            );
        };
        @attempts = ();
        my $added = $add->();
        like(
            $added->header('Location') // '',
            qr{/circle/\Q$https_user\E/edit},
            'discovery redirects to the existing HTTPS account'
        );
        ok( !LJ::load_user("${acct}_feed"), 'no duplicate account created' );
        ( my $https_page = $page_url ) =~ s/^http:/https:/;
        is_deeply( \@attempts, [$https_page], 'the discovery page was fetched over HTTPS' );

        $discovered = 'http://127.0.0.3/new-' . $user->user;
        ( my $new_https = $discovered ) =~ s/^http:/https:/;
        @attempts = ();
        $add->();
        is_deeply(
            \@attempts,
            [ $https_page, $new_https ],
            'the discovered feed was fetched over HTTPS'
        );
        my $new = LJ::load_user("${acct}_feed");
        ok( $new, 'new feed account created' ) or return;
        is( LJ::Feed::synrow_select( userid => $new->id )->{synurl},
            $new_https, 'creation stored the validated HTTPS feed URL' );
        $new->delete_and_purge_completely;
    };
};

done_testing;
