#!/usr/bin/perl
#
# DW::Task::SearchCopier
#
# Copies content (entries and comments) into Manticore Search (RT mode) via
# SphinxQL on @LJ::MANTICORE. Schema details worth knowing:
#   - Writes to the dw1 RT index; Manticore auto-assigns doc IDs, so upsert
#     is DELETE+INSERT on the natural key (journalid, jitemid, jtalkid).
#   - Body text is stored uncompressed; Manticore tokenizes it directly.
#   - security_bits is an rt_attr_multi written as a (1,2,3) literal.
#
# Routes to its own SQS queue automatically via class-name derivation
# (DW::Task::SearchCopier -> dw-task-searchcopier).
#
# Arg shape (hashref in args->[0]):
#   { userid => N }                              # full recopy (24h throttled)
#   { userid => N, force => 1 }                  # full recopy, bypass throttle
#   { userid => N, jitemid => J }                # one entry; handles deletes
#   { userid => N, jtalkid => T }                # one comment; handles deletes
#   { userid => N, jitemids => [J1, J2, ...] }   # mass-copy entries (not usually dispatched yet)
#   { userid => N, jtalkids => [T1, T2, ...] }   # mass-copy comments chunk
#   { userid => N, source => 'label' }           # optional provenance for logs
#   { splid => S }                               # one supportlog row -> dwsupport
#   { splid => [S1, S2, ...] }                   # mass-copy supportlog rows -> dwsupport
#
# Support log rows are keyed by splid and live in the dwsupport index rather
# than dw1; that mode is user-independent and skips all the userid logic below.
#
# Authors:
#     Mark Smith <mark@dreamwidth.org>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

package DW::Task::SearchCopier;

use strict;
use v5.10;

use DW::Locker;
use DW::Task;    # must come before `use base` so COMPLETED/FAILED
                 # constants are defined before this file's body
                 # compiles under strict
use DW::TaskQueue;
use base 'DW::Task';

use Log::Log4perl;
my $log = Log::Log4perl->get_logger(__PACKAGE__);

use Carp qw/ croak /;
use DBI;
use Encode;

use constant _CHUNK_SIZE => 1000;

# Manticore SphinxQL connection. No %DBINFO entry exists for Manticore (it
# doesn't speak the full MySQL dialect LJ::get_dbh expects), so we open a raw
# DBI handle against @LJ::MANTICORE and do the SET NAMES dance ourselves.
sub manticore_db {
    $log->logcroak("\@LJ::MANTICORE is not configured.")
        unless @LJ::MANTICORE;

    my ( $host, undef, $sql_port ) = @LJ::MANTICORE;
    my $dbsx = DBI->connect(
        "DBI:mysql:host=$host;port=$sql_port",
        undef, undef,
        {
            RaiseError        => 0,
            AutoCommit        => 1,
            PrintError        => 0,
            mysql_enable_utf8 => 1,
        },
    ) or $log->logcroak("Unable to connect to Manticore search database.");

    $dbsx->do(q{SET NAMES 'utf8'});
    $log->logcroak( $dbsx->errstr ) if $dbsx->err;
    return $dbsx;
}

# Read authoritative account status without replacing cached user objects.
sub _journal_is_deleted {
    my ($u) = @_;
    my $dbw = LJ::get_db_writer()
        or $log->logcroak("Global database writer not available.");
    my ($statusvis) =
        $dbw->selectrow_array( 'SELECT statusvis FROM user WHERE userid = ?', undef, $u->id );
    $log->logcroak( $dbw->errstr ) if $dbw->err;
    $log->logcroak( "Unable to load authoritative status for userid " . $u->id )
        unless defined $statusvis;
    return $statusvis =~ /\A[DXS]\z/ ? 1 : 0;
}

sub _update_deleted_flag {
    my ( $dbsx, $u, $is_deleted, $col, $ids, $extra_where ) = @_;
    my @remaining = @$ids;
    my $extra     = $extra_where ? " AND $extra_where" : '';

    while ( my @chunk = splice( @remaining, 0, _CHUNK_SIZE ) ) {
        $dbsx->do( sprintf 'UPDATE dw1 SET is_deleted = %d WHERE journalid = %d%s AND %s IN (%s)',
            $is_deleted, $u->id, $extra, $col, join( ',', @chunk ) );
        $log->logcroak( $dbsx->errstr ) if $dbsx->err;
    }
}

