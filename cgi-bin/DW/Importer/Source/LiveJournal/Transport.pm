#!/usr/bin/perl
#
# DW::Importer::Source::LiveJournal::Transport
#
# The real network access for the LiveJournal source adapter.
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

package DW::Importer::Source::LiveJournal::Transport;

=head1 NAME

DW::Importer::Source::LiveJournal::Transport - XML-RPC and HTTP for LiveJournal imports

=head1 DESCRIPTION

The source adapter (L<DW::Importer::Source::LiveJournal>) does no I/O of its own: it asks
its transport. This is the transport that talks to the real site. Tests, and anything
else that wants to replay or fake a site, provide an object with the same three methods
instead:

=over

=item C<< xmlrpc( $mode, $hash ) >>

Calls C<LJ.XMLRPC.$mode>, authenticated as the import's user, and returns the result
hashref, or C<< { fault => 1, faultString => '...' } >> if the call failed.

=item C<< get( $url, %agent_options ) >>

Fetches a page. Returns an L<HTTP::Response>.

=item C<< comment_export( $mode, $startid, $numitems, $log ) >>

Fetches one window of the comment export (C<$mode> is C<comment_meta> or
C<comment_body>) and returns its XML, or undef if it could not be fetched.

=back

A transport belongs to one job: it keeps the login session it makes for the comment
export, and writes to the job's log what went wrong with each XML-RPC attempt that got no
usable reply or a status other than 2xx.

Every request it makes is counted and timed (see L<DW::Importer::Metrics>), except in a dry
run.

All three methods use a configured proxy for the source's domain; see
L<DW::Importer::Proxy>.

=cut

use strict;
use warnings;

use Digest::MD5 qw( md5_hex );
use LWP::Protocol::http;
use LWP::UserAgent;
use Time::HiRes ();
use XMLRPC::Lite;

use DW::BlobStore;
use DW::Importer::Metrics;
use DW::Importer::Proxy;

# seconds for the TCP connect, and again for the TLS handshake, of each address; not for reads.
# Through a proxy it covers the connect to the proxy; the tunnelled handshake does not get it.
our $CONNECT_TIMEOUT = 30;

=head2 C<< DW::Importer::Source::LiveJournal::Transport->new( data => $import_data, %opts ) >>

Options: C<dry_run>, and C<logger>, the job's L<DW::Importer::Logger>.

In a dry run the transport reads the comment export cache if there is one but never writes
it: a cache file made by a dry run would be trusted by the real import that follows.

=cut

sub new {
    my ( $class, %args ) = @_;
    return bless { data => $args{data}, dry_run => $args{dry_run}, logger => $args{logger} },
        $class;
}

# runs $code with LWP giving up on a connect after $CONNECT_TIMEOUT. LWP's own timeout
# covers reads too, so the socket gets the request's timeout back once it is connected.
sub _with_connect_timeout {
    my ($code) = @_;

    my $new_socket = \&LWP::Protocol::http::_new_socket;
    no warnings 'redefine';
    local *LWP::Protocol::http::_new_socket = sub {
        my ( $protocol, $host, $port, $timeout ) = @_;
        my $connect = $timeout && $timeout < $CONNECT_TIMEOUT ? $timeout : $CONNECT_TIMEOUT;
        my $sock    = $new_socket->( $protocol, $host, $port, $connect );
        $sock->timeout($timeout);
        return $sock;
    };

    return $code->();
}

# metrics ----------------------------------------------------------------------------

# LWP hands back what it got of a reply that stopped part way. It sets X-Died if reading
# failed, but not if the connection just closed short of Content-Length. Returns why, or
# undef if the reply is all there.
sub _cut_off {
    my ($response) = @_;

    my $cut_off = $response->header('X-Died');
    my ( $got, $length ) = ( length $response->content, $response->content_length );
    $cut_off ||= "connection closed after $got of $length bytes"
        if defined $length && $got < $length;
    return $cut_off;
}

my $TIMED_OUT = qr/timed[ -]?out|\btime[ -]?out\b/i;

