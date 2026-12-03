/**
 * VAS_274 Overdue Deliveries Widget (Sales Order dashboard, 2x1 KPI tile - risk tone)
 * Purpose - Broken promises: open Sales Orders (DocStatus 'CO', a strict subset of
 *           VAS_271 SOs Pending Delivery) whose C_Order.DatePromised has already
 *           passed. The only risk-toned tile on this dashboard, deliberately
 *           restrained (tinted border and a red numeral only - no fill, icon, or
 *           animation), and the only tile whose tone FLIPS to "ok" when the count is
 *           zero (a red zero would be a bug, not a status). Click / Enter / Space
 *           opens a drill-down modal with a 4-card stat strip, an ageing note, and a
 *           paginated, most-overdue-first table naming a single blocking reason per
 *           row. SO number opens a record-preview child modal and the lines icon
 *           opens a lines-only child modal (both fed by one GetSalesOrderDetail
 *           fetch).
 *
 * Design  - 07-kpi-overdue-deliveries.html / .md: glass 2x1 KPI tile, stacked
 *           title/headline/meta, "risk" tone and border tint (flips to "ok" at zero).
 *           Modal shell, stat tiles, chips and paginated table match the same design
 *           language as VAS_270-273's shared Sales Order record-preview modal -
 *           reused here as this widget's own self-contained copy, matching how every
 *           widget controller/JS pair in this codebase owns its own modal
 *           implementation.
 *
 * Modal   - Documents (top-level) -> Record / Lines (child, back-navigable), same
 *           { title, subtitle, size, render } config-stack engine as VAS_270-273 -
 *           "back" pops the stack and re-runs the popped config's render() from its
 *           own already-fetched state, never stale HTML.
 *
 * Backend - VAS_274_OverdueDeliveriesWidget/GetSummary            (GET -> tile + stat-strip figures)
 *           VAS_274_OverdueDeliveriesWidget/GetOrders             (GET page,size -> paginated documents, most overdue first)
 *           VAS_274_OverdueDeliveriesWidget/GetSalesOrderDetail   (GET id -> order + lines)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                                                          | Message Key
 * ----+------------------------------------------------------------------------+--------------------------------
 *  1  | Overdue Deliveries                                                    | VAS_274_Title
 *  2  | Open sales orders past the date promised                             | VAS_274_Subtitle
 *  3  | past date promised                                                    | VAS_274_PastDatePromisedSuffix
 *  4  | days late on average                                                  | VAS_274_DaysLateOnAverageSuffix
 *  5  | Every open order is within its promised date                         | VAS_274_ZeroState
 *  6  | Figures unavailable                                                   | VAS_274_ErrorState
 *  7  | Overdue SOs                                                           | VAS_274_StatOverdueSOs
 *  8  | Pending value                                                         | VAS_274_StatPendingValue
 *  9  | Avg days late                                                         | VAS_274_StatAvgDaysLate
 * 10  | Worst case                                                            | VAS_274_StatWorstCase
 * 11  | days                                                                  | VAS_274_DaysSuffix
 * 12  | Ageing is measured against the date promised on the sales order, not the requested date. | VAS_274_AgeingNote
 * 13  | Overdue sales orders                                                  | VAS_274_SectionHeading
 * 14  | most overdue first                                                    | VAS_274_MostOverdueFirst
 * 15  | SO No                                                                 | VAS_274_ColSoNo
 * 16  | Customer                                                              | VAS_274_Customer
 * 17  | Ship from                                                             | VAS_274_ShipFrom
 * 18  | Date promised                                                         | VAS_274_DatePromised
 * 19  | Days late                                                             | VAS_274_ColDaysLate
 * 20  | Pending items                                                         | VAS_274_ColPendingItems
 * 21  | Pending value                                                         | VAS_274_ColPendingValue
 * 22  | Reason                                                                | VAS_274_ColReason
 * 23  | Delivery                                                              | VAS_274_ColDelivery
 * 24  | d                                                                     | VAS_274_DaysLateSuffix
 * 25  | Stock short                                                           | VAS_274_ReasonStockShort
 * 26  | Credit hold                                                           | VAS_274_ReasonCreditHold
 * 27  | Transport pending                                                     | VAS_274_ReasonTransportPending
 * 28  | Pending                                                               | VAS_274_DeliveryPendingChip
 * 29  | Back                                                                  | VAS_274_Back
 * 30  | Close                                                                 | VAS_274_Close
 * 31  | SO date                                                               | VAS_274_SoDate
 * 32  | SO value                                                              | VAS_274_SoValue
 * 33  | Delivery mode                                                         | VAS_274_DeliveryMode
 * 34  | Document status                                                       | VAS_274_DocumentStatus
 * 35  | Delivery status                                                       | VAS_274_DeliveryStatus
 * 36  | Sales order lines                                                     | VAS_274_SalesOrderLines
 * 37  | Line                                                                  | VAS_274_ColLine
 * 38  | Product                                                               | VAS_274_ColProduct
 * 39  | Attribute                                                             | VAS_274_ColAttribute
 * 40  | UoM                                                                   | VAS_274_ColUom
 * 41  | Ordered                                                               | VAS_274_ColOrdered
 * 42  | Delivered                                                             | VAS_274_ColDelivered
 * 43  | Pending                                                               | VAS_274_ColPending
 * 44  | In stock                                                              | VAS_274_ColInStock
 * 45  | Rate                                                                  | VAS_274_ColRate
 * 46  | Amount                                                                | VAS_274_ColAmount
 * 47  | Line status                                                           | VAS_274_ColLineStatus
 * 48  | Delivered                                                             | VAS_274_DeliveryFull
 * 49  | Partially delivered                                                   | VAS_274_DeliveryPartial
 * 50  | Not delivered                                                         | VAS_274_DeliveryNone
 * 51  | Partly delivered                                                      | VAS_274_LinePartial
 * 52  | In process                                                            | VAS_274_LineInProcess
 * 53  | Sales order                                                           | VAS_274_SalesOrderPrefix
 * 54  | lines                                                                 | VAS_274_LinesSuffix
 * 55  | qty ordered                                                           | VAS_274_QtyOrderedSuffix
 * 56  | qty short of stock                                                    | VAS_274_QtyShortSuffix
 * 57  | Previous page                                                         | VAS_274_PrevPage
 * 58  | Next page                                                             | VAS_274_NextPage
 * 59  | of                                                                    | VAS_274_Of
 * 60  | Showing                                                               | VAS_274_Showing
 * 61  | Search is unavailable right now. Try again in a moment.               | VAS_274_LoadError
 * 62  | Lines (stat tile label)                                               | VAS_274_StatLines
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
    var DAYS_LATE_RISK_THRESHOLD = 10;
    // VAS163 2026-11-11: Row 49 - Sales Order window opened by the document number (as VAS_270).
    var ZOOM_WINDOW_NAME = 'VAS_SalesOrder';
    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    /* design.md §Widget Header / §Measurement Setup: keep --dash-inline-size on
       :root equal to the dashboard container's current pixel width so the widget
       clamp resolves against the dashboard's visible width, not the viewport. A
       single document-level ResizeObserver serves every widget (matches VAS_269-273). */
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

    VAS.VAS_274_OverdueDeliveriesWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas274-root">');
        var $tile;
        var $mask, $modal, $mHead, $mTitle, $mSub, $mBack, $mBody, $mFoot;

        var SELF_ENDPOINT = 'VAS_274_OverdueDeliveriesWidget/';

        var summary = null;           // last fetched GetSummary payload
        var currency = { iso: '', symbol: '', precision: null }; // VAS163: base currency from GetSummary
        var summaryState = 'loading'; // 'loading' | 'ready' | 'error'
        var docsState = { page: 0, size: MAX_ROWS_PER_PAGE, total: 0, rows: [] };
        var lineState = null;         // { order, lines, page, size, tableId }
        var cfgStack = [];
        var currentCfg = null;
        var zoomWindowId = 0;         // VAS163 2026-11-11: Row 49 - resolved Sales Order window id

        var translatedTexts = null;

        /** Loads every message key this widget uses with a single VIS.Msg.translate call. */
        function loadMessages() {
            var elements = [
                'VAS_274_Title', 'VAS_274_ErrorState', 'VAS_274_ZeroState', 'VAS_274_PastDatePromisedSuffix',
                'VAS_274_DaysLateOnAverageSuffix', 'VAS_274_Back', 'VAS_274_Close', 'VAS_274_LoadError',
                'VAS_274_Subtitle', 'VAS_274_StatOverdueSOs', 'VAS_274_StatPendingValue', 'VAS_274_StatAvgDaysLate',
                'VAS_274_DaysSuffix', 'VAS_274_StatWorstCase', 'VAS_274_AgeingNote', 'VAS_274_SectionHeading',
                'VAS_274_ColSoNo', 'VAS_274_Customer', 'VAS_274_ShipFrom', 'VAS_274_DatePromised',
                'VAS_274_ColDaysLate', 'VAS_274_ColPendingItems', 'VAS_274_ColPendingValue', 'VAS_274_ColReason',
                'VAS_274_ColDelivery', 'VAS_274_DaysLateSuffix', 'VAS_274_Showing', 'VAS_274_Of',
                'VAS_274_MostOverdueFirst', 'VAS_274_PrevPage', 'VAS_274_NextPage', 'VAS_274_DeliveryFull',
                'VAS_274_LinePartial', 'VAS_274_LineInProcess', 'VAS_274_SoDate', 'VAS_274_SoValue',
                'VAS_274_DeliveryMode', 'VAS_274_DocumentStatus', 'VAS_274_DeliveryStatus',
                'VAS_274_SalesOrderLines', 'VAS_274_LinesSuffix', 'VAS_274_QtyOrderedSuffix',
                'VAS_274_QtyShortSuffix', 'VAS_274_SalesOrderPrefix', 'VAS_274_ColLine', 'VAS_274_ColOrdered',
                'VAS_274_ColPending', 'VAS_274_ColProduct', 'VAS_274_ColAttribute', 'VAS_274_ColUom',
                'VAS_274_ColDelivered', 'VAS_274_ColInStock', 'VAS_274_ColRate', 'VAS_274_ColAmount',
                'VAS_274_ColLineStatus', 'VAS_274_StatLines'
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

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatMoney(value, symbol, precision, iso) {
            if (symbol === undefined && iso === undefined) { return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol }); } // no currency passed -> base currency
            return VAS.formatAmountByBrowser(Number(value || 0), iso || '', precision, { symbol: symbol || '' });
        }

        // VAS163 2026-11-11: Row 52 - quantities in the line's UOM can be fractional (e.g. ml).
        function formatQty(value) {
            return Number(value || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 2 });
        }

        // VAS163 2026-11-11: Row 60 - a description made only of blanks / separators is not
        // an attribute value (same rule as VAS_270).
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
            return '<span class="vas274-cell' + (align === 'right' ? ' right' : '') + ' ' + cls + '" title="' + escapeHtml(value) + '">' + escapeHtml(value) + '</span>';
        }

        function statTile(l, v) {
            return '<div class="vas274-mstat"><div class="l">' + escapeHtml(l) + '</div><div class="v" title="' + escapeHtml(v) + '">' + escapeHtml(v) + '</div></div>';
        }

        /* ============================================================
         * Tile
         * ============================================================ */
        function createWidget() {
            $tile = $(
                '<button type="button" class="vas274-tile" aria-label="' + escapeHtml(label('VAS_274_Title', 'Overdue Deliveries')) + '">' +
                    '<p class="vas274-title">' + escapeHtml(label('VAS_274_Title', 'Overdue Deliveries')) + '</p>' +
                    '<div class="vas274-group">' +
                        '<p class="vas274-val"><span class="vas274-skel"></span></p>' +
                        '<p class="vas274-meta"></p>' +
                    '</div>' +
                '</button>'
            );
            $tile.on('click', function () { openDocumentsModal(); });
            $root.append($tile);
        }

        function renderTile() {
            var $val = $tile.find('.vas274-val');
            var $meta = $tile.find('.vas274-meta');

            if (summaryState === 'loading') {
                $val.html('<span class="vas274-skel"></span>');
                $meta.text('');
                $tile.removeAttr('aria-disabled');
                $tile.removeClass('vas274-border-ok');
                return;
            }
            if (summaryState === 'error' || !summary) {
                $val.removeClass().addClass('vas274-val error').text('—');
                $meta.text(label('VAS_274_ErrorState', 'Figures unavailable'));
                VASSONet.retry($root, $self);
                $tile.attr('aria-disabled', 'true');
                $tile.removeClass('vas274-border-ok');
                return;
            }

            $tile.removeAttr('aria-disabled');
            var isZero = summary.OverdueCount <= 0;
            $tile.toggleClass('vas274-border-ok', isZero);
            $val.removeClass().addClass('vas274-val ' + (isZero ? 'ok' : 'risk')).text(formatNum(summary.OverdueCount));

            if (isZero) {
                $meta.text(label('VAS_274_ZeroState', 'Every open order is within its promised date'));
                return;
            }

            var meta = formatAmount(summary.PendingValue) + ' ' + label('VAS_274_PastDatePromisedSuffix', 'past date promised') +
                ' · ' + formatNum(Math.round(summary.AvgDaysLate)) + ' ' + label('VAS_274_DaysLateOnAverageSuffix', 'days late on average');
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
            $mask = $('<div class="vas274-mask" role="dialog" aria-modal="true"></div>');
            $modal = $('<div class="vas274-modal"></div>');
            $mHead = $('<div class="vas274-mhead"></div>');
            var $htxt = $('<div class="vas274-htxt"></div>');
            $mBack = $('<button type="button" class="vas274-xbtn" aria-label="' + escapeHtml(label('VAS_274_Back', 'Back')) + '" hidden>' + icon('back') + '</button>');
            var $titleWrap = $('<div></div>');
            $mTitle = $('<h2></h2>');
            $mSub = $('<div class="vas274-msub"></div>');
            $titleWrap.append($mTitle, $mSub);
            $htxt.append($mBack, $titleWrap);
            var $closeBtn = $('<button type="button" class="vas274-xbtn" aria-label="' + escapeHtml(label('VAS_274_Close', 'Close')) + '">' + icon('close') + '</button>');
            $mHead.append($htxt, $closeBtn);

            $mBody = $('<div class="vas274-mbody"></div>');
            $mFoot = $('<div class="vas274-mfoot"></div>');

            $modal.append($mHead, $mBody, $mFoot);
            $mask.append($modal);
            $('body').append($mask);

            $closeBtn.on('click', closeModal);
            $mBack.on('click', backModal);
            $mBody.on('click', function (event) {
                var pageBtn = event.target.closest ? event.target.closest('[data-dir]') : null;
                if (pageBtn) { turnPage(pageBtn.getAttribute('data-table'), Number(pageBtn.getAttribute('data-dir'))); return; }
                // VAS163 2026-11-11: Row 49 - the document number opens the record on the
                // Sales Order screen (VAS_270 pattern) instead of the preview pop-up.
                var soBtn = event.target.closest ? event.target.closest('[data-so]') : null;
                if (soBtn) { openRecordInWindow(Number(soBtn.getAttribute('data-so'))); return; }
                var linesBtn = event.target.closest ? event.target.closest('[data-lines]') : null;
                if (linesBtn) { openLinesModal(Number(linesBtn.getAttribute('data-lines'))); return; }
            });
        }

        /* VAS163 2026-11-11: Row 49 - same as VAS_270 openRecordInWindow: inside the Sales
           Order window (windowNo >= 0) the host's value-changed channel re-queries that
           window; on the Home page the shared zoom helper opens the Sales Order window. */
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
            var ns = '.vas274-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');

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
            $mBody.html('<div class="vas274-mstate">…</div>');
            $mFoot.html('');
            $mask.addClass('is-open');
        }

        function showLoadError() {
            $mBody.html('<div class="vas274-mstate">' + escapeHtml(label('VAS_274_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
        }

        /* ============================================================
         * Documents list (top-level modal)
         * ============================================================ */
        function buildDocsCfg() {
            return { title: label('VAS_274_Title', 'Overdue Deliveries'), subtitle: label('VAS_274_Subtitle', 'Open sales orders past the date promised'), size: '', render: renderDocumentsBody };
        }

        function openDocumentsModal() {
            if (summaryState === 'error') { return; }
            showLoading(label('VAS_274_Title', 'Overdue Deliveries'));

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
                CustomerName: row.CustomerName || '',
                WarehouseName: row.WarehouseName || '',
                PromisedDate: row.PromisedDate || '',
                DaysLate: Number(row.DaysLate) || 0,
                PendingQty: Number(row.PendingQty) || 0,
                PendingValue: Number(row.PendingValue) || 0,
                // VAS163 2026-11-11: Rows 59/61 - document (price list) currency of PendingValue.
                CurrencySymbol: row.CurrencySymbol || '',
                CurrencyIso: row.CurrencyIso || '', // VAS163 2026-11-12: document currency ISO from the server
                CurrencyPrecision: (typeof row.CurrencyPrecision === 'number') ? row.CurrencyPrecision : 2,
                BlockReason: row.BlockReason || '',
                DeliveryStatus: row.DeliveryStatus || ''
            };
        }

        function daysLateChipClass(daysLate) {
            return daysLate > DAYS_LATE_RISK_THRESHOLD ? 'vas274-chip-risk' : 'vas274-chip-warn';
        }

        function renderDocumentsBody() {
            var statsHtml = '<div class="vas274-mstats">' +
                statTile(label('VAS_274_StatOverdueSOs', 'Overdue SOs'), formatNum(summary.OverdueCount)) +
                statTile(label('VAS_274_StatPendingValue', 'Pending value'), formatAmount(summary.PendingValue)) +
                statTile(label('VAS_274_StatAvgDaysLate', 'Avg days late'), formatNum(Math.round(summary.AvgDaysLate)) + ' ' + label('VAS_274_DaysSuffix', 'days')) +
                statTile(label('VAS_274_StatWorstCase', 'Worst case'), formatNum(summary.MaxDaysLate) + ' ' + label('VAS_274_DaysSuffix', 'days')) +
            '</div>';

            var noteHtml = '<div class="vas274-mnote">' + escapeHtml(label('VAS_274_AgeingNote', 'Ageing is measured against the date promised on the sales order, not the requested date.')) + '</div>';
            var secHtml = '<div class="vas274-msec">' + escapeHtml(label('VAS_274_SectionHeading', 'Overdue sales orders')) + '</div>';

            if (docsState.total <= 0) {
                $mBody.html(statsHtml + noteHtml + secHtml + '<div class="vas274-mstate">' + escapeHtml(label('VAS_274_ZeroState', 'Every open order is within its promised date')) + '</div>');
            } else {
                $mBody.html(statsHtml + noteHtml + secHtml + '<div class="vas274-mtwrap"><div class="vas274-mtbl" id="vas274-docstbl"></div></div>');
                drawDocumentsTable();
            }
            $mFoot.html('<span class="vas274-foot-note"></span><span><button type="button" class="vas274-btn" id="vas274-docsclose">' + escapeHtml(label('VAS_274_Close', 'Close')) + '</button></span>');
            $mFoot.find('#vas274-docsclose').on('click', closeModal);
        }

        var DOC_COLS = [
            { key: 'icon', label: '', w: .32 },
            { key: 'so', label: label('VAS_274_ColSoNo', 'SO No'), w: 1.1 },
            { key: 'customer', label: label('VAS_274_Customer', 'Customer'), w: 1.6 },
            { key: 'warehouse', label: label('VAS_274_ShipFrom', 'Ship from'), w: 1.1 },
            { key: 'promised', label: label('VAS_274_DatePromised', 'Date promised'), w: 1 },
            { key: 'dayslate', label: label('VAS_274_ColDaysLate', 'Days late'), w: .8, align: 'right' },
            { key: 'pendingqty', label: label('VAS_274_ColPendingItems', 'Pending items'), w: .9, align: 'right' },
            { key: 'pendingvalue', label: label('VAS_274_ColPendingValue', 'Pending value'), w: 1, align: 'right' },
            { key: 'reason', label: label('VAS_274_ColReason', 'Reason'), w: 1.15 },
            { key: 'delivery', label: label('VAS_274_ColDelivery', 'Delivery'), w: 1.0 }
        ];

        function drawDocumentsTable() {
            var el = ($mask ? $mask.find('#vas274-docstbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el) { return; }
            var tpl = DOC_COLS.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(docsState.total / docsState.size));

            var head = '<div class="vas274-mrow vas274-mhead-row" style="grid-template-columns:' + tpl + '">' +
                DOC_COLS.map(function (c) { return '<span class="vas274-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = docsState.rows.map(function (row) {
                var daysLateText = formatNum(row.DaysLate) + ' ' + label('VAS_274_DaysLateSuffix', 'd');
                var cells = [
                    '<span class="vas274-cell center"><button type="button" class="vas274-iconbtn" data-lines="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + icon('lines') + '</button></span>',
                    '<span class="vas274-cell"><button type="button" class="vas274-lnk" data-so="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + escapeHtml(row.SalesOrderNumber) + '</button></span>',
                    cellHtml(row.CustomerName, 'vas274-c-prim'),
                    cellHtml(row.WarehouseName, 'vas274-c-std'),
                    cellHtml(formatDateFull(row.PromisedDate), 'vas274-c-std'),
                    '<span class="vas274-cell right" title="' + escapeHtml(daysLateText) + '"><span class="vas274-chip ' + daysLateChipClass(row.DaysLate) + '">' + escapeHtml(daysLateText) + '</span></span>',
                    cellHtml(formatNum(row.PendingQty), 'vas274-c-prim', 'right'),
                    // VAS163 2026-11-11: Rows 59/61 - ex-tax Item pending value in the document currency.
                    cellHtml(formatMoney(row.PendingValue, row.CurrencySymbol, row.CurrencyPrecision, row.CurrencyIso), 'vas274-c-emph', 'right'),
                    cellHtml(row.BlockReason, 'vas274-c-std'),
                    '<span class="vas274-cell" title="' + escapeHtml(row.DeliveryStatus) + '"><span class="vas274-chip vas274-chip-neutral">' + escapeHtml(row.DeliveryStatus) + '</span></span>'
                ];
                return '<div class="vas274-mrow" style="grid-template-columns:' + tpl + '">' + cells.join('') + '</div>';
            }).join('');

            var start = docsState.page * docsState.size;
            var showingLabel = label('VAS_274_Showing', 'Showing') + ' ' + formatNum(docsState.total ? (start + 1) : 0) + '–' + formatNum(start + docsState.rows.length) + ' ' + label('VAS_274_Of', 'of') + ' ' + formatNum(docsState.total) + ' · ' + label('VAS_274_MostOverdueFirst', 'most overdue first');

            var foot = '<div class="vas274-mtfoot"><span class="vas274-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas274-pager">' +
                        '<button type="button" class="vas274-pbtn" data-table="docs" data-dir="-1"' + (docsState.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_274_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas274-ptxt">' + formatNum(docsState.page + 1) + ' ' + escapeHtml(label('VAS_274_Of', 'of')) + ' ' + formatNum(pages) + '</span>' +
                        '<button type="button" class="vas274-pbtn" data-table="docs" data-dir="1"' + (docsState.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_274_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas274-mbody-rows">' + body + '</div>' + foot;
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
        function lineStatus(line) {
            if (line.QtyDelivered >= line.QtyOrdered && line.QtyOrdered > 0) { return { text: label('VAS_274_DeliveryFull', 'Delivered'), cls: 'vas274-chip-info' }; }
            if (line.QtyDelivered > 0) { return { text: label('VAS_274_LinePartial', 'Partly delivered'), cls: 'vas274-chip-warn' }; }
            return { text: label('VAS_274_LineInProcess', 'In process'), cls: 'vas274-chip-prop' };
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
            showLoading(label('VAS_274_Title', 'Overdue Deliveries') + '…');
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
            return '<div class="vas274-mstats">' +
                statTile(label('VAS_274_Customer', 'Customer'), order.CustomerName) +
                statTile(label('VAS_274_SoDate', 'SO date'), formatDateFull(order.SalesOrderDate)) +
                statTile(label('VAS_274_DatePromised', 'Date promised'), formatDateFull(order.DatePromised)) +
                // VAS163 2026-11-11: Rows 57/59 - ex-tax SO value with the document currency.
                statTile(label('VAS_274_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol, order.CurrencyPrecision, order.CurrencyIso)) +
                statTile(label('VAS_274_ShipFrom', 'Ship from'), order.WarehouseName) +
                statTile(label('VAS_274_DeliveryMode', 'Delivery mode'), order.DeliveryMode) +
                statTile(label('VAS_274_DocumentStatus', 'Document status'), order.DocumentStatus) +
                statTile(label('VAS_274_DeliveryStatus', 'Delivery status'), order.DeliveryStatus) +
            '</div>';
        }

        function renderRecordBody(order, lines) {
            var secHtml = '<div class="vas274-msec">' + escapeHtml(label('VAS_274_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(soHeaderStats(order) + secHtml + '<div class="vas274-mtwrap"><div class="vas274-mtbl" id="vas274-linetbl-record"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas274-linetbl-record' };
            drawLineTable('vas274-linetbl-record');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas274-mback').on('click', backModal);
            $mFoot.find('#vas274-mclose').on('click', closeModal);
        }

        function lineFootHtml(order, lines) {
            // VAS163 2026-11-11: Rows 52/56/58 - Item lines only; shortage stated by the server in
            // the line's UOM (QtyShort; stock is in the base UOM and never negative).
            var qtyOrdered = 0, qtyShort = 0;
            lines.forEach(function (line) {
                if (!line.IsItem) { return; }
                qtyOrdered += Number(line.QtyOrdered) || 0;
                qtyShort += Math.max(0, Number(line.QtyShort) || 0);
            });
            var footNote = lines.length + ' ' + label('VAS_274_LinesSuffix', 'lines') +
                ' · ' + formatQty(qtyOrdered) + ' ' + label('VAS_274_QtyOrderedSuffix', 'qty ordered') +
                ' · ' + order.DeliveryStatus +
                (qtyShort > 0 ? ' · ' + formatQty(qtyShort) + ' ' + label('VAS_274_QtyShortSuffix', 'qty short of stock') : '');

            return '<span class="vas274-foot-note">' + escapeHtml(footNote) + '</span>' +
                '<span><button type="button" class="vas274-btn" id="vas274-mback">' + escapeHtml(label('VAS_274_Back', 'Back')) + '</button> ' +
                '<button type="button" class="vas274-btn" id="vas274-mclose">' + escapeHtml(label('VAS_274_Close', 'Close')) + '</button></span>';
        }

        function openLinesModal(orderId) {
            showLoading(label('VAS_274_SalesOrderLines', 'Sales order lines') + '…');
            fetchOrderDetail(orderId, function (detail) {
                if (!detail) { showLoadError(); return; }
                showScreen(buildLinesCfg(detail.order, detail.lines), true);
            });
        }

        function buildLinesCfg(order, lines) {
            return {
                title: label('VAS_274_SalesOrderLines', 'Sales order lines') + ' · ' + order.SalesOrderNumber,
                subtitle: [order.CustomerName, formatDateShort(order.SalesOrderDate), order.DeliveryStatus].filter(function (p) { return p; }).join(' · '),
                size: 'md',
                render: function () { renderLinesBody(order, lines); }
            };
        }

        function renderLinesBody(order, lines) {
            // VAS163 2026-11-11: Row 56 - the quantity cards count Item-type product lines only
            // (other product types and charges excluded).
            var qtyOrdered = 0, qtyPending = 0;
            lines.forEach(function (l) {
                if (!l.IsItem) { return; }
                qtyOrdered += Number(l.QtyOrdered) || 0;
                qtyPending += Number(l.QtyPending) || 0;
            });

            var breadcrumb = '<div class="vas274-polink">' + escapeHtml(label('VAS_274_SalesOrderPrefix', 'Sales order')) +
                ' <button type="button" class="vas274-lnk" data-so="' + order.SalesOrderId + '">' + escapeHtml(order.SalesOrderNumber) + '</button>' +
                ' · ' + escapeHtml(formatDateFull(order.SalesOrderDate)) + ' · ' + escapeHtml(order.DocumentStatus) + '</div>';

            var stats = '<div class="vas274-mstats">' +
                statTile(label('VAS_274_ColLine', 'Line') + 's', String(lines.length)) +
                // VAS163 2026-11-11: Rows 57/59 - ex-tax SO value with the document currency;
                // Row 52 - quantities in the lines' selected UOM.
                statTile(label('VAS_274_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol, order.CurrencyPrecision, order.CurrencyIso)) +
                statTile(label('VAS_274_ColOrdered', 'Ordered'), formatQty(qtyOrdered)) +
                statTile(label('VAS_274_ColPending', 'Pending'), formatQty(qtyPending)) +
            '</div>';

            var secHtml = '<div class="vas274-msec">' + escapeHtml(label('VAS_274_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(breadcrumb + stats + secHtml + '<div class="vas274-mtwrap"><div class="vas274-mtbl" id="vas274-linetbl-lines"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas274-linetbl-lines' };
            drawLineTable('vas274-linetbl-lines');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas274-mback').on('click', backModal);
            $mFoot.find('#vas274-mclose').on('click', closeModal);
        }

        var LINE_COLS = [
            { key: 'no', label: label('VAS_274_ColLine', 'Line'), w: .35, align: 'right' },
            { key: 'product', label: label('VAS_274_ColProduct', 'Product'), w: 1.5 },
            { key: 'attr', label: label('VAS_274_ColAttribute', 'Attribute'), w: 1.1 },
            { key: 'uom', label: label('VAS_274_ColUom', 'UoM'), w: .5 },
            { key: 'ordered', label: label('VAS_274_ColOrdered', 'Ordered'), w: .7, align: 'right' },
            { key: 'delivered', label: label('VAS_274_ColDelivered', 'Delivered'), w: .7, align: 'right' },
            { key: 'pending', label: label('VAS_274_ColPending', 'Pending'), w: .7, align: 'right' },
            { key: 'instock', label: label('VAS_274_ColInStock', 'In stock'), w: .7, align: 'right' },
            { key: 'rate', label: label('VAS_274_ColRate', 'Rate'), w: .7, align: 'right' },
            { key: 'amount', label: label('VAS_274_ColAmount', 'Amount'), w: .9, align: 'right' },
            { key: 'status', label: label('VAS_274_ColLineStatus', 'Line status'), w: 1 }
        ];

        // VAS163 2026-11-11: In stock is in the product's base UOM; its name is shown when
        // the line was entered in another UOM (as VAS_270).
        function inStockText(line) {
            var text = formatQty(Math.max(0, Number(line.FreeStock) || 0));
            if (line.BaseUomName && line.BaseUomName !== line.UomName) { text += ' ' + line.BaseUomName; }
            return text;
        }

        function drawLineTable(tableId) {
            var el = document.getElementById(tableId);
            if (!el || !lineState) { return; }

            // VAS163 2026-11-11: Row 60 - the Attribute column only when at least one line of
            // the order has an attribute value (decided over all lines, not per page).
            var showAttribute = lineState.lines.some(function (l) { return hasAttributeValue(l.AttributeText); });
            var cols = LINE_COLS.filter(function (c) { return showAttribute || c.key !== 'attr'; });
            // VAS163 2026-11-11: Row 59 - document (price list) currency in front of Rate / Amount.
            var cur = lineState.order.CurrencySymbol;
            var prec = lineState.order.CurrencyPrecision;

            var tpl = cols.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            if (lineState.page > pages - 1) { lineState.page = pages - 1; }
            var start = lineState.page * lineState.size;
            var slice = lineState.lines.slice(start, start + lineState.size);

            var head = '<div class="vas274-mrow vas274-mhead-row" style="grid-template-columns:' + tpl + '">' +
                cols.map(function (c) { return '<span class="vas274-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = slice.map(function (line) {
                // VAS163 2026-11-11: Row 55 - Delivered / Pending / In stock / Line status only
                // for Item-type products; other product types and charges show "-".
                var isItem = !!line.IsItem;
                var st = isItem ? lineStatus(line) : null;
                var cells = [
                    cellHtml(String(line.LineNo), 'vas274-c-std', 'right'),
                    cellHtml(line.ProductName, 'vas274-c-prim'),
                    showAttribute ? cellHtml(hasAttributeValue(line.AttributeText) ? line.AttributeText : '', 'vas274-c-std') : '',
                    cellHtml(line.UomName, 'vas274-c-std'),
                    // VAS163 2026-11-11: Row 52 - quantities in the line's selected UOM (server).
                    cellHtml(formatQty(line.QtyOrdered), 'vas274-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyDelivered) : '-', 'vas274-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyPending) : '-', 'vas274-c-prim', 'right'),
                    // VAS163 2026-11-11: Row 58 - In stock never negative.
                    cellHtml(isItem ? inStockText(line) : '-', (isItem && Number(line.QtyShort) > 0 ? 'vas274-c-short' : 'vas274-c-ok'), 'right'),
                    // VAS163 2026-11-11: Row 54 - Rate with 2 decimals; Row 57 - ex-tax amounts.
                    cellHtml(formatMoney(line.Rate, cur, Math.max(2, (typeof prec === 'number') ? prec : 2), lineState.order.CurrencyIso), 'vas274-c-std', 'right'),
                    cellHtml(formatMoney(line.Amount, cur, prec, lineState.order.CurrencyIso), 'vas274-c-emph', 'right')
                ].join('') + (st
                    ? '<span class="vas274-cell"><span class="vas274-chip ' + st.cls + '" title="' + escapeHtml(st.text) + '">' + escapeHtml(st.text) + '</span></span>'
                    : '<span class="vas274-cell">-</span>');
                return '<div class="vas274-mrow" style="grid-template-columns:' + tpl + '">' + cells + '</div>';
            }).join('');

            var showingLabel = label('VAS_274_Showing', 'Showing') + ' ' + formatNum(lineState.lines.length ? (start + 1) : 0) + '–' + formatNum(start + slice.length) + ' ' + label('VAS_274_Of', 'of') + ' ' + formatNum(lineState.lines.length);

            var foot = '<div class="vas274-mtfoot"><span class="vas274-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas274-pager">' +
                        '<button type="button" class="vas274-pbtn" data-table="lines" data-dir="-1"' + (lineState.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_274_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas274-ptxt">' + formatNum(lineState.page + 1) + ' ' + escapeHtml(label('VAS_274_Of', 'of')) + ' ' + formatNum(pages) + '</span>' +
                        '<button type="button" class="vas274-pbtn" data-table="lines" data-dir="1"' + (lineState.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_274_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas274-mbody-rows">' + body + '</div>' + foot;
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
            var head = el.querySelector('.vas274-mhead-row');
            var foot = el.querySelector('.vas274-mtfoot');
            var row = el.querySelector('.vas274-mbody-rows .vas274-mrow');
            if (!head || !row) { return; }
            var rowHeight = row.getBoundingClientRect().height || 30;
            var used = head.getBoundingClientRect().height + (foot ? foot.getBoundingClientRect().height + 8 : 0);
            var n = Math.floor((avail - used) / rowHeight);
            n = Math.max(MIN_ROWS_PER_PAGE, Math.min(MAX_ROWS_PER_PAGE, n));
            if (n !== currentSize) { onResize(n); }
        }

        function fitAllTables() {
            if (!$mask.hasClass('is-open')) { return; }

            fitTable('vas274-docstbl', docsState.size, function (n) {
                var newPages = Math.max(1, Math.ceil(docsState.total / n));
                var page = Math.min(docsState.page, newPages - 1);
                fetchOrders(page, n, function (ok) { if (ok) { drawDocumentsTable(); } });
            });
            if (lineState) {
                fitTable(lineState.tableId, lineState.size, function (n) {
                    lineState.size = n;
                    drawLineTable(lineState.tableId);
                });
            }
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
            var ns = '.vas274-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');
            $(document).off(ns);
            $(window).off(ns);
            if ($mask) { $mask.remove(); }
            $root.remove();
        };

        this.refreshWidget = function () { loadSummary(); };
    };

    VAS.VAS_274_OverdueDeliveriesWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_274_OverdueDeliveriesWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_274_OverdueDeliveriesWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_274_OverdueDeliveriesWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_274_OverdueDeliveriesWidget.prototype.dispose = function () {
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
