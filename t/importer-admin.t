# t/importer-admin.t
#
# Tests the importer admin pages: they and their actions only work for an importer
# administrator with a valid form, the actions change the import, all of a user's history can
# be reached a page at a time, and a log can only be read as the user it belongs to.
#
# Authors:
#      Mark Smith <mark@dreamwidth.org>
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
use LJ::Test qw( temp_user );
use Encode;
use HTTP::Request;
use HTTP::Request::Common;
use TheSchwartz::Job;
use URI;

use DW::Controller::Admin::Importer;
use DW::Importer::LogStore;
use DW::Importer::Registry;
use DW::Request::Standard;
use DW::Routing;

my $reg = 'DW::Importer::Registry';

{

    package Test::AdminImport::Worker;
    use base 'DW::Importer::Job';
    sub run { }

    package Test::AdminImport::First;
    use base 'Test::AdminImport::Worker';

    package Test::AdminImport::Second;
    use base 'Test::AdminImport::Worker';
}
$reg->register_source( name => 'admintest', kind => 'file', enabled => sub { 1 } );
$reg->register_item(
    name   => 'at_first',
    source => 'admintest',
    class  => 'Test::AdminImport::First',
    typeid => 9420,
);
$reg->register_item(
    name       => 'at_second',
    source     => 'admintest',
    class      => 'Test::AdminImport::Second',
    typeid     => 9421,
    depends_on => ['at_first'],
);
END { $reg->unregister_source('admintest') }

# The statushistory table can't be written with every MySQL setting the tests run under.
{
    no warnings 'redefine';
    *LJ::statushistory_add = sub { 1 };
}

my $admin = temp_user();
$admin->grant_priv( 'siteadmin', 'importer' );
my $other_admin = temp_user();    # an administrator of the job queue in general
$other_admin->grant_priv( 'siteadmin', 'theschwartz' );
my $old_admin = temp_user();      # has what the history page used to ask for
$old_admin->grant_priv( 'siteadmin', 'importhistory' );

# an import in the given statuses
sub add_import {
    my ( $u, $id, %status ) = @_;
    my $dbh = LJ::get_db_writer();
    $dbh->do(
'INSERT INTO import_data (userid, import_data_id, hostname, username, password_md5, options) '
            . 'VALUES (?, ?, ?, ?, ?, ?)',
        undef, $u->id, $id, 'remote.example', 'someone', 'x', Storable::nfreeze( {} )
    );
    foreach my $name ( keys %status ) {
        $dbh->do(
            'INSERT INTO import_items (userid, item, status, created, last_touch, import_data_id, '
                . 'priority) VALUES (?, ?, ?, UNIX_TIMESTAMP(), 0, ?, 0)',
            undef, $u->id, "at_$name", $status{$name}, $id
        );
    }
}

# the user's only import
sub setup {
    my ( $u, %status ) = @_;
    add_import( $u, 1, %status );
}

