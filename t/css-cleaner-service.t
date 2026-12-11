# t/css-cleaner-service.t
#
# The CSS cleaner service: which service responses are accepted, what each
# cleaner is given by /extcss and by the other places that clean a stylesheet or
# a style attribute, what is cached, compared and logged, and what is returned
# when something fails.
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

        # the service says which profile it used; the "stale" one ignores the query
        my ($asked) = $path =~ /\?profile=([^&]*)/;
        $asked =~ s/%([0-9A-F]{2})/chr hex $1/ge if defined $asked;

        my $reply = sub {
            my (%args) = @_;
            my $out    = $args{body} // 'p {}';
            my @head   = (
                'HTTP/1.1 ' .        ( $args{status} // '200 OK' ),
                'Content-Type: ' .   ( $args{type}   // 'text/css; charset=utf-8' ),
                'Content-Length: ' . ( $args{length} // length $out ),
                'Connection: close',
            );
            my $default = $path =~ m!/v1/css/declarations(?:\?|$)! ? 'declarations' : 'extcss';
            my $profile = $args{profile} // $asked // $default;
            push @head,
                'X-DW-CSS-Policy-Revision: '
                . ( $args{revision} // $profile_revision{$profile} // $revision ),
                'X-DW-CSS-Profile: ' . $profile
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

# the path and query of the last request
sub requested {
    open my $fh, '<', $log->filename or die;
    my @paths = <$fh>;
    chomp( my $last = $paths[-1] );
    return $last;
}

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
        is( hits('echo'),             $before + 1, "$operation: compared" );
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
property string plain_value {}
set authored_list = [ "red", "blue" ];
set authored_map = { "side" => "url(https://example.com/a.png)" };
set authored_empty = "";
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
    is_deeply(
        [ sort map { "$_->{operation}: " . decode_base64( $_->{prepared_base64} ) } @comparisons ],
        [
            'css_s2_color_template: .journal-example p { color: #111111 }',
            'css_s2_custom_css: @import url(other.css);',
            'css_s2_property: blue',
            'css_s2_property: color: green',
            'css_s2_property: red',
            'css_s2_property: url("https://example.com/a.png")',
        ],
        'every CSS cleaning pass is compared under a fixed operation name'
    );
    is_deeply(
        [
            sort map { decode_base64( $_->{prepared_base64} ) }
            grep     { $_->{input_may_include_perl_cleaned_css} } @comparisons
        ],
        [ 'blue', 'red', 'url("https://example.com/a.png")' ],
        'shared list and map inputs can contain CSS rewritten in a previous context'
    );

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
    is( scalar( () = records() ), 0,          'and so does the Perl side of the comparison' );

    $LJ::SERVICE_ROLLOUT{css}{rust_url} = "$base/empty";
    $clean->($template);
    my ($record) = records();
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
    my $request      = \&DW::CSSCleaner::clean_stylesheet;
    my $list_request = \&DW::CSSCleaner::clean_declarations;
    my $perl         = \&CSS::Cleaner::clean;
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
        [ ( { timer => 0, rendered => 1 } ) x 3 ],
        'the service was called after the rendering and its alarm were over'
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

done_testing;
