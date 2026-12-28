// js/embedded-post.js
//
// Fit entry embeds to the height reported by the post.
//
// Authors:
//      SAPHID <saphid@users.noreply.github.com>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

(function () {
    'use strict';

    const selector = 'iframe.lj_embedcontent[data-auto-height]';

    function measure(frame) {
        // Before the first navigation the frame still belongs to this page.
        // Its load event will request the height from the embed host.
        if (frame.contentDocument && frame.contentDocument.URL === 'about:blank') return;
        frame.contentWindow.postMessage('dw-measure-post', new URL(frame.src).origin);
    }

    window.addEventListener('message', function (event) {
        const data = event.data;
        if (!data || data.type !== 'dw-post-height' ||
            !Number.isFinite(data.height) || data.height <= 0) return;

        for (const frame of document.querySelectorAll(selector)) {
            if (frame.contentWindow !== event.source) continue;
            if (new URL(frame.src).origin !== event.origin) return;
            const height = Math.max(50, Math.min(data.height, Number(frame.dataset.autoHeight)));
            frame.parentElement.style.paddingTop = height + 'px';
            return;
        }
    });

    // Cover frames already loaded and those revealed later from a placeholder.
    document.addEventListener('load', function (event) {
        if (event.target instanceof HTMLIFrameElement && event.target.matches(selector)) {
            measure(event.target);
        }
    }, true);
    document.querySelectorAll(selector).forEach(measure);
})();