sub statuses {
    my ( $u, $id ) = @_;
    my $rows =
        LJ::get_db_writer()
        ->selectall_arrayref(
        'SELECT item, status FROM import_items WHERE userid = ? AND import_data_id = ?',
        undef, $u->id, $id // 1 );
    return { map { my $n = $_->[0]; $n =~ s/^at_//; $n => $_->[1] } @$rows };
}

# Runs a controller as $remote with a request built by $request->( $form_auth ), and returns
# the page it printed. Any redirect it made is left in $location.
my $location;

sub visit {
    my ( $controller, $remote, $request ) = @_;

    LJ::start_request();
    DW::Request->reset;
    DW::Request::Standard->new( HTTP::Request->new( GET => 'http://www.dw.test/' ) );
    LJ::set_remote($remote);

    my $auth = LJ::form_auth(1);

    DW::Request->reset;
    my $r = DW::Request::Standard->new( $request->($auth) );
    LJ::set_remote($remote);
    if ( ref $controller ) {
        $controller->();
    }
    else {
        no strict 'refs';
        &{"DW::Controller::Admin::Importer::$controller"}();
    }
    $location = $r->{res}->header('Location');
    return $r->{res}->content;
}

sub get_page {
    my ( $controller, $remote, $path ) = @_;
    return visit( $controller, $remote, sub { GET "http://www.dw.test/admin/importer/$path" } );
}

# the imports a history page shows, in the order shown
sub shown {
    my ($page) = @_;
    return [ $page =~ /<section[^>]* id="import-(\d+)"/g ];
}

sub act {
    my ( $remote, $u, $action, %extra ) = @_;
    my $form_auth = delete $extra{form_auth};
    return visit(
        'history_controller',
        $remote,
        sub {
            POST 'http://www.dw.test/admin/importer/history',
                Content => [
                user           => $u->user,
                import_data_id => 1,
                action         => $action,
                lj_form_auth   => $form_auth // $_[0],
                %extra
                ];
        }
    );
}

# an administrator with a valid form can cancel and retry
{
    # retry right after cancel, without waiting for the import to settle
    local $LJ::IMPORTER_RETRY_SETTLE_SECONDS = 0;

    my $u = temp_user();
    setup( $u, first => 'queued', second => 'init' );
    act( $admin, $u, 'cancel' );
    is_deeply(
        statuses($u),
        { first => 'aborted', second => 'aborted' },
        'cancel aborts the import'
    );

    act( $admin, $u, 'retry' );
    is_deeply( statuses($u), { first => 'ready', second => 'init' }, 'retry resets it' );

    LJ::get_db_writer()
        ->do( "UPDATE import_items SET status = 'succeeded' WHERE userid = ?", undef, $u->id );
    act( $admin, $u, 'rerun', item => 'at_second' );
    is_deeply(
        statuses($u),
        { first => 'succeeded', second => 'ready' },
        'rerun runs one item again'
    );
}

# without the privilege, or without a valid form, nothing happens
{
    my $u = temp_user();
    setup( $u, first => 'queued', second => 'init' );
    my $before = statuses($u);

    act( temp_user(), $u, 'cancel' );
    is_deeply( statuses($u), $before, 'a user with no privileges can not cancel' );

    act( $other_admin, $u, 'cancel' );
    is_deeply( statuses($u), $before, 'nor an administrator with other privileges' );

    act( $old_admin, $u, 'cancel' );
    is_deeply( statuses($u), $before, 'nor one with only the former history privilege' );

    act( $admin, $u, 'cancel', form_auth => 'forged' );
    is_deeply( statuses($u), $before, 'a bad form token does not cancel' );

    my $other_token;
    visit( 'history_controller', $other_admin,
        sub { $other_token = $_[0]; GET 'http://www.dw.test/' } );
    act( $admin, $u, 'cancel', form_auth => $other_token );
    is_deeply( statuses($u), $before, "nor does another user's form token" );

    my $someone_else = temp_user();
    add_import( $someone_else, 7, first => 'queued' );
    act( $admin, $u, 'cancel', import_data_id => 7 );
    is_deeply( statuses($u), $before, 'an import that is not the user\'s is not touched' );
    is_deeply(
        statuses( $someone_else, 7 ),
        { first => 'queued' },
        'and neither is the import of whoever it belongs to'
    );

    act( $admin, $u, 'cancel' );
    is_deeply( statuses($u), { first => 'aborted', second => 'aborted' }, 'with both it works' );
}

# the former privileges can not retry or rerun either
{
    local $LJ::IMPORTER_RETRY_SETTLE_SECONDS = 0;

    my $u = temp_user();
    setup( $u, first => 'failed', second => 'aborted' );
    my $before = statuses($u);

    foreach my $remote ( $other_admin, $old_admin ) {
        act( $remote, $u, 'retry' );
        is_deeply( statuses($u), $before, 'retry is refused' );
        act( $remote, $u, 'rerun', item => 'at_first' );
        is_deeply( statuses($u), $before, 'rerun is refused' );
    }

    act( $admin, $u, 'retry' );
    is_deeply(
        statuses($u),
        { first => 'ready', second => 'init' },
        'while the importer privilege can'
    );
}

# the one importer privilege opens every importer page, and the former ones open none
{
    my $u = temp_user();
    setup( $u, first => 'queued' );
    my $name  = $u->user;
    my $logid = DW::Importer::LogStore->start( $u->id, 1, 'at_first' );
    DW::Importer::LogStore->append_chunk( $logid, $u->id, 1, \"zzaccess\n" );
    LJ::theschwartz()->insert(
        TheSchwartz::Job->new(
            funcname => 'Test::AdminImport::First',
            uniqkey  => 'at_first-' . $u->id,
            arg      => { userid => $u->id, import_data_id => 1 },
        )
    ) or die 'could not add the job';

    my $wildcard = temp_user();
    $wildcard->grant_priv( 'siteadmin', '*' );

    my $run_url = qr!/admin/importer/history/\?user=$name&amp;focus=1#import-1"!;
    my @who     = (
        [ 'the importer privilege',  $admin,       1 ],
        [ 'siteadmin:*',             $wildcard,    1 ],
        [ 'siteadmin:theschwartz',   $other_admin, 0 ],
        [ 'siteadmin:importhistory', $old_admin,   0 ],
        [ 'no privilege at all',     temp_user(),  0 ],
    );

    foreach (@who) {
        my ( $what, $remote, $allowed ) = @$_;

        my $queue = get_page( 'queue_controller', $remote, 'queue' );
        is( $queue =~ $run_url ? 1 : 0, $allowed, "queue, linking to the run: $what" );

        get_page( 'detail_controller', $remote, "details/?user=$name" );
        is( ( $location // '' ) =~ m!/admin/importer/history/\?user=$name$! ? 1 : 0,
            $allowed, "details leads to the history: $what" );

        my $history = get_page( 'history_controller', $remote, "history?user=$name" );
        is_deeply( shown($history), $allowed ? [1] : [], "history: $what" );

        my $log = get_page( 'log_controller', $remote, "log?user=$name&logid=$logid" );
        is( $log =~ /zzaccess/ ? 1 : 0, $allowed, "log: $what" );
        is( $log =~ $run_url   ? 1 : 0, $allowed, "log, linking back to the run: $what" );

        my $text = get_page( 'log_controller', $remote, "log?user=$name&logid=$logid&format=text" );
        is( $text eq "zzaccess\n" ? 1 : 0, $allowed, "log download: $what" );
    }
}

# a long history comes a page at a time, and every import in it can be reached
{
    my $u    = temp_user();
    my $name = $u->user;
    my @ids  = map { $_ * 3 } 1 .. 25;
    add_import( $u, $_, first => 'succeeded', second => 'succeeded' ) foreach @ids;
    my @newest_first = reverse @ids;

    my $other = temp_user();
    add_import( $other, 100, first => 'queued' );

    my $history = sub { get_page( 'history_controller', $admin, "history?$_[0]" ) };

    # follows the page's own link in one direction until there is none
    my $walk = sub {
        my ( $page, $direction ) = @_;
        my @pages = ($page);
        while (@pages <= @ids
            && $pages[-1] =~ m!href="[^"]*/admin/importer/history/\?([^"]*$direction=\d+)"! )
        {
            ( my $query = $1 ) =~ s/&amp;/&/g;
            push @pages, $history->($query);
        }
        return @pages;
    };

    my $newest = $history->("user=$name");
    is_deeply( shown($newest), [ @newest_first[ 0 .. 9 ] ], 'the newest imports come first' );

    my @older = $walk->( $newest, 'before' );
    is_deeply( [ map { @{ shown($_) } } @older ],
        \@newest_first, 'following the older links reaches every import once' );

    my @newer = $walk->( $older[-1], 'after' );
    is_deeply( shown( $newer[-1] ), shown($newest), 'and the newer links lead back to the newest' );

    is_deeply(
        shown( $history->("user=$name&focus=9") ),
        [ 9, 6, 3 ],
        'a link to an old import opens at it'
    );

    my $foreign = $history->("user=$name&focus=100");
    is_deeply( shown($foreign), shown($newest),
        'an import id of another user gets this user\'s newest imports' );

    LJ::get_db_writer()
        ->do( "UPDATE import_items SET status = 'queued' WHERE userid = ? AND import_data_id = 9",
        undef, $u->id );

    # submit where the page's own form points, through the router: a URL that only redirects
    # would lose the form
    my ($action) = $history->("user=$name&focus=9") =~ /action="([^"]*)#import-9"/;
    my $target = URI->new_abs( $action, 'http://www.dw.test/' )->as_string;
    my $acted  = visit(
        sub { DW::Routing->call( uri => DW::Request->get->uri ) },
        $admin,
        sub {
            POST $target,
                Content => [
                user           => $name,
                import_data_id => 9,
                action         => 'cancel',
                lj_form_auth   => $_[0],
                ];
        }
    );
    is_deeply(
        statuses( $u, 9 ),
        { first => 'aborted', second => 'aborted' },
        'an old import can be acted on'
    );
    is_deeply( shown($acted), [ 9, 6, 3 ], 'and the page after the action shows it' );

    my $nobody = temp_user();
    is_deeply( shown( $history->( 'user=' . $nobody->user ) ),
        [], 'a user with no imports has none' );
}

# logs are only shown as the user they belong to
{
    my $u     = temp_user();
    my $other = temp_user();
    my $logid = DW::Importer::LogStore->start( $u->id, 1, 'at_first' );
    DW::Importer::LogStore->append_chunk( $logid, $u->id, 1, \"zzmarker <one>\n" );

    my $get = sub {
        my ( $remote, $user, $logid ) = @_;
        return visit(
            'log_controller',
            $remote,
            sub {
                GET "http://www.dw.test/admin/importer/log?user=" . $user->user . "&logid=$logid";
            }
        );
    };

    like(
        $get->( $admin, $u, $logid ),
        qr/zzmarker &lt;one&gt;/,
        'the owner\'s log is shown, escaped'
    );
    unlike( $get->( $admin, $other, $logid ),
        qr/zzmarker/, 'a log is not shown under another user' );
    unlike( $get->( temp_user(), $u, $logid ),
        qr/zzmarker/, 'nor to someone without the privilege' );
    unlike( $get->( $admin, $u, 'x' ), qr/zzmarker/,
        'a log id that is not a number shows nothing' );

    # a log holds UTF-8 bytes, which reach the page and the download as they were stored
    my $snowman = Encode::encode( 'UTF-8', "zzsnow \x{2603} caf\x{e9}\n" );
    my $wide    = DW::Importer::LogStore->start( $u->id, 1, 'at_first' );
    DW::Importer::LogStore->append_chunk( $wide, $u->id, 1, \$snowman );
    my $page = $get->( $admin, $u, $wide );
    ok( index( $page, $snowman =~ s/\n//r ) >= 0, 'non-ASCII text is shown intact' );

    my $download = visit(
        'log_controller',
        $admin,
        sub {
            GET "http://www.dw.test/admin/importer/log?user="
                . $u->user
                . "&logid=$wide&format=text";
        }
    );
    is( $download, $snowman, 'and downloads as the same bytes' );
}

done_testing();
