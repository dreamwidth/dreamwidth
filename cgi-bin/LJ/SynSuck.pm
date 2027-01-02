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

package LJ::SynSuck;
use strict;
use bytes ();
use HTTP::Message;
use HTTP::Request;
use HTTP::Status;
use IO::Socket::SSL qw(SSL_VERIFY_PEER);
use Log::Log4perl;
use LWP::Protocol::http ();
use Net::HTTP::Methods  ();
use URI;
my $log = Log::Log4perl->get_logger(__PACKAGE__);

use LJ::Utils;
use LJ::Feed;
use LJ::Protocol;
use LJ::ParseFeed;
use LJ::CleanHTML;
use DW::FeedCanonicalizer;
use DW::Importer::Proxy;
use DW::Stats;

sub update_feed {
    my ($urow) = @_;
    return unless $urow;

    my ( $user, $userid, $synurl, $lastmod, $etag, $readers ) =
        map { $urow->{$_} } qw(user userid synurl lastmod etag numreaders);

    # we can't deal with non-visible journals.  try again in a couple
    # hours.  maybe they were unsuspended or whatever.

    my $su = LJ::load_userid($userid);
    return delay( $userid, 120, "non_statusvis_v" )
        unless $su->is_visible;

    my $resp = get_content($urow) or return 0;
    return process_content( $urow, $resp );
}

sub _backoff_multiplier {
    my ($failcount) = @_;
    return 2**( $failcount > 4 ? 4 : $failcount );
}

# Classifies a feed's readership so the scheduler can stop polling feeds nobody
# is looking at. Returns one of:
#   active     - at least one watcher is a visible account active recently
#   no_watchers
#   all_inactive - every watcher is deleted/suspended/expunged or idle too long
#   probe_cap  - gave up after $LJ::SYNSUCK_ACTIVE_READER_PROBES watchers without
#                finding an active one; treated as active so big feeds stay live
sub readership {
    my ($su) = @_;

    my @ids = $su->watched_by_userids;
    return 'no_watchers' unless @ids;

    my $cap   = $LJ::SYNSUCK_ACTIVE_READER_PROBES;
    my @probe = @ids > $cap ? @ids[ 0 .. $cap - 1 ] : @ids;

    my $cutoff  = time() - $LJ::SYNSUCK_INACTIVE_READER_DAYS * 86400;
    my $readers = LJ::load_userids(@probe);
    my @visible = grep { $_ && !$_->is_inactive } map { $readers->{$_} } @probe;

    # one memcache round trip for all of them; misses are loaded one by one
    my $cached = LJ::User->cached_timeactive_multi(@visible);

    foreach my $ru (@visible) {
        my $active = $cached->{ $ru->userid } // $ru->get_timeactive;

        # no clustertrack2 row means they've never logged in since the account
        # was created, so creation time is the best "last active" we have
        $active ||= $ru->timecreate;
        return 'active' if $active && $active >= $cutoff;
    }

    return @ids > $cap ? 'probe_cap' : 'all_inactive';
}

# Picks the number of minutes until the next check. $active_minutes is what the
# caller would use when someone is reading the feed; feeds with no active
# readers get the (much longer) inactive interval instead. A new watch resets
# checknext (see DW::User::Edges::WatchTrust), so waiting that long is safe.
sub reader_interval {
    my ( $su, $active_minutes ) = @_;

    my $class    = readership($su);
    my $inactive = $class eq 'no_watchers' || $class eq 'all_inactive';
    my $minutes  = $inactive ? $LJ::SYNSUCK_INACTIVE_INTERVAL : $active_minutes;

    DW::Stats::increment( 'dw.synsuck.readership', 1, ["class:$class"] );
    DW::Stats::increment( 'dw.synsuck.interval', 1,
        [ 'bucket:' . ( $inactive ? 'inactive' : 'normal' ) ] );
    $log->info( "userid=" . $su->id . ": no active readers ($class), delay=${minutes}m" )
        if $inactive;

    return $minutes;
}

# Statuses where delay() must not look at readership: the success paths have
# already chosen their interval with reader_interval, and the other two are
# transient conditions on our side that say nothing about the feed.
my %NO_READER_CHECK = map { $_ => 1 } qw(ok nonew notmodified non_statusvis_v nodb);

