#!/usr/bin/perl
#
# This code was forked from the LiveJournal project owned and operated
# by Live Journal, Inc. The code has been modified and expanded by
# Dreamwidth Studios, LLC. These files were originally licensed under
# the terms of the license supplied by Live Journal, Inc, which can
# currently be found at:
#
# http://code.livejournal.org/trac/livejournal/browser/trunk/LICENSE-LiveJournal.txt
#
# In accordance with the original license, this code and all its
# modifications are provided under the GNU General Public License.
# A copy of that license can be found in the LICENSE file included as
# part of this distribution.

package LJ::Sysban;

use strict;
use v5.10;
use Log::Log4perl;
my $log = Log::Log4perl->get_logger(__PACKAGE__);

use LJ::MemCache;

=head1 Methods

=cut

# Temporary ban; just throws it in memcache as a one-off which can
# be used to more scalably determine whether or not a particular
# thing is banned.
sub tempban_create {
    my ( $what, $value, $exptime ) = @_;

    $exptime += time()
        if $exptime < 86400 * 90;

    $log->debug( 'Tempban for ', $what, ' of ', $value, ' until: ', $exptime );

    if ( $what eq 'ip' ) {
        LJ::MemCache::set( "tempban:ip:$value", 1, $exptime );
    }
    elsif ( $what eq 'uniq' ) {
        LJ::MemCache::set( "tempban:uniq:$value", 1, $exptime );
    }
}

# Check if something is temporarily banned. Supports checking if there
# are multiple things to look for and returns 1 if any are banned.
sub tempban_check {
    my ( $what, $values ) = @_;

    die "Invalid $what in tempban" unless $what eq 'ip' || $what eq 'uniq';

    $values = [$values] unless ref $values eq 'ARRAY';

    my $mem = LJ::MemCache::get_multi( map { "tempban:$what:$_" } @$values );

    return 1 if grep { $_ } values %$mem;
    return 0;
}

