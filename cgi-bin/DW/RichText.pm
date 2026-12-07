#!/usr/bin/perl
#
# DW::RichText
#
# What the pages offering the rich text editor need to set it up: the head icons
# for its user chips, and the settings for the editor on comment forms.
#
# Authors:
#      Mark Smith <mark@qq.is>
#
# Copyright (c) 2026 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.

package DW::RichText;

use strict;
use v5.10;

use DW::External::Site;
use LJ::CleanHTML;
use LJ::JSON;
use LJ::Lang;

# A local badge for each external site that has one: [ image, width, height ],
# keyed by DW::External::Site's name for it. This is a table rather than
# $site->badge_image, which for the LiveJournal-based sites looks up the account
# it's given (queuing a remote check) and for many others points at the site's
# own favicon.
my %site_badges = (
    (
        map { $_->[0] => [ "profile_icons/$_->[1]", 16, 16 ] } (
            [ ArchiveofOurOwn => 'ao3.png' ],
            [ Bluesky         => 'bsky.png' ],
            [ BlueskySocial   => 'bsky.png' ],
            [ DeviantArt      => 'deviantart.png' ],
            [ Etsy            => 'etsy.png' ],
            [ GitHub          => 'github.png' ],
            [ Instagram       => 'instagram.png' ],
            [ Medium          => 'medium.png' ],
            [ Patreon         => 'patreon.png' ],
            [ Pillowfort      => 'pillowfort.png' ],
            [ Pinboard        => 'pinboard.png' ],
            [ Pinterest       => 'pinterest.png' ],
            [ Plurk           => 'plurk.png' ],
            [ Ravelry         => 'ravelry.png' ],
            [ Reddit          => 'reddit.png' ],
            [ Squidgeworld    => 'squidgeworld.png' ],
            [ Tumblr          => 'tumblr.png' ],
            [ Wattpad         => 'wattpad.png' ],
            [ X               => 'twitter_bird.png' ],
        )
    ),
    (
        map { $_ => [ 'silk/identity/user_other.png', 16, 16 ] }
            qw( Delicious Diigo Imzy Inksome JournalFen )
    ),
    DeadJournal   => [ 'external/dj-userinfo.gif',  17, 25 ],
    Dreamwidth    => [ 'silk/identity/user.png',    16, 16 ],
    FanFiction    => [ 'userheads/ff-icon-192.png', 16, 16 ],
    InsaneJournal => [ 'external/ij-userinfo.gif',  21, 20 ],
    LastFM        => [ 'profile_icons/lastfm.gif',  18, 16 ],
    LJRossia      => [ 'external/ljr-userinfo.gif', 17, 17 ],
    LiveJournal   => [ 'external/lj-userinfo.gif',  17, 17 ],
);

# Head icons for the editor's user chips: the local person / community / feed /
# openid identity icons for on-site links, plus each external site's badge
# keyed by domain. Every image is one of ours, so drawing a chip (even for a
# logged-out commenter) fetches nothing from another site.
sub user_icons {
    state $icons = do {
        my $icon = sub {
            my ( $file, $width, $height ) = @_;
            return { url => "$LJ::IMGPREFIX/$file", width => $width, height => $height };
        };
        my %local = (
            P => $icon->( 'silk/identity/user.png',      16, 16 ),
            C => $icon->( 'silk/identity/community.png', 16, 16 ),
            Y => $icon->( 'silk/identity/feed.png',      16, 16 ),
            I => $icon->( 'silk/identity/openid.png',    16, 16 ),
        );

        # Key by every recognized domain *and* alias (twitter, x, fb, ...) so the
        # editor's @user.site autocomplete accepts exactly what markdown does, and
        # each alias shows its canonical site's head icon.
        my %site_icons;
        foreach my $domain ( DW::External::Site->get_domains ) {
            my $site  = DW::External::Site->get_site( site => $domain );
            my $badge = $site && $site_badges{ $site->{sitename} };
            $site_icons{ lc $domain } = $badge ? $icon->(@$badge) : $local{I};
        }

        { local => \%local, sites => \%site_icons, fallback => $local{I} };
    };
    return $icons;
}

