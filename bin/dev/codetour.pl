#!/usr/bin/perl
#
# bin/dev/codetour.pl
#
# Generate a code tour draft for dw_dev from the commits on the default branch
# between two points, normally the commit live on web-stable and main. Each
# squash-merged pull request becomes one entry, with its description taken from
# the PR's "CODE TOUR:" paragraph and its issue from "Fixes #N".
#
# Usage:
#   perl bin/dev/codetour.pl [--repo owner/name] BASE [HEAD]
#
# BASE is exclusive; HEAD defaults to HEAD. If BASE is on a hotfix branch rather
# than in HEAD's history, the tour starts where that branch left HEAD's history
# and skips the changes the branch already carries. Needs a
# checkout with history covering the range and an authenticated `gh` CLI. The
# draft goes to stdout; notes about entries needing attention go to stderr.
# The "Code tour draft" workflow (.github/workflows/codetour.yml) runs this
# with BASE set to the commit live on web-stable.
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

use Getopt::Long;
use JSON::PP;

# Runs on a stock GitHub Actions runner as well as in the devcontainer, so this
# script uses only core Perl modules and no LJ/DW libraries.

my $repo = 'dreamwidth/dreamwidth';
GetOptions( 'repo=s' => \$repo ) or usage();
my ( $base, $head ) = @ARGV;
usage() unless defined $base && @ARGV <= 2;
$head //= 'HEAD';

my $base_sha = git_sha($base);
my $head_sha = git_sha($head);

my $json = JSON::PP->new->utf8;
binmode STDOUT, ':encoding(UTF-8)';
binmode STDERR, ':encoding(UTF-8)';

my ( @entries, @no_pr, @no_description, @already_live, @live_only );
my %contributors;

