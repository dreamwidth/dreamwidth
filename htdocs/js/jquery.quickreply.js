// Helpers specific to quickreply aka quicker-reply and lessquick-reply aka The Critters
// See also jquery.talkform.js, jquery.replyforms.js
(function($) {
var _ok;
var customsubject;
var previous;
var firstCommentWidgetParent;

function can_continue() {
    if ( _ok == undefined )
        _ok =
            ($("#parenttalkid,#replyto,#dtid,#qrdiv,#qrformdiv,#qrform,#subject").length == 7);
    return _ok;
}

function update(data,widget) {
    // There's three target patterns:
    // - "entry-dw_dev-215060-reply" (lastn page, reply to entry)
    // - "topcomment", "bottomcomment" (entry page, reply to entry)
    // - "1236487" (entry page, reply to comment)
    var targetParts = data.target.split("-");
    if ( targetParts.length === 1 ) {
        data.dtid = data.target;
    } else {
        data.dtid = 0;
        $("#journal").val(targetParts[1]);
        $("#itemid").val(targetParts[2]);
        $("#basepath").val(document.location.protocol + "//" +
                            targetParts[1].replace("_", "-") + "." + Site.user_domain +
                            "/" + targetParts[2] + ".html?");
        data.stayOnPage = true;
    }
    $("#qrform").data("stayOnPage", data.stayOnPage);

    $("#parenttalkid, #replyto").val(data.pid);
    $("#dtid").val(data.dtid);

    var old_subject;
    if ( previous ) {
        old_subject = previous.subject;
        previous.widget.hide();
    }

    var subject = $("#subject");
    var cur_subject = subject.val();

    if ( old_subject != undefined && cur_subject != old_subject )
        customsubject = true;
    if ( ! customsubject || cur_subject == "" )
        subject.val(data.subject);

    $("#prop_picture_keyword").change();

    // If we previously munged the layout of #qrformdiv, reset it.
    $('#qrformdiv').removeAttr('style').removeClass('width-adjusted');

    // If replying to a comment, sort out the width. If the reply form would be
    // super-small but there's plenty of whitespace to the left due to comment
    // indentation, extend the form out to the left.
    if ( data.target.match(/^\d+$/) ) {
        if ( ! firstCommentWidgetParent ) {
            // Parent element of the ljqrtNNNNN divs is different from style to
            // style, so we can't hardcode it.
            firstCommentWidgetParent = $('.comment').first().find('[data-quickreply-container]').parent();
        }
        // .width() always gives content width, which is what we want here.
        var maxAvailableCommentWidth = firstCommentWidgetParent.width();
        var plannedWidth = widget.parent().width();
        // 750px seems a reasonable size on desktop. If we're mobile or
        // otherwise too small for that, just max out what we've got.
        var minWidth = Math.min( 750, maxAvailableCommentWidth );
        if ( plannedWidth < minWidth ) {
            // Ascend and grab the first non-transparent background color we
            // see, so the form fields aren't just dangling out in space
            var backgroundColor;
            // not guessing every browser's exact stringification of computed transparent
            var rootBackgroundColor = $(':root').css('background-color');
            widget.parentsUntil('.comment-thread').each(function(i, element) {
                var bg = $(element).css('background-color');
                if ( bg !== rootBackgroundColor ) {
                    backgroundColor = bg;
                    return false; // exit .each() early
                }
            });
            // #qrdiv is the sacrificial inline-display wrapper. #qrformdiv is
            // the block-display workhorse behind it.
            $('#qrformdiv').css({
                'min-width': minWidth,
                'position': 'relative',
                'right': minWidth - plannedWidth + 'px',
                'background-color': backgroundColor
            }).addClass('width-adjusted');
        }
    }

    // display: inline is to keep the whole container from getting kicked sideways by a float.
    $("#qrdiv").show().css("display", "inline").appendTo(widget);
    widget.show();
    // Not jQuery's focus(), which skips a hidden box: the rich text editor
    // hides it and takes over its focus().
    $("#body")[0].focus();

    previous = {
        subject: data.subject,
        widget: widget
    };
};

$.widget("dw.quickreply", {
    options: {
        target: undefined,
        stayOnPage: false,
        dtid: undefined,
        pid: undefined,
        subject: undefined
    },
    _create: function() {
        var self = this;
        self.element.click(function(e){
            if ( ! can_continue() ) return;
            e.stopPropagation();
            e.preventDefault();
            update(self.options, self.widget())
        }).click();

        $(".qr-icon").find("img")
            .attr("src", $(this).find("option:selected").data("url"))
            .removeAttr("width").removeAttr("height");
    },
    widget: function() {
        return this.options.target ? $("#ljqrt"+this.options.target) : [];
    }
});

$.extend( $.dw.quickreply, {
    can_continue: function() { return _ok; }
} );

})(jQuery);

