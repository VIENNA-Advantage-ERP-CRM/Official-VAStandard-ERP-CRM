/**
 * VAS_285 Top Products Widget (Sales Order dashboard, 2x2 compact ranked bar list)
 * Purpose - The four products driving the most booked Sales Order value for a
 *           selected Month/Year, ranked descending, bar width relative to rank 1
 *           (never to the widget width, and never a proportional-share bar - the
 *           reference bar list scales strictly against the top-ranked product so a
 *           month with one dominant SKU still shows the others at a readable width).
 *           Booked = same cohort as the category/customer value widgets - active
 *           real Sales Order, IsSOTrx='Y', non-quotation, non-return, DocStatus 'CO'
 *           or 'CL'; ranked by SUM(C_OrderLine.LineNetAmt) so this reconciles with
 *           the category donut for the same period. Exactly four rows, never more,
 *           never padded to four when fewer exist. No pager - four rows is the whole
 *           dataset.
 *
 *           USER OVERRIDE (18_Top_Products_Claude_Development_Prompt.txt): the paired
 *           HTML mock ships with no period control at all; this prompt explicitly
 *           adds the same compact Month/Year filter used by every other Sales
 *           dashboard value widget, defaulted to the current month, calling
 *           stopPropagation() so changing it never also opens a row's modal.
 *
 * Design  - 18-top-products.html / .md: glass 2x2 tile, header with title + subtitle
 *           + the added Month/Year filter, an `.hlist` of baseline-aligned
 *           name/value rows (bar tinted blue/teal/amber/lilac cycling by rank). Row
 *           click opens the product's demand detail: a 4-card stat strip (SO value
 *           for the period, qty on open SO, free stock, coverage %) and that
 *           product's booked Sales Orders for the period in the standard column set.
 *           SO number and the lines icon open the same shared record/lines child
 *           modals as every other widget on this dashboard. Per the prompt, "qty on
 *           open SO" and "free stock" are CURRENT operational figures (never period-
 *           filtered) so they agree with the Short Supply widget for the same product.
 *
 * Backend - VAS_285_TopProductsWidget/GetTopProducts       (GET month,year -> ranked top 5)
 *           VAS_285_TopProductsWidget/GetProductDemand     (GET productId,month,year -> 4-card stat strip)
 *           VAS_285_TopProductsWidget/GetProductOrders     (GET productId,month,year,page,size -> paginated documents)
 *           VAS_285_TopProductsWidget/GetSalesOrderDetail  (GET id -> order + lines)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                                                          | Message Key
 * ----+------------------------------------------------------------------------+--------------------------------
 *  1  | Top Products                                                          | VAS_285_Title
 *  2  | By SO value                                                           | VAS_285_Subtitle
 *  3  | No product demand recorded                                           | VAS_285_ZeroState
 *  4  | Ranking unavailable                                                  | VAS_285_ErrorState
 *  5  | Sales orders carrying this product ·                                 | VAS_285_SubtitlePrefix
 *  6  | SO value                                                             | VAS_285_StatOrderValue
 *  7  | Qty on open SO                                                       | VAS_285_StatOpenQty
 *  8  | Free stock                                                           | VAS_285_StatFreeStock
 *  9  | Coverage                                                             | VAS_285_StatCoverage
 * 10  | Sales orders                                                         | VAS_285_SectionHeading
 * 11  | click a row to open the record                                       | VAS_285_ClickRowHint
 * 12  | SO No                                                                | VAS_285_ColSoNo
 * 13  | SO date                                                              | VAS_285_SoDate
 * 14  | Customer                                                             | VAS_285_Customer
 * 15  | Warehouse                                                            | VAS_285_ColWarehouse
 * 16  | Representative                                                       | VAS_285_Representative
 * 17  | Value                                                                | VAS_285_ColValue
 * 18  | Delivery                                                             | VAS_285_ColDelivery
 * 19  | Status                                                               | VAS_285_ColStatus
 * 20  | Back                                                                 | VAS_285_Back
 * 21  | Close                                                                | VAS_285_Close
 * 22  | Date promised                                                        | VAS_285_DatePromised
 * 23  | SO value                                                             | VAS_285_SoValue
 * 24  | Ship from                                                            | VAS_285_ShipFrom
 * 25  | Delivery mode                                                        | VAS_285_DeliveryMode
 * 26  | Document status                                                      | VAS_285_DocumentStatus
 * 27  | Delivery status                                                      | VAS_285_DeliveryStatus
 * 28  | Sales order lines                                                    | VAS_285_SalesOrderLines
 * 29  | Line                                                                 | VAS_285_ColLine
 * 30  | Product                                                              | VAS_285_ColProduct
 * 31  | Attribute                                                            | VAS_285_ColAttribute
 * 32  | UoM                                                                  | VAS_285_ColUom
 * 33  | Ordered                                                              | VAS_285_ColOrdered
 * 34  | Delivered                                                            | VAS_285_ColDelivered
 * 35  | Pending                                                              | VAS_285_ColPending
 * 36  | In stock                                                             | VAS_285_ColInStock
 * 37  | Rate                                                                 | VAS_285_ColRate
 * 38  | Amount                                                               | VAS_285_ColAmount
 * 39  | Line status                                                          | VAS_285_ColLineStatus
 * 40  | Delivered                                                            | VAS_285_DeliveryFull
 * 41  | Partially delivered                                                  | VAS_285_DeliveryPartial
 * 42  | Not delivered                                                        | VAS_285_DeliveryNone
 * 43  | Partly delivered                                                     | VAS_285_LinePartial
 * 44  | In process                                                           | VAS_285_LineInProcess
 * 45  | Sales order                                                          | VAS_285_SalesOrderPrefix
 * 46  | lines                                                                | VAS_285_LinesSuffix
 * 47  | qty ordered                                                          | VAS_285_QtyOrderedSuffix
 * 48  | qty short of stock                                                   | VAS_285_QtyShortSuffix
 * 49  | Previous page                                                        | VAS_285_PrevPage
 * 50  | Next page                                                            | VAS_285_NextPage
 * 51  | of                                                                   | VAS_285_Of
 * 52  | Showing                                                              | VAS_285_Showing
 * 53  | Search is unavailable right now. Try again in a moment.              | VAS_285_LoadError
 * 54  | Month                                                                | VAS_285_Month
 * 55  | Year                                                                 | VAS_285_Year
 * 56  | Lines                                                                | VAS_285_StatLines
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
    var TOP_COUNT = 5; // VAS163 2026-11-25: Sr 291 top 5 products (was 4)
    var MIN_YEAR = 2024;
    var YEAR_SPAN = 3;

    // Color by rank, per the reference bar palette (blue -> teal -> amber -> lilac -> rose).
    // VAS163 2026-11-25: Sr 291 fifth colour for the fifth product.
    var BAR_COLORS = ['#A9D2FF', '#A3E0D4', '#FFDCA1', '#CFC9F5', '#F5C2CF'];

    var now = new Date();
    var CUR_M = now.getMonth();
    var CUR_Y = now.getFullYear();

    /* Keep --dash-inline-size on :root equal to the dashboard container's current
       pixel width so the widget clamp resolves against the dashboard's visible
       width, not the viewport. A single document-level ResizeObserver serves every
       widget (matches VAS_269-284). */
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

    VAS.VAS_285_TopProductsWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas285-root">');
        var $shell, $list, $monthSel, $yearSel;
        var $mask, $modal, $mHead, $mTitle, $mSub, $mBack, $mBody, $mFoot;

        var SELF_ENDPOINT = 'VAS_285_TopProductsWidget/';
        // Per-instance event-namespace suffix (Sr 8.28): disposing an old instance must
        // not unbind the window handlers of a re-created one with the same widget id.
        var instanceTag = 'i' + Math.random().toString(36).slice(2, 9);

        var rankState = 'loading'; // 'loading' | 'ready' | 'error'
        var currency = { iso: '', symbol: '', precision: null }; // VAS163: base currency from GetTopProducts
        var products = [];         // up to 4 rows for the current period

        var prodState = null;      // { productId, productName, sku, summary, docs:{page,size,total,rows} }
        var lineState = null;      // { order, lines, page, size, tableId, showAttribute }
        var ZOOM_WINDOW_NAME = 'VAS_SalesOrder'; // VAS163 2026-11-25: Sr 278 (as VAS_288)
        var zoomWindowId = 0; // VAS163 2026-11-25: Sr 278 cached Sales Order window id (VAS.ZoomUtil)
        var cfgStack = [];
        var currentCfg = null;

        // Translated texts, loaded once per widget instance (see loadMessages()).
        var translatedTexts = null;

        function loadMessages() {
            var elements = [
                'VAS_285_Title', 'VAS_285_Subtitle', 'VAS_285_Month', 'VAS_285_Year', 'VAS_285_ErrorState',
                'VAS_285_ZeroState', 'VAS_285_Back', 'VAS_285_Close', 'VAS_285_LoadError', 'VAS_285_SubtitlePrefix',
                'VAS_285_StatOrderValue', 'VAS_285_StatOpenQty', 'VAS_285_StatFreeStock', 'VAS_285_StatCoverage',
                'VAS_285_SectionHeading', 'VAS_285_ColSoNo', 'VAS_285_SoDate', 'VAS_285_Customer',
                'VAS_285_ColWarehouse', 'VAS_285_Representative', 'VAS_285_ColValue', 'VAS_285_ColDelivery',
                'VAS_285_ColStatus', 'VAS_285_Showing', 'VAS_285_Of', 'VAS_285_ClickRowHint', 'VAS_285_PrevPage',
                'VAS_285_NextPage', 'VAS_285_DeliveryFull', 'VAS_285_LinePartial', 'VAS_285_LineInProcess',
                'VAS_285_DatePromised', 'VAS_285_SoValue', 'VAS_285_ShipFrom', 'VAS_285_DeliveryMode',
                'VAS_285_DocumentStatus', 'VAS_285_DeliveryStatus', 'VAS_285_SalesOrderLines', 'VAS_285_LinesSuffix',
                'VAS_285_QtyOrderedSuffix', 'VAS_285_QtyShortSuffix', 'VAS_285_SalesOrderPrefix', 'VAS_285_StatLines',
                'VAS_285_ColOrdered', 'VAS_285_ColPending', 'VAS_285_ColLine', 'VAS_285_ColProduct',
                'VAS_285_ColAttribute', 'VAS_285_ColUom', 'VAS_285_ColDelivered', 'VAS_285_ColInStock',
                'VAS_285_ColRate', 'VAS_285_ColAmount', 'VAS_285_ColLineStatus'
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

        // VAS163 2026-11-12: formatAmountFull was called but never defined (ReferenceError) - full base-currency amount.
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatAmountFull(value) {
            return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol });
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

        // VAS163 2026-11-25: Sr 282 quantity in the browser culture with its UOM's precision
        // (C_UOM.StdPrecision from the server) - no rounding to a whole number (e.g. 1,500.5 ml), as VAS_288.
        function formatQty(value, precision) {
            var p = Math.max(0, Math.min(10, Number(precision) || 0));
            return fmtNumber(Number(value) || 0, 0, p);
        }

        function formatPercent(value) {
            if (value === null || value === undefined) { return '—'; }
            return fmtNumber(Math.round(Number(value)), 0, 0) + '%';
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
            return '<span class="vas285-cell' + (align === 'right' ? ' right' : '') + ' ' + cls + '" title="' + escapeHtml(value) + '">' + escapeHtml(value) + '</span>';
        }

        function statTile(l, v) {
            return '<div class="vas285-mstat"><div class="l">' + escapeHtml(l) + '</div><div class="v" title="' + escapeHtml(v) + '">' + escapeHtml(v) + '</div></div>';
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
            $shell = $('<div class="vas285-shell"></div>');

            var $head = $('<div class="vas285-head"></div>');
            var $htxt = $('<div class="vas285-head-txt"></div>');
            $htxt.append('<p class="vas285-title">' + escapeHtml(label('VAS_285_Title', 'Top Products')) + '</p>');
            $htxt.append('<p class="vas285-sub">' + escapeHtml(label('VAS_285_Subtitle', 'By SO value')) + '</p>');

            var $filter = $('<div class="vas285-mfilter"></div>');
            $monthSel = $('<select class="vas285-msel" aria-label="' + escapeHtml(label('VAS_285_Month', 'Month')) + '"></select>');
            $yearSel = $('<select class="vas285-msel" aria-label="' + escapeHtml(label('VAS_285_Year', 'Year')) + '"></select>');
            fillMonthSelect($monthSel);
            fillYearSelect($yearSel);
            $filter.append($monthSel, $yearSel);

            $head.append($htxt, $filter);

            $list = $('<div class="vas285-hlist"></div>');

            $shell.append($head, $list);
            $root.append($shell);
            bindWidgetEvents();
        }

        /* Sr 8.28: (re)binds the widget's own handlers. Run on init AND on every refresh -
           after a "refresh all" from the mosaic panel the host can strip jQuery handlers
           from the widget's DOM (re-attaching the same nodes), which left rows that
           rendered fine but opened nothing. off() first keeps it to one handler each. */
        function bindWidgetEvents() {
            $monthSel.off('.vas285').on('click.vas285', function (event) { event.stopPropagation(); })
                .on('change.vas285', function () { loadTopProducts(); });
            $yearSel.off('.vas285').on('click.vas285', function (event) { event.stopPropagation(); })
                .on('change.vas285', function () { loadTopProducts(); });

            $list.off('click.vas285').on('click.vas285', function (event) {
                var row = event.target.closest ? event.target.closest('[data-pid]') : null;
                if (row) { openProductModal(Number(row.getAttribute('data-pid')), row.getAttribute('data-pname'), row.getAttribute('data-psku')); }
            });
        }

        function skeletonHtml() {
            var rows = '';
            for (var i = 0; i < TOP_COUNT; i++) {
                rows += '<div class="vas285-hrow vas285-skel-row">' +
                    '<span class="vas285-line"><span class="vas285-skel-nm"></span></span>' +
                    '<span class="vas285-track"><span class="vas285-fill"></span></span></div>';
            }
            return rows;
        }

        function loadTopProducts() {
            rankState = 'loading';
            renderList();

            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetTopProducts',
                type: 'GET', dataType: 'json', cache: false,
                data: { month: selectedMonth(), year: selectedYear() },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error || !parsed.Products) { rankState = 'error'; products = []; }
                    else { rankState = 'ready'; applyCurrency(parsed); products = parsed.Products; }
                    renderList();
                },
                error: function () {
                    rankState = 'error'; products = [];
                    renderList();
                }
            });
        }

        function renderList() {
            if (rankState === 'loading') {
                $list.html(skeletonHtml());
                return;
            }
            if (rankState === 'error') {
                $list.html('<div class="vas285-empty">' + escapeHtml(label('VAS_285_ErrorState', 'Ranking unavailable')) + '</div>');
                VASSONet.retry($root, $self);
                return;
            }
            if (products.length <= 0) {
                $list.html('<div class="vas285-empty">' + escapeHtml(label('VAS_285_ZeroState', 'No product demand recorded')) + '</div>');
                return;
            }

            // Fewer than TOP_COUNT rows (sparse period data): space-between would
            // stretch 1-3 rows to the two extreme edges of the cell, leaving a large
            // dead gap in the middle (the VAS_278 lesson). Stack from the top instead.
            $list.toggleClass('vas285-hlist-top', products.length < TOP_COUNT);

            var topValue = Number(products[0].OrderValue || 0);

            $list.html(products.map(function (p, i) {
                var pct = topValue > 0 ? Math.max(2, Math.round((Number(p.OrderValue || 0) / topValue) * 100)) : 0;
                var color = BAR_COLORS[i % BAR_COLORS.length];
                return '<button type="button" class="vas285-hrow" data-pid="' + p.ProductId + '" data-pname="' + escapeHtml(p.ProductName) + '" data-psku="' + escapeHtml(p.Sku) + '">' +
                    '<span class="vas285-line"><span class="vas285-nm" title="' + escapeHtml(p.ProductName) + '">' + escapeHtml(p.ProductName) + '</span>' +
                    '<span class="vas285-vl" title="' + escapeHtml(formatAmountFull(p.OrderValue)) + '">' + escapeHtml(formatAmountFull(p.OrderValue)) + '</span></span>' +
                    '<span class="vas285-track"><span class="vas285-fill" style="width:' + pct + '%;background:' + color + '"></span></span></button>';
            }).join(''));
        }

        /* ============================================================
         * Modal shell - lives on <body>, not inside $root, so the widget
         * cell's own overflow cannot clip it. Every screen is a
         * { title, subtitle, size, render } config; showScreen() pushes the
         * outgoing config onto cfgStack and paints the new one; backModal()
         * pops and re-renders the popped config from its own live state
         * (prodState / lineState) - never a frozen HTML snapshot.
         * ============================================================ */
        function createModal() {
            $mask = $('<div class="vas285-mask" role="dialog" aria-modal="true"></div>');
            $modal = $('<div class="vas285-modal"></div>');
            $mHead = $('<div class="vas285-mhead"></div>');
            var $htxt = $('<div class="vas285-htxt"></div>');
            $mBack = $('<button type="button" class="vas285-xbtn" aria-label="' + escapeHtml(label('VAS_285_Back', 'Back')) + '" hidden>' + icon('back') + '</button>');
            var $titleWrap = $('<div></div>');
            $mTitle = $('<h2></h2>');
            $mSub = $('<div class="vas285-msub"></div>');
            $titleWrap.append($mTitle, $mSub);
            $htxt.append($mBack, $titleWrap);
            var $closeBtn = $('<button type="button" class="vas285-xbtn" aria-label="' + escapeHtml(label('VAS_285_Close', 'Close')) + '">' + icon('close') + '</button>');
            $mHead.append($htxt, $closeBtn);

            $mBody = $('<div class="vas285-mbody"></div>');
            $mFoot = $('<div class="vas285-mfoot"></div>');

            $modal.append($mHead, $mBody, $mFoot);
            $mask.append($modal);
            $('body').append($mask);

            $closeBtn.on('click', closeModal);
            $mBack.on('click', backModal);
            $mBody.on('click', function (event) {
                var pageBtn = event.target.closest ? event.target.closest('[data-dir]') : null;
                if (pageBtn) { turnPage(pageBtn.getAttribute('data-table'), Number(pageBtn.getAttribute('data-dir'))); return; }
                var soBtn = event.target.closest ? event.target.closest('[data-so]') : null;
                // VAS163 2026-11-25: Sr 278 the document number navigates to the record on the Sales Order screen.
                if (soBtn) { openRecordInWindow(Number(soBtn.getAttribute('data-so'))); return; }
                var linesBtn = event.target.closest ? event.target.closest('[data-lines]') : null;
                if (linesBtn) { openLinesModal(Number(linesBtn.getAttribute('data-lines'))); return; }
            });
        }

        function bindDocumentLevelEvents() {
            var ns = '.vas285-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget') + '-' + instanceTag;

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
            prodState = null;
            lineState = null;
        }

        /* VAS163 2026-11-25: Sr 278 opens the Sales Order record - same navigation as VAS_288 / VAS_282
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

        function showLoading(title) {
            $mBack.prop('hidden', !cfgStack.length);
            $mTitle.text(title || '');
            $mSub.text('');
            $mBody.html('<div class="vas285-mstate">…</div>');
            $mFoot.html('');
            $mask.addClass('is-open');
        }

        function showLoadError() {
            $mBody.html('<div class="vas285-mstate">' + escapeHtml(label('VAS_285_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
        }

        /* ============================================================
         * Product drill-down (top-level modal opened from a row click)
         * ============================================================ */
        function openProductModal(productId, productName, sku) {
            showLoading(productName);

            fetchProductDemand(productId, function (summaryOk, summary) {
                if (!summaryOk) { showLoadError(); return; }
                fetchProductOrders(productId, 0, MAX_ROWS_PER_PAGE, function (ordersOk, total, rows) {
                    if (!ordersOk) { showLoadError(); return; }
                    prodState = {
                        productId: productId,
                        productName: productName,
                        sku: sku,
                        summary: summary,
                        docs: { page: 0, size: MAX_ROWS_PER_PAGE, total: total, rows: rows }
                    };
                    showScreen(buildProductCfg(productName, sku), false);
                });
            });
        }

        function buildProductCfg(productName, sku) {
            return {
                title: productName,
                subtitle: label('VAS_285_SubtitlePrefix', 'Sales orders carrying this product') + ' · ' + (sku || ''),
                size: '',
                render: renderProductBody
            };
        }

        function fetchProductDemand(productId, cb) {
            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetProductDemand',
                type: 'GET', dataType: 'json', cache: false,
                data: { productId: productId, month: selectedMonth(), year: selectedYear() },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error) { cb(false); return; }
                    cb(true, parsed);
                },
                error: function () { cb(false); }
            });
        }

        function fetchProductOrders(productId, page, size, cb) {
            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetProductOrders',
                type: 'GET', dataType: 'json', cache: false,
                data: { productId: productId, month: selectedMonth(), year: selectedYear(), page: page, size: size },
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
                // VAS163 2026-11-11: Row 93 - document (price list) currency of OrderValue.
                CurrencySymbol: row.CurrencySymbol || '',
                CurrencyIso: row.CurrencyIso || '',
                CurrencyPrecision: (typeof row.CurrencyPrecision === 'number') ? row.CurrencyPrecision : 2,
                DocumentStatus: row.DocumentStatus || '',
                DeliveryStatus: row.DeliveryStatus || '',
                DeliveryStatusCode: row.DeliveryStatusCode || 'PENDING'
            };
        }

        function deliveryChipClass(code) {
            if (code === 'FULL') { return 'vas285-chip-ok'; }
            if (code === 'PARTIAL') { return 'vas285-chip-warn'; }
            return 'vas285-chip-neutral';
        }

        function renderProductBody() {
            var summary = prodState.summary;
            var statsHtml = '<div class="vas285-mstats">' +
                statTile(label('VAS_285_StatOrderValue', 'SO value'), formatAmount(summary.OrderValue)) +
                statTile(label('VAS_285_StatOpenQty', 'Qty on open SO'), formatNum(summary.OpenQty) + (summary.UomName ? ' ' + summary.UomName : '')) +
                statTile(label('VAS_285_StatFreeStock', 'Free stock'), formatNum(summary.FreeStock) + (summary.UomName ? ' ' + summary.UomName : '')) +
                statTile(label('VAS_285_StatCoverage', 'Coverage'), formatPercent(summary.CoveragePercent)) +
            '</div>';

            var secHtml = '<div class="vas285-msec">' + escapeHtml(label('VAS_285_SectionHeading', 'Sales orders')) + '</div>';

            $mBody.html(statsHtml + secHtml + '<div class="vas285-mtwrap"><div class="vas285-mtbl" id="vas285-docstbl"></div></div>');
            drawDocumentsTable();

            $mFoot.html('<span class="vas285-foot-note"></span><span><button type="button" class="vas285-btn" id="vas285-mclose">' + escapeHtml(label('VAS_285_Close', 'Close')) + '</button></span>');
            $mFoot.find('#vas285-mclose').on('click', closeModal);
        }

        var DOC_COLS = [
            { key: 'icon', label: '', w: .32 },
            { key: 'so', label: label('VAS_285_ColSoNo', 'SO No'), w: 1.2 },
            { key: 'date', label: label('VAS_285_SoDate', 'SO date'), w: 1 },
            { key: 'customer', label: label('VAS_285_Customer', 'Customer'), w: 1.7 },
            { key: 'wh', label: label('VAS_285_ColWarehouse', 'Warehouse'), w: 1.2 },
            { key: 'rep', label: label('VAS_285_Representative', 'Representative'), w: 1.2 },
            { key: 'value', label: label('VAS_285_ColValue', 'Value'), w: .9, align: 'right' },
            { key: 'delivery', label: label('VAS_285_ColDelivery', 'Delivery'), w: 1.05 },
            { key: 'status', label: label('VAS_285_ColStatus', 'Status'), w: 1.1 }
        ];

        function drawDocumentsTable() {
            var el = ($mask ? $mask.find('#vas285-docstbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el || !prodState) { return; }
            var docs = prodState.docs;
            var tpl = DOC_COLS.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(docs.total / docs.size));

            var head = '<div class="vas285-mrow vas285-mhead-row" style="grid-template-columns:' + tpl + '">' +
                DOC_COLS.map(function (c) { return '<span class="vas285-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = docs.rows.map(function (row) {
                var cells = [
                    '<span class="vas285-cell center"><button type="button" class="vas285-iconbtn" data-lines="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + icon('lines') + '</button></span>',
                    '<span class="vas285-cell"><button type="button" class="vas285-lnk" data-so="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + escapeHtml(row.SalesOrderNumber) + '</button></span>',
                    cellHtml(formatDateFull(row.SalesOrderDate), 'vas285-c-std'),
                    cellHtml(row.CustomerName, 'vas285-c-prim'),
                    cellHtml(row.WarehouseName || '—', 'vas285-c-std'),
                    cellHtml(row.RepresentativeName || '—', 'vas285-c-std'),
                    // VAS163 2026-11-11: Row 93 - Value with the order's price-list currency.
                    cellHtml(formatDocAmount(row.OrderValue, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), 'vas285-c-emph', 'right'),
                    '<span class="vas285-cell" title="' + escapeHtml(row.DeliveryStatus) + '"><span class="vas285-chip ' + deliveryChipClass(row.DeliveryStatusCode) + '">' + escapeHtml(row.DeliveryStatus) + '</span></span>',
                    '<span class="vas285-cell" title="' + escapeHtml(row.DocumentStatus) + '"><span class="vas285-chip vas285-chip-ok">' + escapeHtml(row.DocumentStatus) + '</span></span>'
                ];
                return '<div class="vas285-mrow" style="grid-template-columns:' + tpl + '">' + cells.join('') + '</div>';
            }).join('');

            var start = docs.page * docs.size;
            var showingLabel = label('VAS_285_Showing', 'Showing') + ' ' + (docs.total ? (start + 1) : 0) + '–' + (start + docs.rows.length) + ' ' + label('VAS_285_Of', 'of') + ' ' + docs.total + ' · ' + label('VAS_285_ClickRowHint', 'click a row to open the record');

            var foot = '<div class="vas285-mtfoot"><span class="vas285-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas285-pager">' +
                        '<button type="button" class="vas285-pbtn" data-table="docs" data-dir="-1"' + (docs.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_285_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas285-ptxt">' + (docs.page + 1) + ' ' + escapeHtml(label('VAS_285_Of', 'of')) + ' ' + pages + '</span>' +
                        '<button type="button" class="vas285-pbtn" data-table="docs" data-dir="1"' + (docs.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_285_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas285-mbody-rows">' + body + '</div>' + foot;
        }

        function turnPage(table, dir) {
            if (table === 'docs' && prodState) {
                var docs = prodState.docs;
                var pages = Math.max(1, Math.ceil(docs.total / docs.size));
                var next = Math.min(pages - 1, Math.max(0, docs.page + dir));
                if (next === docs.page) { return; }
                fetchProductOrders(prodState.productId, next, docs.size, function (ok, total, rows) {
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
            if (line.QtyDelivered >= line.QtyOrdered && line.QtyOrdered > 0) { return { text: label('VAS_285_DeliveryFull', 'Delivered'), cls: 'vas285-chip-info' }; }
            if (line.QtyDelivered > 0) { return { text: label('VAS_285_LinePartial', 'Partly delivered'), cls: 'vas285-chip-warn' }; }
            return { text: label('VAS_285_LineInProcess', 'In process'), cls: 'vas285-chip-neutral' };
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
            showLoading((prodState ? prodState.productName : label('VAS_285_Title', 'Top Products')) + '…');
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

        function soHeaderStats(order) {
            return '<div class="vas285-mstats">' +
                statTile(label('VAS_285_Customer', 'Customer'), order.CustomerName) +
                statTile(label('VAS_285_SoDate', 'SO date'), formatDateFull(order.SalesOrderDate)) +
                statTile(label('VAS_285_DatePromised', 'Date promised'), formatDateFull(order.DatePromised)) +
                statTile(label('VAS_285_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || '')) +
                statTile(label('VAS_285_ShipFrom', 'Ship from'), order.WarehouseName) +
                statTile(label('VAS_285_DeliveryMode', 'Delivery mode'), order.DeliveryMode) +
                statTile(label('VAS_285_DocumentStatus', 'Document status'), order.DocumentStatus) +
                statTile(label('VAS_285_DeliveryStatus', 'Delivery status'), order.DeliveryStatus) +
            '</div>';
        }

        function renderRecordBody(order, lines) {
            var secHtml = '<div class="vas285-msec">' + escapeHtml(label('VAS_285_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(soHeaderStats(order) + secHtml + '<div class="vas285-mtwrap"><div class="vas285-mtbl" id="vas285-linetbl-record"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas285-linetbl-record', showAttribute: hasAnyAttribute(lines) };
            drawLineTable('vas285-linetbl-record');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas285-mback').on('click', backModal);
            $mFoot.find('#vas285-mclose').on('click', closeModal);
        }

        // VAS163 2026-11-25: Sr 281 the Attribute column only when a line has an attribute set instance.
        function hasAnyAttribute(lines) {
            return lines.some(function (l) { return !!l.HasAttribute; });
        }

        function lineFootHtml(order, lines) {
            // VAS163 2026-11-25: Sr 280 / Sr 282 Item-type product lines only (charges / other types left out);
            // quantities are in each line's UOM, the shortage is computed on the server (QtyShort), as VAS_288.
            var qtyOrdered = 0, qtyShort = 0, qtyPrecision = 0;
            lines.forEach(function (line) {
                if (!line.IsItem) { return; }
                qtyOrdered += Number(line.QtyOrdered) || 0;
                qtyShort += Number(line.QtyShort) || 0;
                qtyPrecision = Math.max(qtyPrecision, Number(line.UomPrecision) || 0);
            });
            var footNote = lines.length + ' ' + label('VAS_285_LinesSuffix', 'lines') +
                ' · ' + formatQty(qtyOrdered, qtyPrecision) + ' ' + label('VAS_285_QtyOrderedSuffix', 'qty ordered') +
                ' · ' + order.DeliveryStatus +
                (qtyShort > 0 ? ' · ' + formatQty(qtyShort, qtyPrecision) + ' ' + label('VAS_285_QtyShortSuffix', 'qty short of stock') : '');

            return '<span class="vas285-foot-note">' + escapeHtml(footNote) + '</span>' +
                '<span><button type="button" class="vas285-btn" id="vas285-mback">' + escapeHtml(label('VAS_285_Back', 'Back')) + '</button> ' +
                '<button type="button" class="vas285-btn" id="vas285-mclose">' + escapeHtml(label('VAS_285_Close', 'Close')) + '</button></span>';
        }

        function openLinesModal(orderId) {
            showLoading(label('VAS_285_SalesOrderLines', 'Sales order lines') + '…');
            fetchOrderDetail(orderId, function (detail) {
                if (!detail) { showLoadError(); return; }
                showScreen(buildLinesCfg(detail.order, detail.lines), true);
            });
        }

        function buildLinesCfg(order, lines) {
            return {
                title: label('VAS_285_SalesOrderLines', 'Sales order lines') + ' · ' + order.SalesOrderNumber,
                subtitle: [order.CustomerName, formatDateFull(order.SalesOrderDate), order.DeliveryStatus].filter(function (p) { return p; }).join(' · '),
                size: 'md',
                render: function () { renderLinesBody(order, lines); }
            };
        }

        function renderLinesBody(order, lines) {
            // VAS163 2026-11-25: Sr 284 the Ordered / Pending cards count Item-type product lines only
            // (charges and other product types left out), in the lines' UOM (Sr 282).
            var qtyOrdered = 0, qtyPending = 0, qtyPrecision = 0;
            lines.forEach(function (l) {
                if (!l.IsItem) { return; }
                qtyOrdered += Number(l.QtyOrdered) || 0;
                qtyPending += Number(l.QtyPending) || 0;
                qtyPrecision = Math.max(qtyPrecision, Number(l.UomPrecision) || 0);
            });

            var breadcrumb = '<div class="vas285-polink">' + escapeHtml(label('VAS_285_SalesOrderPrefix', 'Sales order')) +
                ' <button type="button" class="vas285-lnk" data-so="' + order.SalesOrderId + '">' + escapeHtml(order.SalesOrderNumber) + '</button>' +
                ' · ' + escapeHtml(formatDateFull(order.SalesOrderDate)) + ' · ' + escapeHtml(order.DocumentStatus) + '</div>';

            var stats = '<div class="vas285-mstats">' +
                statTile(label('VAS_285_StatLines', 'Lines'), String(lines.length)) +
                statTile(label('VAS_285_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || '')) +
                statTile(label('VAS_285_ColOrdered', 'Ordered'), formatQty(qtyOrdered, qtyPrecision)) +
                statTile(label('VAS_285_ColPending', 'Pending'), formatQty(qtyPending, qtyPrecision)) +
            '</div>';

            var secHtml = '<div class="vas285-msec">' + escapeHtml(label('VAS_285_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(breadcrumb + stats + secHtml + '<div class="vas285-mtwrap"><div class="vas285-mtbl" id="vas285-linetbl-lines"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas285-linetbl-lines', showAttribute: hasAnyAttribute(lines) };
            drawLineTable('vas285-linetbl-lines');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas285-mback').on('click', backModal);
            $mFoot.find('#vas285-mclose').on('click', closeModal);
        }

        var LINE_COLS = [
            { key: 'no', label: label('VAS_285_ColLine', 'Line'), w: .35, align: 'right' },
            { key: 'product', label: label('VAS_285_ColProduct', 'Product'), w: 1.5 },
            { key: 'attr', label: label('VAS_285_ColAttribute', 'Attribute'), w: 1.1 },
            { key: 'uom', label: label('VAS_285_ColUom', 'UoM'), w: .5 },
            { key: 'ordered', label: label('VAS_285_ColOrdered', 'Ordered'), w: .7, align: 'right' },
            { key: 'delivered', label: label('VAS_285_ColDelivered', 'Delivered'), w: .7, align: 'right' },
            { key: 'pending', label: label('VAS_285_ColPending', 'Pending'), w: .7, align: 'right' },
            { key: 'instock', label: label('VAS_285_ColInStock', 'In stock'), w: .7, align: 'right' },
            { key: 'rate', label: label('VAS_285_ColRate', 'Rate'), w: .7, align: 'right' },
            { key: 'amount', label: label('VAS_285_ColAmount', 'Amount'), w: .9, align: 'right' },
            { key: 'status', label: label('VAS_285_ColLineStatus', 'Line status'), w: 1 }
        ];

        function drawLineTable(tableId) {
            var el = document.getElementById(tableId);
            if (!el || !lineState) { return; }

            // VAS163 2026-11-25: Sr 281 Attribute column only when some line of the order has one.
            var cols = LINE_COLS.filter(function (c) { return lineState.showAttribute || c.key !== 'attr'; });
            var tpl = cols.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            if (lineState.page > pages - 1) { lineState.page = pages - 1; }
            var start = lineState.page * lineState.size;
            var slice = lineState.lines.slice(start, start + lineState.size);

            var head = '<div class="vas285-mrow vas285-mhead-row" style="grid-template-columns:' + tpl + '">' +
                cols.map(function (c) { return '<span class="vas285-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = slice.map(function (line) {
                // VAS163 2026-11-25: Sr 280 Ordered / Delivered / Pending / In stock / Line status only for
                // Item-type products - charges and other product types show a dash and no status (as VAS_288).
                // Sr 282 quantities in the line UOM (its precision); In stock stays in the base UOM.
                var isItem = !!line.IsItem;
                var st = isItem ? lineStatus(line) : null;
                var stockText = formatQty(line.FreeStock, line.BaseUomPrecision);
                if (line.BaseUomName && line.BaseUomName !== line.UomName) { stockText += ' ' + line.BaseUomName; }
                var cells = [
                    cellHtml(String(line.LineNo), 'vas285-c-std', 'right'),
                    cellHtml(line.ProductName, 'vas285-c-prim'),
                    lineState.showAttribute ? cellHtml(line.HasAttribute ? line.AttributeText : '', 'vas285-c-std') : '',
                    cellHtml(line.UomName, 'vas285-c-std'),
                    cellHtml(isItem ? formatQty(line.QtyOrdered, line.UomPrecision) : '—', 'vas285-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyDelivered, line.UomPrecision) : '—', 'vas285-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyPending, line.UomPrecision) : '—', 'vas285-c-prim', 'right'),
                    cellHtml(isItem ? stockText : '—', (isItem && Number(line.QtyShort) > 0 ? 'vas285-c-short' : 'vas285-c-ok'), 'right'),
                    cellHtml(formatMoney(line.Rate, lineState.order.CurrencySymbol || '', Math.max(2, (typeof lineState.order.CurrencyPrecision === 'number') ? lineState.order.CurrencyPrecision : 2), lineState.order.CurrencyIso || ''), 'vas285-c-std', 'right'),
                    cellHtml(formatMoney(line.Amount, lineState.order.CurrencySymbol || '', lineState.order.CurrencyPrecision, lineState.order.CurrencyIso || ''), 'vas285-c-emph', 'right')
                ].join('') + (st
                    ? '<span class="vas285-cell"><span class="vas285-chip ' + st.cls + '" title="' + escapeHtml(st.text) + '">' + escapeHtml(st.text) + '</span></span>'
                    : '<span class="vas285-cell"></span>');
                return '<div class="vas285-mrow" style="grid-template-columns:' + tpl + '">' + cells + '</div>';
            }).join('');

            var showingLabel = label('VAS_285_Showing', 'Showing') + ' ' + (lineState.lines.length ? (start + 1) : 0) + '–' + (start + slice.length) + ' ' + label('VAS_285_Of', 'of') + ' ' + lineState.lines.length;

            var foot = '<div class="vas285-mtfoot"><span class="vas285-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas285-pager">' +
                        '<button type="button" class="vas285-pbtn" data-table="lines" data-dir="-1"' + (lineState.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_285_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas285-ptxt">' + (lineState.page + 1) + ' ' + escapeHtml(label('VAS_285_Of', 'of')) + ' ' + pages + '</span>' +
                        '<button type="button" class="vas285-pbtn" data-table="lines" data-dir="1"' + (lineState.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_285_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas285-mbody-rows">' + body + '</div>' + foot;
        }

        /* Sizes each visible table's rows-per-page to the space actually left in
           the modal body, so the body never grows an inner scrollbar. */
        function fitTable(id, currentSize, onResize) {
            var el = document.getElementById(id);
            if (!el) { return; }
            var avail = el.clientHeight;
            if (avail < 40) { return; }
            var head = el.querySelector('.vas285-mhead-row');
            var foot = el.querySelector('.vas285-mtfoot');
            var row = el.querySelector('.vas285-mbody-rows .vas285-mrow');
            if (!head || !row) { return; }
            var rowHeight = row.getBoundingClientRect().height || 30;
            var used = head.getBoundingClientRect().height + (foot ? foot.getBoundingClientRect().height + 8 : 0);
            var n = Math.floor((avail - used) / rowHeight);
            n = Math.max(MIN_ROWS_PER_PAGE, Math.min(MAX_ROWS_PER_PAGE, n));
            if (n !== currentSize) { onResize(n); }
        }

        function fitAllTables() {
            if (!$mask.hasClass('is-open')) { return; }

            if (prodState) {
                fitTable('vas285-docstbl', prodState.docs.size, function (n) {
                    var docs = prodState.docs;
                    var newPages = Math.max(1, Math.ceil(docs.total / n));
                    var page = Math.min(docs.page, newPages - 1);
                    fetchProductOrders(prodState.productId, page, n, function (ok, total, rows) {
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
            loadTopProducts();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            var ns = '.vas285-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget') + '-' + instanceTag;
            $(document).off(ns);
            $(window).off(ns);
            if ($mask) { $mask.remove(); }
            $root.remove();
        };

        // Sr 8.28: a refresh also re-arms the widget's handlers and re-creates the modal
        // shell if the host removed it, so the widget stays clickable after "refresh all".
        this.refreshWidget = function () {
            if (!$mask || !$.contains(document.body, $mask[0])) { createModal(); }
            if ($shell && !$.contains($root[0], $shell[0])) { $root.append($shell); }
            bindWidgetEvents();
            loadTopProducts();
        };
    };

    VAS.VAS_285_TopProductsWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_285_TopProductsWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_285_TopProductsWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_285_TopProductsWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_285_TopProductsWidget.prototype.dispose = function () {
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