# <LJFUNC>
# name: LJ::sysban_check
# des: Given a 'what' and 'value', checks to see if a ban exists.
# args: what, value
# des-what: The ban type
# des-value: The value which triggers the ban
# returns: 1 if a ban exists, 0 otherwise
# </LJFUNC>
sub sysban_check {
    my ( $what, $value ) = @_;

    # cache if noanon_ip ban
    if ( $what eq 'noanon_ip' ) {

        my $now          = time();
        my $ip_ban_delay = $LJ::SYSBAN_IP_REFRESH || 120;

        # check memcache first if not loaded
        $LJ::NOANON_IP_BANNED_LOADED = 0 unless defined $LJ::NOANON_IP_BANNED_LOADED;
        unless ( $LJ::NOANON_IP_BANNED_LOADED + $ip_ban_delay > $now ) {
            my $memval = LJ::MemCache::get("sysban:noanon_ip");
            if ($memval) {
                *LJ::NOANON_IP_BANNED        = $memval;
                $LJ::NOANON_IP_BANNED_LOADED = $now;
            }
            else {
                $LJ::NOANON_IP_BANNED_LOADED = 0;
            }
        }

        # is it already cached in memory?
        if ($LJ::NOANON_IP_BANNED_LOADED) {
            return (
                defined $LJ::NOANON_IP_BANNED{$value}
                    && (
                    $LJ::NOANON_IP_BANNED{$value} == 0 ||    # forever
                    $LJ::NOANON_IP_BANNED{$value} > time()
                    )
            );                                               # not-expired
        }

        # set this before the query
        $LJ::NOANON_IP_BANNED_LOADED = time();

        sysban_populate( \%LJ::NOANON_IP_BANNED, "noanon_ip" )
            or return undef $LJ::NOANON_IP_BANNED_LOADED;

        # set in memcache
        LJ::MemCache::set( "sysban:noanon_ip", \%LJ::NOANON_IP_BANNED, $ip_ban_delay );

        # return value to user
        return $LJ::NOANON_IP_BANNED{$value};
    }

    # cache if ip ban
    if ( $what eq 'ip' ) {

        my $now          = time();
        my $ip_ban_delay = $LJ::SYSBAN_IP_REFRESH || 120;

        # check memcache first if not loaded
        $LJ::IP_BANNED_LOADED = 0 unless defined $LJ::IP_BANNED_LOADED;
        unless ( $LJ::IP_BANNED_LOADED + $ip_ban_delay > $now ) {
            my $memval = LJ::MemCache::get("sysban:ip");
            if ($memval) {
                *LJ::IP_BANNED        = $memval;
                $LJ::IP_BANNED_LOADED = $now;
            }
            else {
                $LJ::IP_BANNED_LOADED = 0;
            }
        }

        # is it already cached in memory?
        if ($LJ::IP_BANNED_LOADED) {
            return (
                defined $LJ::IP_BANNED{$value}
                    && (
                    $LJ::IP_BANNED{$value} == 0 ||    # forever
                    $LJ::IP_BANNED{$value} > time()
                    )
            );                                        # not-expired
        }

        # set this before the query
        $LJ::IP_BANNED_LOADED = time();

        sysban_populate( \%LJ::IP_BANNED, "ip" )
            or return undef $LJ::IP_BANNED_LOADED;

        # set in memcache
        LJ::MemCache::set( "sysban:ip", \%LJ::IP_BANNED, $ip_ban_delay );

        # return value to user
        return $LJ::IP_BANNED{$value};
    }

    # cache if uniq ban
    if ( $what eq 'uniq' ) {

        # check memcache first if not loaded
        $LJ::UNIQ_BANNED_LOADED = 0 unless defined $LJ::UNIQ_BANNED_LOADED;
        unless ($LJ::UNIQ_BANNED_LOADED) {
            my $memval = LJ::MemCache::get("sysban:uniq");
            if ($memval) {
                *LJ::UNIQ_BANNED = $memval;
                $LJ::UNIQ_BANNED_LOADED++;
            }
        }

        # is it already cached in memory?
        if ($LJ::UNIQ_BANNED_LOADED) {
            return (
                defined $LJ::UNIQ_BANNED{$value}
                    && (
                    $LJ::UNIQ_BANNED{$value} == 0 ||    # forever
                    $LJ::UNIQ_BANNED{$value} > time()
                    )
            );                                          # not-expired
        }

        # set this now before the query
        $LJ::UNIQ_BANNED_LOADED++;

        sysban_populate( \%LJ::UNIQ_BANNED, "uniq" )
            or return undef $LJ::UNIQ_BANNED_LOADED;

        # set in memcache
        my $exp = 60 * 15;                              # 15 minutes
        LJ::MemCache::set( "sysban:uniq", \%LJ::UNIQ_BANNED, $exp );

        # return value to user
        return $LJ::UNIQ_BANNED{$value};
    }

    # cache if spamreport ban
    if ( $what eq 'spamreport' ) {

        # check memcache first if not loaded
        $LJ::SPAM_BANNED_LOADED = 0
            unless defined $LJ::SPAMREPORT_BANNED_LOADED;
        unless ($LJ::SPAMREPORT_BANNED_LOADED) {
            my $memval = LJ::MemCache::get("sysban:spamreport");
            if ($memval) {
                *LJ::SPAMREPORT_BANNED = $memval;
                $LJ::SPAMREPORT_BANNED_LOADED++;
            }
        }

        # is it already cached in memory?
        if ($LJ::SPAMREPORT_BANNED_LOADED) {
            return (
                defined $LJ::SPAMREPORT_BANNED{$value}
                    && (
                    $LJ::SPAMREPORT_BANNED{$value} == 0 ||    # forever
                    $LJ::SPAMREPORT_BANNED{$value} > time()
                    )
            );                                                # not expired
        }

        # set this now before the query
        $LJ::SPAMREPORT_BANNED_LOADED++;

        sysban_populate( \%LJ::SPAMREPORT_BANNED, "spamreport" )
            or return undef $LJ::SPAMREPORT_BANNED_LOADED;

        # set in memcache
        my $exp = 60 * 30;                                    # 30 minutes
        LJ::MemCache::set( "sysban:spamreport", \%LJ::SPAMREPORT_BANNED, $exp );

        # return value to user
        return $LJ::SPAMREPORT_BANNED{$value};
    }

    # need the db below here
    my $dbr = LJ::get_db_reader();
    return undef unless $dbr;

    # standard check helper
    my $check = sub {
        my ( $wh, $vl ) = @_;

        return $dbr->selectrow_array(
            qq{
                SELECT 1
                FROM sysban
                WHERE status = 'active'
                  AND what = ?
                  AND value = ?
                  AND NOW() > bandate
                  AND (NOW() < banuntil
                       OR banuntil = 0
                       OR banuntil IS NULL)
                LIMIT 1
            }, undef, $wh, $vl
        ) ? 1 : 0;
    };

    # helper variation for matching domain bans and their subdomains
    my $check_subdomains = sub {
        my ($host) = @_;
        return 0 unless defined $host && $host =~ /\./;

        # Match the host and every dot-bounded parent suffix via indexed equality
        # (e.g. foo.bar.org checks foo.bar.org, bar.org, org) instead of a
        # per-row suffix LIKE scan.
        my %seen;
        my @candidates;
        my $add_candidate = sub {
            my ($candidate) = @_;
            return unless length($candidate) && length($candidate) <= 320;
            return if $seen{ lc $candidate }++;
            push @candidates, $candidate;
        };
        $add_candidate->($host);
        while ( $host =~ /\./g ) {
            $add_candidate->( substr( $host, pos($host) ) );
        }
        return 0 unless @candidates;

        my $placeholders = join( ', ', ('?') x @candidates );
        return $dbr->selectrow_array(
            qq{
                SELECT 1
                FROM sysban
                WHERE status = 'active'
                  AND what = ?
                  AND value IN ($placeholders)
                  AND NOW() > bandate
                  AND (NOW() < banuntil
                       OR banuntil = 0
                       OR banuntil IS NULL)
                LIMIT 1
            }, undef, 'email_domain', @candidates
        ) ? 1 : 0;
    };

    # check both ban by email and ban by domain if we have an email address
    if ( $what eq 'email' ) {

        # short out if this email really is banned directly, or if we can't parse it
        return 1 if $check->( 'email', $value );
        return 0 unless $value =~ /@(.+)$/;

        # see if this domain is banned, either directly
        # or else as part of a larger domain ban
        return 1 if $check_subdomains->($1);

        # account for GMail troll tricks
        my @domains = split( /\./, $1 );
        return 0 unless scalar @domains >= 2;
        my $domain = "$domains[-2].$domains[-1]";

        if ( $domain eq "gmail.com" ) {
            my ($user) = ( $value =~ /^(.+)@/ );
            $user =~ s/\.//g;      # strip periods
            $user =~ s/\+.*//g;    # strip plus tags
            return 1 if $check->( 'email', "$user\@$domain" );
        }

        # must not be banned
        return 0;
    }

    # non-ip bans come straight from the db
    return $check->( $what, $value );
}
*LJ::sysban_check = \&sysban_check;

