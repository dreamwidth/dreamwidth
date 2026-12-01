# t/search-support-batch.t
#
# Support search turns the Manticore matches (supportlog ids) into results.
# Check that it reads the matched supportlog rows in one query rather than one
# per match, and that the results (match order, excerpts, and which entries a
# viewer may see by category, internal and screened rules) are unchanged.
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

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use DW::Search;
use LJ::Support;
use LJ::Test qw(temp_user);

no warnings 'redefine';
local *LJ::Support::support_notify = sub { 1 };
use warnings 'redefine';

# Stands in for Manticore's SNIPPETS call: each excerpt is its input text.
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

# Counts the statements that read supportlog, and passes everything through to
# the real reader.
{

    package CountingDB;
    our $AUTOLOAD;
    our $supportlog_reads = 0;

    sub new { my ( $class, $dbh ) = @_; return bless { dbh => $dbh }, $class }

    sub AUTOLOAD {
        my $self = shift;
        ( my $method = $AUTOLOAD ) =~ s/.*:://;
        return if $method eq 'DESTROY';
        $supportlog_reads++
            if $method =~ /^(?:prepare|select|do)/ && !ref $_[0] && $_[0] =~ /\bFROM supportlog\b/;
        return $self->{dbh}->$method(@_);
    }
}

my $dbh = LJ::get_db_writer();

my %cat;
foreach my $public ( 1, 0 ) {
    $cat{$public} = LJ::Support::define_cat(
        {
            catkey         => "t-search-$public-$$",
            catname        => ( $public ? 'Public' : 'Private' ) . ' <search> test',
            sortorder      => 0,
            basepoints     => 1,
            is_selectable  => 0,
            public_read    => $public,
            public_help    => 0,
            allow_screened => 0,
            hide_helpers   => 0,
            user_closeable => 1,
            no_autoreply   => 1,
            scope          => 'general',
        }
    );
}

my @spids;

END {
    if ($dbh) {
        foreach my $spid (@spids) {
            $dbh->do( "DELETE FROM $_ WHERE spid=?", undef, $spid )
                for qw( supportlog supportprop support_youreplied support );
        }
    }
    LJ::Support::delete_cat($_) foreach grep { $_ } values %cat;
}

my $poster = temp_user();

sub file_request {
    my ( $spcatid, $subject ) = @_;
    my @errors;
    my $spid = LJ::Support::file_request(
        \@errors,
        {
            spcatid          => $spcatid,
            reqtype          => 'user',
            requserid        => $poster->userid,
            subject          => $subject,
            body             => "$subject <b>kangaroos</b>",
            uniq             => 'supportSearchTest',
            useragent        => 'support search test',
            no_autoreply     => 1,
            ignore_dup_check => 1,
        }
    );
    die "couldn't file a test request: @errors" unless $spid;
    push @spids, $spid;
    return $spid;
}

sub log_entry {
    my ( $spid, $type, $message ) = @_;
    $dbh->do(
        "INSERT INTO supportlog (spid, timelogged, type, userid, message) "
            . "VALUES (?, UNIX_TIMESTAMP(), ?, ?, ?)",
        undef, $spid, $type, $poster->userid, $message
    );
    die $dbh->errstr if $dbh->err;
    return $dbh->{mysql_insertid};
}

sub req_splid {
    my $spid = shift;
    return $dbh->selectrow_array( "SELECT splid FROM supportlog WHERE spid=? AND type='req'",
        undef, $spid );
}

my $public  = file_request( $cat{1}, 'Public & request' );
my $private = file_request( $cat{0}, 'Private request' );

my %splid = (
    public_req => req_splid($public),
    answer     => log_entry( $public, 'answer', 'an answer about kangaroos<br/>more' ),
    internal   => log_entry( $public, 'internal', 'an internal note about kangaroos' ),
    screened   => log_entry( $public, 'screened', 'a screened reply about kangaroos' ),
    html_only  => log_entry( $public, 'comment', '<hr />' ),
    private    => req_splid($private),
);

my $max_splid = $dbh->selectrow_array("SELECT MAX(splid) FROM supportlog");
my $missing   = $max_splid + 1000;

# Manticore order (by relevance), deliberately not splid order, with a stale
# hit for a row that no longer exists.
my @order = qw( screened answer private public_req internal html_only );
my @docs  = map { $splid{$_} } @order;
splice @docs, 2, 0, $missing;

my $reader = temp_user();
my $helper = temp_user();
$helper->grant_priv( 'supporthelp', '' );

my $real_reader = LJ::get_db_reader();
my $counting    = CountingDB->new($real_reader);
no warnings 'redefine';
local *LJ::get_db_reader = sub { $counting };
use warnings 'redefine';

sub results_for {
    my ($viewer) = @_;
    $CountingDB::supportlog_reads = 0;
    my $res = DW::Search::_enrich_support(
        { query => 'kangaroos', remoteid => $viewer->id, _dbh => SearchSnippetDB->new },
        { total => scalar @docs, matches => [ map { +{ doc => $_ } } @docs ] },
    );
    return [
        map {
            [
                $_->{doc},      $_->{type},    $_->{spid}, $_->{url},
                $_->{category}, $_->{subject}, $_->{excerpt}
            ]
        } @{ $res->{matches} }
    ];
}

my $url = "$LJ::SITEROOT/support/see_request?id=$public";
my %row = (
    public_req => [
        $splid{public_req},           'req',
        $public,                      $url,
        'Public &lt;search&gt; test', 'Public &amp; request',
        'Public &amp; request kangaroos'
    ],
    answer => [
        $splid{answer},               'answer',
        $public,                      $url,
        'Public &lt;search&gt; test', 'Public &amp; request',
        'an answer about kangaroos more'
    ],
    internal => [
        $splid{internal},             'internal',
        $public,                      $url,
        'Public &lt;search&gt; test', 'Public &amp; request',
        'an internal note about kangaroos'
    ],
    screened => [
        $splid{screened},             'screened',
        $public,                      $url,
        'Public &lt;search&gt; test', 'Public &amp; request',
        'a screened reply about kangaroos'
    ],
    html_only => [
        $splid{html_only}, 'comment', $public, $url,
        'Public &lt;search&gt; test',
        'Public &amp; request',
        '(this support entry only contains html content)'
    ],
);

my $got = results_for($reader);
note( "supportlog reads for " . scalar(@docs) . " matches: $CountingDB::supportlog_reads" );
is( $CountingDB::supportlog_reads, 1, 'the matched supportlog rows are read in one query' );
is_deeply(
    $got,
    [ map { $row{$_} } qw( answer public_req html_only ) ],
    'a reader sees public entries only, in match order'
);

is_deeply(
    results_for($helper),
    [ map { $row{$_} } qw( screened answer public_req internal html_only ) ],
    'a support helper also sees screened and internal entries, in match order'
);

done_testing();
