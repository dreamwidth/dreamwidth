# t/dbi-role-version-once.t
#
# Test that DBI::Role asks a database handle for its server version only once.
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
use Scalar::Util qw(refaddr);

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

# Count the statements connection_bad sends when it checks a cached handle.
my ( $version_queries, $status_queries ) = ( 0, 0 );
{
    no warnings 'redefine';
    my $row_array = \&DBI::db::selectrow_array;
    my $row_hash  = \&DBI::db::selectrow_hashref;
    *DBI::db::selectrow_array = sub {
        $version_queries++ if $_[1] =~ /^\s*SELECT\s+VERSION\(\)/i;
        return $row_array->(@_);
    };
    *DBI::db::selectrow_hashref = sub {
        $status_queries++ if $_[1] =~ /^\s*SHOW\s+(?:REPLICA|SLAVE)\s+STATUS/i;
        return $row_hash->(@_);
    };
}

sub next_request_handle {
    LJ::start_request();
    return LJ::get_db_writer();
}

# The handle has been checked once already, when it connected.
my $dbh = next_request_handle();
ok( $dbh, 'got a handle' );

( $version_queries, $status_queries ) = ( 0, 0 );
for ( 1 .. 3 ) {
    is( refaddr( next_request_handle() ), refaddr($dbh), "request $_ reuses the handle" );
}
is( $version_queries, 0, 'a reused handle does not read the server version again' );
is( $status_queries,  3, 'replication status is still checked on every request' );

# The cached version must not hide a dead connection: kill it on the server.
my $killer = $dbh->clone;
$killer->do( 'KILL ?', undef, $dbh->selectrow_array('SELECT CONNECTION_ID()') );
$killer->disconnect;

( $version_queries, $status_queries ) = ( 0, 0 );
my $new = next_request_handle();
ok( $new, 'got a handle after the old one died' );
isnt( refaddr($new), refaddr($dbh), 'the dead handle is replaced' );
is( $new->selectrow_array('SELECT 1'), 1, 'the new handle works' );
for ( 1 .. 2 ) {
    is( refaddr( next_request_handle() ), refaddr($new), "request $_ reuses the new handle" );
}
is( $version_queries, 1, 'the new connection reads the server version once' );
is( $status_queries,  4, 'replication status is checked for the dead, new and reused handles' );

# A failed version lookup isn't cached: the next check asks again.
{
    my $fail = 1;
    my $orig = \&DBI::db::selectrow_array;
    no warnings 'redefine';
    local *DBI::db::selectrow_array = sub {
        return () if $_[1] =~ /VERSION\(\)/i && $fail-- > 0;
        return $orig->(@_);
    };
    delete $new->{private_dbirole_version};
    {
        local $SIG{__WARN__} = sub { };    # the undef version warns, as before
        DBI::Role::connection_bad($new);
    }
    ok( !defined $new->{private_dbirole_version}, 'a failed version lookup is not cached' );

    DBI::Role::connection_bad($new);
    is(
        $new->{private_dbirole_version},
        scalar $orig->( $new, 'SELECT VERSION()' ),
        'the next check reads and caches the version'
    );
}

# A handle the driver may reconnect to another server reads the version on
# every check.
{
    local $new->{mysql_auto_reconnect} = 1;
    $version_queries = 0;
    DBI::Role::connection_bad($new) for 1 .. 2;
    is( $version_queries, 2, 'an auto-reconnecting handle reads the version on every check' );
}

done_testing;
