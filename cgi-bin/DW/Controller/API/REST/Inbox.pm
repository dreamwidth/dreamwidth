#!/usr/bin/perl
#
# DW::Controller::API::REST::Inbox
#
# REST endpoints for the notification inbox of the account that owns the API key.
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

package DW::Controller::API::REST::Inbox;

use strict;
use warnings;

use JSON;

use DW::Controller::API::REST;
use DW::Inbox::API;

DW::Controller::API::REST->path( 'inbox/inbox.yaml', 1, { get => \&list_items } );
DW::Controller::API::REST->path( 'inbox/item.yaml',  1, { get => \&get_item } );
DW::Controller::API::REST->path( 'inbox/read.yaml',  1, { put => \&set_read } );

# Returns the key owner's inbox, or undef if the account has none.
sub _inbox {
    my ($args) = @_;
    my $u = $args->{user};

    # Rendering (polls, for one) reads the remote user, which must be the owner
    # of the key rather than whoever any cookies belong to.
    LJ::set_remote($u);

    return undef unless $u->can_use_esn;
    return DW::Inbox::API->new($u);
}

sub list_items {
    my ( $self, $args ) = @_;
    my $inbox = _inbox($args) or return $self->rest_error('403');

    my $folder = $args->{query}{folder} // 'all';
    return $self->rest_error( '400', 'Unknown folder.' )
        unless $inbox->valid_folder($folder);

    my ( $items, $next_cursor ) = $inbox->list( $folder, $args->{query}{cursor} );

    return $self->rest_ok(
        {
            items   => $items,
            folders => $inbox->folders,
            defined $next_cursor ? ( next_cursor => $next_cursor ) : (),
        }
    );
}

sub get_item {
    my ( $self, $args ) = @_;
    my $inbox = _inbox($args) or return $self->rest_error('403');
    my $item = $inbox->item( $args->{path}{item_id} ) or return $self->rest_error('410');

    my $context = $inbox->context($item);

    return $self->rest_ok(
        {
            item => $inbox->item_data($item),
            body => $inbox->body($item),
            $context ? ( context => $context ) : (),
        }
    );
}

sub set_read {
    my ( $self, $args ) = @_;
    my $inbox = _inbox($args) or return $self->rest_error('403');
    my $item = $inbox->item( $args->{path}{item_id} ) or return $self->rest_error('410');

    if ( $args->{body}{is_read} ) {
        $item->mark_read;
    }
    else {
        $item->mark_unread;
    }

    return $self->rest_ok(
        {
            is_read => $item->read ? JSON::true : JSON::false,
            folders => $inbox->folders,
        }
    );
}

1;
