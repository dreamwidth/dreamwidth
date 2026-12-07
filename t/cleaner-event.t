# t/clean-event.t
#
# Test LJ::CleanHTML::clean_event.
#
# Authors:
#      Afuna <coder.dw@afunamatata.com>
#      Mark Smith <mark@dreamwidth.org>
#      Allen Petersen <allen@suberic.net>
#
# Copyright (c) 2013 by Dreamwidth Studios, LLC.
#
# This program is free software; you may redistribute it and/or modify it under
# the same terms as Perl itself.  For a copy of the license, please reference
# 'perldoc perlartistic' or 'perldoc perlgpl'.
#

use strict;
use warnings;

use Test::More tests => 52;

BEGIN { $LJ::_T_CONFIG = 1; require "$ENV{LJHOME}/cgi-bin/ljlib.pl"; }
use LJ::CleanHTML;
use LJ::Lang;
use HTMLCleaner;

my $orig_post;
my $clean_post;

my $clean = sub {
    my $opts = shift;

    LJ::CleanHTML::clean_event( \$orig_post, $opts );
};

note("malformed html");
$orig_post  = qq{<div><span>abc</div>};
$clean_post = qq{<div><span>abc</span></div>};
$clean->();
is( $orig_post, $clean_post, "Inner tag isn't closed" );

$orig_post  = qq{<div><table><tr><td></td></tr></table><span></div>};
$clean_post = qq{<div><table><tr><td></td></tr></table><span></span></div>};
$clean->();
is( $orig_post, $clean_post, "Tag outside a table isn't closed" );

# we don't want to mess with tags in tables
# they should be restricted in scope to within the <td> tags they're in right now
$orig_post  = qq{<div><table><tr><td><span></td></tr></table></div>};
$clean_post = qq{<div><table><tr><td><span></td></tr></table></div>};
$clean->();
is( $orig_post, $clean_post, "Non-table-related tag inside a table is open" );

$orig_post  = qq{<div><table><tr><td></tr></table></div>};
$clean_post = qq{<div><table><tr><td></tr></table></div>};
$clean->();
is( $orig_post, $clean_post, "Table-related-tag inside a table is open" );

$orig_post  = qq{<div><img /></div>};
$clean_post = qq{<div><img /></div>};
$clean->();
is( $orig_post, $clean_post, "Slash-closed tag" );

$orig_post  = qq{<div><span>};
$clean_post = qq{<div><span></span></div>};
$clean->();
is( $orig_post, $clean_post, "No closing tags" );

# in this case, we consider the <span> within the div as unclosed
# and the closing </span> as extra/unrelated.
# Therefore, we close the opening tag (which needs to be closed)
# and ignore the remaining closing </span> tag (which has no opening tag)
$orig_post  = qq{<div><span></div></span>};
$clean_post = qq{<div><span></span></div>};
$clean->();
is( $orig_post, $clean_post, "Wrong closing tag order" );

# if we open a tag, then a table, then let auto-close happen, verify that
# we close tags in the correct order
$orig_post  = qq{<strike><table>};
$clean_post = qq{<strike><table></table></strike>};
$clean->();
is( $orig_post, $clean_post, "Wrong closing tag order in table" );

# similarly, if we manually close a tag in the table, don't consider it
# closed.
$orig_post  = qq{<strike><table></strike>};
$clean_post = qq{<strike><table></table></strike>};
$clean->();
is( $orig_post, $clean_post, "Table left open to swallow closing tags" );

note("unwanted tags and attributes");

# remove header tags
$orig_post  = qq{<h1>test</h1>testing this<h2>testing again</h2>};
$clean_post = qq{testtesting thistesting again};
$clean->( { remove_sizes => 1 } );
ok( $orig_post eq $clean_post, "Header tags removed" );

# remove colors
$orig_post  = qq{<font COLOR="#f00" size="+2">test</font>};
$clean_post = qq{<font size="+2">test</font>};
$clean->( { remove_colors => 1 } );
ok( $orig_post eq $clean_post, "Colors removed" );

# remove colors and sizes
$orig_post  = qq{<h5><font align="center" color="#f00" face="arial" size="+2">test</font></h5>};
$clean_post = qq{<font align="center" face="arial">test</font>};
$clean->( { remove_colors => 1, remove_sizes => 1 } );
ok( $orig_post eq $clean_post, "Colors and sizes removed" );

