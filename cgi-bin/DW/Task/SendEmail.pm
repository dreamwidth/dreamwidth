#!/usr/bin/perl
#
# DW::Task::SendEmail
#
# Worker to send emails.
#
# Authors:
#     Mark Smith <mark@dreamwidth.org>
#
# Copyright (c) 2019 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

package DW::Task::SendEmail;

use strict;
use v5.10;
use Log::Log4perl;
my $log = Log::Log4perl->get_logger(__PACKAGE__);

use Carp qw/ croak /;
use Digest::MD5 qw/ md5_hex /;
use Net::SMTP;

use LJ::MemCache;

use base 'DW::Task';

my $smtp;
my $last_email    = 0;
my $email_counter = 0;

sub validate_config {
    my ( $class, %config ) = @_;
    croak 'SMTP_SERVER requires hostname.' unless $config{hostname};
    croak 'SMTP_SERVER port must be between 1 and 65535.'
        if defined $config{port}
        && ( $config{port} !~ /^\d+$/ || $config{port} < 1 || $config{port} > 65535 );
    croak 'SMTP_SERVER username and password must both be provided or both omitted.'
        if !!$config{username} != !!$config{password};
    return 1;
}

sub work {
    my ( $self, $handle ) = @_;

    my $failed = sub {
        my ( $fmt, @args ) = @_;
        $log->error( sprintf( $fmt, @args ) );
        $smtp = undef;
        Log::Log4perl::MDC->remove;
        return DW::Task::FAILED;
    };

    my $permanent_failure = sub {
        my ( $fmt, @args ) = @_;
        $log->error( sprintf( $fmt, @args ) );
        $smtp = undef;
        Log::Log4perl::MDC->remove;
        return DW::Task::COMPLETED;
    };

    # Refresh the SMTP client if we don't have one or we haven't sent an email in
    # more than 10 seconds
    if ( ( $email_counter++ % 30 == 0 ) || ( time() - $last_email > 10 ) || !defined $smtp ) {

        # Check if SMTP server is configured
        unless ( $LJ::SMTP_SERVER{hostname} ) {
            return $failed->(
                "SMTP server not configured. Please set up %SMTP_SERVER in your config.");
        }

        eval { __PACKAGE__->validate_config(%LJ::SMTP_SERVER) };
        return $failed->( "Invalid SMTP configuration: %s", $@ ) if $@;

        $smtp = Net::SMTP->new(
            Host    => $LJ::SMTP_SERVER{hostname},
            Port    => $LJ::SMTP_SERVER{port} || 587,
            Timeout => 60,
        );
        return $failed->("Temporary failure connecting to $LJ::SMTP_SERVER{hostname}, will retry.")
            unless $smtp;

        # Start TLS unless disabled.
        unless ( $LJ::SMTP_SERVER{plaintext} ) {
            return $failed->("SMTP STARTTLS failed; refusing to send credentials or mail.")
                unless $smtp->starttls();
        }

        # Only try auth if we have username/pw configured for mail server
        if ( $LJ::SMTP_SERVER{username} && $LJ::SMTP_SERVER{password} ) {

            # Capture the server's response on failure so we can distinguish a
            # real credential rejection (535) from temporary throttling (454).
            unless ( $smtp->auth( $LJ::SMTP_SERVER{username}, $LJ::SMTP_SERVER{password} ) ) {
                my $resp = eval { $smtp->code . ' ' . $smtp->message } || '(no response)';
                chomp $resp;
                return $failed->(
                    "Couldn't authenticate to $LJ::SMTP_SERVER{hostname}: %s, will retry.", $resp
                );
            }
        }
    }
    $last_email = time();

    my $args     = $self->args->[0];
    my $env_from = $args->{env_from};    # Envelope From
    my $rcpts    = $args->{rcpts};       # arrayref of recipients
    my $body     = $args->{data};

    # The caller may have passed us a logger_mdc hashref, in which case we should use
    # that to configure the logger vars
    if ( ref $args->{logger_mdc} eq 'HASH' ) {
        foreach my $key ( keys %{ $args->{logger_mdc} } ) {
            Log::Log4perl::MDC->put( $key, $args->{logger_mdc}->{$key} );
        }
    }

    unless ( ref $rcpts eq 'ARRAY' && @$rcpts ) {
        $log->warn(
            sprintf(
'Dropping email task with no recipients (rcpts_type=%s has_env_from=%d has_data=%d)',
                defined $rcpts ? ( ref($rcpts) || 'scalar' ) : 'undef',
                defined $env_from && length $env_from ? 1 : 0,
                defined $body     && length $body     ? 1 : 0,
            )
        );
        DW::Stats::increment( 'dw.email.sent', 1, [ 'status:empty', 'via:smtp' ] );
        Log::Log4perl::MDC->remove;
        return DW::Task::COMPLETED;
    }

    # Drop any recipient domains that we don't support/aren't allowed, and don't allow
    # duplicate emails within 24 hours
    my @allowed;
    foreach my $rcpt (@$rcpts) {
        my ($domain) = ( defined $rcpt && $rcpt =~ /@(.+?)$/ ) ? ($1) : ();
        unless ($domain) {
            $log->error( 'Invalid email address: ', defined $rcpt ? $rcpt : '(undef)' );
            DW::Stats::increment( 'dw.email.sent', 1, [ 'status:invalid', 'via:smtp' ] );
            next;
        }

        if ( exists $LJ::DISALLOW_EMAIL_DOMAIN{$domain} ) {
            $log->info( 'Disallowing email to: ', $rcpt );
            DW::Stats::increment( 'dw.email.sent', 1, [ 'status:disallowed', 'via:smtp' ] );
            next;
        }

        push @allowed, $rcpt;
    }

    # Stupid hack to prevent spamming people, check memcache to see if we've sent this
    # email already to these users
    my %recipients;
    if (@allowed) {
        my $body_md5 = md5_hex($body);
        my %key_for  = map { $_ => "email:" . md5_hex($_) . ":$body_md5" } @allowed;
        my $sent     = LJ::MemCache::get_multi( values %key_for ) || {};

        foreach my $rcpt (@allowed) {
            if ( $sent->{ $key_for{$rcpt} } ) {
                $log->debug( 'Duplicate email, skipping to: ', $rcpt );
                DW::Stats::increment( 'dw.email.sent', 1, [ 'status:duplicate', 'via:smtp' ] );
            }
            else {
                # Store the address we're sending to as well as the key to set in MemCache
                # when we've successfully sent it (so we don't duplicate later).
                $recipients{$rcpt} = $key_for{$rcpt};
            }
        }
    }

    unless (%recipients) {
        $log->debug('No valid recipients, dropping email. ');
        Log::Log4perl::MDC->remove;
        return DW::Task::COMPLETED;
    }

    $log->debug( 'Sending email to: ', join( ', ', keys %recipients ) );

    # remove bcc
    $body =~ s/^(.+?\r?\n\r?\n)//s;
    my $headers = $1;
    $headers =~ s/^bcc:.+\r?\n//mig;

    # unless they specified a message ID, let's prepend our own:
    unless ( $headers =~ m!^message-id:.+!mi ) {
        my ($this_domain) = $env_from =~ /\@(.+)/;
        my $hstr = substr( md5_hex($handle), 0, 12 );
        $headers = "Message-ID: <dw-$hstr\@$this_domain>\r\n" . $headers;
    }

    # Tag the message with the SES configuration set (if configured) so SES
    # emits per-message sending events (delivery/bounce/reject/complaint) to the
    # config set's event destination. No-op when unset.
    if ( $LJ::SES_CONFIGURATION_SET && $headers !~ m!^x-ses-configuration-set:!mi ) {
        $headers = "X-SES-CONFIGURATION-SET: $LJ::SES_CONFIGURATION_SET\r\n" . $headers;
    }

    my $details = sub {
        return eval { $smtp->code . ' ' . $smtp->message; }
    };

    my $not_ok = sub {
        my $cmd = $_[0];

        # A status of 5 is CMD_ERROR from Net::Cmd, this kind of error is not
        # going to go away on a retry
        return $permanent_failure->(
            'Permanent failure during %s phase to [%s]: %s',
            $cmd, join( ', ', keys %recipients ),
            $details->()
        ) if $smtp->status == 5;

        # Other failures are worth retrying (the task system handles this)
        return $failed->(
            'Error during %s phase to [%s]: %s', $cmd,
            join( ', ', keys %recipients ), $details->()
        );
    };

    return $not_ok->('MAIL') unless $smtp->mail($env_from);

    my $got_an_okay = 0;
    foreach my $rcpt ( keys %recipients ) {
        if ( $smtp->to($rcpt) ) {
            $got_an_okay = 1;
            next;
        }

        # This happens when the email address is malformed somehow, we will never be able
        # to send to this address, so just skip it
        next if $smtp->status == 5;

        # Some other error that is hopefully transient, let's abort now and we'll retry the
        # whole group later
        return $failed->(
            'Error during TO phase to [%s]: %s',
            join( ', ', keys %recipients ),
            $details->()
        );
    }

    # If there were no valid emails (all invalid), then we will never be able to send
    # this message, so consider it a permanent failure
    unless ($got_an_okay) {
        return $permanent_failure->(
            'Permanent failure TO [%s]: %s',
            join( ', ', keys %recipients ),
            $details->()
        );
    }

    return $not_ok->('DATA')     unless $smtp->data;
    return $not_ok->('DATASEND') unless $smtp->datasend( $headers . $body );
    return $not_ok->('DATAEND')  unless $smtp->dataend;

    $log->debug('Email sent successfully.');
    DW::Stats::increment( 'dw.email.sent', 1, [ 'status:completed', 'via:smtp' ] );

    # Now perform memcache duplicate recording
    foreach my $key ( values %recipients ) {
        LJ::MemCache::set( $key, 1, 86400 );
    }

    # Clear the logger MDC just in case we set it
    Log::Log4perl::MDC->remove;

    return DW::Task::COMPLETED;
}

1;
