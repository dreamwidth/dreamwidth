# t/tag-nav.t
#
# Exercise tag navigation with the keyboard in Chrome.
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

plan skip_all => 'Install the browser test dependencies with bin/dev/screenshot'
    unless -x '/usr/bin/google-chrome-stable'
    && -d '/opt/dw-screenshot/node_modules/puppeteer-core';

is( system( 'node', "$ENV{LJHOME}/t/browser/tag-nav.js" ), 0, 'keyboard tag navigation' );

done_testing;
