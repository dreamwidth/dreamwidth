# t/create-password-length.t
#
# Password length errors and form guidance must reflect the active policy.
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

use Test::More;
use HTTP::Request::Common qw(GET);
use Plack::Test;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::CreatePage;

local $LJ::DEFAULT_LANG             = 'en';
local $LJ::DISABLED{password_check} = 0;
local $LJ::PASSWORD_MINLENGTH       = 6;

{
    local $LJ::IS_DEV_SERVER = 0;

    my $domain = LJ::Lang::get_dom('general')->{dmid};
    my %legacy = (
        'widget.createaccount.error.password.toolong' =>
            'Password must not be longer than 30 characters.',
        'widget.createaccount.error.password.tooshort' =>
            'Your password must be at least 6 characters for security reasons.',
    );
    my @legacy_keys = sort keys %legacy;
    my $previous    = LJ::Lang::get_text_multi( 'en', $domain, \@legacy_keys );
    for my $key (@legacy_keys) {
        LJ::Lang::set_text( $domain, 'en', $key, $legacy{$key}, {} )
            or die "Could not seed a legacy password message: $key";
    }

    for my $maximum ( 72, 16 ) {
        local $LJ::PASSWORD_MAXLENGTH = $maximum;
        my $candidate = substr( 'mQ7!pZ2r' x 12, 0, $maximum );
        is( LJ::CreatePage->verify_password( password => $candidate ),
            undef, "configured maximum $maximum is accepted" );
        like(
            LJ::CreatePage->verify_password( password => $candidate . '8' ),
            qr/\blonger than $maximum characters\b/,
            "one character beyond $maximum is rejected with the configured limit"
        );
    }
    like(
        LJ::CreatePage->verify_password( password => 'aB1!' ),
        qr/\bat least 6 characters\b/,
        'short passwords still rejected'
    );
    {
        local $LJ::PASSWORD_MINLENGTH = 12;
        like(
            LJ::CreatePage->verify_password( password => 'mQ7!pZ2rKj3' ),
            qr/\bat least 12 characters\b/,
            'one character below the configured minimum is rejected with that limit'
        );
        is( LJ::CreatePage->verify_password( password => 'mQ7!pZ2rKj3z' ),
            undef, 'password at the configured minimum is accepted' );
    }

    for my $key (@legacy_keys) {
        if ( LJ::Lang::is_missing_string( $previous->{$key} ) ) {
            LJ::Lang::remove_text( $domain, $key );
        }
        else {
            LJ::Lang::set_text( $domain, 'en', $key, $previous->{$key}, {} );
        }
    }
}

like(
    LJ::CreatePage->verify_password( password => '' ),
    qr/\bmust enter a password\b/,
    'blank passwords still rejected'
);
like( LJ::CreatePage->verify_password( password => 'abcd1!' . chr(233) ),
    qr/\bASCII\b/, 'non-ASCII passwords still rejected' );
like(
    LJ::CreatePage->verify_password( password => 'thymicjovial' ),
    qr/\bnon-letter character\b/,
    'letters alone do not satisfy the password policy'
);
is( LJ::CreatePage->verify_password( password => 'thymic jovial' ),
    undef, 'an internal space satisfies the non-letter requirement' );

my $app = do "$ENV{LJHOME}/app.psgi";
die "Failed to load app.psgi: $@" if $@;
die 'app.psgi did not return a code reference' unless ref $app eq 'CODE';

local $LJ::PASSWORD_MINLENGTH = 12;
local $LJ::PASSWORD_MAXLENGTH = 24;
local $LJ::USE_ACCT_CODES     = 0;

for my $path ( '/changepassword', '/create' ) {
    test_psgi $app, sub {
        my $request      = shift;
        my $requirements = qr/\bbetween 12 and 24 characters\b/i;
        my $enabled      = $request->( GET "http://localhost$path" );
        is( $enabled->code, 200, "$path renders with password checking enabled" );
        like( $enabled->content, $requirements, "$path shows the configured length range" );
        like(
            $enabled->content,
            qr/\bspaces are allowed inside\b/i,
            "$path explains that an internal space is allowed"
        );

        local $LJ::DISABLED{password_check} = 1;
        my $disabled = $request->( GET "http://localhost$path" );
        is( $disabled->code, 200, "$path renders with password checking disabled" );
        unlike( $disabled->content, $requirements, "$path hides inactive requirements" );
    };
}

done_testing;
