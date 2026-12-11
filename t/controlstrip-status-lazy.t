# t/controlstrip-status-lazy.t
#
# Test that the navigation strip resolves only the status text it shows.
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

use DW::AccountSwitcher;
use DW::Request::Standard;
use DW::Template;
use HTTP::Request;
use LJ::Community;
use LJ::Lang;
use LJ::Session;
use LJ::Test qw( temp_user temp_comm temp_feed );
use LJ::Web;
use LJ::Widget::Search;

# Each control strip call records the status text it chose and how many
# status strings it looked up.
my $status_lookups = 0;
my $orig_ml        = \&LJ::Lang::ml;

no warnings qw( redefine once );
local *DW::AccountSwitcher::accounts = sub { return () };
local *LJ::Widget::Search::render    = sub { return '' };
local *DW::Template::template_string = sub {
    my ( $class, $file, $vars ) = @_;
    die "Unexpected template: $file" unless $file eq 'journal/controlstrip.tt';
    return $vars->{statustext};
};
local *LJ::Lang::ml = sub {
    $status_lookups++ if defined $_[0] && $_[0] =~ /^web\.controlstrip\.status\./;
    return $orig_ml->(@_);
};
use warnings qw( redefine once );

local $LJ::DISABLED{esn}           = 1;
local $LJ::DISABLED{control_strip} = 0;

sub strip_status {
    my ( $remote, $journal, $view ) = @_;
    LJ::start_request();
    DW::Request->reset;
    my $request = HTTP::Request->new( GET => 'http://www.example.test/' );
    $request->header( Host => 'www.example.test' );
    DW::Request::Standard->new($request);
    LJ::Session->create( $remote, nolog => 1, defer_login => 1 )
        or die "Cannot create test session"
        if $remote && !$remote->session;
    LJ::set_remote($remote);

    local $LJ::ACTIVE_JOURNAL = $journal;
    $status_lookups = 0;
    my $status = LJ::control_strip( user => $journal->user, view => $view );
    return ( $status, $status_lookups );
}

sub expected_status {
    my ( $code, $journal ) = @_;
    return $orig_ml->("web.controlstrip.status.$code") if $code =~ /^your/;
    return $orig_ml->( "web.controlstrip.status.$code", { user => $journal->ljuser_display } );
}

sub check_status {
    my ( $remote, $journal, $view, $code, $name ) = @_;
    my $want = expected_status( $code, $journal );
    my ( $got, $lookups ) = strip_status( $remote, $journal, $view );
    is( $got,     $want, "$name: status text" );
    is( $lookups, 1,     "$name: one status string looked up" );
}

my $viewer = temp_user();
my $owner  = temp_user();

check_status( $owner, $owner, 'recent',  'yourjournal',     'own journal' );
check_status( $owner, $owner, 'read',    'yourreadingpage', 'own reading page' );
check_status( $owner, $owner, 'network', 'yournetworkpage', 'own network page' );

check_status( $viewer, $owner, 'recent',  'personal',            'stranger journal' );
check_status( $viewer, $owner, 'read',    'personalreadingpage', 'stranger reading page' );
check_status( $viewer, $owner, 'network', 'personalnetworkpage', 'stranger network page' );

# trust, trusted by, watch, watched by => status code
my %relationship = (
    '1000' => 'trusted',
    '0100' => 'trustedby',
    '0010' => 'watched',
    '0001' => 'watchedby',
    '1100' => 'mutualtrust',
    '0011' => 'mutualwatch',
    '1010' => 'trust_watch',
    '1001' => 'trust_watchedby',
    '0110' => 'trustedby_watch',
    '0101' => 'trustedby_watchedby',
    '1110' => 'mutualtrust_watch',
    '1101' => 'mutualtrust_watchedby',
    '1011' => 'trust_mutualwatch',
    '0111' => 'trustedby_mutualwatch',
    '1111' => 'mutualtrust_mutualwatch',
);

foreach my $bits ( sort keys %relationship ) {
    my $other = temp_user();
    my ( $trust, $trusted_by, $watch, $watched_by ) = split //, $bits;
    $viewer->add_edge( $other, trust => { nonotify => 1 } ) if $trust;
    $other->add_edge( $viewer, trust => { nonotify => 1 } ) if $trusted_by;
    $viewer->add_edge( $other, watch => { nonotify => 1 } ) if $watch;
    $other->add_edge( $viewer, watch => { nonotify => 1 } ) if $watched_by;
    check_status( $viewer, $other, 'recent', $relationship{$bits}, "relationship $bits" );
}

my $admin = temp_user();
my $comm  = temp_comm();
LJ::set_rel( $comm, $admin, 'A' );
LJ::start_request();
$comm->set_comm_settings( $admin, { membership => 'open', postlevel => 'members' } );
check_status( $admin, $comm, 'recent', 'maintainer', 'community maintainer' );

my $member = temp_user();
$member->join_community( $comm, 0, 0 );
check_status( $member, $comm, 'recent', 'member', 'community member' );
$member->add_edge( $comm, watch => { nonotify => 1 } );
check_status( $member, $comm, 'recent', 'memberwatcher', 'community member and watcher' );

my $watcher = temp_user();
$watcher->add_edge( $comm, watch => { nonotify => 1 } );
check_status( $watcher, $comm, 'recent', 'watcher',   'community watcher' );
check_status( $viewer,  $comm, 'recent', 'community', 'community visitor' );

my $feed = temp_feed();
check_status( $viewer, $feed, 'recent', 'syn', 'feed visitor' );

my $news = temp_user( journaltype => 'N' );
check_status( $viewer, $news, 'recent', 'other', 'other journal type' );

check_status( undef, $owner, 'recent',  'personal',            'logged out journal' );
check_status( undef, $owner, 'read',    'personalreadingpage', 'logged out reading page' );
check_status( undef, $owner, 'network', 'personalnetworkpage', 'logged out network page' );
check_status( undef, $comm,  'recent',  'community',           'logged out community' );
check_status( undef, $feed,  'recent',  'syn',                 'logged out feed' );
check_status( undef, $news,  'recent',  'other',               'logged out other journal type' );

done_testing();