jQuery(function($) {
    function updateReadLinkCount($readLink, count) {
        if ( typeof count === "string" && /^\d+$/.test(count.trim()) ) {
            count = Number(count);
        }
        if ( !Number.isSafeInteger(count) || count < 0 ) {
            return;
        }

        var countText = String(count);
        var $count = $readLink.find(".entry-comment-count");
        if ( $count.length ) {
            $count.text(countText);
        }

        var form = count === 1 ? "sing" : count === 2 ? "dual" : "plur";
        var commentText = $readLink.attr("data-" + form);
        if ( commentText === undefined ) {
            return;
        }
        if ( form === "plur" ) {
            commentText = commentText.replace(/\d+/, countText);
        }

        if ( $count.length ) {
            $readLink.attr({ title: commentText, "aria-label": commentText });
        } else {
            $readLink.text(commentText);
        }
    }

    // Where the reply is going, and what it says, as of now.
    function replyState() {
        // the rich text editor writes to the textarea after a pause in typing
        if ( window.DWEditor ) DWEditor.flush("body");

        return ["#journal", "#itemid", "#parenttalkid", "#dtid", "#prop_editor", "#body",
                "#subject", "#prop_picture_keyword"]
            .map(function(selector) { return $(selector).val(); });
    }

    $("#qrform").submit(function(e) {
        var $form = $(this);

        if ($form.data("stayOnPage")) {
            e.preventDefault();
            e.stopPropagation();

            var sent = replyState();
            function unchanged() {
                return JSON.stringify(replyState()) === JSON.stringify(sent);
            }

            // Rich text still loading when this was sent converts the draft
            // when it arrives. If it converts just what was sent, the result
            // is still what was sent: take its format and text (4 and 5).
            var converting;
            $("#body").off(".qrsent")
                .on("dw-converting.qrsent", function() {
                    var now = replyState();
                    converting = now[4] === sent[4] && now[5] === sent[5];
                })
                .on("dw-converted.qrsent", function() {
                    if ( !converting ) return;
                    var now = replyState();
                    sent[4] = now[4];
                    sent[5] = now[5];
                });

            // The form can be moved to another reply before the answer comes,
            // so where the answer belongs is settled now.
            var $container = $("#qrdiv").parent();
            var $links = $("[data-quickreply-target='" + $container.data("quickreply-container") + "']");
            var $readLink = $links.find(".entry-readlink a");
            function formIsHere() {
                return $("#qrdiv").parent()[0] === $container[0];
            }

            $("#submitpost").ajaxtip() // init
            .ajaxtip( "load", {
                endpoint: "addcomment",

                ajax: {
                    type: "POST",

                    data: $form.serialize(),

                    success: function( data, status, jqxhr ) {
                        if ( data.error ) {
                            if ( data.error === "Client error: Message looks like spam" && unchanged() ) {
                                // It just wants a captcha; disable ajax and take the long way around.
                                $form.data("stayOnPage", false).submit();
                            } else {
                                // Go bother grandma cuz mom don't care.
                                var $at = formIsHere() ? $("#submitpost") : $links.first();
                                $at.ajaxtip().ajaxtip( "error", data.error );
                            }
                        } else {
                            $container
                                .slideUp(function() {
                                    // reset form, only if it's still on this reply
                                    // and holds exactly what was posted: anything
                                    // changed since is the next draft.
                                    if ( formIsHere() && unchanged() ) {
                                        $("#subject").val("");
                                        if ( window.DWEditor ) DWEditor.reset("body");
                                        $("#body").val("");

                                        var $iconSelect = $("#prop_picture_keyword");
                                        if ( $iconSelect.length > 0 ) {
                                            $iconSelect.get(0).selectedIndex = 0;
                                            $iconSelect.trigger("change");
                                        }
                                    }

                                    // for the 0 -> 1 case, when the link starts out hidden
                                    $readLink.parent().show().next(".entry-readlink-empty").hide();
                                    updateReadLinkCount($readLink, data.count);

                                    $readLink.ajaxtip(); // init
                                    if (data.extra) {
                                        // success message plus extra actions
                                        $readLink.ajaxtip("sticky", data.message + ' ' + data.extra);
                                    } else {
                                        // plain success message
                                        $readLink.ajaxtip("success", data.message);
                                    }
                                });

                        }
                    }
                }
            });
        } else {
            // prevent double-submits
            $form.find('input[type="submit"]').prop("disabled", true);

            var dtid = $("#dtid");
            if ( ! Number(dtid.val()) )
                dtid.val("0");

            // ...and then carry on.
        }
    });

    $("#submitpview").on("click", function(e){
        $("#qrform").data("stayOnPage", false);
        // Why use a hidden input for the real "submitpreview" instead of just
        // relying on the button? Because we disable the submit buttons to guard
        // against double-submits, and that causes the preview button's value to
        // appear as falsy when the form data arrives back in perl-land, which
        // in turn causes surprise posts.
        $("#qrform input[name='submitpreview']").val(1);
        $("#qrform").attr("action", Site.siteroot + "/talkpost_do" );
    });
    $("#submitpost").on("click", function(e){
        $("#qrform").attr("action", Site.siteroot + "/talkpost_do" );
    });
    $("#submitmoreopts").on("click", function(e) {
        e.preventDefault();
        e.stopPropagation();

        var qrform = $("#qrform");
        var replyto = Number($("#dtid").val());
        var pid = Number($("#parenttalkid").val());
        var basepath = $("#basepath").val();
        var isSameDomain = (new URL(basepath)).hostname === document.location.hostname;

        if(replyto > 0 && pid > 0) {
            qrform.attr("action", basepath + "replyto=" + replyto );
        } else {
            qrform.attr("action", basepath + "mode=reply" );
        }

        qrform.data("stayOnPage", false);

        if ( fetch && !isSameDomain ) {
            // Do a preflight request to ensure we have a domain session cookie
            // on the other journal, so we don't lose comment text for replies
            // from the reading page.

            // get_domain_session wants a "return" URL. Doesn't matter what it
            // is, as long as it's 1. on the target journal domain and 2. fast.
            var returnTo = new URL(basepath);
            returnTo.pathname = '/robots.txt';
            returnTo.search = '';
            fetch(Site.siteroot + '/misc/get_domain_session?return=' + encodeURIComponent(returnTo.href),
                {mode: 'no-cors', credentials: 'include'}
            ).then(function() {
                qrform.submit();
            });
        } else {
            qrform.submit();
        }
    });

});


function quickreply(target, pid, newsubject, trigger) {
    trigger = trigger || document;

    $(trigger).quickreply({ target: target, pid: pid, subject: newsubject })
            .attr("onclick", null);
    return ! $.dw.quickreply.can_continue();
}
