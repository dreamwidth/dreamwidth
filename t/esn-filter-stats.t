# t/esn-filter-stats.t
#
# ESN subscription filtering sends one stats packet per metric and tag set,
# not one or two per rejected subscription, and still picks the same subs.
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
use DW::Stats;
use LJ::ESN;
use LJ::Event::JournalNewComment;
use LJ::Test qw(temp_user);

package FakeStatsSocket {

    sub send {
        my ( $self, $msg ) = @_;
        die "send failed\n" if $self->{fail};
        push @{ $self->{sent} }, $msg;
        return length $msg;
    }
}

my $sock = bless { sent => [] }, 'FakeStatsSocket';
{
    no warnings 'redefine';
    local *IO::Socket::INET::new = sub { $sock };
    DW::Stats::setup( 'localhost', 8125 );
}
ok( DW::Stats::enabled(), 'stats go to the fake socket' );

my $journal   = temp_user();
my $other     = temp_user();
my $commenter = temp_user();
my $entry     = $journal->t_post_fake_entry;
my $comment   = $entry->t_enter_comment( u => $commenter );

my $subscribe = sub {
    my ( $u, $ju ) = @_;
    return $u->subscribe( event => 'JournalNewComment', method => 'Inbox', journal => $ju );
};

my @matching = map { $subscribe->( temp_user(), $journal ) } 1 .. 3;
my @mismatch = map { $subscribe->( temp_user(), $other ) } 1 .. 4;
my $own  = $subscribe->( $commenter, $journal );
my @subs = ( $mismatch[0], @matching[ 0, 1 ], @mismatch[ 1 .. 3 ], $own, $matching[2] );

my $evt     = LJ::Event::JournalNewComment->new($comment);
my $etypeid = $evt->etypeid;

$sock->{sent} = [];
my @jobs = LJ::ESN->unique_matching_subs( $evt, @subs );

is_deeply(
    [ map { "$_->[0]:$_->[1]" } @jobs ],
    [ map { $_->userid . ':' . $_->id } @matching ],
    'the same subscriptions match, in order'
);

my %total;
for my $msg ( @{ $sock->{sent} } ) {
    my ( $metric, $n, $tags ) = $msg =~ /^([\w.]+):(\d+)\|c\|#(.*)$/
        or fail("unexpected stats packet $msg");
    $total{"$metric $tags"} += $n;
}
is_deeply(
    \%total,
    {
        "dw.esn.filter result:rejected,etypeid:$etypeid"                                  => 5,
        "dw.esn.matches_filter result:rejected,etypeid:$etypeid,reason:journal_mismatch"  => 4,
        "dw.esn.matches_filter result:rejected,etypeid:$etypeid,reason:poster_is_watcher" => 1,
    },
    'rejections are counted under the same metrics and tags'
);

# 5 rejected subs: 10 packets before, one per distinct metric and tag set after
is( scalar @{ $sock->{sent} }, 3, 'one stats packet per metric and tag set' )
    or diag( join "\n", @{ $sock->{sent} } );

$sock->{sent} = [];
ok( !$evt->matches_filter( $mismatch[0] ), 'direct filter call still rejects' );
is_deeply(
    $sock->{sent},
    ["dw.esn.matches_filter:1|c|#result:rejected,etypeid:$etypeid,reason:journal_mismatch"],
    'outside subscription filtering the rejection is sent at once'
);

# If filtering dies, the rejections counted before it are still sent.
$sock->{sent} = [];
{
    no warnings 'redefine';
    my $orig = \&LJ::Event::JournalNewComment::matches_filter;
    local *LJ::Event::JournalNewComment::matches_filter = sub {
        die "filter failed\n" if $_[1]->userid == $matching[0]->userid;
        return $orig->(@_);
    };
    ok( !eval { LJ::ESN->unique_matching_subs( $evt, @mismatch[ 0, 1 ], $matching[0] ); 1 },
        'filtering dies' );
    is( $@, "filter failed\n", 'with the error from the filter' );
}
is_deeply(
    [ sort @{ $sock->{sent} } ],
    [
        "dw.esn.filter:2|c|#result:rejected,etypeid:$etypeid",
        "dw.esn.matches_filter:2|c|#result:rejected,etypeid:$etypeid,reason:journal_mismatch",
    ],
    'the rejections before the failure are sent'
);

# An error sending the stats after filtering still reaches the caller.
$sock->{fail} = 1;
ok( !eval { LJ::ESN->unique_matching_subs( $evt, @subs ); 1 }, 'a failing stats send dies' );
is( $@, "send failed\n", 'with the error from the socket' );
$sock->{fail} = 0;

done_testing;
