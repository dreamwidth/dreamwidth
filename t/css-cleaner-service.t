# t/css-cleaner-service.t
#
# /extcss and the CSS cleaner service: which service responses are accepted,
# what each cleaner is given, what is cached, compared and logged, and what is
# sent when the service fails.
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
use JSON ();
use MIME::Base64 qw( decode_base64 );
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
# The service's tests check this constant against the profiles file it ships.
{
    my $tests = "$ENV{LJHOME}/src/css-cleaner/tests/profiles.rs";
    open my $fh, '<', $tests or die "open $tests: $!";
    local $/;
    my ($service_revision) = <$fh> =~ /\bconst SHIPPED_DEFAULT_REVISION:\s*&str\s*=\s*"([^"]+)"/;
    is( $service_revision, $revision, 'the service and Perl client agree on the default revision' );
}

# Something the Perl cleaner replaces entirely, with a byte which is not UTF-8.
my $import_css = qq{\@import url(other.css);\np { content: "\xff" }\n};

# A local server that plays both the stylesheet's origin and the cleaner. The
# first path segment picks how the cleaner behaves.
my $log      = File::Temp->new;
my $received = File::Temp->new;                                               # the last body posted
my $server   = IO::Socket::INET->new( Listen => 5, LocalAddr => '127.0.0.1' )
    or die "listen: $!";
my $base = 'http://127.0.0.1:' . $server->sockport;
my $pid  = fork // die "fork: $!";

