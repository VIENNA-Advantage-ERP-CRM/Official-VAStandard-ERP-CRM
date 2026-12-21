/**
 * VAS_281 Category Wise SO Widget (Sales Order dashboard, 3x2 donut + legend)
 * Purpose - Product-mix composition: share of booked (DocStatus 'CO'/'CL') Sales
 *           Order value by DIRECT product category (M_Product.M_Product_Category_ID,
 *           no parent-hierarchy roll-up), for a selected Month/Year. Value is
 *           attributed at LINE level (C_OrderLine.LineNetAmt) - a single order can
 *           legitimately contribute to several categories. Top 4 real categories
 *           show individually; everything else combines into one explicit "Other"
 *           segment carrying its own underlying category id set (never a hard-coded
 *           fake id). Percentages are rounded server-side with the rounding residue
 *           assigned to the largest segment, so the legend always sums to 100.
 *
 * Design  - 14-category-wise-so.html / .md: glass 3x2 tile, header with title +
 *           subtitle + a Month/Year period filter (both selects call
 *           stopPropagation so they never trigger a segment/legend click), a donut
 *           (SVG, 0 0 42 42 viewBox, rotated -90deg so the first segment starts at
 *           twelve o'clock, r=15.9/stroke-width=8 so the circumference is ~100
 *           units and a segment's stroke-dasharray is its percent directly) beside
 *           an interactive legend. Hovering EITHER the donut segment or its legend
 *           row rewrites the centre label to "<pct>% / <category>"; leaving either
 *           restores the default "<total> / Total SO value" - both surfaces drive
 *           the same hover()/reset() functions so they never disagree. Segment and
 *           legend row are equivalent click targets opening the same drill-down
 *           modal (stat strip + that category's Sales Orders, standard column set),
 *           reusing the same shared record/lines child modals as every other widget.
 *
 * Backend - VAS_281_CategoryWiseSOWidget/GetCategoryMix       (GET month,year -> combined top-4+Other segments + total)
 *           VAS_281_CategoryWiseSOWidget/GetCategoryOrders    (GET categoryIds,month,year,page,size -> stat strip + paginated documents)
 *           VAS_281_CategoryWiseSOWidget/GetSalesOrderDetail  (GET id -> order + lines)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                                                          | Message Key
 * ----+------------------------------------------------------------------------+--------------------------------
 *  1  | Category Wise SO                                                      | VAS_281_Title
 *  2  | Share of SO value                                                     | VAS_281_Subtitle
 *  3  | Other                                                                 | VAS_281_OtherCategory
 *  4  | Total SO value                                                        | VAS_281_TotalCaption
 *  5  | No orders booked                                                      | VAS_281_ZeroState
 *  6  | Mix unavailable                                                       | VAS_281_ErrorState
 *  7  | Category sales orders                                                 | VAS_281_SubtitlePrefix
 *  8  | of SO value                                                           | VAS_281_OfSoValueSuffix
 *  9  | Category value                                                        | VAS_281_StatCategoryValue
 * 10  | Share                                                                 | VAS_281_StatShare
 * 11  | SOs                                                                   | VAS_281_StatSos
 * 12  | Customers                                                             | VAS_281_StatCustomers
 * 13  | Sales orders in this category                                         | VAS_281_SectionHeading
 * 14  | click a row to open the record                                        | VAS_281_ClickRowHint
 * 15  | SO No                                                                 | VAS_281_ColSoNo
 * 16  | SO date                                                               | VAS_281_SoDate
 * 17  | Customer                                                              | VAS_281_Customer
 * 18  | Warehouse                                                             | VAS_281_ColWarehouse
 * 19  | Representative                                                        | VAS_281_Representative
 * 20  | Value                                                                 | VAS_281_ColValue
 * 21  | Delivery                                                              | VAS_281_ColDelivery
 * 22  | Status                                                                | VAS_281_ColStatus
 * 23  | Back                                                                  | VAS_281_Back
 * 24  | Close                                                                 | VAS_281_Close
 * 25  | Date promised                                                         | VAS_281_DatePromised
 * 26  | SO value                                                              | VAS_281_SoValue
 * 27  | Ship from                                                             | VAS_281_ShipFrom
 * 28  | Delivery mode                                                         | VAS_281_DeliveryMode
 * 29  | Document status                                                       | VAS_281_DocumentStatus
 * 30  | Delivery status                                                       | VAS_281_DeliveryStatus
 * 31  | Sales order lines                                                     | VAS_281_SalesOrderLines
 * 32  | Line                                                                  | VAS_281_ColLine
 * 33  | Product                                                               | VAS_281_ColProduct
 * 34  | Attribute                                                             | VAS_281_ColAttribute
 * 35  | UoM                                                                   | VAS_281_ColUom
 * 36  | Ordered                                                               | VAS_281_ColOrdered
 * 37  | Delivered                                                             | VAS_281_ColDelivered
 * 38  | Pending                                                               | VAS_281_ColPending
 * 39  | In stock                                                              | VAS_281_ColInStock
 * 40  | Rate                                                                  | VAS_281_ColRate
 * 41  | Amount                                                                | VAS_281_ColAmount
 * 42  | Line status                                                           | VAS_281_ColLineStatus
 * 43  | Fully delivered                                                       | VAS_281_DeliveryFull
 * 44  | Partial                                                               | VAS_281_DeliveryPartial
 * 45  | Pending                                                               | VAS_281_DeliveryPending
 * 46  | Partly delivered                                                      | VAS_281_LinePartial
 * 47  | In process                                                            | VAS_281_LineInProcess
 * 48  | Sales order                                                           | VAS_281_SalesOrderPrefix
 * 49  | lines                                                                 | VAS_281_LinesSuffix
 * 50  | qty ordered                                                           | VAS_281_QtyOrderedSuffix
 * 51  | qty short of stock                                                    | VAS_281_QtyShortSuffix
 * 52  | Previous page                                                         | VAS_281_PrevPage
 * 53  | Next page                                                             | VAS_281_NextPage
 * 54  | of                                                                    | VAS_281_Of
 * 55  | Showing                                                               | VAS_281_Showing
 * 56  | Search is unavailable right now. Try again in a moment.               | VAS_281_LoadError
 * 57  | Month                                                                 | VAS_281_Month
 * 58  | Year                                                                  | VAS_281_Year
 * 59  | Lines                                                                 | VAS_281_StatLines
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
                if (!text || typeof text !== 'string' || text === 'VAS_SO_Retry' || text.charAt(0) === '[') { text = 'Retry'; }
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

    // Position-based palette: first 4 real segments, 5th reserved for "Other" (which
    // the server always places last, so index 4 is only ever reached by it).
    var SEGMENT_COLORS = ['#A9D2FF', '#A3E0D4', '#FFDCA1', '#CFC9F5', '#FFC7C7'];

    var now = new Date();
    var CUR_M = now.getMonth();
    var CUR_Y = now.getFullYear();

    /* design.md §Widget Header / §Measurement Setup: keep --dash-inline-size on
       :root equal to the dashboard container's current pixel width so the widget
       clamp resolves against the dashboard's visible width, not the viewport. A
       single document-level ResizeObserver serves every widget (matches VAS_269-280). */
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

    VAS.VAS_281_CategoryWiseSOWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas281-root">');
        var $shell, $svg, $ctr, $legend, $monthSel, $yearSel;
        var $mask, $modal, $mHead, $mTitle, $mSub, $mBack, $mBody, $mFoot;

        var SELF_ENDPOINT = 'VAS_281_CategoryWiseSOWidget/';
        // VAS163 2026-11-25: Sr 268 the document number opens the Sales Order record (as VAS_288).
        var ZOOM_WINDOW_NAME = 'VAS_SalesOrder';
        var zoomWindowId = 0;

        var mixState = 'loading'; // 'loading' | 'ready' | 'error'
        var segments = [];        // combined top-4+Other segments from the server
        var currency = { iso: '', symbol: '', precision: null }; // VAS163: base currency from GetCategoryMix
        var totalValue = 0;

        var docState = null;      // { categoryIds, categoryName, percent, summary, docs:{page,size,total,rows} }
        var lineState = null;     // { order, lines, page, size, tableId }
        var cfgStack = [];
        var currentCfg = null;

        var translatedTexts = null;   // message-key -> translated text (see loadMessages)

        // Every message key used by this widget, translated in ONE call.
        function loadMessages() {
            var elements = [
                'VAS_281_Title', 'VAS_281_Subtitle', 'VAS_281_TotalCaption', 'VAS_281_ZeroState', 'VAS_281_ErrorState',
                'VAS_281_SubtitlePrefix', 'VAS_281_OfSoValueSuffix', 'VAS_281_StatCategoryValue', 'VAS_281_StatShare',
                'VAS_281_StatSos', 'VAS_281_StatCustomers', 'VAS_281_SectionHeading', 'VAS_281_ColSoNo', 'VAS_281_SoDate',
                'VAS_281_Customer', 'VAS_281_ColWarehouse', 'VAS_281_Representative', 'VAS_281_ColValue',
                'VAS_281_ColDelivery', 'VAS_281_ColStatus', 'VAS_281_Back', 'VAS_281_Close', 'VAS_281_DatePromised',
                'VAS_281_SoValue', 'VAS_281_ShipFrom', 'VAS_281_DeliveryMode', 'VAS_281_DocumentStatus',
                'VAS_281_DeliveryStatus', 'VAS_281_SalesOrderLines', 'VAS_281_ColLine', 'VAS_281_ColProduct',
                'VAS_281_ColAttribute', 'VAS_281_ColUom', 'VAS_281_ColOrdered', 'VAS_281_ColDelivered', 'VAS_281_ColPending',
                'VAS_281_ColInStock', 'VAS_281_ColRate', 'VAS_281_ColAmount', 'VAS_281_ColLineStatus',
                'VAS_281_DeliveryFull', 'VAS_281_LinePartial', 'VAS_281_LineInProcess', 'VAS_281_SalesOrderPrefix',
                'VAS_281_LinesSuffix', 'VAS_281_QtyOrderedSuffix', 'VAS_281_QtyShortSuffix', 'VAS_281_PrevPage',
                'VAS_281_NextPage', 'VAS_281_Of', 'VAS_281_Showing', 'VAS_281_LoadError', 'VAS_281_Month', 'VAS_281_Year',
                'VAS_281_StatLines'
            ];
            try { translatedTexts = VIS.Msg.translate(VIS.Env.getCtx(), elements, true) || {}; }
            catch (e) { translatedTexts = {}; }
        }

        function label(key, fallback) {
            if (translatedTexts === null) { loadMessages(); }
            var text = translatedTexts[key];
            if (text === undefined || text === null || typeof text !== 'string' || text === '' || text === key || text.charAt(0) === '[') {
                return fallback;
            }
            return text;
        }

        // VAS163 2026-12-01: ' data-msgkey="..."' for the message key(s) an element shows ('' when none).
        function mk(keys) {
            return keys ? ' data-msgkey="' + keys + '"' : '';
        }

        // VAS163 2026-12-01: message key of a delivery status code (same mapping as the server).
        function deliveryKey(code) {
            if (code === 'FULL') { return 'VAS_281_DeliveryFull'; }
            if (code === 'PARTIAL') { return 'VAS_281_DeliveryPartial'; }
            return 'VAS_281_DeliveryPending';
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
            if (hasLines && allDelivered) { return 'VAS_281_DeliveryFull'; }
            if (anyDelivered) { return 'VAS_281_DeliveryPartial'; }
            return 'VAS_281_DeliveryPending';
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

        // List rows show the full amount (not a mix of "₹ 1.37 L" and "₹ 42,240") so values in one list compare at a glance.
        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatINRFull(value) {
            return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // Base (accounting-schema) currency sent by the server with the category-mix payload.
        function applyCurrency(data) {
            if (!data) { return; }
            currency.iso = data.CurrencyIso || '';
            currency.symbol = data.CurrencySymbol || '';
            currency.precision = (typeof data.CurrencyPrecision === 'number') ? data.CurrencyPrecision : null;
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // Compact amount in the base currency (shared helper picks Cr/L/K or K/M/B by ISO).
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

        // VAS163 2026-11-12: formatPercent was called but never defined (ReferenceError) - locale percent.
        function formatPercent(value) {
            if (value === null || value === undefined) { return '—'; }
            var num = Number(value);
            // VAS163 2026-11-25: Sr 289 percentage always with 1 decimal (browser culture), never rounded off.
            // VAS163 2026-11-30: Sr 311 percentage with 2 decimals (was 1)
            try { return (num / 100).toLocaleString(window.navigator.language, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
            catch (e) { return num.toFixed(2) + '%'; }
        }

        // VAS163 2026-11-25: Sr 272 quantity in the browser culture with its UOM's precision
        // (C_UOM.StdPrecision from the server) - as VAS_288 formatQty.
        function formatQty(value, precision) {
            var p = Math.max(0, Math.min(10, Number(precision) || 0));
            try { return Number(value || 0).toLocaleString(window.navigator.language, { minimumFractionDigits: 0, maximumFractionDigits: p }); }
            catch (e) { return String(Number(value || 0)); }
        }

        // VAS163 2026-11-12: formatMoneyFull was called but never defined (ReferenceError) - full base-currency amount.
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatMoneyFull(value) {
            return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatNum(value) {
            return Math.round(Number(value || 0)).toLocaleString(window.navigator.language);
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // Amounts in the given currency and precision.
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatMoney(value, symbol, precision, iso) {
            if (symbol === undefined && iso === undefined) { return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol }); } // no currency passed -> base currency
            return VAS.formatAmountByBrowser(Number(value || 0), iso || '', precision, { symbol: symbol || '' });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // yyyy-MM-dd parsed by parts (local date, no UTC shift).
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
        function formatDateShort(iso) {
            var d = parseIso(iso);
            if (!d) { return ''; }
            return d.toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' }); // VAS163 2026-11-20: Sr 244 dates show the year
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
            return '<span class="vas281-cell' + (align === 'right' ? ' right' : '') + ' ' + cls + '" title="' + escapeHtml(value) + '">' + escapeHtml(value) + '</span>';
        }

        // VAS163 2026-12-01: lk / vk = message key of the caption / value (data-msgkey).
        function statTile(l, v, lk, vk) {
            return '<div class="vas281-mstat"><div class="l"' + mk(lk) + '>' + escapeHtml(l) + '</div><div class="v"' + mk(vk) + ' title="' + escapeHtml(v) + '">' + escapeHtml(v) + '</div></div>';
        }

        /* ============================================================
         * Widget shell: header (title/subtitle + Month/Year filter) + donut/legend
         * ============================================================ */
        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function fillMonthSelect($sel) {
            // VAS163 2026-11-13: MONTHS was removed on 10-Nov (00d4f056) but this loop still used it -> 'MONTHS is not defined'
            // and the widget never rendered. The names come from the browser culture below; only the 12 steps are needed.
            $sel.html([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (m, i) {
                m = new Date(2000, i, 1).toLocaleDateString(window.navigator.language, { month: 'short' });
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
            $shell = $('<div class="vas281-shell"></div>');

            var $head = $('<div class="vas281-head"></div>');
            var $htxt = $('<div class="vas281-head-txt"></div>');
            $htxt.append('<p class="vas281-title" data-msgkey="VAS_281_Title">' + escapeHtml(label('VAS_281_Title', 'Category Wise SO')) + '</p>');
            $htxt.append('<p class="vas281-sub" data-msgkey="VAS_281_Subtitle">' + escapeHtml(label('VAS_281_Subtitle', 'Share of SO value')) + '</p>');

            var $filter = $('<div class="vas281-mfilter"></div>');
            $monthSel = $('<select class="vas281-msel" data-msgkey="VAS_281_Month" aria-label="' + escapeHtml(label('VAS_281_Month', 'Month')) + '"></select>');
            $yearSel = $('<select class="vas281-msel" data-msgkey="VAS_281_Year" aria-label="' + escapeHtml(label('VAS_281_Year', 'Year')) + '"></select>');
            fillMonthSelect($monthSel);
            fillYearSelect($yearSel);
            $filter.append($monthSel, $yearSel);

            $head.append($htxt, $filter);

            var $catwrap = $('<div class="vas281-catwrap"></div>');
            var $donut = $('<div class="vas281-donut"></div>');
            $svg = $('<svg viewBox="0 0 42 42" width="100%" height="100%" style="transform:rotate(-90deg)"></svg>');
            $ctr = $('<div class="vas281-ctr"></div>');
            $donut.append($svg, $ctr);
            $legend = $('<div class="vas281-catlegend"></div>');
            $catwrap.append($donut, $legend);

            $shell.append($head, $catwrap);
            $root.append($shell);

            $monthSel.on('click', function (event) { event.stopPropagation(); });
            $yearSel.on('click', function (event) { event.stopPropagation(); });
            $monthSel.on('change', function () { loadCategoryMix(); });
            $yearSel.on('change', function () { loadCategoryMix(); });

            $svg.on('mouseover', function (event) {
                var seg = event.target.closest ? event.target.closest('[data-idx]') : null;
                if (seg) { hoverSegment(Number(seg.getAttribute('data-idx'))); }
            });
            $svg.on('mouseout', resetCenter);
            $svg.on('click', function (event) {
                var seg = event.target.closest ? event.target.closest('[data-idx]') : null;
                if (seg) { openCategoryModal(Number(seg.getAttribute('data-idx'))); }
            });

            $legend.on('mouseover', function (event) {
                var row = event.target.closest ? event.target.closest('[data-idx]') : null;
                if (row) { hoverSegment(Number(row.getAttribute('data-idx'))); }
            });
            $legend.on('mouseout', resetCenter);
            $legend.on('click', function (event) {
                var row = event.target.closest ? event.target.closest('[data-idx]') : null;
                if (row) { openCategoryModal(Number(row.getAttribute('data-idx'))); }
            });
        }

        function resetCenter() {
            if (mixState === 'loading') { $ctr.html(''); return; }
            if (mixState === 'error') {
                $ctr.html('<span data-msgkey="VAS_281_ErrorState">' + escapeHtml(label('VAS_281_ErrorState', 'Mix unavailable')) + '</span>');
                VASSONet.retry($root, $self);
                return;
            }
            if (totalValue <= 0) {
                setCenter(formatINR(0), label('VAS_281_ZeroState', 'No orders booked'), formatMoneyFull(0), 'VAS_281_ZeroState');
                return;
            }
            setCenter(formatINR(totalValue) /* VAS163 2026-11-12: compact donut total */, label('VAS_281_TotalCaption', 'Total SO value'), formatMoneyFull(totalValue), 'VAS_281_TotalCaption');
        }

        function hoverSegment(idx) {
            var seg = segments[idx];
            if (!seg) { return; }
            setCenter(formatPercent(seg.Percent), seg.CategoryName, seg.CategoryName + ' — ' + formatPercent(seg.Percent) + ' · ' + formatMoneyFull(seg.Value), seg.IsOther ? 'VAS_281_OtherCategory' : '');
        }

        // VAS163 2026-11-25: Sr 288 the centre value always fits inside the chart's hole: the label is
        // written with a tooltip (full amount) and its font is stepped down until the text fits the
        // available width (CSS keeps the centre box inside the hole).
        // VAS163 2026-12-01: captionKey = message key of the caption (data-msgkey on the caption and,
        // for the hovered "Other" segment, on the value whose tooltip names it).
        function setCenter(value, caption, tip, captionKey) {
            $ctr.html('<b' + (captionKey === 'VAS_281_OtherCategory' ? mk(captionKey) : '') + ' title="' + escapeHtml(tip || value) + '">' + escapeHtml(value) + '</b><span' + mk(captionKey) + ' title="' + escapeHtml(caption) + '">' + escapeHtml(caption) + '</span>');
            fitCenterText();
        }

        function fitCenterText() {
            var b = $ctr && $ctr.find('b')[0];
            if (!b) { return; }
            b.style.fontSize = '';
            if (!b.clientWidth) { return; } // not laid out yet (hidden) - refitted on resize / next render
            var size = 1.25, guard = 0;
            while (b.scrollWidth > b.clientWidth + 0.5 && size > 0.55 && guard < 30) {
                size = Math.round((size - 0.05) * 100) / 100;
                b.style.fontSize = size + 'em';
                guard++;
            }
        }

        function loadCategoryMix() {
            mixState = 'loading';
            renderMix();

            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetCategoryMix',
                type: 'GET', dataType: 'json', cache: false,
                data: { month: selectedMonth(), year: selectedYear() },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error || !parsed.Categories) { mixState = 'error'; segments = []; totalValue = 0; }
                    else { mixState = 'ready'; segments = parsed.Categories; totalValue = Number(parsed.TotalValue || 0); applyCurrency(parsed); }
                    renderMix();
                },
                error: function () {
                    mixState = 'error'; segments = []; totalValue = 0;
                    renderMix();
                }
            });
        }

        function skeletonLegend() {
            var rows = '';
            for (var i = 0; i < 4; i++) {
                rows += '<div class="vas281-skel-row"><span class="vas281-skel-dot"></span><span class="vas281-skel-bar"></span></div>';
            }
            return rows;
        }

        function backgroundRingSvg() {
            return '<circle cx="21" cy="21" r="15.9" fill="none" stroke="#EEF3F8" stroke-width="8"/>';
        }

        function renderMix() {
            if (mixState === 'loading') {
                $svg.html(backgroundRingSvg());
                $legend.html(skeletonLegend());
                resetCenter();
                return;
            }
            if (mixState === 'error') {
                $svg.html(backgroundRingSvg());
                $legend.html('');
                resetCenter();
                return;
            }
            if (totalValue <= 0 || segments.length === 0) {
                $svg.html(backgroundRingSvg());
                $legend.html('<div class="vas281-empty" data-msgkey="VAS_281_ZeroState">' + escapeHtml(label('VAS_281_ZeroState', 'No orders booked')) + '</div>');
                resetCenter();
                return;
            }

            // Ring math per design.md §Donut: r=15.9, stroke-width=8 makes the
            // circumference ~100 units, so a segment's stroke-dasharray is its
            // percent directly - "<pct-0.8> <100-pct+0.8>" leaves a small gap
            // between segments; stroke-dashoffset walks the cumulative percent so
            // segments chain around the ring without overlapping.
            // VAS163 2026-11-25: Sr 266 each slice is drawn from the category's exact share of the total
            // SO value (Value / total of the drawn values) on the ring's true circumference (2*PI*r), not
            // from the rounded legend percent: a 0 % share used to give a negative dash (the browser then
            // drew a full ring over the others) and the rounding residue enlarged the largest slice.
            // The gap between slices is never more than a third of a slice, so small slices stay visible.
            var RING = 2 * Math.PI * 15.9;
            var drawTotal = segments.reduce(function (sum, seg) { return sum + Math.max(0, Number(seg.Value) || 0); }, 0);
            var drawn = segments.filter(function (seg) { return (Number(seg.Value) || 0) > 0; }).length;
            var svgHtml = backgroundRingSvg();
            var cumulative = 0;
            segments.forEach(function (seg, i) {
                var color = SEGMENT_COLORS[i % SEGMENT_COLORS.length];
                var value = Math.max(0, Number(seg.Value) || 0);
                if (drawTotal <= 0 || value <= 0) { return; }
                var len = RING * value / drawTotal;
                var gap = drawn > 1 ? Math.min(0.8, len / 3) : 0;
                svgHtml += '<circle class="vas281-seg" data-idx="' + i + '" cx="21" cy="21" r="15.9" fill="none" stroke="' + color + '" stroke-width="8" ' +
                    'stroke-dasharray="' + (len - gap).toFixed(4) + ' ' + (RING - len + gap).toFixed(4) + '" stroke-dashoffset="' + (-cumulative).toFixed(4) + '">' +
                    '<title' + mk(seg.IsOther ? 'VAS_281_OtherCategory' : '') + '>' + escapeHtml(seg.CategoryName) + ' — ' + escapeHtml(formatPercent(seg.Percent)) + '</title></circle>';
                cumulative += len;
            });
            $svg.html(svgHtml);

            $legend.html(segments.map(function (seg, i) {
                var color = SEGMENT_COLORS[i % SEGMENT_COLORS.length];
                return '<button type="button" class="vas281-catrow" data-idx="' + i + '">' +
                    '<span class="vas281-dot" style="background:' + color + '"></span>' +
                    '<span class="vas281-cn"' + mk(seg.IsOther ? 'VAS_281_OtherCategory' : '') + ' title="' + escapeHtml(seg.CategoryName) + '">' + escapeHtml(seg.CategoryName) + '</span>' +
                    '<span class="vas281-camt" title="' + escapeHtml(formatMoneyFull(seg.Value)) + '">' + escapeHtml(formatMoneyFull(seg.Value)) + '</span>' +
                    '<span class="vas281-cp">' + escapeHtml(formatPercent(seg.Percent)) + '</span></button>';
            }).join(''));

            resetCenter();
        }

        /* ============================================================
         * Modal shell - lives on <body>, not inside $root, so the widget
         * cell's own overflow cannot clip it. Every screen is a
         * { title, subtitle, size, render } config; showScreen() pushes the
         * outgoing config onto cfgStack and paints the new one; backModal()
         * pops and re-renders the popped config from its own live state
         * (docState / lineState) - never a frozen HTML snapshot.
         * ============================================================ */
        function createModal() {
            $mask = $('<div class="vas281-mask" role="dialog" aria-modal="true"></div>');
            $modal = $('<div class="vas281-modal"></div>');
            $mHead = $('<div class="vas281-mhead"></div>');
            var $htxt = $('<div class="vas281-htxt"></div>');
            $mBack = $('<button type="button" class="vas281-xbtn" data-msgkey="VAS_281_Back" aria-label="' + escapeHtml(label('VAS_281_Back', 'Back')) + '" hidden>' + icon('back') + '</button>');
            var $titleWrap = $('<div></div>');
            $mTitle = $('<h2></h2>');
            $mSub = $('<div class="vas281-msub"></div>');
            $titleWrap.append($mTitle, $mSub);
            $htxt.append($mBack, $titleWrap);
            var $closeBtn = $('<button type="button" class="vas281-xbtn" data-msgkey="VAS_281_Close" aria-label="' + escapeHtml(label('VAS_281_Close', 'Close')) + '">' + icon('close') + '</button>');
            $mHead.append($htxt, $closeBtn);

            $mBody = $('<div class="vas281-mbody"></div>');
            $mFoot = $('<div class="vas281-mfoot"></div>');

            $modal.append($mHead, $mBody, $mFoot);
            $mask.append($modal);
            $('body').append($mask);

            $closeBtn.on('click', closeModal);
            $mBack.on('click', backModal);
            $mBody.on('click', function (event) {
                var pageBtn = event.target.closest ? event.target.closest('[data-dir]') : null;
                if (pageBtn) { turnPage(pageBtn.getAttribute('data-table'), Number(pageBtn.getAttribute('data-dir'))); return; }
                var soBtn = event.target.closest ? event.target.closest('[data-so]') : null;
                // VAS163 2026-11-25: Sr 268 the document number navigates to the record on the Sales Order screen (as VAS_282 / VAS_288).
                if (soBtn) { openRecordInWindow(Number(soBtn.getAttribute('data-so'))); return; }
                var linesBtn = event.target.closest ? event.target.closest('[data-lines]') : null;
                if (linesBtn) { openLinesModal(Number(linesBtn.getAttribute('data-lines'))); return; }
            });
        }

        function bindDocumentLevelEvents() {
            var ns = '.vas281-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');

            $(window).on('resize' + ns, function () {
                fitCenterText(); // VAS163 2026-11-25: Sr 288 refit the centre value to the new chart size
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
            docState = null;
            lineState = null;
        }

        function showLoading(title, titleKey) {
            $mBack.prop('hidden', !cfgStack.length);
            $mTitle.text(title || '').attr('data-msgkey', titleKey || null);
            $mSub.text('').attr('data-msgkey', null);
            $mBody.html('<div class="vas281-mstate">…</div>');
            $mFoot.html('');
            $mask.addClass('is-open');
        }

        function showLoadError() {
            $mBody.html('<div class="vas281-mstate" data-msgkey="VAS_281_LoadError">' + escapeHtml(label('VAS_281_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
        }

        /* ============================================================
         * Category drill-down (top-level modal opened from a segment/legend click)
         * ============================================================ */
        function openCategoryModal(idx) {
            var seg = segments[idx];
            if (!seg) { return; }

            showLoading(seg.CategoryName, seg.IsOther ? 'VAS_281_OtherCategory' : '');

            var categoryIds = seg.CategoryIds.join(',');
            fetchCategoryOrders(categoryIds, 0, MAX_ROWS_PER_PAGE, function (ok, summary, total, rows) {
                if (!ok) { showLoadError(); return; }
                docState = { categoryIds: categoryIds, categoryName: seg.CategoryName, categoryKey: seg.IsOther ? 'VAS_281_OtherCategory' : '', percent: seg.Percent, summary: summary, docs: { page: 0, size: MAX_ROWS_PER_PAGE, total: total, rows: rows } };
                showScreen(buildCategoryCfg(seg), false);
            });
        }

        function buildCategoryCfg(seg) {
            return {
                title: seg.CategoryName,
                titleKey: seg.IsOther ? 'VAS_281_OtherCategory' : '',
                subtitleKey: 'VAS_281_SubtitlePrefix, VAS_281_OfSoValueSuffix',
                subtitle: label('VAS_281_SubtitlePrefix', 'Category sales orders') + ' · ' + periodLabel() + ' · ' + formatPercent(seg.Percent) + ' ' + label('VAS_281_OfSoValueSuffix', 'of SO value'),
                size: '',
                render: renderCategoryBody
            };
        }

        function fetchCategoryOrders(categoryIds, page, size, cb) {
            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetCategoryOrders',
                type: 'GET', dataType: 'json', cache: false,
                data: { categoryIds: categoryIds, month: selectedMonth(), year: selectedYear(), page: page, size: size },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error) { cb(false); return; }
                    cb(true, parsed.Summary, Number(parsed.Total || 0), (parsed.Rows || []).map(normalizeOrderRow));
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
                WarehouseName: row.WarehouseName || '',
                RepresentativeName: row.RepresentativeName || '',
                OrderValue: Number(row.OrderValue) || 0,
                // VAS163 2026-11-11: Row 93 - document (price list) currency of the Value column.
                CurrencySymbol: row.CurrencySymbol || '',
                CurrencyIso: row.CurrencyIso || '',
                CurrencyPrecision: (typeof row.CurrencyPrecision === 'number') ? row.CurrencyPrecision : 2,
                DocumentStatus: row.DocumentStatus || '',
                DeliveryStatus: row.DeliveryStatus || '',
                DeliveryStatusCode: row.DeliveryStatusCode || 'PENDING'
            };
        }

        function deliveryChipClass(code) {
            if (code === 'FULL') { return 'vas281-chip-ok'; }
            if (code === 'PARTIAL') { return 'vas281-chip-warn'; }
            return 'vas281-chip-neutral';
        }

        function renderCategoryBody() {
            var summary = docState.summary;
            var statsHtml = '<div class="vas281-mstats">' +
                statTile(label('VAS_281_StatCategoryValue', 'Category value'), formatMoney(summary.Value), 'VAS_281_StatCategoryValue') +
                statTile(label('VAS_281_StatShare', 'Share'), formatPercent(summary.Percent), 'VAS_281_StatShare') +
                statTile(label('VAS_281_StatSos', 'SOs'), formatNum(summary.OrderCount), 'VAS_281_StatSos') +
                statTile(label('VAS_281_StatCustomers', 'Customers'), formatNum(summary.CustomerCount), 'VAS_281_StatCustomers') +
            '</div>';

            var secHtml = '<div class="vas281-msec" data-msgkey="VAS_281_SectionHeading">' + escapeHtml(label('VAS_281_SectionHeading', 'Sales orders in this category')) + '</div>';

            if (docState.docs.total <= 0) {
                $mBody.html(statsHtml + secHtml + '<div class="vas281-mstate" data-msgkey="VAS_281_LoadError">' + escapeHtml(label('VAS_281_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
            } else {
                $mBody.html(statsHtml + secHtml + '<div class="vas281-mtwrap"><div class="vas281-mtbl" id="vas281-docstbl"></div></div>');
                drawDocumentsTable();
            }

            $mFoot.html('<span class="vas281-foot-note"></span><span><button type="button" class="vas281-btn" id="vas281-mclose" data-msgkey="VAS_281_Close">' + escapeHtml(label('VAS_281_Close', 'Close')) + '</button></span>');
            $mFoot.find('#vas281-mclose').on('click', closeModal);
        }

        var DOC_COLS = [
            { key: 'icon', label: '', w: .32 },
            { key: 'so', label: label('VAS_281_ColSoNo', 'SO No'), mk: 'VAS_281_ColSoNo', w: 1.2 },
            { key: 'date', label: label('VAS_281_SoDate', 'SO date'), mk: 'VAS_281_SoDate', w: 1 },
            { key: 'customer', label: label('VAS_281_Customer', 'Customer'), mk: 'VAS_281_Customer', w: 1.7 },
            { key: 'wh', label: label('VAS_281_ColWarehouse', 'Warehouse'), mk: 'VAS_281_ColWarehouse', w: 1.2 },
            { key: 'rep', label: label('VAS_281_Representative', 'Representative'), mk: 'VAS_281_Representative', w: 1.2 },
            { key: 'value', label: label('VAS_281_ColValue', 'Value'), mk: 'VAS_281_ColValue', w: .9, align: 'right' },
            { key: 'delivery', label: label('VAS_281_ColDelivery', 'Delivery'), mk: 'VAS_281_ColDelivery', w: 1.05 },
            { key: 'status', label: label('VAS_281_ColStatus', 'Status'), mk: 'VAS_281_ColStatus', w: 1.1 }
        ];

        function drawDocumentsTable() {
            var el = ($mask ? $mask.find('#vas281-docstbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el || !docState) { return; }
            var docs = docState.docs;
            var tpl = DOC_COLS.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(docs.total / docs.size));

            var head = '<div class="vas281-mrow vas281-mhead-row" style="grid-template-columns:' + tpl + '">' +
                DOC_COLS.map(function (c) { return '<span class="vas281-cell' + (c.align === 'right' ? ' right' : '') + '"' + mk(c.mk) + ' title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = docs.rows.map(function (row) {
                var cells = [
                    '<span class="vas281-cell center"><button type="button" class="vas281-iconbtn" data-lines="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + icon('lines') + '</button></span>',
                    '<span class="vas281-cell"><button type="button" class="vas281-lnk" data-so="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + escapeHtml(row.SalesOrderNumber) + '</button></span>',
                    cellHtml(formatDateFull(row.SalesOrderDate), 'vas281-c-std'),
                    cellHtml(row.CustomerName, 'vas281-c-prim'),
                    cellHtml(row.WarehouseName || '—', 'vas281-c-std'),
                    cellHtml(row.RepresentativeName || '—', 'vas281-c-std'),
                    // VAS163 2026-11-11: Row 93 - Value in the order's own (price list) currency.
                    cellHtml(formatDocAmount(row.OrderValue, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), 'vas281-c-emph', 'right'),
                    '<span class="vas281-cell"' + mk(deliveryKey(row.DeliveryStatusCode)) + ' title="' + escapeHtml(row.DeliveryStatus) + '"><span class="vas281-chip ' + deliveryChipClass(row.DeliveryStatusCode) + '"' + mk(deliveryKey(row.DeliveryStatusCode)) + '>' + escapeHtml(row.DeliveryStatus) + '</span></span>',
                    '<span class="vas281-cell" title="' + escapeHtml(row.DocumentStatus) + '"><span class="vas281-chip vas281-chip-ok">' + escapeHtml(row.DocumentStatus) + '</span></span>'
                ];
                return '<div class="vas281-mrow" style="grid-template-columns:' + tpl + '">' + cells.join('') + '</div>';
            }).join('');

            var start = docs.page * docs.size;
            var showingLabel = label('VAS_281_Showing', 'Showing') + ' ' + formatNum(docs.total ? (start + 1) : 0) + '–' + formatNum(start + docs.rows.length) + ' ' + label('VAS_281_Of', 'of') + ' ' + formatNum(docs.total) + ' · ' + docState.categoryName;

            var foot = '<div class="vas281-mtfoot"><span class="vas281-helper"' + mk('VAS_281_Showing, VAS_281_Of' + (docState.categoryKey ? ', ' + docState.categoryKey : '')) + '>' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas281-pager">' +
                        '<button type="button" class="vas281-pbtn" data-table="docs" data-dir="-1"' + (docs.page === 0 ? ' disabled' : '') + ' data-msgkey="VAS_281_PrevPage" aria-label="' + escapeHtml(label('VAS_281_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas281-ptxt" data-msgkey="VAS_281_Of">' + formatNum(docs.page + 1) + ' ' + escapeHtml(label('VAS_281_Of', 'of')) + ' ' + formatNum(pages) + '</span>' +
                        '<button type="button" class="vas281-pbtn" data-table="docs" data-dir="1"' + (docs.page >= pages - 1 ? ' disabled' : '') + ' data-msgkey="VAS_281_NextPage" aria-label="' + escapeHtml(label('VAS_281_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas281-mbody-rows">' + body + '</div>' + foot;
        }

        function turnPage(table, dir) {
            if (table === 'docs' && docState) {
                var docs = docState.docs;
                var pages = Math.max(1, Math.ceil(docs.total / docs.size));
                var next = Math.min(pages - 1, Math.max(0, docs.page + dir));
                if (next === docs.page) { return; }
                fetchCategoryOrders(docState.categoryIds, next, docs.size, function (ok, summary, total, rows) {
                    if (!ok) { return; }
                    docs.page = next; docs.total = total; docs.rows = rows;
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
            if (line.QtyDelivered >= line.QtyOrdered && line.QtyOrdered > 0) { return { text: label('VAS_281_DeliveryFull', 'Fully delivered'), key: 'VAS_281_DeliveryFull', cls: 'vas281-chip-ok' }; }
            if (line.QtyDelivered > 0) { return { text: label('VAS_281_LinePartial', 'Partly delivered'), key: 'VAS_281_LinePartial', cls: 'vas281-chip-warn' }; }
            return { text: label('VAS_281_LineInProcess', 'In process'), key: 'VAS_281_LineInProcess', cls: 'vas281-chip-neutral' };
        }

        /* VAS163 2026-11-25: Sr 268 opens the Sales Order record - same navigation as VAS_288 / VAS_282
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
            showLoading((docState ? docState.categoryName : label('VAS_281_Title', 'Category Wise SO')) + '…', docState ? docState.categoryKey : 'VAS_281_Title');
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

        function soHeaderStats(order, lines) {
            return '<div class="vas281-mstats">' +
                statTile(label('VAS_281_Customer', 'Customer'), order.CustomerName, 'VAS_281_Customer') +
                statTile(label('VAS_281_SoDate', 'SO date'), formatDateFull(order.SalesOrderDate), 'VAS_281_SoDate') +
                statTile(label('VAS_281_DatePromised', 'Date promised'), formatDateFull(order.DatePromised), 'VAS_281_DatePromised') +
                statTile(label('VAS_281_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || ''), 'VAS_281_SoValue') +
                statTile(label('VAS_281_ShipFrom', 'Ship from'), order.WarehouseName, 'VAS_281_ShipFrom') +
                statTile(label('VAS_281_DeliveryMode', 'Delivery mode'), order.DeliveryMode, 'VAS_281_DeliveryMode') +
                statTile(label('VAS_281_DocumentStatus', 'Document status'), order.DocumentStatus, 'VAS_281_DocumentStatus') +
                statTile(label('VAS_281_DeliveryStatus', 'Delivery status'), order.DeliveryStatus, 'VAS_281_DeliveryStatus', orderDeliveryKey(lines)) +
            '</div>';
        }

        function renderRecordBody(order, lines) {
            var secHtml = '<div class="vas281-msec" data-msgkey="VAS_281_SalesOrderLines">' + escapeHtml(label('VAS_281_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(soHeaderStats(order, lines) + secHtml + '<div class="vas281-mtwrap"><div class="vas281-mtbl" id="vas281-linetbl-record"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas281-linetbl-record', showAttribute: lines.some(function (l) { return !!l.HasAttribute; }) }; // VAS163 2026-11-25: Sr 271
            drawLineTable('vas281-linetbl-record');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas281-mback').on('click', backModal);
            $mFoot.find('#vas281-mclose').on('click', closeModal);
        }

        // VAS163 2026-11-25: Sr 270 / 272 / 274 Item-type product lines only (charges / other types left
        // out); quantities are in each line's UOM (its precision), the shortage comes from the server (QtyShort).
        function itemQtyTotals(lines) {
            var t = { ordered: 0, pending: 0, short: 0, precision: 0 };
            lines.forEach(function (line) {
                if (!line.IsItem) { return; }
                t.ordered += Number(line.QtyOrdered) || 0;
                t.pending += Number(line.QtyPending) || 0;
                t.short += Number(line.QtyShort) || 0;
                t.precision = Math.max(t.precision, Number(line.UomPrecision) || 0);
            });
            return t;
        }

        function lineFootHtml(order, lines) {
            var t = itemQtyTotals(lines); // VAS163 2026-11-25: Sr 270 / 274
            var footNote = formatNum(lines.length) + ' ' + label('VAS_281_LinesSuffix', 'lines') +
                ' · ' + formatQty(t.ordered, t.precision) + ' ' + label('VAS_281_QtyOrderedSuffix', 'qty ordered') +
                ' · ' + order.DeliveryStatus +
                (t.short > 0 ? ' · ' + formatQty(t.short, t.precision) + ' ' + label('VAS_281_QtyShortSuffix', 'qty short of stock') : '');

            var footKeys = 'VAS_281_LinesSuffix, VAS_281_QtyOrderedSuffix, ' + orderDeliveryKey(lines) + (t.short > 0 ? ', VAS_281_QtyShortSuffix' : '');

            return '<span class="vas281-foot-note"' + mk(footKeys) + '>' + escapeHtml(footNote) + '</span>' +
                '<span><button type="button" class="vas281-btn" id="vas281-mback" data-msgkey="VAS_281_Back">' + escapeHtml(label('VAS_281_Back', 'Back')) + '</button> ' +
                '<button type="button" class="vas281-btn" id="vas281-mclose" data-msgkey="VAS_281_Close">' + escapeHtml(label('VAS_281_Close', 'Close')) + '</button></span>';
        }

        function openLinesModal(orderId) {
            showLoading(label('VAS_281_SalesOrderLines', 'Sales order lines') + '…', 'VAS_281_SalesOrderLines');
            fetchOrderDetail(orderId, function (detail) {
                if (!detail) { showLoadError(); return; }
                showScreen(buildLinesCfg(detail.order, detail.lines), true);
            });
        }

        function buildLinesCfg(order, lines) {
            return {
                title: label('VAS_281_SalesOrderLines', 'Sales order lines') + ' · ' + order.SalesOrderNumber,
                titleKey: 'VAS_281_SalesOrderLines',
                subtitleKey: order.DeliveryStatus ? orderDeliveryKey(lines) : '',
                subtitle: [order.CustomerName, formatDateShort(order.SalesOrderDate), order.DeliveryStatus].filter(function (p) { return p; }).join(' · '),
                size: '', // VAS163 2026-11-25: Sr 276 same pop-up size as the category list, so going back does not resize it (was 'md')
                render: function () { renderLinesBody(order, lines); }
            };
        }

        function renderLinesBody(order, lines) {
            // VAS163 2026-11-25: Sr 274 the Ordered / Pending cards count Item-type product lines only (line UOM).
            var t = itemQtyTotals(lines);

            var breadcrumb = '<div class="vas281-polink" data-msgkey="VAS_281_SalesOrderPrefix">' + escapeHtml(label('VAS_281_SalesOrderPrefix', 'Sales order')) +
                ' <button type="button" class="vas281-lnk" data-so="' + order.SalesOrderId + '">' + escapeHtml(order.SalesOrderNumber) + '</button>' +
                ' · ' + escapeHtml(formatDateFull(order.SalesOrderDate)) + ' · ' + escapeHtml(order.DocumentStatus) + '</div>';

            var stats = '<div class="vas281-mstats">' +
                statTile(label('VAS_281_StatLines', 'Lines'), formatNum(lines.length), 'VAS_281_StatLines') +
                statTile(label('VAS_281_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || ''), 'VAS_281_SoValue') +
                statTile(label('VAS_281_ColOrdered', 'Ordered'), formatQty(t.ordered, t.precision), 'VAS_281_ColOrdered') +
                statTile(label('VAS_281_ColPending', 'Pending'), formatQty(t.pending, t.precision), 'VAS_281_ColPending') +
            '</div>';

            var secHtml = '<div class="vas281-msec" data-msgkey="VAS_281_SalesOrderLines">' + escapeHtml(label('VAS_281_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(breadcrumb + stats + secHtml + '<div class="vas281-mtwrap"><div class="vas281-mtbl" id="vas281-linetbl-lines"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas281-linetbl-lines', showAttribute: lines.some(function (l) { return !!l.HasAttribute; }) }; // VAS163 2026-11-25: Sr 271
            drawLineTable('vas281-linetbl-lines');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas281-mback').on('click', backModal);
            $mFoot.find('#vas281-mclose').on('click', closeModal);
        }

        var LINE_COLS = [
            { key: 'no', label: label('VAS_281_ColLine', 'Line'), mk: 'VAS_281_ColLine', w: .35, align: 'right' },
            { key: 'product', label: label('VAS_281_ColProduct', 'Product'), mk: 'VAS_281_ColProduct', w: 1.5 },
            { key: 'attr', label: label('VAS_281_ColAttribute', 'Attribute'), mk: 'VAS_281_ColAttribute', w: 1.1 },
            { key: 'uom', label: label('VAS_281_ColUom', 'UoM'), mk: 'VAS_281_ColUom', w: .5 },
            { key: 'ordered', label: label('VAS_281_ColOrdered', 'Ordered'), mk: 'VAS_281_ColOrdered', w: .7, align: 'right' },
            { key: 'delivered', label: label('VAS_281_ColDelivered', 'Delivered'), mk: 'VAS_281_ColDelivered', w: .7, align: 'right' },
            { key: 'pending', label: label('VAS_281_ColPending', 'Pending'), mk: 'VAS_281_ColPending', w: .7, align: 'right' },
            { key: 'instock', label: label('VAS_281_ColInStock', 'In stock'), mk: 'VAS_281_ColInStock', w: .7, align: 'right' },
            { key: 'rate', label: label('VAS_281_ColRate', 'Rate'), mk: 'VAS_281_ColRate', w: .7, align: 'right' },
            { key: 'amount', label: label('VAS_281_ColAmount', 'Amount'), mk: 'VAS_281_ColAmount', w: .9, align: 'right' },
            { key: 'status', label: label('VAS_281_ColLineStatus', 'Line status'), mk: 'VAS_281_ColLineStatus', w: 1 }
        ];

        function drawLineTable(tableId) {
            var el = document.getElementById(tableId);
            if (!el || !lineState) { return; }

            // VAS163 2026-11-25: Sr 271 Attribute column only when some line of the order has one (as VAS_288).
            var cols = LINE_COLS.filter(function (c) { return lineState.showAttribute || c.key !== 'attr'; });
            var tpl = cols.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            if (lineState.page > pages - 1) { lineState.page = pages - 1; }
            var start = lineState.page * lineState.size;
            var slice = lineState.lines.slice(start, start + lineState.size);

            var head = '<div class="vas281-mrow vas281-mhead-row" style="grid-template-columns:' + tpl + '">' +
                cols.map(function (c) { return '<span class="vas281-cell' + (c.align === 'right' ? ' right' : '') + '"' + mk(c.mk) + ' title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = slice.map(function (line) {
                // VAS163 2026-11-25: Sr 269 / 270 / 272 / 273 (as VAS_288): charge lines show the charge name;
                // Ordered / Delivered / Pending / In stock / Line status only for Item-type products - other
                // lines show '—' in every quantity column and no status; quantities in the line UOM (its
                // precision); In stock in the base UOM, with the base UOM's name when it differs.
                var isItem = !!line.IsItem;
                var st = isItem ? lineStatus(line) : null;
                var stockText = formatQty(line.FreeStock, line.BaseUomPrecision);
                if (line.BaseUomName && line.BaseUomName !== line.UomName) { stockText += ' ' + line.BaseUomName; }
                var cells = [
                    cellHtml(String(line.LineNo), 'vas281-c-std', 'right'),
                    cellHtml(line.ProductName, 'vas281-c-prim'),
                    lineState.showAttribute ? cellHtml(line.HasAttribute && line.AttributeText ? line.AttributeText : '—', 'vas281-c-std') : '',
                    cellHtml(line.UomName, 'vas281-c-std'),
                    cellHtml(isItem ? formatQty(line.QtyOrdered, line.UomPrecision) : '—', 'vas281-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyDelivered, line.UomPrecision) : '—', 'vas281-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyPending, line.UomPrecision) : '—', 'vas281-c-prim', 'right'),
                    cellHtml(isItem ? stockText : '—', (isItem && Number(line.QtyShort) > 0 ? 'vas281-c-short' : 'vas281-c-ok'), 'right'),
                    cellHtml(formatMoney(line.Rate, lineState.order.CurrencySymbol || '', Math.max(2, (typeof lineState.order.CurrencyPrecision === 'number') ? lineState.order.CurrencyPrecision : 2), lineState.order.CurrencyIso || ''), 'vas281-c-std', 'right'),
                    cellHtml(formatMoney(line.Amount, lineState.order.CurrencySymbol || '', lineState.order.CurrencyPrecision, lineState.order.CurrencyIso || ''), 'vas281-c-emph', 'right')
                ].join('') + (st
                    ? '<span class="vas281-cell"><span class="vas281-chip ' + st.cls + '"' + mk(st.key) + ' title="' + escapeHtml(st.text) + '">' + escapeHtml(st.text) + '</span></span>'
                    : '<span class="vas281-cell"></span>');
                return '<div class="vas281-mrow" style="grid-template-columns:' + tpl + '">' + cells + '</div>';
            }).join('');

            var showingLabel = label('VAS_281_Showing', 'Showing') + ' ' + formatNum(lineState.lines.length ? (start + 1) : 0) + '–' + formatNum(start + slice.length) + ' ' + label('VAS_281_Of', 'of') + ' ' + formatNum(lineState.lines.length);

            var foot = '<div class="vas281-mtfoot"><span class="vas281-helper" data-msgkey="VAS_281_Showing, VAS_281_Of">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas281-pager">' +
                        '<button type="button" class="vas281-pbtn" data-table="lines" data-dir="-1"' + (lineState.page === 0 ? ' disabled' : '') + ' data-msgkey="VAS_281_PrevPage" aria-label="' + escapeHtml(label('VAS_281_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas281-ptxt" data-msgkey="VAS_281_Of">' + formatNum(lineState.page + 1) + ' ' + escapeHtml(label('VAS_281_Of', 'of')) + ' ' + formatNum(pages) + '</span>' +
                        '<button type="button" class="vas281-pbtn" data-table="lines" data-dir="1"' + (lineState.page >= pages - 1 ? ' disabled' : '') + ' data-msgkey="VAS_281_NextPage" aria-label="' + escapeHtml(label('VAS_281_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas281-mbody-rows">' + body + '</div>' + foot;
        }

        /* Sizes each visible table's rows-per-page to the space actually left in
           the modal body, so the body never grows an inner scrollbar. */
        function fitTable(id, currentSize, onResize) {
            var el = document.getElementById(id);
            if (!el) { return; }
            var avail = el.clientHeight;
            if (avail < 40) { return; }
            var head = el.querySelector('.vas281-mhead-row');
            var foot = el.querySelector('.vas281-mtfoot');
            var row = el.querySelector('.vas281-mbody-rows .vas281-mrow');
            if (!head || !row) { return; }
            var rowHeight = row.getBoundingClientRect().height || 30;
            var used = head.getBoundingClientRect().height + (foot ? foot.getBoundingClientRect().height + 8 : 0);
            var n = Math.floor((avail - used) / rowHeight);
            n = Math.max(MIN_ROWS_PER_PAGE, Math.min(MAX_ROWS_PER_PAGE, n));
            if (n !== currentSize) { onResize(n); }
        }

        function fitAllTables() {
            if (!$mask.hasClass('is-open')) { return; }

            if (docState) {
                fitTable('vas281-docstbl', docState.docs.size, function (n) {
                    var docs = docState.docs;
                    var newPages = Math.max(1, Math.ceil(docs.total / n));
                    var page = Math.min(docs.page, newPages - 1);
                    fetchCategoryOrders(docState.categoryIds, page, n, function (ok, summary, total, rows) {
                        if (!ok) { return; }
                        docs.page = page; docs.size = n; docs.total = total; docs.rows = rows;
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
            loadCategoryMix();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            var ns = '.vas281-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');
            $(document).off(ns);
            $(window).off(ns);
            if ($mask) { $mask.remove(); }
            $root.remove();
        };

        this.refreshWidget = function () { loadCategoryMix(); };
    };

    VAS.VAS_281_CategoryWiseSOWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_281_CategoryWiseSOWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_281_CategoryWiseSOWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_281_CategoryWiseSOWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_281_CategoryWiseSOWidget.prototype.dispose = function () {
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
