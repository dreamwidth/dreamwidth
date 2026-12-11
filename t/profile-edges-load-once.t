# t/profile-edges-load-once.t
#
# Test that the profile page loads each trust and watch list once when it
# builds its circle lists, and that the lists are unchanged.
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

use LJ::Test qw(temp_user temp_comm);
use DW::Logic::ProfilePage;

my $u    = temp_user();
my $ua   = temp_user();    # trusts and watches $u both ways
my $ub   = temp_user();    # trusted and watched by $u only
my $uc   = temp_user();    # trusts and watches $u only
my $comm = temp_comm();    # watched by $u

$u->add_edge( $ua, trust => {}, watch => { nonotify => 1 } );
$ua->add_edge( $u, trust => {}, watch => { nonotify => 1 } );
$u->add_edge( $ub, trust => {}, watch => { nonotify => 1 } );
$uc->add_edge( $u, trust => {}, watch => { nonotify => 1 } );
$u->add_edge( $comm, watch => { nonotify => 1 } );

my $loads = 0;
{
    no warnings 'redefine';
    my $orig = \&DW::User::Edges::WatchTrust::Loader::_wt_userids;
    *DW::User::Edges::WatchTrust::Loader::_wt_userids = sub { $loads++; return $orig->(@_) };
}

sub edges {
    $loads = 0;
    my $edges = $u->profile_page($u)->populate_edges;
    return {
        map {
            $_ => [ sort { $a <=> $b } @{ $edges->{$_} } ]
        } keys %$edges
    }, $loads;
}

my @ids = map { $_->id } ( $ua, $ub, $uc, $comm );
my ( $A, $B, $C, $COMM ) = @ids;

$u->set_prop( opt_showmutualfriends => 1 );
my ( $edges, $n ) = edges();
is( $n, 4, "show_mutualfriends: each trust and watch list is loaded once" );
is_deeply(
    $edges,
    {
        mutually_trusted        => [$A],
        not_mutually_trusted    => [$B],
        not_mutually_trusted_by => [$C],
        mutually_watched        => [$A],
        not_mutually_watched    => [ sort { $a <=> $b } $B, $COMM ],
        not_mutually_watched_by => [$C],
        watched                 => [ sort { $a <=> $b } $A, $B, $COMM ],
        member_of               => [],
        admin_of                => [],
        posting_access_to       => [],
    },
    "show_mutualfriends: circle lists are right"
);

$u->set_prop( opt_showmutualfriends => 0 );
( $edges, $n ) = edges();
is( $n, 4, "plain lists: each trust and watch list is loaded once" );
is_deeply(
    $edges,
    {
        trusted    => [ sort { $a <=> $b } $A, $B ],
        trusted_by => [ sort { $a <=> $b } $A, $C ],
        watched    => [ sort { $a <=> $b } $A, $B, $COMM ],
        watched_by => [ sort { $a <=> $b } $A, $C ],
        member_of         => [],
        admin_of          => [],
        posting_access_to => [],
    },
    "plain lists are right"
);

# A later profile page sees a change made after an earlier one was built.
$ub->add_edge( $u, trust => {} );
$u->set_prop( opt_showmutualfriends => 1 );
( $edges, $n ) = edges();
is_deeply(
    $edges->{mutually_trusted},
    [ sort { $a <=> $b } $A, $B ],
    "a new profile page sees a new trust edge"
);
is_deeply( $edges->{not_mutually_trusted}, [], "and no longer lists it as one-way" );

done_testing();
