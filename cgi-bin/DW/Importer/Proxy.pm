#!/usr/bin/perl
#
# DW::Importer::Proxy
#
# Sends importer requests for configured source domains through an HTTP proxy, and
# makes them offer ALPN, which LiveJournal requires.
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

package DW::Importer::Proxy;

=head1 NAME

DW::Importer::Proxy - reach import sources, through an HTTP proxy if configured

=head1 SYNOPSIS

    DW::Importer::Proxy->install($ua);

=head1 DESCRIPTION

When C<%LJ::IMPORTER_PROXY> has entries, C<install> makes the agent send each request
whose host is one of its domains, or a subdomain of one, through that domain's proxy,
redirects included. An http URL is fetched as https, so the proxy only ever sees CONNECT.
Requests to other hosts go direct.

With no entries, requests go direct.

Either way, the agent's TLS handshakes offer ALPN (C<http/1.1>). LiveJournal drops
handshakes that don't, without replying.

A proxy URL may carry credentials (C<http://user:password@host:port>, percent-encoded where
needed), which LWP sends with the CONNECT as basic auth.

=cut

use strict;
use warnings;

use URI;

sub install {
    my ( $class, $ua ) = @_;
    $ua->ssl_opts( SSL_alpn_protocols => ['http/1.1'] );
    $ua->add_handler( request_prepare => \&_route ) if %LJ::IMPORTER_PROXY;
}

# the proxy configured for $uri's host, if there is one
sub proxy_for {
    my ( $class, $uri ) = @_;
    return undef unless $uri->can('host');

    my $host = lc $uri->host;
    my ($domain) = grep { $host =~ /(?:^|\.)\Q$_\E$/ } keys %LJ::IMPORTER_PROXY;
    return $domain && $LJ::IMPORTER_PROXY{$domain};
}

sub _route {
    my ($request) = @_;
    my $uri       = $request->uri;
    my $proxy     = __PACKAGE__->proxy_for($uri) or return;

    $request->uri( 'https:' . $uri->opaque ) if $uri->scheme eq 'http';

    # where LWP keeps the proxy for a request; its own $ua->proxy can't choose by domain
    $request->{proxy} = URI->new($proxy);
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
