#!/usr/bin/perl
#
# Authors:
#      Denise Paolucci <denise@dreamwidth.org>
#      Afuna <coder.dw@afunamatata.com>
#
# Copyright (c) 2014 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

package DW::Controller::Admin::Console;

use strict;
use DW::Controller;
use DW::Routing;
use DW::Template;
use DW::Controller::Admin;
use DW::Auth::Challenge;
use LJ::Console;

# Limit how long a leaked signed token can be used to prefill commands.
use constant EXPIRED_FORM_RECOVERY_WINDOW => 7 * 86400;

=head1 NAME

DW::Controller::Admin::Console - Admin console

=cut

DW::Routing->register_string( "/admin/console/index", \&console_handler );
DW::Controller::Admin->register_admin_page(
    '/',
    path     => 'console/index',
    ml_scope => '/admin/console/index.tt',
);

DW::Routing->register_string( "/admin/console/reference", \&reference_handler, app => 1 );

sub reference_handler {
    my ($opts) = @_;

    my ( $ok, $rv ) = controller();
    return $rv unless $ok;

    my $vars = {
        console_url => LJ::create_url("/admin/console"),

        command_list_html      => LJ::Console->command_list_html,
        command_reference_html => LJ::Console->command_reference_html,
    };
    return DW::Template->render_template( 'admin/console/reference.tt', $vars );
}

sub console_handler {
    my ($opts) = @_;

    # Check form auth here so trusted expired forms can recover their input.
    my ( $ok, $rv ) = controller( form_auth => 0 );
    return $rv unless $ok;

    my $r = $rv->{r};

    my $commands_output;
    my $submitted_commands;
    my $invalid_form;
    if ( $r->did_post ) {
        my $post     = $r->post_args;
        my $commands = $post->{commands};
        if ( LJ::check_form_auth( $post->{lj_form_auth} ) ) {
            $commands_output = LJ::Console->run_commands_html($commands);
        }
        else {
            # Do not turn a forged POST into commands an administrator might run.
            # A signed token for this user can outlive its session or expire.
            my $token = $post->{lj_form_auth} || '';
            my ( undef, $userid ) =
                split /-/, DW::Auth::Challenge->get_attributes($token) || '';
            return error_ml('error.invalidform')
                unless defined $userid && $userid =~ /\A[0-9]+\z/ && $userid == $rv->{remote}->id;

            my $check = { dont_check_count => 1 };
            DW::Auth::Challenge->check( $token, $check );
            return error_ml('error.invalidform')
                unless $check->{valid}
                && time() <= $check->{expires_at} + EXPIRED_FORM_RECOVERY_WINDOW;

            $invalid_form       = 1;
            $submitted_commands = $commands;
        }
    }

    # Browsers drop one newline right after <textarea>, so lead with a sacrificial
    # one; that also keeps a draft of "0" from being lost to html_textarea's ||.
    my $textarea_value = "\n" . ( $submitted_commands // '' );

    my $vars = {
        reference_url => LJ::create_url("/admin/console/reference"),
        form_url      => LJ::create_url(undef),

        show_extended_description => !$r->did_post,
        commands                  => $commands_output,
        submitted_commands        => $textarea_value,
        invalid_form              => $invalid_form,
    };
    return DW::Template->render_template( "admin/console/index.tt", $vars );
}

1;
