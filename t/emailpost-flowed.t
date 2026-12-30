# t/emailpost-flowed.t
#
# Test soft line breaks in flowed email posts.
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

use Test::More tests => 2;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use DW::EmailPost::Base;
use MIME::Entity;

for my $delsp (qw(yes no)) {
    my $mime = MIME::Entity->build(
        Type    => 'text/plain',
        Subject => 'Trip report',
        Data    => "Sun \r\nrise\r\nSea \nbreeze",
    );
    $mime->head->mime_attr( 'content-type.format' => 'flowed' );
    $mime->head->mime_attr( 'content-type.delsp'  => $delsp );

    my $post = DW::EmailPost::Base->new($mime);
    $post->_extract_text;
    $post->cleanup_body_final;

    my $expected = $delsp eq 'yes' ? "Sunrise\r\nSeabreeze" : "Sun rise\r\nSea breeze";
    is( $post->{body}, $expected, "only soft CRLF and LF breaks unfold with delsp=$delsp" );
}