# what a request came to, from the response (or, if there is none, the exception).
# $unusable says a successful reply could not be used.
sub _outcome {
    my ( $response, $error, $unusable ) = @_;

    # no response, or one LWP made up to say why there isn't one
    my $internal =
        $response && ( $response->header('Client-Warning') // '' ) eq 'Internal response';
    if ( !$response || $internal ) {
        my $why = ( $response ? $response->status_line : $error ) // '';
        return 'timeout' if $why =~ $TIMED_OUT;
        return 'connect_fail' if $why =~ /can't connect|connection (?:refused|reset)/i;
        return 'error';
    }

    return 'http_' . $response->code unless $response->is_success;
    my $cut_off = _cut_off($response);
    return 'timeout' if $cut_off && $cut_off =~ $TIMED_OUT;
    return $unusable || $response->header('Client-Aborted') || $cut_off ? 'error' : 'ok';
}

# milliseconds since a request began; taken as soon as the fetch returns
sub _ms_since {
    my ($started) = @_;
    return ( Time::HiRes::time() - $started ) * 1000;
}

# counts one request, which took $elapsed milliseconds. Never dies, and leaves $@ alone.
sub _count_request {
    my ( $self, $kind, $elapsed, $response, $error, $unusable ) = @_;
    return if $self->{dry_run};

    local $@;
    eval {
        my @labels = (
            kind     => $kind,
            outcome  => _outcome( $response, $error, $unusable ),
            hostname => $self->{data}->{hostname}
        );
        DW::Importer::Metrics->increment( 'dw.importer.source_request', 1, @labels );
        DW::Importer::Metrics->timing( 'dw.importer.source_request_seconds', $elapsed, @labels );
    };
    return;
}

# XML-RPC ---------------------------------------------------------------------------

# runs the actual request and checks for errors, as well as handling the cases where
# we hit a problem and need to do something about it.  (abort or retry.)
sub _call_helper {
    my ( $self, $xmlrpc, $method, $req, $mode, $hash, $depth ) = @_;

    # bail if depth is 4, obviously something is going terribly wrong
    if ( $depth >= 4 ) {
        return {
            fault       => 1,
            faultString => 'Failed to connect to the server too many times.',
        };
    }

    # call out
    my $res;
    $xmlrpc->transport->http_response(undef);    # a failure mustn't report the last call's
    my $started = Time::HiRes::time();
    eval {
        $res = _with_connect_timeout( sub { $xmlrpc->call( $method, $req ) } );
    };
    my $error = $@;

    $self->_count_request(
        DW::Importer::Metrics->xmlrpc_kind($method),
        _ms_since($started), scalar $xmlrpc->transport->http_response,
        $error, scalar( !$res || $res->fault )
    );

    # an error status is logged even when its body parses and we go on to use it
    $self->_log_failed_attempt( $xmlrpc, $method, $depth + 1, $error )
        unless $res && $xmlrpc->transport->is_success;

    if ( $res && $res->fault ) {
        return {
            fault       => 1,
            faultString => $res->fault->{faultString} || 'Unknown error.',
        };
    }

    # Typically this is timeouts; but since we probably need a new challenge we have to
    # call the xmlrpc method to do the retry. However, if we're actually trying to
    # get a challenge we should call ourselves.
    unless ($res) {
        if ( $method eq 'LJ.XMLRPC.getchallenge' ) {
            return $self->_call_helper( $xmlrpc, $method, $req, $mode, $hash, $depth + 1 );
        }
        else {
            return $self->xmlrpc( $mode, $hash, $depth + 1 );
        }
    }

    return $res->result;
}

# the status line, LWP's X-Died (why reading the reply failed) and the exception are logged
# whole, including any of the reply they quote
sub _log_failed_attempt {
    my ( $self, $xmlrpc, $method, $attempt, $error ) = @_;
    return unless $self->{logger};

    my ( $problem, $status, $died ) = ( 'no response', 'none' );
    if ( my $response = $xmlrpc->transport->http_response ) {
        $problem =
            ( $response->header('Client-Warning') // '' ) eq 'Internal response'
            ? 'connection failed or timed out'
            : !$response->is_success      ? 'HTTP error'
            : $response->header('X-Died') ? 'reply cut off'
            : $error                      ? 'unreadable reply'
            :                               'empty reply';
        $status = $response->status_line;
        $died   = $response->header('X-Died');
    }

    my @errors = grep { $_ } $died, $error;
    chomp @errors;
    $self->{logger}->log( 'XML-RPC %s attempt %d: %s (HTTP status %s)%s',
        $method, $attempt, $problem, $status, join( '', map { ": $_" } @errors ) );
}

# does the challenge response stuff so we never send the user's password or md5 digest
# over the internet.
sub xmlrpc {
    my ( $self, $mode, $hash, $depth ) = @_;
    my $opts = $self->{data};
    $depth ||= 0;

    my $url    = "https://" . ( $opts->{server} || $opts->{hostname} ) . "/interface/xmlrpc";
    my $xmlrpc = XMLRPC::Lite->new;
    $xmlrpc->proxy(
        $url,
        agent    => "$LJ::SITENAME Content Importer ($LJ::ADMIN_EMAIL)",
        ssl_opts => {

            # TLS 1.3 handshakes hang under IO::Socket::SSL 2.098 + OpenSSL 3.0
            # due to session ticket handling (see openssl/openssl#7967). Force
            # TLS 1.2 as a workaround.
            SSL_version => 'TLSv1_2',
        },
    );
    DW::Importer::Proxy->install( $xmlrpc->transport->proxy );    # SOAP's "proxy": its agent

    my $chal;
    while ( !$chal ) {
        my $res =
            $self->_call_helper( $xmlrpc, 'LJ.XMLRPC.getchallenge', undef, undef, undef, $depth );
        if ( $res && $res->{fault} ) {
            return $res;
        }
        $chal = $res->{challenge};
    }

    my $response = md5_hex(
        $chal . ( $opts->{md5password} || $opts->{password_md5} || md5_hex( $opts->{password} ) ) );

    # we have to do this like this so that we don't send the argument if it's not valid
    my %usejournal;
    $usejournal{usejournal} = $opts->{usejournal} if $opts->{usejournal};

    return $self->_call_helper(
        $xmlrpc,
        "LJ.XMLRPC.$mode",
        {
            username       => $opts->{user} || $opts->{username},
            auth_method    => 'challenge',
            auth_challenge => $chal,
            auth_response  => $response,
            %usejournal,
            %{ $hash || {} },
        },
        $mode, $hash, $depth
    );
}

# HTTP ------------------------------------------------------------------------------

sub get {
    my ( $self, $url, %agent ) = @_;

    my $ua = LJ::get_useragent(%agent);
    DW::Importer::Proxy->install($ua);

    my $started = Time::HiRes::time();
    my $response;
    my $returned = eval {
        $response = _with_connect_timeout( sub { $ua->get($url) } );
        1;
    };
    my $error = $@;
    $self->_count_request( 'page', _ms_since($started), $response, $error );
    die $error unless $returned;

    return $response;
}

# comment export --------------------------------------------------------------------

# a login session for the export pages, made once per job
sub session {
    my ($self) = @_;

    return $self->{session} if defined $self->{session};

    my $r = $self->xmlrpc( 'sessiongenerate', { expiration => 'short' } );
    return $self->{session} = ( $r && !$r->{fault} ) ? $r->{ljsession} : undef;
}

sub comment_export {
    my ( $self, $mode, $startid, $numitems, $log ) = @_;
    my $data   = $self->{data};
    my $authas = $data->{usejournal} ? "&authas=$data->{usejournal}" : '';
    my $url =
"https://www.$data->{hostname}/export_comments.bml?get=$mode&startid=$startid&numitems=$numitems&props=1$authas";

    # clear "request" cache of db handles to force revalidation, whenever fetching a block
    # of comments, to avoid possibly using one that was idle too long without testing it.
    $LJ::DBIRole->clear_req_cache();

    # see if the export is cached, in blob storage so that a retry on another host finds it.
    # the cache belongs to one import (import_data_id is part of the key): retries of a job
    # reuse what was already downloaded, which stops a stuck job from hammering the target,
    # but a new import always fetches fresh data.
    my $md5 =
        md5_hex( $url
            . ( $data->{user} || $data->{username} )
            . ( $data->{usejournal} || '' ) . '#'
            . ( $data->{import_data_id} // 0 ) );
    my $key    = "$data->{userid}/$md5";
    my $cached = eval { DW::BlobStore->retrieve( importcache => $key ) };
    if ( $cached && $$cached =~ m!</livejournal>\s*\z! ) {
        $log->( 'Using cached file %s.xml', $md5 );
        return $$cached;
    }

    # an export cached before we checked for this was cut off, so fetch it again
    $log->( 'Ignoring cached file %s.xml: no closing tag in %d bytes', $md5, length $$cached )
        if $cached;

    # hit up the server with the specified information and return the raw content.
    # don't auto-follow redirects: a successful export returns XML directly, so any
    # 3xx means we were bounced (typically to login.bml when the source rejects our
    # session) -- we want to see that explicitly rather than silently fetching the
    # login page and failing the is-it-XML check below.
    my $session = $self->session;
    my $ua      = LWP::UserAgent->new;
    $ua->max_redirect(0);
    DW::Importer::Proxy->install($ua);
    my $request = HTTP::Request->new( GET => $url );
    $request->push_header( Cookie => "ljsession=$session" );

    # try to get the response
    my $started = Time::HiRes::time();
    my $response;
    my $returned = eval {
        $response = _with_connect_timeout( sub { $ua->request($request) } );
        1;
    };
    my $elapsed = _ms_since($started);
    unless ($returned) {
        my $error = $@;
        $self->_count_request( $mode, $elapsed, undef, $error );
        die $error;
    }

    my $xml = $self->_checked_export( $response, $mode, $startid, $log );
    $self->_count_request( $mode, $elapsed, $response, undef, !defined $xml );
    return undef unless defined $xml;

    if ( $self->{dry_run} ) {
        $log->( 'Not writing cache file %s.xml in a dry run', $md5 );
    }
    else {

        # the export is still good if it can't be cached, so a failure only gets logged
        $log->( 'Writing cache file %s.xml', $md5 );
        my $copy = $xml;
        unless ( eval { DW::BlobStore->store( importcache => $key, \$copy ) } ) {
            $log->( 'Could not write cache file %s.xml: %s', $md5, $@ || 'the store refused it' );
        }
    }
    return $xml;
}

# the XML of an export reply, or undef (having logged why) if it isn't a whole export
sub _checked_export {
    my ( $self, $response, $mode, $startid, $log ) = @_;
    my $data = $self->{data};

    # a redirect almost always means the source didn't accept our session and is
    # bouncing us to login -- log where it sent us so this is diagnosable from the logs.
    if ( $response->is_redirect ) {
        my $location = $response->header('Location') || '';
        $log->(
            'comment fetch (%s, startid=%d) from %s redirected: HTTP %s -> %s%s',
            $mode,
            $startid,
            $data->{hostname},
            $response->code,
            $location,
            ( $location =~ m!/login\.bml! ? ' (session not accepted)' : '' )
        );
        return undef;
    }

    # HTTP-level failure (4xx/5xx): log the status and any throttling hint so blocks
    # or rate-limiting on the bulk export endpoint are visible in the import logs.
    if ( $response->is_error ) {
        my $retry = $response->header('Retry-After') || '';
        $log->(
            'comment fetch (%s, startid=%d) from %s failed: HTTP %s %s%s', $mode,
            $startid,                                                      $data->{hostname},
            $response->code,                                               $response->message,
            ( length $retry ? " (Retry-After: $retry)" : '' )
        );
        return undef;
    }

    # a partial reply may not be cached: every retry of this import would reuse it
    if ( my $cut_off = _cut_off($response) ) {
        $log->(
            'comment fetch (%s, startid=%d) from %s cut off: HTTP %s, %s',
            $mode, $startid, $data->{hostname}, $response->code, $cut_off
        );
        return undef;
    }

    # now get the content, ensure it's actually XML
    my $xml = $response->content;
    if ( $xml && $xml =~ m!^<\?xml ! ) {

        # a reply cut off inside a chunk shows only in the document being unfinished
        unless ( $xml =~ m!</livejournal>\s*\z! ) {
            $log->(
                'comment fetch (%s, startid=%d) from %s cut off: HTTP %s, '
                    . 'no closing tag in %d bytes; ends: %s',
                $mode,
                $startid,
                $data->{hostname},
                $response->code,
                length $xml,
                substr( $xml, -200 )
            );
            return undef;
        }
        return $xml;
    }

    # 2xx but the body isn't XML (e.g. an error or login page) -- log enough to tell
    # what came back instead of comment metadata.
    my $snippet = substr( $xml || '', 0, 200 );
    $snippet =~ s/\s+/ /g;
    $log->(
'comment fetch (%s, startid=%d) from %s returned non-XML: HTTP %s, ctype=%s, %d bytes; starts: %s',
        $mode,
        $startid,
        $data->{hostname},
        $response->code,
        $response->content_type || '?',
        length( $xml || '' ),
        $snippet
    );
    return undef;
}

=head1 AUTHORS

=over

=item Mark Smith <mark@dreamwidth.org>

=back

=head1 COPYRIGHT AND LICENSE

Copyright (c) 2026 by Dreamwidth Studios, LLC.

This program is free software; you may redistribute it and/or modify it under
the same terms as Perl itself. For a copy of the license, please reference
'perldoc perlartistic' or 'perldoc perlgpl'.

=cut

1;