# Adds up to 10% to a delay so feeds checked together don't stay in lockstep.
sub jitter {
    my ($minutes) = @_;
    return $minutes + int( rand( $minutes * 0.1 + 1 ) );
}

sub delay {
    my ( $userid, $minutes, $status, $synurl, $opts ) = @_;
    $opts //= {};
    my $backoff = $opts->{backoff} // 'escalate';

    my $token = defined $synurl ? DW::FeedCanonicalizer::canonicalize($synurl) : undef;
    $token = undef unless LJ::Feed::syndicated_text_fits($token);

    my $dbh = LJ::get_db_writer();

    # 'reset' discards the stored failcount, so only read it for the others
    my $failcount =
        $backoff eq 'reset'
        ? 0
        : $dbh->selectrow_array( "SELECT failcount FROM syndicated WHERE userid=?", undef, $userid )
        || 0;

    if ( $backoff eq 'reset' ) {
        $failcount = 0;
    }
    elsif ( $backoff eq 'escalate' ) {
        $failcount++;
    }

    # 'hold' leaves failcount unchanged

    # apply exponential backoff on escalate/hold (if failcount > 0)
    if ($failcount) {
        $minutes = $minutes * _backoff_multiplier($failcount);

        # cap at 48 hours
        my $max_minutes = 48 * 60;
        $minutes = $max_minutes if $minutes > $max_minutes;
    }

    # a failing feed nobody is reading shouldn't be retried more often than a
    # healthy one; failcount bookkeeping above is unaffected
    if ( !$NO_READER_CHECK{$status} && $minutes < $LJ::SYNSUCK_INACTIVE_INTERVAL ) {
        my $su = LJ::load_userid($userid);
        $minutes = reader_interval( $su, $minutes ) if $su;
    }

    $minutes = jitter($minutes);

    DW::Stats::increment( 'dw.synsuck.check', 1, ["outcome:$status"] );
    $log->info(
        "userid=$userid: status=$status backoff=$backoff failcount=$failcount delay=${minutes}m");

    $dbh->do(
        "UPDATE syndicated SET lastcheck=NOW(), checknext=DATE_ADD(NOW(), "
            . "INTERVAL ? MINUTE), laststatus=?, failcount=?, "
            . "fuzzy_token = COALESCE(?,fuzzy_token) WHERE userid=?",
        undef, $minutes, $status, $failcount, $token, $userid
    );
    return undef;
}

sub max_size {
    my ($u) = @_;                                    # optional user object for feed
    my $max_size = $LJ::SYNSUCK_MAX_SIZE || 3000;    # in kb

    if ( $u && $u->has_priv( "siteadmin", "largefeedsize" ) ) {
        $max_size = $LJ::SYNSUCK_LARGE_MAX_SIZE || 6000;    # in kb
    }

    return 1024 * $max_size;                                # in bytes
}

sub feed_useragent {
    my $ua = LJ::get_useragent(@_);
    DW::Importer::Proxy->install($ua);
    $ua->add_handler(
        response_header => sub {

            # Strip wire headers before LWP attaches its local read diagnostics.
            $_[0]->remove_header( 'Client-Aborted', 'X-Died' );
            return;
        }
    );
    return $ua;
}

