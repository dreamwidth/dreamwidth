(function($) {
$.widget("dw.ajaxtip", $.ui.tooltip, {
    options: {
        content: undefined,
        items: "*",

        loadingContent: undefined,

        // replaces the tooltip's default classes, which add a theme drop shadow
        classes: { "ui-tooltip": "ui-corner-all ajaxtip" },
        position: {
            my: "left top+10",
            at: "left bottom",
            collision: "flipfit flipfit"
        }
    },
    _create: function() {
        var self = this;

        // we want to control what events trigger this widget, so remove the
        // tooltip's hover and focus triggers once it has set itself up
        this._super();
        this._off( this.element, "mouseover focusin" );

        // attach (and remove) custom handlers
        this._on({
            ajaxtipopen: function (event, ui) {
                self._on( ui.tooltip, {
                    // we want to bind the events to the tooltip
                    // but we want close() to use this.element
                    // so we have to call this.close() ourselves
                    mouseleave: function() { self.close(); },
                    focusout: function() { self.close(); }
                });
            },
            ajaxtipclose: function(event, ui) {
                self._off( ui.tooltip, "mouseleave focusout" );
            }
        });

        this.requests = [];
    },
    _open: function(event, target) {
        this._superApply( arguments );

        var tooltipData = this._find( target );
        if ( ! tooltipData ) return;

        var self = this;
        var $content = tooltipData.tooltip.find( ".ui-tooltip-content" );
        this._announce( $content );

        // forms inside a tooltip rewrite its content without going through the widget
        this._unwatch();
        this.watcher = new MutationObserver( function() {
            // a spinner coming or going changes no text, so there is nothing new to read
            if ( $content.text() !== self.liveRegion.text() ) self._announce( $content );
        });
        this.watcher.observe( $content[0], { childList: true, characterData: true, subtree: true } );
    },
    _unwatch: function() {
        if ( ! this.watcher ) return;
        this.watcher.disconnect();
        // its callback holds the tooltip's content, which would outlive the tooltip
        this.watcher = null;
    },
    // The tooltip fills its visually hidden live region for screen readers only
    // when it is created, so it misses content loaded later. Keep one copy of the
    // current content there, which must not be reachable by keyboard.
    _announce: function($content) {
        var $copy = $( "<div>" ).append( $content.contents().clone() );
        $copy.find( "[id], [name]" ).removeAttr( "id name" );
        $copy.find( "a[href]" ).removeAttr( "href" );
        $copy.find( "[tabindex]" ).removeAttr( "tabindex" );
        $copy.find( "button, input, select, textarea" ).prop( "disabled", true );
        this.liveRegion.empty().append( $copy );
    },
    close: function(event) {
        // a focused trigger keeps its tooltip when the pointer moves away
        if ( event && event.type === "mouseleave"
                && this.document[0].activeElement === event.currentTarget ) {
            return;
        }
        this._superApply( arguments );
        this._unwatch();
        this.liveRegion.empty();
    },
    // close everything except the target (if it was a tooltip)
    closeinactive: function($target) {
        var target_id = $target.attr( "id" );
        if ( ! this.tooltips[target_id] ) {
            this.close();
        }
    },
    error: function(msg) {
        this.option("content", msg);
        this.open();
    },
    success: function(msg) {
        var self = this;
        self.option("content", msg);
        self.open();

        // this is only a confirmation message. We can fade away quickly
        window.setTimeout( function() { self.close(); }, 1500 );
    },
    sticky: function(msg) {
        var self = this;
        self.option("content", msg);
        self.open();
        $.each(self.tooltips, function(id, data) {
            // auto-close handlers on the tooltip itself:
            self._off(data.tooltip, "mouseleave focusout");
            // auto-close handlers on the trigger element:
            data.element.off("mouseleave focusout");
        });
    },
    abort: function () {
        var self = this;
        if ( self.requests.length ) {
            $.each( self.requests, function (i, req) {
                req.abort();
            });
            self.requests = [];
        }
    },
    load: function(args) {
        /* opts is an object (or array of objects) containing overrides:
         *
         * endpoint : name of the endpoint we wish to use (not the URL)
         *
         * ajax     : options for the AJAX call, in case you want to override the defaults
         *            Here are the moste useful ones:
         *
         *    type      : POST or GET
         *    data      : any additional data to pass to the request
         *                 e.g., POST parameters
         *    context   : the context used for "this" in the callbacks
         *
         *    success   : success callback
         *    error     : error callback
         */

        var self = this;

        // abort and remove any old requests
        self.abort();

        if ( self.options.loadingContent ) {
            self.option("content", self.options.loadingContent);
            self.open();
        }

        $.each( Array.isArray( args ) ? args : [ args ], function (i, opts) {
            var endpoint_url = $.endpoint( opts["endpoint"] );

            var deferred = $.ajax( $.extend({
                url : endpoint_url,
                context: self,

                dataType: "json"
            }, opts.ajax ));
            self.requests.push( deferred );

            deferred.fail(function(jqxhr, status, error) {
                if ( status !== "abort" &&          // "abort" status means we cancelled the ajax request
                        ( error && jqxhr.status )   // empty error / status means we probably cilcked
                                                    // away from the page before the ajax request was completed
                    ) {
                    self.error( "Error contacting server: " + error );
                }
            });

            if ( ! self.options.loadingContent ) {
                 // now add the throbber. It will be removed automatically
                $(self.element).throbber( deferred );
            }
        } );

        // clean out requests queue once all requests have successfully completed
        $.when.apply( $, self.requests ).done(function() {
            self.requests = [];
        });

    }
});

$.extend( $.dw.ajaxtip, {
    closeall: function(e) {
        $(":dw-ajaxtip").ajaxtip( "closeinactive", $(e.target).closest(".ajaxtip") );
    }
});
})(jQuery, Site);

jQuery(function($) {
    $(document).click(function(e) {
        $.dw.ajaxtip.closeall(e);
    });
});