# remove fonts and sizes
$orig_post  = qq{<font color="#f00" align="center" face="arial" size="+2">test</font>};
$clean_post = qq{<font color="#f00" align="center">test</font>};
$clean->( { remove_fonts => 1, remove_sizes => 1 } );
ok( $orig_post eq $clean_post, "Fonts and sizes removed" );

# remove CSS colors
$orig_post  = qq{<span style="color: #f00; background-color: #00f; font-weight: bold;">test</span>};
$clean_post = qq{<span style="\\s*font-weight: bold;\\s*">test<\\/span>};
$clean->( { remove_colors => 1 } );
ok( $orig_post =~ /^$clean_post$/, "CSS colors removed" );

# remove CSS colors
$orig_post  = qq{<span style="color: #f00">test</span>};
$clean_post = qq{<span style="\\s*">test<\\/span>};
$clean->( { remove_colors => 1 } );
ok( $orig_post =~ /^$clean_post$/, "CSS colors removed" );

# remove CSS colors and sizes
$orig_post  = qq{<div style="text-align: center;font-size:larger;COLOR:f00">test</div>};
$clean_post = qq{<div style="\\s*text-align: center;\\s*">test<\\/div>};
$clean->( { remove_colors => 1, remove_sizes => 1 } );
ok( $orig_post =~ /^$clean_post$/, "CSS colors and sizes removed" );

# remove CSS fonts and sizes
$orig_post =
qq{<div align="center" style="  font-size:   larger  ; font-FAMILY: 'Arial', sans-serif" class="foo">test</div>};
$clean_post = qq{<div align="center" style="\\s*\\s*" class="foo">test<\\/div>};
$clean->( { remove_fonts => 1, remove_sizes => 1 } );
ok( $orig_post =~ /^$clean_post$/, "CSS fonts and sizes removed" );

note("cut tags");

# get cut text
my $cut_text;
my $entry_text = qq{<cut text="first">111</cut><cut text="second">2222</cut>};

$orig_post = $entry_text;
$cut_text  = "111";
$clean->( { cut_retrieve => 1 } );
is( $orig_post, $cut_text, "Text under first cut, plain" );

$orig_post = $entry_text;
$cut_text  = "2222";
$clean->( { cut_retrieve => 2 } );
is( $orig_post, $cut_text, "Text under second cut, plain" );

$entry_text = qq{
<cut text="first"><a href="#first">111</a></cut>
<cut text="second"><a href="#second">2222</a></cut>};

$orig_post = $entry_text;
$cut_text  = qq{<a href="#first">111</a>};
$clean->( { cut_retrieve => 1 } );
is( $orig_post, $cut_text, "Text under first cut, with HTML tags" );

$orig_post = $entry_text;
$cut_text  = qq{<a href="#second">2222</a>};
$clean->( { cut_retrieve => 2 } );
is( $orig_post, $cut_text, "Text under second cut, with HTML tags" );

$orig_post  = qq{<strong><textarea></strong>};
$clean_post = qq{<strong><textarea>&lt;/strong&gt;</textarea></strong>};
$clean->();
is( $orig_post, $clean_post, "Open textarea tag" );

$orig_post  = qq{<textarea><textarea></textarea>};
$clean_post = qq{<textarea>&lt;textarea&gt;</textarea>};
$clean->();
is( $orig_post, $clean_post, "Double textarea tag" );

# nested cut tags
$entry_text = qq{<cut text="outer">out <cut text="inner">in</cut></cut>};

$orig_post = $entry_text;
$cut_text  = qq{out <a name="cutid2"></a>in};
$clean->( { cut_retrieve => 1 } );
is( $orig_post, $cut_text, "Text under outer cut, plain" );

$orig_post = $entry_text;
$cut_text  = qq{in};
$clean->( { cut_retrieve => 2 } );
is( $orig_post, $cut_text, "Text under inner cut, plain" );

$entry_text = qq{<cut text="outer"><strong>out</strong> <cut text="inner"><em>in</em></cut></cut>};

$orig_post = $entry_text;
$cut_text  = qq{<strong>out</strong> <a name="cutid2"></a><em>in</em>};
$clean->( { cut_retrieve => 1 } );
is( $orig_post, $cut_text, "Text under outer cut, HTML" );

$orig_post = $entry_text;
$cut_text  = qq{<em>in</em>};
$clean->( { cut_retrieve => 2 } );
is( $orig_post, $cut_text, "Text under inner cut, HTML" );

