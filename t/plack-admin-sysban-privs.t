# t/plack-admin-sysban-privs.t
#
# Request-level coverage for scoped read-only and writable system ban access.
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
use HTTP::Request::Common;
use Plack::Test;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user with_fake_memcache);
use LJ::Console;

# Omit the development middleware as well as its impersonation path.
local $LJ::IS_DEV_SERVER = 0;
my $app = do "$ENV{LJHOME}/app.psgi";
die $@ unless ref $app eq 'CODE';

local $LJ::T_NO_COMMAND_PRINT = 1;

my @roles = (
    [ 'unprivileged', [], [], [] ],
    [ 'scoped reader', [ [ 'sysbanview', 'talk_ip_test' ] ], ['talk_ip_test'], [] ],
    [ 'wildcard reader', [ [ 'sysbanview', '*' ] ], [ 'talk_ip_test', 'email_domain' ], [] ],
    [ 'scoped writer', [ [ 'sysban', 'talk_ip_test' ] ], ['talk_ip_test'], ['talk_ip_test'] ],
    [
        'wildcard writer',
        [ [ 'sysban', '*' ] ],
        [ 'talk_ip_test', 'email_domain' ],
        [ 'talk_ip_test', 'email_domain' ]
    ],
    [
        'mixed grants',
        [ [ 'sysban', 'talk_ip_test' ], [ 'sysbanview', 'email_domain' ] ],
        [ 'talk_ip_test', 'email_domain' ],
        ['talk_ip_test']
    ],
    [
        'wildcard read with scoped write',
        [ [ 'sysbanview', '*' ], [ 'sysban', 'talk_ip_test' ] ],
        [ 'talk_ip_test', 'email_domain' ],
        ['talk_ip_test']
    ],
    [ 'empty reader argument', [ [ 'sysbanview', '' ] ], [], [] ],
);

my $dbh    = LJ::get_db_writer();
my $prefix = 'sysbanpriv-' . temp_user()->user . '-';
my $value  = '192.0.2.254';
my %bans;
my $fixture_prlid;
my @spam_srids;

unless (
    $dbh->selectrow_array( 'SELECT prlid FROM priv_list WHERE privcode = ?', undef, 'sysbanview' ) )
{
    $dbh->do( 'INSERT INTO priv_list (privcode, privname, is_public) VALUES (?, ?, ?)',
        undef, 'sysbanview', 'View System Bans', '0' )
        or BAIL_OUT( 'Could not register sysbanview test privilege: ' . $dbh->errstr );
    $fixture_prlid = $dbh->{'mysql_insertid'};
}

# Fixed bandates avoid sleeping for the strict NOW() > bandate comparison.
# No connection-blocking IP or cached sysban types are created.
for my $type ( 'talk_ip_test', 'email_domain' ) {
    $dbh->do(
        "INSERT INTO sysban (what, value, note, bandate, banuntil) "
            . "VALUES (?, ?, ?, NOW() - INTERVAL 1 DAY, NULL)",
        undef, $type, $value, $prefix . $type
    );
    die $dbh->errstr if $dbh->err;
    $bans{$type} = $dbh->{'mysql_insertid'};
}
$dbh->do(
    "INSERT INTO sysban (what, value, note, bandate, banuntil) "
        . "VALUES ('email_domain', ?, ?, NOW() - INTERVAL 2 DAY, NOW() - INTERVAL 1 DAY)",
    undef, $value, $prefix . 'expired'
);
die $dbh->errstr if $dbh->err;

END {
    # Includes successful additions and edits, which retain the unique prefix.
    if ( $dbh && $prefix ) {
        $dbh->do( 'DELETE FROM sysban WHERE note LIKE ?', undef, "$prefix%" );
        $dbh->do(
            "DELETE FROM statushistory WHERE shtype IN ('sysban_add', 'sysban_modify') "
                . 'AND notes LIKE ?',
            undef, "%$prefix%"
        );
    }
    if ( $dbh && @spam_srids ) {
        $dbh->do(
            'DELETE FROM spamreports WHERE srid IN (' . join( ',', map { '?' } @spam_srids ) . ')',
            undef, @spam_srids
        );
    }
    if ($fixture_prlid) {
        $dbh->do( 'DELETE FROM priv_list WHERE prlid = ?', undef, $fixture_prlid )
            or die $dbh->errstr;
    }
}

