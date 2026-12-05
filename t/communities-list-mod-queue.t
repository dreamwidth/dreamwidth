# t/communities-list-mod-queue.t
#
# The community list page shows the moderation queue count of each community
# the user moderates, when the community has moderated posting or entries
# in its queue. Check that it reads each queue count once, and that it shows
# the queue for the right communities with the right counts.
#
# Authors:
#      SAPHID <saphid@users.noreply.github.com>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself. For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

use strict;
use warnings;

use Test::More;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use DW::Controller::Community;
use DW::Request::Standard;
use HTTP::Request;
use LJ::Test qw( temp_user temp_comm );

@LJ::MEMCACHE_SERVERS = ("fake");
LJ::MemCache::set_memcache( LJ::Test::FakeMemCache->new );

# count queue count reads from memcache, per community
my %mq_gets;
{
    no warnings 'redefine';
    my $get = \&LJ::Test::FakeMemCache::get;
    *LJ::Test::FakeMemCache::get = sub {
        my $key = LJ::Test::FakeMemCache::_key( $_[1] );
        $mq_gets{$1}++ if $key =~ /^mqcount:(\d+)$/;
        return $get->(@_);
    };
}

my $u   = temp_user();
my $uid = $u->id;

# communities $u moderates: [ moderated posting, entries in the queue ]
my %setup = (
    moderated_with_queue => [ 1, 2 ],
    unmoderated_queue    => [ 0, 3 ],
    moderated_empty      => [ 1, 0 ],
    unmoderated_empty    => [ 0, 0 ],
);
my %comms;
foreach my $name ( sort keys %setup ) {
    my ( $moderated, $queued ) = @{ $setup{$name} };
    my $cu = $comms{$name} = temp_comm();
    LJ::set_rel( $cu, $u, 'M' );
    $cu->set_prop( moderated => 1 ) if $moderated;
    $cu->do(
        "INSERT INTO modlog (journalid, modid, posterid, subject, logtime) "
            . "VALUES (?, ?, ?, 'queued', NOW())",
        undef, $cu->id, $_, $uid
    ) foreach 1 .. $queued;
    die $cu->errstr if $cu->err;
}

# and one that $u only administers
$comms{admin_only} = temp_comm();
LJ::set_rel( $comms{admin_only}, $u, 'A' );

END {
    $_->do( "DELETE FROM modlog WHERE journalid=?", undef, $_->id ) foreach values %comms;
}

sub list_page {
    LJ::start_request();
    $u = LJ::load_userid($uid);
    DW::Request::Standard->new(
        HTTP::Request->new( GET => 'https://www.example.com/communities/list' ) );
    my $vars;
    no warnings 'redefine';
    local *LJ::get_remote                = sub { $u };
    local *DW::Template::render_template = sub { $vars = $_[2]; return 'ok' };
    %mq_gets = ();
    DW::Controller::Community::list_handler();
    return $vars;
}

my %by_id = map { $comms{$_}->id => $_ } keys %comms;

sub shown {
    my ($vars) = @_;
    return {
        map {
            my $c = $_;
            $by_id{ LJ::load_user( $c->{user} )->id } =>
                { map { exists $c->{$_} ? ( $_ => $c->{$_} ) : () }
                    qw( admin moderator show_mod_queue_count mod_queue_count ) }
        } @{ $vars->{community_list} }
    };
}

my %expected = (
    moderated_with_queue => { moderator => 1, show_mod_queue_count => 1, mod_queue_count => 2 },
    unmoderated_queue    => { moderator => 1, show_mod_queue_count => 3, mod_queue_count => 3 },
    moderated_empty      => { moderator => 1, show_mod_queue_count => 1, mod_queue_count => 0 },
    unmoderated_empty    => { moderator => 1, show_mod_queue_count => 0 },
    admin_only           => { admin     => 1 },
);

# the first view fills memcache
is_deeply( shown( list_page() ), \%expected, 'queue counts shown with memcache cold' );

# memcache warm: one queue count read per moderated community
is_deeply( shown( list_page() ), \%expected, 'queue counts shown with memcache warm' );
is_deeply(
    { map { $by_id{$_} => $mq_gets{$_} } keys %mq_gets },
    {
        moderated_with_queue => 1,
        unmoderated_queue    => 1,
        moderated_empty      => 1,
        unmoderated_empty    => 1,
    },
    'each moderated community reads its queue count once'
);

done_testing();