# takes a hashref to populate with 'value' => expiration  pairs
# takes a 'what' to populate the hashref with sysbans of that type
# returns undef on failure, hashref on success
sub sysban_populate {
    my ( $where, $what ) = @_;

    return _db_sysban_populate( $where, $what );
}

sub _db_sysban_populate {
    my ( $where, $what ) = @_;
    my $dbh = LJ::get_db_writer();
    return undef unless $dbh;

    # build cache from db
    my $sth =
        $dbh->prepare( "SELECT value, UNIX_TIMESTAMP(banuntil) "
            . "FROM sysban "
            . "WHERE status='active' AND what=? "
            . "AND NOW() > bandate "
            . "AND (NOW() < banuntil OR banuntil IS NULL)" );
    $sth->execute($what);
    return undef if $sth->err;
    while ( my ( $val, $exp ) = $sth->fetchrow_array ) {
        $where->{$val} = $exp || 0;
    }

    return $where;

}

=head2 C<< LJ::Sysban::list_full_by_type( $what, $limit, $skip ) >>

List the active sysbans of the given type, newest first. If C<$limit> is given,
return at most that many bans, after skipping the newest C<$skip>. Every ban is
its own element, so several bans on the same value are all listed.
Returns an arrayref of hashes in the format:
    { banid => banid, value => value, expire => expiration, note => note }
