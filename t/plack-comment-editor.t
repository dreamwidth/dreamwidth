# t/plack-comment-editor.t
#
# The endpoint a comment form's rich text editor fetches its labels and icons
# from. Comment forms are on journals, and open to logged-out visitors.
#
# Authors:
#      Mark Smith <mark@qq.is>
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
use HTTP::Request::Common;
use Plack::Test;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::JSON;

my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

test_psgi $app, sub {
    my $cb = shift;

    # an unknown language gets the site's own
    foreach my $path (
        "/__rpc_comment_editor?lang=en",
        "/~system/__rpc_comment_editor?lang=en",
        "/__rpc_comment_editor?lang=nonsense",
        )
    {
        my $res = $cb->( GET "http://localhost$path" );
        is( $res->code, 200, "$path: served to a logged-out visitor" );
        like( $res->header('Cache-Control'), qr/max-age=\d+/, "$path: may be cached" );

        my $data = eval { from_json( $res->decoded_content ) } || {};
        like( $data->{strings}{bold},       qr/bold/i,      "$path: has the labels" );
        like( $data->{strings}{pollPosted}, qr/\[\[id\]\]/, "$path: leaves the variable" );
        ok( $data->{icons}{local}{P}{url}, "$path: has the icons" );
    }
};

done_testing();
