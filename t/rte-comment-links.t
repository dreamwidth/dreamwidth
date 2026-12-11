# t/rte-comment-links.t
#
# Converting casual HTML to rich text writes out the links the server would have
# made. It makes none for an OpenID commenter without access to the journal, so
# the comment editor's settings name the journals that give them access.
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

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::RichText;
use LJ::JSON;
use LJ::Talk;
use LJ::Test qw(temp_user temp_comm with_fake_memcache);

with_fake_memcache {
    my $openid = temp_user( journaltype => 'I' );

    my %journals = (
        'a journal that gives access' => temp_user(),
        'a journal that does not'     => temp_user(),
        'a community they belong to'  => temp_comm(),
        'a community they do not'     => temp_comm(),
    );
    $journals{'a journal that gives access'}->add_edge( $openid, trust => { nonotify => 1 } );
    $openid->add_edge( $journals{'a community they belong to'}, member => { nonotify => 1 } );

    my $config = from_json( DW::RichText::comment_config($openid) );
    my %linked = map { $_ => 1 } @{ $config->{linkJournals} || [] };

    # the server's own decision, journal by journal
    foreach my $name ( sort keys %journals ) {
        my $journal = $journals{$name};
        is(
            !!$linked{ $journal->user },
            !LJ::Talk::treat_as_anon( $openid, $journal ),
            "$name: links as the server does"
        );
    }
    is( scalar keys %linked, 2, 'and no others' );

    is( from_json( DW::RichText::comment_config( temp_user() ) )->{linkJournals},
        undef, 'other commenters need no list' );
};

done_testing();
