# t/typemap-reverse-lookup.t
#
# LJ::Typemap::typeid_to_class runs for every inbox item and subscription.
# Check that it looks the id up instead of scanning every mapped class, and
# that ids added or removed through the typemap, or by another process,
# are still found or refused.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Typemap;

# a hash that counts how many of its values are read
package CountingHash {
    require Tie::Hash;
    our @ISA     = ('Tie::StdHash');
    our $fetches = 0;
    sub FETCH { $fetches++; return $_[0]->SUPER::FETCH( $_[1] ) }
}

my $tm = LJ::Typemap->new( table => 'statkeylist', idfield => 'statkeyid', classfield => 'name' );
my $prefix = "t-typemap-reverse-$$";
my @ids    = $tm->map_classes( map { "$prefix-$_" } 1 .. 5 );

subtest 'lookups read the mapping once' => sub {
    my $mapped = scalar $tm->all_classes;
    tie my %counting, 'CountingHash';
    %counting = %{ $tm->{cache} };
    $tm->{cache} = \%counting;
    delete $tm->{byid};

    $CountingHash::fetches = 0;
    is( $tm->typeid_to_class( $ids[0] ), "$prefix-1", 'first lookup' );
    cmp_ok( $CountingHash::fetches, '<=', $mapped, 'reads each of the classes at most once' );

    $CountingHash::fetches = 0;
    is( $tm->typeid_to_class( $ids[$_] ), "$prefix-" . ( $_ + 1 ), "lookup of id $ids[$_]" )
        foreach 1 .. 4;
    is( $CountingHash::fetches, 0, 'later lookups read none of them' );

    # leave a plain hash, as _load would
    $tm->{cache} = { %{ $tm->{cache} } };
    delete $tm->{byid};
};

subtest 'ids added and removed through the typemap' => sub {
    is( $tm->typeid_to_class( $ids[0] ), "$prefix-1", 'lookup before the change' );

    my $new = $tm->class_to_typeid("$prefix-new");
    is( $tm->typeid_to_class($new), "$prefix-new", 'a new class is found by its id' );

    ok( $tm->delete_class("$prefix-new"),     'deleted the class' );
    ok( !eval { $tm->typeid_to_class($new) }, 'its id is no longer found' );
    like( $@, qr/No class for id $new/, 'and the lookup croaks' );
};

subtest 'ids added by another process' => sub {
    is( $tm->typeid_to_class( $ids[0] ), "$prefix-1", 'lookup before the change' );

    my $dbh = LJ::get_db_writer();
    $dbh->do( 'INSERT INTO statkeylist (name) VALUES (?)', undef, "$prefix-other" );
    my $other = $dbh->{mysql_insertid};

    ok( !eval { $tm->typeid_to_class($other) }, 'not found before the typemap reloads' );
    ok( ( grep { $_ eq "$prefix-other" } $tm->all_classes ), 'reloading finds the class' );
    is( $tm->typeid_to_class($other), "$prefix-other", 'and then its id' );
    $tm->delete_class("$prefix-other");
};

$tm->delete_class("$prefix-$_") foreach 1 .. 5;

done_testing();
