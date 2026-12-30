# t/poll-answers.t
#
# Check the voter's own answers in poll results.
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

my $owner = temp_user();
my $voter = temp_user();
my $poll  = LJ::Poll->create(
    entry     => $owner->t_post_fake_entry( body => 'poll entry' ),
    questions => [
        { type => 'text',  qtext => 'How many?',     opts => '30/100' },
        { type => 'text',  qtext => 'Any comments?', opts => '30/100' },
        { type => 'scale', qtext => 'First rating',  opts => '-1/1/1/low/high' },
        { type => 'scale', qtext => 'Second rating', opts => '-1/1/1/low/high' },
    ],
    isanon  => 'no',
    whovote => 'all',
    whoview => 'all',
);

LJ::set_remote($voter);
my %form = (
    pollid    => $poll->id,
    'pollq-1' => '0',
    'pollq-2' => '',
    'pollq-3' => '0',
    'pollq-4' => '-1',
);
LJ::Poll->process_submission( \%form );
is_deeply(
    { $poll->get_pollanswers($voter) },
    { 1 => '0', 3 => '0', 4 => '-1' },
    'only the blank answer is omitted'
);

my $html   = $poll->render_results;
my $answer = LJ::Lang::ml( 'poll.useranswer', { answer => '0' } );
like( $html, qr/\Q$answer\E/, 'results show the text answer zero' );

# Each scale lists -1, 0, 1 in order.
my @marks = $html =~ m{<b>\d+</b> \([\d.]+%\) (\*?)}g;
is_deeply( \@marks, [ '', '*', '', '*', '', '' ], 'results mark zero and minus one' );

done_testing();
