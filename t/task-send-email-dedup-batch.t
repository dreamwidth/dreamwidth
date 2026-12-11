#!/usr/bin/perl
# t/task-send-email-dedup-batch.t
#
# The mail worker hashes the message body once and checks every recipient's
# duplicate-send key with one memcache round trip, sending the same message to
# the same recipients as before.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use Test::More;
use Test::MockObject;
use Digest::MD5 qw(md5_hex);

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::Test;
use DW::Task::SendEmail;

no warnings qw( redefine once );

local %LJ::SMTP_SERVER           = ( hostname          => 'smtp-fixture.invalid', plaintext => 1 );
local %LJ::DISALLOW_EMAIL_DOMAIN = ( 'blocked.invalid' => 1 );
local $LJ::SES_CONFIGURATION_SET;

local @LJ::MEMCACHE_SERVERS = ("fake");
my $pre_mem = LJ::MemCache::get_memcache();
my $memc    = LJ::Test::FakeMemCache->new;
LJ::MemCache::set_memcache($memc);
END { LJ::MemCache::set_memcache($pre_mem) if $pre_mem }

my ( @mail, @recipients, @messages );
my $smtp = Test::MockObject->new;
$smtp->mock( mail => sub { push @mail,       $_[1]; return 1; } );
$smtp->mock( to   => sub { push @recipients, $_[1]; return 1; } );
$smtp->mock( data => sub { return 1; } );
$smtp->mock( datasend => sub { push @messages, $_[1]; return 1; } );
$smtp->mock( dataend  => sub { return 1; } );
local *Net::SMTP::new = sub { return $smtp; };

my @stats;
local *DW::Stats::increment = sub { push @stats, join( ' ', $_[0], @{ $_[2] || [] } ); 1 };

my $body = "Subject: Support request\r\nBcc: hidden\@example.invalid\r\n"
    . "From: support\@example.invalid\r\n\r\nA reply to your request.\r\n";

my @digested;
my $orig_md5 = \&DW::Task::SendEmail::md5_hex;
local *DW::Task::SendEmail::md5_hex = sub { push @digested, $_[0]; goto &$orig_md5 };

my ( @gets, @multi );
my $orig_get   = \&LJ::Test::FakeMemCache::get;
my $orig_multi = \&LJ::Test::FakeMemCache::get_multi;
local *LJ::Test::FakeMemCache::get = sub {
    my $key = LJ::Test::FakeMemCache::_key( $_[1] );
    push @gets, $key if $key =~ /^email:/;
    goto &$orig_get;
};
local *LJ::Test::FakeMemCache::get_multi = sub {
    my @keys = grep { /^email:/ } map { LJ::Test::FakeMemCache::_key($_) } @_[ 1 .. $#_ ];
    push @multi, \@keys if @keys;
    goto &$orig_multi;
};

my $key_for = sub { "email:" . md5_hex( $_[0] ) . ":" . md5_hex($body) };

my @rcpts = (
    'one@example.invalid',   'bad-address',
    'two@example.invalid',   'x@blocked.invalid',
    'three@example.invalid', 'sent@example.invalid',
    'one@example.invalid',
);

# sent@ already got this message within the last day
$memc->set( $key_for->('sent@example.invalid'), 1 );

my $run = sub {
    @mail = @recipients = @messages = @stats = @digested = @gets = @multi = ();
    my $task = DW::Task::SendEmail->new(
        { env_from => 'sender@example.invalid', rcpts => [@rcpts], data => $body } );
    return $task->work('dedup-batch-fixture');
};

is( $run->(), DW::Task::COMPLETED, 'job completed' );

is_deeply(
    [ sort @recipients ],
    [ sort qw(one@example.invalid two@example.invalid three@example.invalid) ],
    'new recipients get the message, once each'
);
is_deeply( \@mail, ['sender@example.invalid'], 'one envelope' );
my $msgid = substr( md5_hex('dedup-batch-fixture'), 0, 12 );
is_deeply(
    \@messages,
    [
              "Message-ID: <dw-$msgid\@example.invalid>\r\n"
            . "Subject: Support request\r\nFrom: support\@example.invalid\r\n\r\n"
            . "A reply to your request.\r\n"
    ],
    'same message: Bcc removed, Message-ID added'
);
is_deeply(
    [ sort @stats ],
    [
        sort 'dw.email.sent status:invalid via:smtp',
        'dw.email.sent status:disallowed via:smtp',
        'dw.email.sent status:duplicate via:smtp',
        'dw.email.sent status:completed via:smtp',
    ],
    'same stats'
);
foreach my $r (qw(one two three sent)) {
    is( $orig_get->( $memc, $key_for->("$r\@example.invalid") ), 1, "$r: marked as sent" );
}

is( scalar( grep { $_ eq $body } @digested ), 1, 'body hashed once per job' );
is( scalar @gets,                             0, 'no single dedup key gets' );
is( scalar @multi,                            1, 'one get_multi for the dedup keys' );
is_deeply(
    [ sort @{ $multi[0] || [] } ],
    [ sort map { $key_for->("$_\@example.invalid") } qw(one two three sent) ],
    'get_multi covers each allowed recipient'
);

# redelivery of the same job sends nothing
is( $run->(),           DW::Task::COMPLETED, 'redelivered job completed' );
is( scalar @recipients, 0,                   'redelivery: no recipients' );
is( scalar @messages,   0,                   'redelivery: no message' );
is( scalar @multi,      1,                   'redelivery: one get_multi' );
is( scalar @gets,       0,                   'redelivery: no single gets' );
is( scalar( grep { /status:duplicate/ } @stats ),
    5, 'redelivery: one duplicate stat per allowed address listed' );

# no allowed recipient: no lookups at all
@rcpts = ( 'bad-address', 'x@blocked.invalid' );
is( $run->(),              DW::Task::COMPLETED, 'no allowed recipients: completed' );
is( scalar @messages,      0,                   'no allowed recipients: no message' );
is( scalar @multi + @gets, 0,                   'no allowed recipients: no dedup lookups' );

done_testing();
