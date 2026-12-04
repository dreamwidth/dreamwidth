# t/plack-community-members-batch.t
#
# Tests that the community members page lists the same members, in the same
# order and with the same user tags, while loading the listed accounts in one
# batch instead of one by name per row.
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
use HTTP::Request;
use HTTP::Request::Common;
use Plack::Test;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Request::Standard;
use DW::RenameToken;
use DW::User::Rename;
use LJ::Test qw(temp_user temp_comm with_fake_memcache);

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

# ?as= impersonation is dev-only.
local $LJ::IS_DEV_SERVER = 1;

my $admin = temp_user();
my $cu    = temp_comm();
LJ::set_rel( $cu, $admin, 'A' );
$admin->join_community( $cu, 0, 1 );

my @members = map { temp_user() } 1 .. 8;
$_->join_community( $cu, 0, 1 ) foreach @members;

# Members whose tags differ from an ordinary account's.
$members[0]->set_suspended( $admin, 'members page test' );
$members[1]->update_self( { statusvis => 'D' } );
my $renamed = $members[2];
my $newname = $renamed->user . '_r';
ok(
    $renamed->rename(
        $newname,
        token    => DW::RenameToken->create_token( ownerid => $renamed->id ),
        redirect => 1
    ),
    'renamed a member, leaving a redirect at the old name'
);

my %member_name = map { $_->id => $_->user } $admin, @members;
$member_name{ $renamed->id } = $newname;
my %member_id = reverse %member_name;

# The admin is also loaded by name as the remote, so count only the others.
my %counted = map { $_ => 1 } grep { $_ != $admin->id } keys %member_name;

sub member_tags {
    my $content = shift;
    return [ grep { /lj:user=/ } $content =~ m{<th scope="row">(.*?)</th>}gs ];
}

with_fake_memcache {
    test_psgi $app, sub {
        my $cb  = shift;
        my $url = 'http://localhost/communities/' . $cu->user . '/members/edit?as=' . $admin->user;
        my $res = $cb->( GET $url );
        is( $res->code, 200, 'members page renders' );

        # Count lookups of listed members on a warm visit.
        my ( $name_gets, $id_fetches, $id_keys ) = ( 0, 0, 0 );
        no warnings qw( redefine once );
        my $orig_get       = \&LJ::Test::FakeMemCache::get;
        my $orig_get_multi = \&LJ::Test::FakeMemCache::get_multi;
        local *LJ::Test::FakeMemCache::get = sub {
            my $key = LJ::Test::FakeMemCache::_key( $_[1] );
            $name_gets++ if $key =~ /^uidof:(.+)$/ && $counted{ $member_id{$1} // '' };
            goto &$orig_get;
        };
        local *LJ::Test::FakeMemCache::get_multi = sub {
            my @ids = grep { defined && $counted{$_} }
                map { LJ::Test::FakeMemCache::_key($_) =~ /^userid:(\d+)$/ ? $1 : undef }
                @_[ 1 .. $#_ ];
            if (@ids) { $id_fetches++; $id_keys += @ids }
            goto &$orig_get_multi;
        };
        use warnings qw( redefine once );

        $res = $cb->( GET $url );
        is( $res->code, 200, 'members page renders again' );
        my $tags = member_tags( $res->content );

        is( $name_gets,  0,                    'listed members are not looked up by name' );
        is( $id_fetches, 1,                    'listed members are fetched in one batch' );
        is( $id_keys,    scalar keys %counted, 'the batch covers every listed member' );

        # The tags LJ::ljuser makes from each member's name, as the page
        # did before, in name order.
        LJ::start_request();
        DW::Request->reset;
        DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );
        my @expect = map { LJ::ljuser($_) } sort values %member_name;
        is_deeply( $tags, \@expect, 'same members, order and tags as by-name loading' );

        my @sorted = sort values %member_name;
        my %tag_of = map { $sorted[$_] => $tags->[$_] // '' } 0 .. $#sorted;
        like( $tag_of{ $members[0]->user }, qr/line-through/,
            'suspended member is struck through' );
        like( $tag_of{ $members[1]->user }, qr/line-through/, 'deleted member is struck through' );
        unlike( $tag_of{ $members[3]->user }, qr/line-through/, 'active member is not' );
        like( $tag_of{$newname}, qr/>\Q$newname\E</, 'renamed member shows the new name' );

        # A member missing from the batch is still shown, loaded by name.
        my $orig_load_userids = \&LJ::load_userids;
        no warnings 'redefine';
        local *LJ::load_userids = sub {
            my $us = $orig_load_userids->(@_);
            delete $us->{ $members[3]->id };
            return $us;
        };
        use warnings 'redefine';
        $res = $cb->( GET $url );
        is_deeply( member_tags( $res->content ), \@expect, 'member missing from the batch' );
    };
};

done_testing();