sub fetch_feed {
    my ( $ua, $req ) = @_;
    $req->header( 'Accept-Encoding', scalar HTTP::Message::decodable );

    # Capture LWP's own diagnostics after collection, before HTTP appends trailers.
    my $collect = LWP::Protocol::http->can('collect');
    local *LWP::Protocol::http::collect = sub {
        my ( undef, undef, $res ) = @_;
        my $length = $res->header('Content-Length');
        $res                    = $collect->(@_);
        $res->{feed_abort}      = $res->header('Client-Aborted');
        $res->{feed_read_error} = $res->header('X-Died');
        $res->{feed_short_body} =
               defined $length
            && $length =~ /\A[0-9]+\z/
            && bytes::length( $res->content ) < $length;
        return $res;
    };

    my $https = LJ::Feed::https_feed_url( $req->uri );
    return ( $ua->request($req) ) unless $https;

    my $probe = $req->clone;
    $probe->uri($https);
    $probe->remove_header( 'If-Modified-Since', 'If-None-Match' );

    my ( $res, $error );
    {
        # Keep the guard and proxy handlers on this agent, and don't reuse an
        # existing socket or the probe's verification options on later requests.
        local $ua->{ssl_opts} = { %{ $ua->{ssl_opts} || {} } };
        local $ua->{conn_cache};
        $ua->ssl_opts( verify_hostname => 1, SSL_verify_mode => SSL_VERIFY_PEER );

        # Net::HTTP clears this counter on a complete chunked body. EOF with
        # bytes still due can otherwise look like a successful body read to LWP.
        my $read = \&Net::HTTP::Methods::read_entity_body;
        no warnings 'redefine';
        local *Net::HTTP::Methods::read_entity_body = sub {
            my ($socket) = @_;
            my $n = $read->(@_);
            die "EOF within chunk data\n"
                if defined $n && $n == 0 && ( ${*$socket}{http_chunked} // 0 ) > 0;
            return $n;
        };
        $res   = eval { $ua->request($probe) };
        $error = $@;
    }
    die $error if $error && $error !~ /^Client timed out request\b/;

    if ( $error || _transport_failed($res) ) {

        # The proxy would turn a fallback to this host into another HTTPS request.
        return ( $ua->request($req) ) unless DW::Importer::Proxy->proxy_for( $req->uri );
        die $error if $error;
        if ( $res->is_success ) {
            $res->code(RC_BAD_GATEWAY);
            $res->message('Incomplete HTTPS feed response');
        }
        return ($res);
    }

    return ( $res, scalar _confirmed_https_url( $res, $https ), 1 );
}

sub _transport_failed {
    my ($res) = @_;

    if ( $res->is_success ) {
        return   if ( $res->{feed_abort} // '' ) eq 'max_size';
        return 1 if $res->{feed_short_body};
        my $reason = $res->{feed_read_error} // '';
        return $reason =~
            /^(?:(?:Entity body )?read failed:|read timeout\b|Client timed out request\b)/
            || $reason =~ /^(?:EOF when chunk header expected|EOF within chunk data)\b/
            || $reason =~ /^Missing newline after chunk data:/;
    }

    # LWP also labels the private-host guard's 403 as an internal response.
    return
           unless $res->code == RC_INTERNAL_SERVER_ERROR
        && !defined $res->protocol
        && ( $res->header('Client-Warning') // '' ) eq 'Internal response';
    return $res->message =~ /^
        (?: Can't[ ]connect[ ]to[ ] | SSL[ ]upgrade[ ]failed: | Client[ ]timed[ ]out[ ]request\b
          | read[ ]timeout\b | (?:(?:Status[ ]line|Header|Entity[ ]body)[ ])?read[ ]failed: | write[ ]failed:
          | Server[ ]closed[ ]connection[ ]without[ ]sending[ ]any[ ]data[ ]back\b )/x;
}

sub _confirmed_https_url {
    my ( $res, $https ) = @_;
    return unless $res->is_success && !$res->{feed_abort} && !$res->{feed_read_error};

    return unless $res->request->uri->scheme eq 'https';
    for ( my $prev = $res->previous ; $prev ; $prev = $prev->previous ) {

        # Check Location too, since the proxy can upgrade an HTTP redirect.
        my $target = URI->new_abs( $prev->header('Location'), $prev->base );
        return unless $target->scheme eq 'https';
    }
    return $https;
}

sub get_content {
    my ($urow) = @_;

    my ( $user, $userid, $synurl, $lastmod, $etag, $readers ) =
        map { $urow->{$_} } qw(user userid synurl lastmod etag numreaders);

    my $dbh = LJ::get_db_writer();

    # see if things have changed since we last looked and acquired the lock.
    # otherwise we could 1) check work, 2) get lock, and between 1 and 2 another
    # process could do both steps.  we don't want to duplicate work already done.
    my $now_checknext =
        $dbh->selectrow_array( "SELECT checknext FROM syndicated " . "WHERE userid=?",
        undef, $userid );
    return if $now_checknext ne $urow->{checknext};

    my $syn_u       = LJ::load_user($user);
    my $ua          = feed_useragent( role => 'syn_sucker', max_size => max_size($syn_u) );
    my $reader_info = $readers ? "; $readers readers" : "";
    $ua->agent(
        "$LJ::SITENAME ($LJ::ADMIN_EMAIL; for $LJ::SITEROOT/users/$user/" . $reader_info . ")" );

    $log->info("Synsuck: $user ($synurl)");

    my $req = HTTP::Request->new( "GET", $synurl );
    $req->header( 'If-Modified-Since', LJ::time_to_http($lastmod) )
        if $lastmod;
    $req->header( 'If-None-Match', $etag )
        if $etag;

    my ( $res, $https, $used_probe ) = eval { fetch_feed( $ua, $req ) };
    return delay( $userid, 120, "lwp_death" ) if $@;
    return delay( $userid, 60,  "toobig" )
        if $res->is_success && ( $res->{feed_abort} // '' ) eq 'max_size';

    if ( $res->is_error() ) {

        # http error
        $log->warn( "HTTP error for $user: " . $res->status_line() );

        # overload parseerror here because it's already there -- we'll
        # never have both an http error and a parse error on the
        # same request
        $syn_u->set_prop( "rssparseerror", $res->status_line() ) if $syn_u;
        delay( $userid, 3 * 60, "parseerror" );
        return;
    }

    # check if not modified
    if ( $res->code() == RC_NOT_MODIFIED ) {
        $log->debug("$user: not modified");
        my $su = LJ::load_userid($userid);
        return delay( $userid, $su ? reader_interval( $su, 60 ) : 60,
            "notmodified", $synurl, { backoff => 'reset' } );
    }

    return [ $res, scalar $res->decoded_content( charset => 'none' ), $https, $used_probe ];
}

# helper function which takes feed XML
# and returns a list of $num items from the feed
# in proper order
sub parse_items_from_feed {
    my ( $content, $num ) = @_;
    $num ||= 20;
    return ( 0, { type => "noitems" } ) unless defined $content;

    # WARNING: blatant XML spec violation ahead...
    #
    # Blogger doesn't produce valid XML, since they don't handle encodings
    # correctly.  So if we see they have no encoding (which is UTF-8 implictly)
    # but it's not valid UTF-8, say it's Windows-1252, which won't
    # cause XML::Parser to barf... but there will probably be some bogus characters.
    # better than nothing I guess.  (personally, I'd prefer to leave it broken
    # and have people bitch at Blogger, but jwz wouldn't stop bugging me)
    # XML::Parser doesn't include Windows-1252, but we put it in cgi-bin/XML/* for it
    # to find.
    my $encoding = '';
    if ( $content =~ /(<\?xml.+?>)/ && $1 =~ /encoding=([\"\'])(.+?)\1/ ) {
        $encoding = lc($2);
    }
    if ( !$encoding && !LJ::is_utf8($content) ) {
        $content =~ s/\?>/ encoding='windows-1252' \?>/;
    }

    # WARNING: another hack...
    # People produce what they think is iso-8859-1, but they include
    # Windows-style smart quotes.  Check for invalid iso-8859-1 and correct.
    if ( $encoding =~ /^iso-8859-1$/i && $content =~ /[\x80-\x9F]/ ) {

        # They claimed they were iso-8859-1, but they are lying.
        # Assume it was Windows-1252.
        $log->debug("Invalid ISO-8859-1; assuming Windows-1252");
        $content =~ s/encoding=([\"\'])(.+?)\1/encoding='windows-1252'/;
    }

    # ANOTHER hack: if a feed asks for ANSI_v3.4-1968 (ASCII), alias it to us-ascii
    if ( $encoding =~ /^ANSI_X3.4-1968$/i ) {
        $content =~ s/encoding=([\"\'])(.+?)\1/encoding='us-ascii'/;
    }

    # and yet another hack, this time to alias 'ascii' to 'us-ascii'
    if ( $encoding =~ /^ascii$/i ) {
        $content =~ s/encoding=([\"\'])(.+?)\1/encoding='us-ascii'/;
    }

    # parsing time...
    my ( $feed, $error ) = LJ::ParseFeed::parse_feed($content);
    return ( 0, { type => "parseerror", message => $error } ) if $error;

    # another sanity check
    return ( 0, { type => "noitems" } ) unless ref $feed->{items} eq "ARRAY";

    my @items = reverse @{ $feed->{items} };
    unless (@items) {

        # The RSS parser can also accept non-feed XML without recognizing a version.
        my $recognized = $feed->{type} eq 'atom' || $feed->{version};
        return ( 0, { type => "noitems", feed => $recognized ? $feed : undef } );
    }

    # If the feed appears to be datestamped, resort chronologically,
    # from earliest to latest - oldest entries are posted first, below.
    # Work out each item's time once, not on every comparison (and not at
    # all for a single item, which the comparator never saw).
    if ( @items > 1 && $items[0]->{time} ) {
        my @times = map { LJ::mysqldate_to_time( $_->{time} ) } @items;
        @items = @items[ sort { $times[$a] <=> $times[$b] } 0 .. $#items ];
    }

    # take most recent 20
    splice( @items, 0, @items - $num ) if @items > $num;

    return ( 1, { items => \@items, feed => $feed } );
}

sub process_content {
    my ( $urow, $resp ) = @_;

    my ( $res, $content, $https, $used_probe ) = @$resp;
    my ( $user, $userid, $synurl, $lastmod, $etag, $readers, $fuzzy_token ) =
        map { $urow->{$_} } qw(user userid synurl lastmod etag numreaders fuzzy_token);

    my $dbh = LJ::get_db_writer();

    my ( $ok, $rv ) = parse_items_from_feed( $content, 20 );
    if ( $https && $rv->{feed} && LJ::Feed::syndicated_text_fits($https) ) {
        my $changed = $dbh->do(
            'UPDATE syndicated SET synurl=?, lastmod=NULL, etag=NULL '
                . 'WHERE userid=? AND BINARY synurl=?',
            undef, "$https", $userid, $synurl
        );
        if ( !defined $changed ) {
            my $error = $dbh->errstr;
            my $other = $dbh->err == 1062 && LJ::Feed::synurl_owner( $dbh, $https );
            die $error unless $other && $other->{userid} != $userid;
            $log->warn(
                      "HTTPS feed URL $https already belongs to $other->{user} ($other->{userid}); "
                    . "consider merging with $user ($userid)" );
        }
        else {
            return if $changed == 0;    # The source changed while the probe was in flight.
            LJ::MemCache::delete( [ $userid, "synd:$userid" ] );
            LJ::MemCache::delete('popsyn');
            $synurl     = "$https";
            $used_probe = 0;
        }
    }
    unless ($ok) {
        if ( $rv->{type} eq "parseerror" ) {

            # parse error!
            if ( my $error = $rv->{message} ) {
                $log->warn("$user: parse error: $error");
                $error =~ s! at /.*!!;
                $error =~ s/^\n//;       # cleanup of newline at the beginning of the line
                my $syn_u = LJ::load_user($user);
                $syn_u->set_prop( "rssparseerror", $error ) if $syn_u;
            }
            delay( $userid, 3 * 60, "parseerror", $synurl );
            return;
        }
        elsif ( $rv->{type} eq "noitems" ) {
            return delay( $userid, 3 * 60, "noitems", $synurl );
        }
        else {
            $log->warn("$user: unknown error type");
            return delay( $userid, 3 * 60, "unknown" );
        }
    }

    my $feed = $rv->{feed};

    # Eval'd so this failing for some reason doesn't break
    #   the feed
    my $final_url = eval { return $res->request->uri; };
    $feed->{final_url} = $final_url->as_string
        if $final_url;

    my $new_token = DW::FeedCanonicalizer::canonicalize( $synurl, $feed );
    $fuzzy_token = $new_token if LJ::Feed::syndicated_text_fits($new_token);

    my @items = @{ $rv->{items} };

    # delete existing items older than the age which can show on a
    # friends view.
    my $su = LJ::load_userid($userid);

    my $udbh = LJ::get_cluster_master($su);
    unless ($udbh) {
        return delay( $userid, 15, "nodb", undef, { backoff => 'hold' } );
    }

    # TAG:LOG2:synsuck_delete_olderitems
    my $secs = ( $LJ::MAX_FRIENDS_VIEW_AGE || 3600 * 24 * 14 ) + 0;    # 2 week default.
    my $sth = $udbh->prepare( "SELECT jitemid, anum FROM log2 WHERE journalid=? AND "
            . "logtime < DATE_SUB(NOW(), INTERVAL $secs SECOND)" );
    $sth->execute($userid);
    die $udbh->errstr if $udbh->err;
    while ( my ( $jitemid, $anum ) = $sth->fetchrow_array ) {
        if ( LJ::delete_entry( $su, $jitemid, 0, $anum ) ) {
            $log->debug("$user: deleted itemid=$jitemid anum=$anum");
        }
        else {
            $log->warn("$user: failed to delete itemid=$jitemid anum=$anum");
        }
    }

    # determine if link tags are good or not, where good means
    # "likely to be a unique per item".  some feeds have the same
    # <link> element for each item, which isn't good.
    # if we have unique ids, we don't compare link tags

    my ( $compare_links, $have_ids ) = 0;
    {
        my %link_seen;
        foreach my $it (@items) {
            $have_ids = 1 if $it->{'id'};
            next unless $it->{'link'};
            $link_seen{ $it->{'link'} } = 1;
        }
        $compare_links = 1
            if !$have_ids
            and $feed->{'type'} eq 'rss'
            and scalar( keys %link_seen ) == scalar(@items);
    }

    # if we have unique links/ids, load them for syndicated
    # items we already have on the server.  then, if we have one
    # already later and see it's changed, we'll do an editevent
    # instead of a new post.  loaded the first time an item is not
    # yet in synitem, before its digest is recorded and before this
    # fetch posts anything, so fetches with nothing new skip the query.
    my %existing_item = ();
    my $existing_loaded;
    my $load_existing = sub {
        return if $existing_loaded++;
        return unless $have_ids || $compare_links;
        my $p =
            $have_ids
            ? LJ::get_prop( "log", "syn_id" )
            : LJ::get_prop( "log", "syn_link" );
        my $sth = $udbh->prepare(
            "SELECT jitemid, value FROM logprop2 WHERE " . "journalid=? AND propid=? LIMIT 1000" );
        $sth->execute( $su->{'userid'}, $p->{'id'} );
        while ( my ( $itemid, $id ) = $sth->fetchrow_array ) {
            $existing_item{$id} = $itemid;
        }

        # a partial map would post changed items again instead of editing them
        die $udbh->errstr if $udbh->err;
    };

    # post these items
    my $itemcount = scalar @items;
    my $newfeed   = !$su->timeupdate;    # true if never updated before
    my $newcount  = 0;
    my $errorflag = 0;
    my $mindate;                         # "yyyy-mm-dd hh:mm:ss";
    my $notedate = sub {
        my $date = shift;
        $mindate = $date if !$mindate || $date lt $mindate;
    };

    foreach my $it (@items) {

        # remove the SvUTF8 flag.  it's still UTF-8, but
        # we don't want perl knowing that and messing stuff up
        # for us behind our back in random places all over
        # http://zilla.livejournal.org/show_bug.cgi?id=1037
        foreach my $attr (qw(id subject text link author)) {
            next unless exists $it->{$attr} && defined $it->{$attr};
            $it->{$attr} = LJ::no_utf8_flag( $it->{$attr} );
        }

        # duplicate entry detection
        my $dig     = LJ::md5_struct($it)->b64digest;
        my $prevadd = $dbh->selectrow_array(
            "SELECT MAX(dateadd) FROM synitem WHERE " . "userid=? AND item=?",
            undef, $userid, $dig );
        if ($prevadd) {
            $notedate->($prevadd);
            $itemcount--;
            next;
        }

        $load_existing->();
        my $now_dateadd = $dbh->selectrow_array("SELECT NOW()");
        die "unexpected format" unless $now_dateadd =~ /^\d\d\d\d\-\d\d\-\d\d \d\d:\d\d:\d\d$/;

        $dbh->do( "INSERT INTO synitem (userid, item, dateadd) VALUES (?,?,?)",
            undef, $userid, $dig, $now_dateadd );
        $notedate->($now_dateadd);

        $log->debug("$user: $dig - $it->{'subject'}");
        $it->{'text'} =~ s/^\s+//;
        $it->{'text'} =~ s/\s+$//;

        my $author = "";
        if ( defined $it->{author} ) {
            $author =
                "<p class='syndicationauthor'>Posted by " . LJ::ehtml( $it->{author} ) . "</p>";
        }

        my $htmllink;
        if ( defined $it->{'link'} ) {
            $htmllink = "<p class=\"ljsyndicationlink\">"
                . "<a href=\"$it->{'link'}\">$it->{'link'}</a></p>";
        }

        # Show the <guid> link if it's present and different than the
        # <link>.
        # [zilla: 267] Patch: Chaz Meyers <lj-zilla@thechaz.net>
        if (   defined $it->{'id'}
            && $it->{'id'} ne $it->{'link'}
            && $it->{'id'} =~ m!^https?://! )
        {
            $htmllink .=
                "<p class=\"ljsyndicationlink\">" . "<a href=\"$it->{'id'}\">$it->{'id'}</a></p>";
        }

        # rewrite relative URLs to absolute URLs, but only invoke the HTML parser
        # if we see there's some image or link tag, to save us some work if it's
        # unnecessary (the common case)
        if ( $it->{'text'} =~ /<(?:img|a)\b/i ) {

            # TODO: support XML Base?  http://www.w3.org/TR/xmlbase/
            my $base_href = $it->{'link'} || $synurl;
            LJ::CleanHTML::resolve_relative_urls( \$it->{'text'}, $base_href );
        }

        # $own_time==1 means we took the time from the feed rather than localtime
        my ( $own_time, $year, $mon, $day, $hour, $min );

        if (   $it->{'time'}
            && $it->{'time'} =~ m!^(\d\d\d\d)-(\d\d)-(\d\d) (\d\d):(\d\d)! )
        {
            $own_time = 1;
            ( $year, $mon, $day, $hour, $min ) = ( $1, $2, $3, $4, $5 );
        }
        else {
            $own_time = 0;
            my @now = localtime();
            ( $year, $mon, $day, $hour, $min ) =
                ( $now[5] + 1900, $now[4] + 1, $now[3], $now[2], $now[1] );
        }

        # just bail on entries older than two weeks instead of reposting them
        if ($own_time) {
            my $age = time() - LJ::mysqldate_to_time( $it->{'time'} );
            if ( $age > $secs ) {    # $secs is defined waaaaaaaay above
                $itemcount--;
                next;
            }
        }

        $newcount++;                 # we're committed to posting this item now

        my $command = "postevent";
        my $req     = {
            'username' => $user,
            'ver'      => 1,
            'subject'  => $it->{'subject'},
            'event'    => "$author$htmllink$it->{'text'}$htmllink",
            'year'     => $year,
            'mon'      => $mon,
            'day'      => $day,
            'hour'     => $hour,
            'min'      => $min,
            'props'    => {
                'syn_link' => $it->{'link'},
            },
        };
        $req->{'props'}->{'syn_id'} = $it->{'id'}
            if $it->{'id'};

        my $flags = {
            'nopassword'              => 1,
            'allow_truncated_subject' => 1,
            'preserve_syn_subject'    => 1,
        };

        # if the post contains html linebreaks, assume it's preformatted.
        if ( $it->{'text'} =~ /<(?:p|br)\b/i ) {
            $req->{'props'}->{'opt_preformatted'} = 1;
        }

        # If this is a new feed, backdate all but last three items.
        # Note this is a best effort; might not print all three entries
        # if duplicate entries are detected later in the feed.

        $req->{props}->{opt_backdated} = 1
            if $newfeed && ( $itemcount - $newcount ) >= 3;

        # do an editevent if we've seen this item before
        my $id         = $have_ids ? $it->{'id'} : $it->{'link'};
        my $old_itemid = $existing_item{$id};
        if ( $id && $old_itemid ) {
            $newcount--;    # cancel increment above
            $command = "editevent";
            $req->{'itemid'} = $old_itemid;

            # the editevent requires us to resend the date info, which
            # we have to go fetch first, in case the feed doesn't have it

            # TAG:LOG2:synsuck_fetch_itemdates
            unless ($own_time) {
                my $origtime =
                    $udbh->selectrow_array(
                    "SELECT eventtime FROM log2 WHERE " . "journalid=? AND jitemid=?",
                    undef, $su->{'userid'}, $old_itemid );
                $origtime =~ /(\d\d\d\d)-(\d\d)-(\d\d) (\d\d):(\d\d)/;
                $req->{'year'} = $1;
                $req->{'mon'}  = $2;
                $req->{'day'}  = $3;
                $req->{'hour'} = $4;
                $req->{'min'}  = $5;
            }
        }

        my $err;
        my $pres = LJ::Protocol::do_request( $command, $req, \$err, $flags );
        unless ( $pres && !$err ) {
            $log->error("$user: $err");
            $errorflag = 1;

            # Error 503 precedes the journal entry write, but embeds may already exist.
            if ( $command eq 'postevent' && defined $err && $err eq '503' ) {
                $dbh->do( "DELETE FROM synitem WHERE userid=? AND item=? AND dateadd=? LIMIT 1",
                    undef, $userid, $dig, $now_dateadd )
                    or die $dbh->errstr;
            }
        }
    }

    # delete some unneeded synitems.  the limit 1000 is because
    # historically we never deleted and there are accounts with
    # 222,000 items on a myisam table, and that'd be quite the
    # delete hit.
    # the 14 day interval is because if a remote site deleted an
    # entry, it's possible for the oldest item that was previously
    # gone to reappear, and we want to protect against that a
    # little.
    if ($mindate) {
        $dbh->do(
            "DELETE FROM synitem WHERE userid=? AND " . "dateadd < ? - INTERVAL 14 DAY LIMIT 1000",
            undef, $userid, $mindate
        );
    }
    $dbh->do( "UPDATE syndicated SET oldest_ourdate=? WHERE userid=?", undef, $mindate, $userid );

    # bail out if errors, and try again shortly
    if ($errorflag) {
        delay( $userid, 30, "posterror", undef, { backoff => 'hold' } );
        return;
    }

    # update syndicated account's profile if necessary
    $su->preload_props( "url", "urlname" );
    {
        my $title = $feed->{'title'};
        $title = $su->{'user'} unless LJ::is_utf8($title);
        if ( defined $title && $title ne $su->{'name'} ) {
            $title =~ s/[\n\r]//g;
            $su->update_self( { name => $title } );
            $su->set_prop( "urlname", $title );
        }

        my $link = $feed->{'link'};
        if ( $link && $link ne $su->{'url'} ) {
            $su->set_prop( "url", $link );
        }

        my $bio = $su->bio;
        $su->set_bio( $feed->{'description'} )
            unless $bio && $bio =~ /\[LJ:KEEP\]/;

    }

    # Keep the HTTP validators when the HTTPS probe did not change the stored URL.
    my $r_lastmod = $used_probe ? $lastmod : LJ::http_to_time( $res->header('Last-Modified') );
    my $r_etag    = $used_probe ? $etag    : $res->header('ETag');

    # decide when to poll next (in minutes).
    # FIXME: this is super bad.  (use hints in RSS file!)
    my $int       = $newcount ? 30                : 60;
    my $status    = $newcount ? "ok"              : "nonew";
    my $updatenew = $newcount ? ", lastnew=NOW()" : "";

    # update reader count while we're changing things, but not
    # if feed is stale (minimize DB work for inactive things)
    if ( $newcount || !defined $readers ) {
        $readers = $su->watched_by_userids;
    }

    # nobody active is reading this feed: check far less often; jitter keeps
    # feeds fetched together from coming due together again
    $int = jitter( reader_interval( $su, $int ) );

    DW::Stats::increment( 'dw.synsuck.check', 1, ["outcome:$status"] );
    $log->info("userid=$userid: status=$status failcount=0 (reset) delay=${int}m");

    $dbh->do(
        "UPDATE syndicated SET fuzzy_token=?, checknext=DATE_ADD(NOW(), INTERVAL ? MINUTE), "
            . "lastcheck=NOW(), lastmod=?, etag=?, laststatus=?, numreaders=?, failcount=0 $updatenew "
            . "WHERE userid=?",
        undef,
        $fuzzy_token,
        $int,
        $r_lastmod,
        $r_etag,
        $status,
        $readers,
        $userid
    ) or die $dbh->errstr;
    return 1;
}

1;
