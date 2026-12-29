# t/search-enrich.t
#
# Tests for search results that outlive the indexed comment's visibility.
#
# Authors:
#     SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use File::Temp qw( tempdir );
use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use DW::Request::Standard;
use DW::Search;
use DW::Template;
use HTTP::Request;
use LJ::Lang;
use LJ::Talk;
use LJ::Test qw( temp_user );
use LJ::UniqCookie;

$LJ::TASK_QUEUE_LOCAL_PATH = tempdir( CLEANUP => 1 );

{

    package SearchSnippetDB;

    sub new { return bless {}, shift }
    sub err { return 0 }

    sub selectall_arrayref {
        my ( $self, $sql, $attrs, @binds ) = @_;
        die 'Expected a Manticore SNIPPETS request' unless $sql =~ /\ACALL SNIPPETS\(/;
        splice @binds, -2;
        return [ map { [$_] } @binds ];
    }
}

my $owner   = temp_user();
my $reader  = temp_user();
my $poster  = temp_user();
my $entry   = $owner->t_post_fake_entry( body => 'a public entry' );
my $removed = $owner->t_post_fake_entry( body => 'an entry later purged' );

END { LJ::delete_entry( $owner, $entry->jitemid ) if $entry; }

my $live      = $entry->t_enter_comment( body => 'a visible comment about kangaroos' );
my $html_only = $entry->t_enter_comment( body => '<hr />' );
my $deleted   = $entry->t_enter_comment( body => 'a deleted comment about kangaroos' );
my $screened  = $entry->t_enter_comment( body => 'a screened comment about kangaroos' );
my $suspended =
    $entry->t_enter_comment( u => $poster, body => 'a suspended comment about kangaroos' );
my $purged = $removed->t_enter_comment( body => 'a purged comment about kangaroos' );

my @stale_hits =
    map { { journalid => $owner->id, jitemid => $_->entry->jitemid, jtalkid => $_->jtalkid, } }
    ( $live, $html_only, $deleted, $screened, $suspended, $purged );

ok( $deleted->delete, 'delete the indexed comment' );
LJ::Talk::screen_comment( $owner, $entry->jitemid, $screened->jtalkid );
$poster->set_statusvis('S');
ok( LJ::delete_entry( $owner, $removed->jitemid ), 'purge the other entry and its comments' );

LJ::start_request();

sub excerpts_for {
    my ($viewer) = @_;
    my $result = DW::Search::_enrich_journal(
        { query => 'kangaroos', remoteid => $viewer->id, _dbh => SearchSnippetDB->new },
        { total => scalar @stale_hits, matches => [ map { +{%$_} } @stale_hits ] },
    );
    return { map { $_->{jtalkid} => $_->{excerpt} } @{ $result->{matches} } };
}

my $excerpts = excerpts_for($reader);
ok( !exists $excerpts->{ $deleted->jtalkid }, 'a reader does not see a deleted comment' );
like(
    $excerpts->{ $live->jtalkid },
    qr/visible comment about kangaroos/,
    'a live comment still shows its excerpt'
);
like(
    $excerpts->{ $html_only->jtalkid },
    qr/only contains html content/i,
    'a live HTML-only comment keeps its placeholder'
);
ok( !exists $excerpts->{ $screened->jtalkid },  'a reader does not see a screened comment' );
ok( !exists $excerpts->{ $suspended->jtalkid }, 'a reader does not see a suspended comment' );
ok( !exists $excerpts->{ $purged->jtalkid },    'a reader does not see a purged comment' );

my $owner_excerpts = excerpts_for($owner);
ok( !exists $owner_excerpts->{ $deleted->jtalkid }, 'the owner does not see a deleted comment' );
like(
    $owner_excerpts->{ $screened->jtalkid },
    qr/screened comment about kangaroos/,
    'the journal owner still sees a screened comment'
);

sub search_page {
    my ( $total, @hits ) = @_;
    my $result = DW::Search::_enrich_journal(
        {
            query    => 'kangaroos',
            remoteid => $reader->id,
            offset   => 20,
            _dbh     => SearchSnippetDB->new,
        },
        { total => $total, matches => [ map { +{%$_} } @hits ] },
    );

    DW::Request->reset;
    DW::Request::Standard->new( HTTP::Request->new( POST => 'http://dw.test/search?offset=20' ) );
    LJ::Lang::set_request_context( lang => 'en', getter => \&LJ::Lang::get_text );
    LJ::UniqCookie->set_current_uniq('searchpagetest1');
    return DW::Template->template_string(
        'search.tt',
        {
            did_post => 1,
            formdata => { query => 'kangaroos' },
            remote   => $reader,
            q        => 'kangaroos',
            offset   => 20,
            result   => $result,
            matchct  => scalar @{ $result->{matches} },
            load_uid => sub { LJ::load_userid( $_[0] ) },
        }
    );
}

my @deleted_hits = grep { $_->{jtalkid} == $deleted->jtalkid } @stale_hits;
like( search_page( 22, @deleted_hits ),
    qr{/search\?offset=21\b}, 'a fully filtered page still advances' );
like( search_page( 27, @stale_hits ),
    qr{/search\?offset=26\b}, 'a mixed page advances past all six hits' );
unlike( search_page( 26, @stale_hits ),
    qr{/search\?offset=}, 'a partial final page has no more results' );

unlike( search_page(22), qr{/search\?offset=}, 'an empty batch cannot link back to itself' );

done_testing();
