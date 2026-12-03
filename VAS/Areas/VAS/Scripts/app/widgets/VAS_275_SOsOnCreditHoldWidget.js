/**
 * VAS_275 SOs on Credit Hold Widget (Sales Order dashboard, 2x1 KPI tile)
 * Purpose - Orders commercially agreed and operationally ready but blocked from
 *           dispatch by the customer's credit position - the one blocker on this
 *           dashboard the warehouse cannot clear; it needs finance. DocStatus 'CO'
 *           only, held via the EFFECTIVE credit level (customer-level C_BPartner
 *           fields, or location-level C_BPartner_Location fields when
 *           CreditStatusSettingOn='CL'), and only when the effective
 *           CreditValidation code actually blocks shipment (B/D/E/F - never 'J'
 *           Warning on All). Click / Enter / Space opens a drill-down modal with a
 *           4-card stat strip, a release-path note, and a paginated,
 *           highest-order-value-first table naming a single fixed-vocabulary hold
 *           reason per row. SO number opens a record-preview child modal and the
 *           lines icon opens a lines-only child modal (both fed by one
 *           GetSalesOrderDetail fetch).
 *
 * Design  - 08-kpi-credit-hold.html / .md: glass 2x1 KPI tile, stacked
 *           title/headline/meta, "warn" (blocked, but resolvable) tone and border
 *           tint - flips to "ok" tone at zero. Modal shell, stat tiles and paginated
 *           table match the same design language as VAS_270-274's shared Sales
 *           Order record-preview modal - reused here as this widget's own
 *           self-contained copy, matching how every widget controller/JS pair in
 *           this codebase owns its own modal implementation.
 *
 * Modal   - Documents (top-level) -> Record / Lines (child, back-navigable), same
 *           { title, subtitle, size, render } config-stack engine as VAS_270-274 -
 *           "back" pops the stack and re-runs the popped config's render() from its
 *           own already-fetched state, never stale HTML.
 *
 * Backend - VAS_275_SOsOnCreditHoldWidget/GetSummary            (GET -> tile + stat-strip figures)
 *           VAS_275_SOsOnCreditHoldWidget/GetOrders             (GET page,size -> paginated documents, highest value first)
 *           VAS_275_SOsOnCreditHoldWidget/GetSalesOrderDetail   (GET id -> order + lines)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                                                          | Message Key
 * ----+------------------------------------------------------------------------+--------------------------------
 *  1  | SOs on Credit Hold                                                    | VAS_275_Title
 *  2  | Blocked from dispatch until credit is released                       | VAS_275_Subtitle
 *  3  | blocked                                                               | VAS_275_BlockedSuffix
 *  4  | customers over limit                                                  | VAS_275_CustomersOverLimitSuffix
 *  5  | No orders blocked on credit                                           | VAS_275_ZeroState
 *  6  | Credit position unavailable                                           | VAS_275_ErrorState
 *  7  | SOs on hold                                                           | VAS_275_StatSOsOnHold
 *  8  | Value blocked                                                         | VAS_275_StatValueBlocked
 *  9  | Customers                                                             | VAS_275_StatCustomers
 * 10  | Oldest held SO                                                        | VAS_275_StatOldestHeldSO
 * 11  | days                                                                  | VAS_275_DaysSuffix
 * 12  | Release requires a credit note, an advance receipt, or a limit revision approved by finance. | VAS_275_ReleaseNote
 * 13  | Held sales orders                                                     | VAS_275_SectionHeading
 * 14  | highest value first                                                   | VAS_275_HighestValueFirst
 * 15  | SO No                                                                 | VAS_275_ColSoNo
 * 16  | SO date                                                               | VAS_275_SoDate
 * 17  | Customer                                                              | VAS_275_Customer
 * 18  | Credit limit                                                          | VAS_275_ColCreditLimit
 * 19  | Outstanding                                                           | VAS_275_ColOutstanding
 * 20  | Order value                                                           | VAS_275_ColOrderValue
 * 21  | Overdue invoices                                                      | VAS_275_ColOverdueInvoices
 * 22  | Hold reason                                                           | VAS_275_ColHoldReason
 * 23  | Limit exceeded                                                        | VAS_275_ReasonLimitExceeded
 * 24  | Invoice overdue 30d                                                   | VAS_275_ReasonOverdue30
 * 25  | Invoice overdue 60d                                                   | VAS_275_ReasonOverdue60
 * 26  | Awaiting advance                                                      | VAS_275_ReasonAwaitingAdvance
 * 27  | Back                                                                  | VAS_275_Back
 * 28  | Close                                                                 | VAS_275_Close
 * 29  | Date promised                                                         | VAS_275_DatePromised
 * 30  | SO value                                                              | VAS_275_SoValue
 * 31  | Ship from                                                             | VAS_275_ShipFrom
 * 32  | Delivery mode                                                         | VAS_275_DeliveryMode
 * 33  | Document status                                                       | VAS_275_DocumentStatus
 * 34  | Delivery status                                                       | VAS_275_DeliveryStatus
 * 35  | Sales order lines                                                     | VAS_275_SalesOrderLines
 * 36  | Line                                                                  | VAS_275_ColLine
 * 37  | Product                                                               | VAS_275_ColProduct
 * 38  | Attribute                                                             | VAS_275_ColAttribute
 * 39  | UoM                                                                   | VAS_275_ColUom
 * 40  | Ordered                                                               | VAS_275_ColOrdered
 * 41  | Delivered                                                             | VAS_275_ColDelivered
 * 42  | Pending                                                               | VAS_275_ColPending
 * 43  | In stock                                                              | VAS_275_ColInStock
 * 44  | Rate                                                                  | VAS_275_ColRate
 * 45  | Amount                                                                | VAS_275_ColAmount
 * 46  | Line status                                                           | VAS_275_ColLineStatus
 * 47  | Delivered                                                             | VAS_275_DeliveryFull
 * 48  | Partially delivered                                                   | VAS_275_DeliveryPartial
 * 49  | Not delivered                                                         | VAS_275_DeliveryNone
 * 50  | Partly delivered                                                      | VAS_275_LinePartial
 * 51  | In process                                                            | VAS_275_LineInProcess
 * 52  | Sales order                                                           | VAS_275_SalesOrderPrefix
 * 53  | lines                                                                 | VAS_275_LinesSuffix
 * 54  | qty ordered                                                           | VAS_275_QtyOrderedSuffix
 * 55  | qty short of stock                                                    | VAS_275_QtyShortSuffix
 * 56  | Previous page                                                         | VAS_275_PrevPage
 * 57  | Next page                                                             | VAS_275_NextPage
 * 58  | of                                                                    | VAS_275_Of
 * 59  | Showing                                                               | VAS_275_Showing
 * 60  | Search is unavailable right now. Try again in a moment.               | VAS_275_LoadError
 * 61  | Lines (stat tile label)                                               | VAS_275_StatLines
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

    /* design.md §Widget Header / §Measurement Setup: keep --dash-inline-size on
       :root equal to the dashboard container's current pixel width so the widget
       clamp resolves against the dashboard's visible width, not the viewport. A
       single document-level ResizeObserver serves every widget (matches VAS_269-274). */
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

    VAS.VAS_275_SOsOnCreditHoldWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas275-root">');
        var $tile;
        var $mask, $modal, $mHead, $mTitle, $mSub, $mBack, $mBody, $mFoot;

        var SELF_ENDPOINT = 'VAS_275_SOsOnCreditHoldWidget/';

        var summary = null;           // last fetched GetSummary payload
        var currency = { iso: '', symbol: '', precision: null }; // VAS163: base currency from GetSummary
        var summaryState = 'loading'; // 'loading' | 'ready' | 'error'
        var docsState = { page: 0, size: MAX_ROWS_PER_PAGE, total: 0, rows: [] };
        var lineState = null;         // { order, lines, page, size, tableId }
        var cfgStack = [];
        var currentCfg = null;
        var zoomWindowId = 0; // VAS163 2026-11-20: Sr 213 resolved Sales Order window id (cached after first zoom)

        var translatedTexts = null;

        /** Loads every message key this widget uses with a single VIS.Msg.translate call. */
        function loadMessages() {
            var elements = [
                'VAS_275_Title', 'VAS_275_ErrorState', 'VAS_275_ZeroState', 'VAS_275_BlockedSuffix',
                'VAS_275_CustomersOverLimitSuffix', 'VAS_275_Back', 'VAS_275_Close', 'VAS_275_LoadError',
                'VAS_275_Subtitle', 'VAS_275_StatSOsOnHold', 'VAS_275_StatValueBlocked', 'VAS_275_StatCustomers',
                'VAS_275_StatOldestHeldSO', 'VAS_275_DaysSuffix', 'VAS_275_ReleaseNote', 'VAS_275_SectionHeading',
                'VAS_275_ColSoNo', 'VAS_275_SoDate', 'VAS_275_Customer', 'VAS_275_ColCreditLimit',
                'VAS_275_ColOutstanding', 'VAS_275_ColOrderValue', 'VAS_275_ColOverdueInvoices',
                'VAS_275_ColHoldReason', 'VAS_275_Showing', 'VAS_275_Of', 'VAS_275_HighestValueFirst',
                'VAS_275_PrevPage', 'VAS_275_NextPage', 'VAS_275_DeliveryFull', 'VAS_275_LinePartial',
                'VAS_275_LineInProcess', 'VAS_275_DatePromised', 'VAS_275_SoValue', 'VAS_275_ShipFrom',
                'VAS_275_DeliveryMode', 'VAS_275_DocumentStatus', 'VAS_275_DeliveryStatus',
                'VAS_275_SalesOrderLines', 'VAS_275_LinesSuffix', 'VAS_275_QtyOrderedSuffix',
                'VAS_275_QtyShortSuffix', 'VAS_275_SalesOrderPrefix', 'VAS_275_ColLine', 'VAS_275_ColOrdered',
                'VAS_275_ColPending', 'VAS_275_ColProduct', 'VAS_275_ColAttribute', 'VAS_275_ColUom',
                'VAS_275_ColDelivered', 'VAS_275_ColInStock', 'VAS_275_ColRate', 'VAS_275_ColAmount',
                'VAS_275_ColLineStatus', 'VAS_275_StatLines'
            ];
            try { translatedTexts = VIS.Msg.translate(VIS.Env.getCtx(), elements, true) || {}; }
            catch (e) { translatedTexts = {}; }
        }

        // Never render a raw "[KEY]": fall back to the English text when the key is missing.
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
            // VAS163 2026-11-20: Sr 244 dates always show the year.
            return d.toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' });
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
            return '<span class="vas275-cell' + (align === 'right' ? ' right' : '') + ' ' + cls + '" title="' + escapeHtml(value) + '">' + escapeHtml(value) + '</span>';
        }

        function statTile(l, v) {
            return '<div class="vas275-mstat"><div class="l">' + escapeHtml(l) + '</div><div class="v" title="' + escapeHtml(v) + '">' + escapeHtml(v) + '</div></div>';
        }

        /* ============================================================
         * Tile
         * ============================================================ */
        function createWidget() {
            $tile = $(
                '<button type="button" class="vas275-tile" aria-label="' + escapeHtml(label('VAS_275_Title', 'SOs on Credit Hold')) + '">' +
                    '<p class="vas275-title">' + escapeHtml(label('VAS_275_Title', 'SOs on Credit Hold')) + '</p>' +
                    '<div class="vas275-group">' +
                        '<p class="vas275-val"><span class="vas275-skel"></span></p>' +
                        '<p class="vas275-meta"></p>' +
                    '</div>' +
                '</button>'
            );
            $tile.on('click', function () { openDocumentsModal(); });
            $root.append($tile);
        }

        function renderTile() {
            var $val = $tile.find('.vas275-val');
            var $meta = $tile.find('.vas275-meta');

            if (summaryState === 'loading') {
                $val.html('<span class="vas275-skel"></span>');
                $meta.text('');
                $tile.removeAttr('aria-disabled');
                $tile.removeClass('vas275-border-ok');
                return;
            }
            if (summaryState === 'error' || !summary) {
                $val.removeClass().addClass('vas275-val error').text('—');
                $meta.text(label('VAS_275_ErrorState', 'Credit position unavailable'));
                VASSONet.retry($root, $self);
                $tile.attr('aria-disabled', 'true');
                $tile.removeClass('vas275-border-ok');
                return;
            }

            $tile.removeAttr('aria-disabled');
            var isZero = summary.HeldCount <= 0;
            $tile.toggleClass('vas275-border-ok', isZero);
            $val.removeClass().addClass('vas275-val ' + (isZero ? 'ok' : 'warn')).text(formatNum(summary.HeldCount));

            if (isZero) {
                $meta.text(label('VAS_275_ZeroState', 'No orders blocked on credit'));
                return;
            }

            var meta = formatAmount(summary.BlockedValue) + ' ' + label('VAS_275_BlockedSuffix', 'blocked') +
                ' · ' + formatNum(summary.CustomerCount) + ' ' + label('VAS_275_CustomersOverLimitSuffix', 'customers over limit');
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
            $mask = $('<div class="vas275-mask" role="dialog" aria-modal="true"></div>');
            $modal = $('<div class="vas275-modal"></div>');
            $mHead = $('<div class="vas275-mhead"></div>');
            var $htxt = $('<div class="vas275-htxt"></div>');
            $mBack = $('<button type="button" class="vas275-xbtn" aria-label="' + escapeHtml(label('VAS_275_Back', 'Back')) + '" hidden>' + icon('back') + '</button>');
            var $titleWrap = $('<div></div>');
            $mTitle = $('<h2></h2>');
            $mSub = $('<div class="vas275-msub"></div>');
            $titleWrap.append($mTitle, $mSub);
            $htxt.append($mBack, $titleWrap);
            var $closeBtn = $('<button type="button" class="vas275-xbtn" aria-label="' + escapeHtml(label('VAS_275_Close', 'Close')) + '">' + icon('close') + '</button>');
            $mHead.append($htxt, $closeBtn);

            $mBody = $('<div class="vas275-mbody"></div>');
            $mFoot = $('<div class="vas275-mfoot"></div>');

            $modal.append($mHead, $mBody, $mFoot);
            $mask.append($modal);
            $('body').append($mask);

            $closeBtn.on('click', closeModal);
            $mBack.on('click', backModal);
            $mBody.on('click', function (event) {
                var pageBtn = event.target.closest ? event.target.closest('[data-dir]') : null;
                if (pageBtn) { turnPage(pageBtn.getAttribute('data-table'), Number(pageBtn.getAttribute('data-dir'))); return; }
                var soBtn = event.target.closest ? event.target.closest('[data-so]') : null;
                // VAS163 2026-11-20: Sr 213 SO number opens the Sales Order record (lines pop-up stays on the lines icon).
                if (soBtn) { openRecordInWindow(Number(soBtn.getAttribute('data-so'))); return; }
                var linesBtn = event.target.closest ? event.target.closest('[data-lines]') : null;
                if (linesBtn) { openLinesModal(Number(linesBtn.getAttribute('data-lines'))); return; }
            });
        }

        function bindDocumentLevelEvents() {
            var ns = '.vas275-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');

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

        /* VAS163 2026-11-20: Sr 213 same as VAS_279 openRecordInWindow: inside the Sales Order window
           (windowNo >= 0) the host's value-changed channel re-queries that window on the record; on the
           Home page the shared zoom helper opens the Sales Order window on the record. */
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
            VAS.ZoomUtil.zoomToRecord('C_Order_ID', orderId, zoomWindowId, 'VAS_SalesOrder', 'Sales Order')
                .done(function (id) { if (id > 0) { zoomWindowId = id; } });
        }

        function showLoading(title) {
            $mBack.prop('hidden', !cfgStack.length);
            $mTitle.text(title || '');
            $mSub.text('');
            $mBody.html('<div class="vas275-mstate">…</div>');
            $mFoot.html('');
            $mask.addClass('is-open');
        }

        function showLoadError() {
            $mBody.html('<div class="vas275-mstate">' + escapeHtml(label('VAS_275_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
        }

        /* ============================================================
         * Documents list (top-level modal)
         * ============================================================ */
        function buildDocsCfg() {
            return { title: label('VAS_275_Title', 'SOs on Credit Hold'), subtitle: label('VAS_275_Subtitle', 'Blocked from dispatch until credit is released'), size: '', render: renderDocumentsBody };
        }

        function openDocumentsModal() {
            if (summaryState === 'error') { return; }
            showLoading(label('VAS_275_Title', 'SOs on Credit Hold'));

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
                CreditLimit: Number(row.CreditLimit) || 0,
                Outstanding: Number(row.Outstanding) || 0,
                OrderValue: Number(row.OrderValue) || 0,
                // VAS163 2026-11-11: Row 93 - document (price list) currency of OrderValue.
                CurrencySymbol: row.CurrencySymbol || '',
                CurrencyIso: row.CurrencyIso || '',
                CurrencyPrecision: (typeof row.CurrencyPrecision === 'number') ? row.CurrencyPrecision : 2,
                OverdueInvoiceCount: Number(row.OverdueInvoiceCount) || 0,
                OverdueAmount: Number(row.OverdueAmount) || 0,
                HoldReason: row.HoldReason || ''
            };
        }

        function renderDocumentsBody() {
            var statsHtml = '<div class="vas275-mstats">' +
                statTile(label('VAS_275_StatSOsOnHold', 'SOs on hold'), formatNum(summary.HeldCount)) +
                statTile(label('VAS_275_StatValueBlocked', 'Value blocked'), formatAmount(summary.BlockedValue)) +
                statTile(label('VAS_275_StatCustomers', 'Customers'), formatNum(summary.CustomerCount)) +
                statTile(label('VAS_275_StatOldestHeldSO', 'Oldest held SO'), formatNum(summary.OldestHeldSoDays) + ' ' + label('VAS_275_DaysSuffix', 'days')) +
            '</div>';

            var noteHtml = '<div class="vas275-mnote">' + escapeHtml(label('VAS_275_ReleaseNote', 'Release requires a credit note, an advance receipt, or a limit revision approved by finance.')) + '</div>';
            var secHtml = '<div class="vas275-msec">' + escapeHtml(label('VAS_275_SectionHeading', 'Held sales orders')) + '</div>';

            if (docsState.total <= 0) {
                $mBody.html(statsHtml + noteHtml + secHtml + '<div class="vas275-mstate">' + escapeHtml(label('VAS_275_ZeroState', 'No orders blocked on credit')) + '</div>');
            } else {
                $mBody.html(statsHtml + noteHtml + secHtml + '<div class="vas275-mtwrap"><div class="vas275-mtbl" id="vas275-docstbl"></div></div>');
                drawDocumentsTable();
            }
            $mFoot.html('<span class="vas275-foot-note"></span><span><button type="button" class="vas275-btn" id="vas275-docsclose">' + escapeHtml(label('VAS_275_Close', 'Close')) + '</button></span>');
            $mFoot.find('#vas275-docsclose').on('click', closeModal);
        }

        var DOC_COLS = [
            { key: 'icon', label: '', w: .32 },
            { key: 'so', label: label('VAS_275_ColSoNo', 'SO No'), w: 1.1 },
            { key: 'date', label: label('VAS_275_SoDate', 'SO date'), w: .95 },
            { key: 'customer', label: label('VAS_275_Customer', 'Customer'), w: 1.6 },
            { key: 'creditlimit', label: label('VAS_275_ColCreditLimit', 'Credit limit'), w: .95, align: 'right' },
            { key: 'outstanding', label: label('VAS_275_ColOutstanding', 'Outstanding'), w: .95, align: 'right' },
            { key: 'ordervalue', label: label('VAS_275_ColOrderValue', 'Order value'), w: .95, align: 'right' },
            { key: 'overdue', label: label('VAS_275_ColOverdueInvoices', 'Overdue invoices'), w: .95, align: 'right' },
            { key: 'reason', label: label('VAS_275_ColHoldReason', 'Hold reason'), w: 1.25 }
        ];

        function drawDocumentsTable() {
            var el = ($mask ? $mask.find('#vas275-docstbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el) { return; }
            var tpl = DOC_COLS.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(docsState.total / docsState.size));

            var head = '<div class="vas275-mrow vas275-mhead-row" style="grid-template-columns:' + tpl + '">' +
                DOC_COLS.map(function (c) { return '<span class="vas275-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = docsState.rows.map(function (row) {
                var cells = [
                    '<span class="vas275-cell center"><button type="button" class="vas275-iconbtn" data-lines="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + icon('lines') + '</button></span>',
                    '<span class="vas275-cell"><button type="button" class="vas275-lnk" data-so="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + escapeHtml(row.SalesOrderNumber) + '</button></span>',
                    cellHtml(formatDateFull(row.SalesOrderDate), 'vas275-c-std'),
                    cellHtml(row.CustomerName, 'vas275-c-prim'),
                    cellHtml(formatMoney(row.CreditLimit), 'vas275-c-std', 'right'), // VAS163 2026-11-12: full base-currency amount in the list
                    cellHtml(formatMoney(row.Outstanding), 'vas275-c-std', 'right'),
                    // VAS163 2026-11-11: Row 93 - Order value with the order's price-list currency.
                    cellHtml(formatDocAmount(row.OrderValue, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), 'vas275-c-emph', 'right'),
                    // 5-Nov row 37: count of the customer's overdue AR invoices · their open amount.
                    cellHtml(row.OverdueInvoiceCount > 0 ? formatNum(row.OverdueInvoiceCount) + ' · ' + formatMoney(row.OverdueAmount) : '—', 'vas275-c-std', 'right'),
                    cellHtml(row.HoldReason, 'vas275-c-std')
                ];
                return '<div class="vas275-mrow" style="grid-template-columns:' + tpl + '">' + cells.join('') + '</div>';
            }).join('');

            var start = docsState.page * docsState.size;
            var showingLabel = label('VAS_275_Showing', 'Showing') + ' ' + formatNum(docsState.total ? (start + 1) : 0) + '–' + formatNum(start + docsState.rows.length) + ' ' + label('VAS_275_Of', 'of') + ' ' + formatNum(docsState.total) + ' · ' + label('VAS_275_HighestValueFirst', 'highest value first');

            var foot = '<div class="vas275-mtfoot"><span class="vas275-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas275-pager">' +
                        '<button type="button" class="vas275-pbtn" data-table="docs" data-dir="-1"' + (docsState.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_275_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas275-ptxt">' + formatNum(docsState.page + 1) + ' ' + escapeHtml(label('VAS_275_Of', 'of')) + ' ' + formatNum(pages) + '</span>' +
                        '<button type="button" class="vas275-pbtn" data-table="docs" data-dir="1"' + (docsState.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_275_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas275-mbody-rows">' + body + '</div>' + foot;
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
            if (line.QtyDelivered >= line.QtyOrdered && line.QtyOrdered > 0) { return { text: label('VAS_275_DeliveryFull', 'Delivered'), cls: 'vas275-chip-info' }; }
            if (line.QtyDelivered > 0) { return { text: label('VAS_275_LinePartial', 'Partly delivered'), cls: 'vas275-chip-warn' }; }
            return { text: label('VAS_275_LineInProcess', 'In process'), cls: 'vas275-chip-prop' };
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
            showLoading(label('VAS_275_Title', 'SOs on Credit Hold') + '…');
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
            return '<div class="vas275-mstats">' +
                statTile(label('VAS_275_Customer', 'Customer'), order.CustomerName) +
                statTile(label('VAS_275_SoDate', 'SO date'), formatDateFull(order.SalesOrderDate)) +
                statTile(label('VAS_275_DatePromised', 'Date promised'), formatDateFull(order.DatePromised)) +
                statTile(label('VAS_275_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || '')) +
                statTile(label('VAS_275_ShipFrom', 'Ship from'), order.WarehouseName) +
                statTile(label('VAS_275_DeliveryMode', 'Delivery mode'), order.DeliveryMode) +
                statTile(label('VAS_275_DocumentStatus', 'Document status'), order.DocumentStatus) +
                statTile(label('VAS_275_DeliveryStatus', 'Delivery status'), order.DeliveryStatus) +
            '</div>';
        }

        function renderRecordBody(order, lines) {
            var secHtml = '<div class="vas275-msec">' + escapeHtml(label('VAS_275_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(soHeaderStats(order) + secHtml + '<div class="vas275-mtwrap"><div class="vas275-mtbl" id="vas275-linetbl-record"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas275-linetbl-record' };
            drawLineTable('vas275-linetbl-record');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas275-mback').on('click', backModal);
            $mFoot.find('#vas275-mclose').on('click', closeModal);
        }

        function lineFootHtml(order, lines) {
            var qtyOrdered = 0, qtyShort = 0;
            lines.forEach(function (line) {
                qtyOrdered += Number(line.QtyOrdered) || 0;
                var pending = Number(line.QtyPending) || 0;
                var freeStock = Number(line.FreeStock) || 0;
                if (pending > freeStock) { qtyShort += (pending - freeStock); }
            });
            var footNote = formatNum(lines.length) + ' ' + label('VAS_275_LinesSuffix', 'lines') +
                ' · ' + formatNum(qtyOrdered) + ' ' + label('VAS_275_QtyOrderedSuffix', 'qty ordered') +
                ' · ' + order.DeliveryStatus +
                (qtyShort > 0 ? ' · ' + formatNum(qtyShort) + ' ' + label('VAS_275_QtyShortSuffix', 'qty short of stock') : '');

            return '<span class="vas275-foot-note">' + escapeHtml(footNote) + '</span>' +
                '<span><button type="button" class="vas275-btn" id="vas275-mback">' + escapeHtml(label('VAS_275_Back', 'Back')) + '</button> ' +
                '<button type="button" class="vas275-btn" id="vas275-mclose">' + escapeHtml(label('VAS_275_Close', 'Close')) + '</button></span>';
        }

        function openLinesModal(orderId) {
            showLoading(label('VAS_275_SalesOrderLines', 'Sales order lines') + '…');
            fetchOrderDetail(orderId, function (detail) {
                if (!detail) { showLoadError(); return; }
                showScreen(buildLinesCfg(detail.order, detail.lines), true);
            });
        }

        function buildLinesCfg(order, lines) {
            return {
                title: label('VAS_275_SalesOrderLines', 'Sales order lines') + ' · ' + order.SalesOrderNumber,
                subtitle: [order.CustomerName, formatDateShort(order.SalesOrderDate), order.DeliveryStatus].filter(function (p) { return p; }).join(' · '),
                size: 'md',
                render: function () { renderLinesBody(order, lines); }
            };
        }

        function renderLinesBody(order, lines) {
            var qtyOrdered = 0, qtyPending = 0;
            lines.forEach(function (l) { qtyOrdered += Number(l.QtyOrdered) || 0; qtyPending += Number(l.QtyPending) || 0; });

            var breadcrumb = '<div class="vas275-polink">' + escapeHtml(label('VAS_275_SalesOrderPrefix', 'Sales order')) +
                ' <button type="button" class="vas275-lnk" data-so="' + order.SalesOrderId + '">' + escapeHtml(order.SalesOrderNumber) + '</button>' +
                ' · ' + escapeHtml(formatDateFull(order.SalesOrderDate)) + ' · ' + escapeHtml(order.DocumentStatus) + '</div>';

            var stats = '<div class="vas275-mstats">' +
                statTile(label('VAS_275_StatLines', 'Lines'), formatNum(lines.length)) +
                statTile(label('VAS_275_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || '')) +
                statTile(label('VAS_275_ColOrdered', 'Ordered'), formatNum(qtyOrdered)) +
                statTile(label('VAS_275_ColPending', 'Pending'), formatNum(qtyPending)) +
            '</div>';

            var secHtml = '<div class="vas275-msec">' + escapeHtml(label('VAS_275_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(breadcrumb + stats + secHtml + '<div class="vas275-mtwrap"><div class="vas275-mtbl" id="vas275-linetbl-lines"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas275-linetbl-lines' };
            drawLineTable('vas275-linetbl-lines');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas275-mback').on('click', backModal);
            $mFoot.find('#vas275-mclose').on('click', closeModal);
        }

        var LINE_COLS = [
            { key: 'no', label: label('VAS_275_ColLine', 'Line'), w: .35, align: 'right' },
            { key: 'product', label: label('VAS_275_ColProduct', 'Product'), w: 1.5 },
            { key: 'attr', label: label('VAS_275_ColAttribute', 'Attribute'), w: 1.1 },
            { key: 'uom', label: label('VAS_275_ColUom', 'UoM'), w: .5 },
            { key: 'ordered', label: label('VAS_275_ColOrdered', 'Ordered'), w: .7, align: 'right' },
            { key: 'delivered', label: label('VAS_275_ColDelivered', 'Delivered'), w: .7, align: 'right' },
            { key: 'pending', label: label('VAS_275_ColPending', 'Pending'), w: .7, align: 'right' },
            { key: 'instock', label: label('VAS_275_ColInStock', 'In stock'), w: .7, align: 'right' },
            { key: 'rate', label: label('VAS_275_ColRate', 'Rate'), w: .7, align: 'right' },
            { key: 'amount', label: label('VAS_275_ColAmount', 'Amount'), w: .9, align: 'right' },
            { key: 'status', label: label('VAS_275_ColLineStatus', 'Line status'), w: 1 }
        ];

        function drawLineTable(tableId) {
            var el = document.getElementById(tableId);
            if (!el || !lineState) { return; }

            var tpl = LINE_COLS.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            if (lineState.page > pages - 1) { lineState.page = pages - 1; }
            var start = lineState.page * lineState.size;
            var slice = lineState.lines.slice(start, start + lineState.size);

            var head = '<div class="vas275-mrow vas275-mhead-row" style="grid-template-columns:' + tpl + '">' +
                LINE_COLS.map(function (c) { return '<span class="vas275-cell' + (c.align === 'right' ? ' right' : '') + '" title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = slice.map(function (line) {
                var st = lineStatus(line);
                var cells = [
                    cellHtml(String(line.LineNo), 'vas275-c-std', 'right'),
                    cellHtml(line.ProductName, 'vas275-c-prim'),
                    cellHtml(line.AttributeText, 'vas275-c-std'),
                    cellHtml(line.UomName, 'vas275-c-std'),
                    cellHtml(formatNum(line.QtyOrdered), 'vas275-c-std', 'right'),
                    cellHtml(formatNum(line.QtyDelivered), 'vas275-c-std', 'right'),
                    cellHtml(formatNum(line.QtyPending), 'vas275-c-prim', 'right'),
                    cellHtml(formatNum(line.FreeStock), (line.FreeStock < line.QtyPending ? 'vas275-c-short' : 'vas275-c-ok'), 'right'),
                    cellHtml(formatMoney(line.Rate, lineState.order.CurrencySymbol || '', Math.max(2, (typeof lineState.order.CurrencyPrecision === 'number') ? lineState.order.CurrencyPrecision : 2), lineState.order.CurrencyIso || ''), 'vas275-c-std', 'right'),
                    cellHtml(formatMoney(line.Amount, lineState.order.CurrencySymbol || '', lineState.order.CurrencyPrecision, lineState.order.CurrencyIso || ''), 'vas275-c-emph', 'right')
                ].join('') + '<span class="vas275-cell"><span class="vas275-chip ' + st.cls + '" title="' + escapeHtml(st.text) + '">' + escapeHtml(st.text) + '</span></span>';
                return '<div class="vas275-mrow" style="grid-template-columns:' + tpl + '">' + cells + '</div>';
            }).join('');

            var showingLabel = label('VAS_275_Showing', 'Showing') + ' ' + formatNum(lineState.lines.length ? (start + 1) : 0) + '–' + formatNum(start + slice.length) + ' ' + label('VAS_275_Of', 'of') + ' ' + formatNum(lineState.lines.length);

            var foot = '<div class="vas275-mtfoot"><span class="vas275-helper">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas275-pager">' +
                        '<button type="button" class="vas275-pbtn" data-table="lines" data-dir="-1"' + (lineState.page === 0 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_275_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas275-ptxt">' + formatNum(lineState.page + 1) + ' ' + escapeHtml(label('VAS_275_Of', 'of')) + ' ' + formatNum(pages) + '</span>' +
                        '<button type="button" class="vas275-pbtn" data-table="lines" data-dir="1"' + (lineState.page >= pages - 1 ? ' disabled' : '') + ' aria-label="' + escapeHtml(label('VAS_275_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas275-mbody-rows">' + body + '</div>' + foot;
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
            var head = el.querySelector('.vas275-mhead-row');
            var foot = el.querySelector('.vas275-mtfoot');
            var row = el.querySelector('.vas275-mbody-rows .vas275-mrow');
            if (!head || !row) { return; }
            var rowHeight = row.getBoundingClientRect().height || 30;
            var used = head.getBoundingClientRect().height + (foot ? foot.getBoundingClientRect().height + 8 : 0);
            var n = Math.floor((avail - used) / rowHeight);
            n = Math.max(MIN_ROWS_PER_PAGE, Math.min(MAX_ROWS_PER_PAGE, n));
            if (n !== currentSize) { onResize(n); }
        }

        function fitAllTables() {
            if (!$mask.hasClass('is-open')) { return; }

            fitTable('vas275-docstbl', docsState.size, function (n) {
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
            var ns = '.vas275-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');
            $(document).off(ns);
            $(window).off(ns);
            if ($mask) { $mask.remove(); }
            $root.remove();
        };

        this.refreshWidget = function () { loadSummary(); };
    };

    VAS.VAS_275_SOsOnCreditHoldWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_275_SOsOnCreditHoldWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_275_SOsOnCreditHoldWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_275_SOsOnCreditHoldWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_275_SOsOnCreditHoldWidget.prototype.dispose = function () {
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
