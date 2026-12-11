# t/s2-entrypage-tag-map-once.t
#
# Test that the entry page loads an entry's tags once, and still shows them
# in its OpenGraph tags and its tag list.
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

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user with_fake_memcache);
use LJ::S2;
use DW::Request::Standard;
use HTTP::Request;

local $LJ::DISABLED{tags} = 0;

# count tag loads
my $loads = 0;
{
    no warnings 'redefine';
    my $orig = \&LJ::Tags::get_logtagsmulti;
    *LJ::Tags::get_logtagsmulti = sub { $loads++; goto &$orig };
}

sub set_tags {
    my ( $u, $entry, @tags ) = @_;
    LJ::Tags::update_logtags( $u, $entry->jitemid,
        { set_string => join( ', ', @tags ), remote => $u } )
        or die 'update_logtags failed';
}

with_fake_memcache {
    my $u       = temp_user();
    my $trusted = temp_user();
    $u->add_edge( $trusted, trust => { nonotify => 1 } );

    my $public = $u->t_post_fake_entry( subject => 'Public entry' );
    my $locked = $u->t_post_fake_entry( subject => 'Locked entry', security => 'friends' );
    set_tags( $u, $public, 'alpha', 'beta' );
    set_tags( $u, $locked, 'gamma', 'secret' );

    # Build page data with the real entry code, leaving out the S2 page shell
    # and links.  The public entry's tags appear in its OpenGraph tags and in
    # its tag list; the locked entry has only the tag list.
    my $page = sub {
        my ( $entry, $remote ) = @_;
        LJ::start_request();
        DW::Request::Standard->new( HTTP::Request->new( GET => 'http://localhost/' ) );
        LJ::set_remote($remote);

        no warnings 'redefine';
        local *LJ::S2::Page      = sub { return { base_url => 'https://journal.example' } };
        local *LJ::S2::Image_std = sub { return {} };
        local *LJ::Talk::init_s2journal_js      = sub { };
        local *S2::get_property_value           = sub { return '' };
        local *S2::Builtin::LJ::Entry__get_link = sub { return {} };
        use warnings 'redefine';

        $loads = 0;
        my $p = LJ::S2::EntryPage(
            $u, $remote,
            {
                getargs    => {},
                ctx        => {},
                r          => DW::Request->get,
                saycharset => 'utf-8',
                ljentry    => LJ::Entry->new( $u, jitemid => $entry->jitemid ),
            }
        );
        my $og = [
            sort(
                ( $p && $p->{head_content} // '' ) =~ /property="article:tag" content="([^"]*)"/g )
        ];
        my $s2entry = $p && $p->{entry};
        my $tags    = $s2entry ? [ map { $_->{name} } @{ $s2entry->{tags} } ] : undef;
        return ( $og, $tags, $loads );
    };

    for my $case (
        [ 'public entry, logged-out viewer', $public, undef, [qw(alpha beta)], [qw(alpha beta)] ],
        [ 'public entry, trusted viewer', $public, $trusted, [qw(alpha beta)], [qw(alpha beta)] ],
        [ 'locked entry, trusted viewer', $locked, $trusted, [], [qw(gamma secret)] ],
        [ 'locked entry, logged-out viewer', $locked, undef, [], undef ],
        )
    {
        my ( $what, $entry, $remote, $want_og, $want_tags ) = @$case;
        my ( $og, $tags, $loads ) = $page->( $entry, $remote );
        is_deeply( $og,   $want_og,   "$what: OpenGraph tags" );
        is_deeply( $tags, $want_tags, "$what: tag list" );
        is( $loads, 1, "$what: tags loaded once" ) if $want_tags;
    }
};

done_testing;
