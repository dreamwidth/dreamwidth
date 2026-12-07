# t/importer-transport.t
#
# Tests what the real LiveJournal transport writes to the job's log when an XML-RPC
# attempt goes wrong: the status code, and nothing the reply said. The replies are made
# up here.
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

# replies ----------------------------------------------------------------------------------

# put in the reason phrase and the body, neither of which may reach the log
my $secret = 'ljsession=SECRET';

sub xml_reply {
    my ( $code, $body ) = @_;
    return HTTP::Response->new( $code, $secret, [ 'Content-Type' => 'text/xml' ], $body );
}

# a result that does for both calls: the challenge, then the session
my $result =
      '<?xml version="1.0"?><methodResponse><params><param><value><struct>'
    . '<member><name>challenge</name><value><string>abc</string></value></member>'
    . "<member><name>ljsession</name><value><string>$secret</string></value></member>"
    . '</struct></value></param></params></methodResponse>';

# a reply that can't be parsed: SOAP::Lite quotes it in the exception
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub {
        my ( $ua, $request ) = @_;
        return xml_reply( 200, $result ) if $request->content =~ /getchallenge/;
        return xml_reply( 200, "<?xml version=\"1.0\"?><methodResponse>$secret" );
    };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    $transport->xmlrpc('sessiongenerate');

    my @logged = grep { /sessiongenerate attempt \d+: unreadable reply \(HTTP status 200\)/ }
        $logger->messages;
    is( scalar @logged, 4, 'every unreadable reply is logged' );
    unlike( join( "\n", $logger->messages ), qr/SECRET/, 'without what it said' );
}

# an HTTP error with nothing usable in it
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub { return xml_reply( 503, "<html>$secret" ) };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    ok( $transport->xmlrpc('getusertags')->{fault}, 'an HTTP error is a fault' );

    my @logged =
        grep { /getchallenge attempt \d+: HTTP error \(HTTP status 503\)/ } $logger->messages;
    is( scalar @logged, 4, 'every attempt is logged with its status code' );
    unlike( join( "\n", $logger->messages ), qr/SECRET/, 'and nothing the server wrote' );
}

# an HTTP error that carries an XML-RPC fault
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub {
        return xml_reply( 403,
                  '<?xml version="1.0"?><methodResponse><fault><value><struct>'
                . '<member><name>faultCode</name><value><int>1</int></value></member>'
                . "<member><name>faultString</name><value><string>$secret</string></value></member>"
                . '</struct></value></fault></methodResponse>' );
    };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    is( $transport->xmlrpc('getusertags')->{faultString},
        $secret, 'the site\'s fault is still what is returned' );
    like(
        join( "\n", $logger->messages ),
        qr/getchallenge attempt 1: HTTP error \(HTTP status 403\)/,
        'and the status code is logged'
    );
    unlike( join( "\n", $logger->messages ), qr/SECRET/, 'without the fault or reason' );
}

# an HTTP error that carries a result, which is still used
{
    no warnings 'redefine';
    local *LWP::UserAgent::request = sub { return xml_reply( 403, $result ) };

    my ( $transport, $logger ) = transport_and_logger('remote.example');
    is( $transport->xmlrpc('sessiongenerate')->{ljsession}, $secret, 'the result is returned' );

    my @logged = grep { /attempt 1: HTTP error \(HTTP status 403\)/ } $logger->messages;
    is( scalar @logged, 2, 'both calls are logged' );
    unlike( join( "\n", $logger->messages ), qr/SECRET/, 'without the result or reason' );
}

done_testing();
