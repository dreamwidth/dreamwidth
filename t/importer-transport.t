# t/importer-transport.t
#
# Tests what the real LiveJournal transport writes to the job's log when an XML-RPC
# attempt goes wrong (the status line and error as they came), which of its requests go
# through a configured proxy, that they offer ALPN, and how each request is counted. Nothing
# here connects beyond this host.
#
# Authors:
#      Mark Smith <mark@dreamwidth.org>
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

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use lib "$ENV{LJHOME}/t/lib";
use DW::Test::Importer qw( metrics_of );
use File::Temp;
use HTTP::Response;
use IO::Socket::INET;
use LWP::UserAgent;

use DW::Importer::Logger;
use DW::Importer::Source::LiveJournal::Transport;

sub transport_and_logger {
    my ($hostname) = @_;
    my $logger     = DW::Importer::Logger->in_memory;
    my $transport  = DW::Importer::Source::LiveJournal::Transport->new(
        data => { hostname => $hostname, username => 'someone', password_md5 => 'x', userid => 1 },
        logger => $logger,
    );
    return ( $transport, $logger );
}

# a refused connection ---------------------------------------------------------------------
{
    # the listener is gone as soon as we have its port, so connecting is refused at once
    my $port =
        IO::Socket::INET->new( LocalAddr => '127.0.0.1', LocalPort => 0, Listen => 1 )->sockport;

    my ( $transport, $logger ) = transport_and_logger("127.0.0.1:$port");
    ok( $transport->xmlrpc('getusertags')->{fault}, 'an unreachable site is a fault' );

    my @logged =
        grep { /getchallenge attempt \d+: .*Connection refused/ } $logger->messages;
    is( scalar @logged, 4, 'every attempt is logged with why it failed' );
}

# replies ----------------------------------------------------------------------------------

sub xml_reply {
    my ( $code, $reason, $body ) = @_;
    return HTTP::Response->new( $code, $reason, [ 'Content-Type' => 'text/xml' ], $body );
}

# a result that does for both calls: the challenge, then the session
my $result =
      '<?xml version="1.0"?><methodResponse><params><param><value><struct>'
    . '<member><name>challenge</name><value><string>abc</string></value></member>'
    . '<member><name>ljsession</name><value><string>a-session</string></value></member>'
    . '</struct></value></param></params></methodResponse>';

# a reply that can't be parsed
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub {
        my ( $ua, $request ) = @_;
        return xml_reply( 200, 'OK', $result ) if $request->content =~ /getchallenge/;
        return xml_reply( 200, 'OK', '<?xml version="1.0"?><methodResponse>database on fire' );
    };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    $transport->xmlrpc('sessiongenerate');

    my @logged =
        grep { /sessiongenerate attempt \d+: .*200 OK.*database on fire/s } $logger->messages;
    is( scalar @logged, 4, 'every unreadable reply is logged with what it said' );
}

# an HTTP error with nothing usable in it
{
    no warnings 'redefine';
    local *LWP::UserAgent::request =
        sub { return xml_reply( 503, 'Try Much Later', '<html>busy' ) };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    $transport->xmlrpc('getusertags');

    my @logged = grep { /getchallenge attempt \d+: .*503 Try Much Later/ } $logger->messages;
    is( scalar @logged, 4, 'every attempt is logged with the status and reason' );
}

# an HTTP error that carries an XML-RPC fault
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub {
        return xml_reply( 403, 'Forbidden',
                  '<?xml version="1.0"?><methodResponse><fault><value><struct>'
                . '<member><name>faultCode</name><value><int>1</int></value></member>'
                . '<member><name>faultString</name><value><string>Go away</string></value></member>'
                . '</struct></value></fault></methodResponse>' );
    };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    is( $transport->xmlrpc('getusertags')->{faultString},
        'Go away', 'the site\'s fault is still what is returned' );
    like(
        join( "\n", $logger->messages ),
        qr/getchallenge attempt 1: .*403 Forbidden/,
        'and the status is logged'
    );
}

