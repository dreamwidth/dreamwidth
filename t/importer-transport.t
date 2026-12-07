# t/importer-transport.t
#
# Tests the real LiveJournal transport: an unanswered connect gives up quickly, a
# slow reply is still read, and the job's log says how each XML-RPC attempt failed
# without quoting the reply. Sockets are local and other replies are made up here.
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
use HTTP::Response;
use IO::Socket::INET;
use LWP::UserAgent;
use POSIX ();

use DW::Importer::Logger;
use DW::Importer::Source::LiveJournal::Transport;

sub listener {
    return IO::Socket::INET->new( LocalAddr => '127.0.0.1', LocalPort => 0, Listen => 1 )
        || die "can't listen: $!";
}

sub transport_and_logger {
    my ($hostname) = @_;
    my $logger     = DW::Importer::Logger->in_memory;
    my $transport  = DW::Importer::Source::LiveJournal::Transport->new(
        data   => { hostname => $hostname, username => 'someone', password_md5 => 'x' },
        logger => $logger,
    );
    return ( $transport, $logger );
}

# an unanswered connect gives up quickly ---------------------------------------------------
{
    # nothing accepts here, so once the queue is full Linux drops every further SYN
    my $server = listener();
    my $port   = $server->sockport;
    my @queued;
    while ( my $client =
        IO::Socket::INET->new( PeerAddr => '127.0.0.1', PeerPort => $port, Timeout => 1 ) )
    {
        push @queued, $client;
    }

    local $DW::Importer::Source::LiveJournal::Transport::CONNECT_TIMEOUT = 1;
    my ( $transport, $logger ) = transport_and_logger("127.0.0.1:$port");

    my $start = time;
    ok( $transport->xmlrpc('getusertags')->{fault}, 'an unreachable site is a fault' );
    cmp_ok( time - $start, '<', 60, 'after the connect timeout, not LWP\'s own' );

    my @failed = grep { /getchallenge attempt \d+ failed.*Can't connect/ } $logger->messages;
    is( scalar @failed, 4, 'every attempt is logged with its status' );
}

# a slow reply is still read ---------------------------------------------------------------
{
    my $server = listener();
    my $port   = $server->sockport;

    my $pid = fork // die "can't fork: $!";
    unless ($pid) {
        my $client = $server->accept;
        $client->sysread( my $request, 4096 );
        sleep 3;
        $client->syswrite("HTTP/1.0 200 OK\r\nContent-Length: 4\r\n\r\nslow");
        POSIX::_exit(0);
    }

    local $DW::Importer::Source::LiveJournal::Transport::CONNECT_TIMEOUT = 1;
    my $response = DW::Importer::Source::LiveJournal::Transport::_with_connect_timeout(
        sub { LWP::UserAgent->new->get("http://127.0.0.1:$port/") } );
    is( $response->content, 'slow', 'a reply slower than the connect timeout still arrives' );

    waitpid $pid, 0;
}

# what the log says about a reply ----------------------------------------------------------

sub xml_reply {
    my ( $code, $body, $message ) = @_;
    return HTTP::Response->new( $code, $message, [ 'Content-Type' => 'text/xml' ], $body );
}

my $challenge =
      '<?xml version="1.0"?><methodResponse><params><param><value><struct><member>'
    . '<name>challenge</name><value><string>abc</string></value>'
    . '</member></struct></value></param></params></methodResponse>';

# a reply that can't be parsed: SOAP::Lite quotes it in the exception
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub {
        my ( $ua, $request ) = @_;
        return xml_reply( 200, $challenge, 'OK' ) if $request->content =~ /getchallenge/;
        return xml_reply( 200, '<?xml version="1.0"?><methodResponse>ljsession=SECRET', 'OK' );
    };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    $transport->xmlrpc('sessiongenerate');

    my @failed = grep { /sessiongenerate attempt \d+ failed.*200 OK/ } $logger->messages;
    is( scalar @failed, 4, 'unreadable replies are logged' );
    unlike( join( "\n", $logger->messages ), qr/SECRET/, 'without what they said' );
}

# LWP's own error for broken chunking quotes the reply in the status message
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub {
        my $r = xml_reply( 500, '', 'Bad chunk-size in HTTP response: ljsession=SECRET' );
        $r->header( 'Client-Warning' => 'Internal response' );
        return $r;
    };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    $transport->xmlrpc('getusertags');

    like( join( "\n", $logger->messages ), qr/Bad chunk-size/, 'the error is logged' );
    unlike( join( "\n", $logger->messages ), qr/SECRET/, 'without the bytes it quotes' );
}

# an HTTP error that carries an XML-RPC fault
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub {
        return xml_reply(
            403,
            '<?xml version="1.0"?><methodResponse><fault><value><struct>'
                . '<member><name>faultCode</name><value><int>1</int></value></member>'
                . '<member><name>faultString</name><value><string>Go away</string></value></member>'
                . '</struct></value></fault></methodResponse>',
            'Forbidden'
        );
    };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    is( $transport->xmlrpc('getusertags')->{faultString},
        'Go away', 'the site\'s fault is still what is returned' );
    like(
        join( "\n", $logger->messages ),
        qr/getchallenge attempt 1 failed.*403 Forbidden/,
        'and the HTTP status is logged'
    );
}

done_testing();
