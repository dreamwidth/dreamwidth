# t/poll-results-tally.t
#
# Poll results show a vote count for every item of every question. Check that
# LJ::Poll->render counts the votes for all questions with one query, not one
# query per question, and that the counts shown are right for each question
# type, visibility setting and viewer.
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
use LJ::Poll;
use LJ::Test qw( temp_user );

my $owner    = temp_user();
my $friend   = temp_user();
my $stranger = temp_user();
my @voters   = map { temp_user() } 1 .. 5;
$owner->add_edge( $_, trust => { nonotify => 1 } ) foreach $friend, $voters[0];

my @questions = (
    {
        type  => 'radio',
        qtext => 'radio question',
        items => [ map { { item => "radio $_" } } 1 .. 3 ]
    },
    {
        type  => 'check',
        qtext => 'check question',
        opts  => '0/4',
        items => [ map { { item => "check $_" } } 1 .. 4 ]
    },
    {
        type  => 'drop',
        qtext => 'drop question',
        items => [ map { { item => "drop $_" } } 1 .. 3 ]
    },
    { type => 'scale', qtext => 'scale question', opts => '1/5/1/low/high' },
    { type => 'text',  qtext => 'text question',  opts => '30/100' },
);

# each voter's answer to questions 1-5; undef means no answer. The drop
# question has a value with a trailing space, which matches no item.
my @answers = (
    [ 1,     '1,3', 2,    5, 'first' ],
    [ 1,     '3',   '2 ', 4, 'second' ],
    [ 2,     '1,2', 3,    4, undef ],
    [ 1,     '3,1', 3,    1, 'fourth' ],
    [ undef, '4',   1,    2, 'fifth' ],
);

# set while inside a wrapped DBI call, so nested prepares aren't counted twice
our $in_dbi = 0;

# Returns the poll results as HTML, and how many queries read pollresult2,
# split into the vote tallies and everything else.
sub render_results {
    my ( $poll, $remote ) = @_;
    LJ::start_request();
    LJ::set_remote($remote);
    $poll = LJ::Poll->new( $poll->id );

    my %count = ( tally => 0, other => 0 );
    my $wrap  = sub {
        my ($orig) = @_;
        return sub {
            my ( $dbh, $sql ) = @_;
            if ( !$in_dbi && !ref $sql && $sql =~ /\bFROM pollresult2\b/ ) {
                my $tally =
                    $sql =~ /^SELECT (?:pollqid, )?(?:MIN\()?value\b/ && $sql !~ /userid|ORDER BY/;
                $count{ $tally ? 'tally' : 'other' }++;
            }
            local $in_dbi = 1;
            return $orig->(@_);
        };
    };
    no warnings 'redefine';
    local *DBI::db::prepare            = $wrap->( \&DBI::db::prepare );
    local *DBI::db::selectall_arrayref = $wrap->( \&DBI::db::selectall_arrayref );
    local *DBI::db::selectcol_arrayref = $wrap->( \&DBI::db::selectcol_arrayref );
    local *DBI::db::selectrow_array    = $wrap->( \&DBI::db::selectrow_array );
    local *DBI::db::selectrow_arrayref = $wrap->( \&DBI::db::selectrow_arrayref );

    my $html = $poll->render( mode => 'results' );
    return ( $html, \%count );
}

# the count labels in the order the page shows them, worked out from @answers
sub expected_labels {
    my ($voter) = @_;
    my @labels;
    foreach my $qnum ( 1 .. 4 ) {
        my $type   = $questions[ $qnum - 1 ]{type};
        my @values = grep { defined } map { $_->[ $qnum - 1 ] } @answers;
        my %votes;
        foreach my $v (@values) {
            $votes{$_}++ foreach $type eq 'check' ? split( /,/, $v ) : ($v);
        }
        my @items = $type eq 'scale' ? ( 1 .. 5 ) : ( 1 .. @{ $questions[ $qnum - 1 ]{items} } );
        my $mine = $voter ? $answers[ $voter - 1 ][ $qnum - 1 ] // '' : '';
        foreach my $it (@items) {
            my $n       = $votes{$it} || 0;
            my $percent = sprintf '%.1f', 100 * $n / ( @values || 1 );
            my $star    = $mine =~ /\b$it\b/ ? '*' : '';
            push @labels, "<b>$n</b> ($percent%) $star";
        }
    }
    return \@labels;
}

my $entry = $owner->t_post_fake_entry( body => 'poll entry' );
my %polls;
foreach my $isanon (qw( no yes )) {
    foreach my $whoview (qw( all trusted none )) {
        foreach my $whovote (qw( all trusted )) {
            my $poll = LJ::Poll->create(
                entry     => $entry,
                questions => [
                    map {
                        { %$_ }
                    } @questions
                ],
                name    => "isanon=$isanon whoview=$whoview whovote=$whovote",
                isanon  => $isanon,
                whovote => $whovote,
                whoview => $whoview,
            );
            foreach my $i ( 0 .. $#voters ) {
                foreach my $qnum ( 1 .. 5 ) {
                    my $value = $answers[$i][ $qnum - 1 ];
                    next unless defined $value;
                    $owner->do(
                        'INSERT INTO pollresult2 (journalid, pollid, pollqid, userid, value) '
                            . 'VALUES (?, ?, ?, ?, ?)',
                        undef,
                        $owner->id,
                        $poll->id,
                        $qnum,
                        $voters[$i]->id,
                        $value
                    ) or die $owner->errstr;
                }
                $owner->do(
                    'INSERT INTO pollsubmission2 (journalid, pollid, userid, datesubmit) '
                        . 'VALUES (?, ?, ?, NOW())',
                    undef, $owner->id, $poll->id, $voters[$i]->id
                ) or die $owner->errstr;
            }
            $polls{ $poll->name } = $poll;
        }
    }
}

my %viewers = (
    owner      => [ $owner,     undef ],
    'voter 1'  => [ $voters[0], 1 ],
    'voter 2'  => [ $voters[1], 2 ],
    friend     => [ $friend,    undef ],
    stranger   => [ $stranger,  undef ],
    logged_out => [ undef,      undef ],
);

foreach my $name ( sort keys %polls ) {
    my $poll = $polls{$name};
    foreach my $who ( sort keys %viewers ) {
        my ( $remote, $voter ) = @{ $viewers{$who} };
        my ( $html, $count ) = render_results( $poll, $remote );
        my @labels = $html =~ m{(<b>\d+</b> \([\d.]+%\) \*?)}g;
        is_deeply( \@labels, expected_labels($voter), "$name, $who: vote counts" );
        is( $count->{tally}, 1, "$name, $who: one query counts the votes" );
    }
    $poll->close_poll;
    my ( $html, $count ) = render_results( $poll, $stranger );
    my @labels = $html =~ m{(<b>\d+</b> \([\d.]+%\) \*?)}g;
    is_deeply( \@labels, expected_labels(), "$name, closed: vote counts" );
    is( $count->{tally}, 1, "$name, closed: one query counts the votes" );
}

done_testing();
