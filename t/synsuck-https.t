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

use File::Temp qw(tempfile);
use HTTP::Request::Common qw(GET POST);
use HTTP::Response;
use IO::Compress::Gzip qw(gzip);
use IO::Socket::INET;
use IO::Socket::SSL;
use IO::Socket::SSL::Utils qw(CERT_create PEM_cert2file);
use POSIX ();
use Plack::Test;
use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::Feed;
use LJ::SynSuck;
use LJ::Test qw(temp_feed temp_user);
use DW::Task::SynSuck;

my $rss = q{<?xml version="1.0"?><rss version="2.0"><channel>
    <title>Fixture</title><link>https://example.test/</link><description>Feed</description>
    <item><title>News</title><link>https://example.test/news</link><guid>news</guid>
    <description>News</description></item></channel></rss>};

my $proxy = 'http://127.0.0.1:3128';
local %LJ::IMPORTER_PROXY = ( '127.0.0.3' => $proxy );

my ( @attempts, @sent, @tls_modes );
my $alpn;
my $ca_file;
my $serve         = sub { response( 200, $rss, ETag => '"https"' ) };
my $get_useragent = \&LJ::get_useragent;
no warnings 'redefine';
local *LJ::get_useragent = sub {
    my $ua = $get_useragent->(@_);
    $ua->ssl_opts( SSL_ca_file => $ca_file ) if $ca_file;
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
            push @tls_modes, [ map { $ua->ssl_opts($_) } qw(verify_hostname SSL_verify_mode) ];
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
    @attempts = @sent = @tls_modes = ();
    LJ::SynSuck::update_feed( LJ::Feed::synrow_select( userid => $feed->id ) );
    return LJ::Feed::synrow_select( userid => $feed->id );
}