or undef on failure.

=cut

sub list_full_by_type {
    my ( $what, $limit, $skip ) = @_;
    my $dbh = LJ::get_db_writer();
    return undef unless $dbh;

    my @bind     = ($what);
    my $limitsql = "";
    if ($limit) {
        $limitsql = "LIMIT ? OFFSET ?";
        push @bind, $limit, $skip || 0;
    }

    # banid is unique, so this order is stable across LIMIT/OFFSET pages
    my $sth = $dbh->prepare(
        qq{SELECT banid, value, UNIX_TIMESTAMP(banuntil), note
           FROM sysban
           WHERE status = 'active'
                 AND what = ?
                 AND NOW() > bandate
                 AND ( NOW() < banuntil OR banuntil IS NULL )
           ORDER BY banid DESC
           $limitsql
        }
    );
    $sth->execute(@bind);
    return undef if $sth->err;

    my @bans;
    while ( my ( $banid, $val, $exp, $note ) = $sth->fetchrow_array ) {
        my $data = {
            banid  => $banid || 0,
            value  => $val,
            expire => $exp || 0,
            note   => $note || 0,
        };
        push @bans, $data;
    }

    return \@bans;
}

=head2 C<< LJ::Sysban::populate_full_by_value( $value, @types ) >>

List all sysbans for the given value, of the specified types. This can be used, for example, to limit the sysban to only the privs that this user can see.
Returns a hashref of hashes in the format:
    what => { expire => expiration, note => note, banid => banid }

=cut

sub populate_full_by_value {
    my ( $value, @types ) = @_;
    return _db_sysban_populate_full_by_value( $value, 1, @types );
}

=head2 C<< LJ::Sysban::populate_full_by_value_with_expired( $value, @types ) >>

List all sysbans for the given value, of the specified types, including expired bans.
Returns a hashref of hashes in the format:
    what => { expire => expiration, note => note, banid => banid }

=cut

sub populate_full_by_value_with_expired {
    my ( $value, @types ) = @_;
    return _db_sysban_populate_full_by_value( $value, 0, @types );
}

sub _db_sysban_populate_full_by_value {
    my ( $value, $no_expired, @types ) = @_;
    my $dbh = LJ::get_db_writer();
    return undef unless $dbh;

    my $in_what = "";
    my $has_all = 0;

    $in_what = join ", ", map { $dbh->quote($_) } @types
        unless $has_all;
    $in_what = " AND what IN ( $in_what )"
        if $in_what;

    my $banuntil = $no_expired ? "AND ( NOW() < banuntil OR banuntil IS NULL )" : "";

    # build cache from db
    my $sth = $dbh->prepare(
        qq{SELECT banid, what, UNIX_TIMESTAMP(banuntil), note
           FROM sysban
           WHERE status = 'active'
                 AND value = ?
                 $in_what
                 AND NOW() > bandate
                 $banuntil
        }
    );
    $sth->execute($value);
    return undef if $sth->err;

    my $where;
    while ( my ( $banid, $what, $exp, $note ) = $sth->fetchrow_array ) {
        my $data = {
            banid  => $banid || 0,
            expire => $exp   || 0,
            note   => $note  || 0,
        };
        $where->{$what} //= [];
        push @{ $where->{$what} }, $data;
    }

    return $where;
}

