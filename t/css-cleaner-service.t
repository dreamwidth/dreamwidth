# t/css-cleaner-service.t
#
# The /extcss opt-in to the CSS cleaner service: which responses are accepted,
# what is cached, and what is sent when the service fails.
#
# Authors:
#      Mark Smith <mark@dreamwidth.org>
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

use File::Temp ();
use IO::Socket::INET;
use POSIX ();

BEGIN { require "$ENV{LJHOME}/t/lib/ljtestlib.pl"; }

use DW::Controller::CSSProxy;
use DW::CSSCleaner;
use DW::Request::Standard;
use HTTP::Request;
use LJ::CleanHTML;
use LJ::Test qw( with_fake_memcache );
use LWP::UserAgent;

my $revision = $DW::CSSCleaner::DEFAULT_REVISION;

# The client and service must agree for the client's default cache to work.
{
    my $policy = "$ENV{LJHOME}/rust/services/css-cleaner/src/lib.rs";
    open my $fh, '<', $policy or die "open $policy: $!";
    local $/;
    my ($service_revision) = <$fh> =~ /\bconst POLICY_REVISION:\s*&str\s*=\s*"([^"]+)"/;
    is( $service_revision, $revision, 'the service and Perl client agree on the default revision' );
}

# A local server that plays both the stylesheet's origin and the cleaner. The
# first path segment picks how the cleaner behaves.
my $log    = File::Temp->new;
my $server = IO::Socket::INET->new( Listen => 5, LocalAddr => '127.0.0.1' )
    or die "listen: $!";
my $base = 'http://127.0.0.1:' . $server->sockport;
my $pid  = fork // die "fork: $!";