subtest 'valid HTTPS feed through the configured proxy' => sub {
    my ($feed) = seed_feed( '127.0.0.3', 'http' );
    my $https  = 'https://127.0.0.3/' . $feed->user;
    my $row    = check_feed($feed);
    is_deeply( \@attempts, [$https], 'checked HTTPS once' );
    is( $sent[0]->{proxy}, $proxy, 'used the configured proxy' );
    is_deeply( \@tls_modes, [ [ 1, SSL_VERIFY_PEER ] ], 'verified the proxied probe' );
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

    for my $error ( 'Header read failed: Connection reset',
        'Entity body read failed: Connection reset' )
    {
        $serve = sub {
            return response( 304, '' ) if $_[0]->uri->scheme eq 'http';
            return HTTP::Response->new( 500, $error, [ 'Client-Warning' => 'Internal response' ] )
                if $error =~ /^Header/;
            my $res = response( 200, '' );
            $res->{feed_read_error} = $error;
            return $res;
        };
        is( check_feed($feed)->{laststatus}, 'notmodified', "$error used the HTTP response" );
        is_deeply( \@attempts, [ $https, $http ], "$error retried once" );
    }

    $serve = sub {
        my $res = response( 500, 'Server error', 'Client-Warning' => 'Internal response' );
        $res->message("Can't connect to 127.0.0.2:$port");
        return $res;
    };
    check_feed($feed);
    is_deeply( \@attempts, [$https], 'server HTTP error did not trigger fallback' );

    local $LJ::IMPORTER_PROXY{'127.0.0.2'} = $proxy;
    $serve = sub {
        return HTTP::Response->new(
            500,
            "Can't connect to 127.0.0.2:$port",
            [ 'Client-Warning' => 'Internal response' ]
        );
    };
    check_feed($feed);
    is_deeply( \@attempts, [$https], 'did not retry HTTPS through the proxy with HTTP validators' );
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

subtest 'only automatic HTTPS probes require verified TLS' => sub {
    my @ca       = CERT_create( CA     => 1 );
    my @matching = CERT_create( issuer => \@ca, subjectAltNames => [ [ 'IP', '127.0.0.2' ] ] );
    my @wrong    = CERT_create( issuer => \@ca, subjectAltNames => [ [ 'IP', '127.0.0.3' ] ] );
    my ( $fh, $trust ) = tempfile( UNLINK => 1 );
    close $fh;
    PEM_cert2file( $ca[0], $trust );

    for my $case (
        [ 'http',  \@matching, undef,  0, 'untrusted chain' ],
        [ 'http',  \@wrong,    $trust, 0, 'wrong host' ],
        [ 'http',  \@matching, $trust, 1, 'verified TLS' ],
        [ 'https', \@matching, undef,  1, 'existing HTTPS' ],
        )
    {
        my ( $scheme, $credentials, $trust_file, $secure, $label ) = @$case;
        $ca_file = $trust_file;
        my $listener =
            IO::Socket::INET->new( LocalAddr => '127.0.0.2', LocalPort => 0, Listen => 1 )
            or die "listen: $!";
        my $port = $listener->sockport;
        my $pid  = fork // die "fork: $!";
        unless ($pid) {
            my $client = $listener->accept or POSIX::_exit(1);
            IO::Socket::SSL->start_SSL(
                $client,
                SSL_server => 1,
                SSL_cert   => $credentials->[0],
                SSL_key    => $credentials->[1]
            ) or POSIX::_exit(0);
            while ( defined( my $line = <$client> ) ) { last if $line eq "\r\n"; }
            print $client "HTTP/1.1 200 OK\r\nContent-Length: " . length($rss) . "\r\n\r\n" . $rss;
            close $client;
            POSIX::_exit(0);
        }
        close $listener;
        $serve = sub { return $_[0]->uri->scheme eq 'http' ? response( 304, '' ) : undef; };
        my ( $feed, $url ) = seed_feed( "127.0.0.2:$port", $scheme, '/tls' );
        ( my $https = $url ) =~ s/^http:/https:/;
        my $row = check_feed($feed);
        kill 'TERM', $pid;
        waitpid $pid, 0;
        is( $row->{synurl}, $secure ? $https : $url, "$label stored the expected URL" );
        is(
            $row->{laststatus},
            $secure ? 'ok' : 'notmodified',
            "$label completed the expected request"
        );
        is_deeply(
            \@tls_modes,
            $scheme eq 'https' ? [ [ 0, 0 ] ]
            : $secure          ? [ [ 1, SSL_VERIFY_PEER ] ]
            : [ [ 1, SSL_VERIFY_PEER ], [ 0, 0 ] ],
            "$label used the expected verification policy"
        );
    }
    $ca_file = undef;
};

subtest 'only local body-read failures trigger an HTTP retry' => sub {
    my $listener = IO::Socket::INET->new( LocalAddr => '127.0.0.2', LocalPort => 0, Listen => 1 )
        or die "listen: $!";
    my $port = $listener->sockport;
    my $encoded;
    gzip( \$rss => \$encoded ) or die 'could not encode the feed fixture';
    my @replies = (
        "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n4\r\n<rss\r\n",
        sprintf(
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n%x\r\n%sbad\r\n",
            length($rss), $rss
        ),
        sprintf(
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n%x\r\n%s",
            length($rss) + 10, $rss
        ),
        "HTTP/1.1 200 OK\r\nContent-Encoding: gzip\r\nContent-Length: "
            . ( length($encoded) + 10 )
            . "\r\n\r\n"
            . $encoded,
        "HTTP/1.1 200 OK\r\nClient-Aborted: die\r\nX-Died: read timeout\r\nContent-Length: "
            . length($rss)
            . "\r\n\r\n"
            . $rss,
        sprintf(
"HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n%x\r\n%s\r\n0\r\nClient-Aborted: max_size\r\nX-Died: read timeout\r\n\r\n",
            length($rss), $rss
        ),
        "HTTP/1.1 200 OK\r\nContent-Length: 1500\r\n\r\n" . ( 'x' x 1500 ),
    );
    my $pid = fork // die "fork: $!";
    unless ($pid) {
        for my $reply (@replies) {
            my $client = $listener->accept or POSIX::_exit(1);
            while ( defined( my $line = <$client> ) ) { last if $line eq "\r\n"; }
            print $client $reply;
            close $client;
        }
        POSIX::_exit(0);
    }
    close $listener;

    # Exercise LWP's real body collector against the local plain HTTP fixture.
    my $https_protocol = LWP::Protocol::implementor('https');
    LWP::Protocol::implementor( https => 'LWP::Protocol::http' );
    $serve = sub { return $_[0]->uri->scheme eq 'http' ? response( 304, '' ) : undef; };
    local $LJ::SYNSUCK_MAX_SIZE = 1;
    my ( $feed, $http ) = seed_feed( "127.0.0.2:$port", 'http', '/body' );
    my $https = "https://127.0.0.2:$port/body";
    for my $failure ( 'missing chunk header', 'missing chunk newline', 'EOF inside a chunk' ) {
        my $row = check_feed($feed);
        is( $row->{laststatus}, 'notmodified', "used HTTP after $failure" );
        is_deeply( \@attempts, [ $https, $http ], "retried exactly once after $failure" );
        is( $row->{synurl}, $http, "retained the HTTP URL after $failure" );
        LJ::get_db_writer()
            ->do( 'UPDATE syndicated SET synurl=? WHERE userid=?', undef, $http, $feed->id );
    }
    is( check_feed($feed)->{laststatus},
        'notmodified', 'short fixed-length response used HTTP fallback' );
    is_deeply( \@attempts, [ $https, $http ], 'short fixed-length response retried exactly once' );
    is( check_feed($feed)->{synurl},
        $https, 'server-supplied diagnostic headers did not prevent the upgrade' );
    is_deeply( \@attempts, [$https], 'server-supplied diagnostic headers did not trigger a retry' );
    LJ::get_db_writer()
        ->do( 'UPDATE syndicated SET synurl=? WHERE userid=?', undef, $http, $feed->id );
    is( check_feed($feed)->{synurl}, $https, 'server trailers did not prevent the upgrade' );
    is_deeply( \@attempts, [$https], 'server trailers did not trigger a retry' );
    LJ::get_db_writer()
        ->do( 'UPDATE syndicated SET synurl=? WHERE userid=?', undef, $http, $feed->id );
    is( check_feed($feed)->{laststatus}, 'toobig', 'the size limit still applies' );
    is_deeply( \@attempts, [$https], 'size abort did not trigger a retry' );
    LWP::Protocol::implementor( https => $https_protocol );
    kill 'TERM', $pid;
    waitpid $pid, 0;
};

subtest 'upgraded URLs respect the storage width' => sub {
    $serve = sub { response( 200, $rss, ETag => '"https"' ) };
    for my $length ( 255, 254 ) {
        my $prefix = 'http://127.0.0.3/';
        my ( $feed, $http ) =
            seed_feed( '127.0.0.3', 'http', '/' . ( 'a' x ( $length - length($prefix) ) ) );
        ( my $https = $http ) =~ s/^http:/https:/;
        my $row = eval { check_feed($feed) };
        ok( $row, 'completed the check' ) or do { diag($@); next; };
        is_deeply( \@attempts, [$https], 'checked HTTPS regardless of storage width' );
        is( $row->{laststatus}, 'ok', 'processed valid HTTPS entries' );
        is( $row->{synurl}, $length == 254 ? $https : $http, 'wrote HTTPS only when it fit' );
        is(
            $row->{etag},
            $length == 254 ? '"https"' : '"http"',
            'kept validators for the stored scheme'
        );

        if ( $length == 255 ) {
            LJ::get_db_writer()->do( 'UPDATE syndicated SET fuzzy_token=? WHERE userid=?',
                undef, 'previous-token', $feed->id );
            DW::Task::SynSuck->new( { userid => $feed->id } )->work;
            is( LJ::Feed::synrow_select( userid => $feed->id )->{fuzzy_token},
                'previous-token',
                'worker retained the previous token when the new token did not fit' );
        }
    }
};

subtest 'URL upgrades require a valid HTTPS feed and a free URL' => sub {
    my ( $http_feed, $http ) = seed_feed( '127.0.0.3', 'http' );
    my ($winner) = seed_feed( '127.0.0.3', 'https' );
    ( my $claimed_url = $http ) =~ s/^http:/https:/;
    $serve = sub { response( 200, $rss, ETag => '"https"' ) };
    my $row;
    {
        # Let another account claim the URL immediately before the worker's write.
        my $db_do = \&DBI::db::do;
        local *DBI::db::do = sub {
            my ( $dbh, $sql ) = @_;
            $db_do->(
                $dbh, 'UPDATE syndicated SET synurl=? WHERE userid=?',
                undef, $claimed_url, $winner->id
            ) if $sql =~ /SET synurl=\?, lastmod=NULL/;
            goto &$db_do;
        };
        $row = eval { check_feed($http_feed) };
        ok( $row, 'the losing worker completed the check' ) or diag($@);
    }
    is( LJ::Feed::synrow_select( userid => $winner->id )->{synurl},
        $claimed_url, 'winner kept the claimed URL' );
    is( $row && $row->{laststatus}, 'ok',     'the HTTP account still received feed entries' );
    is( $row && $row->{synurl},     $http,    'the HTTP account kept its URL' );
    is( $row && $row->{etag},       '"http"', 'the HTTP account kept its validator' );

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

    my ($edited) = seed_feed( '127.0.0.3', 'http' );
    my $replacement = 'https://127.0.0.3/replacement-' . $edited->user;
    $serve = sub {
        LJ::get_db_writer()->do( 'UPDATE syndicated SET synurl=? WHERE userid=?',
            undef, $replacement, $edited->id );
        return response( 200, $rss );
    };
    my $after_edit = check_feed($edited);
    is( $after_edit->{synurl}, $replacement, 'a stale probe did not replace an edited URL' );
    is( $after_edit->{etag},   '"http"',     'a stale probe did not overwrite polling metadata' );
};

subtest 'late account initialization failure leaves the feed URL available' => sub {
    my $name = temp_user()->user . 'late';
    my $url  = "https://127.0.0.3/$name";
    my $dbh  = LJ::get_db_writer();
    my ( $created, $userid );
    {
        my $load = \&LJ::load_userid;
        local *LJ::load_userid = sub {
            if ( ( $_[1] // '' ) eq 'force' ) {
                ($userid) = @_;
                return;
            }
            goto &$load;
        };
        $created = LJ::User->create_syndicated( user => $name, feedurl => $url );
    }
    ok( !$created, 'failed account lookup aborted creation' );
    is(
        $dbh->selectrow_array(
            'SELECT m.user FROM useridmap m JOIN userusage u USING (userid) WHERE m.userid=?',
            undef, $userid
        ),
        $name,
        'failure happened after the global inserts'
    );
    ok( !LJ::Feed::synurl_owner( $dbh, $url ), 'failure did not publish the feed URL' );

    my $retried = LJ::User->create_syndicated( user => $name . 'x', feedurl => $url );
    ok( $retried, 'the URL can be used for another creation attempt' );
    $retried->delete_and_purge_completely if $retried;
    my $unfinished = LJ::load_userid( $userid, 'force' );
    $unfinished->delete_and_purge_completely if $unfinished;
};

subtest 'feed creation reuses direct matches and discovered HTTPS feeds' => sub {
    my $app = do "$ENV{LJHOME}/app.psgi";
    die $@ unless ref $app eq 'CODE';
    local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'feedHttpsTest';
    local $LJ::DOMAIN                     = 'test.dw';
    local $LJ::ADMIN_EMAIL                = 'admin@test.dw';
    my $user = temp_user();
    my ( $http_feed, $http ) = seed_feed( '127.0.0.3', 'http' );
    my ($https_twin) = seed_feed( '127.0.0.3', 'https', '/' . $http_feed->user );
    my ( $https_feed, $https ) = seed_feed( '127.0.0.3', 'https', '/' . $user->user . '#posts' );
    ( my $discovered = $https ) =~ s/^https:/http:/;
    my $old_https_url = $discovered;
    my $page_path     = '/page-' . $user->user;
    my $page_url      = "http://127.0.0.3$page_path";
    my $base          = 'http://localhost/feeds/?as=' . $user->user;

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

        $acct = $user->user . 'y';
        my $long_prefix = 'http://127.0.0.3/long-' . $user->user;
        $discovered = $long_prefix . ( 'x' x ( 255 - length($long_prefix) ) );
        $add->();
        my $long_feed = LJ::load_user("${acct}_feed");
        ok( $long_feed, 'created account using the HTTPS response for a maximum-width HTTP URL' );
        if ($long_feed) {
            my $saved = LJ::Feed::synrow_select( userid => $long_feed->id );
            is( $saved && $saved->{synurl},
                $discovered, 'creation kept the maximum-width HTTP URL' );
            $long_feed->delete_and_purge_completely;
        }

        $acct = $user->user . 'z';
        my ($winner) = seed_feed( '127.0.0.3', 'https' );
        my $race_path = '/race-' . $user->user;
        $discovered = "http://127.0.0.3$race_path";
        my $dbh       = LJ::get_db_writer();
        my $alias     = "${acct}_feed\@$LJ::USER_DOMAIN";
        my $recipient = 'existing@example.test';
        $dbh->do( 'INSERT INTO email_aliases (alias, rcpt) VALUES (?, ?)',
            undef, $alias, $recipient )
            or die $dbh->errstr;
        my $page_response = $serve;
        $serve = sub {
            if ( $_[0]->uri->path eq $race_path ) {
                LJ::get_db_writer()->do( 'UPDATE syndicated SET synurl=? WHERE userid=?',
                    undef, "https://127.0.0.3$race_path", $winner->id );
            }
            return $page_response->(@_);
        };
        my ( $lost, $loser );
        {
            my $create = \&LJ::User::create;
            local *LJ::User::create = sub {
                my $u = $create->(@_);
                $loser = $u if $u && $u->user eq "${acct}_feed";
                return $u;
            };
            $lost = $add->();
        }
        my $winner_user = $winner->user;
        like(
            $lost->header('Location') // '',
            qr{/circle/\Q$winner_user\E/edit},
            'creation redirects to the account that claimed the URL during the fetch'
        );
        ok( !LJ::load_user("${acct}_feed"), 'the losing account released its username' );
        is(
            $dbh->selectrow_array( 'SELECT rcpt FROM email_aliases WHERE alias=?', undef, $alias ),
            $recipient,
            'the pre-existing username alias survived'
        );
        $dbh->do( 'DELETE FROM email_aliases WHERE alias=?', undef, $alias );
        is( LJ::Feed::synrow_select( userid => $winner->id )->{synurl},
            "https://127.0.0.3$race_path", 'the winning account still owns its URL' );
        if ( ok( $loser, 'the losing account had completed initialization' ) ) {
            ok( !LJ::load_userid( $loser->id ), 'the losing account ID was evicted' );
            my $cluster = LJ::get_cluster_master($loser);
            for my $table (qw(userlog userproplite2)) {
                is(
                    $cluster->selectrow_array(
                        "SELECT COUNT(*) FROM $table WHERE userid=?",
                        undef, $loser->id
                    ),
                    0,
                    "rollback removed the losing account's $table rows"
                );
            }
            is(
                $dbh->selectrow_array(
                    'SELECT COUNT(*) FROM password2 WHERE userid=?',
                    undef, $loser->id
                ),
                0,
                "rollback removed the losing account's password hash"
            );
        }
        $discovered = 'http://127.0.0.3/another-' . $user->user;
        $add->();
        my $retried = LJ::load_user("${acct}_feed");

        if ($retried) {
            my $saved = LJ::Feed::synrow_select( userid => $retried->id );
            ( my $retried_url = $discovered ) =~ s/^http:/https:/;
            is( $saved && $saved->{synurl},
                $retried_url, 'the released name can create a feed for another URL' );
            $retried->delete_and_purge_completely;
        }
        else {
            fail('the released name can create a feed for another URL');
        }

        subtest 'feed pings follow the same URL matching order' => sub {
            my $dbh = LJ::get_db_writer();
            $dbh->do(
'UPDATE syndicated SET checknext=DATE_ADD(NOW(), INTERVAL 1 DAY), failcount=4 WHERE userid=?',
                undef, $_->id
            ) for ( $http_feed, $https_twin, $https_feed );
            my $ping = 'http://localhost/misc/feedping';
            @attempts = ();
            ok( $send->( POST $ping, Content => [ feed => $http ] )->is_success,
                'exact URL accepted' );
            ok( $send->( POST $ping, Content => [ feed => $old_https_url ] )->is_success,
                'original HTTP URL accepted after the scheme upgrade' );
            for my $feed ( $http_feed, $https_feed ) {
                my ( $due, $failcount ) = $dbh->selectrow_array(
                    'SELECT checknext <= NOW(), failcount FROM syndicated WHERE userid=?',
                    undef, $feed->id );
                ok( $due && !$failcount, $feed->user . ' was scheduled and its failures cleared' );
            }
            is( LJ::Feed::synrow_select( userid => $https_twin->id )->{failcount},
                4, 'HTTPS account was skipped when the exact HTTP account existed' );
            is_deeply( \@attempts, [], 'ping scheduled the work without fetching a feed' );
        };
    };
};

done_testing;
