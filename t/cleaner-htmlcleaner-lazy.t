# t/cleaner-htmlcleaner-lazy.t
#
# LJ::CleanHTML::clean uses an HTMLCleaner object only for its tag-specific
# cleaners (CLEAN_meta and CLEAN_link). Check that the object is built only
# for texts with such a tag, and that cleaned entries, comments, subjects and
# bios are byte-identical whatever order they are cleaned in and with whatever
# options. Set DW_MAIN_CLEANHTML to a copy of main's cgi-bin/LJ/CleanHTML.pm
# to also compare every output with main's.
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
use LJ::CleanHTML;
use HTMLCleaner;

# count HTMLCleaner constructions
my $constructed = 0;
{
    no warnings 'redefine';
    my $orig = \&HTMLCleaner::new;
    *HTMLCleaner::new = sub { $constructed++; return $orig->(@_) };
}

my $long_text = join ' ', map { "word$_ <b>bold $_</b> <i>open italic $_" } 1 .. 500;

my %texts = (
    plain     => 'Just some text, with an & ampersand and a <b>bold</b> word.',
    paragraph => "Line one\nLine two\n\n<p>Para <a href='http://example.com/'>link</a></p>",
    style     => '<style>body { color: red; background: url(javascript:alert(1)) }</style>after',
    style_unclosed  => '<style>p { color: blue }<b>still style',
    script          => 'before<script>alert("x")</script>after<script src="http://e.com/x.js" />',
    script_unclosed => 'before<script>alert("never closed")',
    iframe =>
        'a<iframe src="https://www.youtube.com/embed/abc123" width="560" height="315"></iframe>b',
    iframe_other => '<iframe src="http://evil.example.com/" onload="alert(1)">fallback</iframe>z',
    cut => 'Intro<lj-cut text="Read more">Hidden <b>part</b></lj-cut>Outro<cut>second</cut>end',
    cut_unclosed => 'Intro<lj-cut text="more">never closed <i>italic',
    embed        => '<lj-embed id="1" />'
        . '<object width="640" height="385"><param name="movie" value="http://e.com/v">'
        . '</param><embed src="http://e.com/v" type="application/x-shockwave-flash"></embed>'
        . '</object>',
    unclosed => '<b>bold <i>bold italic <u>underlined <div>block <table><tr><td>cell',
    badclose => '</div></b>text</i><p>para</span>',
    ljuser   => '<lj user="system"> and <lj comm="community"> and <user name="system">',
    meta     => '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">'
        . '<meta name="description" content="ok"><META HTTP-EQUIV="Content-Type">text',
    link => '<link rel="stylesheet" href="http://www.example.com/bar.css">'
        . '<link rel="alternate" href="http://example.com/feed"><link>'
        . '<link rel="openid.server" href="http://example.com/openid">text',
    namespaced => '<foo:meta http-equiv="refresh"><x:link rel="stylesheet" href="http://a/b">t',
    attrs      => '<img src="http://example.com/a.png" onerror="alert(1)" style="color: red">'
        . '<a href="javascript:alert(1)">x</a><span style="font-size: 50px">big</span>',
    form => '<form action="http://e.com"><input type="password" name="p"><select>'
        . '<option>1</option></select></form>',
    long => $long_text,
);

my %opts = (
    event => [
        {},
        { preformatted     => 1 },
        { cuturl           => 'https://example.com/123.html' },
        { cuturl           => 'https://example.com/123.html', cutpreview => 1 },
        { ljcut_disable    => 1 },
        { noexpandembedded => 1, textonly => 1 },
        { remove_colors    => 1, remove_sizes => 1, remove_fonts => 1 },
        { editor           => 'markdown' },
        { is_syndicated    => 1 },
        { to_external_site => 1 },
    ],
    comment => [
        {},
        { preformatted => 1 },
        { anon_comment => 1 },
        { nocss        => 1, textonly => 1 },
        { editor       => 'markdown' },
    ],
);

