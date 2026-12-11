jQuery(function($) {
    function saveOriginalValues(elements) {
        elements.filter(":radio, :checkbox").each(function() {
            var $this = $(this);
            $this.data("originalValue",  $this.is(":selected") || $this.is(":checked"));
        });
    }

    var $settings = $("#js-settings-panel");
    var $form = $("#js-post-options");
    var $inputs = $form.find("input");
    saveOriginalValues($inputs);

    var $columns = $(".sortable-components > .inner");
    // A rejected save replaces the form while rearrange mode is still open.
    var originalPanels = $settings.data("originalPanels") || $columns.get().map(function(column) {
        return $(column).children(".component");
    });
    $settings.data("originalPanels", originalPanels);

    var $cancel_button = $("<button class='secondary right'>Cancel</button>").click(function(e) {
        e.preventDefault();

        $form.trigger( "settings.cancel" );
    });

    $inputs
        .filter(":submit")
            .after($cancel_button)
            .click(function(e) {
                    e.preventDefault();

                    var postPanels = [];
                    if ( $.fn.sortable ) {
                        $(".ui-sortable").each(function(columnNum) {
                            var panelNames = $(this).sortable("toArray", { attribute: "data-collapse"});
                            for ( var i = 0; i < panelNames.length; i++ ) {
                                if ( panelNames[i] != "" )
                                    postPanels.push( { "name" : "column_"+columnNum, "value": i+":"+panelNames[i] } );
                            }
                        });
                    }

                    var post = $(this.form).serialize();
                    var sep = ( post == "" ) ? "" : "&";
                    var jqxhr = $.post( Site.siteroot + "/__rpc_entryoptions", post + sep + $.param(postPanels) )
                        .done(function () {
                            stopEditing();
                            saveOriginalValues($inputs);
                        } )
                        .fail(function(response) {
                            $settings.html(response.responseText)
                        });

                    $(this).throbber( jqxhr );
                })
        .end()
        .filter(":checkbox[name='visible_panels']")
            .click(function() {
                $("." + this.value + "-component").toggleClass("inactive-component");
            })
        .end()
        .filter(":radio[name='entry_field_width']")
            .click(function() {
                var val = $(this).val();
                $("#js-post-entry")
                    .toggleClass("entry-full-width", val == "F" )
                    .toggleClass("entry-partial-width", val == "P" );
            })
        .end();

    $form.on( "settings.cancel", function() {
        stopEditing();

        $columns.each(function(index) {
            $(this).prepend(originalPanels[index]);
        });

        // restore to original
        $inputs.filter(":radio").each(function(i,val) {
            var $this = $(this);
            if ($this.data("originalValue") != $this.is(":selected") ) $this.click();
        }).end()
        .filter(":checkbox").each(function(i,val) {
            var $this = $(this);
            if ($this.data("originalValue") != $this.is(":checked") ) $this.click();
        });
    });

    $("#js-minimal-animations").click(function() {
        $.fx.off = $(this).is(":checked");
    });

    function stopEditing() {
        if ( $.fn.sortable )
            $(".ui-sortable").sortable( "disable" ).enableSelection();
        $(document.body).removeClass("screen-customize-mode");

        $settings.removeData("originalPanels").slideUp();
    }

    function startEditing() {
        if ( $.fn.sortable )
            $(".ui-sortable").sortable( "enable" ).disableSelection();
        $(document.body).addClass("screen-customize-mode");
    }

    if ($(".sortable-column-text").length == 0) {
        // the combo handler ignores everything from "?v=" on, including the "_=" cache buster getScript adds
        $.getScript(Site.siteroot + "/js/??jquery/jquery.ui.mouse.js,jquery/jquery.ui.sortable.js?v=",
            setupSortable
        );
    }

    function setupSortable() {
        var $draginstructions = $("<div class='sortable-column-text'>drag and drop to rearrange</div>").disableSelection();

        $columns.sortable({
          connectWith: ".sortable-components > .inner",
          placeholder: "panel callout",
          forcePlaceholderSize: true,
          opacity: 0.8,
          cancel: ".sortable_column_text"
        })
        .sortable( "enable" ).disableSelection()
        .append($draginstructions);
    }

    startEditing();
});
