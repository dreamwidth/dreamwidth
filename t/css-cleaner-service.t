# t/css-cleaner-service.t
#
# The CSS cleaner service: which service responses are accepted, what each
# cleaner is given by /extcss and by the other places that clean a stylesheet, a
# style attribute or an S2 property, what is cached, compared and logged, and what
# is returned when something fails.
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
use MIME::Base64 qw( decode_base64 encode_base64 );
use POSIX ();

BEGIN { require "$ENV{LJHOME}/t/lib/ljtestlib.pl"; }

use DW::Controller::CSSProxy;
use DW::CSSCleaner;
use DW::Request::Standard;
use Encode ();
use HTMLCleaner;
use HTTP::Request;
use LJ::CleanHTML;
use LJ::S2;
use LJ::Test qw( with_fake_memcache );
use LWP::UserAgent;
use S2;
use S2::Compiler;
use Time::HiRes ();

my $revision         = $DW::CSSCleaner::DEFAULT_REVISION;
my %profile_revision = (
    extcss           => $revision,
    declarations     => 'css-test+lightningcss-test+declarations+' . ( 'a' x 64 ),
    'entry-beta'     => 'css-test+lightningcss-test+entry-beta+' . ( 'b' x 64 ),
    sheets           => 'css-test+lightningcss-test+sheets+' . ( 'c' x 64 ),
    fragment         => 'css-test+fragment+' . ( 'd' x 64 ),
    'fragment-plain' => 'css-test+fragment-plain+' . ( 'f' x 64 ),
    'strict-1'       => 'css-test+strict-1+' . ( 'e' x 64 ),
);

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
my $log               = File::Temp->new;
my $received          = File::Temp->new;    # the last body posted, other than to the fragment route
my $fragment_received = File::Temp->new;    # the last body posted to the fragment route
my $batch_log         = File::Temp->new;    # one line for each request to the batch route
my $batch_received    = File::Temp->new;    # the last body posted to the batch route
my $server = IO::Socket::INET->new( Listen => 5, LocalAddr => '127.0.0.1' )
    or die "listen: $!";
my $base = 'http://127.0.0.1:' . $server->sockport;
my $pid  = fork // die "fork: $!";