$entry_text = qq{<div class='ljcut'>Text here</div>};
$orig_post  = $entry_text;
$cut_text   = qq{Text here};
$clean->( { cut_retrieve => 1 } );
is( $orig_post, $cut_text, "text in <div> style cut is retrieved" );

$entry_text = qq{<div class='ljcut'>Text here</div> <lj-cut>Other text here</lj-cut>};
$orig_post  = $entry_text;
$cut_text   = qq{Text here};
$clean->( { cut_retrieve => 1 } );
is( $orig_post, $cut_text, "text in <div> style cut is retrieved" );

$orig_post = $entry_text;
$cut_text  = qq{Other text here};
$clean->( { cut_retrieve => 2 } );
is( $orig_post, $cut_text, "text in <lj-cut> style cut after <div> style cut is retrieved" );

note("various allowed/disallowed tags");
{
    $orig_post  = qq{<em>abc</em>};
    $clean_post = qq{<em>abc</em>};
    $clean->();
    is( $orig_post, $clean_post, "em tag allowed" );

    $orig_post  = qq{<marquee>abc</marquee>};
    $clean_post = qq{<marquee>abc</marquee>};
    $clean->();
    is( $orig_post, $clean_post, "marquee tag allowed" );

    $orig_post  = qq{<blink>abc</blink>};
    $clean_post = qq{<blink>abc</blink>};
    $clean->();
    is( $orig_post, $clean_post, "blink tag allowed" );

}

