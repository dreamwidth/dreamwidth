# t/importer-logic.t
#
# Tests DW::Logic::Importer's per-user import bookkeeping and paging of the history.
#
# Authors:
#      Mark Smith <mark@dreamwidth.org>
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
use LJ::Test qw( temp_user );
use Storable qw( thaw );

use DW::Logic::Importer;

my $dbh = LJ::get_db_writer();

sub add_import {
    my ( $u, $impid ) = @_;
    $dbh->do(
        'INSERT INTO import_data (userid, import_data_id, hostname, username, password_md5) '
            . 'VALUES (?, ?, ?, ?, ?)',
        undef, $u->id, $impid, 'remote.example', $u->user, 'x'
    );
    die $dbh->errstr if $dbh->err;
}

sub options_of {
    my ( $u, $impid ) = @_;
    my $raw = $dbh->selectrow_array(
        'SELECT options FROM import_data WHERE userid = ? AND import_data_id = ?',
        undef, $u->id, $impid );
    return $raw ? thaw($raw) : undef;
}

# import ids are per-user counters, so two users routinely have an import with the same id;
# saving one user's options must not touch the other's
{
    my ( $one, $two ) = ( temp_user(), temp_user() );
    add_import( $one, 1 );
    add_import( $two, 1 );

    my $err = DW::Logic::Importer->set_import_data_options_for_user(
        $one,
        import_data_id        => 1,
        lj_entries_remap_icon => 1
    );
    ok( !$err, 'options saved' ) or diag($err);

    is_deeply(
        options_of( $one, 1 ),
        { lj_entries_remap_icon => 1 },
        'the options land on this user'
    );
    is( options_of( $two, 1 ), undef, "another user's import with the same id is untouched" );
}

sub add_items {
    my ( $u, $impid, @items ) = @_;
    foreach my $item (@items) {
        $dbh->do(
            'INSERT INTO import_items (userid, item, status, created, last_touch, import_data_id, '
                . "priority) VALUES (?, ?, 'succeeded', UNIX_TIMESTAMP(), 0, ?, 0)",
            undef, $u->id, $item, $impid
        );
        die $dbh->errstr if $dbh->err;
    }
}

# pages of the history hold ten imports, however many items each import has and whatever the
# gaps between their ids, and only ever hold the user's own
{
    my ( $u, $other, $nobody ) = ( temp_user(), temp_user(), temp_user() );

    # 5, 10, ... 125, three items each, with no import_data rows to go with them
    add_items( $u, $_ * 5, qw( one two three ) ) foreach 1 .. 25;
    add_items( $other, $_, 'one' ) foreach 7, 500;

    my $ids = sub {
        [ map { $_ * 5 } reverse $_[0] .. $_[1] ]
    };
    my $page = sub {
        my $got = DW::Logic::Importer->get_import_id_page( $u, @_ );
        return [ $got->{ids}, $got->{newer}, $got->{older}, $got->{missing} ];
    };
    my $newest = [ $ids->( 16, 25 ), 0, 1, undef ];

    is_deeply( $page->(), $newest, 'the newest page' );
    is_deeply( $page->( before => 80 ), [ $ids->( 6, 15 ), 1, 1, undef ], 'the one before it' );
    is_deeply( $page->( before => 30 ), [ $ids->( 1, 5 ),  1, 0, undef ], 'the oldest' );
    is_deeply( $page->( after  => 25 ), [ $ids->( 6, 15 ), 1, 1, undef ], 'back up one' );
    is_deeply( $page->( after  => 4 ),  [ $ids->( 1, 10 ), 1, 0, undef ], 'up from the bottom' );
    is_deeply( $page->( after  => 75 ),  $newest, 'back to the newest' );
    is_deeply( $page->( after  => 110 ), $newest, 'a short page at the top is the newest page' );
    is_deeply( $page->( after  => 125 ), $newest, 'as is one with nothing above' );
    is_deeply( $page->( before => 5 ),   $newest, 'and one with nothing below' );

    is_deeply( $page->( focus => 80 ), [ $ids->( 7, 16 ), 1, 1, undef ], 'a page at an import' );
    is_deeply( $page->( focus => 125 ), $newest, 'at the newest' );
    is_deeply( $page->( focus => 5 ), [ [5], 1, 0, undef ], 'at the oldest' );

    foreach my $missing ( 0, 7, 12, 500 ) {
        is_deeply(
            $page->( focus => $missing, before => 30 ),
            [ $ids->( 16, 25 ), 0, 1, $missing ],
            "import $missing is not this user's"
        );
    }

    is_deeply(
        $page->( focus => 80, before => 30, after => 25 ),
        $page->( focus => 80 ),
        'focus wins over the other cursors'
    );
    is_deeply(
        $page->( before => 80, after => 4 ),
        $page->( before => 80 ),
        'before wins over after'
    );
    is_deeply(
        $page->( focus  => 'x', before => 80 ),
        $page->( before => 80 ),
        'a cursor that is not a number is ignored'
    );
    is_deeply( $page->( focus => '', before => '-1', after => "5\n" ),
        $newest, 'with none usable, the newest page' );

    is_deeply(
        DW::Logic::Importer->get_import_id_page($nobody),
        { ids => [], newer => 0, older => 0, missing => undef },
        'a user with no imports has an empty page'
    );
    is_deeply( DW::Logic::Importer->get_import_items($nobody), {}, 'asking for no imports' );
}

done_testing();
