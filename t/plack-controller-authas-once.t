# t/plack-controller-authas-once.t
#
# DW::Controller's authas option builds the account switcher twice (the
# legacy and the Foundation markup), and /tools/memadd builds a third. Check
# that the list of accounts is loaded from reluser once per page, and that the
# switchers offer the same accounts in the same order as before, including
# administered communities and suspended ones.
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
use HTTP::Request::Common;
use Plack::Test;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Session;
use LJ::Test qw( temp_user temp_comm );

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

# count the reluser queries that load the accounts a user can switch to
my $authas_queries = 0;
{
    no warnings 'redefine';
    my $orig = \&DBI::db::selectcol_arrayref;
    *DBI::db::selectcol_arrayref = sub {
        my ( $dbh, $sql, $attr, @bind ) = @_;
        $authas_queries++
            if $sql =~ /SELECT userid FROM reluser WHERE targetid=\? AND type=\?/
            && ( $bind[1] // '' ) eq 'A';
        return $orig->(@_);
    };
}

my $u = temp_user();
$u->update_self( { status => 'A' } );

my @comms = map { temp_comm() } 1 .. 3;
LJ::set_rel( $_, $u, 'A' ) foreach @comms;
my $suspended = $comms[1];
$suspended->set_suspended( $u, 'authas test' );

my @visible = ( $u->user, sort map { $_->user } grep { $_ != $suspended } @comms );
my @all     = ( $u->user, sort map { $_->user } @comms );

my $entry = $u->t_post_fake_entry( body => 'memadd entry' );

my $session = LJ::Session->create( $u, nolog => 1 );
my $cookie =
      'ljmastersession='
    . $session->master_cookie_string
    . '; ljloggedin='
    . $session->loggedin_cookie_string;

my @pages = (
    {
        path     => '/manage/index',
        queries  => 1,
        accounts => \@visible,
    },
    {
        path     => '/manage/index?authas=' . $comms[2]->user,
        queries  => 1,
        accounts => \@visible,
        selected => $comms[2]->user,
    },
    {
        path     => '/comments/recent',
        queries  => 1,
        accounts => \@visible,
    },
    {
        path     => '/accountstatus',
        queries  => 1,
        accounts => \@all,
    },
    {
        path     => '/tools/memadd?journal=' . $u->user . '&itemid=' . $entry->ditemid,
        queries  => 1,
        accounts => \@visible,
    },
);

# the account switcher menus on a page; LJ::html_select writes the
# attributes in hash order, so sort them
sub switchers {
    my ($content) = @_;
    my @selects = $content =~ m{(<select[^>]*name=["']authas["'].*?</select>)}gs;
    s{^<select ([^>]*)>}{'<select ' . join( ' ', sort $1 =~ /(\w+="[^"]*")/g ) . '>'}e
        foreach @selects;
    return @selects;
}

sub options {
    my ($select) = @_;
    return [ $select =~ m{<option[^>]*value=["']([^"']*)["']}g ];
}

sub selected {
    my ($select) = @_;
    my @sel = grep { /\bselected\b/ } $select =~ m{(<option[^>]*>)}g;
    return [ map { /value=["']([^"']*)["']/ ? $1 : () } @sel ];
}

# returns the switcher markup of each page, after checking counts and options
sub check_pages {
    my ($mode) = @_;
    my %markup;

    test_psgi $app, sub {
        my $send = shift;
        foreach my $page (@pages) {
            LJ::start_request();
            $authas_queries = 0;
            my $req = GET "http://localhost$page->{path}";
            $req->header( Cookie => $cookie );
            my $res = $send->($req);
            is( $res->code, 200, "$mode: $page->{path} renders" );

            my @selects = switchers( $res->content );
            ok( scalar @selects, "$mode: $page->{path} shows an account switcher" );
            is_deeply( options($_), $page->{accounts},
                "$mode: $page->{path} switcher offers the same accounts in order" )
                foreach @selects;
            my $selected = $page->{selected} // $u->user;
            is_deeply( selected($_), [$selected],
                "$mode: $page->{path} switcher selects $selected" )
                foreach @selects;

            is( $authas_queries, $page->{queries},
                "$mode: $page->{path} loads the account list $page->{queries} time(s)" )
                if $mode eq 'branch';
            note "$mode: $page->{path} account list queries: $authas_queries";

            $markup{ $page->{path} } = join "\n", @selects;
        }
    };

    return \%markup;
}

my $branch = check_pages('branch');

# Run the same pages with the controller code from main, if it is available,
# and check that the switcher markup is byte-identical.
SKIP: {
    my $main_dir = $ENV{DW_MAIN_CONTROLLER_DIR};
    skip 'set DW_MAIN_CONTROLLER_DIR to compare with main', 1 unless $main_dir;

    {
        no warnings 'redefine';
        do "$main_dir/Controller.pm"          or die $@ || $!;
        do "$main_dir/Controller/Memories.pm" or die $@ || $!;

        # the other pages imported controller() from the branch code
        *DW::Controller::Manage::Index::controller = \&DW::Controller::controller;
        *DW::Controller::Settings::controller      = \&DW::Controller::controller;
        *DW::Controller::Comments::controller      = \&DW::Controller::controller;
    }
    my $main = check_pages('main');
    is_deeply( $branch, $main, 'switcher markup is identical to main' );
}

done_testing;