note("URLs and email addresses in angle brackets");
{
    $orig_post  = qq{<https://maps.app.goo.gl/ShTY8EGczovcMSMWA>};
    $clean_post = qq{&lt;https://maps.app.goo.gl/ShTY8EGczovcMSMWA&gt;};
    $clean->();
    is( $orig_post, $clean_post, "bracketed URL is escaped with its case intact" );

    $orig_post  = qq{Write to <Someone\@Example.COM> today};
    $clean_post = qq{Write to &lt;Someone\@Example.COM&gt; today};
    $clean->();
    is( $orig_post, $clean_post, "bracketed email address is escaped with its case intact" );

    $orig_post  = qq{<http://Example.com/A onmouseover="alert(1)">};
    $clean_post = qq{&lt;http://Example.com/A&gt;};
    $clean->();
    is( $orig_post, $clean_post, "bracketed URL is escaped without event attributes" );

    $orig_post  = qq{<http://Example.com/A note="x">};
    $clean_post = qq{&lt;http://Example.com/A&gt;};
    $clean->();
    is( $orig_post, $clean_post, "bracketed URL omits trailing text after a space" );

    $orig_post  = qq{<http://Example.com/A\tnote="x">};
    $clean_post = qq{&lt;http://Example.com/A&gt;};
    $clean->();
    is( $orig_post, $clean_post, "bracketed URL omits trailing text after a tab" );

    $orig_post  = qq{<http://Example.com/MixedCase/Path?Foo=Bar>};
    $clean_post = qq{&lt;http://Example.com/MixedCase/Path?Foo=Bar&gt;};
    $clean->();
    is( $orig_post, $clean_post, "bracketed URL keeps the case of its path and query" );

    $orig_post  = qq{<http://Example.com/Path?a=1&b=2>};
    $clean_post = qq{&lt;http://Example.com/Path?a=1&amp;b=2&gt;};
    $clean->();
    is( $orig_post, $clean_post, "bracketed URL escapes ampersands in its query" );

    $orig_post  = qq{<https://Example.com/Foo/>};
    $clean_post = qq{&lt;https://Example.com/Foo/&gt;};
    $clean->();
    is( $orig_post, $clean_post, "bracketed URL keeps its trailing slash" );
}

note("mismatched and misnested tags");
{
    # form tags not in a form should be displayed
    my $form_inner = qq{<select><option>hello</option><option>bye</option></select>};
    $orig_post  = qq{<form>$form_inner</form>};
    $clean_post = qq{<form>$form_inner</form>};
    $clean->();
    is( $orig_post, $clean_post, "form tags within a form are allowed" );

    $orig_post = $form_inner;
    $clean_post =
qq{&lt;select ... &gt;&lt;option ... &gt;hello&lt;/option&gt;&lt;option ... &gt;bye&lt;/option&gt;&lt;/select&gt;};
    $clean->();
    is( $orig_post, $clean_post, "form tags outside a form are escaped and displayed" );

    my $table_inner = qq{<tr><td>hello</td><td>bye</td></tr>};
    $orig_post  = qq{<table>$table_inner</table>};
    $clean_post = qq{<table>$table_inner</table>};
    $clean->();
    is( $orig_post, $clean_post, "table tags within a table are allowed" );

    $orig_post  = $table_inner;
    $clean_post = qq{&lt;tr&gt;&lt;td&gt;hello&lt;/td&gt;&lt;td&gt;bye&lt;/td&gt;&lt;/tr&gt;};
    $clean->();
    is( $orig_post, $clean_post, "table tags outside a table are escaped and displayed" );

    $orig_post  = qq{strong</strong> not <em><b>strong</em></b>};
    $clean_post = qq{strong not <em><b>strong</b></em>};
    $clean->();
    is( $orig_post, $clean_post,
        "mismatched closing tags or misnested closing tags shouldn't be displayed" );

    $orig_post  = qq{before <i>in i<i/> after};
    $clean_post = qq{before <i>in i<i> after</i></i>};
    $clean->();
    is( $orig_post, $clean_post,
        "self-closing tags that aren't actually self-closing should still be closed." );

    $orig_post  = qq{<p>line one<br>line two<br>line three<br>line four</p><p>new paragraph</p>};
    $clean_post = qq{<p>line one<br>line two<br>line three<br>line four</p><p>new paragraph</p>};
    $clean->( { editor => 'html_raw0' } );
    is( $orig_post, $clean_post,
        "empty tags don't get erroneously closed when closing their parent element." );

    $entry_text = qq{before <strong><cut text="cut">in strong</strong>out strong</cut>after};

    $orig_post = $entry_text;
    $cut_text  = qq{in strongout strong};
    $clean->( { cut_retrieve => 1 } );
    is( $orig_post, $cut_text,
        "Text under cut with mismatched HTML tags within and with-out the cut (ignored)" );

    $orig_post  = $entry_text;
    $clean_post = qq{before <strong><a name="cutid1"></a>in strong</strong>out strongafter};
    $clean->();
    is( $orig_post, $clean_post,
        "Full text of entry, with mismatched HTML tags within and with-out the cut" );
}

subtest 'Unclosed tag warnings preserve invalid markup error precedence' => sub {
    my $source = '<strong>before <span broken!>after';
    my ( $parse_error, $cut_warning, $full_entry_warning );
    my $entry = $source;
    LJ::CleanHTML::clean_event(
        \$entry,
        {
            editor      => 'html_raw0',
            cuturl      => '/123.html',
            errref      => \$parse_error,
            verbose_err => \$cut_warning,
        }
    );

    my $details = ref($cut_warning) eq 'HASH' ? $cut_warning : { error => $cut_warning };
    is( $parse_error, 'parseerror', 'The invalid markup still triggers a parse error' );
    is( $details->{error}, '.error.markup.unclosed', 'With a cut URL, the unclosed warning wins' );
    like( $details->{opts}{tags},
        qr/&lt;strong&gt;.*?before/, 'The warning includes the unclosed opener and nearby source' );

    $entry = $source;
    LJ::CleanHTML::clean_event( \$entry,
        { editor => 'html_raw0', verbose_err => \$full_entry_warning } );
    is( $full_entry_warning->{error},
        '.error.markup.extra', 'Without a cut URL, the detailed invalid markup warning wins' );
};

subtest 'Unclosed tag warnings identify the opening markup' => sub {
    my $warning_for = sub {
        my ($entry) = @_;
        my $warning;
        LJ::CleanHTML::clean_event( \$entry, { verbose_err => \$warning, editor => 'html_raw0' } );
        return $warning;
    };

    my $warning = $warning_for->(
              'distant one two three four five six seven <strong>eight nine ten eleven twelve '
            . 'thirteen fourteen distant' );
    like(
        $warning->{opts}{tags},
qr/one two three four five six seven .*?&lt;strong&gt;.*?eight nine ten eleven twelve thirteen fourteen/,
        'Quotes the source on both sides of an unclosed opening tag'
    );
    unlike( $warning->{opts}{tags}, qr/distant/, 'Omits text beyond the nearby words' );

    $warning =
        $warning_for->( '<div><span>closed</span> first <span title="here > there">real &amp; '
            . q{'quoted' "text" <b>visible</b></div>} );
    like(
        $warning->{opts}{tags},
qr/&lt;span title=&quot;here &gt; there&quot;&gt;.*?real &amp;amp; &#39;quoted&#39; &quot;text&quot; &lt;b&gt;visible&lt;\/b&gt;/,
        'Uses the misnested opener, not the earlier closed span, and escapes the quoted source'
    );
    unlike( $warning->{opts}{tags},
        qr/<\/?(?:span|b|div)\b/, 'Entry markup cannot become markup in the warning' );

    $warning = $warning_for->('<textarea>short entry with an unfinished input');
    like(
        $warning->{opts}{tags},
        qr/&lt;textarea&gt;.*?short entry with an unfinished input/,
        'Includes context when textarea needs its special closing treatment'
    );

    $warning = $warning_for->('<em>first <strong>second');
    like(
        $warning->{opts}{tags},
        qr{<strong>&lt;strong&gt;</strong>second.*<strong>&lt;em&gt;</strong>first},
        'Highlights each opening tag separately when both are unclosed'
    );

    my $after_applet = '<applet>hidden</applet><applet>visible <strong>tail';
    my $applet_warning;
    LJ::CleanHTML::clean_event( \$after_applet,
        { verbose_err => \$applet_warning, editor => 'html_raw0' } );
    like(
        $after_applet,
        qr{visible <strong>tail</strong>},
        'Keeps content after an unclosed eaten element when generating warnings'
    );
    unlike( $after_applet, qr/hidden|<applet\b/, 'Still discards closed eaten elements' );
    like(
        $applet_warning->{opts}{tags},
        qr{visible <strong>&lt;strong&gt;</strong>tail},
        'Highlights the unclosed tag after an eaten element'
    );

    my $unicode = "\x{2603} outside <em>inside \x{2603}";
    $warning = $warning_for->($unicode);
    like(
        $warning->{opts}{tags},
        qr/\x{2603} outside .*?&lt;em&gt;.*?inside \x{2603}/,
        'Reports the correct location in a character string'
    );
    utf8::encode($unicode);
    $warning = $warning_for->($unicode);
    like(
        $warning->{opts}{tags},
        qr/\xe2\x98\x83 outside .*?&lt;em&gt;.*?inside \xe2\x98\x83/,
        'Reports the correct location in UTF-8 octets'
    );

    $warning = $warning_for->( ( 'w ' x 50 ) . '<em>tail' );
    like(
        $warning->{opts}{tags},
        qr/\.\.\. (?:w ){7}<strong>&lt;em&gt;<\/strong>tail/,
        'Applies seven-word limit before the opener even when character cap also triggers'
    );

    my $boundary_utf8 =
          ( 'p' x 20 )
        . "\x{1F600}"
        . ( 'q' x 237 )
        . "\x{2603} "
        . ( 'b' x 78 )
        . qq{<em>}
        . ( 'e' x 79 )
        . "\x{2603}"
        . ( 'f' x 237 )
        . "\x{1F600} trailing";
    utf8::encode($boundary_utf8);
    $warning = $warning_for->($boundary_utf8);
    unlike( $warning->{opts}{tags}, qr/\xef\xbf\xbd/,
'Truncating UTF-8 octets at 80- and 320-byte boundaries never produces replacement characters'
    );
    like(
        $warning->{opts}{tags},
        qr/\.\.\. \xe2\x98\x83 b{78}<strong>&lt;em&gt;<\/strong>e{79}\xe2\x98\x83 \.\.\./,
        'UTF-8 boundary truncation preserves intact characters at the before and after cuts'
    );

    my $long_opener_utf8 = qq{<span title="} . ( 'c' x 66 ) . "\x{2603}" . ( 'd' x 20 ) . qq{">};
    utf8::encode($long_opener_utf8);
    my $opener_ctx = LJ::CleanHTML::_unclosed_tag_context( \$long_opener_utf8,
        [ 'span', 0, length($long_opener_utf8) ] );
    unlike( $opener_ctx, qr/\xef\xbf\xbd/,
        'Truncating UTF-8 octets inside a long opening tag never produces replacement characters' );
    like(
        $opener_ctx,
        qr/<strong>&lt;span title=&quot;c{66}\xe2\x98\x83\.\.\.<\/strong>/,
        'Long opening tag truncation keeps the 80th multibyte character intact'
    );

    $warning = $warning_for->( '<strong>' . ( 'x' x 1000 ) . ' nearby words' );
    unlike( $warning->{opts}{tags}, qr/x{100}/, 'Does not quote an unbounded word' );

    ok( !defined $warning_for->('<strong>closed</strong><ul><li>optional</ul><p>optional'),
        'No warning for closed tags or optional end tags' );
};

1;
