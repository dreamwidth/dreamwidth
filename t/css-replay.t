# t/css-replay.t - Group and replay synthetic CSS shadow records.
#
# Authors:
#      Mark Smith <mark@dreamwidth.org>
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
use JSON ();
use Digest::SHA qw(sha256_hex);
use MIME::Base64 qw(encode_base64);

require "$ENV{LJHOME}/bin/dev/css-replay.pl";

my $codec  = JSON->new->utf8;
my $input  = encode_base64( "\xff\0", '' );
my %rust   = ( ok => 1, profile => 'old', revision => 'r1', body_base64 => '' );
my %record = (
    prepared_base64 => $input,
    operation       => 'extcss',
    time            => 11,
    comparison      => { result => 'different' },
    rust            => \%rust,
    source_url      => 'https://private.example/',
    delta           => { format => 'unified', text => 'secret' },
);

sub log_file {
    my ( $groups, $diff, @records ) = @_;
    my $data = join '', map { ( ref $_ ? $codec->encode($_) : $_ ) . "\n" } @records;
    open my $fh, '<', \$data or die;
    return read_log( $groups, $fh, $diff, 1 );
}

my %groups;
is( log_file( \%groups, 0, \%record, { %record, time => 100 } ), 0, 'first file' );
is(
    log_file(
        \%groups,
        0,
        {
            %record,
            time => 9.5,
            rust => {
                %rust,
                profile     => 'new',
                revision    => 'r2',
                body_base64 => $input
            }
        }
    ),
    0,
    'second file'
);
my ($group) = values %groups;
is_deeply(
    [ @$group{qw(count first last sha256)} ],
    [ 3, 9.5, 100, sha256_hex("\xff\0") ],
    'numeric bounds across shuffled files and digest of the decoded bytes'
);
is( scalar keys %{ $group->{originals} }, 2, 'keeps both versions' );
unlike( $codec->encode($group), qr/private|secret/, 'private URL and diff omitted' );

# Identical bodies can still differ on the wire if the encodings disagree.
my %encoding;
my $utf8 = encode_base64( "\xc3\xa9", '' );
my %same = (
    %record,
    prepared_base64 => $utf8,
    perl            => { body_base64 => $utf8, encoding => 'unlabelled' },
    rust            => { %rust, body_base64 => $utf8, encoding => 'utf-8' },
    comparison      => { result => 'different', differences => ['encoding'] },
    delta           => { format => 'unified', text => '' },
);
log_file(
    \%encoding,
    0,
    \%same,
    \%same,
    {
        %record,
        prepared_base64 => $utf8,
        comparison      => { result => 'different', differences => [qw(body encoding)] }
    }
);
is_deeply(
    ( values %encoding )[0]{difference_counts},
    { encoding => 2, 'body+encoding' => 1 },
    'encoding-only differences stay distinct'
);

my %bad;
is(
    log_file(
        \%bad, 0, '{secret', {},
        { %record, prepared_base64 => 'xx==' },
        { %record, rust => { ok => 1 } },
        { %record, rust => { ok => 0, error => 'secret' } }
    ),
    4,
    'bad records counted and a recorded failure is valid'
);
my ($missing) = values %bad;
is_deeply( [ sort map { $_->{body} } values %{ $missing->{originals} } ],
    [qw(error missing)], 'no successful empty output inferred' );
unlike( $codec->encode($missing), qr/secret/, 'no recorded exception' );

my %other;
my %inline =
    ( %record, operation => 'css_html_style', kind => 'declarations', requested_profile => 'new' );
log_file(
    \%other,
    1,
    \%inline,
    { %inline, kind              => 'stylesheet' },
    { %inline, requested_profile => undef },
    { %inline, operation         => 'other' },
    { %inline, comparison        => { result => 'incomplete' } },
    { %inline, prepared_base64   => '' }
);
is( scalar keys %other, 6, 'each dimension separates groups' );
my @other = values %other;
is_deeply( $other[0]{delta}, $record{delta}, 'opt-in unified diff' );
my %summary;
my $delta =
    { format => 'summary', first_difference_offset => 0, perl_length => 1, rust_length => 0 };
log_file( \%summary, 1, { %record, delta => $delta } );
is_deeply( ( values %summary )[0]{delta}, $delta, 'opt-in fallback summary' );

my @batch  = ( $group, @other );
my $failed = replay_batch(
    \@batch,
    sub {
        my ($items) = @_;
        is_deeply(
            $items->[0],
            { id => '0', kind => 'stylesheet', body_base64 => $input },
            'extcss uses the route default'
        );
        my ($named) = grep { defined $_->{profile} && $_->{kind} eq 'declarations' } @$items;
        is( $named->{profile}, 'new', 'asked for named declaration profile' );
        my %ok = (
            status           => 200,
            profile          => 'new',
            revision         => 'r2',
            body_base64      => $input,
            duration_seconds => 0
        );
        return $codec->decode(
            $codec->encode(
                {
                    items => [
                        { %ok, id => '6', body_base64 => '' },
                        { %ok, id => 1 },
                        { %ok, id => '2' },
                        { %ok, id => '2' },
                        { %ok, id => '3', body_base64 => '***' },
                        { id => '4', status => 422, error => 'invalid_css' },
                        { %ok, id => '0' },
                    ]
                }
            )
        );
    }
);
is( $failed, 5, 'numeric, duplicated, malformed, failed and missing replies fail individually' );
is( $batch[6]{replay}{body},   'empty', 'successful empty reply' );
is( $batch[4]{replay}{status}, 422,     'individual error status' );
my %by_revision = map { $_->{revision} => $_ } values %{ $group->{originals} };
is( $by_revision{r1}{count}, 2, 'repeated variant counted' );
is_deeply(
    $by_revision{r1}{comparison},
    { body => 'changed', profile => 'changed', revision => 'changed' },
    'old output changed'
);
is_deeply(
    $by_revision{r2}{comparison},
    { body => 'same', profile => 'same', revision => 'same' },
    'binary output reproduced'
);
is( replay_batch( [$missing], sub { die 'secret' } ), 1, 'failed exchange' );
unlike( $codec->encode($missing), qr/secret/, 'no transport exception' );
done_testing();
