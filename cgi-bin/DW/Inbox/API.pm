#!/usr/bin/perl
#
# DW::Inbox::API
#
# The notification inbox as plain data, for the REST API. Whether each item
# still exists, and what its recipient may see of it, is decided on every call.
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

package DW::Inbox::API;

use strict;
use warnings;
use v5.10;

use Encode qw(decode_utf8 encode_utf8);
use HTML::Parser;
use JSON;
use Log::Log4perl;
my $log = Log::Log4perl->get_logger(__PACKAGE__);

use DW::Logic::AdultContent;
use LJ::Event;
use LJ::Lang;
use LJ::Message;
use LJ::NotificationInbox;
use LJ::NotificationItem;

my $PAGE_SIZE   = 25;
my $SUMMARY_LEN = 300;
my $UNAVAILABLE = '(This notification could not be displayed)';

# In display order: [ folder id, name in inbox.menu.*, parent folder ]
my @FOLDERS = (
    [ 'unread',        'unread' ],
    [ 'usermsg_recvd', 'messages' ],
    [ 'circle',        'circle_updates' ],
    [ 'birthday',            'birthdays', 'circle' ],
    [ 'encircled',           'encircled', 'circle' ],
    [ 'entrycomment',        'entries_and_comments' ],
    [ 'pollvote',            'poll_votes' ],
    [ 'communitymembership', 'community_membership' ],
    [ 'sitenotices',         'site_notices' ],
    [ 'usermsg_sent',        'sent' ],
    [ 'bookmark',            'bookmarks' ],
);

sub new {
    my ( $class, $u ) = @_;
    return bless { u => $u, inbox => $u->notification_inbox, info => {} }, $class;
}

sub _folder_defs {
    return @FOLDERS if LJ::is_enabled('user_messaging');
    return grep { $_->[0] !~ /^usermsg_/ } @FOLDERS;
}

sub valid_folder {
    my ( $self, $folder ) = @_;
    return $folder eq 'all' || scalar grep { $_->[0] eq $folder } _folder_defs();
}

sub _folder_items {
    my ( $self, $folder ) = @_;
    my $method = "${folder}_items";
    return $self->{inbox}->$method;
}

# The complete folder list with counts. Items that no longer exist aren't counted.
sub folders {
    my ($self) = @_;

    my @folders;
    foreach my $def ( _folder_defs() ) {
        my ( $id, $label, $parent ) = @$def;
        my @items  = $self->_folder_items($id);
        my $folder = {
            id    => $id,
            title => LJ::Lang::ml("inbox.menu.$label"),
            unread_count =>
                scalar( grep { $_->unread && $self->_info($_)->{status} ne 'gone' } @items ),
        };
        $folder->{parent}      = $parent if $parent;
        $folder->{total_count} = scalar( grep { $self->_info($_)->{status} ne 'gone' } @items )
            if $id eq 'bookmark';
        push @folders, $folder;
    }

    return \@folders;
}

# One page of a folder, newest first. The cursor is the (created_at, id) of the
# last item already sent, so arrivals, evictions and read marks don't shift it.
# Returns ( \@items, $next_cursor ).
sub list {
    my ( $self, $folder, $cursor ) = @_;

    my @items = sort { $b->when_unixtime <=> $a->when_unixtime || $b->qid <=> $a->qid }
        $self->_folder_items($folder);

    if ( defined $cursor ) {
        my ( $time, $qid ) = split /\./, $cursor;
        @items =
            grep { $_->when_unixtime < $time || ( $_->when_unixtime == $time && $_->qid < $qid ) }
            @items;
    }

    my ( @page, $last, $next_cursor );
    foreach my $item (@items) {
        next if $self->_info($item)->{status} eq 'gone';
        if ( @page == $PAGE_SIZE ) {
            $next_cursor = join '.', $last->when_unixtime, $last->qid;
            last;
        }
        push @page, $self->item_data($item);
        $last = $item;
    }

    return ( \@page, $next_cursor );
}

