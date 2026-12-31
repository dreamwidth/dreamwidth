# t/plack-birthdays.t
#
# Check the order of birthday groups across the end of the year.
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

use DateTime;
use HTML::TokeParser;
use HTTP::Request::Common;
use Plack::Test;
use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user with_fake_memcache);

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

local $LJ::IS_DEV_SERVER              = 1;
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'birthdayListTest';

with_fake_memcache {
    my $owner = temp_user();
    $owner->update_self( { status => 'A' } );

    # Advance notifications have already rolled today's and tomorrow's dates forward.
    my @friends;
    for my $birthday (
        [ 'Mira',  '2025-12-31 05:00:00' ],
        [ 'Rowan', '2026-01-01 03:00:00' ],
        [ 'Ellis', '2025-12-01 07:00:00' ],
        )
    {
        my ( $name, $date ) = @$birthday;
        my $friend = temp_user();
        $friend->update_self( { name => $name } );
        $owner->add_edge( $friend, watch => { nonotify => 1 } );
        $friend->set_prop( 'opt_showbday',  'D' );
        $friend->set_prop( 'opt_sharebday', 'A' );
        $friend->do( "INSERT INTO birthdays (userid, nextbirthday) VALUES (?, ?)",
            undef, $friend->id, LJ::mysqldate_to_time( $date, 1 ) )
            or die $friend->errstr;
        push @friends, $friend;
    }

    my $now = DateTime->new( year => 2024, month => 12, day => 31, hour => 18, time_zone => 'UTC' );
    no warnings 'redefine';
    local *LJ::User::time_now = sub { $now->clone };

    test_psgi $app, sub {
        my $request = shift;
        my $page    = $request->( GET 'http://localhost/birthdays?as=' . $owner->user );
        is( $page->code, 200, 'Birthdays page loads' );
        my $html   = $page->decoded_content;
        my $parser = HTML::TokeParser->new( \$html );
        my @list;
        while ( my $tag = $parser->get_tag(qw(h2 li)) ) {
            my $text = $parser->get_trimmed_text("/$tag->[0]");
            push @list, $text   if $tag->[0] eq 'h2' && $text =~ /^(December|January)$/;
            push @list, "$1 $2" if $tag->[0] eq 'li' && $text =~ /^(\d+):.*\b(\w+)$/;
        }
        is_deeply(
            \@list,
            [ 'December', '31 Mira', 'January', '01 Rowan', 'December', '01 Ellis' ],
            'Each birthday appears once under its own month in chronological order'
        );
    };

    $_->do( "DELETE FROM birthdays WHERE userid = ?", undef, $_->id ) for @friends;
};

done_testing;
