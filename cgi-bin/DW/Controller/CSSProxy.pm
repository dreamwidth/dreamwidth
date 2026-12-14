#!/usr/bin/perl
#
# This code is based on code originally created by the LiveJournal project
# owned and operated by Live Journal, Inc. The code has been modified and expanded
# by Dreamwidth Studios, LLC. These files were originally licensed under
# the terms of the license supplied by Live Journal, Inc, which can
# currently be found at:
#
# http://code.livejournal.org/trac/livejournal/browser/trunk/LICENSE-LiveJournal.txt
#
# In accordance with the original license, this code and all its
# modifications are provided under the GNU General Public License.
# A copy of that license can be found in the LICENSE file included as
# part of this distribution.
#
#
# Authors:
#      Jen Griffin <kareila@livejournal.com>
#
# Copyright (c) 2020 by Dreamwidth Studios, LLC.

package DW::Controller::CSSProxy;

use strict;

use DW::Controller;
use DW::CSSCleaner;
use DW::Routing;
use DW::ServiceRollout;

use Digest::SHA1;
use URI::URL;

DW::Routing->register_string( '/extcss', \&extcss_handler, app => 1 );

sub extcss_handler {
    my ( $ok, $rv ) = controller( anonymous => 1, skip_domsess => 1 );
    return $rv unless $ok;

    my $r = $rv->{r};

    my $print = sub {
        $r->content_type("text/css");
        $r->print( $_[0] );
        return $r->OK;
    };

    # don't allow access via www.
    my $host = lc $r->header_in("Host");
    $host =~ s/:.*//;    # remove port numbers
    if (

        $host eq $LJ::DOMAIN || $host eq $LJ::DOMAIN_WEB
        )

    {
        return $print->("/* invalid domain */");
    }

    # we should have one GET param: u is the URL of the stylesheet to be cleaned
    my $url = $r->get_args->{u};

    return $print->("/* invalid URL */")
        unless $url
        and $url =~ m{^https?://}
        and $url !~ /[<>]/;

    # Without a rollout, everything here is the Perl cleaner. With one, a URL is
    # answered by either implementation, and each has its own cache: Rust's is
    # also keyed by the policy revision we expect.
    my $rollout = DW::ServiceRollout->new( 'extcss', DW::CSSCleaner::extcss_settings() );
    my $primary = $rollout ? $rollout->choose_primary($url) : 'perl';
    my $revision =
        $primary eq 'rust' ? DW::CSSCleaner::expected_revision( $rollout->config ) : undef;
    my $memkey =
        $primary eq 'rust'
        ? "css-rust:" . Digest::SHA1::sha1_hex("$revision $url")
        : "css:" . Digest::SHA1::sha1_hex($url);

    my $print_clean = sub {
        my ( $css, $how ) = @_;
        $rollout->finish($how) if $rollout;
        $r->content_type( DW::CSSCleaner::content_type($primary) );
        $r->print($css);
        return $r->OK;
    };

    my $cached_clean = LJ::MemCache::get($memkey);

    # Preserve Perl's refetch behavior for empty stylesheets. An empty Rust
    # result can also mean that the cleaner removed all the rules.
    my $hit = $primary eq 'rust' ? defined $cached_clean : $cached_clean;
    $rollout->record_lookup($hit) if $rollout;
    return $print_clean->( $cached_clean, 'cache_hit' ) if $hit;

    my $ua = LJ::get_useragent(
        role     => "extcss",
        timeout  => $LJ::CSS_FETCH_TIMEOUT || 2,
        max_size => 1024 * 300,
    );
    my $res = $ua->get($url);

    unless ( $res->is_success ) {
        my $errmsg = $res->error_as_HTML;
        $errmsg =~ s/<.+?>//g;
        $errmsg =~ s/[^\w ]/ /g;
        $errmsg =~ s/\s+/ /g;
        $rollout->finish('origin_error') if $rollout;
        return $print->("/* Error fetching CSS: $errmsg */");
    }

    my $pragma  = $res->header("Pragma");
    my $nocache = $pragma && $pragma =~ /no-cache/i;

    my $unclean = $res->content;

    # Braindead URL rewriting. Once there's a proper CSS parser
    # behind the CSS cleaner this can be done more intelligently,
    # but this should do for now aside from some odd-ball cases.
    # We do this before CSS cleaning to avoid this being used to introduce nasties.
    $unclean =~ s/\burl\(([\"\']?)(.+?)\1\)/ 'url('.URI::URL->new($2, $url)->abs().')' /egi;

    # Both implementations start from these bytes, never from each other's output.
    my $perl_body;
    my $perl = sub {
        my $result = DW::CSSCleaner::perl_outcome($unclean);
        $perl_body = $result->{body};
        return $result;
    };

    my $sampled = $rollout && DW::ServiceRollout::sample_shadow( $rollout->config );
    my $result  = !$rollout ? $perl->() : $rollout->run(
        sampled => $sampled,
        calls   => {
            perl => $perl,
            rust => sub {
                return DW::CSSCleaner::rust_outcome(
                    $rollout->config, $unclean, undef,

                    # Keep the extra parse out of the serving deadline.
                    compare           => $sampled && $primary eq 'perl',
                    rewritten_control => $perl_body
                );
            },
        },
        compare => \&DW::CSSCleaner::compare,
        record  => sub {
            return DW::CSSCleaner::replay_record(
                url             => $url,
                response        => $res,
                prepared        => $unclean,
                perl            => $_[0],
                rust            => $_[1],
                discrepancy_log => $rollout->config->{discrepancy_log},
            );
        },
    );

    # Only the service can fail here. Send nothing instead of falling back, and
    # cache nothing.
    unless ( $result->{ok} ) {
        $r->header_out( "Cache-Control" => "no-store" );
        return $print_clean->( '', 'error' );
    }

    # serve it, but don't cache it under a revision it doesn't have
    $nocache ||= $primary eq 'rust' && $result->{revision} ne $revision;

    LJ::MemCache::set( $memkey, $result->{body}, 300 ) unless $nocache;    # 5 minute caching
    return $print_clean->( $result->{body}, 'success' );
}

1;
