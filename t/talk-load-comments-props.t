# t/talk-load-comments-props.t
#
# Check that LJ::Talk::load_comments fetches comment properties once per call,
# and that the comment data it returns is unchanged for screened, frozen,
# deleted and anonymous comments.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Comment;
use LJ::Talk;
use LJ::Test qw( temp_user );

# memcache must be on so that the property fetch hook below is reached
@LJ::MEMCACHE_SERVERS = ("fake");
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

my $journal  = temp_user();
my $stranger = temp_user();
my %poster   = map { $_ => temp_user() } qw( p1 p2 p3 p4 susp );
my %ulabel   = map { $poster{$_}->userid => $_ } keys %poster;
$ulabel{ $journal->userid } = 'owner';

my $entry   = $journal->t_post_fake_entry;
my $jitemid = $entry->jitemid;

my %label;    # jtalkid -> comment label
my $post = sub {
    my ( $name, $parent, %opts ) = @_;
    my %args = ( subject => "subject $name", body => "body $name", %opts );
    my $c    = $parent ? $parent->t_reply(%args) : $entry->t_enter_comment(%args);
    $label{ $c->jtalkid } = $name;
    return $c;
};

my $c1 = $post->( 'c1', undef, u => $poster{p1} );
my $c2 = $post->( 'c2', undef, u => $poster{p2}, state => 'S' );    # screened
my $c3 = $post->( 'c3', $c1,   u => $poster{p3} );                  # frozen below
$post->( 'c4', undef );                                             # anonymous
my $c5 = $post->( 'c5', undef, u => $poster{p4} );                  # deleted below
my $c6 = $post->( 'c6', $c5,   u => $poster{p1} );                  # keeps c5 as a stub
$post->( 'c7', undef, u => $poster{susp} );                         # poster suspended below
$post->( 'c8', $c1, u => $journal, state => 'S' );                  # screened reply by the owner
$c1->set_prop( opt_preformatted => 1 );
$c2->set_prop( opt_preformatted => 1 );
$c6->set_prop( picture_keyword  => 'kw' );

LJ::Talk::freeze_comments( $journal, 'L', $jitemid, 0, [ $c3->jtalkid ] );
$c5->delete;
$poster{susp}->update_self( { statusvis => 'S' } );