unless ($pid) {
    local $SIG{PIPE} = 'IGNORE';
    while ( my $conn = $server->accept ) {
        my ($path) = ( <$conn> // '' ) =~ m!^\S+ /(\S*)!;
        next unless defined $path;

        my $length = 0;
        while ( defined( my $line = <$conn> ) ) {
            $length = $1 if $line =~ /^Content-Length:\s*(\d+)/i;
            last if $line =~ /^\r?$/;
        }
        my $body = '';
        read $conn, $body, $length if $length;

        open my $fh, '>>', $log->filename or die;
        print {$fh} "$path\n";
        close $fh;

        my $reply = sub {
            my (%args) = @_;
            my $out    = $args{body} // 'p {}';
            my @head   = (
                'HTTP/1.1 ' .        ( $args{status} // '200 OK' ),
                'Content-Type: ' .   ( $args{type}   // 'text/css; charset=utf-8' ),
                'Content-Length: ' . ( $args{length} // length $out ),
                'Connection: close',
            );
            push @head, 'X-DW-CSS-Policy-Revision: ' . ( $args{revision} // $revision )
                unless $args{no_revision};
            push @head, "Location: $args{location}" if $args{location};
            print {$conn} join( "\r\n", @head, '', '' ), $out;
        };

        my ($mode) = split m!/!, $path;
        if ( $mode eq 'source.css' ) {
            $reply->( body => 'p { background: url(img/a.png) }', no_revision => 1 );
        }
        elsif ( $mode eq 'echo' )     { $reply->( body        => $body ) }
        elsif ( $mode eq 'empty' )    { $reply->( body        => '' ) }
        elsif ( $mode eq 'older' )    { $reply->( revision    => 'something-else' ) }
        elsif ( $mode eq 'error' )    { $reply->( status      => '500 Internal Server Error' ) }
        elsif ( $mode eq 'html' )     { $reply->( type        => 'text/html; charset=utf-8' ) }
        elsif ( $mode eq 'latin1' )   { $reply->( type        => 'text/css; charset=iso-8859-1' ) }
        elsif ( $mode eq 'unmarked' ) { $reply->( no_revision => 1 ) }
        elsif ( $mode eq 'short' )    { $reply->( length      => 100 ) }
        elsif ( $mode eq 'redirect' ) {
            $reply->( status => '307 Temporary Redirect', location => "$base/echo" );
        }
        elsif ( $mode eq 'trickle' ) {

            # never idle for long, but far too slow overall
            $reply->( body => '', length => 40 );
            for ( 1 .. 40 ) {
                select undef, undef, undef, 0.05;
                last unless syswrite $conn, 'x';
            }
        }
        close $conn;
    }
    POSIX::_exit(0);
}
close $server;

END {
    if ($pid) {
        local $?;
        kill 'TERM', $pid;
        waitpid $pid, 0;
    }
}

sub hits {
    my ($mode) = @_;
    open my $fh, '<', $log->filename or die;
    return scalar grep { m!^\Q$mode\E(?:/|$)! } <$fh>;
}

local $LJ::CSS_CLEANER_REVISION;

# accepted responses
{
    local $LJ::CSS_CLEANER_URL = "$base/echo/";
    is_deeply(
        [ DW::CSSCleaner::clean_stylesheet("p { content: '\xc3\xa9' }") ],
        [ "p { content: '\xc3\xa9' }", $revision ],
        'bytes go out and come back unchanged'
    );

    local $LJ::CSS_CLEANER_URL = "$base/empty";
    is_deeply(
        [ DW::CSSCleaner::clean_stylesheet('@import "a";') ],
        [ '', $revision ],
        'an empty stylesheet is a success'
    );
}

# everything else is a failure
{
    my $echoed = hits('echo');
    for my $mode (qw( error redirect html latin1 unmarked short )) {
        local $LJ::CSS_CLEANER_URL = "$base/$mode";
        is_deeply( [ DW::CSSCleaner::clean_stylesheet('p {}') ], [], "rejects: $mode" );
    }
    is( hits('echo'), $echoed, 'the redirect was not followed' );

    local $DW::CSSCleaner::DEADLINE = 0.5;
    local $LJ::CSS_CLEANER_URL      = "$base/trickle";
    local $SIG{ALRM}                = sub { die "outer alarm fired early\n" };
    alarm 30;
    my $started = time;
    is_deeply( [ DW::CSSCleaner::clean_stylesheet('p {}') ], [], 'rejects: trickle' );
    ok( time - $started < 2, 'gave up at the deadline, not when the body ended' );
    ok( ( alarm 0 ) > 20,    'a pending alarm is still pending' );
}

# the controller
no warnings 'redefine';

# the real agent refuses to fetch from a loopback address
local *LJ::get_useragent = sub { return LWP::UserAgent->new };
use warnings 'redefine';

local $LJ::DOMAIN     = 'dw.test';
local $LJ::DOMAIN_WEB = 'www.dw.test';

sub extcss {
    my ($name) = @_;
    DW::Request->reset;
    my $req =
        HTTP::Request->new( GET => "http://cssproxy.dw.test/extcss?u=$base/source.css/$name" );
    $req->header( Host => 'cssproxy.dw.test' );
    my $r = DW::Request::Standard->new($req);
    DW::Controller::CSSProxy::extcss_handler();
    return $r;
}

with_fake_memcache {

    # what the resolved url() becomes after the HTTPS rewriting hook
    my $rewritten = 'url("' . LJ::CleanHTML::https_url("$base/source.css/img/a.png") . '")';

    # not configured: the service is never contacted
    {
        local $LJ::CSS_CLEANER_URL;
        my $before = hits('echo');
        like( extcss('a')->response_content, qr/\Q$rewritten\E/, 'Perl-only output' );
        is( hits('echo'), $before, 'service not contacted' );
    }

    {
        local $LJ::CSS_CLEANER_URL = "$base/echo";
        my $before = hits('echo');
        my $r      = extcss('a');
        is( hits('echo'), $before + 1, 'a cached Perl-only result is not reused for the service' );
        like( $r->response_content, qr/\Q$rewritten\E/,
            'the service gets the stylesheet after URL resolution and the HTTPS hook' );
        like( $r->header_out('Content-Type'), qr/charset=utf-8/i, 'labelled as UTF-8' );
    }

    {
        local $LJ::CSS_CLEANER_URL = "$base/empty";
        my $before = hits('empty');
        is( extcss('empty')->response_content, '',          'empty result served' );
        is( extcss('empty')->response_content, '',          'empty result served again' );
        is( hits('empty'),                     $before + 1, 'and it was cached' );
    }

    {
        local $LJ::CSS_CLEANER_URL = "$base/error";
        my $before = hits('error');
        my $r      = extcss('failing');
        is( $r->response_content,            '',         'failure sends no CSS' );
        is( $r->header_out('Cache-Control'), 'no-store', 'and is not cacheable' );
        extcss('failing');
        is( hits('error'), $before + 2, 'nothing was cached' );
    }

    {
        local $LJ::CSS_CLEANER_URL = "$base/older";
        is( extcss('older')->response_content, 'p {}', 'other revision is served' );
        extcss('older');
        is( hits('older'), 2, 'but not cached' );

        local $LJ::CSS_CLEANER_REVISION = 'something-else';
        extcss('older');
        extcss('older');
        is( hits('older'), 3, 'cached once it is the expected revision' );
    }
};

done_testing;