# The item with this id in the owner's inbox, or undef if it is gone.
sub item {
    my ( $self, $qid ) = @_;

    my $item = LJ::NotificationItem->new( $self->{u}, $qid + 0 );
    return undef unless $item->valid;
    return undef if $self->_info($item)->{status} eq 'gone';
    return $item;
}

sub item_data {
    my ( $self, $item ) = @_;
    my $info = $self->_info($item);

    my $data = {
        id         => "" . $item->qid,
        type       => _type( $item->event ),
        created_at => $item->when_unixtime + 0,
        is_read    => $item->read ? JSON::true : JSON::false,
        title      => $self->_title($item),
    };

    foreach my $field (qw( url actor journal )) {
        my $value = $info->{$field};
        $value = $value->() if ref $value;
        $data->{$field} = $value if defined $value && length $value;
    }

    my $summary = _summarize( $self->body($item) );
    $data->{summary} = $summary if defined $summary;

    return $data;
}

# Titles are only rendered for items being returned, so that counting a folder
# doesn't render everything in it.
sub _title {
    my ( $self, $item ) = @_;
    my $info = $self->_info($item);

    return $info->{title} unless ref $info->{title};

    my $title = eval { $info->{title}->() };
    unless ( defined $title ) {
        $log->warn( "inbox API: no title for qid " . $item->qid . ": $@" );
        $title = $UNAVAILABLE;
    }
    return $info->{title} = $title;
}

# Full plain text of the item, or undef if there is none to give.
sub body {
    my ( $self, $item ) = @_;
    my $info = $self->_info($item);

    return $info->{body_text} if exists $info->{body_text};

    my $body = $info->{body} ? eval { $info->{body}->() } : undef;
    $log->warn( "inbox API: no body for qid " . $item->qid . ": $@" ) if $@;
    $body = undef unless defined $body && length $body;

    return $info->{body_text} = $body;
}

# What the item is replying to, or undef.
sub context {
    my ( $self, $item ) = @_;
    my $info = $self->_info($item);

    return undef unless $info->{context};
    my $context = $info->{context}->();

    delete $context->{$_}
        foreach grep { !defined $context->{$_} || !length $context->{$_} } keys %$context;
    return %$context ? $context : undef;
}

sub _type {
    my ($event) = @_;
    return 'comment' if $event->isa('LJ::Event::JournalNewComment');
    return 'entry'   if $event->isa('LJ::Event::JournalNewEntry');

    my ($name) = ref($event) =~ /([^:]+)$/;
    $name =~ s/(?<=[a-z])(?=[A-Z])/_/g;
    return lc $name;
}

# Classify an item as 'gone' (omit it), 'hidden' (the recipient can't currently
# see what it refers to) or 'visible', along with the fields that status allows.
sub _info {
    my ( $self, $item ) = @_;

    return $self->{info}{ $item->qid } //= do {
        my $info = eval { $self->_classify($item) };
        unless ($info) {
            $log->warn( "inbox API: can't load qid " . $item->qid . ": $@" );
            $info = _hidden($UNAVAILABLE);
        }
        $info;
    };
}

sub _gone { return { status => 'gone' } }

sub _hidden {
    my ($title) = @_;
    return { status => 'hidden', title => $title };
}

sub _visible {
    my (%info) = @_;
    return { status => 'visible', %info };
}

# The web inbox's title for an event, as one line of plain text.
sub _web_title {
    my ( $u, $event ) = @_;

    my $html = $event->as_html($u) // '';
    $html =~ s!<span class="filterlink_singleentry">.*?</span>!!gs;

    my $title = html_to_text($html);
    $title =~ s/\s+/ /g;
    return $title;
}

