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

# A local badge for each external site: [ image, width, height ],
# keyed by DW::External::Site's name for it. This is a table rather than
# $site->badge_image, which for the LiveJournal-based sites looks up the account
# it's given (queuing a remote check) and for many others points at the site's
# own favicon.
my %site_badges = (
    (
        map { $_->[0] => [ "profile_icons/$_->[1]", 16, 16 ] } (
            [ ArchiveofOurOwn => 'ao3.png' ],
            [ ArtStation      => 'artstation.png' ],
            [ Blogspot        => 'blogger.png' ],
            [ Bluesky         => 'bsky.png' ],
            [ BlueskySocial   => 'bsky.png' ],
            [ DeviantArt      => 'deviantart.png' ],
            [ Etsy            => 'etsy.png' ],
            [ Facebook        => 'facebook.png' ],
            [ FurAffinity     => 'furaffinity.png' ],
            [ GitHub          => 'github.png' ],
            [ Instagram       => 'instagram.png' ],
            [ Itch            => 'itch.png' ],
            [ Kofi            => 'kofi.png' ],
            [ Medium          => 'medium.png' ],
            [ Patreon         => 'patreon.png' ],
            [ Pillowfort      => 'pillowfort.png' ],
            [ Pinboard        => 'pinboard.png' ],
            [ Pinterest       => 'pinterest.png' ],
            [ Plurk           => 'plurk.png' ],
            [ Ravelry         => 'ravelry.png' ],
            [ Reddit          => 'reddit.png' ],
            [ Squidgeworld    => 'squidgeworld.png' ],
            [ Substack        => 'substack.png' ],
            [ Tumblr          => 'tumblr.png' ],
            [ Wattpad         => 'wattpad.png' ],
            [ Wordpress       => 'wordpress.png' ],
            [ X               => 'twitter_bird.png' ],
            [ YouTube         => 'youtube.png' ],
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
# can show: there are no poll or embed buttons there, and no cut tags. Its HTML block is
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
    details              => 'details',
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

# The comment strings a form needs before the editor has been downloaded.
my @page_strings = qw( converting cancel convertFailed markdownConfirm );

# { name => text } for those of %comment_strings, looked up in one go.
sub _strings {
    my ( $lang, @names ) = @_;

    my %code = map { $_ => "/entry/form.tt.rte.$comment_strings{$_}" } @names;
    my $text = LJ::Lang::get_text_multi( $lang, undef, [ values %code ] );

    my %strings;
    foreach my $name (@names) {
        my $code = $code{$name};

        # get_text also picks up a string that's only in the .text file so far.
        # Any [[variable]] stays as it is, for the editor to fill in.
        $strings{$name} =
              LJ::Lang::is_missing_string( $text->{$code} )
            ? LJ::Lang::get_text( $lang, $code )
            : $text->{$code};
    }
    return \%strings;
}

# JSON for the comment forms' editor script (js/pages/comment/editor.js), on
# every page with a comment form, so it holds only what's needed before rich text
# is chosen. $remote is the viewer, if logged in.
#
# The templates print it, unescaped, as the text of a <script> data block: the
# script trusts what it finds only there, since the HTML cleaner never lets a
# user write a <script> element. That's why "<" is escaped here.
sub comment_config {
    my ($remote) = @_;
    my $lang = LJ::Lang::get_effective_lang();

    # An OpenID commenter's bare URLs are linked only on journals that give them
    # access (LJ::Talk::treat_as_anon). Quick reply moves between journals, so
    # name them all: two lookups, however many entries are on the page.
    my $link_journals;
    if ( $remote && $remote->is_identity ) {
        my $journals = LJ::load_userids( $remote->trusted_by_userids, $remote->member_of_userids );
        $link_journals = [ sort map { $_->user } values %$journals ];
    }

    my $json = to_json(
        {
            strings     => _strings( $lang, @page_strings ),
            resources   => "/__rpc_comment_editor?lang=" . LJ::eurl($lang),
            allowedTags => [ LJ::CleanHTML::get_okay_comment_tags() ],
            circleUrl   => $remote ? '/__rpc_general?mode=list_circle' : '',
            linkJournals => $link_journals,    # null: wherever they're logged in

            # loaded only once rich text is wanted
            js  => LJ::res_url('js/vendor/dw-editor.js'),
            css => LJ::res_url('stc/css/components/dw-editor.css'),
        }
    );
    $json =~ s/</\\u003c/g;
    return $json;
}

# The rest of what the comment editor needs, fetched along with it: every label
# and the user-chip icons, in $lang.
sub comment_resources {
    my ($lang) = @_;
    return { strings => _strings( $lang, keys %comment_strings ), icons => user_icons() };
}

1;
