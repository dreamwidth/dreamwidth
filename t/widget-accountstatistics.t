# t/widget-accountstatistics.t
#
# The account statistics widget on the homepage shows the number of entries
# and of comments received and posted. Check that it reads each count once,
# and that it shows the right numbers.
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
use DW::Request::Standard;
use DW::Widget::AccountStatistics;
use HTTP::Request;
use LJ::Test qw( temp_user );

@LJ::MEMCACHE_SERVERS = ("fake");
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

# record the count keys read from memcache
my @count_gets;
{
    no warnings 'redefine';
    my $get = \&LJ::Test::FakeMemCache::get;
    *LJ::Test::FakeMemCache::get = sub {
        my $key = LJ::Test::FakeMemCache::_key( $_[1] );
        push @count_gets, $key =~ s/:\d+$//r if $key =~ /^(?:log2ct|talk2ct|talkleftct):/;
        return $get->(@_);
    };
}

my $u     = temp_user();
my $other = temp_user();
my $uid   = $u->id;

# three entries and two comments received by $u; one comment posted by $u
my @entries = map { $u->t_post_fake_entry( body => "entry $_" ) } 1 .. 3;
$entries[0]->t_enter_comment( u => $other ) foreach 1 .. 2;
$other->t_post_fake_entry( body => 'other entry' )->t_enter_comment( u => $u );

sub render {
    LJ::start_request();
    $u = LJ::load_userid($uid);
    DW::Request::Standard->new( HTTP::Request->new( GET => 'https://www.example.com/' ) );
    no warnings 'redefine';
    local *LJ::get_remote = sub { $u };
    @count_gets = ();
    return DW::Widget::AccountStatistics->render_body;
}

# the first render fills memcache
my $html = render();
like( $html, qr/>\s*3 entries\s*</, 'shows the number of entries' );
like( $html, qr/>\s*2 comments received; 1 comment posted\s*</, 'shows the comment counts' );

# memcache warm: each count is read once
my $again = render();
is( $again, $html, 'the widget markup is the same with memcache warm' );
my %gets;
$gets{$_}++ foreach @count_gets;
is_deeply(
    \%gets,
    { log2ct => 1, talk2ct => 1, talkleftct => 1 },
    'each count is read from memcache once'
);

# large counts are shown with thousands separators
LJ::MemCache::set( [ $uid, "log2ct:$uid" ], 1234 );
like( render(), qr/>\s*1,234 entries\s*</, 'shows a large count with a separator' );

done_testing();
