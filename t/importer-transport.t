# t/importer-transport.t
#
# Tests what the real LiveJournal transport writes to the job's log when an XML-RPC
# attempt goes wrong: the status line and error as they came. Apart from a refused
# connection on this host, the replies are made up here.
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

use DW::Importer::Logger;
use DW::Importer::Source::LiveJournal::Transport;

sub transport_and_logger {
    my ($hostname) = @_;
    my $logger     = DW::Importer::Logger->in_memory;
    my $transport  = DW::Importer::Source::LiveJournal::Transport->new(
        data   => { hostname => $hostname, username => 'someone', password_md5 => 'x' },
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

done_testing();