# <LJFUNC>
# name: LJ::Sysban::note
# des: Inserts a properly-formatted row into [dbtable[statushistory]] noting that a ban has been triggered.
# args: userid?, notes, vars
# des-userid: The userid which triggered the ban, if available.
# des-notes: A very brief description of what triggered the ban.
# des-vars: A hashref of helpful variables to log, keys being variable name and values being values.
# returns: nothing
# </LJFUNC>
sub note {
    my ( $userid, $notes, $vars ) = @_;

    $notes .= ":";
    map { $notes .= " $_=$vars->{$_};" if $vars->{$_} } sort keys %$vars;
    LJ::statushistory_add( $userid, 0, 'sysban_trig', $notes );

    return;
}

# <LJFUNC>
# name: LJ::Sysban::block
# des: Notes a sysban in [dbtable[statushistory]] and returns a fake HTTP error message to the user.
# args: userid?, notes, vars
# des-userid: The userid which triggered the ban, if available.
# des-notes: A very brief description of what triggered the ban.
# des-vars: A hashref of helpful variables to log, keys being variable name and values being values.
# returns: nothing
# </LJFUNC>
sub block {
    my ( $userid, $notes, $vars ) = @_;

    note( $userid, $notes, $vars );

    # Response construction is the caller's responsibility (see
    # DW::Controller::Community, DW::Controller::Create, which build their
    # own response after calling this).
    return;
}

# <LJFUNC>
# name: LJ::Sysban::create
# des: creates a sysban.
# args: what, value, bandays, note
# des-what: the criteria we're sysbanning on
# des-value: the value we're banning
# des-bandays: length of sysban (0 for forever)
# des-banseconds: length of sysban in seconds (0 for forever, or at least 2)
# des-exptime: when to expire (unix epoch time)
# des-note: note to go with the ban (optional)
# des-noremote: do not attribute ban to remote
# des-require_audit: fail (and roll back where transactional) if statushistory_add fails
# info: Takes args as a hash.
# returns: BanID on success, error object on failure
# </LJFUNC>
sub create {

    my %opts = @_;

    unless (
           $opts{what}
        && $opts{value}
        && (   defined $opts{bandays}
            || defined $opts{banseconds}
            || defined $opts{exptime} )
        )
    {
        return bless { message => "Wrong arguments passed; should be a hash\n", }, 'ERROR';
    }

    if ( $opts{note} && length( $opts{note} ) > 255 ) {
        return bless { message => "Note too long; must be less than 256 characters\n", }, 'ERROR';
    }

    if ( defined $opts{banseconds} ) {
        unless ( $opts{banseconds} =~ /\A\d+\z/
            && ( $opts{banseconds} == 0 || $opts{banseconds} >= 2 ) )
        {
            return
                bless { message => "banseconds must be 0 or an integer of at least 2 seconds\n", },
                'ERROR';
        }
    }

    my $dbh = LJ::get_db_writer();
    return bless { message => "Cannot connect to database writer\n", }, 'ERROR'
        unless $dbh;

    # strip out leading/trailing whitespace
    $opts{'value'} = LJ::trim( $opts{'value'} );

    my $banuntil = "NULL";
    my @bind     = ( $opts{what}, $opts{value}, $opts{note} );
    if ( $opts{'bandays'} ) {
        $banuntil = "NOW() + INTERVAL " . $dbh->quote( $opts{'bandays'} ) . " DAY";
    }
    elsif ( $opts{banseconds} ) {
        $banuntil = "DATE_ADD(NOW(), INTERVAL ? SECOND)";
        push @bind, $opts{banseconds} + 0;
    }
    elsif ( $opts{exptime} ) {
        $banuntil = "FROM_UNIXTIME(" . ( $opts{exptime} + 0 ) . ")";
    }

    my $in_txn = 0;
    if ( $opts{require_audit} && $dbh->{AutoCommit} ) {
        $in_txn = eval { $dbh->begin_work ? 1 : 0 } ? 1 : 0;
    }

    # do insert
    $dbh->do(
        "INSERT INTO sysban (what, value, note, bandate, banuntil)
              VALUES (?, ?, ?, NOW(), $banuntil)",
        undef, @bind
    );

    if ( $dbh->err ) {
        my $err = $dbh->errstr;
        eval { $dbh->rollback } if $in_txn;
        return bless { message => $err, }, 'ERROR';
    }

    my $banid = $dbh->{'mysql_insertid'};

    my $exptime =
          $opts{bandays}    ? time() + 86400 * $opts{bandays}
        : $opts{banseconds} ? time() + $opts{banseconds}
        : $opts{exptime}    ? $opts{exptime}
        :                     0;

    # log in statushistory
    my $remote       = $opts{noremote}     ? undef                    : LJ::get_remote();
    my $banuntil_log = $exptime            ? LJ::mysql_time($exptime) : "forever";
    my $note_log     = defined $opts{note} ? $opts{note}              : '';

    my $audit_ok = LJ::statushistory_add( 0, $remote, 'sysban_add',
              "banid=$banid; status=active; "
            . "bandate="
            . LJ::mysql_time()
            . "; banuntil=$banuntil_log; "
            . "what=$opts{'what'}; value=$opts{'value'}; "
            . "note=$note_log;" );

    if ( $opts{require_audit} && !$audit_ok ) {
        my $audit_err   = $dbh->errstr || 'statushistory insert failed';
        my $rolled_back = 0;
        if ($in_txn) {
            $rolled_back = eval { $dbh->rollback ? 1 : 0 } ? 1 : 0;
        }
        my $persisted =
            $dbh->selectrow_array( 'SELECT 1 FROM sysban WHERE banid = ?', undef, $banid );
        if ( $rolled_back && !$persisted ) {
            return bless { message => "Audit log failed; ban rolled back ($audit_err)", }, 'ERROR';
        }
        return bless {
            message =>
                "Audit log failed; banid=$banid persisted without statushistory ($audit_err)",
            banid     => $banid,
            persisted => 1,
            },
            'ERROR';
    }

    if ($in_txn) {
        unless ( eval { $dbh->commit } ) {
            my $err = $dbh->errstr || $@ || 'transaction commit failed';
            eval { $dbh->rollback };
            return bless { message => $err, }, 'ERROR';
        }
    }

    # special case: creating ip/uniq/spamreport ban
    ban_do( $opts{what}, $opts{value}, $exptime );

    return $banid;
}

