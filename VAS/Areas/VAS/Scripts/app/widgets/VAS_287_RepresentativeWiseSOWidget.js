/**
 * VAS_287 Representative Wise SO Widget (Sales Order dashboard, 3x2 ranked bar list)
 * Purpose - The ten sales representatives with the highest booked Sales Order value
 *           for a selected Month/Year, ranked descending, bar width relative to
 *           rank 1. Booked = active real Sales Order, IsSOTrx='Y', non-quotation,
 *           non-return, DocStatus 'CO' or 'CL'. Representative is the ORDER-LEVEL
 *           C_Order.SalesRep_ID (never the customer's account-owner rep) - someone
 *           who has since left the company still appears for the months they
 *           actually booked in, so the AD_User join carries no IsActive filter.
 *           Five rows visible per widget page; the widget fetches all ten rows once
 *           per period and pages between them client-side without refetching.
 *           Period change re-fetches the ranking and resets the widget page to 1.
 *
 * Design  - 20-representative-wise-so.html / .md: structurally IDENTICAL to VAS_278
 *           Top 10 Customers by design ("two ranked lists on the same dashboard must
 *           look the same") - glass 3x2 tile, header with title + subtitle + a
 *           Month/Year period filter (stopPropagation so it never also triggers a
 *           row's click handler), an `.hlist` of baseline-aligned name/value rows
 *           each with a bar `.track` tinted by row index (blue/teal/amber/lilac/rose
 *           cycling every 5 rows). The one difference: the value cell carries a
 *           compound string, value first then order count after a middle dot
 *           (e.g. `1,582,000 · 47`) - the count is deliberately unlabelled in the cell
 *           (the widget subtitle already establishes what these rows are) but fully
 *           labelled in the cell's `title` tooltip. Row click opens the
 *           representative's drill-down: a 4-card stat strip (SO value, SOs booked,
 *           Pending delivery, Avg cycle) and that representative's booked Sales
 *           Orders for the period in the standard column set, reusing the same
 *           shared record/lines child modals as every other widget on this
 *           dashboard. When the current role's access is org-restricted (not full
 *           access to all organizations), the footer helper note says so rather than
 *           presenting a permission-filtered ranking as a complete company ranking.
 *
 * Backend - VAS_287_RepresentativeWiseSOWidget/GetTopRepresentatives   (GET month,year -> ranked top 10 + access-scope flag)
 *           VAS_287_RepresentativeWiseSOWidget/GetRepresentativeSummary (GET repId,month,year -> 4-card stat strip)
 *           VAS_287_RepresentativeWiseSOWidget/GetRepresentativeOrders  (GET repId,month,year,page,size -> paginated documents)
 *           VAS_287_RepresentativeWiseSOWidget/GetSalesOrderDetail      (GET id -> order + lines)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                                                          | Message Key
 * ----+------------------------------------------------------------------------+--------------------------------
 *  1  | Representative Wise SO                                               | VAS_287_Title
 *  2  | SO value booked by sales representative                              | VAS_287_Subtitle
 *  3  | ranked by SO value                                                   | VAS_287_RankedBy
 *  4  | Showing your own performance                                        | VAS_287_RestrictedHelper
 *  5  | No orders booked in                                                  | VAS_287_ZeroStatePrefix
 *  6  | Ranking unavailable                                                  | VAS_287_ErrorState
 *  7  | Sales orders booked by this representative ·                        | VAS_287_SubtitlePrefix
 *  8  | SO value                                                             | VAS_287_StatOrderValue
 *  9  | SOs booked                                                           | VAS_287_StatOrderCount
 * 10  | Pending delivery                                                     | VAS_287_StatPendingDelivery
 * 11  | Avg cycle                                                            | VAS_287_StatAvgCycle
 * 12  | days                                                                 | VAS_287_DaysSuffix
 * 13  | Sales orders                                                         | VAS_287_SectionHeading
 * 14  | click a row to open the record                                       | VAS_287_ClickRowHint
 * 15  | SO No                                                                | VAS_287_ColSoNo
 * 16  | SO date                                                              | VAS_287_SoDate
 * 17  | Customer                                                             | VAS_287_Customer
 * 18  | Warehouse                                                            | VAS_287_ColWarehouse
 * 19  | Representative                                                       | VAS_287_Representative
 * 20  | Value                                                                | VAS_287_ColValue
 * 21  | Delivery                                                             | VAS_287_ColDelivery
 * 22  | Status                                                               | VAS_287_ColStatus
 * 23  | Back                                                                 | VAS_287_Back
 * 24  | Close                                                                | VAS_287_Close
 * 25  | Date promised                                                        | VAS_287_DatePromised
 * 26  | SO value                                                             | VAS_287_SoValue
 * 27  | Ship from                                                            | VAS_287_ShipFrom
 * 28  | Delivery mode                                                        | VAS_287_DeliveryMode
 * 29  | Document status                                                      | VAS_287_DocumentStatus
 * 30  | Delivery status                                                      | VAS_287_DeliveryStatus
 * 31  | Sales order lines                                                    | VAS_287_SalesOrderLines
 * 32  | Line                                                                 | VAS_287_ColLine
 * 33  | Product                                                              | VAS_287_ColProduct
 * 34  | Attribute                                                            | VAS_287_ColAttribute
 * 35  | UoM                                                                  | VAS_287_ColUom
 * 36  | Ordered                                                              | VAS_287_ColOrdered
 * 37  | Delivered                                                            | VAS_287_ColDelivered
 * 38  | Pending                                                              | VAS_287_ColPending
 * 39  | In stock                                                             | VAS_287_ColInStock
 * 40  | Rate                                                                 | VAS_287_ColRate
 * 41  | Amount                                                               | VAS_287_ColAmount
 * 42  | Line status                                                          | VAS_287_ColLineStatus
 * 43  | Fully delivered                                                      | VAS_287_DeliveryFull
 * 44  | Partial                                                              | VAS_287_DeliveryPartial
 * 45  | Pending                                                              | VAS_287_DeliveryPending
 * 46  | Partly delivered                                                     | VAS_287_LinePartial
 * 47  | In process                                                           | VAS_287_LineInProcess
 * 48  | Sales order                                                          | VAS_287_SalesOrderPrefix
 * 49  | lines                                                                | VAS_287_LinesSuffix
 * 50  | qty ordered                                                          | VAS_287_QtyOrderedSuffix
 * 51  | qty short of stock                                                   | VAS_287_QtyShortSuffix
 * 52  | Previous page                                                        | VAS_287_PrevPage
 * 53  | Next page                                                            | VAS_287_NextPage
 * 54  | of                                                                   | VAS_287_Of
 * 55  | Showing                                                              | VAS_287_Showing
 * 56  | Search is unavailable right now. Try again in a moment.              | VAS_287_LoadError
 * 57  | SOs                                                                   | VAS_287_SosSuffix
 * 58  | Month                                                                 | VAS_287_Month
 * 59  | Year                                                                  | VAS_287_Year
 * 60  | Lines                                                                 | VAS_287_StatLines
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
    // VAS163 2026-11-11: Row 125 - Sales Order window opened by the document number (as VAS_270/273).
    var ZOOM_WINDOW_NAME = 'VAS_SalesOrder';
    var WIDGET_PAGE_SIZE = 5;   // rows visible per widget page (client-side, no refetch)
    var TOP_COUNT = 10;
    var MIN_YEAR = 2024;
    var YEAR_SPAN = 3; // MIN_YEAR .. MIN_YEAR + YEAR_SPAN - 1, covers "current + 1"

    // 5-color cycle by row index, matching the reference bar palette (and VAS_278).
    var BAR_COLORS = ['#A9D2FF', '#A3E0D4', '#FFDCA1', '#CFC9F5', '#FFC7C7'];

    var now = new Date();
    var CUR_M = now.getMonth();
    var CUR_Y = now.getFullYear();

    /* Keep --dash-inline-size on :root equal to the dashboard container's current
       pixel width so the widget clamp resolves against the dashboard's visible
       width, not the viewport. A single document-level ResizeObserver serves every
       widget (matches VAS_269-286). */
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

    VAS.VAS_287_RepresentativeWiseSOWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas287-root">');
        var $shell, $list, $helper, $pageTxt, $prevBtn, $nextBtn, $monthSel, $yearSel;
        var $mask, $modal, $mHead, $mTitle, $mSub, $mBack, $mBody, $mFoot;

        var SELF_ENDPOINT = 'VAS_287_RepresentativeWiseSOWidget/';

        var rankState = 'loading'; // 'loading' | 'ready' | 'error'
        var currency = { iso: '', symbol: '', precision: null }; // VAS163: base currency from GetTopRepresentatives
        var reps = [];              // all 10 rows for the current period
        var isFullAccess = true;
        var widgetPage = 0;

        var repState = null;       // { repId, repName, summary, docs:{page,size,total,rows} }
        var lineState = null;      // { order, lines, page, size, tableId }
        var cfgStack = [];
        var currentCfg = null;
        var zoomWindowId = 0;      // VAS163 2026-11-11: Row 125 - resolved Sales Order window id

        // Translated texts, loaded once per widget instance (see loadMessages()).
        var translatedTexts = null;

        function loadMessages() {
            var elements = [
                'VAS_287_DaysSuffix', 'VAS_287_Title', 'VAS_287_Subtitle', 'VAS_287_Month', 'VAS_287_Year',
                'VAS_287_PrevPage', 'VAS_287_NextPage', 'VAS_287_ErrorState', 'VAS_287_ZeroStatePrefix',
                'VAS_287_SosSuffix', 'VAS_287_Showing', 'VAS_287_Of', 'VAS_287_RankedBy', 'VAS_287_RestrictedHelper',
                'VAS_287_Back', 'VAS_287_Close', 'VAS_287_LoadError', 'VAS_287_SubtitlePrefix',
                'VAS_287_StatOrderValue', 'VAS_287_StatOrderCount', 'VAS_287_StatPendingDelivery',
                'VAS_287_StatAvgCycle', 'VAS_287_SectionHeading', 'VAS_287_ColSoNo', 'VAS_287_SoDate',
                'VAS_287_Customer', 'VAS_287_ColWarehouse', 'VAS_287_Representative', 'VAS_287_ColValue',
                'VAS_287_ColDelivery', 'VAS_287_ColStatus', 'VAS_287_ClickRowHint', 'VAS_287_DeliveryFull',
                'VAS_287_LinePartial', 'VAS_287_LineInProcess', 'VAS_287_DatePromised', 'VAS_287_SoValue',
                'VAS_287_ShipFrom', 'VAS_287_DeliveryMode', 'VAS_287_DocumentStatus', 'VAS_287_DeliveryStatus',
                'VAS_287_SalesOrderLines', 'VAS_287_LinesSuffix', 'VAS_287_QtyOrderedSuffix', 'VAS_287_QtyShortSuffix',
                'VAS_287_SalesOrderPrefix', 'VAS_287_StatLines', 'VAS_287_ColOrdered', 'VAS_287_ColPending',
                'VAS_287_ColLine', 'VAS_287_ColProduct', 'VAS_287_ColAttribute', 'VAS_287_ColUom',
                'VAS_287_ColDelivered', 'VAS_287_ColInStock', 'VAS_287_ColRate', 'VAS_287_ColAmount',
                'VAS_287_ColLineStatus'
            ];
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

        /* Browser-culture formatting (window.navigator.language). */
        function fmtDate(d, opts) {
            try { return new Intl.DateTimeFormat(window.navigator.language, opts).format(d); } catch (e) { return ''; }
        }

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

        // List rows show the full amount (not a mix of "₹ 1.37 L" and "₹ 42,240") so values in one list compare at a glance.
        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatINRFull(value) {
            return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol });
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

        // VAS163 2026-11-12: formatAmount was called but never defined (ReferenceError) - compact base-currency amount.
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatAmount(value) {
            // VAS163 2026-11-23: same base-currency compact amount as formatINR() (browser culture).
            return formatINR(value);
        }

        // VAS163 2026-11-12: formatAmountFull was called but never defined (ReferenceError) - full base-currency amount.
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatAmountFull(value) {
            return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatNum(value) {
            return Math.round(Number(value || 0)).toLocaleString(window.navigator.language);
        }

        // VAS163 2026-11-11: row 132 - quantities in the line's UOM can be fractional (as VAS_278).
        function formatQty(value) {
            return Number(value || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 2 });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatMoney(value, symbol, precision, iso) {
            if (symbol === undefined && iso === undefined) { return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol }); } // no currency passed -> base currency
            return VAS.formatAmountByBrowser(Number(value || 0), iso || '', precision, { symbol: symbol || '' });
        }

        // VAS163 2026-11-11: Row 126 compact amount in a document's own currency (falls back to base) - as VAS_270.
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatDocAmount(value, iso, symbol, precision) {
            if (!iso) { return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol }); }
            return VAS.formatAmountByBrowser(Number(value || 0), iso, precision, { symbol: symbol });
        }

        function formatAvgCycle(value) {
            if (value === null || value === undefined) { return '—'; }
            return fmtNumber(value, 1, 1) + ' ' + label('VAS_287_DaysSuffix', 'days');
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
            return '<span class="vas287-cell' + (align === 'right' ? ' right' : '') + ' ' + cls + '" title="' + escapeHtml(value) + '">' + escapeHtml(value) + '</span>';
        }

        function statTile(l, v) {
            return '<div class="vas287-mstat"><div class="l">' + escapeHtml(l) + '</div><div class="v" title="' + escapeHtml(v) + '">' + escapeHtml(v) + '</div></div>';
        }

        /* ============================================================
         * Widget shell: header (title/subtitle + Month/Year filter) + bar list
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
            $shell = $('<div class="vas287-shell"></div>');

            var $head = $('<div class="vas287-head"></div>');
            var $htxt = $('<div class="vas287-head-txt"></div>');
            $htxt.append('<p class="vas287-title">' + escapeHtml(label('VAS_287_Title', 'Representative Wise SO')) + '</p>');
            $htxt.append('<p class="vas287-sub">' + escapeHtml(label('VAS_287_Subtitle', 'SO value booked by sales representative')) + '</p>');

            var $filter = $('<div class="vas287-mfilter"></div>');
            $monthSel = $('<select class="vas287-msel" aria-label="' + escapeHtml(label('VAS_287_Month', 'Month')) + '"></select>');
            $yearSel = $('<select class="vas287-msel" aria-label="' + escapeHtml(label('VAS_287_Year', 'Year')) + '"></select>');
            fillMonthSelect($monthSel);
            fillYearSelect($yearSel);
            $filter.append($monthSel, $yearSel);

            $head.append($htxt, $filter);

            $list = $('<div class="vas287-hlist"></div>');

            var $foot = $('<div class="vas287-wfoot"></div>');
            $helper = $('<span class="vas287-helper"></span>');
            var $pager = $('<div class="vas287-pager"></div>');
            $prevBtn = $('<button type="button" class="vas287-pbtn" aria-label="' + escapeHtml(label('VAS_287_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>');
            $pageTxt = $('<span class="vas287-ptxt"></span>');
            $nextBtn = $('<button type="button" class="vas287-pbtn" aria-label="' + escapeHtml(label('VAS_287_NextPage', 'Next page')) + '">' + icon('next') + '</button>');
            $pager.append($prevBtn, $pageTxt, $nextBtn);
            $foot.append($helper, $pager);

            $shell.append($head, $list, $foot);
            $root.append($shell);

            $monthSel.on('click', function (event) { event.stopPropagation(); });
            $yearSel.on('click', function (event) { event.stopPropagation(); });
            $monthSel.on('change', function () { loadTopRepresentatives(); });
            $yearSel.on('change', function () { loadTopRepresentatives(); });

            $prevBtn.on('click', function () { turnWidgetPage(-1); });
            $nextBtn.on('click', function () { turnWidgetPage(1); });

            $list.on('click', function (event) {
                var row = event.target.closest ? event.target.closest('[data-rid]') : null;
                if (row) { openRepresentativeModal(Number(row.getAttribute('data-rid')), row.getAttribute('data-rname')); }
            });
        }

        function loadTopRepresentatives() {
            rankState = 'loading';
            widgetPage = 0;
            renderList();

            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetTopRepresentatives',
                type: 'GET', dataType: 'json', cache: false,
                data: { month: selectedMonth(), year: selectedYear() },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error || !parsed.Reps) { rankState = 'error'; reps = []; }
                    else { rankState = 'ready'; applyCurrency(parsed); reps = parsed.Reps; isFullAccess = parsed.IsFullAccess !== false; }
                    renderList();
                },
                error: function () {
                    rankState = 'error'; reps = [];
                    renderList();
                }
            });
        }

        function skeletonHtml() {
            var rows = '';
            for (var i = 0; i < WIDGET_PAGE_SIZE; i++) {
                rows += '<div class="vas287-hrow vas287-skel-row">' +
                    '<span class="vas287-line"><span class="vas287-skel-nm"></span></span>' +
                    '<span class="vas287-track"><span class="vas287-fill"></span></span></div>';
            }
            return rows;
        }

        function renderList() {
            if (rankState === 'loading') {
                $list.html(skeletonHtml());
                $helper.text('');
                $pageTxt.text('');
                $prevBtn.prop('disabled', true);
                $nextBtn.prop('disabled', true);
                return;
            }
            if (rankState === 'error') {
                $list.html('<div class="vas287-empty">' + escapeHtml(label('VAS_287_ErrorState', 'Ranking unavailable')) + '</div>');
                VASSONet.retry($root, $self);
                $helper.text('');
                $pageTxt.text('');
                $prevBtn.prop('disabled', true);
                $nextBtn.prop('disabled', true);
                return;
            }
            if (reps.length <= 0) {
                $list.html('<div class="vas287-empty">' + escapeHtml(label('VAS_287_ZeroStatePrefix', 'No orders booked in') + ' ' + periodLabel()) + '</div>');
                $helper.text('');
                $pageTxt.text('');
                $prevBtn.prop('disabled', true);
                $nextBtn.prop('disabled', true);
                return;
            }

            var pages = Math.max(1, Math.ceil(reps.length / WIDGET_PAGE_SIZE));
            if (widgetPage > pages - 1) { widgetPage = pages - 1; }

            var topValue = reps.length ? Number(reps[0].OrderValue || 0) : 0;
            var start = widgetPage * WIDGET_PAGE_SIZE;
            var slice = reps.slice(start, start + WIDGET_PAGE_SIZE);

            // A full page of rows fills the cell edge-to-edge (space-between, per
            // design); a sparse/partial page stacks from the top instead of
            // stretching just 1-4 rows to the two extreme edges of the cell.
            $list.toggleClass('vas287-hlist-top', slice.length < WIDGET_PAGE_SIZE);

            $list.html(slice.map(function (r, i) {
                var pct = topValue > 0 ? Math.max(2, Math.round((Number(r.OrderValue || 0) / topValue) * 100)) : 0;
                var color = BAR_COLORS[(start + i) % BAR_COLORS.length];
                var compactValue = formatAmountFull(r.OrderValue) + ' · ' + formatNum(r.OrderCount);
                var fullValue = formatAmountFull(r.OrderValue) + ' · ' + formatNum(r.OrderCount) + ' ' + label('VAS_287_SosSuffix', 'SOs');
                return '<button type="button" class="vas287-hrow" data-rid="' + r.RepId + '" data-rname="' + escapeHtml(r.RepName) + '">' +
                    '<span class="vas287-line"><span class="vas287-nm" title="' + escapeHtml(r.RepName) + '">' + escapeHtml(r.RepName) + '</span>' +
                    '<span class="vas287-vl" title="' + escapeHtml(fullValue) + '">' + escapeHtml(compactValue) + '</span></span>' +
                    '<span class="vas287-track"><span class="vas287-fill" style="width:' + pct + '%;background:' + color + '"></span></span></button>';
            }).join(''));

            var helperText = label('VAS_287_Showing', 'Showing') + ' ' + (start + 1) + '–' + (start + slice.length) + ' ' + label('VAS_287_Of', 'of') + ' ' + reps.length + ' · ' + label('VAS_287_RankedBy', 'ranked by SO value');
            if (!isFullAccess) { helperText += ' · ' + label('VAS_287_RestrictedHelper', 'Showing your own performance'); }
            $helper.attr('title', helperText).text(helperText);
            $pageTxt.text((widgetPage + 1) + ' ' + label('VAS_287_Of', 'of') + ' ' + pages);
            $prevBtn.prop('disabled', widgetPage === 0);
            $nextBtn.prop('disabled', widgetPage >= pages - 1);
        }

        function turnWidgetPage(dir) {
            var pages = Math.max(1, Math.ceil(reps.length / WIDGET_PAGE_SIZE));
            var next = Math.min(pages - 1, Math.max(0, widgetPage + dir));
            if (next === widgetPage) { return; }
            widgetPage = next;
            renderList();
        }

        /* ============================================================
         * Modal shell - lives on <body>, not inside $root, so the widget
         * cell's own overflow cannot clip it. Every screen is a
         * { title, subtitle, size, render } config; showScreen() pushes the
         * outgoing config onto cfgStack and paints the new one; backModal()
         * pops and re-renders the popped config from its own live state
         * (repState / lineState) - never a frozen HTML snapshot.
         * ============================================================ */
        function createModal() {
            $mask = $('<div class="vas287-mask" role="dialog" aria-modal="true"></div>');
            $modal = $('<div class="vas287-modal"></div>');
            $mHead = $('<div class="vas287-mhead"></div>');
            var $htxt = $('<div class="vas287-htxt"></div>');
            $mBack = $('<button type="button" class="vas287-xbtn" aria-label="' + escapeHtml(label('VAS_287_Back', 'Back')) + '" hidden>' + icon('back') + '</button>');
            var $titleWrap = $('<div></div>');
            $mTitle = $('<h2></h2>');
            $mSub = $('<div class="vas287-msub"></div>');
            $titleWrap.append($mTitle, $mSub);
            $htxt.append($mBack, $titleWrap);
            var $closeBtn = $('<button type="button" class="vas287-xbtn" aria-label="' + escapeHtml(label('VAS_287_Close', 'Close')) + '">' + icon('close') + '</button>');
            $mHead.append($htxt, $closeBtn);

            $mBody = $('<div class="vas287-mbody"></div>');
            $mFoot = $('<div class="vas287-mfoot"></div>');

            $modal.append($mHead, $mBody, $mFoot);
            $mask.append($modal);
            $('body').append($mask);

            $closeBtn.on('click', closeModal);
            $mBack.on('click', backModal);
            $mBody.on('click', function (event) {
                var pageBtn = event.target.closest ? event.target.closest('[data-dir]') : null;
                if (pageBtn) { turnPage(pageBtn.getAttribute('data-table'), Number(pageBtn.getAttribute('data-dir'))); return; }
                // VAS163 2026-11-11: Row 125 - the document number opens the record on the
                // Sales Order screen (VAS_270/273 pattern) instead of the preview pop-up.
                var soBtn = event.target.closest ? event.target.closest('[data-so]') : null;
                if (soBtn) { openRecordInWindow(Number(soBtn.getAttribute('data-so'))); return; }
                var linesBtn = event.target.closest ? event.target.closest('[data-lines]') : null;
                if (linesBtn) { openLinesModal(Number(linesBtn.getAttribute('data-lines'))); return; }
            });
        }

        /* VAS163 2026-11-11: Row 125 - same as VAS_270/273 openRecordInWindow: inside the Sales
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
            var ns = '.vas287-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');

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
            repState = null;
            lineState = null;
        }

        function showLoading(title) {
            $mBack.prop('hidden', !cfgStack.length);
            $mTitle.text(title || '');
            $mSub.text('');
            $mBody.html('<div class="vas287-mstate">…</div>');
            $mFoot.html('');
            $mask.addClass('is-open');
        }

        function showLoadError() {
            $mBody.html('<div class="vas287-mstate">' + escapeHtml(label('VAS_287_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
        }

        /* ============================================================
         * Representative drill-down (top-level modal opened from a row click)
         * ============================================================ */
        function openRepresentativeModal(repId, repName) {
            showLoading(repName);

            fetchRepresentativeSummary(repId, function (summaryOk, summary) {
                if (!summaryOk) { showLoadError(); return; }
                fetchRepresentativeOrders(repId, 0, MAX_ROWS_PER_PAGE, function (ordersOk, total, rows) {
                    if (!ordersOk) { showLoadError(); return; }
                    repState = {
                        repId: repId,
                        repName: repName,
                        summary: summary,
                        docs: { page: 0, size: MAX_ROWS_PER_PAGE, total: total, rows: rows }
                    };
                    showScreen(buildRepresentativeCfg(repName), false);
                });
            });
        }

        function buildRepresentativeCfg(repName) {
            return {
                title: repName,
                subtitle: label('VAS_287_SubtitlePrefix', 'Sales orders booked by this representative') + ' · ' + periodLabel(),
                size: '',
                render: renderRepresentativeBody
            };
        }

        function fetchRepresentativeSummary(repId, cb) {
            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetRepresentativeSummary',
                type: 'GET', dataType: 'json', cache: false,
                data: { repId: repId, month: selectedMonth(), year: selectedYear() },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error) { cb(false); return; }
                    cb(true, parsed);
                },
                error: function () { cb(false); }
            });
        }

        function fetchRepresentativeOrders(repId, page, size, cb) {
            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetRepresentativeOrders',
                type: 'GET', dataType: 'json', cache: false,
                data: { repId: repId, month: selectedMonth(), year: selectedYear(), page: page, size: size },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error) { cb(false); return; }
                    cb(true, Number(parsed.Total || 0), (parsed.Rows || []).map(normalizeOrderRow));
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
                // VAS163 2026-11-11: Row 126 - document (price list) currency of the Value column.
                CurrencySymbol: row.CurrencySymbol || '',
                CurrencyIso: row.CurrencyIso || '',
                CurrencyPrecision: (typeof row.CurrencyPrecision === 'number') ? row.CurrencyPrecision : 2,
                DocumentStatus: row.DocumentStatus || '',
                DeliveryStatus: row.DeliveryStatus || '',
                DeliveryStatusCode: row.DeliveryStatusCode || 'PENDING'
            };
        }

        function deliveryChipClass(code) {
            if (code === 'FULL') { return 'vas287-chip-ok'; }
            if (code === 'PARTIAL') { return 'vas287-chip-warn'; }
            return 'vas287-chip-neutral';
        }

        function renderRepresentativeBody() {
            var summary = repState.summary;
            var statsHtml = '<div class="vas287-mstats">' +
                statTile(label('VAS_287_StatOrderValue', 'SO value'), formatAmount(summary.OrderValue)) +
                statTile(label('VAS_287_StatOrderCount', 'SOs booked'), formatNum(summary.OrderCount)) +
                statTile(label('VAS_287_StatPendingDelivery', 'Pending delivery'), formatNum(summary.PendingDelivery)) +
                statTile(label('VAS_287_StatAvgCycle', 'Avg cycle'), formatAvgCycle(summary.AvgCycleDays)) +
            '</div>';

            var secHtml = '<div class="vas287-msec">' + escapeHtml(label('VAS_287_SectionHeading', 'Sales orders')) + '</div>';

            $mBody.html(statsHtml + secHtml + '<div class="vas287-mtwrap"><div class="vas287-mtbl" id="vas287-docstbl"></div></div>');
            drawDocumentsTable();

            $mFoot.html('<span class="vas287-foot-note"></span><span><button type="button" class="vas287-btn" id="vas287-mclose">' + escapeHtml(label('VAS_287_Close', 'Close')) + '</button></span>');
            $mFoot.find('#vas287-mclose').on('click', closeModal);
        }

        var DOC_COLS = [
            { key: 'icon', label: '', w: .32 },
            { key: 'so', label: label('VAS_287_ColSoNo', 'SO No'), w: 1.2 },
            { key: 'date', label: label('VAS_287_SoDate', 'SO date'), w: 1 },
            { key: 'customer', label: label('VAS_287_Customer', 'Customer'), w: 1.7 },
            { key: 'wh', label: label('VAS_287_ColWarehouse', 'Warehouse'), w: 1.2 },
            { key: 'rep', label: label('VAS_287_Representative', 'Representative'), w: 1.2 },
            { key: 'value', label: label('VAS_287_ColValue', 'Value'), w: .9, align: 'right' },
            { key: 'delivery', label: label('VAS_287_ColDelivery', 'Delivery'), w: 1.05 },
            { key: 'status', label: label('VAS_287_ColStatus', 'Status'), w: 1.1 }
        ];

        function drawDocumentsTable() {
            var el = ($mask ? $mask.find('#vas287-docstbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el || !repState) { return; }
            var docs = repState.docs;
            var tpl = DOC_COLS.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(docs.total / docs.size));

            var head = '<div class="vas287-mrow vas287-mhead-row" style="grid-template-columns:' + tpl + '">' +
                DOC_COLS.map(function (c) { return '<span class="vas287-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = docs.rows.map(function (row) {
                var cells = [
                    '<span class="vas287-cell center"><button type="button" class="vas287-iconbtn" data-lines="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + icon('lines') + '</button></span>',
                    '<span class="vas287-cell"><button type="button" class="vas287-lnk" data-so="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + escapeHtml(row.SalesOrderNumber) + '</button></span>',
                    cellHtml(formatDateFull(row.SalesOrderDate), 'vas287-c-std'),
                    cellHtml(row.CustomerName, 'vas287-c-prim'),
                    cellHtml(row.WarehouseName || '—', 'vas287-c-std'),
                    cellHtml(row.RepresentativeName || '—', 'vas287-c-std'),
                    // VAS163 2026-11-11: Row 126 - Value in the order's own (price list) currency.
                    cellHtml(formatDocAmount(row.OrderValue, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), 'vas287-c-emph', 'right'),
                    '<span class="vas287-cell" title="' + escapeHtml(row.DeliveryStatus) + '"><span class="vas287-chip ' + deliveryChipClass(row.DeliveryStatusCode) + '">' + escapeHtml(row.DeliveryStatus) + '</span></span>',
                    '<span class="vas287-cell" title="' + escapeHtml(row.DocumentStatus) + '"><span class="vas287-chip vas287-chip-ok">' + escapeHtml(row.DocumentStatus) + '</span></span>'
                ];
                return '<div class="vas287-mrow" style="grid-template-columns:' + tpl + '">' + cells.join('') + '</div>';
            }).join('');

            var start = docs.page * docs.size;
            var showingLabel = label('VAS_287_Showing', 'Showing') + ' ' + (docs.total ? (start + 1) : 0) + '–' + (start + docs.rows.length) + ' ' + label('VAS_287_Of', 'of') + ' ' + docs.total + ' · ' + label('VAS_287_ClickRowHint', 'click a row to open the record');

            var foot = '<div class="vas287-mtfoot"><span class="vas287-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas287-pager">' +
                        '<button type="button" class="vas287-pbtn" data-table="docs" data-dir="-1"' + (docs.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_287_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas287-ptxt">' + (docs.page + 1) + ' ' + escapeHtml(label('VAS_287_Of', 'of')) + ' ' + pages + '</span>' +
                        '<button type="button" class="vas287-pbtn" data-table="docs" data-dir="1"' + (docs.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_287_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas287-mbody-rows">' + body + '</div>' + foot;
        }

        function turnPage(table, dir) {
            if (table === 'docs' && repState) {
                var docs = repState.docs;
                var pages = Math.max(1, Math.ceil(docs.total / docs.size));
                var next = Math.min(pages - 1, Math.max(0, docs.page + dir));
                if (next === docs.page) { return; }
                fetchRepresentativeOrders(repState.repId, next, docs.size, function (ok, total, rows) {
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
            if (line.QtyDelivered >= line.QtyOrdered && line.QtyOrdered > 0) { return { text: label('VAS_287_DeliveryFull', 'Fully delivered'), cls: 'vas287-chip-ok' }; }
            if (line.QtyDelivered > 0) { return { text: label('VAS_287_LinePartial', 'Partly delivered'), cls: 'vas287-chip-warn' }; }
            return { text: label('VAS_287_LineInProcess', 'In process'), cls: 'vas287-chip-prop' };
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
            showLoading((repState ? repState.repName : label('VAS_287_Title', 'Representative Wise SO')) + '…');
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
            return '<div class="vas287-mstats">' +
                statTile(label('VAS_287_Customer', 'Customer'), order.CustomerName) +
                statTile(label('VAS_287_SoDate', 'SO date'), formatDateFull(order.SalesOrderDate)) +
                statTile(label('VAS_287_DatePromised', 'Date promised'), formatDateFull(order.DatePromised)) +
                // VAS163 2026-11-11: Rows 93/126 - SO value in the order's own currency.
                statTile(label('VAS_287_SoValue', 'SO value'), formatDocAmount(order.OrderValue, order.CurrencyIso, order.CurrencySymbol, order.CurrencyPrecision)) +
                statTile(label('VAS_287_ShipFrom', 'Ship from'), order.WarehouseName) +
                statTile(label('VAS_287_DeliveryMode', 'Delivery mode'), order.DeliveryMode) +
                statTile(label('VAS_287_DocumentStatus', 'Document status'), order.DocumentStatus) +
                statTile(label('VAS_287_DeliveryStatus', 'Delivery status'), order.DeliveryStatus) +
            '</div>';
        }

        function renderRecordBody(order, lines) {
            var secHtml = '<div class="vas287-msec">' + escapeHtml(label('VAS_287_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(soHeaderStats(order) + secHtml + '<div class="vas287-mtwrap"><div class="vas287-mtbl" id="vas287-linetbl-record"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas287-linetbl-record' };
            drawLineTable('vas287-linetbl-record');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas287-mback').on('click', backModal);
            $mFoot.find('#vas287-mclose').on('click', closeModal);
        }

        function lineFootHtml(order, lines) {
            // VAS163 2026-11-11: row 130 - Item-type product lines only (charges and other
            // product types excluded); row 132 - shortage stated by the server in the line's
            // UOM (QtyShort; stock is in the base UOM and never negative). As VAS_278.
            var qtyOrdered = 0, qtyShort = 0;
            lines.forEach(function (line) {
                if (!line.IsItem) { return; }
                qtyOrdered += Number(line.QtyOrdered) || 0;
                qtyShort += Math.max(0, Number(line.QtyShort) || 0);
            });
            var footNote = lines.length + ' ' + label('VAS_287_LinesSuffix', 'lines') +
                ' · ' + formatQty(qtyOrdered) + ' ' + label('VAS_287_QtyOrderedSuffix', 'qty ordered') +
                ' · ' + order.DeliveryStatus +
                (qtyShort > 0 ? ' · ' + formatQty(qtyShort) + ' ' + label('VAS_287_QtyShortSuffix', 'qty short of stock') : '');

            return '<span class="vas287-foot-note">' + escapeHtml(footNote) + '</span>' +
                '<span><button type="button" class="vas287-btn" id="vas287-mback">' + escapeHtml(label('VAS_287_Back', 'Back')) + '</button> ' +
                '<button type="button" class="vas287-btn" id="vas287-mclose">' + escapeHtml(label('VAS_287_Close', 'Close')) + '</button></span>';
        }

        function openLinesModal(orderId) {
            showLoading(label('VAS_287_SalesOrderLines', 'Sales order lines') + '…');
            fetchOrderDetail(orderId, function (detail) {
                if (!detail) { showLoadError(); return; }
                showScreen(buildLinesCfg(detail.order, detail.lines), true);
            });
        }

        function buildLinesCfg(order, lines) {
            return {
                title: label('VAS_287_SalesOrderLines', 'Sales order lines') + ' · ' + order.SalesOrderNumber,
                subtitle: [order.CustomerName, formatDateShort(order.SalesOrderDate), order.DeliveryStatus].filter(function (p) { return p; }).join(' · '),
                size: 'md',
                render: function () { renderLinesBody(order, lines); }
            };
        }

        function renderLinesBody(order, lines) {
            // VAS163 2026-11-11: row 130 - the Ordered / Pending cards count Item-type product
            // lines only; other product types and charges are excluded (as VAS_278).
            var qtyOrdered = 0, qtyPending = 0;
            lines.forEach(function (l) {
                if (!l.IsItem) { return; }
                qtyOrdered += Number(l.QtyOrdered) || 0;
                qtyPending += Number(l.QtyPending) || 0;
            });

            var breadcrumb = '<div class="vas287-polink">' + escapeHtml(label('VAS_287_SalesOrderPrefix', 'Sales order')) +
                ' <button type="button" class="vas287-lnk" data-so="' + order.SalesOrderId + '">' + escapeHtml(order.SalesOrderNumber) + '</button>' +
                ' · ' + escapeHtml(formatDateFull(order.SalesOrderDate)) + ' · ' + escapeHtml(order.DocumentStatus) + '</div>';

            var stats = '<div class="vas287-mstats">' +
                statTile(label('VAS_287_ColLine', 'Line') + 's', String(lines.length)) +
                // VAS163 2026-11-11: Rows 93/126 - SO value in the order's own currency.
                statTile(label('VAS_287_SoValue', 'SO value'), formatDocAmount(order.OrderValue, order.CurrencyIso, order.CurrencySymbol, order.CurrencyPrecision)) +
                // VAS163 2026-11-11: row 132 - quantities in the lines' selected UOM.
                statTile(label('VAS_287_ColOrdered', 'Ordered'), formatQty(qtyOrdered)) +
                statTile(label('VAS_287_ColPending', 'Pending'), formatQty(qtyPending)) +
            '</div>';

            var secHtml = '<div class="vas287-msec">' + escapeHtml(label('VAS_287_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(breadcrumb + stats + secHtml + '<div class="vas287-mtwrap"><div class="vas287-mtbl" id="vas287-linetbl-lines"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas287-linetbl-lines' };
            drawLineTable('vas287-linetbl-lines');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas287-mback').on('click', backModal);
            $mFoot.find('#vas287-mclose').on('click', closeModal);
        }

        var LINE_COLS = [
            { key: 'no', label: label('VAS_287_ColLine', 'Line'), w: .35, align: 'right' },
            { key: 'product', label: label('VAS_287_ColProduct', 'Product'), w: 1.5 },
            { key: 'attr', label: label('VAS_287_ColAttribute', 'Attribute'), w: 1.1 },
            { key: 'uom', label: label('VAS_287_ColUom', 'UoM'), w: .5 },
            { key: 'ordered', label: label('VAS_287_ColOrdered', 'Ordered'), w: .7, align: 'right' },
            { key: 'delivered', label: label('VAS_287_ColDelivered', 'Delivered'), w: .7, align: 'right' },
            { key: 'pending', label: label('VAS_287_ColPending', 'Pending'), w: .7, align: 'right' },
            { key: 'instock', label: label('VAS_287_ColInStock', 'In stock'), w: .7, align: 'right' },
            { key: 'rate', label: label('VAS_287_ColRate', 'Rate'), w: .7, align: 'right' },
            { key: 'amount', label: label('VAS_287_ColAmount', 'Amount'), w: .9, align: 'right' },
            { key: 'status', label: label('VAS_287_ColLineStatus', 'Line status'), w: 1 }
        ];

        // VAS163 2026-11-11: row 132 - In stock is in the product's base UOM and never
        // negative; the base UOM name is shown when the line was entered in another UOM.
        function inStockText(line) {
            var text = formatQty(Math.max(0, Number(line.FreeStock) || 0));
            if (line.BaseUomName && line.BaseUomName !== line.UomName) { text += ' ' + line.BaseUomName; }
            return text;
        }

        function drawLineTable(tableId) {
            var el = document.getElementById(tableId);
            if (!el || !lineState) { return; }

            var tpl = LINE_COLS.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            if (lineState.page > pages - 1) { lineState.page = pages - 1; }
            var start = lineState.page * lineState.size;
            var slice = lineState.lines.slice(start, start + lineState.size);

            var head = '<div class="vas287-mrow vas287-mhead-row" style="grid-template-columns:' + tpl + '">' +
                LINE_COLS.map(function (c) { return '<span class="vas287-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = slice.map(function (line) {
                // VAS163 2026-11-11: row 130 - Ordered / Delivered / Pending / In stock / Line
                // status only for Item-type products; other product types and charges show "-".
                var isItem = !!line.IsItem;
                var st = isItem ? lineStatus(line) : null;
                var cells = [
                    cellHtml(String(line.LineNo), 'vas287-c-std', 'right'),
                    // VAS163 2026-11-11: row 131 - charge lines carry the charge name (server).
                    cellHtml(line.ProductName, 'vas287-c-prim'),
                    cellHtml(line.AttributeText, 'vas287-c-std'),
                    cellHtml(line.UomName, 'vas287-c-std'),
                    // VAS163 2026-11-11: row 132 - quantities in the line's selected UOM (server).
                    cellHtml(isItem ? formatQty(line.QtyOrdered) : '-', 'vas287-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyDelivered) : '-', 'vas287-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyPending) : '-', 'vas287-c-prim', 'right'),
                    // VAS163 2026-11-11: row 132 - In stock in base UOM, never negative; shortage via QtyShort.
                    cellHtml(isItem ? inStockText(line) : '-', (isItem && Number(line.QtyShort) > 0 ? 'vas287-c-short' : 'vas287-c-ok'), 'right'),
                    // VAS163 2026-11-11: Rows 93/126 - Rate / Amount in the order's own currency.
                    // VAS163 2026-11-12: order ISO via formatDocAmount (base currency when the order has none); rate keeps >= 2 decimals.
                    cellHtml(formatDocAmount(line.Rate, lineState.order.CurrencyIso, lineState.order.CurrencySymbol, Math.max(2, (typeof lineState.order.CurrencyPrecision === 'number') ? lineState.order.CurrencyPrecision : 2)), 'vas287-c-std', 'right'),
                    cellHtml(formatDocAmount(line.Amount, lineState.order.CurrencyIso, lineState.order.CurrencySymbol, lineState.order.CurrencyPrecision), 'vas287-c-emph', 'right')
                ].join('') + (st
                    ? '<span class="vas287-cell"><span class="vas287-chip ' + st.cls + '" title="' + escapeHtml(st.text) + '">' + escapeHtml(st.text) + '</span></span>'
                    : '<span class="vas287-cell">-</span>');
                return '<div class="vas287-mrow" style="grid-template-columns:' + tpl + '">' + cells + '</div>';
            }).join('');

            var showingLabel = label('VAS_287_Showing', 'Showing') + ' ' + (lineState.lines.length ? (start + 1) : 0) + '–' + (start + slice.length) + ' ' + label('VAS_287_Of', 'of') + ' ' + lineState.lines.length;

            var foot = '<div class="vas287-mtfoot"><span class="vas287-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas287-pager">' +
                        '<button type="button" class="vas287-pbtn" data-table="lines" data-dir="-1"' + (lineState.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_287_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas287-ptxt">' + (lineState.page + 1) + ' ' + escapeHtml(label('VAS_287_Of', 'of')) + ' ' + pages + '</span>' +
                        '<button type="button" class="vas287-pbtn" data-table="lines" data-dir="1"' + (lineState.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_287_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas287-mbody-rows">' + body + '</div>' + foot;
        }

        /* Sizes each visible table's rows-per-page to the space actually left in
           the modal body, so the body never grows an inner scrollbar. */
        function fitTable(id, currentSize, onResize) {
            var el = document.getElementById(id);
            if (!el) { return; }
            var avail = el.clientHeight;
            if (avail < 40) { return; }
            var head = el.querySelector('.vas287-mhead-row');
            var foot = el.querySelector('.vas287-mtfoot');
            var row = el.querySelector('.vas287-mbody-rows .vas287-mrow');
            if (!head || !row) { return; }
            var rowHeight = row.getBoundingClientRect().height || 30;
            var used = head.getBoundingClientRect().height + (foot ? foot.getBoundingClientRect().height + 8 : 0);
            var n = Math.floor((avail - used) / rowHeight);
            n = Math.max(MIN_ROWS_PER_PAGE, Math.min(MAX_ROWS_PER_PAGE, n));
            if (n !== currentSize) { onResize(n); }
        }

        function fitAllTables() {
            if (!$mask.hasClass('is-open')) { return; }

            if (repState) {
                fitTable('vas287-docstbl', repState.docs.size, function (n) {
                    var docs = repState.docs;
                    var newPages = Math.max(1, Math.ceil(docs.total / n));
                    var page = Math.min(docs.page, newPages - 1);
                    fetchRepresentativeOrders(repState.repId, page, n, function (ok, total, rows) {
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
            loadTopRepresentatives();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            var ns = '.vas287-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');
            $(document).off(ns);
            $(window).off(ns);
            if ($mask) { $mask.remove(); }
            $root.remove();
        };

        this.refreshWidget = function () { loadTopRepresentatives(); };
    };

    VAS.VAS_287_RepresentativeWiseSOWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_287_RepresentativeWiseSOWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_287_RepresentativeWiseSOWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_287_RepresentativeWiseSOWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_287_RepresentativeWiseSOWidget.prototype.dispose = function () {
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
