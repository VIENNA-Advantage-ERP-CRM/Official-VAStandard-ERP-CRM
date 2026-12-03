/**
 * VAS_272 Drafted / In-Process SOs Widget (Sales Order dashboard, 3x1 KPI split tile)
 * Purpose - Work in the pipeline that has not yet become a firm commitment: Sales
 *           Orders with DocStatus 'DR' (Drafted - someone started them and stopped)
 *           or 'IP' (In Process - complete but held mid-workflow, usually awaiting
 *           approval/credit clearance). All-time/current pipeline, not month-scoped.
 *           These two states never appear in any other Sales Order KPI on this
 *           dashboard. Click / Enter / Space opens a drill-down modal with a 4-card
 *           stat strip and a paginated, newest-first table with a stage chip (neutral
 *           for Drafted, prop for In process - the one place those two tints appear
 *           together). SO number opens a record-preview child modal and the lines
 *           icon opens a lines-only child modal (both fed by one
 *           GetSalesOrderDetail fetch).
 *
 * Design  - 05-kpi-drafted-in-process.html / .md: glass 3x1 KPI tile with a split
 *           layout - headline + meta (just the combined value) on the left, a
 *           compound "N · M" figure over a two-line "drafted · / in process" label on
 *           the right - "info" (informational, neither good nor bad) tone and border
 *           tint. Modal shell, stat tiles, chips and paginated table match the same
 *           design language as VAS_270/271's shared Sales Order record-preview modal -
 *           reused here as this widget's own self-contained copy, matching how every
 *           widget controller/JS pair in this codebase owns its own modal
 *           implementation.
 *
 * Modal   - Documents (top-level) -> Record / Lines (child, back-navigable), same
 *           { title, subtitle, size, render } config-stack engine as VAS_270/271 -
 *           "back" pops the stack and re-runs the popped config's render() from its
 *           own already-fetched state, never stale HTML.
 *
 * Backend - VAS_272_DraftedInProcessSOsWidget/GetSummary            (GET -> tile + stat-strip figures)
 *           VAS_272_DraftedInProcessSOsWidget/GetOrders             (GET page,size -> paginated documents, newest first)
 *           VAS_272_DraftedInProcessSOsWidget/GetSalesOrderDetail   (GET id -> order + lines)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                                                          | Message Key
 * ----+------------------------------------------------------------------------+--------------------------------
 *  1  | Drafted / In-Process SOs                                              | VAS_272_Title
 *  2  | drafted ·                                                             | VAS_272_SideLabelLine1
 *  3  | in process                                                            | VAS_272_SideLabelLine2
 *  4  | No documents in progress                                              | VAS_272_ZeroState
 *  5  | Figures unavailable                                                   | VAS_272_ErrorState
 *  6  | Total documents                                                       | VAS_272_StatTotalDocuments
 *  7  | Drafted                                                               | VAS_272_StatDrafted
 *  8  | In Progress (Sr 8.22; was VAS_272_StatInProcess)                       | VAS_272_StatInProgress
 *  9  | Value                                                                 | VAS_272_StatValue
 * 10  | Documents                                                             | VAS_272_SectionHeading
 * 11  | newest first                                                          | VAS_272_NewestFirst
 * 12  | SO No                                                                 | VAS_272_ColSoNo
 * 13  | SO date                                                               | VAS_272_SoDate
 * 14  | Customer                                                              | VAS_272_Customer
 * 15  | Representative                                                        | VAS_272_Representative
 * 16  | Lines                                                                 | VAS_272_ColLines
 * 17  | Value                                                                 | VAS_272_ColValue
 * 18  | Stage                                                                 | VAS_272_ColStage
 * 19  | Drafted                                                               | VAS_272_StageDrafted
 * 20  | In Progress (Sr 8.22; was VAS_272_StageInProcess)                      | VAS_272_StageInProgress
 * 21  | Back                                                                  | VAS_272_Back
 * 22  | Close                                                                 | VAS_272_Close
 * 23  | Date promised                                                         | VAS_272_DatePromised
 * 24  | SO value                                                              | VAS_272_SoValue
 * 25  | Ship from                                                             | VAS_272_ShipFrom
 * 26  | Delivery mode                                                         | VAS_272_DeliveryMode
 * 27  | Document status                                                       | VAS_272_DocumentStatus
 * 28  | Delivery status                                                       | VAS_272_DeliveryStatus
 * 29  | Sales order lines                                                     | VAS_272_SalesOrderLines
 * 30  | Line                                                                  | VAS_272_ColLine
 * 31  | Product                                                               | VAS_272_ColProduct
 * 32  | Attribute                                                             | VAS_272_ColAttribute
 * 33  | UoM                                                                   | VAS_272_ColUom
 * 34  | Ordered                                                               | VAS_272_ColOrdered
 * 35  | Delivered                                                             | VAS_272_ColDelivered
 * 36  | Pending                                                               | VAS_272_ColPending
 * 37  | In stock                                                              | VAS_272_ColInStock
 * 38  | Rate                                                                  | VAS_272_ColRate
 * 39  | Amount                                                                | VAS_272_ColAmount
 * 40  | Line status                                                           | VAS_272_ColLineStatus
 * 41  | Delivered                                                             | VAS_272_DeliveryFull
 * 42  | Partially delivered                                                   | VAS_272_DeliveryPartial
 * 43  | Not delivered                                                         | VAS_272_DeliveryNone
 * 44  | (retired - a Drafted order's delivery status is shown blank, Sr 8.27)  | VAS_272_DeliveryNA
 * 45  | Partly delivered                                                      | VAS_272_LinePartial
 * 46  | In Progress (Sr 8.22; was VAS_272_LineInProcess)                       | VAS_272_LineInProgress
 * --  | in progress (tile side label, was VAS_272_SideLabelLine2)             | VAS_272_SideLabelInProgress
 * 47  | Drafted                                                               | VAS_272_LineDrafted
 * 48  | Sales order                                                           | VAS_272_SalesOrderPrefix
 * 49  | lines                                                                 | VAS_272_LinesSuffix
 * 50  | qty ordered                                                           | VAS_272_QtyOrderedSuffix
 * 51  | qty short of stock                                                    | VAS_272_QtyShortSuffix
 * 52  | Previous page                                                         | VAS_272_PrevPage
 * 53  | Next page                                                             | VAS_272_NextPage
 * 54  | of                                                                    | VAS_272_Of
 * 55  | Showing                                                               | VAS_272_Showing
 * 56  | Search is unavailable right now. Try again in a moment.               | VAS_272_LoadError
 */
; VAS = window.VAS || {};

