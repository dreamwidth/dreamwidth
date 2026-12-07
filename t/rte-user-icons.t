# t/rte-user-icons.t
#
# The rich text editor's user-chip icons: building them must not look up any
# external account, and drawing them must not fetch anything from another site.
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
use DW::RichText;
use LJ::Test;

# Record what would be sent to the background workers.
{

    package CapturingGearman;
    sub new { return bless { jobs => [] }, shift }

    sub dispatch_background {
        my ( $self, $function ) = @_;
        push @{ $self->{jobs} }, $function;
        return 1;
    }
}

my $gearman = CapturingGearman->new;

with_fake_memcache {
    no warnings 'redefine';
    local *LJ::gearman_client = sub { return $gearman };

    # what a reply form builds, and what its editor then asks for
    ok( DW::RichText::comment_config(undef),   "built the comment editor's config" );
    ok( DW::RichText::comment_resources('en'), "and its resources" );

    # An account lookup leaves a cache entry behind, found or not.
    my @looked_up = grep {
        defined LJ::MemCache::get(
            "ext_userinfo:" . DW::External::Site->get_site( site => $_ )->{siteid} . ":example" )
    } qw( livejournal.com dreamwidth.org insanejournal.com deadjournal.com lj.rossia.org );
    is_deeply( \@looked_up,      [], "no external account was looked up" );
    is_deeply( $gearman->{jobs}, [], "no job was queued" );
};

my $icons = DW::RichText::user_icons();
my @all   = ( values %{ $icons->{local} }, values %{ $icons->{sites} }, $icons->{fallback} );
my @bad   = grep {
    my ($file) = $_->{url} =~ m!^\Q$LJ::IMGPREFIX\E/(.+)$!;
    !( $file && -f "$LJ::HTDOCS/img/$file" );
} @all;
is_deeply( [ map { $_->{url} } @bad ], [], "every icon is an image this site serves" );
ok( $icons->{sites}{lj} && $icons->{sites}{'twitter.com'}, "aliases have icons too" );
my @generic = sort grep { $icons->{sites}{$_} == $icons->{fallback} } keys %{ $icons->{sites} };
is_deeply( \@generic, [], "every external site has its own badge" );

done_testing();
