# t/embed-mastodon-height.t
#
# Check the height contract of Mastodon frames in displayed entries.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use LJ::CleanHTML;
use LJ::EmbedModule;
use LJ::Talk;
use LJ::Test qw( temp_user );
use LJ::Web;

my $u   = temp_user();
my $src = 'https://blorbo.social/@azurelunatic/109485527427943661/embed';

sub display {
    my ( $post, $opts ) = @_;
    LJ::EmbedModule->parse_module_embed( $u, \$post );
    LJ::CleanHTML::clean_event( \$post, $opts );
    LJ::EmbedModule->expand_entry( $u, \$post );
    return $post;
}

my $cut = qq{<lj-cut><iframe src="$src" width="400"></iframe></lj-cut>};
for my $siteskin ( 0, 1 ) {
    local @LJ::NEEDED_RES;
    local %LJ::NEEDED_RES;
    local $LJ::ACTIVE_RES_GROUP;
    my $skin = $siteskin ? 'site' : 'journal';

    LJ::Talk::init_s2journal_js( lastn => 1, siteskin => $siteskin );
    my $preview = display( $cut, { cuturl => '/123.html', journal => $u->{user}, ditemid => 123 } );
    like( $preview, qr/class="cuttag"/, "$skin skin offers inline expansion" );
    unlike( $preview, qr/<iframe/, "$skin skin has no visible embed to load the script" );

    for my $group (qw( foundation jquery )) {
        LJ::set_active_resource_group($group);
        my $scripts = LJ::res_includes_body();
        like( $scripts, qr/jquery\.cuttag-ajax\.js/, "$skin $group loads the cut expander" );
        like( $scripts, qr/embedded-post\.js/, "$skin $group can resize the first post in a cut" );
    }
}

my $expanded = display( $cut, { cut_retrieve => 1 } );
like( $expanded, qr/<iframe [^>]*data-auto-height="800"/, 'the cut reveals a resizable post' );

my $stock = display( qq{<iframe src="$src" width="400"></iframe>}
        . q{<script src="https://blorbo.social/embed.js"></script>} );
like( $stock, qr/<iframe [^>]*data-auto-height="800"/, 'request post height up to the frame cap' );
like( $stock, qr/height="400"/, 'keep a fallback until the post reports its height' );
unlike( $stock, qr/embed\.js/, 'do not load the external script' );

my $sized = display(qq{<iframe src="$src" width="400" height="625"></iframe>});
like( $sized, qr/height="625"/, 'use an author-supplied height' );
unlike( $sized, qr/data-auto-height/, 'do not resize an explicitly sized post' );

my $group =
    display(qq{<site-embed><iframe src="$src"></iframe><iframe src="$src"></iframe></site-embed>});
unlike( $group, qr/data-auto-height/, 'one post cannot determine the height of a group' );

my $video = display(q{<iframe src="https://archive.org/embed/example"></iframe>});
like( $video, qr/height="400"/, 'video keeps the normal fallback' );
unlike( $video, qr/data-auto-height/, 'do not resize video frames as posts' );

done_testing();