; (function (VAS, $) {

    /* Sales Order dashboard request queue (shared by VAS_270-289).
       The dashboard starts ~20 widget calls at once on one login session and the server
       answers the overflow with HTTP 500 ("request queue limit of the session exceeded").
       GET calls are therefore run at most 3 at a time and retried (up to 2 times, with a
       short back-off) when the server answers 500/503/0. The first widget file loaded
       creates the singleton; every other widget reuses it. A failed card also gets a
       Retry button so the user never has to close and re-open the screen. */
    var VASSONet = window.__vasSONet = window.__vasSONet || (function () {
        var MAX_PARALLEL = 3, MAX_RETRIES = 2, running = 0, waiting = [];

        function pump() {
            while (running < MAX_PARALLEL && waiting.length) { start(waiting.shift()); }
        }

        function start(job) {
            running++;
            var o = job.opts;
            $.ajax($.extend({}, o, {
                success: function () {
                    running--;
                    if (o.success) { o.success.apply(this, arguments); }
                    pump();
                },
                error: function (xhr) {
                    var self = this, args = arguments;
                    running--;
                    var st = xhr ? xhr.status : 0;
                    if (job.tries < MAX_RETRIES && (st === 500 || st === 503 || st === 0) && xhr.statusText !== 'abort') {
                        job.tries++;
                        setTimeout(function () { waiting.push(job); pump(); }, 400 * job.tries + Math.floor(Math.random() * 300));
                    } else if (o.error) {
                        o.error.apply(self, args);
                    }
                    pump();
                }
            }));
        }

        function injectStyle() {
            if (document.getElementById('vasso-retry-style')) { return; }
            var st = document.createElement('style');
            st.id = 'vasso-retry-style';
            st.textContent = '.vasso-retry{position:absolute;right:10px;bottom:8px;z-index:3;border:1px solid currentColor;' +
                'background:rgba(255,255,255,.85);color:#1a5fb4;border-radius:12px;padding:2px 12px;font-size:12px;' +
                'line-height:18px;cursor:pointer}.vasso-retry:hover,.vasso-retry:focus{background:#fff;outline:2px solid #1a5fb4}';
            document.head.appendChild(st);
        }

        return {
            // GET calls are queued/retried; anything else (e.g. a POST that creates a record) runs untouched.
            ajax: function (o) {
                if (o && o.type && String(o.type).toUpperCase() !== 'GET') { return $.ajax(o); }
                waiting.push({ opts: o, tries: 0 });
                pump();
            },
            // Adds a Retry button to a widget root that is showing its error state.
            retry: function ($root, widget) {
                injectStyle();
                $root.find('.vasso-retry').remove();
                if ($root.css('position') === 'static') { $root.css('position', 'relative'); }
                var text = '';
                try { text = VIS.Msg.translate(VIS.Env.getCtx(), 'VAS_SO_Retry'); } catch (e) { text = ''; }
                if (!text || text === 'VAS_SO_Retry' || String(text).charAt(0) === '[') { text = 'Retry'; }
                $('<button type="button" class="vasso-retry"></button>').text(text)
                    .attr('title', text)
                    .on('click', function (e) {
                        e.stopPropagation();
                        $(this).remove();
                        widget.refreshWidget();
                    })
                    .appendTo($root);
            }
        };
    })();


    var MAX_ROWS_PER_PAGE = 10;
    var MIN_ROWS_PER_PAGE = 2;
    // VAS163 2026-11-11: Row 31 Sales Order window opened by the document number (as VAS_270/271).
    var ZOOM_WINDOW_NAME = 'VAS_SalesOrder';
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    /* design.md §Widget Header / §Measurement Setup: keep --dash-inline-size on
       :root equal to the dashboard container's current pixel width so the widget
       clamp resolves against the dashboard's visible width, not the viewport. A
       single document-level ResizeObserver serves every widget (matches VAS_269/270/271). */
    function ensureDashInlineSizeVar($el) {
        if (window.__vasDashInlineSizeObserver) { return; }
        if (typeof ResizeObserver === 'undefined') { return; }

        var container = $el.closest('.vis-widget-container, [data-dashboard-container]')[0];
        if (!container) { return; }

        var write = function () {
            document.documentElement.style.setProperty('--dash-inline-size', container.clientWidth + 'px');
        };

        window.__vasDashInlineSizeObserver = new ResizeObserver(write);
        window.__vasDashInlineSizeObserver.observe(container);
        write();
    }

    VAS.VAS_272_DraftedInProcessSOsWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas272-root">');
        var $tile;
        var $mask, $modal, $mHead, $mTitle, $mSub, $mBack, $mBody, $mFoot;

        var SELF_ENDPOINT = 'VAS_272_DraftedInProcessSOsWidget/';
        var zoomWindowId = 0; // VAS163 2026-11-11: Row 31 cached Sales Order window id
        // Per-instance event-namespace suffix (Sr 8.28): disposing an old instance must
        // not unbind the window handlers of a re-created one with the same widget id.
        var instanceTag = 'i' + Math.random().toString(36).slice(2, 9);

        var summary = null;           // last fetched GetSummary payload
        var currency = { iso: '', symbol: '', precision: null }; // VAS163: base currency from GetSummary
        var summaryState = 'loading'; // 'loading' | 'ready' | 'error'
        var docsState = { page: 0, size: MAX_ROWS_PER_PAGE, total: 0, rows: [] };
        var lineState = null;         // { order, lines, page, size, tableId }
        var cfgStack = [];
        var currentCfg = null;

        var translatedTexts = null;

        /** Loads every message key this widget uses with a single VIS.Msg.translate call. */
        function loadMessages() {
            var elements = [
                'VAS_272_Title', 'VAS_272_SideLabelLine1', 'VAS_272_SideLabelInProgress', 'VAS_272_ErrorState',
                'VAS_272_ZeroState', 'VAS_272_Back', 'VAS_272_Close', 'VAS_272_LoadError',
                'VAS_272_StatTotalDocuments', 'VAS_272_StatDrafted', 'VAS_272_StatInProgress', 'VAS_272_StatValue',
                'VAS_272_SectionHeading', 'VAS_272_ColSoNo', 'VAS_272_SoDate', 'VAS_272_Customer',
                'VAS_272_Representative', 'VAS_272_ColLines', 'VAS_272_ColValue', 'VAS_272_ColStage',
                'VAS_272_Showing', 'VAS_272_Of', 'VAS_272_NewestFirst', 'VAS_272_PrevPage', 'VAS_272_NextPage',
                'VAS_272_LineDrafted', 'VAS_272_DeliveryFull', 'VAS_272_LinePartial', 'VAS_272_LineInProgress',
                'VAS_272_DatePromised', 'VAS_272_SoValue', 'VAS_272_ShipFrom', 'VAS_272_DeliveryMode',
                'VAS_272_DocumentStatus', 'VAS_272_DeliveryStatus', 'VAS_272_SalesOrderLines',
                'VAS_272_LinesSuffix', 'VAS_272_QtyOrderedSuffix', 'VAS_272_QtyShortSuffix',
                'VAS_272_SalesOrderPrefix', 'VAS_272_ColLine', 'VAS_272_ColOrdered', 'VAS_272_ColPending',
                'VAS_272_ColProduct', 'VAS_272_ColAttribute', 'VAS_272_ColUom', 'VAS_272_ColDelivered',
                'VAS_272_ColInStock', 'VAS_272_ColRate', 'VAS_272_ColAmount', 'VAS_272_ColLineStatus'
            ];
            try { translatedTexts = VIS.Msg.translate(VIS.Env.getCtx(), elements, true) || {}; }
            catch (e) { translatedTexts = {}; }
        }

        // A missing message key must never render raw ("[KEY]") - fall back to the English text.
        function label(key, fallback) {
            if (translatedTexts === null) { loadMessages(); }
            var text = translatedTexts[key];
            if (!text || text === key || String(text).charAt(0) === '[') { return fallback || key; }
            return text;
        }

        // Browser culture drives every date / number format (window.navigator.language).
        function lang() { return window.navigator.language; }

        function escapeHtml(value) {
            return String(value == null ? '' : value)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        }

        function icon(name) {
            if (name === 'close') {
                return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';
            }
            if (name === 'back') {
                return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>';
            }
            if (name === 'prev') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg>';
            }
            if (name === 'next') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>';
            }
            if (name === 'lines') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';
            }
            return '';
        }

        // Indian-numbering display convention (₹ x.xx Cr / ₹ x.xx L / grouped
        // integer), matching every other widget on this dashboard.
        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // Base (accounting-schema) currency sent by the server with the summary payload.
        function applyCurrency(data) {
            if (!data) { return; }
            currency.iso = data.CurrencyIso || '';
            currency.symbol = data.CurrencySymbol || '';
            currency.precision = (typeof data.CurrencyPrecision === 'number') ? data.CurrencyPrecision : null;
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatINR(value) {
            // VAS163 2026-11-23: compact amount through the common VIS.Util.BrowserCultureFormatter, as the Sales Quotation /
            // Customer Master / Service Contract widgets do: the unit (K / M / Mio. / L / Cr / 万 ...), digits and the currency
            // symbol position come from the browser culture; ISO code, symbol and precision from the server.
            var n = Number(value || 0); if (!isFinite(n)) { n = 0; }
            var sign = n < 0 ? '-' : '';
            var isoCode = String(currency.iso || '').trim();
            var compact = VIS.Util.BrowserCultureFormatter.formatCompactAmount(n, isoCode, currency.precision);
            if (isoCode) {
                try {
                    var parts = new Intl.NumberFormat(window.navigator.language, { style: 'currency', currency: isoCode }).formatToParts(1);
                    var ci = -1, ni = -1;
                    parts.forEach(function (p, idx) {
                        if (p.type === 'currency' && ci < 0) { ci = idx; }
                        if (p.type === 'integer' && ni < 0) { ni = idx; }
                    });
                    if (ci >= 0 && ni >= 0) {
                        var sym = parts[ci].value;
                        if (ci < ni) {
                            return sign + sym + (parts[ci + 1] && parts[ci + 1].type === 'literal' ? parts[ci + 1].value : '') + compact;
                        }
                        return sign + compact + (parts[ci - 1] && parts[ci - 1].type === 'literal' ? parts[ci - 1].value : '') + sym;
                    }
                } catch (e) { /* fall back to the server symbol in front */ }
            }
            return sign + (String(currency.symbol || '').trim() || isoCode) + compact;
        }

        // VAS163 2026-11-12: formatAmount was called but never defined (ReferenceError) - compact base-currency amount.
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatAmount(value) {
            // VAS163 2026-11-23: same base-currency compact amount as formatINR() (browser culture).
            return formatINR(value);
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatNum(value) {
            return Math.round(Number(value || 0)).toLocaleString(window.navigator.language);
        }

        // Sr 8.26: amounts in the order's (price list's) own currency and precision.
        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatMoney(value, symbol, precision, iso) {
            if (symbol === undefined && iso === undefined) { return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol }); } // no currency passed -> base currency
            return VAS.formatAmountByBrowser(Number(value || 0), iso || '', precision, { symbol: symbol || '' });
        }

        // Line quantities are in the selected UOM and can be fractional.
        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatQty(value) {
            return Number(value || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 2 });
        }

        // A description made only of blanks / separators is not an attribute value (VAS_203 rule).
        function hasAttributeValue(text) {
            return !!text && /[^\s\-‐-―_.,:;()\[\]\/\\|]/.test(String(text));
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function parseIso(iso) {
            var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
            if (!m) { return null; }
            var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
            return isNaN(d.getTime()) ? null : d;
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatDateShort(iso) {
            var d = parseIso(iso);
            if (!d) { return ''; }
            return d.toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' }); // VAS163 2026-11-20: Sr 244 dates show the year
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatDateFull(iso) {
            var d = parseIso(iso);
            if (!d) { return ''; }
            return d.toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' });
        }

        function parseResponse(res) {
            var data = res;
            if (typeof data === 'string') { data = JSON.parse(data); }
            if (typeof data === 'string') { data = JSON.parse(data); }
            return data || {};
        }

        function cellHtml(value, cls, align) {
            return '<span class="vas272-cell' + (align === 'right' ? ' right' : '') + ' ' + cls + '" title="' + escapeHtml(value) + '">' + escapeHtml(value) + '</span>';
        }

        function statTile(l, v) {
            return '<div class="vas272-mstat"><div class="l">' + escapeHtml(l) + '</div><div class="v" title="' + escapeHtml(v) + '">' + escapeHtml(v) + '</div></div>';
        }

        /* ============================================================
         * Tile
         * ============================================================ */
        function createWidget() {
            $tile = $(
                '<button type="button" class="vas272-tile" aria-label="' + escapeHtml(label('VAS_272_Title', 'Drafted / In-Process SOs')) + '">' +
                    '<p class="vas272-title">' + escapeHtml(label('VAS_272_Title', 'Drafted / In-Process SOs')) + '</p>' +
                    '<div class="vas272-row">' +
                        '<div class="vas272-left">' +
                            '<p class="vas272-val"><span class="vas272-skel"></span></p>' +
                            '<p class="vas272-meta"></p>' +
                        '</div>' +
                        '<div class="vas272-side">' +
                            '<div class="v"><span class="vas272-skel"></span></div>' +
                            '<div class="l"></div>' +
                        '</div>' +
                    '</div>' +
                '</button>'
            );
            $root.append($tile);
            bindTile();
        }

        /* Sr 8.28: (re)binds the tile click. Run on init AND on every refresh - after a
           "refresh all" from the mosaic panel the host can strip jQuery handlers from
           the widget's DOM (re-attaching the same nodes), which left a tile that
           rendered fine but opened nothing. off() first keeps it to one handler. */
        function bindTile() {
            if (!$tile) { return; }
            $tile.off('click.vas272').on('click.vas272', function () { openDocumentsModal(); });
        }

        function sideLabelHtml() {
            return escapeHtml(label('VAS_272_SideLabelLine1', 'drafted ·')) + '<br/>' + escapeHtml(label('VAS_272_SideLabelInProgress', 'in progress'));
        }

        function renderTile() {
            var $val = $tile.find('.vas272-val');
            var $meta = $tile.find('.vas272-meta');
            var $sideV = $tile.find('.vas272-side .v');
            var $sideL = $tile.find('.vas272-side .l');

            $sideL.html(sideLabelHtml());

            if (summaryState === 'loading') {
                $val.html('<span class="vas272-skel"></span>');
                $meta.text('');
                $sideV.html('<span class="vas272-skel"></span>');
                $tile.removeAttr('aria-disabled');
                return;
            }
            if (summaryState === 'error' || !summary) {
                $val.removeClass().addClass('vas272-val error').text('—');
                $meta.text(label('VAS_272_ErrorState', 'Figures unavailable'));
                VASSONet.retry($root, $self);
                $sideV.text('—');
                $tile.attr('aria-disabled', 'true');
                return;
            }

            $tile.removeAttr('aria-disabled');
            $val.removeClass().addClass('vas272-val info').text(formatNum(summary.TotalCount));
            // VAS163 2026-11-27: Sr 310 each status followed by its count, one per row, labels and counts aligned:
            // "Drafted - 103" / "In Progress - 7" (replaces the "103 - 7" figure over stacked labels).
            var draftedLabel = label('VAS_272_StatDrafted', 'Drafted');
            var inProgressLabel = label('VAS_272_SideLabelInProgress', 'In Progress');
            $sideL.empty();
            $sideV.html(
                '<span class="vas272-st">' +
                    '<span class="vas272-st-l" title="' + escapeHtml(draftedLabel) + '">' + escapeHtml(draftedLabel) + '</span><span class="vas272-st-s">-</span>' +
                    '<span class="vas272-st-n" title="' + escapeHtml(formatNum(summary.DraftedCount)) + '">' + escapeHtml(formatNum(summary.DraftedCount)) + '</span>' +
                    '<span class="vas272-st-l" title="' + escapeHtml(inProgressLabel) + '">' + escapeHtml(inProgressLabel) + '</span><span class="vas272-st-s">-</span>' +
                    '<span class="vas272-st-n" title="' + escapeHtml(formatNum(summary.InProcessCount)) + '">' + escapeHtml(formatNum(summary.InProcessCount)) + '</span>' +
                '</span>');

            if (summary.TotalCount <= 0) {
                $meta.text(label('VAS_272_ZeroState', 'No documents in progress'));
                return;
            }

            var meta = formatAmount(summary.TotalValue);
            $meta.attr('title', meta).text(meta);
        }

        function loadSummary(done) {
            summaryState = 'loading';
            renderTile();

            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetSummary',
                type: 'GET', dataType: 'json', cache: false,
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error) { summaryState = 'error'; summary = null; }
                    else { summaryState = 'ready'; summary = parsed; applyCurrency(parsed); }
                    renderTile();
                    if (done) { done(!!summary); }
                },
                error: function () {
                    summaryState = 'error'; summary = null;
                    renderTile();
                    if (done) { done(false); }
                }
            });
        }

        /* ============================================================
         * Modal shell - lives on <body>, not inside $root, so the widget
         * cell's own overflow cannot clip it. Every screen is a
         * { title, subtitle, size, render } config; showScreen() pushes the
         * outgoing config onto cfgStack and paints the new one; backModal()
         * pops and re-renders the popped config from its own live state
         * (docsState / lineState) - never a frozen HTML snapshot.
         * ============================================================ */
        function createModal() {
            $mask = $('<div class="vas272-mask" role="dialog" aria-modal="true"></div>');
            $modal = $('<div class="vas272-modal"></div>');
            $mHead = $('<div class="vas272-mhead"></div>');
            var $htxt = $('<div class="vas272-htxt"></div>');
            $mBack = $('<button type="button" class="vas272-xbtn" aria-label="' + escapeHtml(label('VAS_272_Back', 'Back')) + '" hidden>' + icon('back') + '</button>');
            var $titleWrap = $('<div></div>');
            $mTitle = $('<h2></h2>');
            $mSub = $('<div class="vas272-msub"></div>');
            $titleWrap.append($mTitle, $mSub);
            $htxt.append($mBack, $titleWrap);
            var $closeBtn = $('<button type="button" class="vas272-xbtn" aria-label="' + escapeHtml(label('VAS_272_Close', 'Close')) + '">' + icon('close') + '</button>');
            $mHead.append($htxt, $closeBtn);

            $mBody = $('<div class="vas272-mbody"></div>');
            $mFoot = $('<div class="vas272-mfoot"></div>');

            $modal.append($mHead, $mBody, $mFoot);
            $mask.append($modal);
            $('body').append($mask);

            $closeBtn.on('click', closeModal);
            $mBack.on('click', backModal);
            $mBody.on('click', function (event) {
                var pageBtn = event.target.closest ? event.target.closest('[data-dir]') : null;
                if (pageBtn) { turnPage(pageBtn.getAttribute('data-table'), Number(pageBtn.getAttribute('data-dir'))); return; }
                // VAS163 2026-11-11: Row 24 Back / Close buttons on the lines table's pager row.
                var actBtn = event.target.closest ? event.target.closest('[data-mact]') : null;
                if (actBtn) { if (actBtn.getAttribute('data-mact') === 'back') { backModal(); } else { closeModal(); } return; }
                // VAS163 2026-11-11: Row 31 the document number opens that record on the Sales
                // Order screen (same behaviour as VAS_270/271) instead of the preview pop-up.
                var soBtn = event.target.closest ? event.target.closest('[data-so]') : null;
                if (soBtn) { openRecordInWindow(Number(soBtn.getAttribute('data-so'))); return; }
                var linesBtn = event.target.closest ? event.target.closest('[data-lines]') : null;
                if (linesBtn) { openLinesModal(Number(linesBtn.getAttribute('data-lines'))); return; }
            });
        }

        /* VAS163 2026-11-11: Row 31 - copied from VAS_270/271 (5-Nov Row 41): navigates to the
           Sales Order record in the SAME tab. Hosted inside the Sales Order window
           (windowNo >= 0) the host's value-changed channel re-queries the window it is
           already in (TabWhereClause); on the Home page the shared zoom helper opens the
           Sales Order window. */
        function openRecordInWindow(orderId) {
            closeModal();
            if (!orderId) { return; }
            if ($self.windowNo >= 0) {
                $self.widgetFirevalueChanged({
                    "TabWhereClause": "C_Order.C_Order_ID=" + Number(orderId),
                    "TabLayout": "Y",
                    "TabIndex": "0"
                });
                return;
            }
            if (!window.VAS || !VAS.ZoomUtil) { return; }
            VAS.ZoomUtil.zoomToRecord('C_Order_ID', orderId, zoomWindowId, ZOOM_WINDOW_NAME, 'Sales Order') // VAS163 2026-11-12: legacy window name as fallback
                .done(function (id) { if (id > 0) { zoomWindowId = id; } });
        }

        function bindDocumentLevelEvents() {
            var ns = '.vas272-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget') + '-' + instanceTag;

            $(window).on('resize' + ns, function () {
                if ($mask.hasClass('is-open')) { fitAllTables(); }
            });
        }

        function paintChrome(cfg) {
            $mBack.prop('hidden', !cfgStack.length);
            $modal.removeClass('sm md').addClass(cfg.size || '');
            $mTitle.text(cfg.title || '');
            $mSub.text(cfg.subtitle || '');
        }

        function showScreen(cfg, push) {
            if (push && currentCfg) { cfgStack.push(currentCfg); }
            else if (!push) { cfgStack = []; }
            currentCfg = cfg;
            paintChrome(cfg);
            cfg.render();
            $mask.addClass('is-open');
            requestAnimationFrame(function () { fitAllTables(); requestAnimationFrame(fitAllTables); });
        }

        function backModal() {
            var prev = cfgStack.pop();
            if (!prev) { closeModal(); return; }
            currentCfg = prev;
            paintChrome(prev);
            prev.render();
            requestAnimationFrame(function () { fitAllTables(); requestAnimationFrame(fitAllTables); });
        }

        function closeModal() {
            $mask.removeClass('is-open');
            cfgStack = [];
            currentCfg = null;
            lineState = null;
        }

        function showLoading(title) {
            $mBack.prop('hidden', !cfgStack.length);
            $mTitle.text(title || '');
            $mSub.text('');
            $mBody.html('<div class="vas272-mstate">…</div>');
            $mFoot.html('');
            $mask.addClass('is-open');
        }

        function showLoadError() {
            $mBody.html('<div class="vas272-mstate">' + escapeHtml(label('VAS_272_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
        }

        /* ============================================================
         * Documents list (top-level modal)
         * ============================================================ */
        function buildDocsCfg() {
            return { title: label('VAS_272_Title', 'Drafted / In-Process SOs'), subtitle: formatAmount(summary.TotalValue), size: '', render: renderDocumentsBody };
        }

        function openDocumentsModal() {
            // Sr 8.28: never swallow the click - when the tile's last load failed
            // (e.g. the request burst of a "refresh all"), the modal opens and loads
            // the figures again instead of doing nothing.
            showLoading(label('VAS_272_Title', 'Drafted / In-Process SOs'));

            function loadAndShow() {
                docsState.page = 0;
                fetchOrders(0, docsState.size, function (ok) {
                    if (!ok) { showLoadError(); return; }
                    showScreen(buildDocsCfg(), false);
                });
            }

            if (summary) { loadAndShow(); }
            else { loadSummary(function (ok) { if (ok) { loadAndShow(); } else { showLoadError(); } }); }
        }

        function fetchOrders(page, size, cb) {
            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetOrders',
                type: 'GET', dataType: 'json', cache: false,
                data: { page: page, size: size },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error) { cb(false); return; }
                    docsState.page = page;
                    docsState.size = size;
                    docsState.total = Number(parsed.Total || 0);
                    docsState.rows = (parsed.Rows || []).map(normalizeOrderRow);
                    cb(true);
                },
                error: function () { cb(false); }
            });
        }

        function normalizeOrderRow(row) {
            return {
                SalesOrderId: Number(row.SalesOrderId) || 0,
                SalesOrderNumber: row.SalesOrderNumber || '',
                SalesOrderDate: row.SalesOrderDate || '',
                CustomerName: row.CustomerName || '',
                RepresentativeName: row.RepresentativeName || '',
                LineCount: Number(row.LineCount) || 0,
                OrderValue: Number(row.OrderValue) || 0,
                CurrencySymbol: row.CurrencySymbol || '',
                CurrencyIso: row.CurrencyIso || '', // VAS163 2026-11-12: document currency ISO from the server
                CurrencyPrecision: (row.CurrencyPrecision === null || row.CurrencyPrecision === undefined) ? 2 : Number(row.CurrencyPrecision),
                StageCode: row.StageCode || '',
                Stage: row.Stage || ''
            };
        }

        // Sr 8.23: the Drafted badge is orange (was grey); In Progress keeps its tint.
        function stageChipClass(stageCode) {
            return stageCode === 'IP' ? 'vas272-chip-prop' : 'vas272-chip-drafted';
        }

        function renderDocumentsBody() {
            var statsHtml = '<div class="vas272-mstats">' +
                statTile(label('VAS_272_StatTotalDocuments', 'Total documents'), formatNum(summary.TotalCount)) +
                statTile(label('VAS_272_StatDrafted', 'Drafted'), formatNum(summary.DraftedCount)) +
                statTile(label('VAS_272_StatInProgress', 'In Progress'), formatNum(summary.InProcessCount)) +
                statTile(label('VAS_272_StatValue', 'Value'), formatAmount(summary.TotalValue)) +
            '</div>';

            var secHtml = '<div class="vas272-msec">' + escapeHtml(label('VAS_272_SectionHeading', 'Documents')) + '</div>';

            if (docsState.total <= 0) {
                $mBody.html(statsHtml + secHtml + '<div class="vas272-mstate">' + escapeHtml(label('VAS_272_ZeroState', 'No documents in progress')) + '</div>');
            } else {
                $mBody.html(statsHtml + secHtml + '<div class="vas272-mtwrap"><div class="vas272-mtbl" id="vas272-docstbl"></div></div>');
                drawDocumentsTable();
            }
            $mFoot.html('<span class="vas272-foot-note"></span><span><button type="button" class="vas272-btn" id="vas272-docsclose">' + escapeHtml(label('VAS_272_Close', 'Close')) + '</button></span>');
            $mFoot.find('#vas272-docsclose').on('click', closeModal);
        }

        var DOC_COLS = [
            { key: 'icon', label: '', w: .32 },
            { key: 'so', label: label('VAS_272_ColSoNo', 'SO No'), w: 1.15 },
            { key: 'date', label: label('VAS_272_SoDate', 'SO date'), w: 1 },
            { key: 'customer', label: label('VAS_272_Customer', 'Customer'), w: 1.8 },
            { key: 'rep', label: label('VAS_272_Representative', 'Representative'), w: 1.3 },
            { key: 'lines', label: label('VAS_272_ColLines', 'Lines'), w: .6, align: 'right' },
            { key: 'value', label: label('VAS_272_ColValue', 'Value'), w: 1, align: 'right' },
            { key: 'stage', label: label('VAS_272_ColStage', 'Stage'), w: 1.1 }
        ];

        function drawDocumentsTable() {
            var el = ($mask ? $mask.find('#vas272-docstbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el) { return; }
            var tpl = DOC_COLS.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(docsState.total / docsState.size));

            var head = '<div class="vas272-mrow vas272-mhead-row" style="grid-template-columns:' + tpl + '">' +
                DOC_COLS.map(function (c) { return '<span class="vas272-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = docsState.rows.map(function (row) {
                var cells = [
                    '<span class="vas272-cell center"><button type="button" class="vas272-iconbtn" data-lines="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + icon('lines') + '</button></span>',
                    '<span class="vas272-cell"><button type="button" class="vas272-lnk" data-so="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + escapeHtml(row.SalesOrderNumber) + '</button></span>',
                    cellHtml(formatDateFull(row.SalesOrderDate), 'vas272-c-std'),
                    cellHtml(row.CustomerName, 'vas272-c-prim'),
                    cellHtml(row.RepresentativeName || '—', 'vas272-c-std'),
                    cellHtml(formatNum(row.LineCount), 'vas272-c-std', 'right'),
                    cellHtml(formatMoney(row.OrderValue, row.CurrencySymbol, row.CurrencyPrecision, row.CurrencyIso), 'vas272-c-emph', 'right'),
                    '<span class="vas272-cell" title="' + escapeHtml(row.Stage) + '"><span class="vas272-chip ' + stageChipClass(row.StageCode) + '">' + escapeHtml(row.Stage) + '</span></span>'
                ];
                return '<div class="vas272-mrow" style="grid-template-columns:' + tpl + '">' + cells.join('') + '</div>';
            }).join('');

            var start = docsState.page * docsState.size;
            var showingLabel = label('VAS_272_Showing', 'Showing') + ' ' + formatNum(docsState.total ? (start + 1) : 0) + '–' + formatNum(start + docsState.rows.length) + ' ' + label('VAS_272_Of', 'of') + ' ' + formatNum(docsState.total) + ' · ' + label('VAS_272_NewestFirst', 'newest first');

            var foot = '<div class="vas272-mtfoot"><span class="vas272-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas272-pager">' +
                        '<button type="button" class="vas272-pbtn" data-table="docs" data-dir="-1"' + (docsState.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_272_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas272-ptxt">' + formatNum(docsState.page + 1) + ' ' + escapeHtml(label('VAS_272_Of', 'of')) + ' ' + formatNum(pages) + '</span>' +
                        '<button type="button" class="vas272-pbtn" data-table="docs" data-dir="1"' + (docsState.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_272_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas272-mbody-rows">' + body + '</div>' + foot;
        }

        function turnPage(table, dir) {
            if (table === 'docs') {
                var pages = Math.max(1, Math.ceil(docsState.total / docsState.size));
                var next = Math.min(pages - 1, Math.max(0, docsState.page + dir));
                if (next === docsState.page) { return; }
                fetchOrders(next, docsState.size, function (ok) { if (ok) { drawDocumentsTable(); } });
                return;
            }
            if (table === 'lines' && lineState) {
                var linePages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
                lineState.page = Math.min(linePages - 1, Math.max(0, lineState.page + dir));
                drawLineTable(lineState.tableId);
            }
        }

        /* ============================================================
         * Record / lines child modals - both render from one
         * GetSalesOrderDetail fetch (order header + full line list).
         * ============================================================ */
        function lineStatus(order, line) {
            if (order.DocumentStatusCode === 'DR') { return { text: label('VAS_272_LineDrafted', 'Drafted'), cls: 'vas272-chip-drafted' }; }
            if (line.QtyDelivered >= line.QtyOrdered && line.QtyOrdered > 0) { return { text: label('VAS_272_DeliveryFull', 'Delivered'), cls: 'vas272-chip-info' }; }
            if (line.QtyDelivered > 0) { return { text: label('VAS_272_LinePartial', 'Partly delivered'), cls: 'vas272-chip-warn' }; }
            return { text: label('VAS_272_LineInProgress', 'In Progress'), cls: 'vas272-chip-prop' };
        }

        function fetchOrderDetail(orderId, cb) {
            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetSalesOrderDetail',
                type: 'GET', dataType: 'json', cache: false,
                data: { id: orderId },
                success: function (res) {
                    var parsed = parseResponse(res);
                    var order = parsed && parsed.Order;
                    if (parsed.Error || !order || !order.SalesOrderId) { cb(null); return; }
                    cb({ order: order, lines: parsed.Lines || [] });
                },
                error: function () { cb(null); }
            });
        }

        function openRecordModal(orderId) {
            showLoading(label('VAS_272_Title', 'Drafted / In-Process SOs') + '…');
            fetchOrderDetail(orderId, function (detail) {
                if (!detail) { showLoadError(); return; }
                showScreen(buildRecordCfg(detail.order, detail.lines), true);
            });
        }

        function buildRecordCfg(order, lines) {
            return {
                title: order.SalesOrderNumber,
                subtitle: [order.CustomerName, formatDateShort(order.SalesOrderDate), order.DocumentStatus].filter(function (p) { return p; }).join(' · '),
                size: '',
                render: function () { renderRecordBody(order, lines); }
            };
        }

        function soHeaderStats(order) {
            return '<div class="vas272-mstats">' +
                statTile(label('VAS_272_Customer', 'Customer'), order.CustomerName) +
                statTile(label('VAS_272_SoDate', 'SO date'), formatDateFull(order.SalesOrderDate)) +
                statTile(label('VAS_272_DatePromised', 'Date promised'), formatDateFull(order.DatePromised)) +
                statTile(label('VAS_272_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol, order.CurrencyPrecision, order.CurrencyIso)) +
                statTile(label('VAS_272_ShipFrom', 'Ship from'), order.WarehouseName) +
                statTile(label('VAS_272_DeliveryMode', 'Delivery mode'), order.DeliveryMode) +
                statTile(label('VAS_272_DocumentStatus', 'Document status'), order.DocumentStatus) +
                statTile(label('VAS_272_DeliveryStatus', 'Delivery status'), order.DeliveryStatus) +
            '</div>';
        }

        function renderRecordBody(order, lines) {
            var secHtml = '<div class="vas272-msec">' + escapeHtml(label('VAS_272_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(soHeaderStats(order) + secHtml + '<div class="vas272-mtwrap"><div class="vas272-mtbl" id="vas272-linetbl-record"></div></div>');

            // VAS163 2026-11-17: Sr 207 every line is listed (no fit-to-space paging that showed 3 of 5); the rows scroll.
            lineState = { order: order, lines: lines, page: 0, size: Math.max(1, lines.length), tableId: 'vas272-linetbl-record', showAttribute: lines.some(function (l) { return hasAttributeValue(l.AttributeText); }) };
            drawLineTable('vas272-linetbl-record');

            // VAS163 2026-11-11: Row 24 no separate footer bar (buttons are on the pager row).
            $mFoot.html('');
        }

        /* VAS163 2026-11-11: Row 24 the footer summary text is removed; Back / Close sit on
           the table's "Showing x-y of n" / pager row (see drawLineTable). */
        function lineActionsHtml() {
            return '<span class="vas272-mtfoot-actions">' +
                '<button type="button" class="vas272-btn" data-mact="back">' + escapeHtml(label('VAS_272_Back', 'Back')) + '</button>' +
                '<button type="button" class="vas272-btn" data-mact="close">' + escapeHtml(label('VAS_272_Close', 'Close')) + '</button></span>';
        }

        function openLinesModal(orderId) {
            showLoading(label('VAS_272_SalesOrderLines', 'Sales order lines') + '…');
            fetchOrderDetail(orderId, function (detail) {
                if (!detail) { showLoadError(); return; }
                showScreen(buildLinesCfg(detail.order, detail.lines), true);
            });
        }

        function buildLinesCfg(order, lines) {
            return {
                title: label('VAS_272_SalesOrderLines', 'Sales order lines') + ' · ' + order.SalesOrderNumber,
                subtitle: [order.CustomerName, formatDateShort(order.SalesOrderDate), order.DeliveryStatus].filter(function (p) { return p; }).join(' · '),
                size: 'md',
                render: function () { renderLinesBody(order, lines); }
            };
        }

        function renderLinesBody(order, lines) {
            // Sr 8.25: "Qty Ordered" / "Qty Pending" cards count Item-type product lines only.
            var qtyOrdered = 0, qtyPending = 0;
            lines.forEach(function (l) {
                if (!l.IsItem) { return; }
                qtyOrdered += Number(l.QtyOrdered) || 0;
                qtyPending += Number(l.QtyPending) || 0;
            });

            // VAS163 2026-11-11: Row 32 the "Sales order <no> · <date> · <status>" line above the
            // summary cards is removed.
            var breadcrumb = '';

            var stats = '<div class="vas272-mstats">' +
                statTile(label('VAS_272_ColLines', 'Lines'), formatNum(lines.length)) +
                statTile(label('VAS_272_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol, order.CurrencyPrecision, order.CurrencyIso)) +
                statTile(label('VAS_272_ColOrdered', 'Ordered'), formatQty(qtyOrdered)) +
                statTile(label('VAS_272_ColPending', 'Pending'), formatQty(qtyPending)) +
            '</div>';

            var secHtml = '<div class="vas272-msec">' + escapeHtml(label('VAS_272_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(breadcrumb + stats + secHtml + '<div class="vas272-mtwrap"><div class="vas272-mtbl" id="vas272-linetbl-lines"></div></div>');

            // VAS163 2026-11-17: Sr 207 every line is listed (no fit-to-space paging); the rows scroll.
            lineState = { order: order, lines: lines, page: 0, size: Math.max(1, lines.length), tableId: 'vas272-linetbl-lines', showAttribute: lines.some(function (l) { return hasAttributeValue(l.AttributeText); }) };
            drawLineTable('vas272-linetbl-lines');

            // VAS163 2026-11-11: Row 24 no separate footer bar (buttons are on the pager row).
            $mFoot.html('');
        }

        // VAS163 2026-11-11: Rows 33/58 on hand is in the product's base UOM and never negative;
        // the base UOM name is shown with the figure when the line was entered in another UOM.
        function inStockText(line) {
            var text = formatQty(Math.max(0, Number(line.FreeStock) || 0));
            if (line.BaseUomName && line.BaseUomName !== line.UomName) { text += ' ' + line.BaseUomName; }
            return text;
        }

        var LINE_COLS = [
            { key: 'no', label: label('VAS_272_ColLine', 'Line'), w: .35, align: 'right' },
            { key: 'product', label: label('VAS_272_ColProduct', 'Product'), w: 1.5 },
            { key: 'attr', label: label('VAS_272_ColAttribute', 'Attribute'), w: 1.1 },
            { key: 'uom', label: label('VAS_272_ColUom', 'UoM'), w: .5 },
            { key: 'ordered', label: label('VAS_272_ColOrdered', 'Ordered'), w: .7, align: 'right' },
            { key: 'delivered', label: label('VAS_272_ColDelivered', 'Delivered'), w: .7, align: 'right' },
            { key: 'pending', label: label('VAS_272_ColPending', 'Pending'), w: .7, align: 'right' },
            { key: 'instock', label: label('VAS_272_ColInStock', 'In stock'), w: .7, align: 'right' },
            { key: 'rate', label: label('VAS_272_ColRate', 'Rate'), w: .7, align: 'right' },
            { key: 'amount', label: label('VAS_272_ColAmount', 'Amount'), w: .9, align: 'right' },
            { key: 'status', label: label('VAS_272_ColLineStatus', 'Line status'), w: 1 }
        ];

        function drawLineTable(tableId) {
            var el = document.getElementById(tableId);
            if (!el || !lineState) { return; }

            // The Attribute column is shown only when some line has an attribute value.
            var showAttribute = !!lineState.showAttribute;
            var cols = LINE_COLS.filter(function (c) { return showAttribute || c.key !== 'attr'; });
            var cur = lineState.order.CurrencySymbol;
            var prec = lineState.order.CurrencyPrecision;

            var tpl = cols.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            if (lineState.page > pages - 1) { lineState.page = pages - 1; }
            var start = lineState.page * lineState.size;
            var slice = lineState.lines.slice(start, start + lineState.size);

            var head = '<div class="vas272-mrow vas272-mhead-row" style="grid-template-columns:' + tpl + '">' +
                cols.map(function (c) { return '<span class="vas272-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = slice.map(function (line) {
                var st = lineStatus(lineState.order, line);
                // Delivered / pending / in stock only for Item-type products (Sr 8.25).
                var isItem = !!line.IsItem;
                var cells = [
                    cellHtml(String(line.LineNo), 'vas272-c-std', 'right'),
                    cellHtml(line.ProductName, 'vas272-c-prim'),
                    showAttribute ? cellHtml(hasAttributeValue(line.AttributeText) ? line.AttributeText : '', 'vas272-c-std') : '',
                    cellHtml(line.UomName, 'vas272-c-std'),
                    cellHtml(formatQty(line.QtyOrdered), 'vas272-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyDelivered) : '—', 'vas272-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyPending) : '—', 'vas272-c-prim', 'right'),
                    // VAS163 2026-11-11: Rows 33/58 base UOM, never negative; shortage judged by the server in the line's UOM.
                    cellHtml(isItem ? inStockText(line) : '—', (isItem && Number(line.QtyShort) > 0 ? 'vas272-c-short' : 'vas272-c-ok'), 'right'),
                    cellHtml(formatMoney(line.Rate, cur, Math.max(2, (typeof prec === 'number') ? prec : 2), lineState.order.CurrencyIso), 'vas272-c-std', 'right'),
                    cellHtml(formatMoney(line.Amount, cur, prec, lineState.order.CurrencyIso), 'vas272-c-emph', 'right')
                ].join('') + '<span class="vas272-cell"><span class="vas272-chip ' + st.cls + '" title="' + escapeHtml(st.text) + '">' + escapeHtml(st.text) + '</span></span>';
                return '<div class="vas272-mrow" style="grid-template-columns:' + tpl + '">' + cells + '</div>';
            }).join('');

            var showingLabel = label('VAS_272_Showing', 'Showing') + ' ' + formatNum(lineState.lines.length ? (start + 1) : 0) + '–' + formatNum(start + slice.length) + ' ' + label('VAS_272_Of', 'of') + ' ' + formatNum(lineState.lines.length);

            // VAS163 2026-11-11: Row 24 Back / Close on the right of the pager row.
            var foot = '<div class="vas272-mtfoot"><span class="vas272-helper">' + escapeHtml(showingLabel) + '</span>' +
                '<span class="vas272-mtfoot-right">' +
                (pages > 1 ?
                    '<span class="vas272-pager">' +
                        '<button type="button" class="vas272-pbtn" data-table="lines" data-dir="-1"' + (lineState.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_272_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas272-ptxt">' + formatNum(lineState.page + 1) + ' ' + escapeHtml(label('VAS_272_Of', 'of')) + ' ' + formatNum(pages) + '</span>' +
                        '<button type="button" class="vas272-pbtn" data-table="lines" data-dir="1"' + (lineState.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_272_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '') +
                lineActionsHtml() + '</span>' +
            '</div>';

            el.innerHTML = head + '<div class="vas272-mbody-rows">' + body + '</div>' + foot;
        }

        /* Sizes each visible table's rows-per-page to the space actually left in
           the modal body, so the body never grows an inner scrollbar. The docs
           table is server-paginated, so a size change re-fetches the current
           page at the new size (clamped to the new page count) rather than
           forcing page 0; the guard on "n !== size" makes this converge instead
           of looping. */
        function fitTable(id, currentSize, onResize) {
            var el = document.getElementById(id);
            if (!el) { return; }
            var avail = el.clientHeight;
            if (avail < 40) { return; }
            var head = el.querySelector('.vas272-mhead-row');
            var foot = el.querySelector('.vas272-mtfoot');
            var row = el.querySelector('.vas272-mbody-rows .vas272-mrow');
            if (!head || !row) { return; }
            var rowHeight = row.getBoundingClientRect().height || 30;
            var used = head.getBoundingClientRect().height + (foot ? foot.getBoundingClientRect().height + 8 : 0);
            var n = Math.floor((avail - used) / rowHeight);
            n = Math.max(MIN_ROWS_PER_PAGE, Math.min(MAX_ROWS_PER_PAGE, n));
            if (n !== currentSize) { onResize(n); }
        }

        function fitAllTables() {
            if (!$mask.hasClass('is-open')) { return; }

            fitTable('vas272-docstbl', docsState.size, function (n) {
                var newPages = Math.max(1, Math.ceil(docsState.total / n));
                var page = Math.min(docsState.page, newPages - 1);
                fetchOrders(page, n, function (ok) { if (ok) { drawDocumentsTable(); } });
            });
            // VAS163 2026-11-17: Sr 207 the lines tables are no longer shrunk to the free space
            // (that paged a 5-line order as 3 + 2); all lines stay listed and the rows area scrolls.
        }

        this.Initalize = function () {
            loadMessages();
            createWidget();
            createModal();
            bindDocumentLevelEvents();
            loadSummary();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            var ns = '.vas272-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget') + '-' + instanceTag;
            $(document).off(ns);
            $(window).off(ns);
            if ($mask) { $mask.remove(); }
            $root.remove();
        };

        // Sr 8.28: a refresh also re-arms the tile and re-creates the modal shell if
        // the host removed it, so the widget stays clickable after "refresh all".
        this.refreshWidget = function () {
            if (!$mask || !$.contains(document.body, $mask[0])) { createModal(); }
            if ($tile && !$.contains($root[0], $tile[0])) { $root.append($tile); }
            bindTile();
            loadSummary();
        };
    };

    VAS.VAS_272_DraftedInProcessSOsWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_272_DraftedInProcessSOsWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_272_DraftedInProcessSOsWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_272_DraftedInProcessSOsWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_272_DraftedInProcessSOsWidget.prototype.dispose = function () {
        if (this.disposeComponent) { this.disposeComponent(); }
    };

})(VAS, jQuery);
/* VAS163 2026-11-12: VAS.formatAmountByBrowser(value, isoCode, precision, { compact, symbol })
   Amount in the BROWSER culture (window.navigator.language) with the currency the SERVER sent
   (ISO code + precision; the server symbol only as a fallback). Defined in each widget / panel
   that uses it - guarded, so the first file loaded defines it - so the shared util/CurrencyFormat.js
   stays as shipped. Compact amounts keep that file's default scale (VIS.Util.formatCompactAmount:
   L / Cr for Indian-numbering currencies, K / M / B otherwise, digits in the browser culture);
   separators, decimals and the position of the currency sign come from the browser culture. */
; (function () {
    var V = window.VAS = window.VAS || {};
    if (typeof V.formatAmountByBrowser === 'function') return;
    function browserLocale() { try { return window.navigator.language || undefined; } catch (e) { return undefined; } }
    function resolvePrecision(p) {
        var n = Number(p);
        if (p === null || p === undefined || p === '' || isNaN(n) || n < 0) {
            try { n = VIS.Env.getCtx().getStdPrecision(); } catch (e) { n = 2; }
        }
        n = Math.round(Number(n));
        return (isNaN(n) || n < 0) ? 2 : Math.min(n, 10);
    }
    function validIso(c) { c = String(c || '').trim().toUpperCase(); return /^[A-Z]{3}$/.test(c) ? c : ''; }
    function numberFormat(o) {
        try { return new Intl.NumberFormat(browserLocale(), o); } catch (e) { }
        if (o.currencyDisplay === 'narrowSymbol') {
            o.currencyDisplay = 'symbol';
            try { return new Intl.NumberFormat(browserLocale(), o); } catch (e2) { }
        }
        return null;
    }
    /* Currency sign and where the browser culture puts it for this ISO code. */
    var layoutCache = {};
    function currencyLayout(iso) {
        var key = browserLocale() + '|' + iso;
        if (layoutCache[key]) return layoutCache[key];
        var out = { sign: '', before: true, gap: '' };
        var f = iso ? numberFormat({ style: 'currency', currency: iso, currencyDisplay: 'narrowSymbol' }) : null;
        if (f && typeof f.formatToParts === 'function') {
            try {
                var parts = f.formatToParts(1234.5), ci = -1, ni = -1;
                for (var i = 0; i < parts.length; i++) {
                    if (parts[i].type === 'currency' && ci < 0) ci = i;
                    if (parts[i].type === 'integer' && ni < 0) ni = i;
                }
                if (ci >= 0) {
                    out.sign = parts[ci].value;
                    if (ni >= 0) {
                        out.before = ci < ni;
                        var near = out.before ? parts[ci + 1] : parts[ci - 1];
                        out.gap = (near && near.type === 'literal') ? near.value : '';
                    }
                }
            } catch (e) { }
        }
        layoutCache[key] = out;
        return out;
    }
    V.formatAmountByBrowser = function (value, isoCode, precision, options) {
        options = options || {};
        var num = Number(value) || 0;
        var p = resolvePrecision(precision);
        var iso = validIso(isoCode);
        var body;
        if (options.compact && window.VIS && VIS.Util && typeof VIS.Util.formatCompactAmount === 'function') {
            body = VIS.Util.formatCompactAmount(Math.abs(num), iso, p);
        } else {
            var f = numberFormat({ minimumFractionDigits: p, maximumFractionDigits: p });
            try { body = f ? f.format(Math.abs(num)) : Math.abs(num).toFixed(p); } catch (e) { body = String(Math.abs(num)); }
        }
        var minus = (num < 0 && /[1-9]/.test(body)) ? '-' : '';
        var lay = currencyLayout(iso);
        var sign = lay.sign || options.symbol || iso;
        if (!sign) return minus + body;
        if (!lay.sign) return minus + sign + ' ' + body;
        return lay.before ? (minus + sign + lay.gap + body) : (minus + body + lay.gap + sign);
    };
})();
