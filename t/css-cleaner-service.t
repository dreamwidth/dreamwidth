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
    extcss       => $revision,
    declarations => 'css-test+lightningcss-test+declarations+' . ( 'a' x 64 ),
    'entry-beta' => 'css-test+lightningcss-test+entry-beta+' . ( 'b' x 64 ),
    sheets       => 'css-test+lightningcss-test+sheets+' . ( 'c' x 64 ),
    'strict-1'   => 'css-test+strict-1+' . ( 'e' x 64 ),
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
my $log            = File::Temp->new;
my $received       = File::Temp->new;    # the last body posted
my $batch_log      = File::Temp->new;    # one line for each request to the batch route
my $batch_received = File::Temp->new;    # the last body posted to the batch route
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

        if ( length $body ) {
            open $fh, '>', $received->filename or die;
            binmode $fh;
            print {$fh} $body;
            close $fh;
        }

        # the service says which profile it used; the "stale" one ignores the query
        my ($asked) = $path =~ /\?profile=([^&]*)/;
        $asked =~ s/%([0-9A-F]{2})/chr hex $1/ge if defined $asked;

        my $reply = sub {
            my (%args) = @_;
            my $out    = $args{body} // 'p {}';
            my $type   = 'text/css; charset=utf-8';
            my @head   = (
                'HTTP/1.1 ' .        ( $args{status} // '200 OK' ),
                'Content-Type: ' .   ( $args{type}   // $type ),
                'Content-Length: ' . ( $args{length} // length $out ),
                'Connection: close',
            );
            my $default = $path =~ m!/v1/css/declarations(?:\?|$)! ? 'declarations' : 'extcss';
            my $profile = $args{profile} // $asked // $default;
            my $said = $args{no_revision} ? undef : $args{revision} // $profile_revision{$profile}
                // $revision;
            push @head, "X-DW-CSS-Policy-Revision: $said", "X-DW-CSS-Profile: $profile"
                unless $args{no_revision};
            push @head, "Location: $args{location}" if $args{location};

            $emit->(
                {
                    head       => \@head,
                    body       => $out,
                    status     => $args{status} // '200 OK',
                    type_wrong => defined $args{type} && $args{type} ne $type,
                    revision   => $said,
                    profile    => $profile,
                }
            );
        };

        my ($mode) = split m!/!, $path;
        if ( $mode eq 'source.css' ) {
            my $body = 'p { background: url(img/a.png) }';
            $body = 'p{color:red}' if $path =~ /reprint/;
            $body = $import_css    if $path =~ /import/;
            if ( $path eq 'source.css/perl-empty' ) {
                $body                     = $fetched_empty_stylesheet ? 'p { color: green }' : '';
                $fetched_empty_stylesheet = 1;
            }
            $reply->( body => $body, no_revision => 1 );
        }
        elsif ( $mode eq 'url-print' ) {
            $reply->( body => qq{$body\n} );
        }
        elsif ( $mode eq 'reprint' )  { $reply->( body        => 'p { color: red; }' ) }
        elsif ( $mode eq 'echo' )     { $reply->( body        => $body ) }
        elsif ( $mode eq 'stale' )    { $reply->( body        => $body, profile => 'extcss' ) }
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
                };
        }

        if ( $mode eq 'url-print' ) {
            $_->{comparison} = 'equivalent' for @items;
        }
        if ( $mode eq 'batch-comparison' ) {
            $items[0]{comparison}        = 'equivalent';
            $items[1]{comparison}        = 'uncomparable';
            $items[2]{comparison}        = 'different';
            $items[2]{normalized_base64} = encode_base64( 'color: red', '' );
            $_->{body_base64} = encode_base64( 'color: blue', '' ) for @items;
        }
        @items = reverse @items if $mode eq 'batch-shuffled';
        push @items, { %{ $items[0] }, id => '999' } if $mode eq 'batch-extra';
        push @items, { %{ $items[0] }, id => 1 }     if $mode eq 'batch-extra-numeric';
        $items[0]{id} = 1 if $mode eq 'batch-numeric-id';
        push @items, { %{ $items[0] } }   if $mode eq 'batch-repeated';
        pop @items                        if $mode eq 'batch-missing';
        $items[0]{body_base64} =~ s/=+$// if $mode eq 'batch-unpadded';
        $items[0]{body_base64} = 'cB==' if $mode eq 'batch-noncanonical';
        $items[0]{revision}    = ''     if $mode eq 'batch-no-revision';
        $raw->( '200 OK', JSON->new->utf8->canonical->encode( { items => \@items } ) );
    };

    while ( my $conn = $server->accept ) {
        my ($path) = ( <$conn> // '' ) =~ m!^\S+ /(\S*)!;
        next unless defined $path;

        my $compare;
        my $length = 0;
        while ( defined( my $line = <$conn> ) ) {
            $compare = 1  if $line =~ /^X-DW-CSS-Compare:\s*1/i;
            $length  = $1 if $line =~ /^Content-Length:\s*(\d+)/i;
            last if $line =~ /^\r?$/;
        }
        my $body = '';
        read $conn, $body, $length if $length;

        if ( $path =~ m!/v1/css/batch$! ) {
            $serve_batch->( $conn, $path, $body );
        }
        else {
            $serve->(
                $conn, $path, $body,
                sub {
                    push @{ $_[0]{head} }, 'X-DW-CSS-Comparison: equivalent'
                        if $compare && $path =~ m!^(?:reprint|url-print)/!;
                    $print->( $conn, $_[0] );
                }
            );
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

sub received { return last_body($received) }

sub hits {
    my ($mode) = @_;
    open my $fh, '<', $log->filename or die;
    return scalar grep { m!^\Q$mode\E(?:/|$)! } <$fh>;
}

# the path and query of the last request
sub requested {
    open my $fh, '<', $log->filename or die;
    my @paths = <$fh>;
    chomp( my $last = $paths[-1] // '' );
    return $last;
}

# cleanings the service has been asked for, alone or as batch items
sub cleanings_sent {
    open my $fh, '<', $log->filename or die;
    return scalar grep { m!/v1/css/! } <$fh>;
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

    my $source = "p { content: '\xc3\xa9' }";
    my $perl   = { body => $source, content_type => DW::CSSCleaner::content_type('perl') };
    my $reply  = { body => "$source\n", revision => $revision, comparison => 'equivalent' };
    my $rust   = DW::CSSCleaner::rust_outcome( {}, $source, undef, reply => $reply, compare => 1 );
    is( DW::CSSCleaner::compare_inline( $perl, $rust )->{result}, 'equivalent', 'safe reprint' );
    is( DW::CSSCleaner::compare( $perl, $rust )->{result}, 'different', 'encoding wins' );
    $rust = DW::CSSCleaner::rust_outcome(
        {}, $source, sub { 'rewritten' },
        reply   => $reply,
        compare => 1
    );
    is( DW::CSSCleaner::compare_inline( $perl, $rust )->{result}, 'different', 'Rust hook wins' );

    my $rejected = DW::CSSCleaner::perl_outcome($import_css);
    my $other =
        DW::CSSCleaner::rust_outcome( {}, $import_css, undef, reply => $reply, compare => 1 );
    is( DW::CSSCleaner::compare_inline( $rejected, $other )->{result},
        'different', 'Perl rejection wins' );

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

    for my $primary ( 0, 100 ) {
        local %LJ::SERVICE_ROLLOUT = rollout( 'reprint', $primary, 100 );
        my $samples = 0;
        no warnings 'redefine';
        local *DW::ServiceRollout::sample_shadow = sub { $samples++; return 1 };
        my $r = extcss("reprint-$primary");
        is( $samples, 1, 'one sampling decision per miss' );
        like(
            $r->response_content,
            $primary ? qr/p \{ color: red; \}/ : qr/p\{color:red\}/,
            'the chosen cleaner still answers'
        );
        is(
            scalar( () = records() ),
            $primary ? 1 : 0,
            'only shadow Rust calls request the extra comparison pass'
        );

        extcss("hook-$primary");
        my ($record) = records();
        is( $record->{comparison}{result}, 'different',
            'a Perl URL rewrite overrides equivalence' );
    }

    {
        local %LJ::SERVICE_ROLLOUT = rollout( 'url-print', 0, 100 );
        like( extcss('same-hook')->response_content, qr/\Q$rewritten\E/,
            'proxy still serves Perl' );
        is( scalar( () = records() ), 0, 'same external URL rewrite on both sides' );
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

# An equivalent response can have undergone the same URL transform as Perl.
# A rewrite inside a string or comment is not evidence about CSS URLs.
{
    local %LJ::SERVICE_ROLLOUT = css_rollout('url-print');
    my $clean = $source{css_s2_custom_css};
    $clean->($http_css);
    is( scalar( () = records() ), 0, 'same proxy target on a reprint' );
    $clean->('p{background:url()}');
    is( scalar( () = records() ), 0, 'an empty URL can acquire quotes' );
    my $send = DW::CSSCleaner::hold_comparisons( sub { $clean->($http_css) } );
    $send->();
    ok( batch_sent()->{items}[0]{compare}, 'compare the input before URL rewriting' );
    is( scalar( () = records() ), 0, 'same proxy target in a batch' );

    for my $bad ( q{p{content:'url(x)'}}, q{/* url(x) */ p{color:red}} ) {
        $clean->($bad);
        is( scalar( () = records() ), 1, 'URL-like text outside a URL stays visible' );
    }
    LJ::Hooks::are_hooks('css_cleaner_transform');
    local $LJ::HOOKS{css_cleaner_transform} =
        [ sub { my $ref = shift; $$ref =~ s/a\.png/b.png/ if $$ref =~ /\n\z/ } ];
    $clean->($http_css);
    is( scalar( () = records() ), 1, 'a different target after the hook stays visible' );
}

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
        is( hits('echo'),             $before + 1, "$operation: compared once" );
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
    for my $operation (qw( css_html_style css_s2_final_buffer css_s2_custom_css )) {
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

    # values which are not compared still get the URL rewriting
    {
        LJ::Hooks::are_hooks('css_cleaner_transform');
        local $LJ::HOOKS{css_cleaner_transform} = [ sub { ${ $_[0] } .= '/* hooked */' } ];
        local %LJ::SERVICE_ROLLOUT;
        my $props = $cleaned->();
        is_deeply(
            [
                @$props{qw( authored_value custom_colors_template )}, $props->{authored_list}[0],
                $props->{authored_map}{side}
            ],
            [
                map { "$_/* hooked */" } 'color: green', '%%new%% p { color: %%foreground%% }',
                'red', 'url(https://example.com/a.png)'
            ],
            'every css property is rewritten'
        );
    }

    my $cleanings = 0;
    my $perl      = \&CSS::Cleaner::clean;
    no warnings 'redefine';
    local *CSS::Cleaner::clean = sub { $cleanings++; return $perl->(@_) };

    local %LJ::SERVICE_ROLLOUT;
    my $perl_only = $cleaned->();
    my $once      = $cleanings;

    %LJ::SERVICE_ROLLOUT = css_rollout('empty');
    $cleanings           = 0;
    is_deeply( $cleaned->(), $perl_only, 'the context holds what Perl alone makes' );
    is( $cleanings, $once, 'comparing does not clean again with Perl' );

    my @values =
        ( [ css_s2_attrib => 'margin: 0' ], [ css_s2_custom_css => '@import url(other.css);' ] );
    my $compared = sub {
        return [ sort map { "$_->{operation}: " . decode_base64( $_->{prepared_base64} ) }
                records() ];
    };
    is_deeply(
        $compared->(),
        [ map { "$_->[0]: $_->[1]" } @values ],
        'only custom_css and css-attrib values are compared'
    );

    # held by a caller with its own time limit: nothing goes until it is over
    {
        my ( $before, $batches ) = ( cleanings_sent(), batch_requests() );
        $cleanings = 0;
        my $context;
        my $compare = DW::CSSCleaner::hold_comparisons( sub { $context = $cleaned->() } );
        is( cleanings_sent(), $before, 'nothing is sent while comparisons are held' );
        $compare->();
        is_deeply( $context, $perl_only, 'held: same context' );
        is( $cleanings,                  $once,       'held: Perl cleaned once' );
        is( cleanings_sent() - $before,  @values + 0, 'then every value is compared' );
        is( batch_requests() - $batches, 1,           'in one request' );
        is_deeply(
            $compared->(),
            [ map { "$_->[0]: $_->[1]" } @values ],
            'held: with the same inputs'
        );
    }

    my $skipped = sub {
        my ($why) = @_;
        my $before = hits('empty');
        $cleanings = 0;
        is_deeply( $cleaned->(), $perl_only, "$why: same context" );
        is_deeply(
            [ hits('empty') - $before, $cleanings ],
            [ 0,                       $once ],
            "$why: nothing sent or cleaned twice"
        );
    };

    $LJ::SERVICE_ROLLOUT{css}{shadow_pct} = 0;
    $skipped->('not sampled');

    $LJ::SERVICE_ROLLOUT{css}{shadow_pct} = 100;
    local $SIG{ALRM} = sub { die "alarm fired\n" };
    Time::HiRes::alarm(20);
    $skipped->('under an alarm');
    Time::HiRes::alarm(0);
}

# the Perl cleaner's and the URL hook's failures stay the caller's, and neither
# is run again for the comparison
{
    local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
    LJ::Hooks::are_hooks('css_cleaner_transform');
    for my $broken (qw( cleaner hook )) {
        my ( $cleanings, $rewrites ) = ( 0, 0 );
        my $perl = \&CSS::Cleaner::clean;
        no warnings 'redefine';
        local *CSS::Cleaner::clean = sub {
            $cleanings++;
            die "cleaner broke\n" if $broken eq 'cleaner';
            return $perl->(@_);
        };
        local $LJ::HOOKS{css_cleaner_transform} =
            [ sub { $rewrites++; die "hook broke\n" if $broken eq 'hook' } ];
        my $before = cleanings_sent();
        ok( !eval { $source{css_s2_custom_css}->('p {}'); 1 }, "the $broken fails" );
        is( $@, "$broken broke\n", 'unchanged' );
        is_deeply(
            [ $cleanings, $rewrites, cleanings_sent() - $before ],
            [ 1, $broken eq 'hook' ? 1 : 0, 0 ],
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
        is( hits('echo'),     $before + 1,                "$operation: compared once" );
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

    # Byte input can contain literal UTF-8 alongside HTML character references.
    for my $operation (qw( css_event_style_attr css_comment_style_attr css_html_style_attr )) {
        $attribute{$operation}->("--separator: '\xc3\xa9 &#183; &amp;#183;'");
        is(
            received(),
            "--separator: '\xc3\xa9 \xc2\xb7 &#183;'",
            "$operation: decode once and preserve literal UTF-8"
        );
    }
    $attribute{css_event_style_attr}->("--separator: '\xff &#183;'");
    is( received(), "--separator: '\xff \xb7'", 'leave invalid input bytes alone' );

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

# a source can be given a profile of its own
{
    local %LJ::SERVICE_ROLLOUT = css_rollout(
        'echo',
        profiles => {
            css_event_style_attr   => 'entry-beta',
            css_comment_style_attr => 'odd name&x=1',
            css_html_style         => 'sheets',
            css_s2_custom_css      => 'sheets',
            css_s2_final_buffer    => 'entry-beta',
        }
    );

    $attribute{css_event_style_attr}->($style);
    is( requested(), 'echo/v1/css/declarations?profile=entry-beta', 'declarations profile' );
    $attribute{css_comment_style_attr}->($style);
    is( requested(), 'echo/v1/css/declarations?profile=odd%20name%26x%3D1', 'escaped' );
    $source{css_html_style}->($http_css);
    is( requested(), 'echo/v1/css/stylesheet?profile=sheets', 'stylesheet profile' );
    $source{css_s2_custom_css}->($http_css);
    is( requested(), 'echo/v1/css/stylesheet?profile=sheets', 'S2 property profile' );
    $source{css_s2_final_buffer}->($http_css);
    is( requested(), 'echo/v1/css/stylesheet?profile=entry-beta', 'S2 buffer profile' );
    $source{css_htmlcleaner_style}->($http_css);
    is( requested(), 'echo/v1/css/stylesheet', 'each source has its own' );
    $attribute{css_s2_attrib}->($style);
    is( requested(), 'echo/v1/css/declarations', 'other sources get the default' );
    is( scalar( () = records() ), 0, 'all exact' );

    $LJ::SERVICE_ROLLOUT{css}{rust_url} = "$base/empty";
    $source{css_html_style}->($http_css);
    $source{css_htmlcleaner_style}->($http_css);
    $attribute{css_event_style_attr}->($style);
    my ( $mapped, $unmapped, $entry ) = records();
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
            [ css_htmlcleaner_style      => 'p { color: red }' ],
            [ css_htmlcleaner_style_attr => 'color: green' ],
            [ css_s2_final_buffer        => 'p { color: blue }' ],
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

# The original diff survives even when the service can explain a difference
# with a second diff against the unfiltered print.
{
    local %LJ::SERVICE_ROLLOUT = css_rollout('batch-comparison');
    my $before = batch_requests();
    my $send   = DW::CSSCleaner::hold_comparisons(
        sub {
            for my $css ( 'color:blue;', 'bad;color:blue', 'color:red;', 'expression(x)' ) {
                DW::CSSCleaner::clean_inline( 'test', $css, LJ::CSS::Cleaner->new,
                    declarations => 1 );
            }
        }
    );
    $send->();
    is( batch_requests() - $before, 1, 'no second request to compare' );
    my $items = batch_sent()->{items};
    ok( $items->[0]{compare},         'compare the original' );
    ok( !exists $items->[3]{compare}, 'never normalize a rejection as the original' );
    my @records = records();
    is_deeply(
        [ map { $_->{comparison}{result} } @records ],
        [qw( uncomparable different different )],
        'only the equivalent item was suppressed'
    );
    like( $records[1]{delta}{text},            qr/^-color:red;/m, 'original difference' );
    like( $records[1]{normalized_delta}{text}, qr/^-color: red/m, 'normalized difference' );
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

    # 100 styles: one request
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
        my @stats;
        no warnings 'redefine';
        local *DW::Stats::increment    = sub { push @stats, [ c => @_ ] };
        local *DW::Stats::distribution = sub { push @stats, [ d => @_ ] };

        my ( $before, $sent ) = ( batch_requests(), cleanings_sent() );
        is( $page->(100),               $perl_only, 'the page is what Perl alone makes' );
        is( batch_requests() - $before, 1,          'one request to the service for 100 styles' );
        is( cleanings_sent() - $sent,   100,        'which carried every comparison' );
        is_deeply( $sent_ids->(), [ 1 .. 100 ], 'each with its own id' );
        like( last_body($batch_received), qr/"id":"1"/, 'sent as a JSON string' );
        unlike( last_body($batch_received), qr/"id":\d/, 'and never as a number' );
        my $first = batch_sent()->{items}[0];
        is_deeply(
            [ sort keys %$first ],
            [qw( body_base64 compare id kind )],
            'an item names no profile unless the rollout does'
        );
        is( $first->{kind}, 'stylesheet', 'with its kind' );
        is( decode_base64( $first->{body_base64} ), 'p { color: #000001 }', 'and its input' );
        is( scalar( () = records() ), 0, 'every comparison was exact' );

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
            100, 'and its items' );
        is( scalar( grep { $_->[1] eq 'dw.css_cleaner.batch.duration_seconds' } @batch ),
            1, 'and its time on the wire once' );

        # each comparison's own call is timed by the service's own measure
        my @shadow = grep {
            $_->[1] eq 'dw.service_rollout.call_duration_seconds'
                && grep { $_ eq 'role:shadow' }
                @{ $_->[3] }
        } @stats;
        is( scalar @shadow, 100, 'every item has a call duration' );
        is_deeply( [ keys %{ { map { $_->[2] => 1 } @shadow } } ],
            ['0.012500'], 'which is the one the service reported' );
    }

    # a profile the rollout names goes with the item
    {
        local %LJ::SERVICE_ROLLOUT =
            css_rollout( 'echo', profiles => { css_html_style => 'strict-1' } );
        $source{css_html_style}->('p { color: green }');
        is_deeply( [ map { $_->{profile} } @{ batch_sent()->{items} } ],
            ['strict-1'], 'in the item it is for' );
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
        is( batch_requests() - $before,        1, 'one request for all of it' );
        is( scalar @{ batch_sent()->{items} }, 6, 'with only the accepted cleanings' );
        is( scalar( () = records() ),          0, 'and every comparison is paired' );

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
        my $before = batch_requests();
        is( $page->(3),                 $plain->(3), "$mode: Perl's page" );
        is( batch_requests() - $before, 1,           "$mode: one request" );
        is_deeply(
            [ map { $_->{comparison}{result} } records() ],
            [ ('incomplete') x 3 ],
            "$mode: every comparison is incomplete"
        );
    }
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
        $LJ::SERVICE_ROLLOUT{css}{rust_url} = 'http://127.0.0.1:1';
        my $before = cleanings_sent();
        is( $page->(3),       $plain->(3), 'unreachable service: Perl\'s page' );
        is( cleanings_sent(), $before,     'and no request is made to anything else' );
        is_deeply(
            [ map { $_->{comparison}{result} } records() ],
            [ ('incomplete') x 3 ],
            'every comparison is incomplete'
        );
    }

    # a reply belongs to the item with its id, wherever it is, and only to that one
    {
        local %LJ::SERVICE_ROLLOUT = css_rollout('batch-shuffled');
        is( $page->(20),              $plain->(20), 'answers in another order: Perl\'s page' );
        is( scalar( () = records() ), 0,            'are still paired with the right items' );

        %LJ::SERVICE_ROLLOUT = css_rollout('batch-extra');
        $page->(5);
        is( scalar( () = records() ), 0, 'an id which was not sent is ignored' );

        %LJ::SERVICE_ROLLOUT = css_rollout('batch-extra-numeric');
        $page->(5);
        is( scalar( () = records() ), 0, 'a numeric id does not invalidate a string id' );

        my %cases = (
            'batch-repeated'     => 'an id answered twice',
            'batch-missing'      => 'an id never answered',
            'batch-numeric-id'   => 'an id answered as a number',
            'batch-unpadded'     => 'base64 without its padding',
            'batch-noncanonical' => 'base64 which is not the canonical encoding',
            'batch-no-revision'  => 'a reply with no revision',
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
