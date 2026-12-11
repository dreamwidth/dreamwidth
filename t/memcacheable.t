# t/memcacheable.t
#
# Test versioned cache records without ljlib.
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
use lib "$ENV{LJHOME}/cgi-bin";
use LJ::MemCache;
use LJ::MemCacheable;

{

    package Local::CacheClient;

    sub set {
        my ( $self, $key, $value, $expires ) = @_;
        $self->{ $key->[1] } = [ $value, $expires ];
        return 1;
    }

    sub get {
        my ( $self, $key ) = @_;
        my $record = $self->{ $key->[1] };
        return $record ? $record->[0] : undef;
    }

    sub delete {
        my ( $self, $key ) = @_;
        return delete $self->{ $key->[1] };
    }
}

{

    package Local::CacheRecord;

    use parent 'LJ::MemCacheable';

    sub _memcache_id           { $_[0]->{id} }
    sub _memcache_key_prefix   { 'test-record' }
    sub _memcache_stored_props { ( 2, qw( id name count note ) ) }
    sub _memcache_expires      { 300 }

    sub _memcache_hashref_to_object {
        my ( $class, $fields ) = @_;
        return bless $fields, $class;
    }
}

subtest 'versioned cache records' => sub {
    my $cache = bless {}, 'Local::CacheClient';
    LJ::MemCache::set_memcache($cache);

    my $record = bless { id => 'abc', name => 'sample', count => 0, private => 'not cached' },
        'Local::CacheRecord';
    my $key = [ 13604, 'test-record:abc' ];
    is_deeply( $record->_memcache_key, $key, 'a string ID uses its CRC32 routing bucket' );
    is_deeply(
        Local::CacheRecord->_memcache_key(42),
        [ 42, 'test-record:42' ],
        'a numeric ID routes directly'
    );

    ok( !defined Local::CacheRecord->_load_from_memcache('abc'),
        'a missing record is a cache miss' );
    $record->_store_to_memcache;
    is_deeply(
        $cache->{ $key->[1] },
        [ [ 2, 'abc', 'sample', 0, undef ], 300 ],
        'the stored record contains only versioned fields and the configured expiration'
    );
    my $restored = Local::CacheRecord->_load_from_memcache('abc');
    isa_ok( $restored, 'Local::CacheRecord' );
    is_deeply(
        $restored,
        bless( { id => 'abc', name => 'sample', count => 0, note => undef }, 'Local::CacheRecord' ),
        'loading preserves zero and undefined values'
    );

    $record->_remove_from_memcache;
    ok( !defined Local::CacheRecord->_load_from_memcache('abc'), 'removing a record evicts it' );
    LJ::MemCache::set( $key, [ 1, 'abc', 'stale', 0, undef ], 300 );
    ok( !defined Local::CacheRecord->_load_from_memcache('abc'),
        'a stale version is a cache miss' );
    LJ::MemCache::set( $key, { version => 2, id => 'abc' }, 300 );
    ok( !defined Local::CacheRecord->_load_from_memcache('abc'),
        'an invalid record is a cache miss' );
};

ok( !( grep { m{(?:\A|/)ljlib\.pl\z} } ( keys %INC, values %INC ) ), 'ljlib.pl was not loaded' );

done_testing();
