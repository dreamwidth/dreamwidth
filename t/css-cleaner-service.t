# t/css-cleaner-service.t
#
# The CSS cleaner service: which service responses are accepted, what each
# cleaner is given by /extcss and by the other places that clean a stylesheet,
# what is cached, compared and logged, and what is returned when something fails.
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
            push @head, 'X-DW-CSS-Policy-Revision: ' . ( $args{revision} // $revision ),
                'X-DW-CSS-Profile: extcss'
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
    my ($mode) = @_;
    return (
        css => {
            enabled          => 1,
            rust_url         => "$base/$mode",
            rust_primary_pct => 100,
            shadow_pct       => 100,
            discrepancy_log  => "$log_dir/log",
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

# S2 properties: custom_css as written, and no other CSS property
{
    my $source = <<'S2';
layerinfo "type" = "core";
property string custom_css { string_mode = "css"; }
property string custom_colors_template { string_mode = "css"; }
set custom_css = "@import url(other.css);";
set custom_colors_template = "%%new%% p { color: %%foreground%% }";
S2
    my $compiled;
    S2::Compiler->new( {} )->compile_source(
        {
            type           => 'core',
            source         => \$source,
            output         => \$compiled,
            layerid        => 1,
            builtinPackage => 'S2::Builtin::LJ',
        }
    );
    S2::load_layer( 1, $compiled, 1 );
    my $context = S2::make_context(1);

    local %LJ::SERVICE_ROLLOUT = css_rollout('echo');
    my $before = hits('echo');
    LJ::S2::escape_all_props( $context, [1] );

    is( hits('echo'), $before + 1, 'only one property is a whole stylesheet' );
    is( received(), '@import url(other.css);', 'sent before the Perl cleaner saw it' );
    like( $context->[S2::PROPS]{custom_css}, qr/import rule/, 'and Perl cleaned it' );
    like( $context->[S2::PROPS]{custom_colors_template},
        qr/%%foreground%%/, 'the template is left for rendering' );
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
    start_css();
    print "p { color: blue }";
    end_css();
    print "[rendered]";
}
function fails() {
    print safe "<style>p { color: red }</style>";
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
    my $request = \&DW::CSSCleaner::clean_stylesheet;
    my $perl    = \&CSS::Cleaner::clean;
    no warnings 'redefine';
    local *DW::CSSCleaner::clean_stylesheet = sub {
        my ($timer) = Time::HiRes::getitimer( Time::HiRes::ITIMER_REAL() );
        push @service_calls, { timer => $timer, rendered => scalar( $ret =~ /\[rendered\]/ ) };
        return $request->(@_);
    };
    local *CSS::Cleaner::clean = sub {
        $perl_runs++;
        Time::HiRes::sleep(0.1);
        return $perl->(@_);
    };

    ok( $render->('page()'), 'rendered' );
    is( $ret,       $perl_only, 'the page is what Perl alone makes' );
    is( $perl_runs, 2,          'Perl cleaned each stylesheet once' );
    is_deeply(
        \@service_calls,
        [ ( { timer => 0, rendered => 1 } ) x 2 ],
        'the service was called after the rendering and its alarm were over'
    );

    my @records = records();
    is_deeply(
        [ map { [ $_->{operation}, decode_base64( $_->{prepared_base64} ) ] } @records ],
        [
            [ css_htmlcleaner_style => 'p { color: red }' ],
            [ css_s2_final_buffer   => 'p { color: blue }' ],
        ],
        'each with the input Perl had'
    );
    for my $record (@records) {
        my $output = decode_base64( $record->{perl}{body_base64} );
        ok( length $output && index( $ret, $output ) >= 0, 'and the output Perl put in the page' );
        ok( $record->{perl}{duration_seconds} >= 0.1, 'and the time Perl took then' );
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
