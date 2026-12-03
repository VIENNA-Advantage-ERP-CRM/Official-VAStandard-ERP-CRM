/**
 * VAS_288 SO Queue Widget (Sales Order dashboard, 6x3 primary operational work queue)
 * Purpose - The dashboard's main working list: live Sales Orders for a selected
 *           promised-delivery Month/Year, sorted by DatePromised ascending (the
 *           next thing due always leads page 1). Live = IsActive='Y', IsSOTrx='Y',
 *           non-return, non-quotation, DocStatus IN ('DR','IP','CO') only - Closed,
 *           Voided and Reversed are excluded entirely since this is an operational
 *           queue, not a value report. Six rows per page.
 *
 *           UI FIELD NAMES (21_SO_Queue_Claude_Development_Prompt.txt CONFIRMED):
 *           table headers use exact schema terminology (Document No. / Date Ordered
 *           / Business Partner / Warehouse / Quotation No. / Sales Rep / Date
 *           Promised / SubTotal / Document Status), never the generic mock labels.
 *           The Document Status column shows the RAW DocStatus vocabulary only
 *           (Drafted / In Progress / Completed) - never a delivery-progress label;
 *           delivery progress is a different concept that still lives inside the
 *           shared record modal's own "Delivery status" stat card. Quotation No.
 *           comes from C_Order.C_Order_Quotation -&gt; the source quotation's own
 *           DocumentNo, rendering an em dash for a direct order with none.
 *
 * Design  - 21-so-queue.html / .md: glass 6x3 tile, header with title + subtitle +
 *           a Month/Year period filter (stopPropagation so it never also triggers
 *           a row's click handler), a CSS-grid data table (9 columns, header and
 *           body sharing one identical grid-template-columns string) with 7 rows
 *           per page, and a footer pager. The whole row (not just Document No.) is
 *           the click target and opens that order's shared record-preview modal
 *           DIRECTLY - there is no intermediate list, matching VAS_286's pattern
 *           (no back button, since there is nothing to go back to at the top level).
 *
 * Backend - VAS_288_SOQueueWidget/GetQueue            (GET month,year,page,size -> paginated live queue)
 *           VAS_288_SOQueueWidget/GetSalesOrderDetail (GET id -> order + lines)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                                                          | Message Key
 * ----+------------------------------------------------------------------------+--------------------------------
 *  1  | SO Queue                                                              | VAS_288_Title
 *  2  | Live sales orders by promised delivery date                          | VAS_288_Subtitle
 *  3  | click a row to open the SO                                           | VAS_288_ClickRowHint
 *  4  | No live Sales Orders promised in                                     | VAS_288_ZeroStatePrefix
 *  5  | SO Queue unavailable                                                 | VAS_288_ErrorState
 *  6  | Document No.                                                         | VAS_288_ColDocumentNo
 *  7  | Date Ordered                                                         | VAS_288_ColDateOrdered
 *  8  | Business Partner                                                     | VAS_288_ColBusinessPartner
 *  9  | Warehouse                                                            | VAS_288_ColWarehouse
 * 10  | Quotation No.                                                        | VAS_288_ColQuotationNo
 * 11  | Sales Rep                                                            | VAS_288_ColSalesRep
 * 12  | Date Promised                                                        | VAS_288_ColDatePromised
 * 13  | SubTotal                                                             | VAS_288_ColSubTotal
 * 14  | Document Status                                                      | VAS_288_ColDocumentStatus
 * 15  | Drafted                                                              | VAS_288_StatusDrafted
 * 16  | In Progress                                                          | VAS_288_StatusInProgress
 * 17  | Completed                                                            | VAS_288_StatusCompleted
 * 18  | Back                                                                 | VAS_288_Back
 * 19  | Close                                                                | VAS_288_Close
 * 20  | Customer                                                             | VAS_288_Customer
 * 21  | SO date                                                              | VAS_288_SoDate
 * 22  | Date promised                                                        | VAS_288_DatePromised
 * 23  | SO value                                                             | VAS_288_SoValue
 * 24  | Ship from                                                            | VAS_288_ShipFrom
 * 25  | Delivery mode                                                        | VAS_288_DeliveryMode
 * 26  | Document status                                                      | VAS_288_DocumentStatus
 * 27  | Delivery status                                                      | VAS_288_DeliveryStatus
 * 28  | Sales order lines                                                    | VAS_288_SalesOrderLines
 * 29  | Line                                                                 | VAS_288_ColLine
 * 30  | Product                                                              | VAS_288_ColProduct
 * 31  | Attribute                                                            | VAS_288_ColAttribute
 * 32  | UoM                                                                  | VAS_288_ColUom
 * 33  | Ordered                                                              | VAS_288_ColOrdered
 * 34  | Delivered                                                            | VAS_288_ColDelivered
 * 35  | Pending                                                              | VAS_288_ColPending
 * 36  | In stock                                                             | VAS_288_ColInStock
 * 37  | Rate                                                                 | VAS_288_ColRate
 * 38  | Amount                                                               | VAS_288_ColLineAmount
 * 39  | Line status                                                          | VAS_288_ColLineStatus
 * 40  | Delivered                                                            | VAS_288_DeliveryFull
 * 41  | Partially delivered                                                  | VAS_288_DeliveryPartial
 * 42  | Not delivered                                                        | VAS_288_DeliveryNone
 * 43  | Partly delivered                                                     | VAS_288_LinePartial
 * 44  | In process                                                           | VAS_288_LineInProcess
 * 45  | lines                                                                | VAS_288_LinesSuffix
 * 46  | qty ordered                                                          | VAS_288_QtyOrderedSuffix
 * 47  | qty short of stock                                                   | VAS_288_QtyShortSuffix
 * 48  | Previous page                                                        | VAS_288_PrevPage
 * 49  | Next page                                                            | VAS_288_NextPage
 * 50  | of                                                                   | VAS_288_Of
 * 51  | Showing                                                              | VAS_288_Showing
 * 52  | Search is unavailable right now. Try again in a moment.              | VAS_288_LoadError
 * 53  | Month                                                                | VAS_288_Month
 * 54  | Year                                                                 | VAS_288_Year
 * 55  | Open Record (VAS163 2026-11-20: Sr 229)                              | VAS_288_OpenRecord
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


    var WIDGET_PAGE_SIZE = 6;   // rows per widget page
    var MAX_ROWS_PER_PAGE = 10;
    var MIN_ROWS_PER_PAGE = 2;
    var ZOOM_WINDOW_NAME = 'VAS_SalesOrder'; // VAS163 2026-11-20: Sr 229 (as VAS_279)
    var MIN_YEAR = 2024;
    var YEAR_SPAN = 3;

    // Header row + every body row share this exact grid-template-columns string
    // (design.md §11, preserved from the mock): Document No. / Date Ordered /
    // Business Partner / Warehouse / Quotation No. / Sales Rep / Date Promised /
    // SubTotal / Document Status.
    var TABLE_TEMPLATE = 'minmax(0,1.1fr) minmax(0,.8fr) minmax(0,1.6fr) minmax(0,1.1fr) minmax(0,.9fr) minmax(0,1.2fr) minmax(0,.85fr) minmax(0,.9fr) minmax(0,1.1fr)';

    // Only DR/IP/CO ever appear in this widget's own query - the exact confirmed
    // mapping, never the generic delivery-progress vocabulary used elsewhere.
    var STATUS_META = {
        DR: { fallback: 'Drafted', cls: 'vas288-chip-neutral' },
        IP: { fallback: 'In Progress', cls: 'vas288-chip-prop' },
        CO: { fallback: 'Completed', cls: 'vas288-chip-ok' }
    };

    var now = new Date();
    var CUR_M = now.getMonth();
    var CUR_Y = now.getFullYear();

    /* Keep --dash-inline-size on :root equal to the dashboard container's current
       pixel width so the widget clamp resolves against the dashboard's visible
       width, not the viewport. A single document-level ResizeObserver serves every
       widget (matches VAS_269-287). */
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

    VAS.VAS_288_SOQueueWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas288-root">');
        var $shell, $tbody, $helper, $pageTxt, $prevBtn, $nextBtn, $monthSel, $yearSel;
        var $mask, $modal, $mHead, $mTitle, $mSub, $mBack, $mBody, $mFoot;

        var SELF_ENDPOINT = 'VAS_288_SOQueueWidget/';

        var listState = 'loading'; // 'loading' | 'ready' | 'error'
        var currency = { iso: '', symbol: '', precision: null }; // VAS163: base currency from GetQueue
        var docsState = { page: 0, size: WIDGET_PAGE_SIZE, total: 0, rows: [] };

        var lineState = null; // { order, lines, page, size, showAttribute }
        var zoomWindowId = 0; // VAS163 2026-11-20: Sr 229 cached Sales Order window id (VAS.ZoomUtil)

        // Translated texts, loaded once per widget instance (see loadMessages()).
        var translatedTexts = null;

        function loadMessages() {
            var elements = [
                'VAS_288_Title', 'VAS_288_Subtitle', 'VAS_288_Month', 'VAS_288_Year', 'VAS_288_ColDocumentNo',
                'VAS_288_ColDateOrdered', 'VAS_288_ColBusinessPartner', 'VAS_288_ColWarehouse',
                'VAS_288_ColQuotationNo', 'VAS_288_ColSalesRep', 'VAS_288_ColDatePromised', 'VAS_288_ColSubTotal',
                'VAS_288_ColDocumentStatus', 'VAS_288_PrevPage', 'VAS_288_NextPage', 'VAS_288_ErrorState',
                'VAS_288_ZeroStatePrefix', 'VAS_288_StatusDrafted', 'VAS_288_StatusInProgress',
                'VAS_288_StatusCompleted', 'VAS_288_Showing', 'VAS_288_Of', 'VAS_288_ClickRowHint', 'VAS_288_Close',
                'VAS_288_LoadError', 'VAS_288_DeliveryFull', 'VAS_288_LinePartial', 'VAS_288_LineInProcess',
                'VAS_288_Customer', 'VAS_288_SoDate', 'VAS_288_DatePromised', 'VAS_288_SoValue', 'VAS_288_ShipFrom',
                'VAS_288_DeliveryMode', 'VAS_288_DocumentStatus', 'VAS_288_DeliveryStatus', 'VAS_288_SalesOrderLines',
                'VAS_288_LinesSuffix', 'VAS_288_QtyOrderedSuffix', 'VAS_288_QtyShortSuffix', 'VAS_288_ColLine',
                'VAS_288_ColProduct', 'VAS_288_ColAttribute', 'VAS_288_ColUom', 'VAS_288_ColOrdered',
                'VAS_288_ColDelivered', 'VAS_288_ColPending', 'VAS_288_ColInStock', 'VAS_288_ColRate',
                'VAS_288_ColLineAmount', 'VAS_288_ColLineStatus',
                // VAS163 2026-11-20: Sr 222 / Sr 229
                'VAS_288_DeliveryPartial', 'VAS_288_OpenRecord'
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
            if (name === 'prev') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg>';
            }
            if (name === 'next') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>';
            }
            return '';
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // Base (accounting-schema) currency sent by the server with the GetQueue payload.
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

        // VAS163 2026-11-20: Sr 226 / Sr 244 quantity in the browser culture with its UOM's precision
        // (C_UOM.StdPrecision from the server) - no rounding to a whole number (e.g. 1,500.5 ml).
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
        // yyyy-MM-dd parsed by parts (local date, no UTC shift).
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
            return d.toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short' });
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
            var display = (value === null || value === undefined || value === '') ? '—' : value;
            return '<span class="vas288-cell' + (align === 'right' ? ' right' : '') + ' ' + cls + '" title="' + escapeHtml(value == null ? '' : value) + '">' + escapeHtml(display) + '</span>';
        }

        function statTile(l, v) {
            return '<div class="vas288-mstat"><div class="l">' + escapeHtml(l) + '</div><div class="v" title="' + escapeHtml(v) + '">' + escapeHtml(v) + '</div></div>';
        }

        /* ============================================================
         * Widget shell: header (title/subtitle + Month/Year filter) + queue table + pager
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
            $shell = $('<div class="vas288-shell"></div>');

            var $head = $('<div class="vas288-head"></div>');
            var $htxt = $('<div class="vas288-head-txt"></div>');
            $htxt.append('<p class="vas288-title">' + escapeHtml(label('VAS_288_Title', 'SO Queue')) + '</p>');
            $htxt.append('<p class="vas288-sub">' + escapeHtml(label('VAS_288_Subtitle', 'Live sales orders by promised delivery date')) + '</p>');

            var $filter = $('<div class="vas288-mfilter"></div>');
            $monthSel = $('<select class="vas288-msel" aria-label="' + escapeHtml(label('VAS_288_Month', 'Month')) + '"></select>');
            $yearSel = $('<select class="vas288-msel" aria-label="' + escapeHtml(label('VAS_288_Year', 'Year')) + '"></select>');
            fillMonthSelect($monthSel);
            fillYearSelect($yearSel);
            $filter.append($monthSel, $yearSel);

            $head.append($htxt, $filter);

            var $tbl = $('<div class="vas288-tbl"></div>');
            var $thead = $('<div class="vas288-trow vas288-thead"></div>').css('grid-template-columns', TABLE_TEMPLATE);
            $thead.html([
                { l: label('VAS_288_ColDocumentNo', 'Document No.'), right: false },
                { l: label('VAS_288_ColDateOrdered', 'Date Ordered'), right: false },
                { l: label('VAS_288_ColBusinessPartner', 'Business Partner'), right: false },
                { l: label('VAS_288_ColWarehouse', 'Warehouse'), right: false },
                { l: label('VAS_288_ColQuotationNo', 'Quotation No.'), right: false },
                { l: label('VAS_288_ColSalesRep', 'Sales Rep'), right: false },
                { l: label('VAS_288_ColDatePromised', 'Date Promised'), right: false },
                { l: label('VAS_288_ColSubTotal', 'SubTotal'), right: true },
                { l: label('VAS_288_ColDocumentStatus', 'Document Status'), right: false }
            ].map(function (c) {
                return '<span class="vas288-cell' + (c.right ? ' right' : '') + '" title="' + escapeHtml(c.l) + '">' + escapeHtml(c.l) + '</span>';
            }).join(''));

            $tbody = $('<div class="vas288-tbody"></div>');
            $tbl.append($thead, $tbody);

            var $foot = $('<div class="vas288-wfoot"></div>');
            $helper = $('<span class="vas288-helper"></span>');
            var $pager = $('<div class="vas288-pager"></div>');
            $prevBtn = $('<button type="button" class="vas288-pbtn" aria-label="' + escapeHtml(label('VAS_288_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>');
            $pageTxt = $('<span class="vas288-ptxt"></span>');
            $nextBtn = $('<button type="button" class="vas288-pbtn" aria-label="' + escapeHtml(label('VAS_288_NextPage', 'Next page')) + '">' + icon('next') + '</button>');
            $pager.append($prevBtn, $pageTxt, $nextBtn);
            $foot.append($helper, $pager);

            $shell.append($head, $tbl, $foot);
            $root.append($shell);

            $monthSel.on('click', function (event) { event.stopPropagation(); });
            $yearSel.on('click', function (event) { event.stopPropagation(); });
            $monthSel.on('change', function () { loadQueue(0); });
            $yearSel.on('change', function () { loadQueue(0); });

            $prevBtn.on('click', function () { turnWidgetPage(-1); });
            $nextBtn.on('click', function () { turnWidgetPage(1); });

            $tbody.on('click', function (event) {
                var row = event.target.closest ? event.target.closest('[data-so]') : null;
                if (row) { openRecordModal(Number(row.getAttribute('data-so'))); }
            });
        }

        function skeletonRows() {
            var tpl = TABLE_TEMPLATE;
            var rows = '';
            for (var i = 0; i < WIDGET_PAGE_SIZE; i++) {
                rows += '<div class="vas288-trow" style="grid-template-columns:' + tpl + ';cursor:default">' +
                    '<span class="vas288-cell"><span class="vas288-skel-cell" style="width:70%"></span></span>' +
                    '<span class="vas288-cell"><span class="vas288-skel-cell" style="width:55%"></span></span>' +
                    '<span class="vas288-cell"><span class="vas288-skel-cell" style="width:80%"></span></span>' +
                    '<span class="vas288-cell"><span class="vas288-skel-cell" style="width:60%"></span></span>' +
                    '<span class="vas288-cell"><span class="vas288-skel-cell" style="width:50%"></span></span>' +
                    '<span class="vas288-cell"><span class="vas288-skel-cell" style="width:65%"></span></span>' +
                    '<span class="vas288-cell"><span class="vas288-skel-cell" style="width:55%"></span></span>' +
                    '<span class="vas288-cell right"><span class="vas288-skel-cell" style="width:50%;margin-left:auto"></span></span>' +
                    '<span class="vas288-cell"><span class="vas288-skel-cell" style="width:45%"></span></span>' +
                '</div>';
            }
            return rows;
        }

        function loadQueue(page) {
            listState = 'loading';
            renderWidget();

            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetQueue',
                type: 'GET', dataType: 'json', cache: false,
                data: { month: selectedMonth(), year: selectedYear(), page: page, size: WIDGET_PAGE_SIZE },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error) { listState = 'error'; }
                    else {
                        listState = 'ready';
                        applyCurrency(parsed);
                        docsState.page = page;
                        docsState.total = Number(parsed.Total || 0);
                        docsState.rows = parsed.Rows || [];
                    }
                    renderWidget();
                },
                error: function () {
                    listState = 'error';
                    renderWidget();
                }
            });
        }

        function renderWidget() {
            if (listState === 'loading') {
                $tbody.html(skeletonRows());
                $helper.text('');
                $pageTxt.text('');
                $prevBtn.prop('disabled', true);
                $nextBtn.prop('disabled', true);
                return;
            }
            if (listState === 'error') {
                $tbody.html('<div class="vas288-empty">' + escapeHtml(label('VAS_288_ErrorState', 'SO Queue unavailable')) + '</div>');
                VASSONet.retry($root, $self);
                $helper.text('');
                $pageTxt.text('');
                $prevBtn.prop('disabled', true);
                $nextBtn.prop('disabled', true);
                return;
            }

            if (docsState.total <= 0) {
                $tbody.html('<div class="vas288-empty">' + escapeHtml(label('VAS_288_ZeroStatePrefix', 'No live Sales Orders promised in') + ' ' + periodLabel()) + '</div>');
                $helper.text('');
                $pageTxt.text('');
                $prevBtn.prop('disabled', true);
                $nextBtn.prop('disabled', true);
                return;
            }

            var tpl = TABLE_TEMPLATE;
            $tbody.html(docsState.rows.map(function (row) {
                // VAS163 2026-11-20: Sr 231 every DocStatus is listed - DR/IP/CO keep their keys, any other
                // status shows the server's AD_Ref_List label (DocumentStatusName).
                var st = STATUS_META[row.DocumentStatus];
                var statusLabel = st
                    ? label(row.DocumentStatus === 'DR' ? 'VAS_288_StatusDrafted' : row.DocumentStatus === 'IP' ? 'VAS_288_StatusInProgress' : 'VAS_288_StatusCompleted', st.fallback)
                    : (row.DocumentStatusName || row.DocumentStatus);
                if (!st) { st = { cls: 'vas288-chip-neutral' }; }
                // VAS163 2026-11-20: Sr 244 dates with the year, browser culture.
                return '<button type="button" class="vas288-trow" style="grid-template-columns:' + tpl + '" data-so="' + row.SalesOrderId + '">' +
                    '<span class="vas288-cell vas288-c-link" title="' + escapeHtml(row.DocumentNo) + '">' + escapeHtml(row.DocumentNo) + '</span>' +
                    cellHtml(formatDateFull(row.DateOrdered), 'vas288-c-std') +
                    cellHtml(row.BusinessPartner, 'vas288-c-std') +
                    cellHtml(row.Warehouse || '—', 'vas288-c-dark') +
                    cellHtml(row.QuotationNo, 'vas288-c-std') +
                    cellHtml(row.SalesRep || '—', 'vas288-c-dark') +
                    cellHtml(formatDateFull(row.DatePromised), 'vas288-c-std') +
                    // VAS163 2026-11-11: Row 93 - SubTotal with the order's price-list currency (server CurrencySymbol/Iso/Precision).
                    cellHtml(formatDocAmount(row.SubTotal, row.CurrencyIso || '', row.CurrencySymbol || '', row.CurrencyPrecision), 'vas288-c-emph', 'right') +
                    '<span class="vas288-cell" title="' + escapeHtml(statusLabel) + '"><span class="vas288-chip ' + st.cls + '">' + escapeHtml(statusLabel) + '</span></span>' +
                '</button>';
            }).join(''));

            var pages = Math.max(1, Math.ceil(docsState.total / docsState.size));
            var start = docsState.page * docsState.size;
            var helperText = label('VAS_288_Showing', 'Showing') + ' ' + (start + 1) + '–' + (start + docsState.rows.length) + ' ' + label('VAS_288_Of', 'of') + ' ' + docsState.total + ' · ' + label('VAS_288_ClickRowHint', 'click a row to open the SO');
            $helper.attr('title', helperText).text(helperText);
            $pageTxt.text((docsState.page + 1) + ' ' + label('VAS_288_Of', 'of') + ' ' + pages);
            $prevBtn.prop('disabled', docsState.page === 0);
            $nextBtn.prop('disabled', docsState.page >= pages - 1);
        }

        function turnWidgetPage(dir) {
            var pages = Math.max(1, Math.ceil(docsState.total / docsState.size));
            var next = Math.min(pages - 1, Math.max(0, docsState.page + dir));
            if (next === docsState.page) { return; }
            loadQueue(next);
        }

        /* ============================================================
         * Record modal - opened DIRECTLY by a row click. There is no parent/
         * documents-list modal for this widget, so the back button never shows.
         * ============================================================ */
        function createModal() {
            $mask = $('<div class="vas288-mask" role="dialog" aria-modal="true"></div>');
            $modal = $('<div class="vas288-modal"></div>');
            $mHead = $('<div class="vas288-mhead"></div>');
            var $htxt = $('<div class="vas288-htxt"></div>');
            $mBack = $('<button type="button" class="vas288-xbtn" hidden></button>');
            var $titleWrap = $('<div></div>');
            $mTitle = $('<h2></h2>');
            $mSub = $('<div class="vas288-msub"></div>');
            $titleWrap.append($mTitle, $mSub);
            $htxt.append($mBack, $titleWrap);
            var $closeBtn = $('<button type="button" class="vas288-xbtn" aria-label="' + escapeHtml(label('VAS_288_Close', 'Close')) + '">' + icon('close') + '</button>');
            $mHead.append($htxt, $closeBtn);

            $mBody = $('<div class="vas288-mbody"></div>');
            $mFoot = $('<div class="vas288-mfoot"></div>');

            $modal.append($mHead, $mBody, $mFoot);
            $mask.append($modal);
            $('body').append($mask);

            $closeBtn.on('click', closeModal);
            $mBody.on('click', function (event) {
                var pageBtn = event.target.closest ? event.target.closest('[data-dir]') : null;
                if (pageBtn) { turnLinePage(Number(pageBtn.getAttribute('data-dir'))); }
            });
        }

        function bindDocumentLevelEvents() {
            var ns = '.vas288-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');

            $(window).on('resize' + ns, function () {
                if ($mask.hasClass('is-open')) { fitLineTable(); }
            });
        }

        function closeModal() {
            $mask.removeClass('is-open');
            lineState = null;
        }

        /* VAS163 2026-11-20: Sr 229 opens the Sales Order record - same navigation as VAS_279 / VAS_271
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

        function showLoading() {
            $mTitle.text('…');
            $mSub.text('');
            $mBody.html('<div class="vas288-mstate">…</div>');
            $mFoot.html('');
            $mask.addClass('is-open');
        }

        function showLoadError() {
            $mBody.html('<div class="vas288-mstate">' + escapeHtml(label('VAS_288_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
        }

        function lineStatus(line) {
            if (line.QtyDelivered >= line.QtyOrdered && line.QtyOrdered > 0) { return { text: label('VAS_288_DeliveryFull', 'Delivered'), cls: 'vas288-chip-info' }; }
            // VAS163 2026-11-20: Sr 222 the existing "Partially delivered" key (also used by the Delivery status card).
            if (line.QtyDelivered > 0) { return { text: label('VAS_288_DeliveryPartial', 'Partially delivered'), cls: 'vas288-chip-warn' }; }
            return { text: label('VAS_288_LineInProcess', 'In process'), cls: 'vas288-chip-neutral' };
        }

        function openRecordModal(orderId) {
            showLoading();

            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetSalesOrderDetail',
                type: 'GET', dataType: 'json', cache: false,
                data: { id: orderId },
                success: function (res) {
                    var parsed = parseResponse(res);
                    var order = parsed && parsed.Order;
                    if (parsed.Error || !order || !order.SalesOrderId) { showLoadError(); return; }
                    renderRecordModal(order, parsed.Lines || []);
                },
                error: function () { showLoadError(); }
            });
        }

        function renderRecordModal(order, lines) {
            $mTitle.text(order.SalesOrderNumber);
            $mSub.text([order.CustomerName, formatDateFull(order.SalesOrderDate), order.DocumentStatus].filter(function (p) { return p; }).join(' · ')); // VAS163 2026-11-20: Sr 244 date with year

            // VAS163 2026-11-20: Sr 220 / Sr 221 the cards use the existing "Date Ordered" / "Warehouse"
            // keys of the list columns (was VAS_288_SoDate "SO date" / VAS_288_ShipFrom "Ship from").
            // Sr 230: OrderValue is sent without tax by the server.
            var statsHtml = '<div class="vas288-mstats">' +
                statTile(label('VAS_288_Customer', 'Customer'), order.CustomerName) +
                statTile(label('VAS_288_ColDateOrdered', 'Date Ordered'), formatDateFull(order.SalesOrderDate)) +
                statTile(label('VAS_288_DatePromised', 'Date promised'), formatDateFull(order.DatePromised)) +
                statTile(label('VAS_288_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || '')) +
                statTile(label('VAS_288_ColWarehouse', 'Warehouse'), order.WarehouseName) +
                statTile(label('VAS_288_DeliveryMode', 'Delivery mode'), order.DeliveryMode) +
                statTile(label('VAS_288_DocumentStatus', 'Document status'), order.DocumentStatus) +
                statTile(label('VAS_288_DeliveryStatus', 'Delivery status'), order.DeliveryStatus) +
            '</div>';

            var secHtml = '<div class="vas288-msec">' + escapeHtml(label('VAS_288_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(statsHtml + secHtml + '<div class="vas288-mtwrap"><div class="vas288-mtbl" id="vas288-linetbl"></div></div>');

            // VAS163 2026-11-20: Sr 225 the Attribute column only when a line has an attribute set instance.
            var showAttribute = lines.some(function (l) { return !!l.HasAttribute; });
            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, showAttribute: showAttribute };
            drawLineTable();

            // VAS163 2026-11-20: Sr 224 Item-type product lines only (charges / other types left out);
            // quantities are in each line's UOM, the shortage is computed on the server (QtyShort).
            var qtyOrdered = 0, qtyShort = 0, qtyPrecision = 0;
            lines.forEach(function (line) {
                if (!line.IsItem) { return; }
                qtyOrdered += Number(line.QtyOrdered) || 0;
                qtyShort += Number(line.QtyShort) || 0;
                qtyPrecision = Math.max(qtyPrecision, Number(line.UomPrecision) || 0);
            });
            var footNote = lines.length + ' ' + label('VAS_288_LinesSuffix', 'lines') +
                ' · ' + formatQty(qtyOrdered, qtyPrecision) + ' ' + label('VAS_288_QtyOrderedSuffix', 'qty ordered') +
                ' · ' + order.DeliveryStatus +
                (qtyShort > 0 ? ' · ' + formatQty(qtyShort, qtyPrecision) + ' ' + label('VAS_288_QtyShortSuffix', 'qty short of stock') : '');

            // VAS163 2026-11-20: Sr 229 "Open Record" next to Close opens the order in the Sales Order window.
            // VAS163 2026-11-25: Sr 306 same styling and order as SO Pending for Payment: Close, then the filled Open Record.
            $mFoot.html('<span class="vas288-foot-note">' + escapeHtml(footNote) + '</span>' +
                '<span><button type="button" class="vas288-btn" id="vas288-mclose">' + escapeHtml(label('VAS_288_Close', 'Close')) + '</button> ' +
                '<button type="button" class="vas288-btn vas288-btn-primary" id="vas288-mopen">' + escapeHtml(label('VAS_288_OpenRecord', 'Open Record')) + '</button></span>');
            $mFoot.find('#vas288-mopen').on('click', function () { openRecordInWindow(order.SalesOrderId); });
            $mFoot.find('#vas288-mclose').on('click', closeModal);

            requestAnimationFrame(function () { fitLineTable(); requestAnimationFrame(fitLineTable); });
        }

        var LINE_COLS = [
            { key: 'no', label: label('VAS_288_ColLine', 'Line'), w: .35, align: 'right' },
            { key: 'product', label: label('VAS_288_ColProduct', 'Product'), w: 1.5 },
            { key: 'attr', label: label('VAS_288_ColAttribute', 'Attribute'), w: 1.1 },
            { key: 'uom', label: label('VAS_288_ColUom', 'UoM'), w: .5 },
            { key: 'ordered', label: label('VAS_288_ColOrdered', 'Ordered'), w: .7, align: 'right' },
            { key: 'delivered', label: label('VAS_288_ColDelivered', 'Delivered'), w: .7, align: 'right' },
            { key: 'pending', label: label('VAS_288_ColPending', 'Pending'), w: .7, align: 'right' },
            { key: 'instock', label: label('VAS_288_ColInStock', 'In stock'), w: .7, align: 'right' },
            { key: 'rate', label: label('VAS_288_ColRate', 'Rate'), w: .7, align: 'right' },
            { key: 'amount', label: label('VAS_288_ColLineAmount', 'Amount'), w: .9, align: 'right' },
            { key: 'status', label: label('VAS_288_ColLineStatus', 'Line status'), w: 1 }
        ];

        function drawLineTable() {
            var el = ($mask ? $mask.find('#vas288-linetbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el || !lineState) { return; }

            // VAS163 2026-11-20: Sr 225 Attribute column only when some line of the order has one.
            var cols = LINE_COLS.filter(function (c) { return lineState.showAttribute || c.key !== 'attr'; });
            var tpl = cols.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            if (lineState.page > pages - 1) { lineState.page = pages - 1; }
            var start = lineState.page * lineState.size;
            var slice = lineState.lines.slice(start, start + lineState.size);

            var head = '<div class="vas288-mrow vas288-mhead-row" style="grid-template-columns:' + tpl + '">' +
                cols.map(function (c) { return '<span class="vas288-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = slice.map(function (line) {
                // VAS163 2026-11-20: Sr 224 Ordered / Delivered / Pending / In stock / Line status only for
                // Item-type products - charges and other product types show a dash and no status.
                // Sr 226 quantities in the line UOM (its precision); Sr 227 In stock in the base UOM.
                var isItem = !!line.IsItem;
                var st = isItem ? lineStatus(line) : null;
                var stockText = formatQty(line.FreeStock, line.BaseUomPrecision);
                if (line.BaseUomName && line.BaseUomName !== line.UomName) { stockText += ' ' + line.BaseUomName; }
                var cells = [
                    cellHtml(String(line.LineNo), 'vas288-c-std', 'right'),
                    cellHtml(line.ProductName, 'vas288-c-prim'),
                    lineState.showAttribute ? cellHtml(line.HasAttribute ? line.AttributeText : '', 'vas288-c-std') : '',
                    cellHtml(line.UomName, 'vas288-c-std'),
                    cellHtml(isItem ? formatQty(line.QtyOrdered, line.UomPrecision) : '', 'vas288-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyDelivered, line.UomPrecision) : '', 'vas288-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyPending, line.UomPrecision) : '', 'vas288-c-prim', 'right'),
                    cellHtml(isItem ? stockText : '', (isItem && Number(line.QtyShort) > 0 ? 'vas288-c-short' : 'vas288-c-ok'), 'right'),
                    cellHtml(formatMoney(line.Rate, lineState.order.CurrencySymbol || '', Math.max(2, (typeof lineState.order.CurrencyPrecision === 'number') ? lineState.order.CurrencyPrecision : 2), lineState.order.CurrencyIso || ''), 'vas288-c-std', 'right'),
                    cellHtml(formatMoney(line.Amount, lineState.order.CurrencySymbol || '', lineState.order.CurrencyPrecision, lineState.order.CurrencyIso || ''), 'vas288-c-emph', 'right')
                ].join('') + (st
                    ? '<span class="vas288-cell"><span class="vas288-chip ' + st.cls + '" title="' + escapeHtml(st.text) + '">' + escapeHtml(st.text) + '</span></span>'
                    : '<span class="vas288-cell"></span>');
                return '<div class="vas288-mrow" style="grid-template-columns:' + tpl + '">' + cells + '</div>';
            }).join('');

            var showingLabel = label('VAS_288_Showing', 'Showing') + ' ' + (lineState.lines.length ? (start + 1) : 0) + '–' + (start + slice.length) + ' ' + label('VAS_288_Of', 'of') + ' ' + lineState.lines.length;

            var foot = '<div class="vas288-mtfoot"><span class="vas288-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas288-pager">' +
                        '<button type="button" class="vas288-pbtn" data-dir="-1"' + (lineState.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_288_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas288-ptxt">' + (lineState.page + 1) + ' ' + escapeHtml(label('VAS_288_Of', 'of')) + ' ' + pages + '</span>' +
                        '<button type="button" class="vas288-pbtn" data-dir="1"' + (lineState.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_288_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas288-mbody-rows">' + body + '</div>' + foot;
        }

        function turnLinePage(dir) {
            if (!lineState) { return; }
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            lineState.page = Math.min(pages - 1, Math.max(0, lineState.page + dir));
            drawLineTable();
        }

        /* Sizes the line table's rows-per-page to the space actually left in the
           modal body, so the body never grows an inner scrollbar. */
        function fitLineTable() {
            if (!$mask.hasClass('is-open') || !lineState) { return; }

            var el = ($mask ? $mask.find('#vas288-linetbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el) { return; }
            var avail = el.clientHeight;
            if (avail < 40) { return; }
            var head = el.querySelector('.vas288-mhead-row');
            var foot = el.querySelector('.vas288-mtfoot');
            var row = el.querySelector('.vas288-mbody-rows .vas288-mrow');
            if (!head || !row) { return; }
            var rowHeight = row.getBoundingClientRect().height || 30;
            var used = head.getBoundingClientRect().height + (foot ? foot.getBoundingClientRect().height + 8 : 0);
            var n = Math.floor((avail - used) / rowHeight);
            n = Math.max(MIN_ROWS_PER_PAGE, Math.min(MAX_ROWS_PER_PAGE, n));
            if (n !== lineState.size) {
                lineState.size = n;
                drawLineTable();
            }
        }

        this.Initalize = function () {
            loadMessages();
            createWidget();
            createModal();
            bindDocumentLevelEvents();
            loadQueue(0);
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            var ns = '.vas288-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');
            $(document).off(ns);
            $(window).off(ns);
            if ($mask) { $mask.remove(); }
            $root.remove();
        };

        this.refreshWidget = function () { loadQueue(docsState.page); };
    };

    VAS.VAS_288_SOQueueWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_288_SOQueueWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_288_SOQueueWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_288_SOQueueWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_288_SOQueueWidget.prototype.dispose = function () {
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