# Stable sometimes runs a hotfix branch: an older main plus picked commits.
# Then the tour starts where that branch left main, and commits it already
# carries (same patch, cherry-picked from, or same PR) are left out.
my $start = $base_sha;
my ( %live_sha, %live_pr );
unless ( system( 'git', 'merge-base', '--is-ancestor', $base_sha, $head_sha ) == 0 ) {
    ($start) = git_lines( 'merge-base', $base_sha, $head_sha );
    die "$base and $head share no history\n" unless $start;

    my %equivalent = map { $_ => 1 }
        grep { s/^=// }
        git_lines( 'rev-list', '--cherry-mark', '--right-only', '--no-merges',
        "$base_sha...$head_sha" );
    $live_sha{$_} = 1 foreach keys %equivalent;

    my %matched = map { $_ => 1 }
        grep { s/^=// }
        git_lines( 'rev-list', '--cherry-mark', '--left-only', '--no-merges',
        "$base_sha...$head_sha" );
    foreach my $sha ( git_lines( 'rev-list', '--no-merges', "$start..$base_sha" ) ) {
        my $message = join "\n", git_lines( 'log', '-1', '--format=%B', $sha );
        my ($subject) = split /\n/, $message;
        my @picked = $message =~ /\(cherry picked from commit ([0-9a-f]{40})\)/g;
        $live_sha{$_} = 1 foreach @picked;
        $live_pr{$1}  = 1 if $subject =~ /\(#(\d+)\)\s*$/;
        push @live_only, substr( $sha, 0, 9 ) . " $subject"
            unless $matched{$sha} || @picked || $subject =~ /\(#\d+\)\s*$/;
    }
}

foreach my $commit ( commits( $start, $head_sha ) ) {
    my ( $sha, $subject ) = @$commit;
    my $prnum;
    if ( $subject =~ /\(#(\d+)\)\s*$/ ) {
        $prnum = $1;
    }
    elsif ( $subject =~ /^Merge pull request #(\d+) from / ) {
        $prnum = $1;
    }

    if ( $live_sha{$sha} || ( $prnum && $live_pr{$prnum} ) ) {
        push @already_live, substr( $sha, 0, 9 ) . " $subject";
        next;
    }

    unless ($prnum) {
        push @no_pr, substr( $sha, 0, 9 ) . " $subject";
        next;
    }

    my $pr = gh_api("repos/$repo/pulls/$prnum");
    unless ($pr) {
        push @no_pr, substr( $sha, 0, 9 ) . " $subject (could not load PR #$prnum)";
        next;
    }

    my $body   = $pr->{body} // '';
    my @issues = grep { $_ && !$_->{pull_request} }
        map { gh_api("repos/$repo/issues/$_") } fixed_issues($body);

    my $author = $pr->{user}{login};
    $contributors{$author} = 1;

    my $description = code_tour_text($body);
    push @no_description, "#$prnum $pr->{title}" unless defined $description;

    push @entries,
        {
        pr          => $pr,
        issues      => \@issues,
        author      => $author,
        category    => category(@issues),
        description => $description,
        };
}

print_draft();
print_notes();

sub usage {
    die "usage: $0 [--repo owner/name] BASE [HEAD]\n";
}

sub git_lines {
    open( my $fh, '-|', 'git', @_ ) or die "git $_[0]: $!\n";
    binmode $fh, ':encoding(UTF-8)';
    my @lines = <$fh>;
    close $fh or die "git $_[0] failed\n";
    chomp @lines;
    return @lines;
}

sub git_sha {
    my ($ref) = @_;
    open( my $fh, '-|', 'git', 'rev-parse', '--verify', '--quiet', "$ref^{commit}" )
        or die "git rev-parse: $!\n";
    my $sha = <$fh>;
    close $fh;
    die "Unknown commit: $ref\n" unless $sha;
    chomp $sha;
    return $sha;
}

# First-parent history only: each commit on the default branch is one squash
# merge (or one merge commit), not the individual commits of a PR branch.
sub commits {
    my ( $from, $to ) = @_;
    open( my $fh, '-|', 'git', 'log', '--first-parent', '--reverse', '--format=%H%x09%s',
        "$from..$to" )
        or die "git log: $!\n";
    binmode $fh, ':encoding(UTF-8)';
    my @commits;
    while ( my $line = <$fh> ) {
        chomp $line;
        push @commits, [ split /\t/, $line, 2 ];
    }
    close $fh or die "git log failed\n";
    return @commits;
}

sub gh_api {
    my ($path) = @_;
    open( my $fh, '-|', 'gh', 'api', $path ) or die "gh api: $!\n";
    my $out = do { local $/; <$fh> };
    unless ( close $fh ) {
        warn "gh api $path failed\n";
        return undef;
    }
    return $json->decode($out);
}

# Issue numbers named by GitHub closing keywords ("Fixes #12", "closes
# dreamwidth/dreamwidth#12", "Resolves https://github.com/.../issues/12").
sub fixed_issues {
    my ($body) = @_;
    my $ref = qr{(?:\Q$repo\E)?#(\d+)|https://github\.com/\Q$repo\E/issues/(\d+)}i;
    my ( @nums, %seen );
    while ( $body =~ /\b(?:fix(?:e[sd])?|close[sd]?|resolve[sd]?)\b:?\s+$ref/gi ) {
        my $num = $1 // $2;
        push @nums, $num unless $seen{$num}++;
    }
    return @nums;
}

# The paragraph after "CODE TOUR:", up to a blank line or a closing-keyword line.
sub code_tour_text {
    my ($body) = @_;
    $body =~ s/\r\n?/\n/g;
    return undef
        unless $body =~
        /^\s*CODE TOUR:[ \t]*(.*?)(?=\n[ \t]*\n|\n\s*(?:fix|close|resolve)\w*\b|\z)/ims;
    my $text = $1;
    $text =~ s/\s+/ /g;
    $text =~ s/^ | $//g;
    return length $text ? $text : undef;
}

sub category {
    my (@issues) = @_;
    my ( @type, @is, %seen );
    foreach my $issue (@issues) {
        foreach my $label ( map { $_->{name} } @{ $issue->{labels} || [] } ) {
            next if $seen{$label}++;
            push @type, $1 if $label =~ /^type:\s*(.+)$/;
            push @is,   $1 if $label =~ /^is:\s*(.+)$/;
        }
    }
    return join( ', ', @type ) if @type;
    return join( ', ', @is )   if @is;
    foreach my $issue (@issues) {
        return $issue->{milestone}{title} if $issue->{milestone};
    }
    return '';
}

sub ehtml {
    my ($text) = @_;
    $text =~ s/&/&amp;/g;
    $text =~ s/</&lt;/g;
    $text =~ s/>/&gt;/g;
    return $text;
}

sub eattr {
    my $text = ehtml( $_[0] );
    $text =~ s/'/&#39;/g;
    $text =~ s/"/&quot;/g;
    return $text;
}

sub user_tag {
    my ($login) = @_;
    return "<user name='" . eattr($login) . "' site='github.com'>";
}

sub print_draft {
    foreach my $entry (@entries) {
        my $pr     = $entry->{pr};
        my @issues = @{ $entry->{issues} };
        my $prlink = "<a href='" . eattr( $pr->{html_url} ) . "'>";

        if (@issues) {
            my $links = join ', ',
                map { "<a href='" . eattr( $_->{html_url} ) . "'>Issue $_->{number}</a>" } @issues;
            print "<b>$links:</b> " . ehtml( $issues[0]{title} ) . " (${prlink}pull request</a>)\n";
        }
        else {
            print "<b>${prlink}Pull request $pr->{number}</a>:</b> " . ehtml( $pr->{title} ) . "\n";
        }
        print "<b>Category:</b> " . ehtml( $entry->{category} ) . "\n";
        print "<b>Patch by:</b> " . user_tag( $entry->{author} ) . "\n";
        print "<b>Description:</b> "
            . ( defined $entry->{description} ? ehtml( $entry->{description} ) : 'FILL IN' )
            . "\n\n";
    }

    my $count = scalar @entries;
    print "\n$count pull request" . ( $count == 1 ? '' : 's' ) . " merged\n";
    print "Contributors: " . join( ', ', map { user_tag($_) } sort keys %contributors ) . "\n";
}

sub print_notes {
    if ( $start ne $base_sha ) {
        print STDERR "$base is not on ${head}'s history; the tour starts where it branched off, "
            . substr( $start, 0, 9 ) . ".\n";
    }
    if (@already_live) {
        print STDERR "Already live on $base through picked commits (not in the draft):\n";
        print STDERR "  $_\n" foreach @already_live;
    }
    if (@live_only) {
        print STDERR "Live on $base but not found on $head (not in the draft):\n";
        print STDERR "  $_\n" foreach @live_only;
    }
    if (@no_description) {
        print STDERR "Pull requests with no CODE TOUR paragraph (description is FILL IN):\n";
        print STDERR "  $_\n" foreach @no_description;
    }
    if (@no_pr) {
        print STDERR "Commits not from a pull request (not in the draft):\n";
        print STDERR "  $_\n" foreach @no_pr;
    }
}
