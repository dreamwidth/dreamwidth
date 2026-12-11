#!/usr/bin/perl
# t/esn-newentry-tag-filter.t
#
# Tag-filtered new entry subscriptions match by looking up the subscribed tag,
# without walking every tag of the journal, and notify the same subscribers.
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

use LJ::Test qw(temp_user);
use LJ::ESN;
use LJ::Event::JournalNewEntry;
use LJ::Tags;

package CountingTagHash {
    use parent -norequire, 'Tie::StdHash';
    require Tie::Hash;
    our $walked = 0;

    sub FIRSTKEY {
        my $k = $_[0]->SUPER::FIRSTKEY();
        $walked++ if defined $k;
        return $k;
    }

    sub NEXTKEY {
        my $k = $_[0]->SUPER::NEXTKEY( $_[1] );
        $walked++ if defined $k;
        return $k;
    }
}

no warnings 'redefine';

# posting fires events of its own; keep them out of the task queue
local *DW::TaskQueue::dispatch = sub { 1 };

my $journal = temp_user();
my @extra   = map { "extra$_" } 1 .. 8;
LJ::Tags::create_usertag( $journal, join( ',', @extra ), { display => 1, ignore_max => 1 } )
    or die "unable to create tags";

my $post = sub {
    my ( $tags, $n ) = @_;
    my $entry = $journal->t_post_fake_entry( subject => "entry $n", body => "tag filter body $n" );
    LJ::Tags::update_logtags( $journal, $entry->jitemid,
        { set_string => $tags, remote => $journal } )
        if length $tags;
    return $entry;
};
my %entries = (
    alpha_beta => $post->( 'alpha, beta', 1 ),
    gamma      => $post->( 'gamma',       2 ),
    untagged   => $post->( '',            3 ),
);

LJ::start_request();
my $usertags = LJ::Tags::get_usertags($journal);
my %kwid     = map { $usertags->{$_}{name} => $_ } keys %$usertags;
my $ntags    = scalar keys %kwid;
is( $ntags, 11, 'journal has eleven tags' );

my %readers = map { $_ => temp_user() } qw(alpha beta gamma extra1 gone all);
my %subs    = (
    alpha  => $kwid{alpha},
    beta   => $kwid{beta},
    gamma  => $kwid{gamma},
    extra1 => $kwid{extra1},
    gone   => 999_999,
    all    => 0,
);
my @subs = map {
    $readers{$_}->subscribe(
        event   => 'JournalNewEntry',
        method  => 'Inbox',
        journal => $journal,
        arg1    => $subs{$_},
    )
} sort keys %subs;
is( scalar( grep { $_ } @subs ), 6, 'six subscriptions to the journal' );

my $orig_get_usertags = \&LJ::Tags::get_usertags;
local *LJ::Tags::get_usertags = sub {
    my $res = $orig_get_usertags->(@_);
    return $res unless ref $res eq 'HASH';
    tie my %counted, 'CountingTagHash';
    %counted = %$res;
    return \%counted;
};

my %expected = (
    alpha_beta => [qw(all alpha beta)],
    gamma      => [qw(all gamma)],
    untagged   => [qw(all)],
);
my %name_of = map { $readers{$_}->id => $_ } keys %readers;

foreach my $which ( sort keys %entries ) {
    LJ::start_request();
    $CountingTagHash::walked = 0;
    my $evt      = LJ::Event::JournalNewEntry->new( $entries{$which} );
    my @notified = sort map { $name_of{ $_->[0] } } LJ::ESN->unique_matching_subs( $evt, @subs );
    is_deeply( \@notified, $expected{$which}, "$which entry: same subscribers notified" );
    is( $CountingTagHash::walked, 0,
        "$which entry: matches_filter does not iterate the returned tag map" );
}

# edge cases, using the subscriber's view of the journal's tags as given
my $view;
local *LJ::Tags::get_usertags = sub { return $view };
my $alpha_beta = LJ::Event::JournalNewEntry->new( $entries{alpha_beta} );
my ($alpha_sub) = grep { $_->userid == $readers{alpha}->id } @subs;
my ($gamma_sub) = grep { $_->userid == $readers{gamma}->id } @subs;
my %full        = %$usertags;

LJ::start_request();
$view = {%full};
ok( $alpha_beta->matches_filter($alpha_sub), 'tag in view: matches' );

$view = { map { $_ => $full{$_} } grep { $_ != $kwid{alpha} } keys %full };
ok( !$alpha_beta->matches_filter($alpha_sub), 'tag hidden from the subscriber: no match' );
ok( !exists $view->{ $kwid{alpha} },          'hidden tag id not added to the view' );

$view = {};
ok( !$alpha_beta->matches_filter($alpha_sub), 'no tags in view: no match' );

$view = undef;
ok( $alpha_beta->matches_filter($gamma_sub), 'failed tag lookup: tag filter skipped' );

# a tag whose keyword row is missing has no name, in the subscriber's view and
# on the entry alike; the entry still carries the subscribed tag
$view = { %full, $kwid{alpha} => { %{ $full{ $kwid{alpha} } }, name => undef } };
{
    local *LJ::Entry::tags    = sub { return ( undef, 'beta' ) };
    local *LJ::Entry::tag_map = sub { return { $kwid{alpha} => undef, $kwid{beta} => 'beta' } };
    ok( $alpha_beta->matches_filter($alpha_sub),  'tag without a name: matches' );
    ok( !$alpha_beta->matches_filter($gamma_sub), 'other tag: no match' );
}

$view = {%full};
my $padded = temp_user()->subscribe(
    event   => 'JournalNewEntry',
    method  => 'Inbox',
    journal => $journal,
    arg1    => sprintf( '%06d', $kwid{alpha} ),
);
ok( $alpha_beta->matches_filter($padded), 'zero-padded tag id on a new subscription: matches' );

$_->delete foreach @subs, $padded;

done_testing();
