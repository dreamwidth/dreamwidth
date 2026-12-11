# t/s2-entrypage-comment-times.t
#
# Entry pages show each comment's time in the viewer's and the commenter's
# timezones, and how long after the entry it was posted. Check that
# LJ::S2::EntryPage parses the entry's time once and builds each timezone once,
# not once per comment, and that the times are right around DST changes.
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
use DateTime;
use DateTime::TimeZone;
use DW::Request::Standard;
use HTTP::Request;
use LJ::S2;
use LJ::Test qw( temp_user );

my %zone = (
    ny     => 'America/New_York',
    london => 'Europe/London',
    sydney => 'Australia/Sydney',
    bad    => 'Not/A_Zone',
    nozone => undef,
);

# UTC times either side of each zone's 2026 DST changes
my @moments = map { ( $_ - 1, $_, $_ + 1800 ) } (
    1772953200,    # 2026-03-08 07:00 UTC, New York springs forward
    1793512800,    # 2026-11-01 06:00 UTC, New York falls back
    1774746000,    # 2026-03-29 01:00 UTC, London springs forward
    1792890000,    # 2026-10-25 01:00 UTC, London falls back
    1775318400,    # 2026-04-04 16:00 UTC, Sydney falls back
    1791043200,    # 2026-10-03 16:00 UTC, Sydney springs forward
);

my $owner  = temp_user();
my %poster = map { $_ => temp_user() } keys %zone;
$poster{$_}->set_prop( timezone => $zone{$_} ) foreach grep { $zone{$_} } keys %zone;
my %ulabel = map { $poster{$_}->user => $_ } keys %poster;
my @names  = ( sort( keys %zone ), 'anon' );

my $london_viewer = temp_user();
$london_viewer->set_prop( timezone => 'Europe/London' );
my $plain_viewer = temp_user();

my $entry = $owner->t_post_fake_entry( body => 'comment time entry' );
my $quiet = $owner->t_post_fake_entry( body => 'entry without comments' );

# 50 comments: 25 threads with one reply each, cycling through the commenters
# and the DST moments. Every third comment was edited at another DST moment.
my ( %label, %posted, %edited );
my $parent;
for my $i ( 0 .. 49 ) {
    my $name = $names[ $i % @names ];
    my %args = ( subject => "subject $i", body => "body $i" );
    $args{u} = $poster{$name} unless $name eq 'anon';
    my $c = $i % 2 ? $parent->t_reply(%args) : $entry->t_enter_comment(%args);
    $parent = $c;

    my $when = $moments[ $i % @moments ];
    $owner->do( 'UPDATE talk2 SET datepost = FROM_UNIXTIME(?) WHERE journalid = ? AND jtalkid = ?',
        undef, $when, $owner->id, $c->jtalkid );
    $label{ $c->dtalkid }  = "$i:$name";
    $posted{ $c->dtalkid } = $when;
    if ( $i % 3 == 0 ) {
        $edited{ $c->dtalkid } = $moments[ ( $i + 7 ) % @moments ];
        $c->set_prop( edit_time => $edited{ $c->dtalkid } );
    }
}

my $logtime = $entry->logtime_unix;

# Renders the page and returns its comments, the number of times it parsed the
# entry's time, and the number of times it built a named timezone. DateTime
# builds a UTC zone for every from_epoch call, so UTC is not counted.
sub entry_page {
    my ( $remote, $entry ) = @_;
    LJ::start_request();
    DW::Request->reset;
    my $r = DW::Request::Standard->new(
        HTTP::Request->new( GET => 'http://localhost/' . $entry->ditemid . '.html' ) );
    my $ctx = [];
    local $LJ::S2::CURR_CTX = $ctx;

    my %count = ( logtime => 0, zone => 0 );
    no warnings 'redefine';
    my $orig_logtime = \&LJ::Entry::logtime_unix;
    local *LJ::Entry::logtime_unix = sub {
        $count{logtime}++ if $_[0]->jitemid == $entry->jitemid;
        return $orig_logtime->(@_);
    };
    my $orig_zone = \&DateTime::TimeZone::new;
    local *DateTime::TimeZone::new = sub {
        my %p = @_[ 1 .. $#_ ];
        $count{zone}++ unless $p{name} eq 'UTC';
        return $orig_zone->(@_);
    };

    my $page = LJ::S2::EntryPage( $owner, $remote,
        { getargs => {}, ctx => $ctx, r => $r, ljentry => $entry } );
    return ( $page->{comments}, \%count );
}

my $show = sub {
    my $t = shift or return '-';
    return sprintf '%04d-%02d-%02d %02d:%02d:%02d d%d', @$t{qw( year month day hour min sec )},
        $t->{_dayofweek};
};

sub summarise {
    my ($comments) = @_;
    my @lines;
    my $walk;
    $walk = sub {
        my ( $c, $depth ) = @_;
        push @lines, join ' ', ( '  ' x $depth ) . $label{ $c->{talkid} },
            'since=' . $c->{seconds_since_entry},
            'remote=' . $show->( $c->{time_remote} ),
            'poster=' . $show->( $c->{time_poster} ),
            'edit_remote=' . $show->( $c->{edittime_remote} ),
            'edit_poster=' . $show->( $c->{edittime_poster} );
        $walk->( $_, $depth + 1 ) foreach @{ $c->{replies} };
    };
    $walk->( $_, 0 ) foreach @$comments;
    return join( "\n", @lines ) . "\n";
}

# the same times worked out independently with DateTime
sub local_time {
    my ( $epoch, $tz ) = @_;
    return '-' unless $tz && DateTime::TimeZone->is_valid_name($tz);
    my $dt = DateTime->from_epoch( epoch => $epoch, time_zone => $tz );
    return $dt->strftime('%Y-%m-%d %H:%M:%S') . ' d' . ( ( $dt->day_of_week % 7 ) + 1 );
}

sub expected {
    my ($remote_tz) = @_;
    my $want = '';
    foreach my $dtalkid ( sort { $a <=> $b } keys %label ) {
        my ( $i, $name ) = split /:/, $label{$dtalkid};
        my $depth     = $i % 2          ? '  '  : '';
        my $poster_tz = $name eq 'anon' ? undef : $zone{$name};
        my $edit      = $edited{$dtalkid};
        $want .= join ' ', "$depth$label{$dtalkid}",
            'since=' . ( $posted{$dtalkid} - $logtime ),
            'remote=' . local_time( $posted{$dtalkid}, $remote_tz ),
            'poster=' . local_time( $posted{$dtalkid}, $poster_tz ),
            'edit_remote=' . ( $edit ? local_time( $edit, $remote_tz ) : '-' ),
            'edit_poster=' . ( $edit ? local_time( $edit, $poster_tz ) : '-' );
        $want .= "\n";
    }
    return $want;
}

foreach my $case (
    [ 'London viewer',           $london_viewer, 'Europe/London' ],
    [ 'viewer without timezone', $plain_viewer,  undef ],
    [ 'logged out',              undef,          undef ],
    )
{
    my ( $name, $remote, $remote_tz ) = @$case;
    my ( $comments, $count )       = entry_page( $remote, $entry );
    my ( undef,     $quiet_count ) = entry_page( $remote, $quiet );

    is( summarise($comments), expected($remote_tz), "$name: comment times" );
    is( $count->{logtime} - $quiet_count->{logtime},
        1, "$name: comments add one read of the entry time" );

    # the viewer's zone is built once up front; the commenters' four named
    # zones (one invalid) once each
    is( $count->{zone}, ( $remote_tz ? 1 : 0 ) + 4, "$name: each timezone built once" );
}

done_testing();
