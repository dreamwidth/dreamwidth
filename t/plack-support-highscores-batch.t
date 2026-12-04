# t/plack-support-highscores-batch.t
#
# Tests that the support high scores page lists the same users, ranks and
# names while loading the listed accounts in one batch instead of one by
# name per row.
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
use HTTP::Request;
use HTTP::Request::Common;
use Plack::Test;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Request::Standard;
use DW::RenameToken;
use DW::User::Rename;
use LJ::Test qw(temp_user with_fake_memcache);

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

my $dbh = LJ::get_db_writer();

# Points well above anything else in the test database, so these users fill
# the top of the first page.
my $base   = 16_000_000;                   # totpoints is MEDIUMINT UNSIGNED
my @scorer = map { temp_user() } 1 .. 6;
my %points;
foreach my $i ( 0 .. $#scorer ) {
    my $u = $scorer[$i];
    $u->update_self( { name => "Scorer $i <b>" } );
    $points{ $u->id } = $base - $i * 10;
    $dbh->do( "REPLACE INTO supportpointsum (userid, totpoints, lastupdate) VALUES (?, ?, ?)",
        undef, $u->id, $points{ $u->id }, time() )
        or die $dbh->errstr;
    $dbh->do( "REPLACE INTO stats (statcat, statkey, statval) VALUES (?, ?, ?)", undef, @$_ )
        foreach [ supportrank => $u->id, $i + 1 ], [ supportrank_prev => $u->id, 6 - $i ];
}

END {
    if ($dbh) {
        foreach my $u (@scorer) {
            $dbh->do( "DELETE FROM supportpointsum WHERE userid=?", undef, $u->id );
            $dbh->do(
                "DELETE FROM stats WHERE statcat IN ('supportrank', 'supportrank_prev') "
                    . "AND statkey=?",
                undef, $u->id
            );
        }
    }
}

$scorer[1]->set_suspended( $scorer[0], 'high scores test' );
$scorer[2]->set_expunged;
my $newname = $scorer[3]->user . '_r';
ok(
    $scorer[3]->rename(
        $newname,
        token    => DW::RenameToken->create_token( ownerid => $scorer[3]->id ),
        redirect => 1
    ),
    'renamed a scorer, leaving a redirect at the old name'
);

my %scorer_id = map { $_->id => 1 } @scorer;
my %id_of_name = map { LJ::load_userid( $_->id )->user => $_->id } @scorer;

# [ rank, rank change, "user tag - name" ] for each of this test's rows
sub score_rows {
    my $content = shift;
    my @rows;
    while (
        $content =~ m{<tr><td\ align="right">(\d+)\.</td>\s*<td>(.*?)</td>\s*<td>(.*?)</td>
            \s*<td><b>(\d+)\ point}gsx
        )
    {
        my ( $rank, $change, $user, $points ) = ( $1, $2, $3, $4 );
        next unless $points >= $base - 100;
        $change =~ s/<[^>]+>|\s+//g;
        push @rows, [ $rank, $change, $user ];
    }
    return \@rows;
}

with_fake_memcache {
    test_psgi $app, sub {
        my $cb  = shift;
        my $url = 'http://localhost/support/highscores';
        my $res = $cb->( GET $url );
        is( $res->code, 200, 'high scores page renders' );

        # Count lookups of listed users on a warm visit.
        my ( $name_gets, $id_fetches, $id_keys ) = ( 0, 0, 0 );
        no warnings qw( redefine once );
        my $orig_get       = \&LJ::Test::FakeMemCache::get;
        my $orig_get_multi = \&LJ::Test::FakeMemCache::get_multi;
        local *LJ::Test::FakeMemCache::get = sub {
            my $key = LJ::Test::FakeMemCache::_key( $_[1] );
            $name_gets++ if $key =~ /^uidof:(.+)$/ && $id_of_name{$1};
            goto &$orig_get;
        };
        local *LJ::Test::FakeMemCache::get_multi = sub {
            my @ids = grep { defined && $scorer_id{$_} }
                map { LJ::Test::FakeMemCache::_key($_) =~ /^userid:(\d+)$/ ? $1 : undef }
                @_[ 1 .. $#_ ];
            if (@ids) { $id_fetches++; $id_keys += @ids }
            goto &$orig_get_multi;
        };
        use warnings qw( redefine once );

        $res = $cb->( GET $url );
        is( $res->code, 200, 'high scores page renders again' );
        my $rows = score_rows( $res->content );

        is( $name_gets,  0,              'listed users are not looked up by name' );
        is( $id_fetches, 1,              'listed users are fetched in one batch' );
        is( $id_keys,    scalar @scorer, 'the batch covers every listed user' );

        # What the page showed when it loaded each user by name. The
        # expunged user is skipped and takes no rank.
        LJ::start_request();
        DW::Request->reset;
        DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );
        my @expect;
        foreach my $i ( 0 .. $#scorer ) {
            my $u = LJ::load_user( LJ::load_userid( $scorer[$i]->id )->user );
            next if $u->is_expunged;
            my $change = ( 6 - $i ) - ( $i + 1 );
            push @expect,
                [
                scalar @expect + 1,
                $change > 0 ? "(+$change)" : $change < 0 ? "($change)" : '',
                $u->ljuser_display . ' - ' . $u->name_html
                ];
        }
        is( scalar @expect, 5, 'five users to show' );
        is_deeply( $rows, \@expect, 'same users, ranks, tags and names as by-name loading' );
        like( $rows->[1][2], qr/line-through/,       'suspended user is struck through' );
        like( $rows->[2][2], qr/>\Q$newname\E</,     'renamed user shows the new name' );
        like( $rows->[0][2], qr/Scorer 0 &lt;b&gt;/, 'display name is escaped' );

        # A user missing from the batch, or whose batched account doesn't have
        # the listed name, is still shown as loaded by name.
        my $orig_load_userids = \&LJ::load_userids;
        no warnings 'redefine';
        local *LJ::load_userids = sub {
            my $us = $orig_load_userids->(@_);
            delete $us->{ $scorer[4]->id };
            $us->{ $scorer[0]->id } = $us->{ $scorer[1]->id };
            return $us;
        };
        use warnings 'redefine';
        $res = $cb->( GET $url );
        is_deeply( score_rows( $res->content ),
            \@expect, 'user missing from the batch or batched under another name' );
    };
};

done_testing();
