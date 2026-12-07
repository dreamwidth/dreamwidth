# t/esn-unique-subs-preload.t
#
# LJ::ESN::unique_matching_subs checks every subscription against its owner.
# Check that it loads the owners together instead of one at a time, and that
# it still returns the same jobs.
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
use LJ::ESN;
use LJ::Event::JournalNewEntry;
use LJ::Test qw( temp_user );

@LJ::MEMCACHE_SERVERS = ("fake");
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

# record the userid: keys of each memcache read
my @user_reads;
{
    no warnings 'redefine';
    my $get   = \&LJ::Test::FakeMemCache::get;
    my $multi = \&LJ::Test::FakeMemCache::get_multi;
    my $note  = sub {
        my @keys = grep { /^userid:/ } map { LJ::Test::FakeMemCache::_key($_) } @_;
        push @user_reads, [ sort @keys ] if @keys;
    };
    *LJ::Test::FakeMemCache::get = sub { $note->( $_[1] ); return $get->(@_) };
    *LJ::Test::FakeMemCache::get_multi =
        sub { $note->( @_[ 1 .. $#_ ] ); return $multi->(@_) };
}

my $journal = temp_user();
my @readers = map { temp_user() } 1 .. 4;

# one reader subscribes twice, so there are more subscriptions than owners
foreach my $u (@readers) {
    $u->subscribe( event => 'JournalNewEntry', method => 'Inbox', journal => $journal );
}
$readers[0]->subscribe( event => 'JournalNewEntry', method => 'Email', journal => $journal );

my $entry = $journal->t_post_fake_entry( body => 'preload owners' );
my $evt   = LJ::Event::JournalNewEntry->new($entry);
my @subs  = sort { $a->id <=> $b->id } $evt->subscriptions;
is( scalar @subs, 5, 'five subscriptions from four readers' );

# warm memcache with every reader, then start a new request
LJ::load_userid( $_->id ) foreach @readers;
LJ::start_request();
@user_reads = ();

my @jobs = LJ::ESN->unique_matching_subs( $evt, @subs );

is_deeply(
    [ map { [ @$_[ 0, 1 ] ] } @jobs ],
    [ map { [ $_->userid, $_->id ] } @subs ],
    'every subscription matches, in order'
);
is_deeply( $jobs[0][2], scalar $evt->raw_params, 'jobs carry the event' );

# the event's journal is loaded on its own by matches_filter
my %reader = map { ( 'userid:' . $_->id => 1 ) } @readers;
is_deeply(
    [
        grep {
            grep { $reader{$_} }
                @$_
        } @user_reads
    ],
    [ [ sort keys %reader ] ],
    'the readers are loaded in one memcache read'
);

done_testing();
