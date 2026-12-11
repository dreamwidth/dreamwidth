# t/css-fragment-compat.t
#
# The Perl CSS cleaners against the cases the CSS cleaner service's fragment check
# must match (src/css-cleaner/tests/fragment.rs reads the same file).
#
# Authors:
#      Mark Smith <mark@dreamwidth.org>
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

use JSON ();

BEGIN { require "$ENV{LJHOME}/t/lib/ljtestlib.pl"; }

use CSS::Cleaner;
use DW::CSSCleaner;
use LJ::CSS::Cleaner;

my $file = "$ENV{LJHOME}/src/css-cleaner/tests/fixtures/fragment.json";
open my $fh, '<:raw', $file or die "open $file: $!";
my $fixtures = JSON->new->utf8->decode(
    do { local $/; <$fh> }
);
my @cases = ( @{ $fixtures->{cases} }, @{ $fixtures->{unicode_cases} } );
ok( @cases, 'there are cases' );

for my $case (@cases) {
    my $css = defined $case->{css} ? $case->{css} : pack( 'H*', $case->{css_hex} );

    if ( ( $case->{input} // 'bytes' ) eq 'characters' ) {
        utf8::upgrade($css);
    }
    else {
        utf8::downgrade($css);
    }

    for my $variant ( [ lj => 'LJ::CSS::Cleaner' ], [ plain => 'CSS::Cleaner' ] ) {
        my ( $compat, $class ) = @$variant;
        my $name     = "$case->{name} ($compat)";
        my $expected = $compat eq 'plain' && $case->{plain} ? $case->{plain} : $case;

        my $clean = eval {

            # Perl also warns about the overflow in a case which makes it die
            local $SIG{__WARN__} = $case->{no_result} ? sub { } : $SIG{__WARN__};
            $class->new->clean($css);
        };
        if ( $case->{no_result} ) {
            like( $@, qr/code point/, "$name: the cleaner dies" );
            next;
        }

        my $tags = DW::CSSCleaner::_perl_tags( $css, $clean );
        if ( my $reason = $expected->{reason} ) {
            is( $clean, $expected->{diagnostic}, "$name: rejected" );
            is_deeply(
                $tags,
                [ 'perl_result:reject', "perl_reject_reason:$reason" ],
                "$name: reason"
            );
        }
        else {
            is( $clean, $css, "$name: accepted as written" );
        }
    }
}

done_testing;
