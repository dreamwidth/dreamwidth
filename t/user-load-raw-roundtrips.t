# t/user-load-raw-roundtrips.t
#
# Test that LJ::_load_user_raw, which loads user rows on a user cache miss,
# reads them with one statement whatever the number of users, and returns the
# same rows as reading each user directly.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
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
BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user);

my @users = map { temp_user() } 1 .. 12;
my @ids   = map { $_->userid } @users;
my @names = map { $_->user } @users;

LJ::start_request();
my $dbh = LJ::get_db_writer() or die "no db writer";

# Statements the server has received on this connection. Reading the counter
# is a statement itself, so measure that and take it off.
sub questions {
    return ( $dbh->selectrow_array(q{SHOW SESSION STATUS LIKE 'Questions'}) )[1];
}
my $overhead = -questions() + questions();

# Run $code and return how many statements it sent to the server, and which
# HANDLER statements it tried.
my @handler;
{
    no warnings 'redefine';
    my $do = \&DBI::db::do;
    *DBI::db::do = sub {
        push @handler, $_[1] if $_[1] =~ /^\s*HANDLER\b/i;
        goto &$do;
    };
    my $prepare = \&DBI::db::prepare;
    *DBI::db::prepare = sub {
        push @handler, $_[1] if $_[1] =~ /^\s*HANDLER\b/i;
        goto &$prepare;
    };
}

sub statements {
    my ($code) = @_;
    @handler = ();
    my $before = questions();
    $code->();
    return questions() - $before - $overhead;
}

# the user rows as stored, read one at a time
sub stored_row {
    my ( $key, $val ) = @_;
    return $dbh->selectrow_hashref( "SELECT * FROM user WHERE $key = ?", undef, $val );
}

# a user's table columns, without the bookkeeping keys LJ::User adds
sub columns {
    my ($u) = @_;
    return { map { $_ => $u->{$_} } grep { !/^_/ } keys %$u };
}

# Load through _load_user_raw and return the rows it handed to the hook, by
# userid, and the user it returned.
sub load_raw {
    my ( $key, $vals ) = @_;
    my %rows;
    my $last =
        LJ::_load_user_raw( $dbh, $key, $vals, sub { $rows{ $_[0]->userid } = columns( $_[0] ) } );
    return ( \%rows, $last );
}

sub expected_rows {
    my ( $key, $vals ) = @_;
    my %rows;
    for my $val ( ref $vals ? @$vals : $vals ) {
        my $row = stored_row( $key, $val ) or next;
        $rows{ $row->{userid} } = $row;
    }
    return \%rows;
}

note 'statements per load';
{
    my $n = statements( sub { load_raw( 'userid', $ids[0] ) } );
    is( $n, 1, 'one user by userid: 1 statement' );

    $n = statements( sub { load_raw( 'userid', [ @ids[ 0 .. 4 ] ] ) } );
    is( $n, 1, 'five users by userid: 1 statement' );

    $n = statements( sub { load_raw( 'user', $names[0] ) } );
    is( $n, 1, 'one user by name: 1 statement' );

    $n = statements( sub { load_raw( 'userid', [@ids] ) } );
    is( $n, 1, 'twelve users by userid: 1 statement' );

    $n = statements( sub { LJ::load_userid( $ids[1], 'force' ) } );
    is( $n, 1, 'LJ::load_userid from the master: 1 statement' );

    $n = statements( sub { LJ::load_user( $names[1], 'force' ) } );
    is( $n, 1, 'LJ::load_user from the master: 1 statement' );

    $n = statements(
        sub {
            local $LJ::_PRAGMA_FORCE_MASTER = 1;
            LJ::load_userids( @ids[ 5 .. 9 ] );
        }
    );
    is( $n, 1, 'LJ::load_userids of five users from the master: 1 statement' );

    is_deeply( \@handler, [], 'no HANDLER statements' );
}

note 'rows returned';
for my $case (
    [ 'one user by userid', 'userid', $ids[0] ],
    [ 'five users by userid',   'userid', [ @ids[ 0 .. 4 ] ] ],
    [ 'ten users by userid',    'userid', [ @ids[ 0 .. 9 ] ] ],
    [ 'twelve users by userid', 'userid', [@ids] ],
    [ 'one user by name', 'user', $names[3] ],
    [ 'five users by name', 'user', [ @names[ 3 .. 7 ] ] ],
    [ 'known and unknown userids', 'userid', [ $ids[2], 2**31, $ids[6] ] ],
    [ 'an unknown userid',             'userid', 2**31 ],
    [ 'an unknown name',               'user',   'nosuchuser' . time() ],
    [ 'an uppercase name (collation)', 'user',   uc $names[8] ],
    )
{
    my ( $label, $key, $vals ) = @$case;
    my ( $rows, $last ) = load_raw( $key, $vals );
    my $want = expected_rows( $key, $vals );
    is_deeply( $rows, $want, "$label: same rows as reading each user" );

    if (%$want) {
        ok( $last && $want->{ $last->userid }, "$label: returns one of the loaded users" );
    }
    else {
        is( $last, undef, "$label: returns undef" );
    }
}

note 'single user loads return that user';
{
    my ( undef, $last ) = load_raw( 'userid', $ids[4] );
    is( $last && $last->userid, $ids[4], 'by userid' );
    ( undef, $last ) = load_raw( 'user', $names[4] );
    is( $last && $last->userid, $ids[4], 'by name' );

    LJ::start_request();
    my $u = LJ::load_userid( $ids[5], 'force' );
    is( $u && $u->user, $names[5], 'LJ::load_userid loads the user' );
    $u = LJ::load_user( $names[6], 'force' );
    is( $u && $u->userid, $ids[6], 'LJ::load_user loads the user' );
    $u = LJ::load_user( " \U$names[7]\E ", 'force' );
    is( $u && $u->userid, $ids[7], 'LJ::load_user canonicalizes the name it looks up' );
}

note 'empty list';
{
    my ( $rows, $last );
    my $n = statements( sub { ( $rows, $last ) = load_raw( 'userid', [] ) } );
    is_deeply( $rows, {}, 'no rows' );
    is( $last, undef, 'returns undef' );
    is( $n,    0,     'no statements' );
}

note 'a server that refuses HANDLER';
{
    no warnings 'redefine';
    my $do = \&DBI::db::do;
    local *DBI::db::do = sub {
        die "HANDLER refused\n" if $_[1] =~ /^\s*HANDLER\b/i;
        goto &$do;
    };

    my $vals = [ @ids[ 0 .. 2 ] ];
    my ($rows) = load_raw( 'userid', $vals );
    is_deeply( $rows, expected_rows( 'userid', $vals ), 'loads the same rows' );

    ($rows) = load_raw( 'user', $names[2] );
    is_deeply( $rows, expected_rows( 'user', $names[2] ), 'loads a user by name' );
}

done_testing();
