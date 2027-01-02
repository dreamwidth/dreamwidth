# t/plack-s2-siteviews-context.t
#
# Test that journal pages rendered as siteviews don't build the journal
# style's S2 context only to discard it, and that their output is unchanged.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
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
use HTTP::Request::Common;
use Plack::Test;
use JSON;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user);
use LJ::S2;
use S2;

# The test database has no S2 layers, so this uses the devcontainer database
# with compiled styles. Everything created below belongs to temporary users.
plan skip_all => 'S2 rendering tests require a development server'
    unless $LJ::IS_DEV_SERVER;
my $public = LJ::S2::get_public_layers();
plan skip_all => 'Compile the core2 and siteviews S2 layers for S2 rendering tests'
    unless $public->{core2} && $public->{'siteviews/layout'};

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

# every S2 context built while serving a request, and the style each was
# asked for: the siteviews style or the journal's own
my $contexts      = 0;
my @styles        = ();
my $orig_make_ctx = \&S2::make_context;
my $orig_s2_ctx   = \&LJ::S2::s2_context;
{
    no warnings 'redefine';
    *S2::make_context   = sub { $contexts++; return $orig_make_ctx->(@_) };
    *LJ::S2::s2_context = sub {
        push @styles, ( $_[0] // '' ) eq 'siteviews' ? 'siteviews' : 'journal';
        return $orig_s2_ctx->(@_);
    };
}

# fixtures that outlive their temporary users: remove them before those go
my @cleanup;
END { $_->() foreach reverse @cleanup }

sub post_entry {
    my ( $u, $body ) = @_;
    my $entry = $u->t_post_fake_entry( body => $body );
    push @cleanup, sub { LJ::delete_entry( $u, $entry->jitemid, 0, $entry->anum ) };
    return $entry;
}

# the stored entry page preference, read past the request user cache
sub entry_pref {
    my ($u) = @_;
    LJ::start_request();
    return LJ::load_userid( $u->userid, 1 )->prop('use_journalstyle_entry_page');
}

# a temporary journal that can post entries
sub journal {
    my $u = temp_user();
    $u->update_self( { status => 'A' } );
    return $u;
}

# Drop the parts of a page that change between requests: form auth tokens, and
# the order of attributes and JSON keys, which follows Perl hash order.
my $json = JSON->new->canonical;

sub normalise {
    my ($html) = @_;
    $html =~ s/(name=["']lj_form_auth["'] value=["'])[^"']*/$1/g;
    $html =~ s{((?:Site = Object\.assign\(Site, |var LJ_cmtinfo = ))(\{[^\n]*\})}{
        my ( $prefix, $data ) = ( $1, $json->decode($2) );
        $data->{form_auth} &&= 'TOKEN';
        $prefix . $json->encode($data);
    }ge;
    $html =~ s{<(\w+)((?:\s+[\w-]+=(?:"[^"]*"|'[^']*'))+)(\s*/?)>}
        {
            my ( $tag, $attrs, $end ) = ( $1, $2, $3 );
            "<$tag" . join( '', sort $attrs =~ /(\s+[\w-]+=(?:"[^"]*"|'[^']*'))/g ) . "$end>";
        }ge;
    return $html;
}

test_psgi $app, sub {
    my $cb = shift;

    # returns the status, the number of S2 contexts built and the page body;
    # the styles those contexts were asked for are left in @styles
    my $fetch = sub {
        my ($url) = @_;
        $contexts = 0;
        @styles   = ();
        my $res = $cb->( GET $url );
        return ( $res->code, $contexts, normalise( $res->content ) );
    };

    subtest 'icons page for a journal with default settings' => sub {
        my $u   = journal();
        my $url = 'http://localhost/users/' . $u->user . '/icons';
        ok( !defined entry_pref($u), 'journal has never stored its entry page preference' );

        # The first view stores the entry page preference from the journal
        # style, so it still needs that style's context.
        my ( $code, $count, $first ) = $fetch->($url);
        is( $code,  200, 'icons page loads' );
        is( $count, 2,   'first view builds the journal style and the siteviews contexts' );
        like( $first, qr{<h1>Icons</h1>}, 'icons page is a siteview' );
        is( entry_pref($u), 'Y', 'first view stores the entry page preference' );

        ( $code, $count, my $second ) = $fetch->($url);
        is( $code,  200, 'icons page loads again' );
        is( $count, 1,   'later views build only the siteviews context' );
        is_deeply( \@styles, ['siteviews'], 'later views ask only for siteviews' );
        is( $second, $first, 'page is the same with or without the journal style context' );
    };

    subtest 'icons page for a journal that uses its style for icons' => sub {
        my $u = journal();
        $u->set_prop( use_journalstyle_entry_page => 'Y' );
        $u->set_prop( use_journalstyle_icons_page => 1 );
        my ( $code, $count ) = $fetch->( 'http://localhost/users/' . $u->user . '/icons' );
        is( $code,  200, 'icons page loads' );
        is( $count, 1,   'builds one context' );
        is_deeply( \@styles, ['journal'], 'icons page uses the journal style' );
    };

    subtest 'entry page for a journal that chose site skin' => sub {
        my $u     = journal();
        my $entry = post_entry( $u, 'SITE_SKIN_ENTRY_MARKER' );
        my $url   = 'http://localhost/users/' . $u->user . '/' . $entry->ditemid . '.html';

        # with the preference unset the journal style decides, and core2 says
        # entry pages use the journal style
        my ( $code, $count, $journal_styled ) = $fetch->($url);
        is( $code,  200, 'entry page loads' );
        is( $count, 1,   'journal-styled entry page builds one context' );
        like( $journal_styled, qr/SITE_SKIN_ENTRY_MARKER/, 'entry is shown' );

        # Remove the stored preference and turn it off in the journal style
        # instead, so the old path builds and discards the journal context.
        my %default    = LJ::S2::get_style(0);
        my $style      = LJ::S2::create_style( $u, 'siteviews context test' );
        my $user_layer = LJ::S2::create_layer( $u->userid, $default{layout}, 'user' );
        push @cleanup, sub { LJ::S2::delete_user_style( $u, $style ) },
            sub { LJ::S2::delete_layer( $u, $user_layer ) };
        my $source = 'layerinfo "type" = "user"; set use_journalstyle_entry_page = false;';
        my $error;
        ok( LJ::S2::layer_compile( $user_layer, \$error, { s2ref => \$source } ),
            'user layer compiles' )
            or diag $error;
        LJ::S2::set_style_layers( $u, $style, %default, user => $user_layer );
        $u->set_prop( stylesys                    => 2 );
        $u->set_prop( s2_style                    => $style );
        $u->set_prop( use_journalstyle_entry_page => undef );

        ( $code, $count, my $from_style ) = $fetch->($url);
        is( $code,  200, 'entry page loads with the style turning entry pages off' );
        is( $count, 2,   'unset preference builds the journal style context to read it' );
        like( $from_style, qr/SITE_SKIN_ENTRY_MARKER/, 'entry is shown' );
        isnt( $from_style, $journal_styled, 'entry page is now a siteview' );
        is( entry_pref($u), 'N', 'site skin choice is stored from the journal style' );

        ( $code, $count, my $from_pref ) = $fetch->($url);
        is( $code,  200, 'entry page loads with the stored site skin choice' );
        is( $count, 1,   'stored site skin choice builds only the siteviews context' );
        is_deeply( \@styles, ['siteviews'], 'stored site skin choice asks only for siteviews' );
        is( $from_pref, $from_style, 'page is the same with or without the journal style context' );

        ( $code, $count, my $reply ) = $fetch->("$url?mode=reply");
        is( $code,  200, 'reply page loads with the stored site skin choice' );
        is( $count, 1,   'reply page builds only the siteviews context' );
        is_deeply( \@styles, ['siteviews'], 'reply page asks only for siteviews' );
        like( $reply, qr/SITE_SKIN_ENTRY_MARKER/, 'reply page shows the entry' );
    };

    subtest 'journal-styled entry page' => sub {
        my $u = journal();
        $u->set_prop( use_journalstyle_entry_page => 'Y' );
        my $entry = post_entry( $u, 'JOURNAL_STYLE_ENTRY_MARKER' );
        my $url   = 'http://localhost/users/' . $u->user . '/' . $entry->ditemid . '.html';

        for my $view ( 'first', 'second' ) {
            my ( $code, $count, $html ) = $fetch->($url);
            is( $code,  200, "$view view loads" );
            is( $count, 1,   "$view view builds only the journal style context" );
            is_deeply( \@styles, ['journal'], "$view view asks for the journal style" );
            like( $html, qr/JOURNAL_STYLE_ENTRY_MARKER/, "$view view shows the entry" );
        }
    };
};

done_testing();
