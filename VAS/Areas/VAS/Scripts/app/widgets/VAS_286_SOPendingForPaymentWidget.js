/**
 * VAS_286 SO Pending for Payment Widget (Sales Order dashboard, 6x2 worklist table)
 * Purpose - The collection worklist: Sales Orders with a real outstanding payment
 *           obligation, sorted oldest payment-due-date first so the most delinquent
 *           rows lead. Header chip totals the amount due across the COMPLETE result
 *           (not just the visible page) and flips to the ok tone the moment nothing
 *           is outstanding.
 *
 *           CRITICAL USER OVERRIDE (19_SO_Pending_For_Payment_Claude_Development_
 *           Prompt.txt): the paired mock's "Delivered against SO, payment not yet
 *           received" framing is NOT the production rule - delivery is never
 *           required. A Sales Order qualifies either because (A) it carries one or
 *           more open completed/closed sales invoices (VA009_OpenAmount > 0 - amount
 *           = summed open amount, due date = earliest invoice DueDate), or (B) no
 *           qualifying invoice exists but its payment term is an advance term
 *           (C_PaymentTerm.VA009_Advance='Y') and GrandTotal less completed linked
 *           receipts is still positive (amount = that difference, due date = the
 *           order date itself - advance is due from booking). A single SO never
 *           carries both rows - invoice basis always wins when it applies.
 *
 * Design  - 19-so-pending-for-payment.html / .md: glass 6x2 tile, header (title +
 *           the overridden subtitle) + a `.chip-risk` "X due" in the right slot, a
 *           CSS-grid data table (7 columns, header and body sharing one identical
 *           grid-template-columns string) with 6 rows per page, and a footer pager.
 *           Per the prompt's UI overrides, the mock's "Delivered on" column is
 *           replaced by "Payment type" (Invoice / Advance); the payment-due cell is
 *           conditional - a plain short date when not yet due, or a `.chip-risk`
 *           reading "Overdue Nd" when it is (never both). The entire row (not just
 *           the SO number) opens that order's record modal DIRECTLY - there is no
 *           intermediate list, matching the shared record/lines modal used by every
 *           other widget on this dashboard.
 *
 * Backend - VAS_286_SOPendingForPaymentWidget/GetPendingPayment    (GET page,size -> ranked page + total due)
 *           VAS_286_SOPendingForPaymentWidget/GetSalesOrderDetail  (GET id -> order + lines)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                                                          | Message Key
 * ----+------------------------------------------------------------------------+--------------------------------
 *  1  | SO Pending for Payment                                                | VAS_286_Title
 *  2  | Outstanding payment against Sales Orders                              | VAS_286_Subtitle
 *  3  | due                                                                   | VAS_286_DueSuffix
 *  4  | All settled                                                           | VAS_286_AllSettledChip
 *  5  | No sales orders awaiting payment                                      | VAS_286_ZeroState
 *  6  | Payment position unavailable                                          | VAS_286_ErrorState
 *  7  | SO No                                                                 | VAS_286_ColSoNo
 *  8  | SO date                                                               | VAS_286_ColSoDate
 *  9  | Customer                                                              | VAS_286_ColCustomer
 * 10  | Warehouse (Sr 8.35; was VAS_286_ColShipFrom "Ship from")               | VAS_286_ColWarehouse
 * --  | Open Record (Sr 8.36)                                                 | VAS_286_OpenRecord
 * 11  | Payment type (column removed 5-Nov row 33; key no longer used)        | VAS_286_ColPaymentType
 * --  | click to sort (5-Nov row 32)                                          | VAS_286_SortHint
 * --  | click a row for the SO (5-Nov row 32, non-default sort)               | VAS_286_ClickRowHint
 * 12  | Payment due                                                           | VAS_286_ColPaymentDue
 * 13  | Amount                                                                | VAS_286_ColAmount
 * 14  | Invoice                                                               | VAS_286_TypeInvoice
 * 15  | Advance                                                               | VAS_286_TypeAdvance
 * 16  | Overdue                                                               | VAS_286_OverduePrefix
 * 17  | oldest due first · click a row for the SO                             | VAS_286_RankedBy
 * 18  | Customer                                                              | VAS_286_Customer
 * 19  | SO date                                                               | VAS_286_SoDate
 * 20  | Date promised                                                         | VAS_286_DatePromised
 * 21  | SO value                                                              | VAS_286_SoValue
 * 22  | (modal card now uses VAS_286_ColWarehouse "Warehouse")                 | VAS_286_ShipFrom
 * 23  | Delivery mode                                                         | VAS_286_DeliveryMode
 * 24  | Document status                                                       | VAS_286_DocumentStatus
 * 25  | Delivery status                                                       | VAS_286_DeliveryStatus
 * 26  | Sales order lines                                                     | VAS_286_SalesOrderLines
 * 27  | Line                                                                  | VAS_286_ColLine
 * 28  | Product                                                               | VAS_286_ColProduct
 * 29  | Attribute                                                             | VAS_286_ColAttribute
 * 30  | UoM                                                                   | VAS_286_ColUom
 * 31  | Ordered                                                               | VAS_286_ColOrdered
 * 32  | Delivered                                                             | VAS_286_ColDelivered
 * 33  | Pending                                                               | VAS_286_ColPending
 * 34  | In stock                                                              | VAS_286_ColInStock
 * 35  | Rate                                                                  | VAS_286_ColRate
 * 36  | Amount                                                                | VAS_286_ColLineAmount
 * 37  | Line status                                                           | VAS_286_ColLineStatus
 * 38  | Delivered                                                             | VAS_286_DeliveryFull
 * 39  | Partially delivered                                                   | VAS_286_DeliveryPartial
 * 40  | Not delivered                                                         | VAS_286_DeliveryNone
 * 41  | Partly delivered                                                      | VAS_286_LinePartial
 * 42  | In process                                                            | VAS_286_LineInProcess
 * 43  | lines                                                                 | VAS_286_LinesSuffix
 * 44  | qty ordered                                                           | VAS_286_QtyOrderedSuffix
 * 45  | qty short of stock                                                    | VAS_286_QtyShortSuffix
 * 46  | Close                                                                 | VAS_286_Close
 * 47  | Previous page                                                         | VAS_286_PrevPage
 * 48  | Next page                                                             | VAS_286_NextPage
 * 49  | of                                                                    | VAS_286_Of
 * 50  | Showing                                                               | VAS_286_Showing
 * 51  | Search is unavailable right now. Try again in a moment.               | VAS_286_LoadError
 * 52  | {0} orders (all pages)                                                | VAS_286_OrdersAllPages
 * 53  | d                                                                     | VAS_286_DaysShort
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

    // Header row + every body row share this exact grid-template-columns string
    // (design.md §11, with the mock's "Delivered on" column replaced by "Payment
    // type" per the prompt's UI override): SO No / SO date / Customer / Ship from /
    // Payment type / Payment due / Amount.
    // 5-Nov row 33: the "Payment type" column was removed, leaving SO No / SO date /
    // Customer / Warehouse / Payment due / Amount.
    // VAS163 2026-11-20: Sr 236 the date columns now carry the year - a little wider.
    var TABLE_TEMPLATE = 'minmax(0,1.1fr) minmax(0,1.1fr) minmax(0,1.6fr) minmax(0,1.1fr) minmax(0,1.1fr) minmax(0,1.1fr)';

    /* Keep --dash-inline-size on :root equal to the dashboard container's current
       pixel width so the widget clamp resolves against the dashboard's visible
       width, not the viewport. A single document-level ResizeObserver serves every
       widget (matches VAS_269-285). */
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

    VAS.VAS_286_SOPendingForPaymentWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas286-root">');
        var $shell, $chip, $tbody, $helper, $pageTxt, $prevBtn, $nextBtn;
        var $mask, $modal, $mHead, $mTitle, $mSub, $mBack, $mBody, $mFoot;

        var SELF_ENDPOINT = 'VAS_286_SOPendingForPaymentWidget/';
        var ZOOM_WINDOW_NAME = 'VAS_SalesOrder';   // same Sales Order window VAS_268 opens
        var zoomWindowId = 0;
        // Per-instance event-namespace suffix (Sr 8.28): disposing an old instance must
        // not unbind the window handlers of a re-created one with the same widget id.
        var instanceTag = 'i' + Math.random().toString(36).slice(2, 9);

        var listState = 'loading'; // 'loading' | 'ready' | 'error'
        var currency = { iso: '', symbol: '', precision: null }; // VAS163: base currency from GetPendingPayment
        var docsState = { page: 0, size: WIDGET_PAGE_SIZE, total: 0, rows: [], totalDue: 0 };
        // 5-Nov row 32: heading sort (server side, so it spans every page). Default
        // keeps the original "oldest payment due first" order.
        var sortState = { by: 'due', dir: 'asc' };
        var $thead;

        var lineState = null; // { order, lines, page, size }

        // Translated texts, loaded once per widget instance (see loadMessages()).
        var translatedTexts = null;

        function loadMessages() {
            var elements = [
                'VAS_286_Title', 'VAS_286_Subtitle', 'VAS_286_PrevPage', 'VAS_286_NextPage', 'VAS_286_ColSoNo',
                'VAS_286_ColSoDate', 'VAS_286_ColCustomer', 'VAS_286_ColWarehouse', 'VAS_286_ColPaymentDue',
                'VAS_286_ColAmount', 'VAS_286_SortHint', 'VAS_286_ErrorState', 'VAS_286_AllSettledChip',
                'VAS_286_ZeroState', 'VAS_286_DueSuffix', 'VAS_286_OrdersAllPages', 'VAS_286_OverduePrefix',
                'VAS_286_DaysShort', 'VAS_286_Showing', 'VAS_286_Of', 'VAS_286_RankedBy', 'VAS_286_ClickRowHint',
                'VAS_286_Close', 'VAS_286_LoadError', 'VAS_286_DeliveryFull', 'VAS_286_LinePartial',
                'VAS_286_LineInProcess', 'VAS_286_Customer', 'VAS_286_SoDate', 'VAS_286_DatePromised',
                'VAS_286_SoValue', 'VAS_286_DeliveryMode', 'VAS_286_DocumentStatus', 'VAS_286_DeliveryStatus',
                'VAS_286_SalesOrderLines', 'VAS_286_LinesSuffix', 'VAS_286_QtyOrderedSuffix', 'VAS_286_QtyShortSuffix',
                'VAS_286_OpenRecord', 'VAS_286_ColLine', 'VAS_286_ColProduct', 'VAS_286_ColAttribute',
                'VAS_286_ColUom', 'VAS_286_ColOrdered', 'VAS_286_ColDelivered', 'VAS_286_ColPending',
                'VAS_286_ColInStock', 'VAS_286_ColRate', 'VAS_286_ColLineAmount', 'VAS_286_ColLineStatus'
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

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: delegates to VAS.formatAmountByBrowser (browser culture; server ISO + precision).
        function formatMoney(value, symbol, precision, iso) {
            if (symbol === undefined && iso === undefined) { return VAS.formatAmountByBrowser(Number(value || 0), currency.iso, currency.precision, { symbol: currency.symbol }); } // no currency passed -> base currency
            return VAS.formatAmountByBrowser(Number(value || 0), iso || '', precision, { symbol: symbol || '' });
        }

        // VAS163 2026-11-20: Sr 240 / 244 quantities in the selected UOM can be fractional (browser culture).
        function formatQty(value) {
            return Number(value || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 2 });
        }

        // VAS163 2026-11-20: Sr 239 a description made only of blanks / separators is not an attribute value (as VAS_271).
        function hasAttributeValue(line) {
            var text = line ? line.AttributeText : '';
            return !!text && (line.HasAttribute !== false) && /[^\s\-‐-―_.,:;()\[\]\/\\|]/.test(String(text));
        }

        // VAS163 2026-11-20: Sr 241 In stock is in the product's base UOM; its name is shown when the line uses another UOM.
        function inStockText(line) {
            var text = formatQty(Math.max(0, Number(line.FreeStock) || 0));
            if (line.BaseUomName && line.BaseUomName !== line.UomName) { text += ' ' + line.BaseUomName; }
            return text;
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
            return d.toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short' });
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
            return '<span class="vas286-cell' + (align === 'right' ? ' right' : '') + ' ' + cls + '" title="' + escapeHtml(value) + '">' + escapeHtml(value) + '</span>';
        }

        function statTile(l, v) {
            return '<div class="vas286-mstat"><div class="l">' + escapeHtml(l) + '</div><div class="v" title="' + escapeHtml(v) + '">' + escapeHtml(v) + '</div></div>';
        }

        /* ============================================================
         * Widget shell: header (title/subtitle + chip) + worklist table + pager
         * ============================================================ */
        function createWidget() {
            $shell = $('<div class="vas286-shell"></div>');

            var $head = $('<div class="vas286-head"></div>');
            var $htxt = $('<div class="vas286-head-txt"></div>');
            $htxt.append('<p class="vas286-title">' + escapeHtml(label('VAS_286_Title', 'SO Pending for Payment')) + '</p>');
            $htxt.append('<p class="vas286-sub">' + escapeHtml(label('VAS_286_Subtitle', 'Outstanding payment against Sales Orders')) + '</p>');
            $chip = $('<span class="vas286-chip vas286-chip-risk"></span>');
            $head.append($htxt, $chip);

            var $tbl = $('<div class="vas286-tbl"></div>');
            $thead = $('<div class="vas286-trow vas286-thead"></div>').css('grid-template-columns', TABLE_TEMPLATE);
            renderHead();

            $tbody = $('<div class="vas286-tbody"></div>');
            $tbl.append($thead, $tbody);

            var $foot = $('<div class="vas286-wfoot"></div>');
            $helper = $('<span class="vas286-helper"></span>');
            var $pager = $('<div class="vas286-pager"></div>');
            $prevBtn = $('<button type="button" class="vas286-pbtn" aria-label="' + escapeHtml(label('VAS_286_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>');
            $pageTxt = $('<span class="vas286-ptxt"></span>');
            $nextBtn = $('<button type="button" class="vas286-pbtn" aria-label="' + escapeHtml(label('VAS_286_NextPage', 'Next page')) + '">' + icon('next') + '</button>');
            $pager.append($prevBtn, $pageTxt, $nextBtn);
            $foot.append($helper, $pager);

            $shell.append($head, $tbl, $foot);
            $root.append($shell);

            bindWidgetEvents();
        }

        /* 5-Nov row 32: SO date and Payment due headings are sortable - click toggles
           asc/desc (a different column starts at asc); the active column shows an arrow. */
        function renderHead() {
            $thead.html([
                { l: label('VAS_286_ColSoNo', 'SO No'), right: false },
                { l: label('VAS_286_ColSoDate', 'SO date'), right: false, sort: 'date' },
                { l: label('VAS_286_ColCustomer', 'Customer'), right: false },
                { l: label('VAS_286_ColWarehouse', 'Warehouse'), right: false },   // Sr 8.35 (was "Ship from")
                { l: label('VAS_286_ColPaymentDue', 'Payment due'), right: false, sort: 'due' },
                { l: label('VAS_286_ColAmount', 'Amount'), right: true }
            ].map(function (c) {
                if (!c.sort) {
                    return '<span class="vas286-cell' + (c.right ? ' right' : '') + '" title="' + escapeHtml(c.l) + '">' + escapeHtml(c.l) + '</span>';
                }
                var active = sortState.by === c.sort;
                var arrow = active ? (sortState.dir === 'asc' ? ' ▲' : ' ▼') : '';
                var aria = active ? (sortState.dir === 'asc' ? 'ascending' : 'descending') : 'none';
                var tip = c.l + ' - ' + label('VAS_286_SortHint', 'click to sort');
                return '<span class="vas286-cell vas286-sort' + (active ? ' is-active' : '') + '" role="button" tabindex="0" data-sort="' + c.sort + '" aria-sort="' + aria + '" title="' + escapeHtml(tip) + '">' +
                    escapeHtml(c.l) + '<span class="vas286-sort-ind" aria-hidden="true">' + arrow + '</span></span>';
            }).join(''));
        }

        function toggleSort(by) {
            if (sortState.by === by) { sortState.dir = sortState.dir === 'asc' ? 'desc' : 'asc'; }
            else { sortState.by = by; sortState.dir = 'asc'; }
            renderHead();
            loadPendingPayment(0);
        }

        /* Sr 8.28: (re)binds the widget's own handlers. Run on init AND on every refresh -
           after a "refresh all" from the mosaic panel the host can strip jQuery handlers
           from the widget's DOM (re-attaching the same nodes), which left rows that
           rendered fine but opened nothing. off() first keeps it to one handler each. */
        function bindWidgetEvents() {
            $prevBtn.off('click.vas286').on('click.vas286', function () { turnWidgetPage(-1); });
            $nextBtn.off('click.vas286').on('click.vas286', function () { turnWidgetPage(1); });

            $thead.off('click.vas286 keydown.vas286')
                .on('click.vas286', '[data-sort]', function () { toggleSort(this.getAttribute('data-sort')); })
                .on('keydown.vas286', '[data-sort]', function (event) {
                    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggleSort(this.getAttribute('data-sort')); }
                });

            $tbody.off('click.vas286').on('click.vas286', function (event) {
                var row = event.target.closest ? event.target.closest('[data-so]') : null;
                if (row) { openRecordModal(Number(row.getAttribute('data-so'))); }
            });
        }

        function skeletonRows() {
            var tpl = TABLE_TEMPLATE;
            var rows = '';
            for (var i = 0; i < WIDGET_PAGE_SIZE; i++) {
                rows += '<div class="vas286-trow" style="grid-template-columns:' + tpl + ';cursor:default">' +
                    '<span class="vas286-cell"><span class="vas286-skel-cell" style="width:70%"></span></span>' +
                    '<span class="vas286-cell"><span class="vas286-skel-cell" style="width:55%"></span></span>' +
                    '<span class="vas286-cell"><span class="vas286-skel-cell" style="width:75%"></span></span>' +
                    '<span class="vas286-cell"><span class="vas286-skel-cell" style="width:60%"></span></span>' +
                    '<span class="vas286-cell"><span class="vas286-skel-cell" style="width:55%"></span></span>' +
                    '<span class="vas286-cell right"><span class="vas286-skel-cell" style="width:50%;margin-left:auto"></span></span>' +
                '</div>';
            }
            return rows;
        }

        function loadPendingPayment(page) {
            listState = 'loading';
            renderWidget();

            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetPendingPayment',
                type: 'GET', dataType: 'json', cache: false,
                data: { page: page, size: WIDGET_PAGE_SIZE, sortBy: sortState.by, sortDir: sortState.dir },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error) { listState = 'error'; }
                    else {
                        listState = 'ready';
                        applyCurrency(parsed);
                        docsState.page = page;
                        docsState.total = Number(parsed.Total || 0);
                        docsState.totalDue = Number(parsed.TotalDue || 0);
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
                $chip.hide();
                $tbody.html(skeletonRows());
                $helper.text('');
                $pageTxt.text('');
                $prevBtn.prop('disabled', true);
                $nextBtn.prop('disabled', true);
                return;
            }
            if (listState === 'error') {
                $chip.hide();
                $tbody.html('<div class="vas286-empty">' + escapeHtml(label('VAS_286_ErrorState', 'Payment position unavailable')) + '</div>');
                VASSONet.retry($root, $self);
                $helper.text('');
                $pageTxt.text('');
                $prevBtn.prop('disabled', true);
                $nextBtn.prop('disabled', true);
                return;
            }

            $chip.show();
            if (docsState.total <= 0) {
                $chip.removeClass('vas286-chip-risk').addClass('vas286-chip-ok').text(label('VAS_286_AllSettledChip', 'All settled'));
                $tbody.html('<div class="vas286-empty">' + escapeHtml(label('VAS_286_ZeroState', 'No sales orders awaiting payment')) + '</div>');
                $helper.text('');
                $pageTxt.text('');
                $prevBtn.prop('disabled', true);
                $nextBtn.prop('disabled', true);
                return;
            }

            var chipText = formatAmount(docsState.totalDue) + ' ' + label('VAS_286_DueSuffix', 'due');
            $chip.removeClass('vas286-chip-ok').addClass('vas286-chip-risk').attr('title', chipText + ' · ' + label('VAS_286_OrdersAllPages', '{0} orders (all pages)').replace('{0}', formatNum(docsState.total))).text(chipText);

            var tpl = TABLE_TEMPLATE;
            $tbody.html(docsState.rows.map(function (row) {
                var dueCell;
                if (row.IsOverdue) {
                    var overdueText = label('VAS_286_OverduePrefix', 'Overdue') + ' ' + formatNum(row.DaysOverdue) + label('VAS_286_DaysShort', 'd');
                    dueCell = '<span class="vas286-cell" title="' + escapeHtml(overdueText) + '"><span class="vas286-chip vas286-chip-risk">' + escapeHtml(overdueText) + '</span></span>';
                } else {
                    dueCell = cellHtml(formatDateFull(row.PaymentDueDate) || '—', 'vas286-c-std'); // VAS163 2026-11-20: Sr 236 with the year
                }
                return '<button type="button" class="vas286-trow" style="grid-template-columns:' + tpl + '" data-so="' + row.SalesOrderId + '">' +
                    '<span class="vas286-cell vas286-c-link" title="' + escapeHtml(row.SalesOrderNumber) + '">' + escapeHtml(row.SalesOrderNumber) + '</span>' +
                    cellHtml(formatDateFull(row.SalesOrderDate), 'vas286-c-std') + // VAS163 2026-11-20: Sr 236 date ordered with the year
                    cellHtml(row.CustomerName, 'vas286-c-std') +
                    cellHtml(row.WarehouseName || '—', 'vas286-c-dark') +
                    dueCell +
                    // VAS163 2026-11-11: Row 93 - Amount with the order's price-list currency (server CurrencySymbol/Iso/Precision).
                    cellHtml(formatDocAmount(row.Amount, row.CurrencyIso || '', row.CurrencySymbol || '', row.CurrencyPrecision), 'vas286-c-emph', 'right') +
                '</button>';
            }).join(''));

            var pages = Math.max(1, Math.ceil(docsState.total / docsState.size));
            var start = docsState.page * docsState.size;
            var isDefaultSort = sortState.by === 'due' && sortState.dir === 'asc';
            var helperText = label('VAS_286_Showing', 'Showing') + ' ' + (start + 1) + '–' + (start + docsState.rows.length) + ' ' + label('VAS_286_Of', 'of') + ' ' + docsState.total + ' · ' +
                (isDefaultSort ? label('VAS_286_RankedBy', 'oldest due first · click a row for the SO') : label('VAS_286_ClickRowHint', 'click a row for the SO'));
            $helper.attr('title', helperText).text(helperText);
            $pageTxt.text((docsState.page + 1) + ' ' + label('VAS_286_Of', 'of') + ' ' + pages);
            $prevBtn.prop('disabled', docsState.page === 0);
            $nextBtn.prop('disabled', docsState.page >= pages - 1);
        }

        function turnWidgetPage(dir) {
            var pages = Math.max(1, Math.ceil(docsState.total / docsState.size));
            var next = Math.min(pages - 1, Math.max(0, docsState.page + dir));
            if (next === docsState.page) { return; }
            loadPendingPayment(next);
        }

        /* ============================================================
         * Record modal - opened DIRECTLY by a row click. There is no parent/
         * documents-list modal for this widget (design.md §12: "there is no
         * intermediate list"), so the back button never shows.
         * ============================================================ */
        function createModal() {
            $mask = $('<div class="vas286-mask" role="dialog" aria-modal="true"></div>');
            $modal = $('<div class="vas286-modal"></div>');
            $mHead = $('<div class="vas286-mhead"></div>');
            var $htxt = $('<div class="vas286-htxt"></div>');
            $mBack = $('<button type="button" class="vas286-xbtn" hidden></button>');
            var $titleWrap = $('<div></div>');
            $mTitle = $('<h2></h2>');
            $mSub = $('<div class="vas286-msub"></div>');
            $titleWrap.append($mTitle, $mSub);
            $htxt.append($mBack, $titleWrap);
            var $closeBtn = $('<button type="button" class="vas286-xbtn" aria-label="' + escapeHtml(label('VAS_286_Close', 'Close')) + '">' + icon('close') + '</button>');
            $mHead.append($htxt, $closeBtn);

            $mBody = $('<div class="vas286-mbody"></div>');
            $mFoot = $('<div class="vas286-mfoot"></div>');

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
            var ns = '.vas286-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget') + '-' + instanceTag;

            $(window).on('resize' + ns, function () {
                if ($mask.hasClass('is-open')) { fitLineTable(); }
            });
        }

        function closeModal() {
            $mask.removeClass('is-open');
            lineState = null;
        }

        function showLoading() {
            $mTitle.text('…');
            $mSub.text('');
            $mBody.html('<div class="vas286-mstate">…</div>');
            $mFoot.html('');
            $mask.addClass('is-open');
        }

        function showLoadError() {
            $mBody.html('<div class="vas286-mstate">' + escapeHtml(label('VAS_286_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
        }

        function lineStatus(line) {
            if (line.QtyDelivered >= line.QtyOrdered && line.QtyOrdered > 0) { return { text: label('VAS_286_DeliveryFull', 'Delivered'), cls: 'vas286-chip-info' }; }
            if (line.QtyDelivered > 0) { return { text: label('VAS_286_LinePartial', 'Partly delivered'), cls: 'vas286-chip-warn' }; }
            return { text: label('VAS_286_LineInProcess', 'In process'), cls: 'vas286-chip-neutral' };
        }

        /* Sr 8.36: navigates to the Sales Order record in the SAME tab. Hosted inside the
           Sales Order window (windowNo >= 0) the host's value-changed channel re-queries
           the window it is already in (TabWhereClause) - same pattern as VAS_268 /
           VAS_078 / VAS_203. On the Home page (no host window) the shared cross-window
           zoom helper opens the Sales Order window on that record. */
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
            // VAS163 2026-11-20: Sr 236 / 244 date with the year.
            $mSub.text([order.CustomerName, formatDateFull(order.SalesOrderDate), order.DocumentStatus].filter(function (p) { return p; }).join(' · '));

            var statsHtml = '<div class="vas286-mstats">' +
                statTile(label('VAS_286_Customer', 'Customer'), order.CustomerName) +
                statTile(label('VAS_286_SoDate', 'SO date'), formatDateFull(order.SalesOrderDate)) +
                statTile(label('VAS_286_DatePromised', 'Date promised'), formatDateFull(order.DatePromised)) +
                statTile(label('VAS_286_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || '')) +
                statTile(label('VAS_286_ColWarehouse', 'Warehouse'), order.WarehouseName) +
                statTile(label('VAS_286_DeliveryMode', 'Delivery mode'), order.DeliveryMode) +
                statTile(label('VAS_286_DocumentStatus', 'Document status'), order.DocumentStatus) +
                statTile(label('VAS_286_DeliveryStatus', 'Delivery status'), order.DeliveryStatus) +
            '</div>';

            var secHtml = '<div class="vas286-msec">' + escapeHtml(label('VAS_286_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(statsHtml + secHtml + '<div class="vas286-mtwrap"><div class="vas286-mtbl" id="vas286-linetbl"></div></div>');

            // VAS163 2026-11-20: Sr 239 the Attribute column only when some line has an attribute (decided over all lines).
            var showAttribute = lines.some(function (l) { return hasAttributeValue(l); });
            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, showAttribute: showAttribute };
            drawLineTable();

            // VAS163 2026-11-20: Sr 238 / 240 Item-type lines only, quantities in the selected UOM.
            var qtyOrdered = 0, qtyShort = 0;
            lines.forEach(function (line) {
                if (!line.IsItem) { return; }
                qtyOrdered += Number(line.QtyOrdered) || 0;
                qtyShort += Number(line.QtyShort) || 0;
            });
            var footNote = formatNum(lines.length) + ' ' + label('VAS_286_LinesSuffix', 'lines') +
                ' · ' + formatQty(qtyOrdered) + ' ' + label('VAS_286_QtyOrderedSuffix', 'qty ordered') +
                ' · ' + order.DeliveryStatus +
                (qtyShort > 0 ? ' · ' + formatQty(qtyShort) + ' ' + label('VAS_286_QtyShortSuffix', 'qty short of stock') : '');

            // Sr 8.36: "Open Record" opens this SO on the Sales Order screen.
            $mFoot.html('<span class="vas286-foot-note">' + escapeHtml(footNote) + '</span>' +
                '<span><button type="button" class="vas286-btn" id="vas286-mclose">' + escapeHtml(label('VAS_286_Close', 'Close')) + '</button> ' +
                '<button type="button" class="vas286-btn vas286-btn-primary" id="vas286-mopen">' + escapeHtml(label('VAS_286_OpenRecord', 'Open Record')) + '</button></span>');
            $mFoot.find('#vas286-mclose').on('click', closeModal);
            $mFoot.find('#vas286-mopen').on('click', function () { openRecordInWindow(order.SalesOrderId); });

            requestAnimationFrame(function () { fitLineTable(); requestAnimationFrame(fitLineTable); });
        }

        var LINE_COLS = [
            { key: 'no', label: label('VAS_286_ColLine', 'Line'), w: .35, align: 'right' },
            { key: 'product', label: label('VAS_286_ColProduct', 'Product'), w: 1.5 },
            { key: 'attr', label: label('VAS_286_ColAttribute', 'Attribute'), w: 1.1 },
            { key: 'uom', label: label('VAS_286_ColUom', 'UoM'), w: .5 },
            { key: 'ordered', label: label('VAS_286_ColOrdered', 'Ordered'), w: .7, align: 'right' },
            { key: 'delivered', label: label('VAS_286_ColDelivered', 'Delivered'), w: .7, align: 'right' },
            { key: 'pending', label: label('VAS_286_ColPending', 'Pending'), w: .7, align: 'right' },
            { key: 'instock', label: label('VAS_286_ColInStock', 'In stock'), w: .7, align: 'right' },
            { key: 'rate', label: label('VAS_286_ColRate', 'Rate'), w: .7, align: 'right' },
            { key: 'amount', label: label('VAS_286_ColLineAmount', 'Amount'), w: .9, align: 'right' },
            { key: 'status', label: label('VAS_286_ColLineStatus', 'Line status'), w: 1 }
        ];

        function drawLineTable() {
            var el = ($mask ? $mask.find('#vas286-linetbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el || !lineState) { return; }

            // VAS163 2026-11-20: Sr 239 Attribute column hidden when no line of the order has one.
            var showAttribute = !!lineState.showAttribute;
            var cols = LINE_COLS.filter(function (c) { return showAttribute || c.key !== 'attr'; });
            var tpl = cols.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            if (lineState.page > pages - 1) { lineState.page = pages - 1; }
            var start = lineState.page * lineState.size;
            var slice = lineState.lines.slice(start, start + lineState.size);

            var head = '<div class="vas286-mrow vas286-mhead-row" style="grid-template-columns:' + tpl + '">' +
                cols.map(function (c) { return '<span class="vas286-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = slice.map(function (line) {
                // VAS163 2026-11-20: Sr 237 / 238 / 240 / 241 charge and non-item lines show the name and the
                // ordered qty only (dash for delivered / pending / stock, no line status); quantities in the
                // selected UOM; In stock in the base UOM.
                var isItem = !!line.IsItem;
                var st = isItem ? lineStatus(line) : null;
                var cells = [
                    cellHtml(formatNum(line.LineNo), 'vas286-c-std', 'right'),
                    cellHtml(line.ProductName, 'vas286-c-prim'),
                    showAttribute ? cellHtml(hasAttributeValue(line) ? line.AttributeText : '', 'vas286-c-std') : '',
                    cellHtml(line.UomName, 'vas286-c-std'),
                    // VAS163 2026-11-25: Sr 238 non-item (service / charge) lines show '—' in Ordered too, like VAS_288
                    cellHtml(isItem ? formatQty(line.QtyOrdered) : '—', 'vas286-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyDelivered) : '—', 'vas286-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyPending) : '—', 'vas286-c-prim', 'right'),
                    cellHtml(isItem ? inStockText(line) : '—', (isItem && Number(line.QtyShort) > 0 ? 'vas286-c-short' : 'vas286-c-ok'), 'right'),
                    cellHtml(formatMoney(line.Rate, lineState.order.CurrencySymbol || '', Math.max(2, (typeof lineState.order.CurrencyPrecision === 'number') ? lineState.order.CurrencyPrecision : 2), lineState.order.CurrencyIso || ''), 'vas286-c-std', 'right'),
                    cellHtml(formatMoney(line.Amount, lineState.order.CurrencySymbol || '', lineState.order.CurrencyPrecision, lineState.order.CurrencyIso || ''), 'vas286-c-emph', 'right')
                ].join('') + (st
                    ? '<span class="vas286-cell"><span class="vas286-chip ' + st.cls + '" title="' + escapeHtml(st.text) + '">' + escapeHtml(st.text) + '</span></span>'
                    : '<span class="vas286-cell"></span>');
                return '<div class="vas286-mrow" style="grid-template-columns:' + tpl + '">' + cells + '</div>';
            }).join('');

            var showingLabel = label('VAS_286_Showing', 'Showing') + ' ' + formatNum(lineState.lines.length ? (start + 1) : 0) + '–' + formatNum(start + slice.length) + ' ' + label('VAS_286_Of', 'of') + ' ' + formatNum(lineState.lines.length); // VAS163 2026-11-20: Sr 244 browser digits

            var foot = '<div class="vas286-mtfoot"><span class="vas286-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas286-pager">' +
                        '<button type="button" class="vas286-pbtn" data-dir="-1"' + (lineState.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_286_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas286-ptxt">' + (lineState.page + 1) + ' ' + escapeHtml(label('VAS_286_Of', 'of')) + ' ' + pages + '</span>' +
                        '<button type="button" class="vas286-pbtn" data-dir="1"' + (lineState.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_286_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas286-mbody-rows">' + body + '</div>' + foot;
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

            var el = ($mask ? $mask.find('#vas286-linetbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el) { return; }
            var avail = el.clientHeight;
            if (avail < 40) { return; }
            var head = el.querySelector('.vas286-mhead-row');
            var foot = el.querySelector('.vas286-mtfoot');
            var row = el.querySelector('.vas286-mbody-rows .vas286-mrow');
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
            loadPendingPayment(0);
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            var ns = '.vas286-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget') + '-' + instanceTag;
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
            loadPendingPayment(docsState.page);
        };
    };

    VAS.VAS_286_SOPendingForPaymentWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_286_SOPendingForPaymentWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_286_SOPendingForPaymentWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_286_SOPendingForPaymentWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_286_SOPendingForPaymentWidget.prototype.dispose = function () {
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
