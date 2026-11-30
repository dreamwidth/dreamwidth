#!/usr/bin/perl
# t/browser/fixtures/shop-transferpoints.pl
#
# Create a sender and a recipient for the shop transfer contrast test.
#
# Authors:
#     SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use Carp qw(croak);
use JSON;
use LJ::Subscription;

my $name = 'Points transfer browser test';
if ( @ARGV == 2 && $ARGV[0] eq '--delete' ) {
    croak 'not a points transfer fixture' unless $ARGV[1] =~ /^tbrowser_[a-zA-Z0-9]{6}$/;
    my $user = LJ::load_user( $ARGV[1] ) or exit 0;
    croak 'not a points transfer fixture' unless $user->name_orig eq $name;
    $user->kill_all_sessions;
    LJ::Subscription->delete_all_subs($user);
    $user->delete_and_purge_completely;
    exit 0;
}
croak 'unexpected arguments' if @ARGV;

my $password = LJ::rand_chars(16);
my ( $sender, $recipient ) = map {
    my $user;
    until ($user) {
        $user = LJ::User->create_personal(
            user     => 'tbrowser_' . LJ::rand_chars(6),
            email    => 'points-transfer-browser-test@example.invalid',
            password => $password,
            name     => $name,
            bdate    => '2000-01-01',
        );
    }
    $user->update_self( { status => 'A', statusvis => 'V' } );
    $user;
} 1 .. 2;
$sender->give_shop_points( amount => 2, reason => $name ) or croak 'could not fund the fixture';

print encode_json( { user => $sender->user, recipient => $recipient->user, password => $password } )
    . "\n";
