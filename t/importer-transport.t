# t/importer-transport.t
#
# Tests the real LiveJournal transport against sockets on this host: the job's log
# says why an XML-RPC call got no answer, and the short connect timeout does not cut
# off a server that is connected but slow to reply. Nothing here leaves the host.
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
use IO::Socket::INET;
use LWP::UserAgent;
use POSIX ();

use DW::Importer::Logger;
use DW::Importer::Source::LiveJournal::Transport;

sub listener {
    return IO::Socket::INET->new( LocalAddr => '127.0.0.1', LocalPort => 0, Listen => 1 )
        || die "can't listen: $!";
}

# why a call failed reaches the job's log --------------------------------------------------
{
    # a port that was just free, so connecting to it is refused
    my $port = listener()->sockport;

    my $logger    = DW::Importer::Logger->in_memory;
    my $transport = DW::Importer::Source::LiveJournal::Transport->new(
        data   => { hostname => "127.0.0.1:$port", username => 'someone', password_md5 => 'x' },
        logger => $logger,
    );
    ok( $transport->xmlrpc('getusertags')->{fault}, 'an unreachable site is a fault' );

    my @failed = grep { /getchallenge attempt \d+ failed: .*Connection refused/ } $logger->messages;
    is( scalar @failed, 4, 'every attempt is logged with its reason' );
}

# the connect timeout leaves reads alone ---------------------------------------------------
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

done_testing();