unless ($pid) {
    local $SIG{PIPE} = 'IGNORE';
    my $fetched_empty_stylesheet;

    # What the cleaner answers to $path, given to $emit. A batch item is served as
    # the route it names would serve it, so every mode here applies to both.
    my $serve = sub {
        my ( $conn, $path, $body, $emit ) = @_;

        open my $fh, '>>', $log->filename or die;
        print {$fh} "$path\n";
        close $fh;

        my $is_fragment = $path =~ m!/v1/css/fragment(?:\?|$)!;
        if ( length $body ) {
            my $file = $is_fragment ? $fragment_received : $received;
            open $fh, '>', $file->filename or die;
            binmode $fh;
            print {$fh} $body;
            close $fh;
        }

        # the service says which profile it used; the "stale" one ignores the query
        my ($asked) = $path =~ /\?profile=([^&]*)/;
        $asked =~ s/%([0-9A-F]{2})/chr hex $1/ge if defined $asked;
        my ($fragment_input) = $path =~ /[?&]input=([^&]*)/;

        my $reply = sub {
            my (%args) = @_;
            my $out    = $args{body} // 'p {}';
            my $type   = $is_fragment ? 'application/octet-stream' : 'text/css; charset=utf-8';
            my @head   = (
                'HTTP/1.1 ' .        ( $args{status} // '200 OK' ),
                'Content-Type: ' .   ( $args{type}   // $type ),
                'Content-Length: ' . ( $args{length} // length $out ),
                'Connection: close',
            );
            my $default =
                  $is_fragment                             ? 'fragment'
                : $path =~ m!/v1/css/declarations(?:\?|$)! ? 'declarations'
                :                                            'extcss';
            my $profile = $args{profile} // $asked // $default;
            my $said = $args{no_revision} ? undef : $args{revision} // $profile_revision{$profile}
                // $revision;
            push @head, "X-DW-CSS-Policy-Revision: $said", "X-DW-CSS-Profile: $profile"
                unless $args{no_revision};
            push @head, "Location: $args{location}" if $args{location};

            my ( $result, $input );
            if ($is_fragment) {
                $result = exists $args{result} ? $args{result} : 'pass';
                $input  = exists $args{input}  ? $args{input}  : $fragment_input // 'bytes';
                push @head, "X-DW-CSS-Fragment-Result: $result"     if defined $result;
                push @head, "X-DW-CSS-Reject-Reason: $args{reason}" if defined $args{reason};
                push @head, "X-DW-CSS-Fragment-Input: $input"       if defined $input;
            }
            $emit->(
                {
                    head        => \@head,
                    body        => $out,
                    status      => $args{status} // '200 OK',
                    type_wrong  => defined $args{type} && $args{type} ne $type,
                    revision    => $said,
                    profile     => $profile,
                    is_fragment => $is_fragment,
                    result      => $result,
                    reason      => $args{reason},
                    input       => $input,
                }
            );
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
        elsif ( $mode eq 'echo' ) { $reply->( body => $body ) }
        elsif ( $mode eq 'rejects' ) {
            $reply->(
                $is_fragment
                ? (
                    body   => '/* suspect CSS: import rule */',
                    result => 'reject',
                    reason => 'import_rule'
                    )
                : ( body => $body )
            );
        }
        elsif ( $mode eq 'no-fragments' ) {
            $reply->(
                $is_fragment
                ? ( status => '422 Unprocessable Entity' )
                : ( body => $body )
            );
        }
        elsif ( $mode eq 'only-fragments' ) {
            $reply->(
                $is_fragment
                ? ( body => $body )
                : ( status => '500 Internal Server Error' )
            );
        }
        elsif ( $mode eq 'as-css' )         { $reply->( type   => 'text/css; charset=utf-8' ) }
        elsif ( $mode eq 'no-result' )      { $reply->( result => undef ) }
        elsif ( $mode eq 'no-input' )       { $reply->( input  => undef ) }
        elsif ( $mode eq 'wrong-input' )    { $reply->( input  => 'characters' ) }
        elsif ( $mode eq 'unknown-result' ) { $reply->( result => 'maybe' ) }
        elsif ( $mode eq 'no-reason' )      { $reply->( result => 'reject' ) }
        elsif ( $mode eq 'unknown-reason' ) {
            $reply->( result => 'reject', reason => 'import_rule, scripting' );
        }
        elsif ( $mode eq 'pass-with-reason' ) { $reply->( reason   => 'scripting' ) }
        elsif ( $mode eq 'stale' )            { $reply->( body     => $body, profile => 'extcss' ) }
        elsif ( $mode eq 'empty' )            { $reply->( body     => '' ) }
        elsif ( $mode eq 'older' )            { $reply->( revision => 'something-else' ) }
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
    };

    my $print = sub {
        my ( $conn, $response ) = @_;
        print {$conn} join( "\r\n", @{ $response->{head} }, '', '' ), $response->{body};
    };

    # The batch route: what the first path segment names is how each item is
    # answered, except for the modes about the batch itself. These first words
    # answer as the stylesheet route would, which is not a batch at all.
    my %not_a_batch = map { $_ => 1 } qw( html latin1 short redirect trickle );
    my $serve_batch = sub {
        my ( $conn, $path, $body ) = @_;
        my ($mode) = split m!/!, $path;

        open my $fh, '>>', $batch_log->filename or die;
        print {$fh} "$mode\n";
        close $fh;
        open $fh, '>', $batch_received->filename or die;
        binmode $fh;
        print {$fh} $body;
        close $fh;

        if ( $not_a_batch{$mode} ) {
            return $serve->( $conn, "$mode/v1/css/stylesheet", '',
                sub { $print->( $conn, $_[0] ) } );
        }
        my $raw = sub {
            my ( $status, $text ) = @_;
            print {$conn} join( "\r\n",
                "HTTP/1.1 $status",
                'Content-Type: application/json',
                'Content-Length: ' . length $text,
                'Connection: close',
                '', '' ),
                $text;
        };
        return $raw->( '500 Internal Server Error', '{"items":[]}' ) if $mode eq 'batch-error';
        return $raw->( '200 OK',                    'not json' )     if $mode eq 'batch-garbage';
        return $raw->( '200 OK',                    '{"items":"none"}' )
            if $mode eq 'batch-bad-envelope';

        my $document = eval { JSON->new->utf8->decode($body) };
        return $raw->( '400 Bad Request', '{}' ) unless ref $document eq 'HASH';

        my @items;
        for my $request ( @{ $document->{items} } ) {
            my @params;
            push @params,
                'profile='
                . ( $request->{profile} =~ s/([^A-Za-z0-9_.~-])/sprintf '%%%02X', ord $1/ger )
                if defined $request->{profile};
            push @params, 'input=' . ( $request->{input} // 'bytes' )
                if $request->{kind} eq 'fragment';
            my $item_mode = $mode =~ /^batch-/ ? 'echo' : $mode;
            my $route     = "$item_mode/v1/css/$request->{kind}"
                . ( @params ? '?' . join( '&', @params ) : '' );

            my $response;
            $serve->(
                $conn, $route,
                MIME::Base64::decode_base64( $request->{body_base64} ),
                sub { $response = $_[0] }
            );
            my ($code) = $response->{status} =~ /^(\d+)/;
            my %item = ( id => $request->{id}, duration_seconds => 0.0125 );

            if ( $code != 200 ) {
                push @items, { %item, status => $code + 0, error => 'service_error' };
                next;
            }
            push @items,
                {
                %item,
                status => 200,
                $response->{type_wrong}
                ? ()
                : ( body_base64 => MIME::Base64::encode_base64( $response->{body}, '' ) ),
                defined $response->{revision} ? ( revision => $response->{revision} ) : (),
                profile => $response->{profile},
                $response->{is_fragment}
                ? (
                    defined $response->{input}  ? ( input           => $response->{input} )  : (),
                    defined $response->{result} ? ( fragment_result => $response->{result} ) : (),
                    defined $response->{reason} ? ( reject_reason   => $response->{reason} ) : (),
                    )
                : (),
                };
        }

        @items = reverse @items if $mode eq 'batch-shuffled';
        push @items, { %{ $items[0] }, id => '999' } if $mode eq 'batch-extra';
        push @items, { %{ $items[0] }, id => 1 }     if $mode eq 'batch-extra-numeric';
        $items[0]{id} = 1 if $mode eq 'batch-numeric-id';
        push @items, { %{ $items[0] } }   if $mode eq 'batch-repeated';
        pop @items                        if $mode eq 'batch-missing';
        $items[0]{body_base64} =~ s/=+$// if $mode eq 'batch-unpadded';
        $items[0]{body_base64}     = 'cB==' if $mode eq 'batch-noncanonical';
        $items[0]{revision}        = ''     if $mode eq 'batch-no-revision';
        $items[0]{fragment_result} = 'pass' if $mode eq 'batch-typed-fragment-field';
        $raw->( '200 OK', JSON->new->utf8->canonical->encode( { items => \@items } ) );
    };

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

        if ( $path =~ m!/v1/css/batch$! ) {
            $serve_batch->( $conn, $path, $body );
        }
        else {
            $serve->( $conn, $path, $body, sub { $print->( $conn, $_[0] ) } );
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

sub last_body {
    my ($file) = @_;
    open my $fh, '<', $file->filename or die;
    binmode $fh;
    local $/;
    return scalar <$fh>;
}

sub received          { return last_body($received) }
sub fragment_received { return last_body($fragment_received) }

sub hits {
    my ($mode) = @_;
    open my $fh, '<', $log->filename or die;
    return scalar grep { m!^\Q$mode\E(?:/|$)! } <$fh>;
}

# the path and query of the last request to the fragment route, or to any other
sub last_request {
    my ($to_fragment) = @_;
    open my $fh, '<', $log->filename or die;
    my @paths = grep { m!/v1/css/fragment! ? $to_fragment : !$to_fragment } <$fh>;
    chomp( my $last = $paths[-1] // '' );
    return $last;
}

sub requested          { return last_request(0) }
sub fragment_requested { return last_request(1) }

# requests to the stylesheet and declaration routes, and to the fragment route
sub routes {
    open my $fh, '<', $log->filename or die;
    my @counts = ( 0, 0 );
    $counts[ m!/v1/css/fragment! ? 1 : 0 ]++ for grep { m!/v1/css/! } <$fh>;
    return @counts;
}

sub new_routes {
    my @before = @_;
    my @now    = routes();
    return [ map { $now[$_] - $before[$_] } 0, 1 ];
}

# physical requests to the batch route, as opposed to the cleanings they carried
sub batch_requests {
    open my $fh, '<', $batch_log->filename or die;
    return scalar( () = <$fh> );
}

sub batch_sent { return JSON->new->utf8->decode( last_body($batch_received) ) }

# accepted responses
{
    is_deeply(
        DW::CSSCleaner::clean_stylesheet( "$base/echo/", "p { content: '\xc3\xa9' }" ),
        {
            body     => "p { content: '\xc3\xa9' }",
            revision => $revision,
            profile  => 'extcss',
            status   => 200
        },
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

    # a "css" entry replaces the "extcss" one for the proxy, disabled or not
    {
        local %LJ::SERVICE_ROLLOUT = ( rollout( 'echo', 0, 100 ), css => { enabled => 0 } );
        my $before = hits('echo');
        extcss('css-disabled');
        is( hits('echo'), $before, 'disabled "css" turns the proxy rollout off' );

        my %shared = rollout( 'empty', 100, 100 );
        %LJ::SERVICE_ROLLOUT = ( extcss => { enabled => 0 }, css => $shared{extcss} );
        is( extcss('css-enabled')->response_content, '', '"css" can still make Rust primary' );
        my ($record) = records();
        is( $record->{operation},     'extcss', 'under the same operation name' );
        is( $record->{rust}{profile}, 'extcss', 'with the profile the service used' );

        $LJ::SERVICE_ROLLOUT{css}{profiles} = { extcss => 'other' };
        extcss('css-profiles');
        is( requested(), 'empty/v1/css/stylesheet', 'the proxy asks for no profile' );
        records();
    }
};

# Stylesheets cleaned outside the proxy, each through its real caller.
my %source = (
    css_html_style => sub {
        my ($css) = @_;
        my $html = "<style>$css</style>";
        LJ::CleanHTML::clean( \$html, { mode => 'allow' } );
        return $html;
    },
    css_htmlcleaner_style => sub {
        my ($css)  = @_;
        my $html   = '';
        my $parser = HTMLCleaner->new( output => sub { $html .= $_[0] } );
        $parser->parse("<style>$css</style>");
        $parser->eof;
        return $html;
    },
    css_s2_final_buffer => sub {
        my ($css) = @_;
        my $ctx = [];
        $ctx->[S2::SCRATCH] = {};
        my $printed = '';
        local $S2::pout   = sub { $printed .= $_[0] };
        local $S2::pout_s = $S2::pout;
        S2::Builtin::LJ::start_css($ctx);
        S2::pout($css);
        S2::Builtin::LJ::end_css($ctx);
        return $printed;
    },
    css_s2_custom_css => sub {
        my ($css) = @_;
        LJ::S2::escape_prop_value( $css, 'css', 'custom_css' );
        return $css;
    },
    css_s2_property => sub {
        my ($css) = @_;
        LJ::S2::escape_prop_value( $css, 'css', 'authored_value' );
        return $css;
    },
    css_s2_color_template => sub {
        my ($css) = @_;
        LJ::S2::escape_prop_value( $css, 'css', 'custom_colors_template' );
        return $css;
    },
);

# the "css" entry, with the Rust primary percentage up to show it is not used
sub css_rollout {
    my ( $mode, %more ) = @_;
    return (
        css => {
            enabled          => 1,
            rust_url         => "$base/$mode",
            rust_primary_pct => 100,
            shadow_pct       => 100,
            discrepancy_log  => "$log_dir/log",
            %more,
        }
    );
}

my $http_css = 'p { background: url(http://example.com/a.png) }';

for my $operation ( sort keys %source ) {
    my $clean = $source{$operation};
    local %LJ::SERVICE_ROLLOUT;
    my $perl_only = $clean->($http_css);

    {
        local %LJ::SERVICE_ROLLOUT = rollout( 'echo', 0, 100 );
        my $before = hits('echo');
        $clean->($http_css);
        is( hits('echo'), $before, "$operation: the proxy's own settings do not turn it on" );
    }

    # an echoing service matches only if its output gets what Perl's output got
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
        my $before = hits('echo');
        is( $clean->($http_css),      $perl_only,  "$operation: same result" );
        is( hits('echo'),             $before + 2, "$operation: compared both ways" );
        is( received(),               $http_css,   "$operation: given the same input" );
        is( scalar( () = records() ), 0,           "$operation: same URL rewriting" );
    }

    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('empty');
        is( $clean->($http_css), $perl_only, "$operation: Perl answers at 100% Rust primary" );
        my ($record) = records();
        is_deeply(
            [ @$record{qw( operation primary )}, $record->{comparison}{result} ],
            [ $operation, 'perl', 'different' ],
            "$operation: difference logged"
        );
        is( decode_base64( $record->{prepared_base64} ), $http_css, "$operation: with the input" );
        ok( !exists $record->{source_url} && !exists $record->{origin},
            "$operation: and no origin" );
    }

    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('error');
        is( $clean->($http_css), $perl_only, "$operation: unaffected by a failing service" );
        is( ( records() )[0]{comparison}{result}, 'incomplete', "$operation: logged" );
    }
}

# characters are encoded for the service only; bytes go as they are
{
    local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
    my $characters = qq{p::after { content: "\x{e9}\x{263a}" }};
    for my $operation (
        qw( css_html_style css_s2_final_buffer css_s2_custom_css css_s2_property
        css_s2_color_template )
        )
    {
        my $perl_only = do { local %LJ::SERVICE_ROLLOUT; $source{$operation}->($characters) };
        is( $source{$operation}->($characters), $perl_only, "$operation: characters returned" );
        is( received(), Encode::encode( 'UTF-8', $characters ), "$operation: UTF-8 sent" );
        is( scalar( () = records() ), 0, "$operation: and compared as UTF-8" );
    }

    my $bytes = qq{p::after { content: "\xc3\xa9\xff" }};
    $source{css_s2_final_buffer}->($bytes);
    is( received(), $bytes, 'bytes are not re-encoded' );
    records();
}

# S2 properties in "css" string mode, through the real context cleaning: a core
# layer, with a user layer over it
{
    my @layers = (
        [ 1 => core => <<'S2' ],
layerinfo "type" = "core";
property string custom_css { string_mode = "css"; }
property string custom_colors_template { string_mode = "css"; }
property string authored_value { string_mode = "css"; }
property string[] authored_list { string_mode = "css"; }
property string{} authored_map { string_mode = "css"; }
property string authored_empty { string_mode = "css"; }
property string authored_attrib { string_mode = "css-attrib"; }
property string plain_value {}
set authored_list = [ "red", "blue" ];
set authored_map = { "side" => "url(https://example.com/a.png)" };
set authored_empty = "";
set authored_attrib = "margin: 0";
set plain_value = "p {}";
S2
        [ 3 => user => <<'S2' ],
layerinfo "type" = "user";
set custom_css = "@import url(other.css);";
set custom_colors_template = "%%new%% p { color: %%foreground%% }";
set authored_value = "color: green";
S2
    );
    my $compiler = S2::Compiler->new( {} );
    for my $layer (@layers) {
        my ( $id, $type, $source ) = @$layer;
        my $compiled;
        $compiler->compile_source(
            {
                type           => $type,
                source         => \$source,
                output         => \$compiled,
                layerid        => $id,
                builtinPackage => 'S2::Builtin::LJ',
            }
        );
        S2::load_layer( $id, $compiled, 1 );
    }

    my $cleaned = sub {
        my $context = S2::make_context( 1, 3 );
        LJ::S2::escape_all_props( $context, [ 1, 3 ] );
        return $context->[S2::PROPS];
    };

    my ( $cleanings, $fillings ) = ( 0, 0 );
    my $perl = \&CSS::Cleaner::clean;
    my $fill = \&DW::CSSCleaner::_fill_color_template;
    no warnings 'redefine';
    local *CSS::Cleaner::clean                  = sub { $cleanings++; return $perl->(@_) };
    local *DW::CSSCleaner::_fill_color_template = sub { $fillings++;  return $fill->(@_) };

    local %LJ::SERVICE_ROLLOUT;
    my $perl_only = $cleaned->();
    my $once      = $cleanings;

    %LJ::SERVICE_ROLLOUT = css_rollout('empty');
    $cleanings           = 0;
    is_deeply( $cleaned->(), $perl_only, 'the context holds what Perl alone makes' );
    is( $cleanings, $once, 'comparing does not clean again with Perl' );
    my @comparisons = records();

    # as the structured routes see each value, then as the fragment check does
    my @values = (
        [ css_s2_attrib         => 'margin: 0' ],
        [ css_s2_color_template => '.journal-example p { color: #111111 }' ],
        [ css_s2_custom_css     => '@import url(other.css);' ],
        [ css_s2_property       => 'blue' ],
        [ css_s2_property       => 'color: green' ],
        [ css_s2_property       => 'red' ],
        [ css_s2_property       => 'url("https://example.com/a.png")' ],
    );
    my @fragments = map { [ "$_->[0]_fragment" => $_->[1] ] } @values;
    $fragments[1][1] = '%%new%% p { color: %%foreground%% }';    # not filled in
    is_deeply(
        [ sort map { "$_->{operation}: " . decode_base64( $_->{prepared_base64} ) } @comparisons ],
        [ sort map { "$_->[0]: $_->[1]" } @values, @fragments ],
        'every CSS cleaning pass is compared both ways under fixed operation names'
    );
    is_deeply(
        [
            sort map { "$_->{operation}: " . decode_base64( $_->{prepared_base64} ) }
            grep     { $_->{input_may_include_perl_cleaned_css} } @comparisons
        ],
        [
            ( map { "css_s2_property: $_" } 'blue', 'red', 'url("https://example.com/a.png")' ),
            (
                map { "css_s2_property_fragment: $_" } 'blue', 'red',
                'url("https://example.com/a.png")'
            ),
        ],
        'shared list and map inputs can contain CSS rewritten in a previous context'
    );

    # held by a caller with its own time limit: nothing goes until it is over
    {
        my @before = routes();
        $cleanings = 0;
        my $context;
        my $compare = DW::CSSCleaner::hold_comparisons( sub { $context = $cleaned->() } );
        is_deeply( new_routes(@before), [ 0, 0 ], 'nothing is sent while comparisons are held' );
        $compare->();
        is_deeply( $context, $perl_only, 'held: same context' );
        is( $cleanings, $once, 'held: Perl cleaned once' );
        is_deeply( new_routes(@before), [ 7, 7 ], 'then every value is compared both ways' );
        is_deeply(
            [ sort map { "$_->{operation}: " . decode_base64( $_->{prepared_base64} ) } records() ],
            [ sort map { "$_->[0]: $_->[1]" } @values, @fragments ],
            'held: with the same inputs'
        );
    }

    my $skipped = sub {
        my ($why) = @_;
        my $before = hits('empty');
        ( $cleanings, $fillings ) = ( 0, 0 );
        is_deeply( $cleaned->(), $perl_only, "$why: same context" );
        is_deeply(
            [ hits('empty') - $before, $cleanings, $fillings ],
            [ 0,                       $once,      0 ],
            "$why: nothing sent, filled in or cleaned twice"
        );
    };

    $LJ::SERVICE_ROLLOUT{css}{shadow_pct} = 0;
    $skipped->('not sampled');

    # each of the two comparisons of one cleaning is sampled on its own
    for my $held ( 0, 1 ) {
        for my $picked ( [ 1, 0 ], [ 0, 1 ] ) {
            my @samples = @$picked;
            no warnings 'redefine';
            local *DW::ServiceRollout::sample_shadow = sub { return shift @samples };
            my @before = routes();
            $cleanings = 0;
            my $clean = sub { $source{css_s2_property}->('p { color: green }') };
            if ($held) {
                DW::CSSCleaner::hold_comparisons($clean)->();
            }
            else {
                $clean->();
            }
            is_deeply(
                [ $cleanings, new_routes(@before) ],
                [ 1,          $picked ],
                "held $held, sampled @$picked: only what was sampled is sent"
            );
            my ($record) = records();
            is(
                decode_base64( $record->{prepared_base64} ),
                'p { color: green }',
                'with its input'
            );
        }
    }

    $LJ::SERVICE_ROLLOUT{css}{shadow_pct} = 100;
    local $SIG{ALRM} = sub { die "alarm fired\n" };
    Time::HiRes::alarm(20);
    $skipped->('under an alarm');
    Time::HiRes::alarm(0);
}

# a color template is returned as Perl cleaned it, and compared filled in
{
    my $template =
          '%%new%% .x%%new%% { content: "%%foreground%% %%background%%"; '
        . 'color: %%foreground%%; background: url(https://example.com/%%background%%.png) } '
        . '/* %%new%% %%NEW%% */';
    my $filled =
          '.journal-example .x.journal-example { content: "#111111 #eeeeee"; '
        . 'color: #111111; background: url(https://example.com/#eeeeee.png) } '
        . '/* .journal-example %%NEW%% */';
    my $clean = $source{css_s2_color_template};

    local %LJ::SERVICE_ROLLOUT;
    my $perl_only = $clean->($template);
    like(
        $perl_only,
        qr!%%new%%.*url\("https://example\.com/%%background%%\.png"\)!,
        'Perl cleans the template'
    );

    %LJ::SERVICE_ROLLOUT = css_rollout('echo');
    is( $clean->($template),      $perl_only, 'and that is what is returned' );
    is( received(),               $filled,    'the service gets the template filled in' );
    is( fragment_received(),      $template,  'and the fragment check gets it as written' );
    is( scalar( () = records() ), 0,          'and so does the Perl side of the comparison' );

    $LJ::SERVICE_ROLLOUT{css}{rust_url} = "$base/empty";
    $clean->($template);
    my ( $record, $fragment_record ) = records();
    is(
        $record->{perl}{duration_seconds},
        $fragment_record->{perl}{duration_seconds},
        'each observation reports the same measured Perl call time'
    );
    is_deeply(
        [
            @$record{qw( operation kind expanded_template )},
            decode_base64( $record->{input_base64} ),
            decode_base64( $record->{prepared_base64} ),
        ],
        [ 'css_s2_color_template', 'stylesheet', 1, $template, $filled ],
        'the record has the template and what it was filled in to'
    );
    is_deeply(
        $record->{expansion},
        {
            '%%foreground%%' => '#111111',
            '%%background%%' => '#eeeeee',
            '%%new%%'        => '.journal-example',
        },
        'and with what'
    );

    $LJ::SERVICE_ROLLOUT{css}{rust_url} = "$base/echo";
    my $rejected = '%%new%% p { color: %%foreground%% } /* a cookie recipe */';
    like( $clean->($rejected), qr/potential scripting: cookie/, 'a template Perl rejects' );
    my $as_written = '.journal-example p { color: #111111 } /* a cookie recipe */';
    is( received(), $as_written, 'the service still gets the template as written' );
    ($record) = records();
    is_deeply(
        [ $record->{perl}{tags}, decode_base64( $record->{rust}{body_base64} ) ],
        [ [ 'perl_result:reject', 'perl_reject_reason:scripting' ], $as_written ],
        'recorded as a rejection'
    );
}

# the fragment check of S2's setup-time values
{
    my $property = $source{css_s2_property};
    my $attrib   = sub {
        my ($css) = @_;
        LJ::S2::escape_prop_value( $css, 'css-attrib' );
        return $css;
    };

    # only these responses say what was done with the fragment
    for my $mode (
        qw( as-css no-result no-input wrong-input unknown-result no-reason unknown-reason
        pass-with-reason unmarked short error redirect )
        )
    {
        my $reply = DW::CSSCleaner::clean_fragment( "$base/$mode", 'p {}' );
        ok( $reply->{error} && !defined $reply->{body}, "fragment response rejected: $mode" );
    }
    ok( DW::CSSCleaner::clean_fragment( "$base/stale", 'p {}', profile => 'strict-1' )->{error},
        'fragment response rejected: another profile than asked for' );
    is_deeply(
        DW::CSSCleaner::clean_fragment( "$base/rejects", 'p {}' ),
        {
            body     => '/* suspect CSS: import rule */',
            result   => 'reject',
            reason   => 'import_rule',
            revision => $profile_revision{fragment},
            profile  => 'fragment',
            status   => 200
        },
        'a rejection is a usable response'
    );

    my @counted;
    my $increment = sub {
        my ( $metric, undef, $tags ) = @_;
        push @counted, @$tags if grep { $_ eq 'operation:css_s2_property_fragment' } @$tags;
    };
    no warnings 'redefine';
    local *DW::Stats::increment = $increment;

    # the same bytes as Perl's rejection are exact, whatever each side calls it
    local %LJ::SERVICE_ROLLOUT =
        css_rollout( 'rejects', profiles => { css_s2_property_fragment => 'strict-1' } );
    like( $property->('@import "a";'), qr/import rule/, 'Perl rejects' );
    is_deeply( [ map { $_->{operation} } records() ],
        ['css_s2_property'], 'and the fragment check rejects with the same bytes' );
    is(
        fragment_requested(),
        'rejects/v1/css/fragment?profile=strict-1&input=bytes',
        'its own profile'
    );
    is( requested(), 'rejects/v1/css/stylesheet', 'which the stylesheet comparison does not use' );
    is_deeply(
        [ sort grep { !/^(?:operation|primary|role|implementation|result):/ } @counted ],
        [
            sort( ( 'perl_reject_reason:import_rule', 'perl_result:reject' ) x 2,
                ( 'rust_reject_reason:import_rule', 'rust_result:reject' ) x 2,
            )
        ],
        'only bounded outcomes are counted'
    );

    # a failure of one comparison leaves the other, and the result
    my $perl_only = do { local %LJ::SERVICE_ROLLOUT; $property->('p {}') };
    for my $case (
        [ 'no-fragments'   => 'css_s2_property_fragment' ],
        [ 'only-fragments' => 'css_s2_property' ]
        )
    {
        my ( $mode, $failed ) = @$case;
        local %LJ::SERVICE_ROLLOUT = css_rollout($mode);
        my @before = routes();
        is( $property->('p {}'), $perl_only, "$mode: Perl result" );
        is_deeply( new_routes(@before), [ 1, 1 ], "$mode: both asked" );
        is_deeply(
            [ map { [ $_->{operation}, $_->{comparison}{result} ] } records() ],
            [ [ $failed, 'incomplete' ] ],
            "$mode: the other is exact"
        );
    }
    {
        local %LJ::SERVICE_ROLLOUT                  = css_rollout('echo');
        local *DW::CSSCleaner::_fill_color_template = sub { die "boom\n" };
        my @before = routes();
        is( $source{css_s2_color_template}->('p {}'), $perl_only, 'template expansion fails' );
        is_deeply( new_routes(@before), [ 0, 1 ], 'the template itself is still compared' );
    }

    # bytes go as they are; characters as UTF-8, and both come back to match
    my $image = 'background: url(http://example.com/a.png)';
    for my $case (
        [ 'bytes which are not UTF-8', "\xff\xc3",               0 ],
        [ 'characters',                "\x{e9}\x{fdd0}\x{263a}", 1 ],
        )
    {
        my ( $name, $text, $characters ) = @$case;

        for my $form ( [ $property, qq{p::after { content: "$text"; $image }} ],
            [ $attrib, qq{content: "$text"; $image} ] )
        {
            my ( $clean, $css ) = @$form;
            my $expected = do { local %LJ::SERVICE_ROLLOUT; $clean->($css) };
            my $sent     = $css;
            utf8::encode($sent) if $characters;

            local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
            is( $clean->($css),      $expected, "$name: Perl result" );
            is( fragment_received(), $sent,     "$name: the fragment check gets the same bytes" );
            my $mode = $characters ? 'characters' : 'bytes';
            is( fragment_requested(), "echo/v1/css/fragment?input=$mode", "$name: mode sent" );
            is_deeply( [ grep { $_->{operation} =~ /_fragment$/ } records() ],
                [], "$name: exact, with URLs rewritten only where Perl's are" );
        }

        local %LJ::SERVICE_ROLLOUT = css_rollout('empty');
        $property->($text);
        my ($record) = grep { $_->{operation} =~ /_fragment$/ } records();
        is_deeply(
            [
                @$record{qw( kind input_was_characters requested_profile )},
                @{ $record->{rust} }{qw( profile revision expected_revision tags )},
            ],
            [
                'fragment',                  $characters,
                undef,                       'fragment',
                $profile_revision{fragment}, undef,
                ['rust_result:pass']
            ],
            "$name: recorded"
        );
    }

    # the Perl cleaner's and the URL hook's failures stay the caller's, and
    # neither is run again for the second comparison
    LJ::Hooks::are_hooks('css_cleaner_transform');
    for my $broken (qw( cleaner hook )) {
        my ( $cleanings, $rewrites ) = ( 0, 0 );
        my $perl = \&CSS::Cleaner::clean;
        local *CSS::Cleaner::clean = sub {
            $cleanings++;
            die "cleaner broke\n" if $broken eq 'cleaner';
            return $perl->(@_);
        };
        local $LJ::HOOKS{css_cleaner_transform} =
            [ sub { $rewrites++; die "hook broke\n" if $broken eq 'hook' } ];
        my @before = routes();
        ok( !eval { $property->('p {}'); 1 }, "the $broken fails" );
        is( $@, "$broken broke\n", 'unchanged' );
        is_deeply(
            [ $cleanings, $rewrites, new_routes(@before) ],
            [ 1, $broken eq 'hook' ? 1 : 0, [ 0, 0 ] ],
            'run once, with nothing sent'
        );
    }
    records();
}

# HTMLCleaner uses the base cleaner, without LJ::CSS::Cleaner's replacement
{
    local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
    my $css = '.comment-bake-cookie {}';
    like( $source{css_htmlcleaner_style}->($css), qr/potential scripting: cookie/, 'rejected' );
    unlike( $source{css_s2_final_buffer}->($css), qr/suspect/, 'but not by LJ::CSS::Cleaner' );
    records();
}

# Style attributes, each through its real caller.
my $html_cleaner = sub {
    my ($html) = @_;
    my $out    = '';
    my $parser = HTMLCleaner->new( output => sub { $out .= $_[0] } );
    $parser->parse($html);
    $parser->eof;
    return $out;
};
my $cleaned_by = sub {
    my ( $cleaner, $css, @opts ) = @_;
    my $html = qq{<p style="$css" title="t">x</p>};
    $cleaner->( \$html, @opts );
    return $html;
};
my %attribute = (
    css_event_style_attr   => sub { $cleaned_by->( \&LJ::CleanHTML::clean_event,   $_[0] ) },
    css_comment_style_attr => sub { $cleaned_by->( \&LJ::CleanHTML::clean_comment, $_[0] ) },
    css_html_style_attr    => sub { $cleaned_by->( \&LJ::CleanHTML::clean_embed,   $_[0], {} ) },
    css_htmlcleaner_style_attr => sub { $html_cleaner->(qq{<p style="$_[0]" title="t">x</p>}) },
    css_s2_attrib              => sub {
        my ($css) = @_;
        LJ::S2::escape_prop_value( $css, 'css-attrib' );
        return $css;
    },
);

my $style = 'color: green; background: url(http://example.com/a.png)';

for my $operation ( sort keys %attribute ) {
    my $clean = $attribute{$operation};
    local %LJ::SERVICE_ROLLOUT;
    my $perl_only = $clean->($style);

    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
        my $before = hits('echo');
        is( $clean->($style), $perl_only,                 "$operation: same result" );
        is( hits('echo'),     $before + 2,                "$operation: compared both ways" );
        is( requested(),      'echo/v1/css/declarations', "$operation: as a declaration list" );
        is( received(),       $style,                     "$operation: given the same input" );
        is( scalar( () = records() ), 0, "$operation: exact" );
    }

    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('empty');
        is( $clean->($style), $perl_only, "$operation: unaffected by a different result" );
        my ($record) = records();
        is_deeply(
            [ @$record{qw( operation kind primary )}, $record->{comparison}{result} ],
            [ $operation, 'declarations', 'perl', 'different' ],
            "$operation: difference logged"
        );
        is_deeply(
            [ @{ $record->{rust} }{qw( profile revision )} ],
            [ 'declarations', $profile_revision{declarations} ],
            "$operation: with the profile and revision seen"
        );
        is_deeply(
            [ $record->{rust}{expected_revision}, $record->{rust}{tags} ],
            [ undef, ['rust_result:empty'] ],
            "$operation: which is not judged against the stylesheet one"
        );
    }

    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('error');
        is( $clean->($style), $perl_only, "$operation: unaffected by a failing service" );
        is( ( records() )[0]{comparison}{result}, 'incomplete', "$operation: logged" );
    }
}

# what is sent is what the Perl cleaner gets, after the caller's own changes
{
    local %LJ::SERVICE_ROLLOUT = css_rollout('echo');

    $attribute{css_event_style_attr}->('co\\lor: red;&#9;margin: 0');
    is( received(), 'color: red;margin: 0', 'entries drop backslashes and tabs first' );

    $attribute{css_comment_style_attr}->('color: red; margin: 0');
    is( received(), 'color: red; ', 'comments also drop positioning first' );

    my $before = hits('echo');
    $attribute{css_comment_style_attr}->('position: absolute');
    {
        local $LJ::DISABLED{css_cleaner} = 1;
        $attribute{css_event_style_attr}->($style);
    }
    is( hits('echo'), $before,
        'nothing to compare when the caller drops the style or has the cleaner off' );

    # braces are refused before the cleaner is reached
    like( $attribute{css_s2_attrib}->('p {}'), qr/can't use braces/, 'refused' );
    is( hits('echo'), $before, 'and not compared' );

    like(
        $attribute{css_htmlcleaner_style_attr}->('font-family: comment-bake-cookie'),
        qr/potential scripting: cookie/,
        'HTMLCleaner attributes use the base cleaner'
    );
    unlike( $attribute{css_s2_attrib}->('font-family: comment-bake-cookie'),
        qr/suspect/, 'S2 attributes use LJ::CSS::Cleaner' );
    records();

    my $characters = qq{font-family: '\x{e9}\x{263a}'};
    for my $operation (qw( css_event_style_attr css_comment_style_attr css_s2_attrib )) {
        my $perl_only = do { local %LJ::SERVICE_ROLLOUT; $attribute{$operation}->($characters) };
        is( $attribute{$operation}->($characters), $perl_only, "$operation: characters returned" );
        is( received(), Encode::encode( 'UTF-8', $characters ), "$operation: UTF-8 sent" );
        is( scalar( () = records() ), 0, "$operation: and compared as UTF-8" );
    }

    my $bytes = qq{font-family: '\xc3\xa9'};
    $attribute{css_htmlcleaner_style_attr}->($bytes);
    is( received(), $bytes, 'attribute bytes are not re-encoded' );
    records();
}

# Every other cleaning in a page also gets the fragment check, with the profile
# which matches the Perl cleaner used there.
{
    my @sheets = qw( css_html_style css_htmlcleaner_style css_s2_final_buffer );
    my @lists  = qw( css_event_style_attr css_comment_style_attr css_html_style_attr
        css_htmlcleaner_style_attr );
    my %caller = ( ( map { $_ => $source{$_} } @sheets ), ( map { $_ => $attribute{$_} } @lists ) );
    my %plain  = map { $_ => 1 } qw( css_htmlcleaner_style css_htmlcleaner_style_attr );

    # what the Perl cleaner was given, and how often it ran
    my ( $given, $cleanings );
    my $clean_sheet = \&CSS::Cleaner::clean;
    my $clean_list  = \&CSS::Cleaner::clean_property;
    my $watch       = sub {
        my ($perl) = @_;
        return sub { $given = $_[1]; $cleanings++; return $perl->(@_) };
    };
    no warnings 'redefine';
    local *CSS::Cleaner::clean          = $watch->($clean_sheet);
    local *CSS::Cleaner::clean_property = $watch->($clean_list);

    for my $operation ( @sheets, @lists ) {
        my $clean = $caller{$operation};
        my $css   = sub {
            my ($text) = @_;
            return ( grep { $_ eq $operation } @lists )
                ? qq{content: '$text'}
                : qq{p::after { content: "$text" }};
        };
        my $profile = $plain{$operation} ? 'profile=fragment-plain&' : '';

        for my $case (
            [ 'Latin-1 bytes',      "\xe9",     0 ],
            [ 'Latin-1 characters', "\xe9",     1 ],
            [ 'wide characters',    "\x{263a}", 1 ],
            )
        {
            my ( $name, $text, $characters ) = @$case;

            # HTMLCleaner's parser takes no wide characters
            next if $plain{$operation} && $text =~ /[^\x00-\xff]/;
            my $input = $css->($text);
            utf8::upgrade($input) if $characters;

            my $perl_only = do { local %LJ::SERVICE_ROLLOUT; $clean->($input) };
            local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
            $cleanings = 0;
            is( $clean->($input), $perl_only, "$operation, $name: Perl result" );
            is( $cleanings,       1,          "$operation, $name: cleaned once" );

            my $sent = $given;
            utf8::encode($sent) if utf8::is_utf8($sent);
            is( fragment_received(), $sent, "$operation, $name: the bytes Perl was given" );
            my $mode = utf8::is_utf8($given) ? 'characters' : 'bytes';
            is(
                fragment_requested(),
                "echo/v1/css/fragment?${profile}input=$mode",
                "$operation, $name: mode and profile"
            );
            is_deeply( [ grep { $_->{kind} eq 'fragment' } records() ],
                [], "$operation, $name: exact" );
        }

        # one Perl cleaning and one measurement of it, now or held for later
        for my $held ( 0, 1 ) {
            local %LJ::SERVICE_ROLLOUT = css_rollout('empty');
            $cleanings = 0;
            my $run = sub { $clean->( $css->('x') ) };
            if ($held) {
                DW::CSSCleaner::hold_comparisons($run)->();
            }
            else {
                $run->();
            }
            my ( $structured, $fragment ) = records();
            is( $cleanings, 1, "$operation, held $held: cleaned once" );
            is_deeply(
                [ @$fragment{qw( operation kind )} ],
                [ "${operation}_fragment", 'fragment' ],
                "$operation, held $held: its own name"
            );
            is(
                $fragment->{perl}{duration_seconds},
                $structured->{perl}{duration_seconds},
                "$operation, held $held: one Perl time"
            );
            is_deeply(
                [ @$fragment{qw( requested_profile input_may_include_perl_cleaned_css )} ],
                [
                    $plain{$operation} ? 'fragment-plain' : undef,
                    $operation eq 'css_s2_final_buffer' ? 1 : undef
                ],
                "$operation, held $held: profile asked for and whether already cleaned"
            );
        }

        # a failure of one comparison leaves the other, and the result
        my $perl_only = do { local %LJ::SERVICE_ROLLOUT; $clean->( $css->('x') ) };
        for my $case ( [ 'no-fragments' => "${operation}_fragment" ],
            [ 'only-fragments' => $operation ] )
        {
            my ( $mode, $failed ) = @$case;
            local %LJ::SERVICE_ROLLOUT = css_rollout($mode);
            is( $clean->( $css->('x') ), $perl_only, "$operation, $mode: Perl result" );
            is_deeply(
                [ map { [ $_->{operation}, $_->{comparison}{result} ] } records() ],
                [ [ $failed, 'incomplete' ] ],
                "$operation, $mode: the other is exact"
            );
        }

        # the fragment name has its own profile entry, whichever the cleaner
        {
            local %LJ::SERVICE_ROLLOUT =
                css_rollout( 'echo', profiles => { "${operation}_fragment" => 'strict-1' } );
            $clean->( $css->('x') );
            is(
                fragment_requested(),
                'echo/v1/css/fragment?profile=strict-1&input=bytes',
                "$operation: configured profile"
            );
            records();
        }

        local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
        local $SIG{ALRM} = sub { die "alarm fired\n" };
        my @before = routes();
        Time::HiRes::alarm(20);
        $clean->( $css->('x') );
        Time::HiRes::alarm(0);
        is_deeply( new_routes(@before), [ 0, 0 ], "$operation: nothing sent under an alarm" );
    }

    # the compatibility difference the two profiles stand for
    local %LJ::SERVICE_ROLLOUT;
    for my $operation (qw( css_html_style css_htmlcleaner_style css_htmlcleaner_style_attr )) {
        my $out = $caller{$operation}->('font-family: comment-bake-cookie');
        is(
            scalar( $out =~ /potential scripting: cookie/ ),
            $plain{$operation} ? 1 : '',
            "$operation: comment-bake-cookie"
        );
    }
}

# a source can be given a profile of its own
{
    local %LJ::SERVICE_ROLLOUT = css_rollout(
        'echo',
        profiles => {
            css_event_style_attr   => 'entry-beta',
            css_comment_style_attr => 'odd name&x=1',
            css_html_style         => 'sheets',
            css_s2_property        => 'sheets',
            css_s2_color_template  => 'entry-beta',
        }
    );

    $attribute{css_event_style_attr}->($style);
    is( requested(), 'echo/v1/css/declarations?profile=entry-beta', 'declarations profile' );
    $attribute{css_comment_style_attr}->($style);
    is( requested(), 'echo/v1/css/declarations?profile=odd%20name%26x%3D1', 'escaped' );
    $source{css_html_style}->($http_css);
    is( requested(), 'echo/v1/css/stylesheet?profile=sheets', 'stylesheet profile' );
    $source{css_s2_property}->($http_css);
    is( requested(), 'echo/v1/css/stylesheet?profile=sheets', 'S2 property profile' );
    $source{css_s2_color_template}->($http_css);
    is( requested(), 'echo/v1/css/stylesheet?profile=entry-beta', 'color template profile' );
    $source{css_s2_custom_css}->($http_css);
    is( requested(), 'echo/v1/css/stylesheet', 'each S2 source has its own' );
    $attribute{css_s2_attrib}->($style);
    is( requested(), 'echo/v1/css/declarations', 'other sources get the default' );
    is( scalar( () = records() ), 0, 'all exact' );

    $LJ::SERVICE_ROLLOUT{css}{rust_url} = "$base/empty";
    $source{css_html_style}->($http_css);
    $source{css_s2_final_buffer}->($http_css);
    $attribute{css_event_style_attr}->($style);
    my ( $mapped, $unmapped, $entry ) = grep { $_->{kind} ne 'fragment' } records();
    is_deeply(
        [
            @$mapped{qw( kind requested_profile )},
            @{ $mapped->{rust} }{qw( profile revision tags )}
        ],
        [ 'stylesheet', 'sheets', 'sheets', $profile_revision{sheets}, ['rust_result:empty'] ],
        'a mapped stylesheet revision is not judged'
    );
    is_deeply(
        $unmapped->{rust}{tags},
        [ 'rust_result:empty', 'rust_revision:expected' ],
        'the default stylesheet revision still is'
    );
    is_deeply(
        [ @{ $entry->{rust} }{qw( profile revision )} ],
        [ 'entry-beta', $profile_revision{'entry-beta'} ],
        'a named declaration records its own revision'
    );

    my $failure = DW::CSSCleaner::rust_outcome(
        $LJ::SERVICE_ROLLOUT{css}, $http_css,
        sub { die "rewrite failed\n" }, profile => 'sheets'
    );
    is_deeply(
        [ @$failure{qw( ok status profile revision )} ],
        [ 0, 200, 'sheets', $profile_revision{sheets} ],
        'a failed rewrite preserves the service response metadata'
    );

    $LJ::SERVICE_ROLLOUT{css}{rust_url} = "$base/stale";
    my $perl_only = do { local %LJ::SERVICE_ROLLOUT; $attribute{css_event_style_attr}->($style) };
    is( $attribute{css_event_style_attr}->($style), $perl_only, 'wrong profile: Perl result' );
    my ($record) = records();
    is_deeply(
        [
            $record->{comparison}{result}, $record->{requested_profile},
            @{ $record->{rust} }{qw( error profile revision )}
        ],
        [ 'incomplete', 'entry-beta', 'unexpected profile', 'extcss', $revision ],
        'and never counted as exact'
    );
}

# nothing around the Perl cleaner can change what it does
{
    my $clean = $source{css_s2_final_buffer};
    local %LJ::SERVICE_ROLLOUT;
    my $perl_only = $clean->($http_css);

    {
        local %LJ::SERVICE_ROLLOUT = ( css => 'not a hash' );
        is( $clean->($http_css), $perl_only, 'broken settings' );
    }

    local %LJ::SERVICE_ROLLOUT = css_rollout('empty');
    for my $broken (
        qw( DW::CSSCleaner::rust_outcome DW::CSSCleaner::compare_inline
        DW::CSSCleaner::replay_record DW::ServiceRollout::finish )
        )
    {
        no strict 'refs';
        no warnings 'redefine';
        local *{$broken} = sub { die "boom\n" };
        is( $clean->($http_css), $perl_only, "$broken fails" );
        records();
    }

    {
        no warnings 'redefine';
        local *CSS::Cleaner::clean = sub { die "cleaner broke\n" };
        ok( !eval { $clean->($http_css); 1 }, "the Perl cleaner's failure is passed on" );
        is( $@, "cleaner broke\n", 'unchanged' );
    }

    # s2_run reads $@ after end_css
    $@ = "style failed\n";
    $clean->($http_css);
    is( $@, "style failed\n", 'a pending error is not cleared' );
    records();
}

# a pending alarm is the caller's time limit: no comparison, and Perl as usual
{
    local %LJ::SERVICE_ROLLOUT = css_rollout('trickle');
    my $clean   = $source{css_s2_final_buffer};
    my $handler = sub { die "caller's deadline\n" };
    local $SIG{ALRM} = $handler;

    my $before  = hits('trickle');
    my $started = Time::HiRes::time();
    Time::HiRes::alarm(20);
    like( $clean->($http_css), qr/^p \{ background: url/m, 'cleaned under an alarm' );
    my ($left) = Time::HiRes::getitimer( Time::HiRes::ITIMER_REAL() );
    my $elapsed = Time::HiRes::time() - $started;
    Time::HiRes::alarm(0);

    is( hits('trickle'), $before, 'the service is not called while an alarm is pending' );
    ok( $left > 0 && 20 - $left > $elapsed - 0.1, 'the alarm counted all the time spent' );
    is( $SIG{ALRM}, $handler, 'with its handler' );

    no warnings 'redefine';
    local *CSS::Cleaner::clean = sub { Time::HiRes::sleep(1) while 1 };
    Time::HiRes::alarm(0.2);
    ok( !eval { $clean->($http_css); 1 }, 'the alarm can still interrupt the Perl cleaner' );
    is( $@, "caller's deadline\n", "with the caller's own error" );
    Time::HiRes::alarm(0);
}

# s2_run's timed rendering: both ways it cleans a stylesheet, compared afterwards
{
    my $source = <<'S2';
layerinfo "type" = "core";
function builtin start_css();
function builtin end_css();
function page() {
    print safe "<style>p { color: red }</style>";
    print safe "<p style='color: green'>x</p>";
    start_css();
    print "p { color: blue }";
    end_css();
    print "[rendered]";
}
function fails() {
    print safe "<style>p { color: red }</style>";
    print safe "<p style='color: green'>x</p>";
    var int zero = 0;
    var int never = 1 / $zero;
}
S2
    my $compiled;
    S2::Compiler->new( {} )->compile_source(
        {
            type           => 'core',
            source         => \$source,
            output         => \$compiled,
            layerid        => 2,
            builtinPackage => 'S2::Builtin::LJ',
        }
    );
    S2::load_layer( 2, $compiled, 1 );

    my $ret;
    local $LJ::S2::ret_ref = \$ret;
    my $render = sub {
        my ( $function, $type ) = @_;
        my $context = S2::make_context(2);
        $context->[S2::SCRATCH] = {};
        $ret = '';
        return LJ::S2::s2_run( undef, $context, { contenttype => $type }, $function, {} );
    };

    local %LJ::SERVICE_ROLLOUT;
    $render->('page()');
    my $perl_only = $ret;

    %LJ::SERVICE_ROLLOUT = css_rollout('empty');

    # watch the real calls: when the service is called, and how often Perl cleans
    my ( @service_calls, $perl_runs );
    my $request       = \&DW::CSSCleaner::clean_stylesheet;
    my $list_request  = \&DW::CSSCleaner::clean_declarations;
    my $raw_request   = \&DW::CSSCleaner::clean_fragment;
    my $batch_request = \&DW::CSSCleaner::_batch;
    my $perl          = \&CSS::Cleaner::clean;
    no warnings 'redefine';
    my $watch = sub {
        my ($send) = @_;
        return sub {
            my ($timer) = Time::HiRes::getitimer( Time::HiRes::ITIMER_REAL() );
            push @service_calls, { timer => $timer, rendered => scalar( $ret =~ /\[rendered\]/ ) };
            return $send->(@_);
        };
    };
    local *DW::CSSCleaner::clean_stylesheet   = $watch->($request);
    local *DW::CSSCleaner::clean_declarations = $watch->($list_request);
    local *DW::CSSCleaner::clean_fragment     = $watch->($raw_request);
    local *DW::CSSCleaner::_batch             = $watch->($batch_request);
    local *CSS::Cleaner::clean                = sub {
        $perl_runs++;
        Time::HiRes::sleep(0.1);
        return $perl->(@_);
    };

    ok( $render->('page()'), 'rendered' );
    is( $ret,       $perl_only, 'the page is what Perl alone makes' );
    is( $perl_runs, 2,          'Perl cleaned each stylesheet once' );
    is_deeply(
        \@service_calls,
        [ { timer => 0, rendered => 1 } ],
        'the service was called once, after the rendering and its alarm were over'
    );

    my @records = records();
    is_deeply(
        [ map { [ $_->{operation}, decode_base64( $_->{prepared_base64} ) ] } @records ],
        [
            [ css_htmlcleaner_style               => 'p { color: red }' ],
            [ css_htmlcleaner_style_fragment      => 'p { color: red }' ],
            [ css_htmlcleaner_style_attr          => 'color: green' ],
            [ css_htmlcleaner_style_attr_fragment => 'color: green' ],
            [ css_s2_final_buffer                 => 'p { color: blue }' ],
            [ css_s2_final_buffer_fragment        => 'p { color: blue }' ],
        ],
        'each with the input Perl had'
    );
    for my $record (@records) {
        my $output = decode_base64( $record->{perl}{body_base64} );
        ok( length $output && index( $ret, $output ) >= 0, 'and the output Perl put in the page' );
        ok( $record->{perl}{duration_seconds} >= 0.1, 'and the time Perl took then' )
            if $record->{kind} eq 'stylesheet';
    }

    @service_calls = ();
    ok( !$render->('fails()'), 'a failing render' );
    like( $ret, qr/Error running style:.*division by zero/s, 'reports its own error' );
    is( scalar @service_calls, 0, 'and compares nothing' );

    ok( !$render->( 'fails()', 'text/css' ), 'a failing stylesheet render' );
    like( $ret, qr/Error running style:.*division by zero/s, 'reports its own stylesheet error' );
    is( scalar @service_calls, 0, 'does not compare its partial stylesheet' );

    # without S2's own limit, a caller's alarm is still pending after the render
    S2::set_run_timeout(0);
    local $SIG{ALRM} = sub { die "alarm fired\n" };
    Time::HiRes::alarm(20);
    ok( $render->('page()'), 'rendered under a caller alarm' );
    Time::HiRes::alarm(0);
    S2::set_run_timeout(4);
    is( scalar @service_calls, 0, 'which compares nothing' );

    Time::HiRes::alarm(20);
    ok( $render->( 'page()', 'text/css' ), 'stylesheet rendered under a caller alarm' );
    Time::HiRes::alarm(0);
    is( scalar @service_calls, 0, 'does not compare after the render clears the caller alarm' );
}

# Everything cleaned inside one scope is compared in one request to the service.
{
    my $page = sub {
        my ($count) = @_;
        my $html = join '', map { sprintf '<style>p { color: #%06x }</style>', $_ } 1 .. $count;
        LJ::CleanHTML::clean( \$html, { mode => 'allow' } );
        return $html;
    };
    my $plain     = sub { local %LJ::SERVICE_ROLLOUT; return $page->(@_) };
    my $perl_only = $plain->(100);
    my $sent_ids  = sub {
        return [ map { $_->{id} } @{ batch_sent()->{items} } ];
    };

    # 100 styles, each compared as a stylesheet and as a fragment: one request
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
        my @stats;
        no warnings 'redefine';
        local *DW::Stats::increment    = sub { push @stats, [ c => @_ ] };
        local *DW::Stats::distribution = sub { push @stats, [ d => @_ ] };

        my ( $before, @routes ) = ( batch_requests(), routes() );
        is( $page->(100),               $perl_only, 'the page is what Perl alone makes' );
        is( batch_requests() - $before, 1,          'one request to the service for 100 styles' );
        is_deeply( new_routes(@routes), [ 100, 100 ], 'which carried every comparison' );
        is_deeply( $sent_ids->(), [ 1 .. 200 ], 'each with its own id' );
        like( last_body($batch_received), qr/"id":"1"/, 'sent as a JSON string' );
        unlike( last_body($batch_received), qr/"id":\d/, 'and never as a number' );
        is_deeply(
            [ ( map { $_->{kind} } @{ batch_sent()->{items} } )[ 0, 1 ] ],
            [ 'stylesheet', 'fragment' ],
            'the stylesheet and its fragment check are independent items'
        );
        my $first = batch_sent()->{items}[0];
        is_deeply(
            [ sort keys %$first ],
            [qw( body_base64 id kind )],
            'a stylesheet has no profile or input mode of its own'
        );
        is( decode_base64( $first->{body_base64} ), 'p { color: #000001 }', 'with its input' );
        is( batch_sent()->{items}[1]{input}, 'bytes', 'a fragment says how it was read' );
        is( scalar( () = records() ),        0,       'every comparison was exact' );

        my @batch = grep { $_->[1] =~ /^dw\.css_cleaner\.batch\./ } @stats;
        is_deeply(
            [ map { [ @$_[ 0, 1 ], $_->[3] ] } grep { $_->[1] !~ /duration/ } @batch ],
            [
                [ c => 'dw.css_cleaner.batch.call',  ['status:ok'] ],
                [ d => 'dw.css_cleaner.batch.items', ['status:ok'] ],
            ],
            'one physical call is counted, with a bounded status'
        );
        is( ( grep { $_->[1] eq 'dw.css_cleaner.batch.items' } @batch )[0][2],
            200, 'and its items' );
        is( scalar( grep { $_->[1] eq 'dw.css_cleaner.batch.duration_seconds' } @batch ),
            1, 'and its time on the wire once' );

        # each comparison's own call is timed by the service's own measure
        my @shadow = grep {
            $_->[1] eq 'dw.service_rollout.call_duration_seconds'
                && grep { $_ eq 'role:shadow' }
                @{ $_->[3] }
        } @stats;
        is( scalar @shadow, 200, 'every item has a call duration' );
        is_deeply( [ keys %{ { map { $_->[2] => 1 } @shadow } } ],
            ['0.012500'], 'which is the one the service reported' );
    }

    # characters are told apart from bytes
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
        $source{css_html_style}->(qq{p::after { content: "\x{263a}" }});
        is_deeply(
            [ map { $_->{input} // '' } @{ batch_sent()->{items} } ],
            [ '', 'characters' ],
            'a fragment of characters is marked as such'
        );
        records();
    }

    # a profile the rollout names goes with the item
    {
        local %LJ::SERVICE_ROLLOUT =
            css_rollout( 'echo', profiles => { css_html_style_fragment => 'strict-1' } );
        $source{css_html_style}->('p { color: green }');
        is_deeply(
            [ map { $_->{profile} // '' } @{ batch_sent()->{items} } ],
            [ '', 'strict-1' ],
            'in the item it is for'
        );
        records();
    }

    # an enclosing scope sends once, whatever is cleaned inside it
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
        my $before = batch_requests();
        my $outer  = DW::CSSCleaner::hold_comparisons(
            sub {
                $page->(2);
                my $inner = DW::CSSCleaner::hold_comparisons( sub { $page->(3) } );
                $inner->();
                is( batch_requests(), $before, 'nothing is sent while the outer scope is open' );

                # A failed nested render discards its comparison callback.
                DW::CSSCleaner::hold_comparisons( sub { $page->(4) } );

                # the outer scope was not limited, so a timer started in it changes nothing
                local $SIG{ALRM} = sub { die "alarm fired\n" };
                Time::HiRes::alarm(20);
                DW::CSSCleaner::hold_comparisons( sub { $page->(1) } )->();
                Time::HiRes::alarm(0);
            }
        );
        is( batch_requests(), $before, 'nor when it has been left' );
        $outer->();
        is( batch_requests() - $before,        1,  'one request for all of it' );
        is( scalar @{ batch_sent()->{items} }, 12, 'with only the accepted cleanings' );
        is( scalar( () = records() ),          0,  'and every comparison is paired' );

        # one ending a scope which has a timer of its own, which limits it
        local $SIG{ALRM} = sub { die "alarm fired\n" };
        Time::HiRes::alarm(20);
        $before = batch_requests();
        is( $page->(5), $plain->(5), 'under a timer: same page' );
        Time::HiRes::alarm(0);
        is( batch_requests(), $before, 'nothing is sent' );
    }

    # nothing sampled, or a failed render, sends nothing
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout( 'echo', shadow_pct => 0 );
        my $before = batch_requests();
        is( $page->(10),      $plain->(10), 'not sampled: same page' );
        is( batch_requests(), $before,      'not sampled: no request' );

        $LJ::SERVICE_ROLLOUT{css}{shadow_pct} = 100;
        my $compare = eval {
            DW::CSSCleaner::hold_comparisons( sub { $page->(2); die "failed\n" } );
        };
        is( $@,               "failed\n", 'a failing scope fails its caller' );
        is( batch_requests(), $before,    'and sends nothing' );

        my $html = '<style>p { color: red }</style>';
        {
            no warnings 'redefine';
            local *DW::CSSCleaner::_rewrite_urls = sub { die "rewrite failed\n" };
            eval { LJ::CleanHTML::clean( \$html, { mode => 'allow' } ) };
            is( $@, "rewrite failed\n", 'a clean which dies still dies' );
        }
        is( batch_requests(), $before, 'and sends nothing' );
        records();
    }

    # the caller's state, and flush failures, stay out of its way
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
        my $compare = DW::CSSCleaner::hold_comparisons( sub { $page->(1) } );
        no warnings 'redefine';
        local *DW::CSSCleaner::_batch = sub { die "flush exploded\n" };
        ( $@, $! ) = ( 'kept', 7 );
        $compare->();
        is_deeply(
            [ "$@",   $! + 0 ],
            [ 'kept', 7 ],
            'a failing flush leaves $@ and $! as they were'
        );
    }

    # the primary output is the same when the service is not usable, and there is
    # no second try, one request at a time
    for my $mode (qw( batch-error batch-garbage batch-bad-envelope html short redirect )) {
        local %LJ::SERVICE_ROLLOUT = css_rollout($mode);
        my ( $before, @routes ) = ( batch_requests(), routes() );
        is( $page->(3),                 $plain->(3), "$mode: Perl's page" );
        is( batch_requests() - $before, 1,           "$mode: one request" );
        is_deeply(
            [ map { $_->{comparison}{result} } records() ],
            [ ('incomplete') x 6 ],
            "$mode: every comparison is incomplete"
        );
    }
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
        $LJ::SERVICE_ROLLOUT{css}{rust_url} = 'http://127.0.0.1:1';
        my @routes = routes();
        is( $page->(3), $plain->(3), 'unreachable service: Perl\'s page' );
        is_deeply( new_routes(@routes), [ 0, 0 ], 'and no request is made to anything else' );
        is_deeply(
            [ map { $_->{comparison}{result} } records() ],
            [ ('incomplete') x 6 ],
            'every comparison is incomplete'
        );
    }

    # a reply belongs to the item with its id, wherever it is, and only to that one
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('batch-shuffled');
        my @routes = routes();
        is( $page->(20),              $plain->(20), 'answers in another order: Perl\'s page' );
        is( scalar( () = records() ), 0,            'are still paired with the right items' );

        %LJ::SERVICE_ROLLOUT = css_rollout('batch-extra');
        $page->(5);
        is( scalar( () = records() ), 0, 'an id which was not sent is ignored' );

        %LJ::SERVICE_ROLLOUT = css_rollout('batch-extra-numeric');
        $page->(5);
        is( scalar( () = records() ), 0, 'a numeric id does not invalidate a string id' );

        my %cases = (
            'batch-repeated'             => 'an id answered twice',
            'batch-missing'              => 'an id never answered',
            'batch-numeric-id'           => 'an id answered as a number',
            'batch-unpadded'             => 'base64 without its padding',
            'batch-noncanonical'         => 'base64 which is not the canonical encoding',
            'batch-no-revision'          => 'a reply with no revision',
            'batch-typed-fragment-field' => 'fragment fields on a stylesheet',
        );

        for my $mode ( sort keys %cases ) {
            %LJ::SERVICE_ROLLOUT = css_rollout($mode);
            is( $page->(5), $plain->(5), "$mode: Perl's page" );
            is_deeply( [ map { $_->{comparison}{result} } records() ],
                ['incomplete'], "$cases{$mode}: only that item is incomplete" );
        }
    }
}

done_testing;
