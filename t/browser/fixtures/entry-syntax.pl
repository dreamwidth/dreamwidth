#!/usr/bin/perl
#
# t/browser/fixtures/entry-syntax.pl
#
# Fixture for t/browser/entry-syntax.js: a throwaway account with one entry in
# the old casual HTML format. Prints the details as JSON.
#
#   --latest USER       print the newest entry's stored body and format
#   --entry USER        add an entry in raw HTML to edit, and print its id
#   --stored USER       print the stored "Enable HTML syntax highlighting" choice
#   --syntax USER 0|1   store that choice
#   --delete USER       purge an account this script created
#
# Authors:
#     Mark Smith <mark@dreamwidth.org>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

BEGIN { require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use Carp qw(croak);
use JSON;

use LJ::Entry;
use LJ::Test;

my $PREFIX = 'tbrowser_';

if ( @ARGV == 2 || @ARGV == 3 ) {
    my ( $action, $name, $value ) = @ARGV;

    # Refuse to touch anything this script didn't create.
    croak "not a fixture account: $name" unless index( $name, $PREFIX ) == 0;
    my $u = LJ::load_user($name) or exit 0;

    if ( $action eq '--delete' ) {
        $u->delete_and_purge_completely;
    }
    elsif ( $action eq '--entry' ) {
        my $entry = $u->t_post_fake_entry( subject => 'To edit', event => '<i>edit me</i>' );
        $entry->set_prop( editor => 'html_raw0' );
        print to_json( { ditemid => $entry->ditemid } ) . "\n";
    }
    elsif ( $action eq '--stored' ) {
        print to_json( { syntax => $u->entryform_syntax_highlight } ) . "\n";
    }
    elsif ( $action eq '--syntax' ) {
        croak "give 0 or 1" unless defined $value && $value =~ /\A[01]\z/;
        $u->entryform_syntax_highlight($value);
    }
    elsif ( $action eq '--latest' ) {
        my ($jitemid) =
            $u->selectrow_array( 'SELECT MAX(jitemid) FROM log2 WHERE journalid=?', undef, $u->id );
        my $entry = LJ::Entry->new( $u, jitemid => $jitemid );
        print to_json(
            {
                event  => $entry->event_raw,
                editor => $entry->prop('editor'),
                count  => $jitemid,
            }
        ) . "\n";
    }
    else {
        croak "unknown option $action";
    }
    exit 0;
}

my $password = LJ::rand_chars(16);
my $u;
until ($u) {
    $u = LJ::User->create_personal(
        user     => $PREFIX . LJ::rand_chars(6),
        email    => "browser-test\@example.com",
        password => $password,
        name     => 'Browser test',
    );
}
$u->update_self( { status => 'A', statusvis => 'V' } );

my $entry = $u->t_post_fake_entry(
    subject => 'Old entry',
    event   => "<b>bold</b>\nsecond line",
);
$entry->set_prop( editor => 'html_casual0' );

print encode_json(
    {
        user     => $u->user,
        password => $password,
        ditemid  => $entry->ditemid,
    }
);
print "\n";
