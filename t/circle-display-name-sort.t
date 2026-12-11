# t/circle-display-name-sort.t
#
# Circle lists on the profile and on Manage Circle are sorted by display
# name, which is costly for OpenID accounts. Check that each user's display
# name is found once per sort, and that the order is unchanged, including
# ties, names that differ only in case, and non-ASCII names.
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
use DW::Controller::Manage::Circle::Edit;
use DW::Request::Standard;
use DW::User::Edges::WatchTrust::UserHelper;
use Encode qw( decode_utf8 );
use HTTP::Request;
use LJ::Test qw( temp_user temp_comm temp_feed );

# display names with ties, case-only differences, UTF-8 bytes, Latin-1
# characters and a decoded string
my @names = (
    'Same', 'same', 'Same', "\xC3\x89lise", "\xC3\xA9lise", 'Elise', 'elise',
    "caf\xC3\xA9", "caf\x{e9}", decode_utf8("Zo\xC3\xAB"),
    'alpha', 'Alpha', 'Same', 'zz',
);
my %display_name_calls;    # by user id

# the order the original comparator gives
sub by_display_name {
    my %calls  = %display_name_calls;
    my @sorted = sort { $a->display_name cmp $b->display_name } @_;
    %display_name_calls = %calls;
    return @sorted;
}

# UserHelper lists, with stand-in users
{

    package CircleSortTestUser;

    sub new {
        my ( $class, %fields ) = @_;
        return bless \%fields, $class;
    }

    sub id { return $_[0]->{id} }

    sub display_name {
        $display_name_calls{ $_[0]->id }++;
        return $_[0]->{name};
    }
    sub statusvis          { return 'V' }
    sub is_individual      { return 1 }
    sub trusted_by_userids { return @{ $_[0]->{trusted_by} } }
    sub watched_by_userids { return @{ $_[0]->{watched_by} } }
}

{
    my %users;
    foreach my $name (@names) {
        my $id = 100 + keys %users;
        $users{$id} = CircleSortTestUser->new( id => $id, name => $name );
    }
    my @ids = sort { $a <=> $b } keys %users;

    # inbound lists in an order that is not sorted by id or name
    my @inbound = ( @ids[ 7 .. $#ids ], reverse @ids[ 0 .. 6 ] );

    no warnings 'redefine';
    local *LJ::load_userids = sub {
        return { map { $_ => $users{$_} } @_ };
    };

    my $helper = DW::User::Edges::WatchTrust::UserHelper->new(
        CircleSortTestUser->new( trusted_by => \@inbound, watched_by => \@inbound ),
        t_userids => { map { $_ => 1 } @ids },
        w_userids => { map { $_ => 1 } @ids },
    );

    my %presort = (
        mutually_trusted_users => [ @users{@ids} ],
        mutually_watched_users => [ @users{@ids} ],
        trusted_by_users       => [ @users{@inbound} ],
    );
    foreach my $method ( sort keys %presort ) {
        %display_name_calls = ();
        my @got = $helper->$method;
        is_deeply(
            \%display_name_calls,
            { map { $_ => 1 } @ids },
            "$method finds each display name once"
        );
        is_deeply(
            [ map { $_->id } @got ],
            [ map { $_->id } by_display_name( @{ $presort{$method} } ) ],
            "$method keeps the display name order"
        );
    }
}

# Manage Circle, with real accounts
{
    my $u      = temp_user();
    my @people = map { temp_user() } 1 .. 10;
    my @ids    = map { temp_user( journaltype => 'I' ) } 1 .. 2;
    my $comm   = temp_comm();
    my $feed   = temp_feed();
    my @circle = ( @people, @ids, $comm, $feed );

    $u->add_edge( $_, watch => { nonotify => 1 } ) foreach @circle;
    $u->add_edge( $_, trust => { nonotify => 1 } ) foreach @people[ 0 .. 4 ];
    $people[$_]->add_edge( $u, watch => { nonotify => 1 } ) foreach 5 .. 9;

    my %name_of = map { $circle[$_]->id => $names[$_] } 0 .. $#circle;

    my $display_name = \&LJ::User::display_name;
    no warnings 'redefine';
    local *LJ::User::display_name = sub {
        $display_name_calls{ $_[0]->id }++;
        return $name_of{ $_[0]->id } // $display_name->(@_);
    };

    LJ::start_request();
    DW::Request::Standard->new(
        HTTP::Request->new( GET => 'https://www.example.com/manage/circle/edit' ) );
    my $vars;
    local *LJ::get_remote                = sub { $u };
    local *DW::Template::render_template = sub { $vars = $_[2]; return 'ok' };

    %display_name_calls = ();
    DW::Controller::Manage::Circle::Edit::edit_handler();
    my $us = $vars->{us};
    is_deeply(
        \%display_name_calls,
        { map { $_ => 1 } keys %$us },
        'Manage Circle finds each display name once'
    );

    my @sorted = map { $_->id } by_display_name( map { $us->{$_} } keys %$us );
    is_deeply(
        $vars->{person_userids},
        [ grep { !$us->{$_}->is_community && !$us->{$_}->is_syndicated } @sorted ],
        'people keep the display name order'
    );
    is_deeply( $vars->{comm_userids}, [ $comm->id ], 'the community is listed' );
    is_deeply( $vars->{feed_userids}, [ $feed->id ], 'the feed is listed' );
    is( scalar @{ $vars->{person_userids} }, 12, 'every person is listed' );
}

done_testing();