# <LJFUNC>
# name: LJ::Sysban::validate
# des: determines whether a sysban can be added for a given value.
# args: type, value
# des-type: the sysban type we're checking
# des-value: the value we're checking
# returns: nothing on success, error message on failure
# </LJFUNC>
sub validate {
    my ( $what, $value, $opts, $post ) = @_;

    # bail early if the ban already exists
    return "This is already banned"
        if !$opts->{skipexisting} && sysban_check( $what, $value );

    my $validate = {
        'ip' => sub {
            my $ip = shift;

            return "Format: xxx.xxx.xxx.xxx (ip address)"
                unless $ip =~ /^\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\z/;

            for my $ip_re ( keys %LJ::UNBANNABLE_IPS ) {
                next unless $ip =~ $ip_re;
                return
                      "Cannot ban IP "
                    . LJ::ehtml($ip) . ": "
                    . LJ::ehtml( $LJ::UNBANNABLE_IPS{$ip_re} );
            }

            return 0;
        },
        'uniq' => sub {
            my $uniq = shift;
            return $uniq =~ /^[a-zA-Z0-9]{15}$/ ? 0 : "Invalid uniq: must be 15 digits/chars";
        },
        'email' => sub {
            my $email = shift;

            my @err;
            LJ::check_email( $email, \@err, $post );
            return @err ? shift @err : 0;
        },
        'email_domain' => sub {
            my $email_domain = shift;

            if ( $email_domain =~ /^[^@]+\.[^@]+$/ ) {
                return 0;
            }
            else {
                return "Invalid email domain: $email_domain";
            }
        },
        'user' => sub {
            my $user = shift;

            my $u = LJ::load_user($user);
            return $u ? 0 : "Invalid user: $user";
        },
        'pay_cc' => sub {
            my $cc = shift;

            return $cc =~ /^\d{4}-\d{4}$/ ? 0 : "Format: xxxx-xxxx (first four-last four)";

        },
    };

    # aliases to handlers above
    my @map = (
        'pay_user'       => 'user',
        'pay_email'      => 'email',
        'pay_uniq'       => 'uniq',
        'support_user'   => 'user',
        'oauth_consumer' => 'user',
        'support_email'  => 'email',
        'support_uniq'   => 'uniq',
        'lostpassword'   => 'user',
        'talk_ip_test'   => 'ip',
        'invite_user'    => 'user',
        'invite_email'   => 'email',
        'noanon_ip'      => 'ip',
        'spamreport'     => 'user',
        oauth_consumer   => 'user',
    );

    while ( my ( $new, $existing ) = splice( @map, 0, 2 ) ) {
        $validate->{$new} = $validate->{$existing};
    }

    my $check = $validate->{$what} or return "Invalid sysban type";
    return $check->($value);
}