# an HTTP error that carries a result, which is still used
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub { return xml_reply( 403, 'Forbidden', $result ) };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    is( $transport->xmlrpc('sessiongenerate')->{ljsession}, 'a-session', 'the result is returned' );

    my @logged = grep { /attempt 1: .*403 Forbidden/ } $logger->messages;
    is( scalar @logged, 2, 'both calls are logged' );
}

# a reply that stopped part way
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub {
        my $response = xml_reply( 200, 'OK', '<?xml version="1.0"?><methodRes' );
        $response->header( 'X-Died' => 'read failed: Connection reset by peer' );
        return $response;
    };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    $transport->xmlrpc('getusertags');

    my @logged = grep { /attempt \d+: .*read failed: Connection reset by peer/ } $logger->messages;
    is( scalar @logged, 4, 'every attempt is logged with why reading the reply failed' );
}

# which requests use a proxy ---------------------------------------------------------------

# one request by each of the transport's three methods
sub fetch_each_way {
    my ($transport) = transport_and_logger('remote.example');

    no warnings 'redefine';
    local *DW::Importer::Source::LiveJournal::Transport::session = sub { 'a-session' };

    # the real agent looks the target up in DNS before it connects
    local *LJ::get_useragent = sub { return LWP::UserAgent->new };

    $transport->xmlrpc('getusertags');
    $transport->comment_export( 'comment_meta', 0, 1, sub { } );
    $transport->get( 'http://someone.remote.example/data/foaf', role => 'userpic' );
}

{
    # a stand-in proxy that notes each request line and refuses it
    my $listener = IO::Socket::INET->new( LocalAddr => '127.0.0.1', LocalPort => 0, Listen => 5 )
        or die "can't listen: $!";
    my $seen = File::Temp->new;
    my $pid  = fork // die "can't fork: $!";
    unless ($pid) {
        while ( my $client = $listener->accept ) {
            my $request = <$client>;
            while ( defined( my $line = <$client> ) ) { last if $line eq "\r\n" }
            open my $fh, '>>', $seen->filename or die "can't note request: $!";
            print $fh $request;
            close $fh;
            print $client "HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n";
        }
    }

    local %LJ::IMPORTER_PROXY = ( 'remote.example' => 'http://127.0.0.1:' . $listener->sockport );
    fetch_each_way();
    kill 'TERM', $pid;
    waitpid $pid, 0;

    open my $fh, '<', $seen->filename or die "can't read requests: $!";
    is_deeply(
        [ map { /^(\S+ \S+)/ } <$fh> ],
        [
            ('CONNECT remote.example:443') x 4,
            'CONNECT www.remote.example:443',
            'CONNECT someone.remote.example:443',
        ],
        'the domain and its subdomains go through the proxy, http as https'
    );
}

{
    local %LJ::IMPORTER_PROXY = ( 'elsewhere.example' => 'http://127.0.0.1:1' );

    # note where LWP connects, without connecting
    my @connected;
    no warnings 'redefine';
    local *LWP::Protocol::http::_new_socket = sub {
        my ( undef, $host, $port ) = @_;
        push @connected, "$host:$port";
        die "not connecting\n";
    };
    fetch_each_way();

    is_deeply(
        \@connected,
        [ ('remote.example:443') x 4, 'www.remote.example:443', 'someone.remote.example:80' ],
        'other domains are contacted directly, with the URL as it was'
    );
}

