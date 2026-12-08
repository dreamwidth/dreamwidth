#!/usr/bin/perl
#
# t/plack-entry-syntax.t
#
# The entry forms' "Enable HTML syntax highlighting" preference: who can change
# it, that both layouts show it, and how its panel appears in saved layouts.
#
# Authors:
#     Mark Smith <mark@qq.is>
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
use HTML::Form;
use HTTP::Request::Common;
use Plack::Test;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::JSON;
use LJ::Session;
use LJ::Test qw(temp_user);

plan skip_all => 'Entry integration requires a development server' unless $LJ::IS_DEV_SERVER;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

sub account {
    my $u = temp_user();
    $u->update_self( { status => 'A' } );
    my $session = LJ::Session->create( $u, nolog => 1 );
    my $cookie =
          'ljmastersession='
        . $session->master_cookie_string
        . '; ljloggedin='
        . $session->loggedin_cookie_string;
    return ( $u, $cookie );
}

sub stored { return LJ::load_userid( $_[0]->id, 1 )->entryform_syntax_highlight }

my ( $owner, $cookie )       = account();
my ( $other, $other_cookie ) = account();
local $LJ::_T_UNIQCOOKIE_CURRENT_UNIQ = 'entrySyntax';

test_psgi $app, sub {
    my $send    = shift;
    my $request = sub {
        my ( $req, $as ) = @_;
        $req->header( Cookie => $as // $cookie ) unless defined $as && $as eq '';
        return $send->($req);
    };

    # the entry form's token, and whether its checkbox is ticked
    my $form_page = sub {
        my ( $mode, $as ) = @_;
        my $res = $request->( GET("/entry/new?mode=$mode"), $as );
        my ($input) = $res->content =~ /(<input\b[^>]*\bid="js-syntax-highlight"[^>]*>)/;
        my ($form) =
            grep { ( $_->attr('id') // '' ) eq 'js-post-entry' }
            HTML::Form->parse( $res->content, 'http://localhost/entry/new' );
        return {
            offered => defined $input,
            checked => ( $input // '' ) =~ /\bchecked\b/ ? 1 : 0,
            auth    => $form && $form->value('lj_form_auth'),
        };
    };

    # returns the value the endpoint says it stored, if any
    my $save = sub {
        my ( $fields, $as ) = @_;
        my $res = $request->( POST( '/__rpc_entryformsyntax', $fields ), $as );
        isnt( $res->code, 500, 'the endpoint does not blow up' );
        my $data = eval { from_json( $res->content ) };
        return ref $data eq 'HASH' ? $data->{enabled} : undef;
    };

    subtest 'highlighting is off until chosen' => sub {
        is( stored($owner), 0, 'a new account has it off' );
        for my $mode (qw( simple advanced )) {
            my $page = $form_page->($mode);
            ok( $page->{offered},  "the $mode form has the checkbox" );
            ok( !$page->{checked}, 'unticked' );
        }
        ok( !$form_page->( 'advanced', '' )->{checked}, 'unticked when logged out' );
    };

    subtest 'only an explicit choice with the poster\'s own form token is stored' => sub {
        my $auth       = $form_page->('simple')->{auth};
        my $other_auth = $form_page->( 'simple', $other_cookie )->{auth};
        ok( $auth && $other_auth, 'both accounts have a form token' );

        is( $save->( [ enabled => 1 ] ), undef, 'no token' );
        is( $save->( [ enabled => 1, lj_form_auth => 'nonsense' ] ),  undef, 'a bad token' );
        is( $save->( [ enabled => 1, lj_form_auth => $other_auth ] ), undef, 'another\'s token' );
        is( $save->( [ enabled => 1, lj_form_auth => $auth ], '' ), undef, 'logged out' );
        is( $save->( [ lj_form_auth => $auth ] ), undef, 'no value' );
        for my $value ( '', 'true', '2', "1\n", 'on' ) {
            is( $save->( [ enabled => $value, lj_form_auth => $auth ] ), undef, 'not 0 or 1' );
        }
        $request->( GET "/__rpc_entryformsyntax?enabled=1&lj_form_auth=$auth" );
        is( stored($owner), 0, 'none of those, nor a GET, stored anything' );

        is( $save->( [ enabled => 1, lj_form_auth => $auth, user => $other->user ] ),
            1, 'a valid request is accepted' );
        is( stored($owner), 1, 'for the logged-in account' );
        is( stored($other), 0, 'and nobody else\'s' );

        is( $form_page->('simple')->{checked},   1, 'the simple form shows it on' );
        is( $form_page->('advanced')->{checked}, 1, 'and so does the advanced form' );
        is( $form_page->( 'advanced', $other_cookie )->{checked}, 0, 'but not for others' );

        is( $save->( [ enabled => 1, lj_form_auth => $auth ] ), 1, 'saving it again succeeds' );

        $save->( [ enabled => 0 ] );
        is( stored($owner), 1, 'turning it off needs the token too' );
        is( $save->( [ enabled => 0, lj_form_auth => $auth ] ), 0, 'turned off' );
        is( stored($owner),                    0, 'and stored' );
        is( $form_page->('simple')->{checked}, 0, 'the form shows it off' );
    };
};

subtest 'the panel shows in saved layouts until hidden on purpose' => sub {
    my $load = sub {
        LJ::start_request();    # drop the user objects the pages above cached
        return LJ::load_userid( $owner->id, 1 )->entryform_panels;
    };
    my $count = sub {
        scalar grep { $_ eq 'syntax' } map { @$_ } @{ $_[0]->{order} };
    };
    my $save_layout = sub {
        my (%args) = @_;
        $owner->entryform_panels(
            {
                order     => $args{order},
                show      => { tags => 1, currents => 0, slug => 0, %{ $args{show} || {} } },
                collapsed => { tags => 1 },
            }
        );
    };
    my $others_intact = sub {
        my ($panels) = @_;
        is_deeply(
            [ @{ $panels->{show} }{qw( tags currents slug )} ],
            [ 1, 0, 0 ],
            'other panels keep their visibility'
        );
        is_deeply( $panels->{collapsed}, { tags => 1 }, 'and stay collapsed or not' );
    };

    $save_layout->( order => [ ['tags'], ['currents'], ['slug'] ] );
    my $panels = $load->();
    is( $panels->{show}{syntax}, 1, 'a layout from before the panel gets it shown' );
    is( $count->($panels),       1, 'once' );
    $others_intact->($panels);

    $save_layout->( order => [ [ 'tags', 'syntax' ], ['currents'], ['slug'] ] );
    $panels = $load->();
    is( $panels->{show}{syntax}, 1,        'also when the order already names it' );
    is( $count->($panels),       1,        'still once' );
    is( $panels->{order}[0][1],  'syntax', 'where it was' );

    $save_layout->(
        order => [ [ 'tags', 'syntax' ], ['currents'], ['slug'] ],
        show  => { syntax => 0 },
    );
    $panels = $load->();
    is( $panels->{show}{syntax}, 0, 'a hidden panel stays hidden' );
    $others_intact->($panels);

    $owner->set_prop( entryform_panels => undef );
};

done_testing();
