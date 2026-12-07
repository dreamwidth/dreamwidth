# t/userpic-count.t
#
# Test that counting a user's icons for the nav menu does not build an
# LJ::Userpic object per icon, and that the count follows uploads and deletes.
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

use LJ::Test qw(temp_user);
use LJ::Userpic;
use DW::Logic::MenuNav;

# The test config has no memcache servers; use the in-process fake so the
# memcache path is exercised.
@LJ::MEMCACHE_SERVERS = ("fake");
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

my $u   = temp_user();
my $uid = $u->id;

# 50 icons, inserted directly so the fixture needs no image storage.
foreach ( 1 .. 50 ) {
    my $picid = LJ::alloc_global_counter('P');
    $u->do(
        q{INSERT INTO userpic2 (picid, userid, fmt, width, height, picdate, md5base64, location)
          VALUES (?, ?, 'P', 100, 100, NOW(), ?, 'blobstore')},
        undef, $picid, $uid, sprintf( 'count%017d', $picid )
    );
    die $u->errstr if $u->err;
}
LJ::Userpic->delete_cache($u);

my $objects = 0;
{
    no warnings 'redefine';
    my $orig = \&LJ::Userpic::new_from_row;
    *LJ::Userpic::new_from_row = sub { $objects++; return $orig->(@_) };
}

# Count memcache reads of the icon list.
my $list_gets = 0;
{
    no warnings 'redefine';
    my $orig = \&LJ::MemCache::get;
    *LJ::MemCache::get = sub {
        my $key = ref $_[0] ? $_[0]->[1] : $_[0];
        $list_gets++ if $key =~ /^userpic2:/;
        return $orig->(@_);
    };
}

# The menu as main built it: count by loading every icon.
sub old_menu {
    my $u = shift;
    no warnings 'redefine';
    local *LJ::User::get_userpic_count = sub { scalar LJ::Userpic->load_user_userpics( $_[0] ) };
    return DW::Logic::MenuNav->get_menu_navigation($u);
}

sub new_request {
    LJ::start_request();
    $u = LJ::load_userid($uid);
    LJ::set_remote($u);
}

# Fill memcache, as an earlier page view would.
new_request();
LJ::Userpic->load_user_userpics($u);

new_request();
$objects = 0;
my $menu = DW::Logic::MenuNav->get_menu_navigation($u);
is( $objects, 0, "nav menu builds no icon objects when the icon list is in memcache" );

new_request();
is_deeply( $menu, old_menu($u), "nav menu is the same as counting loaded icons" );

new_request();
$list_gets = 0;
is( $u->get_userpic_count,                      50, "count from memcache" );
is( $u->get_userpic_count,                      50, "count from the request cache" );
is( scalar LJ::Userpic->load_user_userpics($u), 50, "icons load after counting" );
is( $list_gets, 1, "count, count and load read the icon list from memcache once" );

new_request();
LJ::Userpic->delete_cache($u);
$list_gets = 0;
is( $u->get_userpic_count, 50, "count with nothing cached" );
is( $list_gets,            1,  "... reads memcache once before the database" );
$objects = 0;
is( scalar LJ::Userpic->load_user_userpics($u), 50, "icons load after a cold count" );
is( $objects,                                   0,  "... from the objects the count built" );

# Upload and delete in the same request change the count.
my $upfile = "$ENV{LJHOME}/t/data/userpics/good.jpg";
my $data   = do { open( my $fh, '<', $upfile ) or die $!; local $/; <$fh> };

new_request();
is( $u->get_userpic_count, 50, "count before upload" );
my $up = LJ::Userpic->create( $u, data => \$data );
is( $u->get_userpic_count, 51, "count rises after upload in the same request" );
$up->delete;
is( $u->get_userpic_count, 50, "count drops after delete in the same request" );

done_testing();