{
    # LiveJournal drops TLS handshakes that offer no ALPN, proxy or not
    local %LJ::IMPORTER_PROXY;

    my @offered;
    no warnings 'redefine';
    local *LWP::Protocol::http::_new_socket = sub {
        my ( $protocol, $host, $port ) = @_;
        my %opts = $protocol->_extra_sock_opts;
        push @offered, "$host:$port " . join( ',', @{ $opts{SSL_alpn_protocols} // [] } )
            if $protocol->isa('LWP::Protocol::https');
        die "not connecting\n";
    };
    fetch_each_way();

    is_deeply(
        \@offered,
        [ ('remote.example:443 http/1.1') x 4, 'www.remote.example:443 http/1.1' ],
        'every https connection offers ALPN'
    );
}

# a comment export that stops part way -----------------------------------------------------
{
    my $start   = '<?xml version="1.0"?><livejournal><maxid>1';
    my $whole   = "$start</maxid></livejournal>\n";
    my @replies = (

        # closes short of the length it gave, which LWP does not report
        "HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\n$start",

        # closes between chunks, which LWP reports in X-Died
        sprintf(
            "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n%x\r\n%s\r\n",
            length $start, $start
        ),

        # closes inside a chunk, which leaves no sign but the unfinished document
        "HTTP/1.1 200 OK\r\nTransfer-Encoding: chunked\r\n\r\n3e8\r\n$start",

        # all there
        "HTTP/1.1 200 OK\r\nContent-Length: " . length($whole) . "\r\n\r\n$whole",
    );

    my $listener = IO::Socket::INET->new( LocalAddr => '127.0.0.1', LocalPort => 0, Listen => 5 )
        or die "can't listen: $!";
    my $pid = fork // die "can't fork: $!";
    unless ($pid) {
        while ( my $client = $listener->accept ) {
            while ( defined( my $line = <$client> ) ) { last if $line eq "\r\n" }
            print $client shift @replies;
            close $client;
        }
    }

    # the export is only asked for over https: speak plain HTTP for it, to the stub
    my $https = LWP::Protocol::implementor('https');
    LWP::Protocol::implementor( https => 'LWP::Protocol::http' );
    my $new_socket = \&LWP::Protocol::http::_new_socket;
    no warnings 'redefine';
    local *LWP::Protocol::http::_new_socket = sub {
        my ( $protocol, undef, undef, $timeout ) = @_;
        return $new_socket->( $protocol, '127.0.0.1', $listener->sockport, $timeout );
    };

    my ( @stored, $cached );
    local *DW::BlobStore::retrieve = sub { return $cached };
    local *DW::BlobStore::store    = sub { push @stored, $_[2]; return 1 };
    local *DW::Importer::Source::LiveJournal::Transport::session = sub { 'a-session' };

    my ($transport) = transport_and_logger('remote.example');
    my @logged;
    my $log = sub { my $format = shift; push @logged, sprintf( $format, @_ ) };

    is( $transport->comment_export( 'comment_meta', 1, 10, $log ),
        undef, 'a reply short of its length is a failed fetch' );
    like( $logged[-1], qr/cut off: HTTP 200, .*\b42 of 1000 bytes/, 'logged with how short' );

    is( $transport->comment_export( 'comment_meta', 1, 10, $log ),
        undef, 'as is one whose reading failed' );
    like( $logged[-1], qr/cut off: HTTP 200, EOF when chunk header expected/, 'logged with why' );

    is( $transport->comment_export( 'comment_meta', 1, 10, $log ),
        undef, 'and one without its closing tag' );
    like(
        $logged[-1],
        qr/cut off: HTTP 200, .*\b42 bytes.*<maxid>1\z/,
        'logged with its size and how it ended'
    );

    is( scalar @stored, 0, 'none of them is cached for a retry to find' );

    # one cut off before this was checked may already be cached
    $cached = \"$start";
    is( $transport->comment_export( 'comment_meta', 1, 10, $log ),
        $whole, 'a complete export is fetched over a cut-off cached one' );
    like( $logged[-2], qr/Ignoring cached file .*no closing tag/, 'saying why' );
    is( scalar @stored, 1, 'and cached' );

    $cached = \$whole;
    is( $transport->comment_export( 'comment_meta', 1, 10, $log ),
        $whole, 'a complete cached export is used' );
    like( $logged[-1], qr/Using cached file/, 'without fetching it' );

    kill 'TERM', $pid;
    waitpid $pid, 0;
    LWP::Protocol::implementor( https => $https );
}

# metrics --------------------------------------------------------------------------------

# the outcomes counted for each request made, as "kind outcome"; every count has a timer
sub requests_of {
    my ($code) = @_;
    my @sent = metrics_of($code);

    my ( @counted, @timed );
    foreach (@sent) {
        push @counted, "$1 $2"
            if
            /^\+1 dw\.importer\.source_request kind:(\S+) outcome:(\S+) hostname:livejournal.com$/;
        push @timed, "$1 $2"
            if
/^dw\.importer\.source_request_seconds kind:(\S+) outcome:(\S+) hostname:livejournal.com$/;
    }
    is_deeply( \@timed, \@counted, 'each request counted is timed' );
    is( scalar @sent, @counted + @timed, 'and nothing else is sent' );
    return \@counted;
}

sub live_transport {
    my (%opts) = @_;
    return DW::Importer::Source::LiveJournal::Transport->new(
        data => {
            hostname     => 'livejournal.com',
            username     => 'someone',
            password_md5 => 'x',
            userid       => 1
        },
        %opts
    );
}

# what LWP returns when it could not get a response at all
sub internal_reply {
    my ($why) = @_;
    return HTTP::Response->new( 500, $why, [ 'Client-Warning' => 'Internal response' ], $why );
}

{
    my @replies;
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub { return shift(@replies)->() };

    @replies = ( sub { xml_reply( 200, 'OK', $result ) } ) x 2;
    is_deeply(
        requests_of( sub { live_transport->xmlrpc('sessiongenerate') } ),
        [ 'xmlrpc_getchallenge ok', 'xmlrpc_sessiongenerate ok' ],
        'a call that works is two requests'
    );

    @replies = (
        sub { xml_reply( 500, 'Internal Server Error', '<html>oh dear' ) },
        sub { internal_reply('read timeout') },
        sub { internal_reply("Can't connect to livejournal.com:443 (Connection refused)") },
        sub { xml_reply( 200, 'OK',                    $result ) },
        sub {
            xml_reply( 200, 'OK',
                      '<?xml version="1.0"?><methodResponse><fault><value><struct>'
                    . '<member><name>faultCode</name><value><int>1</int></value></member>'
                    . '<member><name>faultString</name><value><string>No</string></value></member>'
                    . '</struct></value></fault></methodResponse>' );
        },
    );
    my $answer;
    is_deeply(
        requests_of(
            sub {
                $answer = live_transport->xmlrpc('an_unlisted_method');
            }
        ),
        [
            'xmlrpc_getchallenge http_500',
            'xmlrpc_getchallenge timeout',
            'xmlrpc_getchallenge connect_fail',
            'xmlrpc_getchallenge ok',
            'xmlrpc_other error',
        ],
        'every attempt is counted, by what went wrong with it'
    );
    is( $answer->{faultString}, 'No', 'and the call still ends the same way' );

    @replies = ( sub { xml_reply( 403, 'Forbidden', $result ) } ) x 2;
    is_deeply(
        requests_of( sub { live_transport->xmlrpc('sessiongenerate') } ),
        [ 'xmlrpc_getchallenge http_403', 'xmlrpc_sessiongenerate http_403' ],
        'an error status counts as one even if its body is used'
    );

    local *LJ::get_useragent = sub { return LWP::UserAgent->new };
    my $page = sub {
        my ($reply) = @_;
        @replies = ($reply);
        return requests_of( sub { live_transport->get('http://livejournal.com/') } );
    };
    is_deeply( $page->( sub { HTTP::Response->new( 200, 'OK', [], 'all' ) } ), ['page ok'] );
    is_deeply( $page->( sub { HTTP::Response->new( 404, 'Not Found' ) } ), ['page http_404'] );
    is_deeply(
        $page->( sub { HTTP::Response->new( 200, 'OK', [ 'Content-Length' => 9 ], 'part' ) } ),
        ['page error'], 'a page short of its length did not arrive' );
    is_deeply(
        $page->(
            sub { HTTP::Response->new( 200, 'OK', [ 'Client-Aborted' => 'max_size' ], 'p' ) }
        ),
        ['page error'],
        'nor did one that was abandoned'
    );
    is_deeply(
        $page->(
            sub {
                HTTP::Response->new( 200, 'OK',
                    [ 'Client-Aborted' => 'die', 'X-Died' => 'read failed: Connection reset' ],
                    'p' );
            }
        ),
        ['page error'],
        'or one whose connection broke'
    );

    my $thrown;
    @replies = ( sub { die "read timeout\n" } );
    is_deeply(
        requests_of(
            sub {
                eval { live_transport->get('http://livejournal.com/') };
                $thrown = $@;
            }
        ),
        ['page timeout'],
        'a fetch that throws is counted'
    );
    is( $thrown, "read timeout\n", 'and throws what it threw' );

    {
        no warnings 'redefine';
        local *DW::Stats::increment = sub { die "stats are broken\n" };
        local *DW::Stats::enabled   = sub { 1 };
        @replies = ( sub { HTTP::Response->new( 200, 'OK', [], 'all' ) } );
        is( live_transport->get('http://livejournal.com/')->content,
            'all', 'a stats failure does not change what is fetched' );
    }

    local *DW::BlobStore::retrieve                               = sub { return undef };
    local *DW::BlobStore::store                                  = sub { return 1 };
    local *DW::Importer::Source::LiveJournal::Transport::session = sub { 'a-session' };
    my $whole  = '<?xml version="1.0"?><livejournal></livejournal>';
    my $export = sub {
        my ($reply) = @_;
        @replies = ($reply);
        return requests_of(
            sub {
                eval {
                    live_transport->comment_export( 'comment_body', 1, 10, sub { } );
                };
            }
        );
    };
    is_deeply( $export->( sub { xml_reply( 200, 'OK', $whole ) } ), ['comment_body ok'] );
    is_deeply( $export->( sub { xml_reply( 200, 'OK', '<html>log in' ) } ),
        ['comment_body error'], 'a successful reply that is not the export is an error' );
    is_deeply( $export->( sub { xml_reply( 200, 'OK', '<?xml version="1.0"?><livejournal>' ) } ),
        ['comment_body error'], 'as is a cut off one' );
    is_deeply( $export->( sub { xml_reply( 302, 'Found', '' ) } ),
        ['comment_body http_302'], 'a redirect is its status' );
    is_deeply(
        $export->( sub { die "connection reset by peer\n" } ),
        ['comment_body connect_fail'],
        'a fetch that throws is counted'
    );

    {
        my $milliseconds;
        local *DW::Stats::timing       = sub { $milliseconds = $_[1] };
        local *DW::BlobStore::retrieve = sub { return undef };
        @replies = ( sub { xml_reply( 200, 'OK', '<html>log in' ) } );
        live_transport->comment_export( 'comment_body', 1, 10, sub { sleep 1 } );
        ok( defined $milliseconds && $milliseconds < 900,
            'the time to check a reply is not part of the request\'s' );
    }

    local *DW::BlobStore::retrieve = sub { return \"$whole" };
    is_deeply( $export->( sub { die 'fetched' } ),
        [], 'an export from the cache is not a request' );

    @replies = ( sub { HTTP::Response->new( 200, 'OK', [], 'all' ) } );
    is_deeply(
        requests_of( sub { live_transport( dry_run => 1 )->get('http://livejournal.com/') } ),
        [], 'a dry run transport counts nothing' );
}

# a reply that stalls part way is a timeout, as LWP itself reports it
{
    my $listener = IO::Socket::INET->new( LocalAddr => '127.0.0.1', LocalPort => 0, Listen => 5 )
        or die "can't listen: $!";
    my $pid = fork // die "can't fork: $!";
    unless ($pid) {
        my $client = $listener->accept;
        while ( defined( my $line = <$client> ) ) { last if $line eq "\r\n" }
        $client->autoflush(1);
        print $client "HTTP/1.1 200 OK\r\nContent-Length: 1000\r\n\r\npart";
        sleep 30;
        require POSIX;
        POSIX::_exit(0);
    }

    no warnings 'redefine';
    local *LJ::get_useragent = sub { return LWP::UserAgent->new( timeout => 1 ) };
    is_deeply(
        requests_of(
            sub {
                live_transport->get( 'http://127.0.0.1:' . $listener->sockport . '/' );
            }
        ),
        ['page timeout'],
        'a page that stopped arriving timed out'
    );
    kill 'TERM', $pid;
    waitpid $pid, 0;
}

done_testing();
