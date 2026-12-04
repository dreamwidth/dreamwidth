#!/usr/bin/perl
# t/taskqueue-deserialize-loading.t
#
# Deserializing a v2 JSON task message loads its class once, without
# compiling a string eval for every message, and still rejects the same
# class names and reads messages already in the queue.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }

use DW::Task;
use DW::Task::SynSuck;

# Every string eval compiles as "(eval N)" with N counting up, so the number
# of string evals between two probes is the difference less the probe itself.
sub eval_seq { my $f = eval '__FILE__'; return ( $f =~ /\(eval (\d+)\)/ )[0] }

sub string_evals_in {
    my ($code) = @_;
    my $before = eval_seq();
    my @res    = $code->();
    return ( eval_seq() - $before - 1, @res );
}

my $json = sub { 'v2:json:{"class":"' . $_[0] . '","args":[{"userid":7}]}' };

# a class that is already loaded: no string eval per message
foreach my $n ( 1 .. 3 ) {
    my ( $evals, $task ) =
        string_evals_in( sub { DW::Task->deserialize( $json->('DW::Task::SynSuck') ) } );
    is( $evals, 0, "message $n for a loaded class: no string evals" );
    isa_ok( $task, 'DW::Task::SynSuck', "message $n" );
    is_deeply( $task->args, [ { userid => 7 } ], "message $n: args" );
}

# a class that isn't loaded yet is loaded by its first message
ok( !$INC{'DW/Task/MassPrivacy.pm'}, 'MassPrivacy not loaded yet' );
my $mp = DW::Task->deserialize( $json->('DW::Task::MassPrivacy') );
isa_ok( $mp, 'DW::Task::MassPrivacy', 'first message for an unloaded class' );
ok( $INC{'DW/Task/MassPrivacy.pm'},     'its module is loaded' );
ok( DW::Task::MassPrivacy->can('work'), 'and provides work' );
my ($evals) = string_evals_in( sub { DW::Task->deserialize( $json->('DW::Task::MassPrivacy') ) } );
is( $evals, 0, 'second message for it: no string evals' );

# the same class names are rejected, and none of them runs as code
our $ran = 0;
my @invalid = (
    [ 'Evil::Class',                          qr/Invalid task class/ ],
    [ 'DW::Task',                             qr/Invalid task class/ ],
    [ 'DW::Task::../../etc/passwd',           qr/Invalid task class/ ],
    [ 'DW::Task::SynSuck; $main::ran = 1',    qr/Invalid task class/ ],
    [ 'DW::Task::SynSuck\\n; $main::ran = 1', qr/Invalid task class/ ],
    [ 'DW::Task::NoSuchTask',                 qr/Failed to load task class DW::Task::NoSuchTask/ ],
);
foreach my $case (@invalid) {
    my ( $class, $error ) = @$case;
    foreach my $n ( 1 .. 2 ) {
        my $task = eval { DW::Task->deserialize( $json->($class) ) };
        my $err  = $@;
        ok( !$task, "attempt $n: '$class' not deserialized" );
        like( $err, $error, "attempt $n: '$class' rejected" );
    }
}
is( $ran, 0, 'no class name ran as code' );

# a module whose compile failed leaves an undefined %INC entry: still a failure
{
    local $INC{'DW/Task/SynSuck.pm'} = undef;
    foreach my $n ( 1 .. 2 ) {
        my $task = eval { DW::Task->deserialize( $json->('DW::Task::SynSuck') ) };
        my $err  = $@;
        ok( !$task, "attempt $n after a failed compile: not deserialized" );
        like( $err, qr/Failed to load task class DW::Task::SynSuck/, "attempt $n: load failure" );
    }
}

# unusual names go through use even if %INC has a matching entry
my $long = 'DW::Task::' . ( 'A' x 243 );
( my $long_file = "$long.pm" ) =~ s{::}{/}g;
foreach my $case ( [ 'too long for use', $long, $long_file ],
    [ 'trailing newline', 'DW::Task::NoSuchTask\n', "DW/Task/NoSuchTask\n.pm" ] )
{
    my ( $what, $class, $file ) = @$case;
    local $INC{$file} = 1;
    my $task = eval { DW::Task->deserialize( $json->($class) ) };
    my $err  = $@;
    ok( !$task, "$what, with an %INC entry: not deserialized" );
    like( $err, qr/Failed to load task class/, "$what: load failure" );
}

my $no_class = eval { DW::Task->deserialize('v2:json:{"args":[]}') };
like( $@, qr/Invalid task class: <undef>/, 'missing class rejected' );

# a name with one trailing newline passes the class check and loads the class,
# as it always has
my $newline = DW::Task->deserialize( $json->('DW::Task::SynSuck\\n') );
is( ref $newline, "DW::Task::SynSuck\n", 'trailing newline: same result as before' );

# messages written before this change, in both formats
my $storable = "BQsREURXOjpUYXNrOjpTeW5TdWNrAwAAAAMJAAADhAAAAAlkZWR1cF90dGwEAgAAAAEEAwAAAAEI\n"
    . "hwAAAAZ1c2VyaWQAAAAEYXJncwoJc3luc3Vjazo3AAAAB3VuaXFrZXk=\n";
my $v2 = 'v2:json:{"dedup_ttl":900,"args":[{"userid":7}],"uniqkey":"synsuck:7",'
    . '"class":"DW::Task::SynSuck"}';
foreach my $case ( [ storable => $storable ], [ json => $v2 ] ) {
    my ( $format, $body ) = @$case;
    my $task = DW::Task->deserialize($body);
    isa_ok( $task, 'DW::Task::SynSuck', "queued $format message" );
    is_deeply( $task->args, [ { userid => 7 } ], "queued $format message: args" );
    is( $task->uniqkey,   'synsuck:7', "queued $format message: uniqkey" );
    is( $task->dedup_ttl, 900,         "queued $format message: dedup_ttl" );
}

done_testing();