# Summarise what load_comments returns: one line per comment in tree order,
# then the paging outputs. Users are shown by label, so the summary does not
# depend on generated ids.
sub summarise {
    my ( $remote, %opts ) = @_;
    my $copts = { %opts, userref => {} };
    my @top   = LJ::Talk::load_comments( $journal, $remote, 'L', $jitemid, $copts );

    my @lines;
    my $walk;
    $walk = sub {
        my ( $c, $depth ) = @_;
        my $props = join ',', map { "$_=$c->{props}->{$_}" } sort keys %{ $c->{props} || {} };
        push @lines, join ' ', ( '  ' x $depth ) . $label{ $c->{talkid} },
            map( { "$_=" . ( $c->{$_} // '-' ) }
            qw( state _show _hidden _loaded showable_children subject body ) ),
            'poster=' . ( $c->{upost} ? $ulabel{ $c->{upost}->userid } : '-' ),
            "props=$props";
        $walk->( $_, $depth + 1 ) foreach @{ $c->{children} || [] };
    };
    $walk->( $_, 0 ) foreach @top;

    push @lines, join ' ', 'out',
        map { "$_=" . ( $copts->{$_} // '-' ) }
        qw( out_error out_pages out_page out_items out_has_collapsed );
    push @lines, 'users ' . join ',', sort map { $ulabel{$_} } keys %{ $copts->{userref} };
    return join( "\n", @lines ) . "\n";
}

subtest 'comment properties are fetched once' => sub {
    my $fetches = 0;
    local $LJ::_T_GET_TALK_PROPS2_MEMCACHE = sub { $fetches++ };

    LJ::start_request();
    LJ::Talk::load_comments( $journal, $stranger, 'L', $jitemid, {} );

    is( $fetches, 1, 'one property fetch for the page' );
};

# The expected summaries were recorded before the duplicate property fetch was removed.
my $strangerview = <<'END';
c1 state=A _show=1 _hidden=- _loaded=1 showable_children=1 subject=subject c1 body=body c1 poster=p1 props=opt_preformatted=1
  c3 state=F _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c3 body=body c3 poster=p3 props=
c4 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c4 body=body c4 poster=- props=
c5 state=D _show=0 _hidden=1 _loaded=- showable_children=1 subject=- body=- poster=- props=
  c6 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c6 body=body c6 poster=p1 props=picture_keyword=kw
c7 state=A _show=1 _hidden=1 _loaded=1 showable_children=- subject=subject c7 body=body c7 poster=susp props=
out out_error=- out_pages=1 out_page=1 out_items=4 out_has_collapsed=0
users p1,p3,susp
END

my %expect = (
    'anonymous reader' => [ [undef], $strangerview ],
    'stranger'         => [ [$stranger], $strangerview ],
    'journal owner'    => [
        [$journal], <<'END'
c1 state=A _show=1 _hidden=- _loaded=1 showable_children=2 subject=subject c1 body=body c1 poster=p1 props=opt_preformatted=1
  c3 state=F _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c3 body=body c3 poster=p3 props=
  c8 state=S _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c8 body=body c8 poster=owner props=
c2 state=S _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c2 body=body c2 poster=p2 props=opt_preformatted=1
c4 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c4 body=body c4 poster=- props=
c5 state=D _show=0 _hidden=1 _loaded=- showable_children=1 subject=- body=- poster=- props=
  c6 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c6 body=body c6 poster=p1 props=picture_keyword=kw
c7 state=A _show=1 _hidden=1 _loaded=1 showable_children=- subject=subject c7 body=body c7 poster=susp props=
out out_error=- out_pages=1 out_page=1 out_items=5 out_has_collapsed=0
users owner,p1,p2,p3,susp
END
    ],
    'parent author' => [
        [ $poster{p1} ], <<'END'
c1 state=A _show=1 _hidden=- _loaded=1 showable_children=2 subject=subject c1 body=body c1 poster=p1 props=opt_preformatted=1
  c3 state=F _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c3 body=body c3 poster=p3 props=
  c8 state=S _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c8 body=body c8 poster=owner props=
c4 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c4 body=body c4 poster=- props=
c5 state=D _show=0 _hidden=1 _loaded=- showable_children=1 subject=- body=- poster=- props=
  c6 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c6 body=body c6 poster=p1 props=picture_keyword=kw
c7 state=A _show=1 _hidden=1 _loaded=1 showable_children=- subject=subject c7 body=body c7 poster=susp props=
out out_error=- out_pages=1 out_page=1 out_items=4 out_has_collapsed=0
users owner,p1,p3,susp
END
    ],
    'screened poster' => [
        [ $poster{p2} ], <<'END'
c1 state=A _show=1 _hidden=- _loaded=1 showable_children=1 subject=subject c1 body=body c1 poster=p1 props=opt_preformatted=1
  c3 state=F _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c3 body=body c3 poster=p3 props=
c2 state=S _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c2 body=body c2 poster=p2 props=opt_preformatted=1
c4 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c4 body=body c4 poster=- props=
c5 state=D _show=0 _hidden=1 _loaded=- showable_children=1 subject=- body=- poster=- props=
  c6 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c6 body=body c6 poster=p1 props=picture_keyword=kw
c7 state=A _show=1 _hidden=1 _loaded=1 showable_children=- subject=subject c7 body=body c7 poster=susp props=
out out_error=- out_pages=1 out_page=1 out_items=5 out_has_collapsed=0
users p1,p2,p3,susp
END
    ],
    'viewall' => [
        [ $stranger, viewall => 1 ], <<'END'
c1 state=A _show=1 _hidden=- _loaded=1 showable_children=2 subject=subject c1 body=body c1 poster=p1 props=opt_preformatted=1
  c3 state=F _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c3 body=body c3 poster=p3 props=
  c8 state=S _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c8 body=body c8 poster=owner props=
c2 state=S _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c2 body=body c2 poster=p2 props=opt_preformatted=1
c4 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c4 body=body c4 poster=- props=
c5 state=D _show=0 _hidden=1 _loaded=- showable_children=1 subject=- body=- poster=- props=
  c6 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c6 body=body c6 poster=p1 props=picture_keyword=kw
c7 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c7 body=body c7 poster=susp props=
out out_error=- out_pages=1 out_page=1 out_items=5 out_has_collapsed=0
users owner,p1,p2,p3,susp
END
    ],
    'filter=screened' => [
        [ $journal, filter => 'screened' ], <<'END'
c1 state=A _show= _hidden=- _loaded=- showable_children=1 subject=- body=- poster=- props=
  c8 state=S _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c8 body=body c8 poster=owner props=
c2 state=S _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c2 body=body c2 poster=p2 props=opt_preformatted=1
out out_error=- out_pages=1 out_page=1 out_items=2 out_has_collapsed=0
users owner,p2
END
    ],
    'filter=frozen' => [
        [ $journal, filter => 'frozen' ], <<'END'
c1 state=A _show= _hidden=- _loaded=- showable_children=1 subject=- body=- poster=- props=
  c3 state=F _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c3 body=body c3 poster=p3 props=
out out_error=- out_pages=1 out_page=1 out_items=1 out_has_collapsed=0
users p3
END
    ],
    'filter=visible' => [
        [ $journal, filter => 'visible' ], <<'END'
c1 state=A _show=1 _hidden=- _loaded=1 showable_children=1 subject=subject c1 body=body c1 poster=p1 props=opt_preformatted=1
  c3 state=F _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c3 body=body c3 poster=p3 props=
c4 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c4 body=body c4 poster=- props=
c5 state=D _show=0 _hidden=1 _loaded=- showable_children=1 subject=- body=- poster=- props=
  c6 state=A _show=1 _hidden=- _loaded=1 showable_children=- subject=subject c6 body=body c6 poster=p1 props=picture_keyword=kw
out out_error=- out_pages=1 out_page=1 out_items=3 out_has_collapsed=0
users p1,p3
END
    ],
);

foreach my $case ( sort keys %expect ) {
    my ( $args, $want ) = @{ $expect{$case} };
    LJ::start_request();
    is( summarise(@$args), $want, "comment data for $case is unchanged" );
}

subtest 'returned props are a copy of the comment props' => sub {
    LJ::start_request();
    my @top = LJ::Talk::load_comments( $journal, $stranger, 'L', $jitemid, {} );
    my ($row) = grep { $_->{talkid} == $c1->jtalkid } @top;
    $row->{props}->{opt_preformatted} = 0;

    is( LJ::Comment->new( $journal, jtalkid => $c1->jtalkid )->prop('opt_preformatted'),
        1, 'changing the returned props does not change the comment' );
};

subtest 'subject-only comments get no props' => sub {
    LJ::start_request();
    my @top = LJ::Talk::load_comments( $journal, $stranger, 'L', $jitemid, { 'top-only' => 1 } );
    my ($c5row) = grep { $_->{talkid} == $c5->jtalkid } @top;
    my ($c6row) = @{ $c5row->{children} };

    is( $c6row->{talkid},  $c6->jtalkid, 'c6 is returned under c5' );
    is( $c6row->{subject}, 'subject c6', 'c6 has its subject' );
    ok( !exists $c6row->{props}, 'c6 has no props' );
    is( LJ::Comment->new( $journal, jtalkid => $c6->jtalkid )->prop('picture_keyword'),
        'kw', 'c6 still has its props' );
};

done_testing();
