# t/s2-entrypage-comment-timezones.t
#
# Entry pages show each comment's time in its commenter's timezone. Check that
# LJ::S2::EntryPage fetches those timezones in one memcache request, not one
# request per commenter, and that the times are right for screened, frozen,
# deleted, edited and anonymous comments.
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
use DW::Request::Standard;
use HTTP::Request;
use LJ::S2;
use LJ::Test qw( temp_user );

# memcache must be on so that a timezone is fetched from it, not the database
@LJ::MEMCACHE_SERVERS = ("fake");
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

LJ::load_props('user');
my $tz_propid = LJ::get_prop( user => 'timezone' )->{id};

my %zone = (
    p1     => 'Pacific/Auckland',
    p2     => 'America/New_York',
    p3     => 'Asia/Kolkata',
    p4     => 'Europe/Berlin',
    nozone => undef,
);

my $owner    = temp_user();
my $stranger = temp_user();
my %poster   = map { $_ => temp_user() } keys %zone;
$poster{$_}->set_prop( timezone => $zone{$_} ) foreach grep { $zone{$_} } keys %zone;
my %ulabel = map { $poster{$_}->user => $_ } keys %poster;

my $entry = $owner->t_post_fake_entry( body => 'timezone entry' );
my %label;    # dtalkid -> comment label
my $post = sub {
    my ( $name, $parent, %opts ) = @_;
    my %args = ( subject => "subject $name", body => "body $name", %opts );
    my $c    = $parent ? $parent->t_reply(%args) : $entry->t_enter_comment(%args);
    $label{ $c->dtalkid } = $name;
    return $c;
};

my $c1 = $post->( 'c1', undef, u => $poster{p1} );
$post->( 'c2', undef, u => $poster{p2}, state => 'S' );    # screened
my $c3 = $post->( 'c3', $c1, u => $poster{p3} );           # frozen below
$post->( 'c4', undef );                                    # anonymous
my $c5 = $post->( 'c5', undef, u => $poster{p4} );         # deleted below
$post->( 'c6', $c5,   u => $poster{nozone} );              # keeps c5 as a stub
$post->( 'c7', undef, u => $poster{p4} );
$c1->set_prop( edit_time => $c1->unixtime + 3600 );        # edited an hour later
LJ::Talk::freeze_comments( $owner, 'L', $entry->jitemid, 0, [ $c3->jtalkid ] );
$c5->delete;

my %poster_tz_key = map { 'uprop:' . $_->userid . ":$tz_propid" => 1 } values %poster;

# Returns the page's comments, and the size of each memcache request that asked
# for a commenter's timezone.
sub entry_page {
    my ( $remote, $entry ) = ( $_[0], $_[1] || $entry );
    LJ::start_request();
    DW::Request->reset;
    my $r = DW::Request::Standard->new(
        HTTP::Request->new( GET => 'http://localhost/' . $entry->ditemid . '.html' ) );
    my $ctx = [];
    local $LJ::S2::CURR_CTX = $ctx;

    my @batches;
    no warnings 'redefine';
    my $orig = \&LJ::MemCache::get_multi;
    local *LJ::MemCache::get_multi = sub {
        my $n = grep { $poster_tz_key{ ref $_ ? $_->[1] : $_ } } @_;
        push @batches, $n if $n;
        return $orig->(@_);
    };

    my $page = LJ::S2::EntryPage( $owner, $remote,
        { getargs => {}, ctx => $ctx, r => $r, ljentry => $entry } );
    return ( $page->{comments}, \@batches );
}

# one line per comment: its label, then its posting and edit times in the
# commenter's timezone, as shown on the page
sub summarise {
    my ($comments) = @_;
    my @lines;
    my $time = sub {
        my $t = shift or return '-';
        return sprintf '%04d-%02d-%02d %02d:%02d', @$t{qw( year month day hour min )};
    };
    my $walk;
    $walk = sub {
        my ( $c, $depth ) = @_;
        my $who = $c->{poster} ? $ulabel{ $c->{poster}->{username} } : '-';
        push @lines, join ' ', ( '  ' x $depth ) . $label{ $c->{talkid} }, "poster=$who",
            'time=' . $time->( $c->{time_poster} ), 'edited=' . $time->( $c->{edittime_poster} );
        $walk->( $_, $depth + 1 ) foreach @{ $c->{replies} };
    };
    $walk->( $_, 0 ) foreach @$comments;
    return join( "\n", @lines ) . "\n";
}