# <LJFUNC>
# name: LJ::Sysban::modify
# des: modifies the expiry or note field of an entry
# args: banid, bandays, expiry, expirenow, note (passed in as hash)
# des-banid: the ban ID we're modifying
# des-bandays: the new expiry
# des-expire: the old expiry
# des-note: the new note (optional)
# des-what: the ban type
# des-value: the ban value
# returns: ERROR object on success, error message on failure
# </LJFUNC>
sub modify {
    my %opts = @_;
    unless ( $opts{'banid'} && defined $opts{'expire'} ) {
        return bless {
            message => "Arguments must be passed as a hash; ban ID and
                        old expiry are required\n",
            },
            'ERROR';
    }

    if ( $opts{note} && length( $opts{note} ) > 255 ) {
        return bless { message => "Note too long; must be less than 256 characters\n", }, 'ERROR';
    }

    my $dbh = LJ::get_db_writer();

    my $banid   = $dbh->quote( $opts{'banid'} );
    my $expire  = $opts{'expire'};
    my $bandays = $opts{'bandays'};

    my $banuntil = "NULL";
    if ($bandays) {
        if ( $bandays eq "E" ) {
            $banuntil = "FROM_UNIXTIME(" . $dbh->quote($expire) . ")"
                unless ( $expire == 0 );
        }
        elsif ( $bandays eq "X" ) {
            $banuntil = "NOW()";
        }
        else {
            $banuntil =
                  "FROM_UNIXTIME("
                . $dbh->quote($expire)
                . ") + INTERVAL "
                . $dbh->quote($bandays) . " DAY";
        }
    }

    $dbh->do(
        "UPDATE sysban SET banuntil=$banuntil,note=?
             WHERE banid=$banid",
        undef, $opts{note}
    );

    if ( $dbh->err ) {
        return bless { message => $dbh->errstr, }, 'ERROR';
    }

    # log in statushistory
    my $remote = LJ::get_remote();
    $banuntil = $opts{'bandays'} ? LJ::mysql_time($expire) : "forever";

    LJ::statushistory_add( 0, $remote, 'sysban_modify',
              "banid=$banid; status=active; "
            . "bandate="
            . LJ::mysql_time()
            . "; banuntil=$banuntil; "
            . "what=$opts{'what'}; value=$opts{'value'}; "
            . "note=$opts{'note'};" );

    return $dbh->{'mysql_insertid'};

}

sub ban_do {
    my ( $what, $value, $until ) = @_;
    my %types = ( ip => 1, uniq => 1, spamreport => 1 );
    return unless $types{$what};

    LJ::MemCache::delete("sysban:$what");

    return 1;
}

sub ban_undo {
    my ( $what, $value ) = @_;
    my %types = ( ip => 1, uniq => 1, spamreport => 1 );
    return unless $types{$what};

    LJ::MemCache::delete("sysban:$what");

    return 1;
}

1;
