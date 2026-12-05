#!/usr/bin/perl
#
# t/paidstatus-warn-loads.t
#
# The paidstatus worker's expiration warning pass: check that it only loads
# the accounts that are due a warning mail, and that it still sends the same
# mails and records the same lastemail values.
#
# Authors:
#     SAPHID <saphid@users.noreply.github.com>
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
BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test qw(temp_user temp_comm);
use DW::Pay;

{
    no warnings qw(once redefine);
    my $stop = bless {}, 'PaidstatusWarnLoadsTest::Ready';
    local *LJ::DB::disconnect_dbs = sub { die $stop };
    do "$ENV{LJHOME}/bin/worker/paidstatus";
    die $@ || $! || 'Could not load the worker' unless ref $@ eq ref $stop;
}

local $LJ::ACCOUNTS_EMAIL   = 'accounts@example.test';
local $LJ::T_SUPPRESS_EMAIL = 1;

my $dbh = LJ::get_db_writer() or die 'No test database';
my @paidids;

END {
    $dbh->do( 'DELETE FROM dw_paidstatus WHERE userid = ?', undef, $_ ) foreach @paidids;
}

# a paid account expiring in $days days, which was last mailed $lastemail
sub expiring {
    my ( $u, $type, $days, $lastemail ) = @_;
    $u->set_email( $u->user . '@example.test' );
    push @paidids, $u->id;
    DW::Pay::add_paid_time( $u, $type, 1 ) or die DW::Pay::error_text();
    $dbh->do(
        'UPDATE dw_paidstatus SET expiretime = ?, lastemail = ? WHERE userid = ?',
        undef, time() + $days * 86400 - 600,
        $lastemail, $u->id
    );
    die $dbh->errstr if $dbh->err;
    return $u;
}

my %acct = (
    new14     => expiring( temp_user(), 'paid',    10, undef ),
    sent14    => expiring( temp_user(), 'paid',    10, 14 ),
    due3      => expiring( temp_user(), 'paid',    2,  14 ),
    sent3     => expiring( temp_user(), 'paid',    2,  3 ),
    premium3  => expiring( temp_user(), 'premium', 2,  undef ),
    comm14    => expiring( temp_comm(), 'paid',    10, undef ),
    suspended => expiring( temp_user(), 'paid',    10, undef ),
);
$acct{suspended}->update_self( { statusvis => 'S' } );
my %name_of = map { $acct{$_}->id => $_ } keys %acct;

my @maint = ( temp_user(), temp_user() );
foreach my $m (@maint) {
    $m->set_email( $m->user . '@example.test' );
    LJ::set_rel( $acct{comm14}, $m, 'A' );
}

# the worker's phase 3 query, limited to this test's accounts
my $in   = join ', ', ('?') x keys %name_of;
my $rows = $dbh->selectall_arrayref(
    qq{SELECT userid, lastemail, expiretime - UNIX_TIMESTAMP()
       FROM dw_paidstatus
       WHERE permanent = 0 AND
            (expiretime IS NOT NULL AND
             expiretime > UNIX_TIMESTAMP() AND
             expiretime < ( UNIX_TIMESTAMP() + 14*86400 )
           ) AND userid IN ($in)},
    undef, keys %name_of
);
is( scalar @$rows, 7, 'all seven accounts are expiring soon' );

my ( @mail, %loaded );
{
    no warnings qw(once redefine);
    local *LJ::send_mail = sub { push @mail, $_[0]; return 1 };
    my $load_userid = \&LJ::load_userid;
    local *LJ::load_userid = sub {
        $loaded{ $name_of{ $_[0] } }++
            if $name_of{ $_[0] } && ( caller(1) )[3] eq 'main::warn_user';
        goto &$load_userid;
    };

    LJ::start_request();
    warn_user( $dbh, $_ ) foreach @$rows;
}

# warn_user's own loads (the community's maintainer lookups load it again);
# rows are due a mail by lastemail and time left, and the suspended account
# is only skipped once it has been loaded
is_deeply(
    \%loaded,
    { map { $_ => 1 } qw( comm14 due3 new14 premium3 suspended ) },
    'loads only the five accounts due a warning mail, once each'
);

my %to = map { $_->{to} => $_ } @mail;
is_deeply(
    [ sort map { $_->{to} } @mail ],
    [ sort map { $_->email_raw } @acct{qw( new14 due3 premium3 )}, @maint ],
    'mails the same accounts and maintainers, once each'
);

# the body each recipient should get
sub body {
    my ( $key, $touser, $comm ) = @_;
    return LJ::Lang::ml(
        "shop.expiration.$key.body",
        {
            touser        => $touser->display_name,
            sitename      => $LJ::SITENAME,
            accountsemail => $LJ::ACCOUNTS_EMAIL,
            $comm
            ? (
                commname => $comm->display_name,
                shopurl  => "$LJ::SHOPROOT/account?for=gift&user=" . $comm->user
                )
            : ( shopurl => "$LJ::SHOPROOT/account?for=self" ),
        }
    );
}
is_deeply(
    { map { $_ => $to{$_}{body} } keys %to },
    {
        $acct{new14}->email_raw    => body( 'user.14',        $acct{new14} ),
        $acct{due3}->email_raw     => body( 'user.3',         $acct{due3} ),
        $acct{premium3}->email_raw => body( 'user.premium.3', $acct{premium3} ),
        map { $_->email_raw => body( 'comm.14', $_, $acct{comm14} ) } @maint,
    },
    'with the same bodies'
);

my $last =
    $dbh->selectall_hashref( "SELECT userid, lastemail FROM dw_paidstatus WHERE userid IN ($in)",
    'userid', undef, keys %name_of );
is_deeply(
    { map { $name_of{$_} => $last->{$_}{lastemail} } keys %$last },
    {
        new14     => 14,
        sent14    => 14,
        due3      => 3,
        sent3     => 3,
        premium3  => 3,
        comm14    => 14,
        suspended => undef,
    },
    'records the same lastemail values'
);

done_testing;
