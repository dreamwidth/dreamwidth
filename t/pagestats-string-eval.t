#!/usr/bin/perl
#
# t/pagestats-string-eval.t
#
# LJ::PageStats renders the page stats snippets for each provider in
# DW::PageStats on every page. Check that it loads the providers once,
# rather than compiling a string eval for each provider on every render.
#
# Authors:
#     SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;
use lib "$ENV{LJHOME}/extlib/lib/perl5", "$ENV{LJHOME}/cgi-bin";

use Test::More;
use LJ::ModuleLoader ();
use LJ::PageStats;
use LJ::User::Display     ();
use LJ::User::Login       ();
use LJ::User::Permissions ();
use PadWalker             ();

# every string eval takes the next number in its "(eval N)" file name, so
# the gap between two probes counts the string evals run in between
sub eval_seq {
    my $file = eval '__FILE__';
    return ( $file =~ /^\(eval (\d+)\)/ )[0];
}

# one page view: the stats object, head and body markup, and the number of
# string evals they took
sub page_view {
    my $before = eval_seq();
    my $stats  = LJ::PageStats->new;
    my $head   = $stats->render_head;
    my $body   = $stats->render . $stats->campaign_tracking( {} );
    return ( eval_seq() - $before - 1, $head, $body );
}

local $LJ::ACTIVE_JOURNAL;
local $LJ::CACHED_REMOTE = 1;
local $LJ::CACHE_REMOTE;
local %LJ::SITE_PAGESTAT_CONFIG = (
    google_analytics => 'UA-12345-1',
    ga4_analytics    => 'G-SITE123',
);

# a tracker that fails to compile, found alongside the real ones; this runs
# before anything else builds or loads the tracker list
subtest 'a tracker that fails to load' => sub {
    no warnings 'redefine';
    my $broken = 'DW/PageStats/TestBroken.pm';
    local @INC = (
        sub {
            return unless $_[1] eq $broken;
            my $src = "die 'tracker is broken';\n";
            open my $fh, '<', \$src;
            return $fh;
        },
        @INC
    );
    my $subclasses = \&LJ::ModuleLoader::module_subclasses;
    local *LJ::ModuleLoader::module_subclasses =
        sub { ( $subclasses->(@_), 'DW::PageStats::TestBroken' ) };

    my $page = sub {
        my $stats = LJ::PageStats->new;
        return $stats->render_head . $stats->render . $stats->campaign_tracking( {} );
    };

    {
        local $LJ::CACHE_REMOTE = bless { userid => 101, exclude_from_own_stats => 1 }, 'LJ::User';
        local $LJ::ACTIVE_JOURNAL = bless { userid => 101 }, 'LJ::User';
        is( eval { $page->() },
            '', 'is not loaded for an owner who opted out on their own journal' );
        is( $@, '', 'so their page still renders' );
    }

    ok( !eval { $page->(); 1 }, 'other pages fail as before' );
    like( $@, qr/^Error loading PageStats 'DW::PageStats::TestBroken'/, 'naming the tracker' );

    # forget the tracker list, so later page views find only the real trackers
    ${ PadWalker::closed_over( \&LJ::PageStats::new )->{'$all_modules'} } = undef;
};

my @providers = LJ::ModuleLoader::module_subclasses('DW::PageStats');
cmp_ok( scalar @providers, '>=', 2, 'there are at least two stats providers' );

page_view();    # the first page view may load the providers

my ( $evals, $head, $body ) = page_view();
is( $evals, 0, 'a page view runs no string evals' );
like( $head, qr{_setAccount',\s*'UA-12345-1'},    'with the legacy tracker in the head' );
like( $head, qr{gtag\('config',\s*'G-SITE123'\)}, 'and the GA4 tracker' );
like( $body, qr{google-analytics\.com/ga\.js},    'and the legacy loader in the body' );

{
    local %LJ::SITE_PAGESTAT_CONFIG;
    my ( $evals, $head, $body ) = page_view();
    is( $evals, 0,  'nor does one with no providers configured' );
    is( $head,  '', 'which has no head markup' );
    unlike( $body, qr{<script\b}, 'and no body script' );
}

done_testing;