my $snapshot = sub {
    return $dbh->selectall_arrayref(
        'SELECT banid, what, value, note, bandate, banuntil, status FROM sysban '
            . 'WHERE note LIKE ? ORDER BY banid',
        undef, "$prefix%"
    );
};

is_deeply(
    [ sort( LJ::list_valid_args('sysbanview') ) ],
    [ sort( LJ::list_valid_args('sysban') ) ],
    'both privileges advertise the same types'
);

with_fake_memcache {
    test_psgi $app, sub {
        my $cb = shift;
        my %cookies;
        my $cookie = sub {
            my ($u) = @_;
            return $cookies{ $u->id } if $cookies{ $u->id };
            my $session = LJ::Session->create( $u, exptype => 'short', nolog => 1 )
                or die 'create test session';
            return $cookies{ $u->id } =
                  'ljmastersession='
                . $session->master_cookie_string
                . '; ljloggedin='
                . $session->loggedin_cookie_string;
        };
        my $request = sub {
            my ( $u, $path, $post ) = @_;
            my $url    = 'http://localhost' . $path;
            my $header = $cookie->($u);
            return $cb->( GET $url, Cookie => $header ) unless $post;
            my $form = $cb->( GET 'http://localhost/login', Cookie => $header );
            my ($token) = $form->content =~ /name=['"]lj_form_auth['"][^>]*value=['"]([^'"]+)/;
            die 'authenticated page did not supply a form token' unless $token;
            return $cb->(
                POST $url,
                Cookie  => $header,
                Content => [ lj_form_auth => $token, %$post ]
            );
        };

        for my $role (@roles) {
            my ( $name, $grants, $reads, $writes ) = @$role;
            subtest $name => sub {
                my $u = temp_user();
                for my $grant (@$grants) {
                    $u->grant_priv(@$grant)
                        or BAIL_OUT("Could not grant $grant->[0] for $name");
                }
                my %can_read  = map { $_ => 1 } @$reads;
                my %can_write = map { $_ => 1 } @$writes;
                my $index = $request->( $u, '/admin/sysban' );
                isnt( $index->code, 500, 'index does not fail' );
                if (@$writes) {
                    like( $index->content, qr/name=['"]addnew['"]/, 'writer sees Add New' );
                }
                else {
                    unlike( $index->content, qr/name=['"]addnew['"]/, 'no Add New for readers' );
                }

                for my $type ( 'talk_ip_test', 'email_domain' ) {
                    my $option = qr/<option\b[^>]*value=['"]\Q$type\E['"]/;
                    if ( $can_read{$type} ) {
                        like( $index->content, $option, 'readable type appears in menu' );
                    }
                    else {
                        unlike( $index->content, $option, 'unreadable type absent from menu' );
                    }
                    my $query = $request->( $u, '/admin/sysban', { query => 1, bantype => $type } );
                    isnt( $query->code, 500, "$type query does not fail" );
                    if ( $can_read{$type} ) {
                        like( $query->content, qr/\Q$prefix$type\E/, 'permitted row is visible' );
                    }
                    else {
                        unlike( $query->content, qr/\Q$prefix$type\E/, 'other type is hidden' );
                    }
                    if ( $can_write{$type} ) {
                        like( $query->content, qr/name=['"]modify['"]/, 'writer can modify' );
                    }
                    else {
                        unlike(
                            $query->content,
                            qr/name=['"](?:modify|bandays|note)['"]/,
                            'no write controls without the type-specific write grant'
                        );
                    }

                    my $before = $snapshot->();
                    my $addnew =
                        $request->( $u, '/admin/sysban', { addnew => 1, bantype => $type } );
                    if ( $can_write{$type} ) {
                        like( $addnew->content, qr/name=['"]add['"]/, 'writer can open add form' );
                        like( $addnew->content, $option, 'writable type appears in add menu' );
                    }
                    else {
                        unlike( $addnew->content, qr/name=['"]add['"]/,
                            'add form denied for a type without the write grant' );
                    }
                    next if $can_write{$type};
                    my @attempts = (
                        {
                            add     => 1,
                            bantype => $type,
                            value   => '192.0.2.253',
                            bandays => 0,
                            note    => $prefix . 'denied'
                        },
                        {
                            modify  => 1,
                            bantype => $type,
                            banid   => $bans{$type},
                            expire  => 0,
                            bandays => 'E',
                            value   => $value,
                            note    => $prefix . 'edited'
                        },

                        # Remove an active ban using the UI's "expire now" action.
                        {
                            modify  => 1,
                            bantype => $type,
                            banid   => $bans{$type},
                            expire  => 0,
                            bandays => 'X',
                            value   => $value,
                            note    => $prefix . 'removed'
                        },
                    );
                    for my $post (@attempts) {
                        my $res = $request->( $u, '/admin/sysban', $post );
                        isnt( $res->code, 500, 'forged mutation does not fail internally' );
                        is_deeply( $snapshot->(), $before,
                            'forged mutation leaves all bans unchanged' );
                    }
                }

                if (@$reads) {
                    my $admin = $request->( $u, '/admin/' );
                    like(
                        $admin->content,
                        qr/href=['"]\/admin\/sysban['"]/,
                        'admin index offers sysban page'
                    );
                }

                for my $expired ( 0, 1 ) {
                    my $res = $request->(
                        $u, '/admin/sysban',
                        { queryone => 1, queryvalue => $value, expiredcheck => $expired }
                    );
                    for my $type ( 'talk_ip_test', 'email_domain' ) {
                        if ( $can_read{$type} ) {
                            like( $res->content, qr/\Q$prefix$type\E/,
                                'value lookup includes permitted type' );
                        }
                        else {
                            unlike( $res->content, qr/\Q$prefix$type\E/,
                                'value lookup excludes other type' );
                        }
                    }
                    if ( $expired && $can_read{email_domain} ) {
                        like( $res->content, qr/\Q${prefix}expired\E/,
                            'permitted expired ban is shown' );
                    }
                    else {
                        unlike( $res->content, qr/\Q${prefix}expired\E/,
                            'expired ban stays hidden' );
                    }
                }

                if ( $can_write{talk_ip_test} && !$can_write{email_domain} ) {
                    my $before = $snapshot->();
                    $request->(
                        $u,
                        '/admin/sysban',
                        {
                            modify  => 1,
                            bantype => 'talk_ip_test',
                            banid   => $bans{email_domain},
                            expire  => 0,
                            bandays => 'X',
                            value   => $value,
                            note    => $prefix . 'forged'
                        }
                    );
                    is_deeply( $snapshot->(), $before,
                        'forged type cannot authorize another ban ID' );
                }

                unless (@$writes) {
                    LJ::set_remote($u);
                    is(
                        LJ::Console->run_commands_text(
                            'sysban_add talk_ip_test 192.0.2.253 0 denied'),
                        'error: You are not authorized to run this command.',
                        'read privilege does not authorize console writes'
                    );
                    LJ::set_remote(undef);
                }
            };
        }

        subtest 'stored values and denied types render as text' => sub {
            my $writer = temp_user();
            my $reader = temp_user();
            ok( $writer->grant_priv( 'sysban',     'email_domain' ), 'grant domain writer' );
            ok( $reader->grant_priv( 'sysbanview', 'email_domain' ), 'grant domain reader' );
            my $markup = 'example.<img src=x onerror=window.__sysbanXss=1>';
            my $note   = $prefix . 'html-value';
            my $added  = $request->(
                $writer,
                '/admin/sysban',
                {
                    add     => 1,
                    bantype => 'email_domain',
                    value   => $markup,
                    bandays => 0,
                    note    => $note
                }
            );
            isnt( $added->code, 500, 'normal domain add does not fail internally' );
            my ($id) = $dbh->selectrow_array(
                'SELECT banid FROM sysban WHERE what=? AND value=? AND note=?',
                undef, 'email_domain', $markup, $note );
            ok( $id, 'normal authorized add stores the markup-bearing domain' );
            return unless $id;

            # Listing requires NOW() > bandate, even immediately after creation.
            $dbh->do( 'UPDATE sysban SET bandate=NOW() - INTERVAL 1 SECOND WHERE banid=?',
                undef, $id );
            for my $u ( $reader, $writer ) {
                my $query =
                    $request->( $u, '/admin/sysban', { query => 1, bantype => 'email_domain' } );
                is( $query->code, 200, 'authorized domain query renders' );
                like( $query->content, qr/\Q$note\E/, 'query includes the stored fixture' );
                like(
                    $query->content,
                    qr/example\.&lt;img src=x onerror=window\.__sysbanXss=1&gt;/,
                    'stored markup is visible as escaped text'
                );
                unlike( $query->content, qr/<img\b[^>]*onerror=/i,
                    'stored value cannot create an image element' );
            }

            my $denied = $request->(
                $reader, '/admin/sysban',
                { query => 1, bantype => '<img src=x onerror=window.__sysbanXss=2>' }
            );
            like(
                $denied->content,
                qr/&lt;img src=x onerror=window\.__sysbanXss=2&gt;/,
                'denied type is escaped in the privilege error'
            );
            unlike( $denied->content, qr/<img\b[^>]*onerror=/i,
                'denied type cannot create an image element' );
        };

        subtest 'unknown query types render as text for wildcard readers' => sub {
            my $reader = temp_user();
            ok( $reader->grant_priv( 'sysbanview', '*' ), 'grant wildcard reader' );
            my $markup = '<img src=x onerror=window.__sysbanXss=3>';
            my $query  = $request->( $reader, '/admin/sysban', { query => 1, bantype => $markup } );
            is( $query->code, 200, 'wildcard query of an unknown type renders' );
            like(
                $query->content,
                qr/&lt;img src=x onerror=window\.__sysbanXss=3&gt;/,
                'unknown type is escaped in the no-results message'
            );
            unlike( $query->content, qr/<img\b[^>]*onerror=/i,
                'unknown query type cannot create an image element' );
        };

        subtest 'spam report IP notes follow talk_ip_test read grants' => sub {
            my $journal = temp_user();
            my $clear   = '192.0.2.252';
            for my $ip ( $value, $clear ) {
                $dbh->do(
                    'INSERT INTO spamreports (reporttime, posttime, ip, journalid, posterid, '
                        . 'report_type, subject, body) '
                        . "VALUES (UNIX_TIMESTAMP(), UNIX_TIMESTAMP(), ?, ?, 0, 'comment', ?, ?)",
                    undef, $ip, $journal->id, $prefix . 'spam', 'spam body'
                );
                die $dbh->errstr if $dbh->err;
                push @spam_srids, $dbh->{'mysql_insertid'};
            }
            my $note  = qr/<textarea[^>]*readonly[^>]*>\s*\Q${prefix}talk_ip_test\E/;
            my $box   = qr/name=['"]sysban_ip['"]/;
            my @cases = (
                [ 'type reader',       [ 'sysbanview', 'talk_ip_test' ], 1, 0 ],
                [ 'type writer',       [ 'sysban',     'talk_ip_test' ], 1, 1 ],
                [ 'other-type writer', [ 'sysban',     'email_domain' ], 0, 0 ],
                [ 'other-type reader', [ 'sysbanview', 'email_domain' ], 0, 0 ],
            );
            for my $case (@cases) {
                my ( $name, $grant, $sees_note, $can_ban ) = @$case;
                my $u = temp_user();
                ok( $u->grant_priv( 'siteadmin', 'spamreports' ), "grant spam reports to $name" );
                ok( $u->grant_priv(@$grant), "grant $name" );
                my $banned = $request->( $u, "/admin/spamreports?mode=view&by=ip&what=$value" );
                is( $banned->code, 200, "$name views the banned IP's reports" );
                if ($sees_note) {
                    like( $banned->content, $note, "$name sees the talk_ip_test ban note" );
                }
                else {
                    unlike( $banned->content, qr/\Q${prefix}talk_ip_test\E/,
                        "$name does not see the talk_ip_test ban note" );
                }
                my $open = $request->( $u, "/admin/spamreports?mode=view&by=ip&what=$clear" );
                is( $open->code, 200, "$name views the unbanned IP's reports" );
                if ($can_ban) {
                    like( $open->content, $box, "$name can ban the IP" );
                }
                else {
                    unlike( $open->content, $box, "$name cannot ban the IP" );
                }
            }
        };

        subtest 'anonymous and invalid form-auth requests cannot mutate' => sub {
            my $before    = $snapshot->();
            my $login     = qr{/login\?returnto=(?:%2F|/)admin(?:%2F|/)sysban$};
            my $anonymous = $cb->( GET 'http://localhost/admin/sysban' );
            is( $anonymous->code, 302, 'anonymous view is redirected' );
            like( $anonymous->header('Location'), $login, 'anonymous view is sent to login' );
            my $anon_post = $cb->(
                POST 'http://localhost/admin/sysban',
                Content => [
                    modify  => 1,
                    bantype => 'talk_ip_test',
                    banid   => $bans{talk_ip_test},
                    expire  => 0,
                    bandays => 'X',
                    note    => $prefix . 'anonymous'
                ]
            );
            is( $anon_post->code, 302, 'anonymous mutation is redirected' );
            like( $anon_post->header('Location'), $login, 'anonymous mutation is sent to login' );
            is_deeply( $snapshot->(), $before, 'anonymous mutation leaves all bans unchanged' );
            my $u = temp_user();
            ok( $u->grant_priv( 'sysban', '*' ), 'grant writer for invalid form-auth check' );
            $cb->(
                POST 'http://localhost/admin/sysban',
                Cookie  => $cookie->($u),
                Content => [
                    modify  => 1,
                    bantype => 'talk_ip_test',
                    banid   => $bans{talk_ip_test},
                    expire  => 0,
                    bandays => 'X',
                    note    => $prefix . 'csrf'
                ]
            );
            is_deeply( $snapshot->(), $before,
                'missing form-auth prevents even a writer from mutating' );
        };

        subtest 'existing and mixed administrators retain real writes' => sub {
            for my $role ( grep { @{ $_->[3] } } @roles ) {
                my $u = temp_user();
                ok( $u->grant_priv(@$_), "grant $role->[0]" ) for @{ $role->[1] };
                my $note = $prefix . 'added-' . $u->user;
                my $res  = $request->(
                    $u,
                    '/admin/sysban',
                    {
                        add     => 1,
                        bantype => 'talk_ip_test',
                        value   => '192.0.2.253',
                        bandays => 0,
                        note    => $note
                    }
                );
                isnt( $res->code, 500, 'add request does not fail' );
                my ($id) = $dbh->selectrow_array( 'SELECT banid FROM sysban WHERE note = ?', undef,
                    $note );
                ok( $id, 'ban was really added' );
                $request->(
                    $u,
                    '/admin/sysban',
                    {
                        modify  => 1,
                        bantype => 'talk_ip_test',
                        banid   => $id,
                        expire  => 0,
                        bandays => 'E',
                        value   => '192.0.2.253',
                        note    => $note . '-edited'
                    }
                );
                is(
                    $dbh->selectrow_array( 'SELECT note FROM sysban WHERE banid = ?', undef, $id ),
                    $note . '-edited',
                    'ban note was really edited'
                );
                $request->(
                    $u,
                    '/admin/sysban',
                    {
                        modify  => 1,
                        bantype => 'talk_ip_test',
                        banid   => $id,
                        expire  => 0,
                        bandays => 'X',
                        value   => '192.0.2.253',
                        note    => $note . '-removed'
                    }
                );
                ok(
                    $dbh->selectrow_array(
'SELECT banuntil IS NOT NULL AND banuntil <= NOW() FROM sysban WHERE banid = ?',
                        undef,
                        $id
                    ),
                    'ban was really expired'
                );
            }
        };
    };
};

done_testing();
