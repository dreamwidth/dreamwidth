# t/external-sites-badges.t
#
# Every external site's badge is an image this site serves, so showing a user
# from another site fetches nothing from that site.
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

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::External::Site;
use DW::External::User;

my %seen;
foreach my $domain ( sort( DW::External::Site->get_domains ) ) {
    my $site = DW::External::Site->get_site( site => $domain );
    next unless $site && !$seen{ ref $site }++;

    # a valid name differs between sites: plain, or a handle like a domain
    my ($user) = grep { $_ }
        map { DW::External::User->new( site => $domain, user => $_ ) }
        qw( example example.bsky.social );
    next unless ok( $user, "made a user on $domain" );
    my $badge = $site->badge_image($user);
    my ($file) = ( $badge->{url} // '' ) =~ m!^\Q$LJ::IMGPREFIX\E/(.+)$!;
    ok( $file && -f "$LJ::HTDOCS/img/$file", ref($site) . " badge is a local image" )
        or diag "badge: $badge->{url}";
}

ok( scalar keys %seen, "checked the registered sites" );

done_testing();
