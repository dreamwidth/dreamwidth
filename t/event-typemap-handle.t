#!/usr/bin/perl
#
# t/event-typemap-handle.t
#
# LJ::Event and LJ::NotificationMethod map their classes to type ids through
# a typemap. Check that they keep their typemap rather than asking
# LJ::Typemap for it on every lookup, and that the lookups still agree with
# the typemap.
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

use Test::More;
BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user);
use LJ::Event;
use LJ::Event::Birthday;
use LJ::NotificationMethod;
use LJ::NotificationMethod::Email;

# count requests for a typemap object (new is an alias of instance)
my $asked = 0;
{
    no warnings 'redefine';
    my $instance = \&LJ::Typemap::instance;
    *LJ::Typemap::instance = *LJ::Typemap::new = sub { $asked++; goto &$instance };
}

sub asks {
    my ($code) = @_;
    $asked = 0;
    my @ret = $code->();
    return ( $asked, @ret );
}

my $u   = temp_user();
my $evt = LJ::Event::Birthday->new($u);
my $etm = LJ::Typemap->new( table => 'eventtypelist', classfield => 'class', idfield => 'etypeid' );
my $ntm =
    LJ::Typemap->new( table => 'notifytypelist', classfield => 'class', idfield => 'ntypeid' );

# the first lookup in each module may fetch the typemap
$evt->class;
LJ::NotificationMethod::Email->ntypeid;

my $etypeid = $etm->class_to_typeid('LJ::Event::Birthday');
is_deeply(
    [ asks( sub { $evt->class } ) ],
    [ 0, 'LJ::Event::Birthday' ],
    '$evt->class asks for no typemap'
);
is_deeply( [ asks( sub { $evt->etypeid } ) ], [ 0, $etypeid ], '$evt->etypeid asks for none' );
is_deeply(
    [ asks( sub { LJ::Event->class($etypeid) } ) ],
    [ 0, 'LJ::Event::Birthday' ],
    'LJ::Event->class($id) asks for none'
);
is( LJ::Event::Birthday->typemap, $etm, 'the event typemap is the shared typemap' );

my $ntypeid = $ntm->class_to_typeid('LJ::NotificationMethod::Email');
is_deeply(
    [ asks( sub { LJ::NotificationMethod::Email->new($u)->ntypeid } ) ],
    [ 0, $ntypeid ],
    'NotificationMethod ntypeid asks for no typemap'
);
is_deeply(
    [ asks( sub { LJ::NotificationMethod->class($ntypeid) } ) ],
    [ 0, 'LJ::NotificationMethod::Email' ],
    'NotificationMethod class asks for none'
);
is( LJ::NotificationMethod::Email->typemap, $ntm,
    'the notification typemap is the shared typemap' );

done_testing;
