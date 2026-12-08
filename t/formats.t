# t/formats.t
#
# Test resolution and validation of available text formats. This just tests
# which ones get chosen under which circumstances; the actual display behavior
# of them is handled in the HTML cleaner tests.
#
# Authors:
#      Nick Fagerlund <nick.fagerlund@gmail.com>
#
# Copyright (c) 2017-2019 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use Test::More tests => 35;

BEGIN { require "$ENV{LJHOME}/t/lib/ljtestlib.pl"; }
use DW::Formats;

note("Format ID validation/canonicalization tests");

is( DW::Formats::validate('html_casual1'), 'html_casual1', "Normal validation." );

is( DW::Formats::validate('markdown'),
    'markdown0', "Uses canonical name for legacy markdown format value." );

is( DW::Formats::validate('nuthin'), '',
    "Returns empty string when validating unknown format ID." );

note("HTML select items tests");

my $select = DW::Formats::select_items();
is( $select->{selected}, $DW::Formats::default_format,
    "Without args, default format is selected." );
is(
    scalar @{ $select->{items} },
    scalar @DW::Formats::active_formats,
    "Without args, only active formats are offered."
);

$select = DW::Formats::select_items( preferred => 'invalid' );
is( $select->{selected}, $DW::Formats::default_format,
    "w/ invalid preference, default format is selected." );
is(
    scalar @{ $select->{items} },
    scalar @DW::Formats::active_formats,
    "w/ invalid preference, only active formats are offered."
);

$select = DW::Formats::select_items( preferred => 'html_casual0' );
is( $select->{selected}, $DW::Formats::default_format,
    "w/ obsolete preference, default format is selected." );
is(
    scalar @{ $select->{items} },
    scalar @DW::Formats::active_formats,
    "w/ obsolete preference, only active formats are offered."
);

$select = DW::Formats::select_items( preferred => 'markdown0' );
is( $select->{selected}, 'markdown0', "w/ active preference, preference is selected." );

$select = DW::Formats::select_items( current => 'invalid', preferred => 'markdown0' );
is( $select->{selected}, 'markdown0',
    "w/ invalid current format and active preference, preference is selected." );
is(
    scalar @{ $select->{items} },
    scalar @DW::Formats::active_formats,
    "w/ invalid current format, only active formats are offered."
);

$select = DW::Formats::select_items( current => 'html_casual1', preferred => 'markdown0' );
is( $select->{selected}, 'html_casual1',
    "w/ active current format and active preference, current is selected." );
is(
    scalar @{ $select->{items} },
    scalar @DW::Formats::active_formats,
    "w/ active current format, only active formats are offered."
);

$select = DW::Formats::select_items( current => 'html_casual0', preferred => 'markdown0' );
is( $select->{selected}, 'html_casual0',
    "w/ obsolete current format and active preference, current is selected." );
is(
    scalar @{ $select->{items} },
    1 + scalar @DW::Formats::active_formats,
    "w/ obsolete current format, that obsolete format is added to the list."
);

note("Retired and unavailable formats");

my $values = sub {
    [ map { $_->{value} } @{ $_[0]->{items} } ]
};

$select = DW::Formats::select_items( current => 'rte0' );
is( $select->{selected}, 'rte1', "An entry in the retired rte0 format is edited as rte1." );
ok( !( grep { $_ eq 'rte0' } @{ $values->($select) } ), "rte0 is not offered as a choice." );
is( DW::Formats::edit_format('rte0'), 'rte1', "edit_format maps rte0 to its editor." );
ok( DW::Formats::is_retired('rte0'),  "rte0 is retired." );
ok( !DW::Formats::is_retired('rte1'), "rte1 is not." );
is( DW::Formats::upgrade('rte0'),
    'rte0', "rte0 is not an upgrade path: stored values stay as they are." );

$select = DW::Formats::select_items( preferred => 'rte0' );
is( $select->{selected}, 'rte1', "A stored rte0 entry preference means rte1." );

$select = DW::Formats::select_items( comment => 1 );
ok( ( grep  { $_ eq 'rte1' } @{ $values->($select) } ), "Comments are offered rte1." );
ok( !( grep { $_ eq 'rte0' } @{ $values->($select) } ), "...but not the retired rte0." );

$select = DW::Formats::select_items( comment => 1, preferred => 'rte1' );
is( $select->{selected}, 'rte1', "A comment preference for rte1 is selected." );
$select = DW::Formats::select_items( comment => 1, preferred => 'rte0' );
is( $select->{selected}, $DW::Formats::default_format,
    "A comment preference for rte0 falls back to the default format." );

ok( DW::Formats::is_active( 'rte1', comment => 1 ), "rte1 is an active comment format." );
ok( !DW::Formats::is_active( 'rte0', comment => 1 ), "rte0 is not." );

foreach my $case ( [ rte0 => $DW::Formats::default_format ], [ rte1 => 'rte1' ] ) {
    my ( $current, $same ) = @$case;
    $select =
        DW::Formats::select_items( comment => 1, current => $current, preferred => 'markdown0' );
    is( $select->{selected}, $same,
        "A comment redisplayed with format $current selects $same, which renders it the same." );
    is(
        scalar @{ $values->($select) },
        scalar @DW::Formats::comment_formats,
        "...without adding anything to the comment menu."
    );
}

$select = DW::Formats::select_items( comment => 1, current => 'html_casual0' );
is( $select->{selected}, 'html_casual0', "An obsolete casual comment format is still kept." );

ok( !( grep { /ljlib\.pl$/ } keys %INC ), 'ran without loading ljlib.pl' );