# the same times worked out independently from each commenter's timezone
my $local = sub {
    my ( $name, $epoch ) = @_;
    return '-' unless $name && $zone{$name};
    return DateTime->from_epoch( epoch => $epoch, time_zone => $zone{$name} )
        ->strftime('%Y-%m-%d %H:%M');
};
my $c1_time = $local->( p1 => $c1->unixtime );
my $c1_edit = $local->( p1 => $c1->unixtime + 3600 );

my %time_of = map {
    my $c = LJ::Comment->new( $owner, dtalkid => $_ );
    ( $label{$_} => $c->unixtime )
} keys %label;

# the times the page should show; screened c2 is only shown to the owner
sub expected {
    my ($name) = @_;
    my $want = '';
    $want .= "c1 poster=p1 time=$c1_time edited=$c1_edit\n";
    $want .= "  c3 poster=p3 time=" . $local->( p3 => $time_of{c3} ) . " edited=-\n";
    $want .= "c2 poster=p2 time=" . $local->( p2 => $time_of{c2} ) . " edited=-\n"
        if $name eq 'owner';
    $want .= "c4 poster=- time=- edited=-\n";
    $want .= "c5 poster=- time=" . $local->( p4 => $time_of{c5} ) . " edited=-\n";
    $want .= "  c6 poster=nozone time=- edited=-\n";
    $want .= "c7 poster=p4 time=" . $local->( p4 => $time_of{c7} ) . " edited=-\n";
    return $want;
}

# set_prop cached every timezone, so drop them: the first view must load them
# from the database, and that also warms the cache for the views below
LJ::MemCache::delete( [ $_->userid, 'uprop:' . $_->userid . ":$tz_propid" ] )
    foreach values %poster;
is( summarise( ( entry_page($owner) )[0] ), expected('owner'),
    'a cold cache shows the same times' );

foreach my $case (
    [ stranger => $stranger, qw( p1 p3 p4 nozone ) ],
    [ owner    => $owner,    qw( p1 p2 p3 p4 nozone ) ]
    )
{
    my ( $name, $remote, @shown ) = @$case;
    my ( $comments, $batches ) = entry_page($remote);

    is( scalar @$batches, 1, "$name: commenter timezones come from one memcache request" );
    is_deeply( $batches, [ scalar @shown ], "$name: it asks for every shown commenter" );
    is( summarise($comments), expected($name),
        "$name: comment times are in each commenter's timezone" );
}

subtest 'a commenter with no user row' => sub {
    my $e       = $owner->t_post_fake_entry( body => 'missing commenter entry' );
    my $c       = $e->t_enter_comment( u => $poster{p1}, subject => 'gone', body => 'gone' );
    my $missing = LJ::get_dbh('master')->selectrow_array('SELECT MAX(userid) + 1000 FROM user');
    $owner->do( 'UPDATE talk2 SET posterid = ? WHERE journalid = ? AND jtalkid = ?',
        undef, $missing, $owner->userid, $c->jtalkid );
    LJ::MemCache::delete( [ $owner->userid, 'talk2:' . $owner->userid . ':L:' . $e->jitemid ] );
    LJ::Talk::invalidate_talk2row_memcache( $owner->userid, $c->jtalkid );

    my ($comments) = eval { entry_page( $owner, $e ) };
    is( $@,                               '',    'the page builds' );
    is( scalar @{ $comments || [] },      1,     'the comment is shown' );
    is( $comments->[0]{poster}{username}, undef, 'shown as an unknown poster' );
};

subtest 'an undef prop already on the user gets its default, as with preload_props' => sub {
    local $LJ::USERPROP_DEF{timezone} = 'Europe/London';
    LJ::start_request();
    my ( $batched, $single ) = map { temp_user() } 1 .. 2;
    $_->{timezone} = undef foreach $batched, $single;

    LJ::User->preload_props_multi( [$batched], 'timezone' );
    $single->preload_props('timezone');
    is( $batched->{timezone}, 'Europe/London', 'preload_props_multi applies the default' );
    is( $single->{timezone},  'Europe/London', 'like preload_props' );
};

done_testing();