# The comment editor shares the entry form's strings: the name the editor knows
# each one by, and its key under /entry/form.tt.rte. Only what a comment editor
# can show: there are no cut, poll or embed buttons there. Its HTML block is
# labeled with the plain name, since the entry form's label speaks of entries.
my %comment_strings = (
    toolbarLabel         => 'toolbar',
    undo                 => 'undo',
    redo                 => 'redo',
    blockLabel           => 'block',
    blockParagraph       => 'block.paragraph',
    blockHeading         => 'block.heading',
    blockCode            => 'block.code',
    blockHtml            => 'block.html',
    bold                 => 'bold',
    italic               => 'italic',
    underline            => 'underline',
    strike               => 'strike',
    codeMark             => 'code',
    link                 => 'link',
    image                => 'image',
    user                 => 'user',
    bulletList           => 'list.bullet',
    orderedList          => 'list.ordered',
    blockquote           => 'blockquote',
    hr                   => 'hr',
    outdent              => 'outdent',
    indent               => 'indent',
    more                 => 'more',
    alignLabel           => 'align',
    alignLeft            => 'align.left',
    alignCenter          => 'align.center',
    alignRight           => 'align.right',
    alignJustify         => 'align.justify',
    textColor            => 'color.text',
    highlight            => 'color.highlight',
    removeColor          => 'color.remove',
    fontSize             => 'size',
    fontSizeCustom       => 'size.custom',
    fontSizeDefault      => 'size.default',
    fontSizeCustomTitle  => 'size.custom.title',
    fontSizeInvalid      => 'size.invalid',
    table                => 'table',
    tableTitle           => 'table.title',
    tableRows            => 'table.rows',
    tableCols            => 'table.cols',
    tableMenu            => 'table.menu',
    tableRowBefore       => 'table.row.before',
    tableRowAfter        => 'table.row.after',
    tableColBefore       => 'table.col.before',
    tableColAfter        => 'table.col.after',
    tableDeleteRow       => 'table.row.delete',
    tableDeleteCol       => 'table.col.delete',
    tableMerge           => 'table.merge',
    tableSplit           => 'table.split',
    tableHeaderRow       => 'table.header.row',
    tableHeaderCol       => 'table.header.col',
    tableDelete          => 'table.delete',
    cutCaption           => 'cut.caption',
    cutDefault           => 'cut.default',
    htmlBlockLabel       => 'block.html',
    htmlBlockPlaceholder => 'htmlblock.placeholder',
    pollLabel            => 'poll.label',
    pollPosted           => 'poll.posted',
    pollView             => 'poll.view',
    pollEditHTML         => 'poll.edithtml',
    cancel               => 'cancel',
    ok                   => 'ok',
    linkTitle            => 'link.title',
    linkUrl              => 'link.url',
    imageTitle           => 'image.title',
    imageUrl             => 'image.url',
    imageAlt             => 'image.alt',
    userTitle            => 'user.title',
    userName             => 'user.name',
    userSite             => 'user.site',
    userSiteHint         => 'user.site.hint',
    mentionLiteral       => 'mention.literal',
    mentionCommunity     => 'mention.community',
    markdownConfirm      => 'markdown.confirm',
    convertFailed        => 'convert.failed',
    converting           => 'converting',
);

# JSON for the comment forms' editor script (js/pages/comment/editor.js), which
# the templates put in a data attribute. $remote is the viewer, if logged in.
sub comment_config {
    my ($remote) = @_;

    my %strings;
    while ( my ( $name, $key ) = each %comment_strings ) {

        # [[id]] is filled in by the editor
        $strings{$name} = LJ::Lang::ml( "/entry/form.tt.rte.$key", { id => '[[id]]' } );
    }

    return to_json(
        {
            strings     => \%strings,
            icons       => user_icons(),
            allowedTags => [ LJ::CleanHTML::get_okay_comment_tags() ],

            # @mention suggestions come from the viewer's own circle
            circleUrl => $remote ? '/__rpc_general?mode=list_circle' : '',
            openid    => LJ::JSON->to_boolean( $remote && $remote->is_identity ),

            # loaded only once rich text is wanted
            js  => LJ::res_url('js/vendor/dw-editor.js'),
            css => LJ::res_url('stc/css/components/dw-editor.css'),
        }
    );
}

1;