sub _reconcile_deleted_flag {
    my ( $dbsx, $u, $written_deleted, $col, $ids, $extra_where ) = @_;
    my $last = $written_deleted;

    for ( 1 .. 5 ) {
        my $current = _journal_is_deleted($u);
        return if $current == $last;

        _update_deleted_flag( $dbsx, $u, $current, $col, $ids, $extra_where );
        $last = $current;
    }

    my $final = _journal_is_deleted($u);
    return if $final == $last;
    $log->logcroak( sprintf 'Status kept changing while reconciling search index for %s(%d).',
        $u->user, $u->id );
}

sub work {
    my ( $self, $handle ) = @_;
    my $args = $self->args->[0];

    # Support log entries are keyed by splid and indexed into dwsupport, not by
    # user into dw1 — handle that mode before any of the user-centric logic.
    if ( exists $args->{splid} ) {
        copy_supportlog( $args->{splid} );
        return DW::Task::COMPLETED;
    }

    my $u = LJ::load_userid( $args->{userid} )
        or $log->logcroak("Invalid userid: $args->{userid}.");
    $log->info( "Search copier started for "
            . $u->user . "("
            . $u->id
            . "), source "
            . ( $args->{source} // 'unknown' )
            . "." );
    return DW::Task::COMPLETED unless $u->is_person || $u->is_community;
    return DW::Task::COMPLETED if $u->is_expunged;

    # Operator-configured skip list — journalids in @LJ::SKIP_SEARCH_IMPORT
    # are short-circuited regardless of task type (full recopy, chunk,
    # single-item update). Used to drain queued chunks fast for journals
    # we want to defer.
    if ( @LJ::SKIP_SEARCH_IMPORT
        && grep { $_ == $u->id } @LJ::SKIP_SEARCH_IMPORT )
    {
        $log->info( "Skipping search import for "
                . $u->user . "("
                . $u->id
                . ") (configured in SKIP_SEARCH_IMPORT)." );
        return DW::Task::COMPLETED;
    }

    # We copy comments for paid users, allowing them to search through the
    # comments to their journal.
    my $copy_comments = $u->is_paid ? 1 : 0;

    if ( exists $args->{jitemid} ) {
        $log->info("Requested copy of only entry $args->{jitemid}.");
        copy_entry( $u, $args->{jitemid}, !$copy_comments );
    }
    elsif ( exists $args->{jtalkid} ) {
        $log->info("Requested copy of only comment $args->{jtalkid}.");
        copy_comment( $u, $args->{jtalkid} ) if $copy_comments;
    }
    elsif ( exists $args->{jitemids} ) {
        $log->info("Requested copy of entries @{$args->{jitemids}}.");
        copy_entry( $u, $args->{jitemids}, !$copy_comments );
    }
    else {
        my $comment_chunk = exists $args->{jtalkids};
        return DW::Task::COMPLETED if $comment_chunk && !$copy_comments;

        my $lock_name  = 'search-copy-full:' . $u->id;
        my $lock_class = 'search_copy_full';
        my $copy_kind  = 'full search copy';
        if ($comment_chunk) {
            my ($chunk_start) = @{ $args->{jtalkids} };
            $lock_name  = 'search-copy-comments:' . $u->id . ':' . $chunk_start;
            $lock_class = 'search_copy_comments';
            $copy_kind  = "search comment chunk starting at $chunk_start";
        }
        my $lock = DW::Locker->new->trylock( $lock_name, class => $lock_class );
        unless ($lock) {
            my $message =
                "Unable to lock $copy_kind for userid " . $u->id . ': ' . $DW::Locker::Error;
            $log->logcroak($message) unless defined $handle;
            $log->warn($message);
            return DW::Task::FAILED;
        }

        if ($comment_chunk) {
            $log->info("Requested copy of comments @{$args->{jtalkids}}.");
            copy_comment( $u, $args->{jtalkids} );
            return DW::Task::COMPLETED;
        }

        $log->info("Requested complete recopy of user.");

        # Throttle only after a successful full copy, so failed work can retry.
        # Explicit operator invocations can bypass the throttle with force.
        my $throttle_key = [ $u->id, $lock_name ];
        unless ( $args->{force} ) {
            my $time = LJ::MemCache::get($throttle_key);
            if ( $time && $time > time() - 86400 ) {
                $log->info("Copied less than a day ago. Skipping.");
                return DW::Task::COMPLETED;
            }
        }
        copy_entry( $u, undef, 1 );
        copy_comment($u) if $copy_comments;
        LJ::MemCache::set( $throttle_key, time() );
    }

    return DW::Task::COMPLETED;
}

sub copy_comment {
    my ( $u, $only_jtalkid ) = @_;
    my $dbsx = manticore_db()
        or $log->logcroak("Manticore database not available.");
    my $dbfrom = LJ::get_cluster_master( $u->clusterid )
        or $log->logcroak("User cluster master not available.");

    # If the parameter is not an arrayref, then make it one if it's defined.
    $only_jtalkid = [$only_jtalkid]
        if defined $only_jtalkid && !ref $only_jtalkid;

    # A full comment import. We slice it by 1000 comment groups to make the
    # memory usage something that isn't insane.
    if ( !defined $only_jtalkid ) {
        my $maxid = $dbfrom->selectrow_array( 'SELECT MAX(jtalkid) FROM talk2 WHERE journalid = ?',
            undef, $u->id );
        $log->logcroak( $dbfrom->errstr ) if $dbfrom->err;

        return unless $maxid;

        # Skip comment recopy for journals over the configured size limit.
        # MAX(jtalkid) is a proxy for "how many comments" — close enough
        # for this purpose, since deletion gaps don't meaningfully change
        # the order of magnitude. If $LJ::SEARCH_MAX_COMMENT_RECOPY is
        # unset, no limit is applied.
        if ( defined $LJ::SEARCH_MAX_COMMENT_RECOPY
            && $maxid > $LJ::SEARCH_MAX_COMMENT_RECOPY )
        {
            $log->info( sprintf 'Skipping comment recopy for %s(%d): MAX(jtalkid)=%d > limit %d.',
                $u->user, $u->id, $maxid, $LJ::SEARCH_MAX_COMMENT_RECOPY );
            return;
        }

        # If we have <1000 comments, do the mass-copy immediately to avoid
        # queue overhead.
        if ( $maxid < _CHUNK_SIZE ) {
            $log->info("Short path: doing mass-copy immediately.");
            copy_comment( $u, [ 1 .. $maxid ] );
            $log->info("Done with mass-copy.");
            return;
        }

        # Schedule jobs to do the copying.
        my $n = 0;
        while ( $n < $maxid ) {
            my $m = $n + _CHUNK_SIZE;
            $m = $maxid if $m > $maxid;

            my $h = DW::TaskQueue->dispatch(
                DW::Task::SearchCopier->new(
                    {
                        userid   => $u->id,
                        jtalkids => [ $n + 1 .. $m ],
                        source   => 'masscopy',
                    }
                )
            );
            $log->info(
                "Scheduled mass-copy job for jtalkids " . ( $n + 1 ) . " .. $m: handle = $h." );

            $n = $m;
        }
        $log->info("Done with mass-copy.");
        return;
    }

    # Chunk processor: specific jtalkids.
    my ( $entries, $comments );
    my @delete_jtalkids;
    my $allowpublic = $u->include_in_global_search ? 1 : 0;
    my $is_deleted  = _journal_is_deleted($u);

    my $in = join ',', map { int $_ } @$only_jtalkid;
    $comments = $dbfrom->selectall_hashref(
        qq{SELECT jtalkid, nodeid, state, posterid, UNIX_TIMESTAMP(datepost) AS 'datepost'
           FROM talk2 WHERE journalid = ? AND jtalkid IN ($in)},
        'jtalkid', undef, $u->id
    );
    $log->logcroak( $dbfrom->errstr ) if $dbfrom->err;
    return unless ref $comments eq 'HASH' && %$comments;

    # Now we have some comments, get the parent-entry data we need to build
    # security for the entries they're children of.
    {
        my %jitemids;
        $jitemids{ $comments->{$_}->{nodeid} } = 1 foreach keys %$comments;
        my $inlist = join( ',', map { '?' } keys %jitemids );
        $entries = $dbfrom->selectall_hashref(
            qq{SELECT jitemid, security, allowmask FROM log2
                WHERE journalid = ? AND jitemid IN ($inlist)},
            'jitemid', undef, $u->id, keys %jitemids
        );
        $log->logcroak( $dbfrom->errstr ) if $dbfrom->err;

        foreach my $row ( values %$entries ) {
            $row->{bits} = _security_bits( $row->{security}, $row->{allowmask} );
        }
    }

    # Comment loop. Categorize into delete vs live (with a force_private
    # flag for states we don't want to expose).
    my @jtalkids;
    foreach my $jtalkid ( keys %$comments ) {
        my $state         = $comments->{$jtalkid}->{state};
        my $force_private = 0;

        if ( $state eq 'D' ) {
            push @delete_jtalkids, int($jtalkid);
            next;
        }
        elsif ( $state eq 'S' || ( $state ne 'A' && $state ne 'F' ) ) {

            # If it's screened or in an unexpected state, make it private so
            # only owners can see it.
            $force_private = 1;
        }

        push @jtalkids, [ $jtalkid, $force_private ];
    }

    my @inserted_jtalkids;
    my ( $ins_count, $ins_min, $ins_max ) = ( 0, undef, undef );
    while ( my @items = splice( @jtalkids, 0, _CHUNK_SIZE ) ) {
        last unless @items;

        my @l_jtalkids = map { $_->[0] } @items;
        my %private    = map { $_->[0] => $_->[1] } @items;
        my $in = join ',', @l_jtalkids;

        my $text = $dbfrom->selectall_hashref(
            qq{SELECT jtalkid, subject, body
               FROM talktext2 WHERE journalid = ? AND jtalkid IN ($in)},
            'jtalkid', undef, $u->id
        );
        $log->logcroak( $dbfrom->errstr ) if $dbfrom->err;

        foreach my $jtd ( keys %$text ) {
            my ( $subj, $body ) = ( $text->{$jtd}->{subject}, $text->{$jtd}->{body} );
            LJ::text_uncompress( \$subj );
            $text->{$jtd}->{subject} = Encode::decode( 'utf8', $subj );
            LJ::text_uncompress( \$body );
            $text->{$jtd}->{body} = Encode::decode( 'utf8', $body );
        }

        foreach my $jid ( keys %$text ) {
            my $bits =
                $private{$jid}
                ? [101]
                : ( $entries->{ $comments->{$jid}->{nodeid} }->{bits} // [101] );

            # Upsert via DELETE+INSERT on the natural key. Manticore auto-
            # assigns doc IDs and we never look them up — the (journalid,
            # jitemid, jtalkid) tuple is the logical primary key. Integers
            # are interpolated because Manticore's SphinxQL binds every '?'
            # placeholder as a string and refuses string filters on uint
            # attributes.
            $dbsx->do(
                sprintf(
                    'DELETE FROM dw1 WHERE journalid=%d AND jitemid=%d AND jtalkid=%d',
                    $u->id, $comments->{$jid}->{nodeid}, $jid,
                )
            );
            $log->logcroak( $dbsx->errstr ) if $dbsx->err;

            my $sql = sprintf(
                'INSERT INTO dw1 (journalid, jitemid, jtalkid, poster_id, date_posted,'
                    . ' allow_global_search, is_deleted, security_bits, title, body)'
                    . ' VALUES (%d, %d, %d, %d, %d, %d, %d, %s, ?, ?)',
                $u->id, $comments->{$jid}->{nodeid},
                $jid,
                $comments->{$jid}->{posterid},
                $comments->{$jid}->{datepost},
                $allowpublic, $is_deleted, _mva($bits),
            );
            $dbsx->do( $sql, undef, $text->{$jid}->{subject} // '', $text->{$jid}->{body} // '' );
            $log->logcroak( $dbsx->errstr ) if $dbsx->err;

            push @inserted_jtalkids, int $jid;
            $ins_count++;
            $ins_min = $jid if !defined $ins_min || $jid < $ins_min;
            $ins_max = $jid if !defined $ins_max || $jid > $ins_max;
        }
    }
    if ($ins_count) {
        _reconcile_deleted_flag( $dbsx, $u, $is_deleted, 'jtalkid', \@inserted_jtalkids );
        $log->info( sprintf 'Inserted %d comments (#%d-#%d) for %s(%d).',
            $ins_count, $ins_min, $ins_max, $u->user, $u->id );
    }

    # Deletes are easy...
    if (@delete_jtalkids) {
        my $ct = $dbsx->do(
            sprintf(
                'DELETE FROM dw1 WHERE journalid = %d AND jtalkid IN (%s)',
                $u->id, join( ',', @delete_jtalkids )
            )
        ) + 0;
        $log->logcroak( $dbsx->errstr ) if $dbsx->err;

        $log->info("Actually deleted $ct comments.") if $ct > 0;
    }
}

sub copy_entry {
    my ( $u, $only_jitemid, $skip_comments ) = @_;
    my $dbsx = manticore_db()
        or $log->logcroak("Manticore database not available.");
    my $dbfrom = LJ::get_cluster_master( $u->clusterid )
        or $log->logcroak("User cluster master not available.");

    # If we're being asked to look at one post (or a list of specific posts),
    # that simplifies our processing quite a bit.
    my ( $sx_jitemids, $db_times, %comment_jitemids );
    my ( @copy_jitemids, @delete_jitemids );

    my $jid = int $u->id;    # for interpolation into Manticore queries

    if ($only_jitemid) {
        my @wanted = ref $only_jitemid ? @$only_jitemid : ($only_jitemid);
        my $inlist = join( ',', map { int $_ } @wanted );

        $sx_jitemids = $dbsx->selectall_hashref(
"SELECT id, jitemid FROM dw1 WHERE journalid = $jid AND jitemid IN ($inlist) AND jtalkid = 0",
            'jitemid',
        );
        $log->logcroak( $dbsx->errstr ) if $dbsx->err;

        $db_times = $dbfrom->selectall_hashref(
            qq{SELECT jitemid, UNIX_TIMESTAMP(logtime) AS 'createtime'
               FROM log2 WHERE journalid = ? AND jitemid IN ($inlist)},
            'jitemid', undef, $u->id,
        );
        $log->logcroak( $dbfrom->errstr ) if $dbfrom->err;
    }
    else {
        $sx_jitemids = $dbsx->selectall_hashref(
            "SELECT id, jitemid FROM dw1 WHERE journalid = $jid AND jtalkid = 0", 'jitemid', );
        $log->logcroak( $dbsx->errstr ) if $dbsx->err;

        $db_times = $dbfrom->selectall_hashref(
            q{SELECT jitemid, UNIX_TIMESTAMP(logtime) AS 'createtime'
              FROM log2 WHERE journalid = ?},
            'jitemid', undef, $u->id,
        );
        $log->logcroak( $dbfrom->errstr ) if $dbfrom->err;
    }

    # Everything in log2 we want to (re)copy. %comment_jitemids tracks the
    # set we'll later use for comment discovery.
    foreach my $jitemid ( keys %$db_times ) {
        push @copy_jitemids, $jitemid;
        $comment_jitemids{$jitemid} = 1;
    }

    # Now find deleted posts: anything in dw1 but not in log2.
    foreach my $jitemid ( keys %$sx_jitemids ) {
        next if exists $db_times->{$jitemid};

        push @delete_jitemids, $jitemid;
        $comment_jitemids{$jitemid} = 1;
    }

    # Deletes are easy...
    if (@delete_jitemids) {
        my $ct = $dbsx->do(
            sprintf(
                'DELETE FROM dw1 WHERE journalid = %d AND jtalkid = 0 AND jitemid IN (%s)',
                $jid, join( ',', @delete_jitemids )
            )
        ) + 0;
        $log->logcroak( $dbsx->errstr ) if $dbsx->err;

        $log->info("Actually deleted $ct posts.");
    }

    # Now copy entries. This is not done en-masse since the major case will
    # be after a user already has most of their posts copied and is just
    # updating one or two.
    my $allowpublic = $u->include_in_global_search ? 1 : 0;
    my $is_deleted  = _journal_is_deleted($u);
    my @inserted_jitemids;
    my ( $ins_count, $ins_min, $ins_max ) = ( 0, undef, undef );
    foreach my $jitemid (@copy_jitemids) {
        my $row = $dbfrom->selectrow_hashref(
            q{SELECT l.journalid, l.jitemid, l.posterid, l.security, l.allowmask,
                     UNIX_TIMESTAMP(l.logtime) AS 'date_posted',
                     lt.subject, lt.event
              FROM log2 l INNER JOIN logtext2 lt ON (l.journalid = lt.journalid AND l.jitemid = lt.jitemid)
              WHERE l.journalid = ? AND l.jitemid = ?},
            undef, $u->id, $jitemid,
        );
        $log->logcroak( $dbfrom->errstr ) if $dbfrom->err;

        # Just make sure, in case we don't have a corresponding logtext2 row.
        next unless $row;

        my $bits = _security_bits( $row->{security}, $row->{allowmask} );

        # Very important, the search engine can't index compressed crap...
        foreach (qw/ subject event /) {
            LJ::text_uncompress( \$row->{$_} );

            # Required, we store raw-bytes in our own database but Manticore
            # expects things to be proper UTF-8.
            $row->{$_} = Encode::decode( 'utf8', $row->{$_} );
        }

        # Upsert via DELETE+INSERT on the natural key.
        $dbsx->do(
            sprintf(
                'DELETE FROM dw1 WHERE journalid=%d AND jitemid=%d AND jtalkid=0',
                $jid, $jitemid,
            )
        );
        $log->logcroak( $dbsx->errstr ) if $dbsx->err;

        my $sql =
            sprintf( 'INSERT INTO dw1 (journalid, jitemid, jtalkid, poster_id, date_posted,'
                . ' allow_global_search, is_deleted, security_bits, title, body)'
                . ' VALUES (%d, %d, 0, %d, %d, %d, %d, %s, ?, ?)',
            $jid, $jitemid, $row->{posterid}, $row->{date_posted}, $allowpublic,
            $is_deleted, _mva($bits), );
        $dbsx->do( $sql, undef, $row->{subject} // '', $row->{event} // '' );
        $log->logcroak( $dbsx->errstr ) if $dbsx->err;

        push @inserted_jitemids, int $jitemid;
        $ins_count++;
        $ins_min = $jitemid if !defined $ins_min || $jitemid < $ins_min;
        $ins_max = $jitemid if !defined $ins_max || $jitemid > $ins_max;
    }
    if ($ins_count) {
        _reconcile_deleted_flag( $dbsx, $u, $is_deleted, 'jitemid', \@inserted_jitemids,
            'jtalkid = 0' );
        $log->info( sprintf 'Inserted %d posts (#%d-#%d) for %s(%d).',
            $ins_count, $ins_min, $ins_max, $u->user, $u->id );
    }

    # After entries, if the caller wanted us to, discover and dispatch
    # comment copies for every post we just touched (comments that exist
    # in dw1 for that post plus any in talk2 we haven't seen yet).
    unless ($skip_comments) {
        my %commentids;
        foreach my $jitemid ( keys %comment_jitemids ) {

            # Comments we know about (so we can delete them if they've
            # been removed).
            my $jtalkids = $dbsx->selectcol_arrayref(
                sprintf(
                    'SELECT jtalkid FROM dw1 WHERE journalid = %d AND jitemid = %d AND jtalkid > 0',
                    $jid, int $jitemid,
                )
            );
            $log->logcroak( $dbsx->errstr ) if $dbsx->err;

            if ( $jtalkids && ref $jtalkids eq 'ARRAY' ) {
                $commentids{$_} = 1 foreach @$jtalkids;
            }

            # And this catches comments that we don't know about yet.
            my $jtalkids2 = $dbfrom->selectcol_arrayref(
                q{SELECT jtalkid FROM talk2 WHERE journalid = ? AND nodetype = 'L' AND nodeid = ?},
                undef, $u->id, $jitemid,
            );
            $log->logcroak( $dbfrom->errstr ) if $dbfrom->err;

            if ( $jtalkids2 && ref $jtalkids2 eq 'ARRAY' ) {
                $commentids{$_} = 1 foreach @$jtalkids2;
            }
        }
        my @commentids = keys %commentids;
        while ( my @chunk = splice( @commentids, 0, _CHUNK_SIZE ) ) {
            copy_comment( $u, \@chunk );
        }
    }
}

# Copy one or more supportlog rows into the dwsupport index. splid is the
# Manticore doc id (already unique + monotonic), so a REPLACE keyed on it is
# idempotent — re-running on the same splid just overwrites. The read path
# (DW::Search) reloads message/type from MySQL and rechecks visibility per
# match, so dwsupport only needs the body (for matching) plus the filter
# attributes; we don't store the type here.
sub copy_supportlog {
    my ($splid) = @_;
    my @splids = ref $splid ? @$splid : ($splid);
    @splids = grep { $_ } map { int $_ } @splids;
    return unless @splids;

    my $dbsx = manticore_db()
        or $log->logcroak("Manticore database not available.");
    my $dbr = LJ::get_db_reader()
        or $log->logcroak("Global database reader not available.");

    # timelogged is already an int-unsigned Unix epoch; select it raw. Wrapping
    # it in UNIX_TIMESTAMP() reparses the integer as a datetime and yields 0,
    # which collapses the read path's `ORDER BY touchtime DESC`.
    my $in   = join ',', @splids;
    my $rows = $dbr->selectall_arrayref(
        qq{SELECT splid, spid, timelogged AS touchtime, faqid, userid, message
           FROM supportlog WHERE splid IN ($in)},
        { Slice => {} },
    );
    $log->logcroak( $dbr->errstr ) if $dbr->err;
    return unless $rows && @$rows;

    foreach my $r (@$rows) {
        my $sql = sprintf(
            'REPLACE INTO dwsupport (id, spid, poster_id, faqid, touchtime, body)'
                . ' VALUES (%d, %d, %d, %d, %d, ?)',
            $r->{splid},
            ( $r->{spid}      // 0 ),
            ( $r->{userid}    // 0 ),
            ( $r->{faqid}     // 0 ),
            ( $r->{touchtime} // 0 ),
        );
        $dbsx->do( $sql, undef, $r->{message} // '' );
        $log->logcroak( $dbsx->errstr ) if $dbsx->err;
    }

    $log->info( sprintf 'Indexed %d supportlog row(s) into dwsupport.', scalar @$rows );
}

# -----------------------------------------------------------------------------
# Helper: multi-value attribute literal for SphinxQL INSERT.
# rt_attr_multi columns are written as a parenthesized list: (1,2,3). Assumes
# all ints — security_bits is the only MVA we use.
# -----------------------------------------------------------------------------

sub _mva {
    return '(' . join( ',', @{ $_[0] } ) . ')';
}

# -----------------------------------------------------------------------------
# Compute the security_bits MVA for an entry/comment from its log2 (security,
# allowmask). This is the sole encoder; the DW::Search query side must match it.
#
#   public                     -> [102]
#   private                    -> [101]
#   usemask, allowmask == 0    -> [101]   (auto-converted to private: no groups)
#   usemask, allowmask == 1    -> [0]     (bit_breakdown(1); the access list)
#   usemask, custom filter     -> [<bits>=1] (bit_breakdown; groups live at bit>=1)
#
# usemask entries carry NO 101/102 discriminator -- their bits are purely
# bit_breakdown(allowmask). 0 is therefore a legitimate bit (the default access
# group), which is why DW::Search must not treat a stored 0 as garbage.
#
# Takes ($security, $allowmask), returns an arrayref of int bits. Pure: no DB,
# no side effects on its arguments.
# -----------------------------------------------------------------------------

sub _security_bits {
    my ( $security, $allowmask ) = @_;
    $allowmask += 0;

    # Auto-convert usemask-with-no-groups to private.
    $security = 'private' if $security eq 'usemask' && $allowmask == 0;

    # We need extra security bits for some metadata. We have to do this this
    # way because it makes it easier to later do searches on various
    # combinations of things at the same time. Also, even though these are
    # bits, we're not going to ever use them as actual bits.
    my @extrabits;
    push @extrabits, 101 if $security eq 'private';
    push @extrabits, 102 if $security eq 'public';

    return [ LJ::bit_breakdown($allowmask), @extrabits ];
}

1;