unless ($pid) {
    local $SIG{PIPE} = 'IGNORE';
    my $fetched_empty_stylesheet;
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

        if ($length) {
            open $fh, '>', $received->filename or die;
            binmode $fh;
            print {$fh} $body;
            close $fh;
        }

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
            my $body = 'p { background: url(img/a.png) }';
            $body = $import_css if $path =~ /import/;
            if ( $path eq 'source.css/perl-empty' ) {
                $body                     = $fetched_empty_stylesheet ? 'p { color: green }' : '';
                $fetched_empty_stylesheet = 1;
            }
            $reply->( body => $body, no_revision => 1 );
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

sub received {
    open my $fh, '<', $received->filename or die;
    binmode $fh;
    local $/;
    return scalar <$fh>;
}

sub hits {
    my ($mode) = @_;
    open my $fh, '<', $log->filename or die;
    return scalar grep { m!^\Q$mode\E(?:/|$)! } <$fh>;
}

# accepted responses
{
    is_deeply(
        DW::CSSCleaner::clean_stylesheet( "$base/echo/", "p { content: '\xc3\xa9' }" ),
        { body => "p { content: '\xc3\xa9' }", revision => $revision, status => 200 },
        'bytes go out and come back unchanged'
    );

    is( DW::CSSCleaner::clean_stylesheet( "$base/empty", '@import "a";' )->{body},
        '', 'an empty stylesheet is a success' );
}

# everything else is a failure
{
    my $failed = sub {
        my ($mode) = @_;
        my $reply = DW::CSSCleaner::clean_stylesheet( "$base/$mode", 'p {}' );
        ok( $reply->{error} && !defined $reply->{body}, "rejects: $mode" );
    };

    my $echoed = hits('echo');
    $failed->($_) for qw( error redirect html latin1 unmarked short );
    is( hits('echo'), $echoed, 'the redirect was not followed' );

    is( DW::CSSCleaner::clean_stylesheet( 'http://127.0.0.1:1', 'p {}' )->{status},
        undef, 'no status when there was no reply' );

    local $DW::CSSCleaner::DEADLINE = 0.5;
    local $SIG{ALRM} = sub { die "outer alarm fired early\n" };
    alarm 30;
    my $started = time;
    $failed->('trickle');
    ok( time - $started < 2, 'gave up at the deadline, not when the body ended' );
    ok( ( alarm 0 ) > 20,    'a pending alarm is still pending' );
}

# how the Perl cleaner's answers are classified
{
    my $tags = sub { return DW::CSSCleaner::perl_outcome( $_[0] )->{tags} };

    is_deeply( $tags->('p { color: green }'), ['perl_result:pass'], 'pass' );
    for my $case (
        [ '@import url(other.css);' => 'import_rule' ],
        [ '@charset "utf-8";'       => 'charset_rule' ],
        [ "p {}\x01"                => 'low_bytes' ],
        )
    {
        is_deeply(
            $tags->( $case->[0] ),
            [ 'perl_result:reject', "perl_reject_reason:$case->[1]" ],
            "rejected: $case->[1]"
        );
    }
}

# what counts as the same
{
    my $compare = sub {
        my ( $perl, $rust ) = @_;
        return DW::CSSCleaner::compare(
            { body => $perl, content_type => DW::CSSCleaner::content_type('perl') },
            { body => $rust, content_type => DW::CSSCleaner::content_type('rust') },
        );
    };

    is( $compare->( 'p {}', 'p {}' )->{result}, 'exact', 'the same ASCII' );
    is_deeply( $compare->( 'p {}', "p {\n}" )->{differences},
        ['body'], 'another serialization is a difference' );
    is_deeply(
        $compare->( "p::after { content: '\xc3\xa9' }", "p::after { content: '\xc3\xa9' }" )
            ->{differences},
        ['encoding'],
        'the same non-ASCII bytes, only one of them labelled'
    );

    my $directory = File::Temp->newdir;
    like( DW::CSSCleaner::delta( "a\nb\n", "a\nc\n", "$directory" )->{text},
        qr/^-b\n\+c$/m, 'readable delta' );

    local $DW::CSSCleaner::DIFF = '/nonexistent/diff';
    is_deeply(
        DW::CSSCleaner::delta( 'abc', 'abXd', "$directory" ),
        { format => 'summary', first_difference_offset => 2, perl_length => 3, rust_length => 4 },
        'a summary when diff cannot run'
    );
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

my $log_dir = File::Temp->newdir;

sub records {
    my $path = "$log_dir/log.$$";
    return () unless -e $path;
    open my $fh, '<', $path or die "open $path: $!";
    my @records = map { JSON->new->utf8->decode($_) } <$fh>;
    unlink $path;
    return @records;
}

# the rollout config, with Rust served by the cleaner mode given
sub rollout {
    my ( $mode, $primary_pct, $shadow_pct, %more ) = @_;
    return (
        extcss => {
            enabled          => 1,
            rust_url         => "$base/$mode",
            rust_primary_pct => $primary_pct,
            shadow_pct       => $shadow_pct,
            discrepancy_log  => "$log_dir/log",
            %more,
        }
    );
}

with_fake_memcache {

    # what the resolved url() becomes after the HTTPS rewriting hook
    my $rewritten = 'url("' . LJ::CleanHTML::https_url("$base/source.css/img/a.png") . '")';
    my $resolved  = "url($base/source.css/img/a.png)";

    # no rollout, or one which is not turned up: the service is never contacted
    {
        local %LJ::SERVICE_ROLLOUT;
        my $before = hits('echo');
        like( extcss('off')->response_content, qr/\Q$rewritten\E/, 'Perl output' );

        %LJ::SERVICE_ROLLOUT = ( extcss => { enabled => 0, rust_url => "$base/echo" } );
        extcss('disabled');

        %LJ::SERVICE_ROLLOUT = ( extcss => { enabled => 1, rust_url => "$base/echo" } );
        extcss('no-percentages');
        is( hits('echo'), $before, 'service not contacted' );
    }

    # Perl answers, Rust is compared
    {
        local %LJ::SERVICE_ROLLOUT = rollout( 'echo', 0, 100 );
        my $fetches = hits('source.css');
        my $calls   = hits('echo');
        my $r       = extcss('import');

        like( $r->response_content, qr/suspect CSS: import rule/, 'Perl output served' );
        is( hits('source.css'), $fetches + 1, 'one fetch for both' );
        is( hits('echo'),       $calls + 1,   'service called' );

        ( my $prepared = $import_css ) =~ s!url\(other\.css\)!url($base/source.css/other.css)!;
        is( received(), $prepared, 'given the stylesheet itself, not the Perl output' );

        my ($record) = records();
        is( decode_base64( $record->{input_base64} ),    $import_css, 'original bytes logged' );
        is( decode_base64( $record->{prepared_base64} ), $prepared,   'and what was cleaned' );
        like( decode_base64( $record->{rust}{body_base64} ), qr/\xff/, 'output bytes are exact' );
        like( $record->{source_url}, qr!/source\.css/import$!, 'and the source' );
        is( $record->{rust}{revision}, $revision, 'and the revision' );
        is( $record->{delta}{format},  'unified', 'with a delta' );

        extcss('import');
        is( hits('source.css'), $fetches + 1, 'a cache hit fetches nothing' );
        is( hits('echo'),       $calls + 1,   'and cleans nothing' );

        # the shadow's output was not cached for Rust to answer with
        local %LJ::SERVICE_ROLLOUT = rollout( 'echo', 100, 0 );
        extcss('import');
        is( hits('echo'), $calls + 2, 'Rust has its own cache' );
    }

    # Rust answers, Perl is compared
    {
        local %LJ::SERVICE_ROLLOUT = rollout( 'echo', 100, 100 );
        my $r = extcss('reverse');
        is( received(), "p { background: $resolved }", 'the service gets the resolved stylesheet' );
        is(
            $r->response_content,
            "p { background: $rewritten }",
            'its output gets the HTTPS rewriting'
        );
        like( $r->header_out('Content-Type'), qr/charset=utf-8/i, 'labelled as UTF-8' );
        is( scalar( () = records() ), 0, 'the same output both ways is exact' );
    }

    {
        local %LJ::SERVICE_ROLLOUT = rollout( 'empty', 100, 0 );
        my $before = hits('empty');
        is( extcss('empty')->response_content, '',          'empty result served' );
        is( extcss('empty')->response_content, '',          'empty result served again' );
        is( hits('empty'),                     $before + 1, 'and it was cached' );
    }

    {
        local %LJ::SERVICE_ROLLOUT = rollout( 'echo', 0, 100 );
        is( extcss('perl-empty')->response_content, '', 'Perl can serve empty CSS during rollout' );
        like(
            extcss('perl-empty')->response_content,
            qr/color: green/,
            'Perl picks up rules added to the empty stylesheet on the next request'
        );
    }

    # a failing primary sends nothing, whatever the shadow made
    {
        local %LJ::SERVICE_ROLLOUT = rollout( 'error', 100, 100 );
        my $before = hits('error');
        my $r      = extcss('failing');
        is( $r->response_content,            '',         'failure sends no CSS' );
        is( $r->header_out('Cache-Control'), 'no-store', 'and is not cacheable' );

        my ($record) = records();
        is( $record->{comparison}{result}, 'incomplete', 'logged as incomplete' );
        is( $record->{rust}{status},       500,          'with the status' );

        extcss('failing');
        is( hits('error'), $before + 2, 'nothing was cached' );
        records();
    }

    # a failing shadow changes nothing
    {
        local %LJ::SERVICE_ROLLOUT = rollout( 'error', 0, 100 );
        my $r = extcss('shadow-failing');
        like( $r->response_content, qr/\Q$rewritten\E/, 'Perl output served' );
        is( $r->header_out('Cache-Control'), undef, 'with the usual headers' );
        records();
    }

    {
        local %LJ::SERVICE_ROLLOUT = rollout( 'older', 100, 0 );
        is( extcss('older')->response_content, 'p {}', 'other revision is served' );
        extcss('older');
        is( hits('older'), 2, 'but not cached' );

        local %LJ::SERVICE_ROLLOUT = rollout( 'older', 100, 0, rust_revision => 'something-else' );
        extcss('older');
        extcss('older');
        is( hits('older'), 3, 'cached once it is the expected revision' );
    }
};

done_testing;
