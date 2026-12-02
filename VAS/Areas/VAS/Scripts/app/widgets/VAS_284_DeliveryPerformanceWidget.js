/**
 * VAS_284 Delivery Performance Widget (Sales Order dashboard, 3x2 headline + bucket list)
 * Purpose - For a selected Month/Year, what share of Sales Orders PROMISED in that
 *           period were actually delivered on or before the date promised, and how
 *           the misses distribute between a recoverable slip and a real service
 *           failure. Denominator is always orders PROMISED in the period, never
 *           orders delivered in it - excluding "awaiting dispatch" from the
 *           denominator would flatter the number, so it is always included.
 *
 *           CONFIRMED bucket boundaries (17_Delivery_Performance_Claude_Development_
 *           Prompt.txt overrides the paired mock's "1-3 day"/"over 3 day" language):
 *             1. Delivered on time    - completion date <= promised date
 *             2. Delayed 1-7 Days     - completion date is 1-7 calendar days after
 *             3. Delayed over 7 days  - completion date is more than 7 days after
 *             4. Awaiting dispatch    - not fully delivered yet (zero or partial)
 *           Completion date is the LATEST completed outbound delivery for the order
 *           (the completing shipment, not the first - an order is only "delivered"
 *           once every line is). All day-difference math happens server-side in C#,
 *           never in SQL, per the prompt's cross-database rule.
 *
 *           Bucket bar width is the bucket's actual share of the denominator (the
 *           same proportional convention as every other bar-list widget on this
 *           dashboard, e.g. VAS_281/VAS_282) - not the mock's indicative severity
 *           weighting.
 *
 *           Zero orders promised in the period -> headline renders "-" with the
 *           meta line "No deliveries promised this month" and the bucket list is
 *           hidden (a 0% rate against an empty denominator is not a measurement).
 *           No qualifying orders in the previous period -> the movement chip is
 *           omitted entirely rather than showing a misleading "+100 pts" jump.
 *
 * Design  - 17-delivery-performance.html / .md: glass 3x2 tile, header with title +
 *           a Month/Year period filter (stopPropagation so it never triggers a row's
 *           click handler), a `.sumtop` row (headline % + `.kpi-meta` baseline note,
 *           and a points-movement chip that flips tone when negative) above a
 *           centred `.mixlist` of four fixed proportional bar rows in severity order.
 *           Row click opens that bucket's stat-strip + definition + paginated order
 *           list, reusing the same shared record/lines child modals as every other
 *           widget on this dashboard.
 *
 * Backend - VAS_284_DeliveryPerformanceWidget/GetDeliveryPerformance (GET month,year -> headline + buckets)
 *           VAS_284_DeliveryPerformanceWidget/GetBucketOrders        (GET bucketKey,month,year,page,size -> stat strip + definition + paginated orders)
 *           VAS_284_DeliveryPerformanceWidget/GetSalesOrderDetail    (GET id -> order + lines)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                                                          | Message Key
 * ----+------------------------------------------------------------------------+--------------------------------
 *  1  | Delivery Performance                                                  | VAS_284_Title
 *  2  | On-time against date promised                                        | VAS_284_KpiMeta
 *  3  | No deliveries promised this month                                    | VAS_284_EmptyMeta
 *  4  | Performance unavailable                                              | VAS_284_ErrorState
 *  5  | Delivered on time                                                    | VAS_284_Bucket_ontime
 *  6  | Delayed 1-7 Days                                                     | VAS_284_Bucket_late1_7
 *  7  | Delayed over 7 days                                                  | VAS_284_Bucket_late_over7
 *  8  | Awaiting dispatch                                                    | VAS_284_Bucket_await
 *  9  | SOs                                                                  | VAS_284_SosSuffix
 * 10  | Delivery performance                                                 | VAS_284_SubtitlePrefix
 * 11  | Sales orders                                                         | VAS_284_StatSalesOrders
 * 12  | Share                                                                | VAS_284_StatShare
 * 13  | On-time overall                                                      | VAS_284_StatOnTimeOverall
 * 14  | Period                                                               | VAS_284_StatPeriod
 * 15  | Sales orders                                                         | VAS_284_SectionHeading
 * 16  | No orders in this bucket                                             | VAS_284_ZeroState
 * 17  | SO No                                                                | VAS_284_ColSoNo
 * 18  | Customer                                                             | VAS_284_Customer
 * 19  | Warehouse                                                            | VAS_284_ColWarehouse
 * 20  | Promised                                                             | VAS_284_ColPromised
 * 21  | Completed                                                            | VAS_284_ColCompleted
 * 22  | Value                                                                | VAS_284_ColValue
 * 23  | Status                                                               | VAS_284_ColStatus
 * 24  | Back                                                                 | VAS_284_Back
 * 25  | Close                                                                | VAS_284_Close
 * 26  | SO date                                                              | VAS_284_SoDate
 * 27  | Date promised                                                        | VAS_284_DatePromised
 * 28  | SO value                                                             | VAS_284_SoValue
 * 29  | Ship from                                                            | VAS_284_ShipFrom
 * 30  | Delivery mode                                                        | VAS_284_ColDeliveryMode
 * 31  | Document status                                                      | VAS_284_DocumentStatus
 * 32  | Delivery status                                                      | VAS_284_DeliveryStatus
 * 33  | Sales order lines                                                    | VAS_284_SalesOrderLines
 * 34  | Line                                                                 | VAS_284_ColLine
 * 35  | Product                                                              | VAS_284_ColProduct
 * 36  | Attribute                                                            | VAS_284_ColAttribute
 * 37  | UoM                                                                  | VAS_284_ColUom
 * 38  | Ordered                                                              | VAS_284_ColOrdered
 * 39  | Delivered                                                            | VAS_284_ColDelivered
 * 40  | Pending                                                              | VAS_284_ColPending
 * 41  | In stock                                                             | VAS_284_ColInStock
 * 42  | Rate                                                                 | VAS_284_ColRate
 * 43  | Amount                                                               | VAS_284_ColAmount
 * 44  | Line status                                                          | VAS_284_ColLineStatus
 * 45  | Delivered                                                            | VAS_284_DeliveryFull
 * 46  | Partially delivered                                                  | VAS_284_DeliveryPartial
 * 47  | Not delivered                                                        | VAS_284_DeliveryNone
 * 48  | Partly delivered                                                     | VAS_284_LinePartial
 * 49  | In process                                                           | VAS_284_LineInProcess
 * 50  | Sales order                                                          | VAS_284_SalesOrderPrefix
 * 51  | lines                                                                | VAS_284_LinesSuffix
 * 52  | qty ordered                                                          | VAS_284_QtyOrderedSuffix
 * 53  | qty short of stock                                                   | VAS_284_QtyShortSuffix
 * 54  | Previous page                                                        | VAS_284_PrevPage
 * 55  | Next page                                                            | VAS_284_NextPage
 * 56  | of                                                                   | VAS_284_Of
 * 57  | Showing                                                              | VAS_284_Showing
 * 58  | Search is unavailable right now. Try again in a moment.              | VAS_284_LoadError
 * 59  | Month                                                                | VAS_284_Month
 * 60  | Year                                                                 | VAS_284_Year
 * 61  | pts                                                                  | VAS_284_PtsSuffix
 * 62  | Lines                                                                | VAS_284_StatLines
 *
 * VAS163 2026-12-01: data-msgkey on every element showing a message (coding standard).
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
                    .attr('title', text).attr('data-msgkey', 'VAS_SO_Retry')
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
    var MIN_YEAR = 2024;
    var YEAR_SPAN = 3;
    var ZOOM_WINDOW_NAME = 'VAS_SalesOrder'; // VAS163 2026-11-25: Sr 258 (as VAS_288 / VAS_279)

    // Fixed severity order and colour per bucket KEY (never row position).
    var BUCKET_META = {
        ontime: { fallback: 'Delivered on time', color: '#A3E0D4' },
        late1_7: { fallback: 'Delayed 1-7 Days', color: '#FFDCA1' },
        late_over7: { fallback: 'Delayed over 7 days', color: '#FFC7C7' },
        await: { fallback: 'Awaiting dispatch', color: '#D7E3EE' }
    };
    var BUCKET_ORDER = ['ontime', 'late1_7', 'late_over7', 'await'];

    var now = new Date();
    var CUR_M = now.getMonth();
    var CUR_Y = now.getFullYear();

    /* Keep --dash-inline-size on :root equal to the dashboard container's current
       pixel width so the widget clamp resolves against the dashboard's visible
       width, not the viewport. A single document-level ResizeObserver serves every
       widget (matches VAS_269-283). */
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

    VAS.VAS_284_DeliveryPerformanceWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas284-root">');
        var $shell, $list, $monthSel, $yearSel, $big, $meta, $chip;
        var $mask, $modal, $mHead, $mTitle, $mSub, $mBack, $mBody, $mFoot;

        var SELF_ENDPOINT = 'VAS_284_DeliveryPerformanceWidget/';

        var perfState = 'loading'; // 'loading' | 'ready' | 'empty' | 'error'
        var currency = { iso: '', symbol: '', precision: null }; // VAS163: base currency from GetDeliveryPerformance
        var perfData = null;       // { TotalOrders, OnTimePercent, ChangePoints, Buckets }

        var bucketState = null;    // { key, label, definition, summary, docs:{page,size,total,rows} }
        var lineState = null;      // { order, lines, page, size, tableId }
        var cfgStack = [];
        var currentCfg = null;
        var zoomWindowId = 0; // VAS163 2026-11-25: Sr 258 cached Sales Order window id (VAS.ZoomUtil), as VAS_288

        // Translated texts, loaded once per widget instance (see loadMessages()).
        var translatedTexts = null;

        function loadMessages() {
            var elements = [
                'VAS_284_Title', 'VAS_284_Month', 'VAS_284_Year', 'VAS_284_ErrorState', 'VAS_284_EmptyMeta',
                'VAS_284_KpiMeta', 'VAS_284_PtsSuffix', 'VAS_284_SosSuffix', 'VAS_284_Back', 'VAS_284_Close',
                'VAS_284_LoadError', 'VAS_284_SubtitlePrefix', 'VAS_284_StatSalesOrders', 'VAS_284_StatShare',
                'VAS_284_StatOnTimeOverall', 'VAS_284_StatPeriod', 'VAS_284_SectionHeading', 'VAS_284_ZeroState',
                'VAS_284_ColSoNo', 'VAS_284_Customer', 'VAS_284_ColWarehouse', 'VAS_284_ColPromised',
                'VAS_284_ColCompleted', 'VAS_284_ColValue', 'VAS_284_ColStatus', 'VAS_284_Showing', 'VAS_284_Of',
                'VAS_284_PrevPage', 'VAS_284_NextPage', 'VAS_284_DeliveryFull', 'VAS_284_LinePartial',
                'VAS_284_LineInProcess', 'VAS_284_SoDate', 'VAS_284_DatePromised', 'VAS_284_SoValue',
                'VAS_284_ShipFrom', 'VAS_284_ColDeliveryMode', 'VAS_284_DocumentStatus', 'VAS_284_DeliveryStatus',
                'VAS_284_SalesOrderLines', 'VAS_284_LinesSuffix', 'VAS_284_QtyOrderedSuffix', 'VAS_284_QtyShortSuffix',
                'VAS_284_SalesOrderPrefix', 'VAS_284_StatLines', 'VAS_284_ColOrdered', 'VAS_284_ColPending',
                'VAS_284_ColLine', 'VAS_284_ColProduct', 'VAS_284_ColAttribute', 'VAS_284_ColUom',
                'VAS_284_ColDelivered', 'VAS_284_ColInStock', 'VAS_284_ColRate', 'VAS_284_ColAmount',
                'VAS_284_ColLineStatus'
            ].concat(BUCKET_ORDER.map(function (k) { return 'VAS_284_Bucket_' + k; }));   // VAS_284_Bucket_<key>, one per bucket
            try { translatedTexts = VIS.Msg.translate(VIS.Env.getCtx(), elements, true) || {}; }
            catch (e) { translatedTexts = {}; }
        }

        // Never render a raw "[KEY]": fall back to the English text when the key is missing.
        function label(key, fallback) {
            if (translatedTexts === null) { loadMessages(); }
            var text = translatedTexts ? translatedTexts[key] : '';
            if (!text || text === key || String(text).charAt(0) === '[') { return fallback || key; }
            return text;
        }

        // VAS163 2026-12-01: ' data-msgkey="..."' for the message key(s) an element shows ('' when none).
        function mk(keys) {
            return keys ? ' data-msgkey="' + keys + '"' : '';
        }

        // VAS163 2026-12-01: message key of the order-level delivery status the server sends with the
        // order detail (same rule as the server: Item-type lines only).
        function orderDeliveryKey(lines) {
            var hasLines = false, anyDelivered = false, allDelivered = true;
            (lines || []).forEach(function (line) {
                if (!line.IsItem) { return; }
                hasLines = true;
                if (line.QtyDelivered > 0) { anyDelivered = true; }
                if (line.QtyDelivered < line.QtyOrdered) { allDelivered = false; }
            });
            if (hasLines && allDelivered) { return 'VAS_284_DeliveryFull'; }
            if (anyDelivered) { return 'VAS_284_DeliveryPartial'; }
            return 'VAS_284_DeliveryNone';
        }

        /* Browser-culture formatting (window.navigator.language). */
        function fmtDate(d, opts) {
            try { return new Intl.DateTimeFormat(window.navigator.language, opts).format(d); } catch (e) { return ''; }
        }

        // VAS163 2026-11-30: Sr 311 every percentage of this widget is shown with 2 decimals (fmtNumber(x, 2, 2))
        function fmtNumber(n, minFrac, maxFrac) {
            try {
                return Number(n).toLocaleString(window.navigator.language, { minimumFractionDigits: minFrac, maximumFractionDigits: maxFrac });
            } catch (e) { return String(n); }
        }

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

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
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

        // VAS163 2026-11-11: Row 93 compact amount in a document's own currency (falls back to base) - as VAS_270.
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatDocAmount(value, iso, symbol, precision) {
            if (!iso) { return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol }); }
            return VAS.formatAmountByBrowser(Number(value || 0), iso, precision, { symbol: symbol });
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

        // VAS163 2026-11-25: Sr 262 quantity in the browser culture with its UOM's precision
        // (C_UOM.StdPrecision from the server) - no rounding to a whole number (e.g. 1,500.5 ml), as VAS_288.
        function formatQty(value, precision) {
            var p = Math.max(0, Math.min(10, Number(precision) || 0));
            return fmtNumber(Number(value) || 0, 0, p);
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatMoney(value, symbol, precision, iso) {
            if (symbol === undefined && iso === undefined) { return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol }); } // no currency passed -> base currency
            return VAS.formatAmountByBrowser(Number(value || 0), iso || '', precision, { symbol: symbol || '' });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function parseIso(iso) {
            var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
            if (!m) { return null; }
            var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
            return isNaN(d.getTime()) ? null : d;
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatDateFull(iso) {
            var d = parseIso(iso);
            if (!d) { return ''; }
            return d.toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function periodLabel() {
            return new Date(selectedYear(), selectedMonth(), 1).toLocaleDateString(window.navigator.language, { month: 'short', year: 'numeric' });
        }

        function selectedMonth() { return $monthSel && $monthSel.length ? Number($monthSel.val()) : CUR_M; }
        function selectedYear() { return $yearSel && $yearSel.length ? Number($yearSel.val()) : CUR_Y; }

        function parseResponse(res) {
            var data = res;
            if (typeof data === 'string') { data = JSON.parse(data); }
            if (typeof data === 'string') { data = JSON.parse(data); }
            return data || {};
        }

        function cellHtml(value, cls, align) {
            return '<span class="vas284-cell' + (align === 'right' ? ' right' : '') + ' ' + cls + '" title="' + escapeHtml(value) + '">' + escapeHtml(value) + '</span>';
        }

        // VAS163 2026-12-01: lk / vk = message key of the caption / value (data-msgkey).
        function statTile(l, v, lk, vk) {
            return '<div class="vas284-mstat"><div class="l"' + mk(lk) + '>' + escapeHtml(l) + '</div><div class="v"' + mk(vk) + ' title="' + escapeHtml(v) + '">' + escapeHtml(v) + '</div></div>';
        }

        /* ============================================================
         * Widget shell: header (title + Month/Year filter) + headline + bar list
         * ============================================================ */
        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function fillMonthSelect($sel) {
            // VAS163 2026-11-13: MONTHS was removed on 10-Nov (00d4f056) but this loop still used it -> 'MONTHS is not defined'
            // and the widget never rendered. The names come from the browser culture below; only the 12 steps are needed.
            $sel.html([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (m, i) {
                m = new Date(CUR_Y, i, 1).toLocaleDateString(window.navigator.language, { month: 'short' });
                return '<option value="' + i + '"' + (i === CUR_M ? ' selected' : '') + '>' + escapeHtml(m) + '</option>';
            }).join(''));
        }

        function fillYearSelect($sel) {
            var html = '';
            for (var y = MIN_YEAR; y < MIN_YEAR + YEAR_SPAN; y++) {
                html += '<option value="' + y + '"' + (y === CUR_Y ? ' selected' : '') + '>' + y + '</option>';
            }
            $sel.html(html);
        }

        function createWidget() {
            $shell = $('<div class="vas284-shell"></div>');

            var $head = $('<div class="vas284-head"></div>');
            var $htxt = $('<div class="vas284-head-txt"></div>');
            $htxt.append('<p class="vas284-title" data-msgkey="VAS_284_Title">' + escapeHtml(label('VAS_284_Title', 'Delivery Performance')) + '</p>');

            var $filter = $('<div class="vas284-mfilter"></div>');
            $monthSel = $('<select class="vas284-msel" data-msgkey="VAS_284_Month" aria-label="' + escapeHtml(label('VAS_284_Month', 'Month')) + '"></select>');
            $yearSel = $('<select class="vas284-msel" data-msgkey="VAS_284_Year" aria-label="' + escapeHtml(label('VAS_284_Year', 'Year')) + '"></select>');
            fillMonthSelect($monthSel);
            fillYearSelect($yearSel);
            $filter.append($monthSel, $yearSel);

            $head.append($htxt, $filter);

            var $sumtop = $('<div class="vas284-sumtop"></div>');
            var $sumleft = $('<div></div>');
            $big = $('<div class="vas284-big">…</div>');
            $meta = $('<div class="vas284-kpi-meta"></div>');
            $sumleft.append($big, $meta);
            $chip = $('<span class="vas284-chip vas284-chip-ok" hidden></span>');
            // VAS163 2026-11-25: Sr 257 the highlighted "± pts" movement badge is removed from the widget
            // ($chip stays detached, so renderHeadline() can keep updating it without showing it).
            $sumtop.append($sumleft);

            $list = $('<div class="vas284-mixlist"></div>');

            $shell.append($head, $sumtop, $list);
            $root.append($shell);

            $monthSel.on('click', function (event) { event.stopPropagation(); });
            $yearSel.on('click', function (event) { event.stopPropagation(); });
            $monthSel.on('change', function () { loadDeliveryPerformance(); });
            $yearSel.on('change', function () { loadDeliveryPerformance(); });

            $list.on('click', function (event) {
                var row = event.target.closest ? event.target.closest('[data-bucket]') : null;
                if (row) { openBucketModal(row.getAttribute('data-bucket')); }
            });
        }

        function skeletonRows() {
            var rows2 = '';
            for (var i = 0; i < BUCKET_ORDER.length; i++) {
                rows2 += '<div class="vas284-mixrow vas284-skel-row">' +
                    '<span class="vas284-skel-line"></span>' +
                    '<span class="vas284-track"><span class="vas284-fill"></span></span></div>';
            }
            return rows2;
        }

        function loadDeliveryPerformance() {
            perfState = 'loading';
            renderAll();

            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetDeliveryPerformance',
                type: 'GET', dataType: 'json', cache: false,
                data: { month: selectedMonth(), year: selectedYear() },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error) { perfState = 'error'; perfData = null; }
                    else {
                        perfData = parsed;
                        applyCurrency(parsed);
                        perfState = Number(parsed.TotalOrders || 0) > 0 ? 'ready' : 'empty';
                    }
                    renderAll();
                },
                error: function () {
                    perfState = 'error'; perfData = null;
                    renderAll();
                }
            });
        }

        function renderAll() {
            renderHeadline();
            renderList();
        }

        function renderHeadline() {
            if (perfState === 'loading') {
                $big.text('…');
                $meta.text('').attr('data-msgkey', null);
                $chip.prop('hidden', true);
                return;
            }
            if (perfState === 'error') {
                $big.text('—');
                $meta.text(escapeHtml(label('VAS_284_ErrorState', 'Performance unavailable'))).attr('data-msgkey', 'VAS_284_ErrorState');
                VASSONet.retry($root, $self);
                $chip.prop('hidden', true);
                return;
            }
            if (perfState === 'empty') {
                $big.text('—');
                $meta.text(escapeHtml(label('VAS_284_EmptyMeta', 'No deliveries promised this month'))).attr('data-msgkey', 'VAS_284_EmptyMeta');
                $chip.prop('hidden', true);
                return;
            }

            var pct = perfData.OnTimePercent;
            $big.text((pct === null || pct === undefined) ? '—' : fmtNumber(pct, 2, 2) + '%');
            $meta.text(label('VAS_284_KpiMeta', 'On-time against date promised')).attr('data-msgkey', 'VAS_284_KpiMeta');

            var points = perfData.ChangePoints;
            if (points === null || points === undefined) {
                $chip.prop('hidden', true);
            } else {
                var n = Number(points);
                var sign = n > 0 ? '+' : (n < 0 ? '' : '±');
                $chip.text(sign + fmtNumber(n, 2, 2) + ' ' + label('VAS_284_PtsSuffix', 'pts')).attr('data-msgkey', 'VAS_284_PtsSuffix')
                    .removeClass('vas284-chip-ok vas284-chip-risk')
                    .addClass(n < 0 ? 'vas284-chip-risk' : 'vas284-chip-ok')
                    .prop('hidden', false);
            }
        }

        function renderList() {
            if (perfState === 'loading') {
                $list.html(skeletonRows());
                return;
            }
            if (perfState === 'error' || perfState === 'empty') {
                $list.html('');
                return;
            }

            var buckets = perfData.Buckets || [];
            $list.html(buckets.map(function (b) {
                var meta = BUCKET_META[b.Key] || { fallback: b.Label, color: '#D7E3EE' };
                var name = label('VAS_284_Bucket_' + b.Key, meta.fallback);
                var valueText = formatNum(b.OrderCount) + ' ' + label('VAS_284_SosSuffix', 'SOs') + ' · ' + fmtNumber(b.Percent, 2, 2) + '%';
                return '<button type="button" class="vas284-mixrow" data-bucket="' + b.Key + '">' +
                    '<span class="vas284-line"><span class="vas284-n"' + mk('VAS_284_Bucket_' + b.Key) + ' title="' + escapeHtml(name) + '">' + escapeHtml(name) + '</span>' +
                    '<span class="vas284-v" data-msgkey="VAS_284_SosSuffix" title="' + escapeHtml(valueText) + '">' + escapeHtml(valueText) + '</span></span>' +
                    '<span class="vas284-track"><span class="vas284-fill" style="width:' + Number(b.Percent) + '%;background:' + meta.color + '"></span></span></button>';
            }).join(''));
        }

        /* ============================================================
         * Modal shell - lives on <body>, not inside $root, so the widget
         * cell's own overflow cannot clip it. Every screen is a
         * { title, subtitle, size, render } config; showScreen() pushes the
         * outgoing config onto cfgStack and paints the new one; backModal()
         * pops and re-renders the popped config from its own live state
         * (bucketState / lineState) - never a frozen HTML snapshot.
         * ============================================================ */
        function createModal() {
            $mask = $('<div class="vas284-mask" role="dialog" aria-modal="true"></div>');
            $modal = $('<div class="vas284-modal"></div>');
            $mHead = $('<div class="vas284-mhead"></div>');
            var $htxt = $('<div class="vas284-htxt"></div>');
            $mBack = $('<button type="button" class="vas284-xbtn" data-msgkey="VAS_284_Back" aria-label="' + escapeHtml(label('VAS_284_Back', 'Back')) + '" hidden>' + icon('back') + '</button>');
            var $titleWrap = $('<div></div>');
            $mTitle = $('<h2></h2>');
            $mSub = $('<div class="vas284-msub"></div>');
            $titleWrap.append($mTitle, $mSub);
            $htxt.append($mBack, $titleWrap);
            var $closeBtn = $('<button type="button" class="vas284-xbtn" data-msgkey="VAS_284_Close" aria-label="' + escapeHtml(label('VAS_284_Close', 'Close')) + '">' + icon('close') + '</button>');
            $mHead.append($htxt, $closeBtn);

            $mBody = $('<div class="vas284-mbody"></div>');
            $mFoot = $('<div class="vas284-mfoot"></div>');

            $modal.append($mHead, $mBody, $mFoot);
            $mask.append($modal);
            $('body').append($mask);

            $closeBtn.on('click', closeModal);
            $mBack.on('click', backModal);
            $mBody.on('click', function (event) {
                var pageBtn = event.target.closest ? event.target.closest('[data-dir]') : null;
                if (pageBtn) { turnPage(pageBtn.getAttribute('data-table'), Number(pageBtn.getAttribute('data-dir'))); return; }
                // VAS163 2026-11-25: Sr 258 the document number opens the record in the Sales Order window.
                var soBtn = event.target.closest ? event.target.closest('[data-so]') : null;
                if (soBtn) { openRecordInWindow(Number(soBtn.getAttribute('data-so'))); return; }
                var linesBtn = event.target.closest ? event.target.closest('[data-lines]') : null;
                if (linesBtn) { openLinesModal(Number(linesBtn.getAttribute('data-lines'))); return; }
            });
        }

        function bindDocumentLevelEvents() {
            var ns = '.vas284-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');

            $(window).on('resize' + ns, function () {
                if ($mask.hasClass('is-open')) { fitAllTables(); }
            });
        }

        function paintChrome(cfg) {
            $mBack.prop('hidden', !cfgStack.length);
            $modal.removeClass('sm md').addClass(cfg.size || '');
            $mTitle.text(cfg.title || '').attr('data-msgkey', cfg.titleKey || null);
            $mSub.text(cfg.subtitle || '').attr('data-msgkey', cfg.subtitleKey || null);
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
            bucketState = null;
            lineState = null;
        }

        /* VAS163 2026-11-25: Sr 258 opens the Sales Order record - same navigation as VAS_288 / VAS_279
           (tab where-clause on a window screen, otherwise VAS.ZoomUtil with the cached window id). */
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
            VAS.ZoomUtil.zoomToRecord('C_Order_ID', orderId, zoomWindowId, ZOOM_WINDOW_NAME, 'Sales Order')
                .done(function (id) { if (id > 0) { zoomWindowId = id; } });
        }

        function showLoading(title, titleKey) {
            $mBack.prop('hidden', !cfgStack.length);
            $mTitle.text(title || '').attr('data-msgkey', titleKey || null);
            $mSub.text('').attr('data-msgkey', null);
            $mBody.html('<div class="vas284-mstate">…</div>');
            $mFoot.html('');
            $mask.addClass('is-open');
        }

        function showLoadError() {
            $mBody.html('<div class="vas284-mstate" data-msgkey="VAS_284_LoadError">' + escapeHtml(label('VAS_284_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
        }

        /* ============================================================
         * Bucket drill-down (top-level modal opened from a row click)
         * ============================================================ */
        function fetchBucketOrders(bucketKey, page, size, cb) {
            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetBucketOrders',
                type: 'GET', dataType: 'json', cache: false,
                data: { bucketKey: bucketKey, month: selectedMonth(), year: selectedYear(), page: page, size: size },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error || !parsed.Summary) { cb(false); return; }
                    cb(true, parsed.Summary, parsed.Definition || '', Number(parsed.Total || 0), (parsed.Rows || []).map(normalizeBucketRow));
                },
                error: function () { cb(false); }
            });
        }

        function normalizeBucketRow(row) {
            return {
                SalesOrderId: Number(row.SalesOrderId) || 0,
                SalesOrderNumber: row.SalesOrderNumber || '',
                CustomerName: row.CustomerName || '',
                WarehouseName: row.WarehouseName || '',
                PromisedDate: row.PromisedDate || '',
                CompletionDate: row.CompletionDate || '',
                OrderValue: Number(row.OrderValue) || 0,
                // VAS163 2026-11-11: Row 93 - document (price list) currency of the Order value column.
                CurrencySymbol: row.CurrencySymbol || '',
                CurrencyIso: row.CurrencyIso || '',
                CurrencyPrecision: (typeof row.CurrencyPrecision === 'number') ? row.CurrencyPrecision : 2,
                StatusLabel: row.StatusLabel || '',
                StatusChipClass: row.StatusChipClass || 'neutral'
            };
        }

        function openBucketModal(bucketKey) {
            var meta = BUCKET_META[bucketKey];
            if (!meta) { return; }
            var bucketRow = ((perfData && perfData.Buckets) || []).filter(function (b) { return b.Key === bucketKey; })[0];
            var bucketLabel = label('VAS_284_Bucket_' + bucketKey, (bucketRow ? bucketRow.Label : meta.fallback));

            showLoading(bucketLabel, 'VAS_284_Bucket_' + bucketKey);

            fetchBucketOrders(bucketKey, 0, MAX_ROWS_PER_PAGE, function (ok, summary, definition, total, list) {
                if (!ok) { showLoadError(); return; }
                bucketState = { key: bucketKey, label: bucketLabel, summary: summary, definition: definition, docs: { page: 0, size: MAX_ROWS_PER_PAGE, total: total, rows: list } };
                showScreen(buildBucketCfg(bucketLabel, bucketKey), false);
            });
        }

        function buildBucketCfg(bucketLabel, bucketKey) {
            return {
                title: bucketLabel,
                titleKey: 'VAS_284_Bucket_' + bucketKey,
                subtitleKey: 'VAS_284_SubtitlePrefix',
                subtitle: label('VAS_284_SubtitlePrefix', 'Delivery performance') + ' · ' + periodLabel(),
                size: '',
                render: renderBucketBody
            };
        }

        function renderBucketBody() {
            var summary = bucketState.summary;
            var overall = summary.OnTimeOverallPercent;

            var statsHtml = '<div class="vas284-mstats">' +
                statTile(label('VAS_284_StatSalesOrders', 'Sales orders'), formatNum(summary.OrderCount), 'VAS_284_StatSalesOrders') +
                statTile(label('VAS_284_StatShare', 'Share'), fmtNumber(summary.SharePercent, 2, 2) + '%', 'VAS_284_StatShare') +
                statTile(label('VAS_284_StatOnTimeOverall', 'On-time overall'), (overall === null || overall === undefined) ? '—' : fmtNumber(overall, 2, 2) + '%', 'VAS_284_StatOnTimeOverall') +
                statTile(label('VAS_284_StatPeriod', 'Period'), periodLabel(), 'VAS_284_StatPeriod') +
            '</div>';

            var noteHtml = '<div class="vas284-mnote">' + escapeHtml(bucketState.definition) + '</div>';
            var secHtml = '<div class="vas284-msec" data-msgkey="VAS_284_SectionHeading">' + escapeHtml(label('VAS_284_SectionHeading', 'Sales orders')) + '</div>';

            if (bucketState.docs.total <= 0) {
                $mBody.html(statsHtml + noteHtml + secHtml + '<div class="vas284-mstate" data-msgkey="VAS_284_ZeroState">' + escapeHtml(label('VAS_284_ZeroState', 'No orders in this bucket')) + '</div>');
            } else {
                $mBody.html(statsHtml + noteHtml + secHtml + '<div class="vas284-mtwrap"><div class="vas284-mtbl" id="vas284-docstbl"></div></div>');
                drawDocumentsTable();
            }

            $mFoot.html('<span class="vas284-foot-note"></span><span><button type="button" class="vas284-btn" id="vas284-mclose" data-msgkey="VAS_284_Close">' + escapeHtml(label('VAS_284_Close', 'Close')) + '</button></span>');
            $mFoot.find('#vas284-mclose').on('click', closeModal);
        }

        var DOC_COLS = [
            { key: 'icon', label: '', w: .32 },
            { key: 'so', label: label('VAS_284_ColSoNo', 'SO No'), mk: 'VAS_284_ColSoNo', w: 1.05 },
            { key: 'customer', label: label('VAS_284_Customer', 'Customer'), mk: 'VAS_284_Customer', w: 1.55 },
            { key: 'wh', label: label('VAS_284_ColWarehouse', 'Warehouse'), mk: 'VAS_284_ColWarehouse', w: 1.1 },
            { key: 'promised', label: label('VAS_284_ColPromised', 'Promised'), mk: 'VAS_284_ColPromised', w: .85 },
            { key: 'completed', label: label('VAS_284_ColCompleted', 'Completed'), mk: 'VAS_284_ColCompleted', w: .85 },
            { key: 'value', label: label('VAS_284_ColValue', 'Value'), mk: 'VAS_284_ColValue', w: .9, align: 'right' },
            { key: 'status', label: label('VAS_284_ColStatus', 'Status'), mk: 'VAS_284_ColStatus', w: 1 }
        ];

        function drawDocumentsTable() {
            var el = ($mask ? $mask.find('#vas284-docstbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el || !bucketState) { return; }
            var docs = bucketState.docs;
            var tpl = DOC_COLS.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(docs.total / docs.size));

            var head = '<div class="vas284-mrow vas284-mhead-row" style="grid-template-columns:' + tpl + '">' +
                DOC_COLS.map(function (c) { return '<span class="vas284-cell' + (c.align === 'right' ? ' right' : '') + '"' + mk(c.mk) + ' title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = docs.rows.map(function (row) {
                var cells = [
                    '<span class="vas284-cell center"><button type="button" class="vas284-iconbtn" data-lines="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + icon('lines') + '</button></span>',
                    '<span class="vas284-cell"><button type="button" class="vas284-lnk" data-so="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + escapeHtml(row.SalesOrderNumber) + '</button></span>',
                    cellHtml(row.CustomerName, 'vas284-c-prim'),
                    cellHtml(row.WarehouseName || '—', 'vas284-c-std'),
                    cellHtml(row.PromisedDate ? formatDateFull(row.PromisedDate) : '—', 'vas284-c-std'),
                    cellHtml(row.CompletionDate ? formatDateFull(row.CompletionDate) : '—', 'vas284-c-std'),
                    // VAS163 2026-11-11: Row 93 - Order value in the order's own (price list) currency.
                    cellHtml(formatDocAmount(row.OrderValue, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), 'vas284-c-emph', 'right')
                ];
                var chip = '<span class="vas284-cell" title="' + escapeHtml(row.StatusLabel) + '"><span class="vas284-chip vas284-chip-' + row.StatusChipClass + '">' + escapeHtml(row.StatusLabel) + '</span></span>';
                return '<div class="vas284-mrow" style="grid-template-columns:' + tpl + '">' + cells.join('') + chip + '</div>';
            }).join('');

            var start = docs.page * docs.size;
            var showingLabel = label('VAS_284_Showing', 'Showing') + ' ' + (docs.total ? (start + 1) : 0) + '–' + (start + docs.rows.length) + ' ' + label('VAS_284_Of', 'of') + ' ' + docs.total + ' · ' + bucketState.label.toLowerCase();

            var foot = '<div class="vas284-mtfoot"><span class="vas284-helper"' + mk('VAS_284_Showing, VAS_284_Of, VAS_284_Bucket_' + bucketState.key) + '>' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas284-pager">' +
                        '<button type="button" class="vas284-pbtn" data-table="docs" data-dir="-1"' + (docs.page === 0 ? ' disabled' : '') + ' data-msgkey="VAS_284_PrevPage" aria-label="' + escapeHtml(label('VAS_284_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas284-ptxt" data-msgkey="VAS_284_Of">' + (docs.page + 1) + ' ' + escapeHtml(label('VAS_284_Of', 'of')) + ' ' + pages + '</span>' +
                        '<button type="button" class="vas284-pbtn" data-table="docs" data-dir="1"' + (docs.page >= pages - 1 ? ' disabled' : '') + ' data-msgkey="VAS_284_NextPage" aria-label="' + escapeHtml(label('VAS_284_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas284-mbody-rows">' + body + '</div>' + foot;
        }

        function turnPage(table, dir) {
            if (table === 'docs' && bucketState) {
                var docs = bucketState.docs;
                var pages = Math.max(1, Math.ceil(docs.total / docs.size));
                var next = Math.min(pages - 1, Math.max(0, docs.page + dir));
                if (next === docs.page) { return; }
                fetchBucketOrders(bucketState.key, next, docs.size, function (ok, summary, definition, total, list) {
                    if (!ok) { return; }
                    docs.page = next; docs.total = total; docs.rows = list;
                    drawDocumentsTable();
                });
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
            if (line.QtyDelivered >= line.QtyOrdered && line.QtyOrdered > 0) { return { text: label('VAS_284_DeliveryFull', 'Delivered'), key: 'VAS_284_DeliveryFull', cls: 'vas284-chip-info' }; }
            if (line.QtyDelivered > 0) { return { text: label('VAS_284_LinePartial', 'Partly delivered'), key: 'VAS_284_LinePartial', cls: 'vas284-chip-warn' }; }
            return { text: label('VAS_284_LineInProcess', 'In process'), key: 'VAS_284_LineInProcess', cls: 'vas284-chip-neutral' };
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
            showLoading(bucketState ? bucketState.label : label('VAS_284_Title', 'Delivery Performance'), bucketState ? 'VAS_284_Bucket_' + bucketState.key : 'VAS_284_Title');
            fetchOrderDetail(orderId, function (detail) {
                if (!detail) { showLoadError(); return; }
                showScreen(buildRecordCfg(detail.order, detail.lines), true);
            });
        }

        function buildRecordCfg(order, lines) {
            return {
                title: order.SalesOrderNumber,
                subtitle: [order.CustomerName, formatDateFull(order.SalesOrderDate), order.DocumentStatus].filter(function (p) { return p; }).join(' · '),
                size: '',
                render: function () { renderRecordBody(order, lines); }
            };
        }

        function soHeaderStats(order, lines) {
            return '<div class="vas284-mstats">' +
                statTile(label('VAS_284_Customer', 'Customer'), order.CustomerName, 'VAS_284_Customer') +
                statTile(label('VAS_284_SoDate', 'SO date'), formatDateFull(order.SalesOrderDate), 'VAS_284_SoDate') +
                statTile(label('VAS_284_DatePromised', 'Date promised'), formatDateFull(order.DatePromised), 'VAS_284_DatePromised') +
                statTile(label('VAS_284_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || ''), 'VAS_284_SoValue') +
                statTile(label('VAS_284_ShipFrom', 'Ship from'), order.WarehouseName, 'VAS_284_ShipFrom') +
                statTile(label('VAS_284_ColDeliveryMode', 'Delivery mode'), order.DeliveryMode, 'VAS_284_ColDeliveryMode') +
                statTile(label('VAS_284_DocumentStatus', 'Document status'), order.DocumentStatus, 'VAS_284_DocumentStatus') +
                statTile(label('VAS_284_DeliveryStatus', 'Delivery status'), order.DeliveryStatus, 'VAS_284_DeliveryStatus', orderDeliveryKey(lines)) +
            '</div>';
        }

        function renderRecordBody(order, lines) {
            var secHtml = '<div class="vas284-msec" data-msgkey="VAS_284_SalesOrderLines">' + escapeHtml(label('VAS_284_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(soHeaderStats(order, lines) + secHtml + '<div class="vas284-mtwrap"><div class="vas284-mtbl" id="vas284-linetbl-record"></div></div>');

            // VAS163 2026-11-25: Sr 261 the Attribute column only when a line has an attribute set instance.
            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas284-linetbl-record', showAttribute: lines.some(function (l) { return !!l.HasAttribute; }) };
            drawLineTable('vas284-linetbl-record');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas284-mback').on('click', backModal);
            $mFoot.find('#vas284-mclose').on('click', closeModal);
        }

        function lineFootHtml(order, lines) {
            // VAS163 2026-11-25: Sr 260/262 Item-type product lines only (charges / other types left out);
            // quantities are in each line's UOM, the shortage is computed on the server (QtyShort) - as VAS_288.
            var qtyOrdered = 0, qtyShort = 0, qtyPrecision = 0;
            lines.forEach(function (line) {
                if (!line.IsItem) { return; }
                qtyOrdered += Number(line.QtyOrdered) || 0;
                qtyShort += Number(line.QtyShort) || 0;
                qtyPrecision = Math.max(qtyPrecision, Number(line.UomPrecision) || 0);
            });
            var footNote = lines.length + ' ' + label('VAS_284_LinesSuffix', 'lines') +
                ' · ' + formatQty(qtyOrdered, qtyPrecision) + ' ' + label('VAS_284_QtyOrderedSuffix', 'qty ordered') +
                ' · ' + order.DeliveryStatus +
                (qtyShort > 0 ? ' · ' + formatQty(qtyShort, qtyPrecision) + ' ' + label('VAS_284_QtyShortSuffix', 'qty short of stock') : '');

            var footKeys = 'VAS_284_LinesSuffix, VAS_284_QtyOrderedSuffix, ' + orderDeliveryKey(lines) + (qtyShort > 0 ? ', VAS_284_QtyShortSuffix' : '');

            return '<span class="vas284-foot-note"' + mk(footKeys) + '>' + escapeHtml(footNote) + '</span>' +
                '<span><button type="button" class="vas284-btn" id="vas284-mback" data-msgkey="VAS_284_Back">' + escapeHtml(label('VAS_284_Back', 'Back')) + '</button> ' +
                '<button type="button" class="vas284-btn" id="vas284-mclose" data-msgkey="VAS_284_Close">' + escapeHtml(label('VAS_284_Close', 'Close')) + '</button></span>';
        }

        function openLinesModal(orderId) {
            showLoading(label('VAS_284_SalesOrderLines', 'Sales order lines') + '…', 'VAS_284_SalesOrderLines');
            fetchOrderDetail(orderId, function (detail) {
                if (!detail) { showLoadError(); return; }
                showScreen(buildLinesCfg(detail.order, detail.lines), true);
            });
        }

        function buildLinesCfg(order, lines) {
            return {
                title: label('VAS_284_SalesOrderLines', 'Sales order lines') + ' · ' + order.SalesOrderNumber,
                titleKey: 'VAS_284_SalesOrderLines',
                subtitleKey: order.DeliveryStatus ? orderDeliveryKey(lines) : '',
                subtitle: [order.CustomerName, formatDateFull(order.SalesOrderDate), order.DeliveryStatus].filter(function (p) { return p; }).join(' · '),
                size: 'md',
                render: function () { renderLinesBody(order, lines); }
            };
        }

        function renderLinesBody(order, lines) {
            // VAS163 2026-11-25: Sr 264 Ordered / Pending cards sum Item-type product lines only (charges and
            // other product types left out), in the lines' UOM with its precision (Sr 262).
            var qtyOrdered = 0, qtyPending = 0, qtyPrecision = 0;
            lines.forEach(function (l) {
                if (!l.IsItem) { return; }
                qtyOrdered += Number(l.QtyOrdered) || 0;
                qtyPending += Number(l.QtyPending) || 0;
                qtyPrecision = Math.max(qtyPrecision, Number(l.UomPrecision) || 0);
            });

            var breadcrumb = '<div class="vas284-polink" data-msgkey="VAS_284_SalesOrderPrefix">' + escapeHtml(label('VAS_284_SalesOrderPrefix', 'Sales order')) +
                ' <button type="button" class="vas284-lnk" data-so="' + order.SalesOrderId + '">' + escapeHtml(order.SalesOrderNumber) + '</button>' +
                ' · ' + escapeHtml(formatDateFull(order.SalesOrderDate)) + ' · ' + escapeHtml(order.DocumentStatus) + '</div>';

            var stats = '<div class="vas284-mstats">' +
                statTile(label('VAS_284_StatLines', 'Lines'), String(lines.length), 'VAS_284_StatLines') +
                statTile(label('VAS_284_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || ''), 'VAS_284_SoValue') +
                statTile(label('VAS_284_ColOrdered', 'Ordered'), formatQty(qtyOrdered, qtyPrecision), 'VAS_284_ColOrdered') +
                statTile(label('VAS_284_ColPending', 'Pending'), formatQty(qtyPending, qtyPrecision), 'VAS_284_ColPending') +
            '</div>';

            var secHtml = '<div class="vas284-msec" data-msgkey="VAS_284_SalesOrderLines">' + escapeHtml(label('VAS_284_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(breadcrumb + stats + secHtml + '<div class="vas284-mtwrap"><div class="vas284-mtbl" id="vas284-linetbl-lines"></div></div>');

            // VAS163 2026-11-25: Sr 261 the Attribute column only when a line has an attribute set instance.
            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas284-linetbl-lines', showAttribute: lines.some(function (l) { return !!l.HasAttribute; }) };
            drawLineTable('vas284-linetbl-lines');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas284-mback').on('click', backModal);
            $mFoot.find('#vas284-mclose').on('click', closeModal);
        }

        var LINE_COLS = [
            { key: 'no', label: label('VAS_284_ColLine', 'Line'), mk: 'VAS_284_ColLine', w: .35, align: 'right' },
            { key: 'product', label: label('VAS_284_ColProduct', 'Product'), mk: 'VAS_284_ColProduct', w: 1.5 },
            { key: 'attr', label: label('VAS_284_ColAttribute', 'Attribute'), mk: 'VAS_284_ColAttribute', w: 1.1 },
            { key: 'uom', label: label('VAS_284_ColUom', 'UoM'), mk: 'VAS_284_ColUom', w: .5 },
            { key: 'ordered', label: label('VAS_284_ColOrdered', 'Ordered'), mk: 'VAS_284_ColOrdered', w: .7, align: 'right' },
            { key: 'delivered', label: label('VAS_284_ColDelivered', 'Delivered'), mk: 'VAS_284_ColDelivered', w: .7, align: 'right' },
            { key: 'pending', label: label('VAS_284_ColPending', 'Pending'), mk: 'VAS_284_ColPending', w: .7, align: 'right' },
            { key: 'instock', label: label('VAS_284_ColInStock', 'In stock'), mk: 'VAS_284_ColInStock', w: .7, align: 'right' },
            { key: 'rate', label: label('VAS_284_ColRate', 'Rate'), mk: 'VAS_284_ColRate', w: .7, align: 'right' },
            { key: 'amount', label: label('VAS_284_ColAmount', 'Amount'), mk: 'VAS_284_ColAmount', w: .9, align: 'right' },
            { key: 'status', label: label('VAS_284_ColLineStatus', 'Line status'), mk: 'VAS_284_ColLineStatus', w: 1 }
        ];

        function drawLineTable(tableId) {
            var el = document.getElementById(tableId);
            if (!el || !lineState) { return; }

            // VAS163 2026-11-25: Sr 261 Attribute column only when some line of the order has one (as VAS_288).
            var cols = LINE_COLS.filter(function (c) { return lineState.showAttribute || c.key !== 'attr'; });
            var tpl = cols.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            if (lineState.page > pages - 1) { lineState.page = pages - 1; }
            var start = lineState.page * lineState.size;
            var slice = lineState.lines.slice(start, start + lineState.size);

            var head = '<div class="vas284-mrow vas284-mhead-row" style="grid-template-columns:' + tpl + '">' +
                cols.map(function (c) { return '<span class="vas284-cell' + (c.align === 'right' ? ' right' : '') + '"' + mk(c.mk) + ' title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = slice.map(function (line) {
                // VAS163 2026-11-25: Sr 260 Ordered / Delivered / Pending / In stock / Line status only for
                // Item-type products - charges and other product types show a dash and no status.
                // Sr 262 quantities in the line UOM (its precision); Sr 263 In stock in the base UOM.
                var isItem = !!line.IsItem;
                var st = isItem ? lineStatus(line) : null;
                var stockText = formatQty(line.FreeStock, line.BaseUomPrecision);
                if (line.BaseUomName && line.BaseUomName !== line.UomName) { stockText += ' ' + line.BaseUomName; }
                var cells = [
                    cellHtml(String(line.LineNo), 'vas284-c-std', 'right'),
                    cellHtml(line.ProductName, 'vas284-c-prim'),
                    lineState.showAttribute ? cellHtml(line.HasAttribute ? (line.AttributeText || '—') : '—', 'vas284-c-std') : '',
                    cellHtml(line.UomName, 'vas284-c-std'),
                    cellHtml(isItem ? formatQty(line.QtyOrdered, line.UomPrecision) : '—', 'vas284-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyDelivered, line.UomPrecision) : '—', 'vas284-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyPending, line.UomPrecision) : '—', 'vas284-c-prim', 'right'),
                    cellHtml(isItem ? stockText : '—', (isItem && Number(line.QtyShort) > 0 ? 'vas284-c-short' : 'vas284-c-ok'), 'right'),
                    cellHtml(formatMoney(line.Rate, lineState.order.CurrencySymbol || '', Math.max(2, (typeof lineState.order.CurrencyPrecision === 'number') ? lineState.order.CurrencyPrecision : 2), lineState.order.CurrencyIso || ''), 'vas284-c-std', 'right'),
                    cellHtml(formatMoney(line.Amount, lineState.order.CurrencySymbol || '', lineState.order.CurrencyPrecision, lineState.order.CurrencyIso || ''), 'vas284-c-emph', 'right')
                ].join('') + (st
                    ? '<span class="vas284-cell"><span class="vas284-chip ' + st.cls + '"' + mk(st.key) + ' title="' + escapeHtml(st.text) + '">' + escapeHtml(st.text) + '</span></span>'
                    : '<span class="vas284-cell"></span>');
                return '<div class="vas284-mrow" style="grid-template-columns:' + tpl + '">' + cells + '</div>';
            }).join('');

            var showingLabel = label('VAS_284_Showing', 'Showing') + ' ' + (lineState.lines.length ? (start + 1) : 0) + '–' + (start + slice.length) + ' ' + label('VAS_284_Of', 'of') + ' ' + lineState.lines.length;

            var foot = '<div class="vas284-mtfoot"><span class="vas284-helper" data-msgkey="VAS_284_Showing, VAS_284_Of">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas284-pager">' +
                        '<button type="button" class="vas284-pbtn" data-table="lines" data-dir="-1"' + (lineState.page === 0 ? ' disabled' : '') + ' data-msgkey="VAS_284_PrevPage" aria-label="' + escapeHtml(label('VAS_284_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas284-ptxt" data-msgkey="VAS_284_Of">' + (lineState.page + 1) + ' ' + escapeHtml(label('VAS_284_Of', 'of')) + ' ' + pages + '</span>' +
                        '<button type="button" class="vas284-pbtn" data-table="lines" data-dir="1"' + (lineState.page >= pages - 1 ? ' disabled' : '') + ' data-msgkey="VAS_284_NextPage" aria-label="' + escapeHtml(label('VAS_284_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas284-mbody-rows">' + body + '</div>' + foot;
        }

        /* Sizes each visible table's rows-per-page to the space actually left in
           the modal body, so the body never grows an inner scrollbar. */
        function fitTable(id, currentSize, onResize) {
            var el = document.getElementById(id);
            if (!el) { return; }
            var avail = el.clientHeight;
            if (avail < 40) { return; }
            var head = el.querySelector('.vas284-mhead-row');
            var foot = el.querySelector('.vas284-mtfoot');
            var row = el.querySelector('.vas284-mbody-rows .vas284-mrow');
            if (!head || !row) { return; }
            var rowHeight = row.getBoundingClientRect().height || 30;
            var used = head.getBoundingClientRect().height + (foot ? foot.getBoundingClientRect().height + 8 : 0);
            var n = Math.floor((avail - used) / rowHeight);
            n = Math.max(MIN_ROWS_PER_PAGE, Math.min(MAX_ROWS_PER_PAGE, n));
            if (n !== currentSize) { onResize(n); }
        }

        function fitAllTables() {
            if (!$mask.hasClass('is-open')) { return; }

            if (bucketState) {
                fitTable('vas284-docstbl', bucketState.docs.size, function (n) {
                    var docs = bucketState.docs;
                    var newPages = Math.max(1, Math.ceil(docs.total / n));
                    var page = Math.min(docs.page, newPages - 1);
                    fetchBucketOrders(bucketState.key, page, n, function (ok, summary, definition, total, list) {
                        if (!ok) { return; }
                        docs.page = page; docs.size = n; docs.total = total; docs.rows = list;
                        drawDocumentsTable();
                    });
                });
            }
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
            loadDeliveryPerformance();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            var ns = '.vas284-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');
            $(document).off(ns);
            $(window).off(ns);
            if ($mask) { $mask.remove(); }
            $root.remove();
        };

        this.refreshWidget = function () { loadDeliveryPerformance(); };
    };

    VAS.VAS_284_DeliveryPerformanceWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_284_DeliveryPerformanceWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_284_DeliveryPerformanceWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_284_DeliveryPerformanceWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_284_DeliveryPerformanceWidget.prototype.dispose = function () {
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