# every cleaning call in the corpus: [ name, code ]
my @calls;
foreach my $name ( sort keys %texts ) {
    foreach my $i ( 0 .. $#{ $opts{event} } ) {
        push @calls,
            [
            "event $name $i",
            sub { my $t = $texts{$name}; LJ::CleanHTML::clean_event( \$t, $opts{event}[$i] ); $t }
            ];
    }
    foreach my $i ( 0 .. $#{ $opts{comment} } ) {
        push @calls, [
            "comment $name $i",
            sub {
                my $t = $texts{$name};
                LJ::CleanHTML::clean_comment( \$t, $opts{comment}[$i] );
                $t;
            }
        ];
    }
    push @calls,
        [ "subject $name", sub { my $t = $texts{$name}; LJ::CleanHTML::clean_subject( \$t ); $t } ],
        [ "bio $name",     sub { my $t = $texts{$name}; LJ::CleanHTML::clean_userbio( \$t ); $t } ];
}

# returns { name => [ output, constructions ] } for the calls in this order
sub run_calls {
    my %out;
    foreach my $call (@_) {
        $constructed = 0;
        my $output = $call->[1]->();
        $out{ $call->[0] } = [ $output, $constructed ];
    }
    return \%out;
}

my $branch = run_calls(@calls);

# An object is only needed for a text with a meta or link start tag.
my %needs_cleaner = map { $_ => 1 } qw( meta link namespaced );
my @wrong_counts;
foreach my $name ( sort keys %$branch ) {
    my ($text) = $name =~ /^\w+ (\w+)/;
    my $max = $needs_cleaner{$text} ? 1 : 0;
    push @wrong_counts, "$name: $branch->{$name}[1]" if $branch->{$name}[1] > $max;
}
is_deeply( \@wrong_counts, [], 'HTMLCleaner is built only for texts with a meta or link tag' );

cmp_ok( ( grep { /^event (?:meta|link) 0$/ && $branch->{$_}[1] == 1 } keys %$branch ),
    '==', 2, 'an entry with a meta or link tag builds one HTMLCleaner' );
my $total = 0;
$total += $_->[1] foreach values %$branch;
note scalar(@calls) . " clean calls built $total HTMLCleaner objects";

# The same calls in reverse order give the same output: nothing carries over
# from one call to the next.
my $reversed = run_calls( reverse @calls );
my @differ   = grep { $branch->{$_}[0] ne $reversed->{$_}[0] } sort keys %$branch;
is_deeply( \@differ, [], 'outputs do not depend on the order of the calls' );

# A failure building the cleaner still aborts the clean, as it did when the
# cleaner was built at the start of every call.
{
    no warnings 'redefine';
    local *HTMLCleaner::new = sub { die "cleaner failed\n" };
    my $t = $texts{meta};
    ok(
        !eval { LJ::CleanHTML::clean_event( \$t, {} ); 1 },
        'clean dies if HTMLCleaner cannot be built'
    );
    is( $@, "cleaner failed\n", 'with that error' );
}

SKIP: {
    my $main_file = $ENV{DW_MAIN_CLEANHTML};
    skip 'set DW_MAIN_CLEANHTML to compare with main', 2 unless $main_file;

    {
        no warnings 'redefine';
        do $main_file or die $@ || $!;
    }
    my $main        = run_calls(@calls);
    my @main_differ = grep { $branch->{$_}[0] ne $main->{$_}[0] } sort keys %$branch;
    is_deeply( \@main_differ, [], scalar(@calls) . ' outputs are byte-identical to main' );
    is( ( grep { $main->{$_}[1] != 1 } keys %$main ),
        0, 'main builds one HTMLCleaner per clean call' );
    my $main_total = 0;
    $main_total += $_->[1] foreach values %$main;
    note scalar(@calls) . " clean calls built $main_total HTMLCleaner objects on main";
}

done_testing;