# Text of an event's web content, without the block of action links.
sub _web_content {
    my ( $u, $event ) = @_;

    my $html = $event->content($u) // '';
    $html =~ s!<div class=['"]actions['"]>.*?</div>!!gs;
    return html_to_text($html);
}

sub _username {
    my ($u) = @_;
    return $u ? $u->user : undef;
}

sub _classify {
    my ( $self, $item ) = @_;
    my $u     = $self->{u};
    my $event = $item->event or return _gone();

    return $self->_classify_comment($event)
        if $event->isa('LJ::Event::JournalNewComment');

    return $self->_classify_entry($event)
        if $event->isa('LJ::Event::JournalNewEntry') || $event->isa('LJ::Event::OfficialPost');

    return $self->_classify_message($event)
        if $event->isa('LJ::Event::UserMessageRecvd')
        || $event->isa('LJ::Event::UserMessageSent');

    my $type = _type($event);

    if ( $type eq 'poll_vote' ) {
        my $poll = $event->poll;
        return _gone() unless $poll && $poll->valid;
        my $entry = $poll->entry;
        return _gone() unless $entry && $entry->valid;
        return _hidden('(You are not authorized to view this poll)')
            unless $entry->visible_to($u);
        return _visible(
            title => sub { _web_title( $u, $event ) },
            url   => sub { $entry->url },
            actor   => $poll->isanon eq 'yes' ? undef : _username( $event->voter ),
            journal => $entry->journal->user,
        );
    }

    if ( $type eq 'added_to_circle' || $type eq 'removed_from_circle' ) {
        my $from = $event->fromuser or return _gone();
        return _visible(
            title => sub { _web_title( $u, $event ) },
            url   => $from->profile_url,
            actor => $from->user,
        );
    }

    if ( $type eq 'birthday' ) {
        my $who = $event->bdayuser or return _gone();
        return _visible(
            title => sub { _web_title( $u, $event ) },
            url   => $who->journal_base . '/',
            actor => $who->user,
        );
    }

    if ( $type eq 'invited_friend_joins' ) {
        my $friend = $event->friend;
        return _visible(
            title => sub { _web_title( $u, $event ) },
            url   => $friend ? $friend->profile_url : undef,
            actor => _username($friend),
        );
    }

    if ( $type eq 'new_userpic' ) {
        my $icon = $event->userpic;
        return _gone() unless $icon && $icon->valid && !$icon->expunged;
        return _visible(
            title => sub { _web_title( $u, $event ) },
            url   => $icon->url,
            actor => $event->u->user,
        );
    }

    if ( $type eq 'community_invite' ) {
        my ( $from, $comm ) = ( $event->inviter, $event->comm );
        return _gone() unless $from && $comm;
        return _visible(
            title   => sub { _web_title( $u, $event ) },
            url     => "$LJ::SITEROOT/manage/invites",
            actor   => $from->user,
            journal => $comm->user,
        );
    }

    if ( $type eq 'community_join_request' ) {
        my ( $from, $comm ) = ( $event->requestor, $event->comm );
        return _gone() unless $from && $comm;
        return _visible(
            title   => sub { _web_title( $u, $event ) },
            url     => $comm->member_queue_url,
            actor   => $from->user,
            journal => $comm->user,
        );
    }

    # These two events have no web title of their own.
    if ( $type eq 'community_join_approve' || $type eq 'community_join_reject' ) {
        my $comm    = $event->community or return _gone();
        my $outcome = $type eq 'community_join_approve' ? 'approved' : 'declined';
        return _visible(
            title   => "Your request to join the community " . $comm->user . " was $outcome.",
            url     => $comm->journal_base . '/',
            journal => $comm->user,
        );
    }

    if ( $type eq 'community_moderated_entry_new' ) {
        my $comm = $event->comm or return _gone();
        return _hidden('(You are not authorized to view this moderation request)')
            unless $u->can_moderate($comm);
        my $pending = $event->moderated_entry;
        return _visible(
            title   => sub { _web_title( $u, $event ) },
            url     => $comm->moderation_queue_url( $pending ? $pending->id : undef ),
            journal => $comm->user,
            body => sub { _web_content( $u, $event ) },
        );
    }

    if ( $type eq 'security_attribute_changed' ) {
        return _visible( title => sub { html_to_text( $event->as_email_subject($u) ) } );
    }

    if ( $type eq 'import_status' ) {
        return _gone() unless $event->_optsref;
        return _visible(
            title => sub { _web_title( $u,   $event ) },
            body  => sub { _web_content( $u, $event ) },
        );
    }

    if ( $type eq 'xpost_success' || $type eq 'xpost_failure' ) {
        return _gone() if $type eq 'xpost_failure' && !$event->_optsref;
        my $entry = $event->entry;
        return _gone() unless $entry && $entry->valid;
        return _visible(
            title   => sub                     { _web_title( $u, $event ) },
            url     => sub                     { $entry->url },
            journal => $entry->journal->user,
            body    => sub { _web_content( $u, $event ) },
        );
    }

    if ( $type eq 'vgift_delivered' ) {

        # a missing transaction loads as an empty hash
        my $trans = $event->trans;
        return _gone() unless $trans && $trans->{id};
        my $buyer = $trans->is_anonymous ? undef : $trans->{buyer};
        return _visible(
            title => sub { _web_title( $u, $event ) },
            url   => $trans->url,
            actor => _username($buyer),
            body => sub { _web_content( $u, $event ) },
        );
    }

    if ( $type eq 'vgift_approved' ) {
        my $gift = $event->vgift;
        return _gone() unless $gift && $gift->name;
        return _visible(
            title => sub { _web_title( $u, $event ) },
            url   => "$LJ::SITEROOT/admin/vgifts/?mode=view&id=" . $event->vgiftid,
            actor => _username( $event->fromu ),
            body => sub { _web_content( $u, $event ) },
        );
    }

    if ( $type eq 'user_expunged' ) {
        return _visible(
            title => sub { _web_title( $u, $event ) },
            url   => "$LJ::SITEROOT/rename/",
        );
    }

    # anything added later: the title alone
    return _visible( title => sub { _web_title( $u, $event ) } );
}

sub _classify_comment {
    my ( $self, $event ) = @_;
    my $u = $self->{u};

    my $comment = $event->comment;
    return _gone() unless $comment && $comment->valid && !$comment->is_deleted;
    my $entry = $comment->entry;
    return _gone() unless $entry && $entry->valid;

    return _hidden('(You are not authorized to view this comment)')
        unless $comment->visible_to($u);

    my $body = sub { html_to_text( $comment->body_html ) };

    # as on the web, an edit notification points back at the original
    if ( $event->isa('LJ::Event::JournalNewComment::Edited') ) {
        $body = sub {
            my $text = 'This comment was edited. '
                . 'Please see the original notification for the updated text.';
            my $reason = $comment->edit_reason;
            $text .= ' '
                . html_to_text(
                LJ::Lang::get_default_text(
                    'esn.journal_new_comment.edit_reason',
                    { reason => LJ::ehtml($reason) }
                )
                ) if $reason;
            return $text;
        };
    }

    return _visible(
        title   => sub { _web_title( $u, $event ) },
        url     => sub { $comment->url },
        actor   => _username( $comment->poster ),
        journal => $entry->journal->user,
        body    => $body,
        context => sub { _comment_context( $u, $comment, $entry ) },
    );
}

# Whether the site would show an adult content warning before this entry.
sub _adult_warning {
    my ( $u, $entry ) = @_;
    return DW::Logic::AdultContent->interstitial_type(
        user    => $u,
        journal => $entry->journal,
        entry   => $entry,
    );
}

# The parent comment where the recipient may read it, otherwise the entry.
# Nothing is quoted from a thread that is behind an adult content warning.
sub _comment_context {
    my ( $u, $comment, $entry ) = @_;

    return {} if _adult_warning( $u, $entry );

    my $subject = html_to_text( $entry->subject_html );
    my $parent  = $comment->parent;

    if ( $parent && $parent->valid && !$parent->is_deleted && $parent->visible_to($u) ) {
        return {
            title  => $parent->subject_raw || $subject,
            author => _username( $parent->poster ),
            text   => html_to_text( $parent->body_html ),
        };
    }

    return {
        title  => $subject,
        author => _username( $entry->poster ),
        text   => html_to_text( $entry->event_html ),
    };
}

sub _classify_entry {
    my ( $self, $event ) = @_;
    my $u = $self->{u};

    my $entry = $event->entry;
    return _gone() unless $entry && $entry->valid;
    return _hidden('(You are not authorized to view this entry)')
        unless $entry->visible_to($u);

    return _visible(
        title   => sub { _web_title( $u, $event ) },
        url     => sub { $entry->url },
        actor   => _username( $entry->poster ),
        journal => $entry->journal->user,

        # Cut text is included, except where the web inbox keeps the cut closed
        # and expanding it would need an adult content warning first.
        body => sub {
            my $closed = $u->cut_inbox && _adult_warning( $u, $entry );
            return html_to_text(
                $entry->event_html( $closed ? { cuturl => $entry->url } : undef ) );
        },
    );
}

# Message subjects and bodies are stored as plain text.
sub _classify_message {
    my ( $self, $event ) = @_;

    my $msg = $event->load_message;
    return _gone() unless $msg && $msg->valid;
    my $other = $msg->other_u or return _gone();

    my $received = $event->isa('LJ::Event::UserMessageRecvd');
    my $url      = "$LJ::SITEROOT/inbox?view=" . ( $received ? 'usermsg_recvd' : 'usermsg_sent' );

    if ( $received && $other->is_suspended ) {
        my $placeholder = '(Message from suspended user)';
        return _visible( title => $placeholder, url => $url, body => sub { $placeholder } );
    }

    my $subject = $msg->subject_raw;
    $subject = '(no subject)' unless defined $subject && length $subject;

    return _visible(
        title => $subject . ( $received ? ' from ' : ' sent to ' ) . $other->display_name,
        url   => $url,
        actor => $received ? $other->user : $self->{u}->user,
        body  => sub { $msg->body_raw },
    );
}

sub _summarize {
    my ($body) = @_;
    return undef unless defined $body;

    my $text = decode_utf8($body);
    $text =~ s/\s+/ /g;
    $text = substr( $text, 0, $SUMMARY_LEN ) . '...' if length $text > $SUMMARY_LEN;
    return encode_utf8($text);
}

my %PARAGRAPH =
    map { $_ => 1 } qw( p div blockquote pre ul ol dl table h1 h2 h3 h4 h5 h6 hr form fieldset );
my %LINE = map { $_ => 1 } qw( li tr dt dd );

# Usage: html_to_text( $utf8_bytes )
# Plain text with paragraph breaks, as UTF-8 bytes like the rest of the site.
sub html_to_text {
    my ($html) = @_;
    return '' unless defined $html;

    my $text = '';
    my $pre  = 0;

    my $tag = sub {
        my ( $name, $start ) = @_;
        $pre = $start ? $pre + 1 : $pre - 1 if $name eq 'pre';

        if ( $name eq 'br' ) {
            $text .= "\n" if $start;
        }
        elsif ( $PARAGRAPH{$name} ) {
            $text .= "\n\n";
        }
        elsif ( $LINE{$name} ) {
            $text .= "\n";
        }
    };

    my $parser = HTML::Parser->new(
        api_version => 3,
        start_h     => [ sub { $tag->( $_[0], 1 ) }, 'tagname' ],
        end_h       => [ sub { $tag->( $_[0], 0 ) }, 'tagname' ],
        text_h      => [
            sub {
                my ($chunk) = @_;
                $chunk =~ s/\s+/ /g unless $pre > 0;
                $text .= $chunk;
            },
            'dtext'
        ],
    );
    $parser->unbroken_text(1);
    $parser->ignore_elements(qw( script style iframe ));
    $parser->parse( decode_utf8($html) );
    $parser->eof;

    $text =~ s/[^\S\n]+\n/\n/g;
    $text =~ s/\n[ ]+/\n/g;
    $text =~ s/\n{3,}/\n\n/g;
    $text =~ s/^\s+|\s+$//g;

    return encode_utf8($text);
}

1;
