#!/usr/bin/perl
#
# DW::Importer::Proxy
#
# Sends importer requests for configured source domains through an HTTP proxy.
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

DW::Importer::Proxy - reach import sources through an HTTP proxy

=head1 SYNOPSIS

    DW::Importer::Proxy->install( $ua, $url );    # $url: what $ua is about to fetch

=head1 DESCRIPTION

If the URL's host is a domain in C<%LJ::IMPORTER_PROXY>, or a subdomain of one, C<install>
makes the agent send its requests for such hosts through the domain's proxy. An http URL is
fetched as https, so the proxy only ever sees CONNECT. Redirects are treated the same way,
and one that leads elsewhere goes direct.

For any other URL, C<install> does not touch the agent.

A proxy URL may carry credentials (C<http://user:password@host:port>, percent-encoded where
needed), which LWP sends with the CONNECT as basic auth.

=cut

use strict;
use warnings;

use URI;

sub install {
    my ( $class, $ua, $url ) = @_;
    $ua->add_handler( request_prepare => \&_route ) if _proxy_for( URI->new($url) );
}

# the proxy configured for $uri's host, if there is one
sub _proxy_for {
    my ($uri) = @_;
    return undef unless $uri->can('host');

    my $host = lc $uri->host;
    my ($domain) = grep { $host =~ /(?:^|\.)\Q$_\E$/ } keys %LJ::IMPORTER_PROXY;
    return $domain && $LJ::IMPORTER_PROXY{$domain};
}

sub _route {
    my ($request) = @_;
    my $uri       = $request->uri;
    my $proxy     = _proxy_for($uri) or return;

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
