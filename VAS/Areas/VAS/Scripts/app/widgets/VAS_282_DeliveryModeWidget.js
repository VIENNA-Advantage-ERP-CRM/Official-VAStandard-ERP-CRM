/**
 * VAS_282 Delivery Mode Widget (Sales Order dashboard, 2x2 proportional bar list)
 * Purpose - How a selected Month/Year's ACTUAL outbound dispatch value (completed
 *           M_InOut documents, DocStatus 'CO', IsSOTrx='Y', non-return) splits
 *           across the three known shipping methods on M_InOut.DeliveryViaRule:
 *           D (Delivery), P (Pickup), S (Shipper). Share is by dispatch VALUE
 *           (server-computed from M_InOutLine qty x Sales Order line price incl. tax -
 *           the spec's M_InOut.VA077_TotalSalesAmt is an obsolete column that does not
 *           exist in this environment), never document count. This is an
 *           explicit override of the paired HTML mock's Road/Courier/Rail/Customer-
 *           pickup labels, which the available schema does not support - only
 *           D/P/S ever render, and "Avg transit" is replaced by a "Dispatches"
 *           count (the schema gives no reliable dispatch-to-delivery date pair).
 *
 *           The server returns only the modes that actually have dispatches for the
 *           period; THIS WIDGET zero-fills the other known modes and computes
 *           displayed percentages (with the rounding residue assigned to the
 *           largest share so the bars always sum to 100 when total value > 0) -
 *           matching the prompt's own instruction that this overlay happens in JS.
 *
 * Design  - 15-delivery-mode-mix.html / .md: glass 2x2 tile, header with title +
 *           subtitle + a Month/Year period filter (stopPropagation so it never
 *           triggers a row's click handler), a centred `.mixlist` of three
 *           proportional bar rows (D, P, S, always in that fixed order) - name in
 *           regular weight (not bold, so it never competes with the bars), percent
 *           right-aligned, bar width equal to share so widths across all rows sum
 *           to 100% of the track. Colours are keyed to the mode code (not row
 *           position) so a month where one mode drops to zero never reshuffles the
 *           others. Row click opens that mode's dispatch drill-down (stat strip +
 *           its completed dispatches, minimal column set), reusing the same shared
 *           record/lines child modals as every other widget on this dashboard.
 *
 * Backend - VAS_282_DeliveryModeWidget/GetDeliveryModeMix     (GET month,year -> modes with dispatches + total value)
 *           VAS_282_DeliveryModeWidget/GetModeDispatches      (GET modeCode,month,year,page,size -> stat strip + paginated dispatches)
 *           VAS_282_DeliveryModeWidget/GetSalesOrderDetail    (GET id -> order + lines)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                                                          | Message Key
 * ----+------------------------------------------------------------------------+--------------------------------
 *  1  | Delivery Mode                                                         | VAS_282_Title
 *  2  | Dispatches this month                                                 | VAS_282_Subtitle
 *  3  | No dispatches recorded this month                                     | VAS_282_ZeroState
 *  4  | Mix unavailable                                                       | VAS_282_ErrorState
 *  5  | Dispatches by delivery mode                                           | VAS_282_SubtitlePrefix
 *  6  | Share of dispatch value                                               | VAS_282_StatShare
 *  7  | Dispatch value                                                        | VAS_282_StatDispatchValue
 *  8  | Sales orders                                                          | VAS_282_StatSalesOrders
 *  9  | Dispatches                                                            | VAS_282_StatDispatches
 * 10  | Sales orders dispatched on this mode                                  | VAS_282_SectionHeading
 * 11  | SO No                                                                 | VAS_282_ColSoNo
 * 12  | Customer                                                              | VAS_282_Customer
 * 13  | Ship from                                                             | VAS_282_ShipFrom
 * 14  | Delivery mode                                                         | VAS_282_ColDeliveryMode
 * 15  | Promised                                                              | VAS_282_ColPromised
 * 16  | Value                                                                 | VAS_282_ColValue
 * 17  | Back                                                                  | VAS_282_Back
 * 18  | Close                                                                 | VAS_282_Close
 * 18a | SO date                                                               | VAS_282_SoDate
 * 19  | Date promised                                                         | VAS_282_DatePromised
 * 20  | SO value                                                              | VAS_282_SoValue
 * 21  | Document status                                                       | VAS_282_DocumentStatus
 * 22  | Delivery status                                                       | VAS_282_DeliveryStatus
 * 23  | Sales order lines                                                     | VAS_282_SalesOrderLines
 * 24  | Line                                                                  | VAS_282_ColLine
 * 25  | Product                                                               | VAS_282_ColProduct
 * 26  | Attribute                                                             | VAS_282_ColAttribute
 * 27  | UoM                                                                   | VAS_282_ColUom
 * 28  | Ordered                                                               | VAS_282_ColOrdered
 * 29  | Delivered                                                             | VAS_282_ColDelivered
 * 30  | Pending                                                               | VAS_282_ColPending
 * 31  | In stock                                                              | VAS_282_ColInStock
 * 32  | Rate                                                                  | VAS_282_ColRate
 * 33  | Amount                                                                | VAS_282_ColAmount
 * 34  | Line status                                                           | VAS_282_ColLineStatus
 * 35  | Delivered                                                             | VAS_282_DeliveryFull
 * 36  | Partially delivered                                                   | VAS_282_DeliveryPartial
 * 37  | Not delivered                                                         | VAS_282_DeliveryNone
 * 38  | Partly delivered                                                      | VAS_282_LinePartial
 * 39  | In process                                                            | VAS_282_LineInProcess
 * 40  | Sales order                                                           | VAS_282_SalesOrderPrefix
 * 41  | lines                                                                 | VAS_282_LinesSuffix
 * 42  | qty ordered                                                           | VAS_282_QtyOrderedSuffix
 * 43  | qty short of stock                                                    | VAS_282_QtyShortSuffix
 * 44  | Previous page                                                         | VAS_282_PrevPage
 * 45  | Next page                                                             | VAS_282_NextPage
 * 46  | of                                                                    | VAS_282_Of
 * 47  | Showing                                                               | VAS_282_Showing
 * 48  | Search is unavailable right now. Try again in a moment.               | VAS_282_LoadError
 * 49  | Month                                                                 | VAS_282_Month
 * 50  | Year                                                                  | VAS_282_Year
 * 51  | Delivery                                                              | VAS_282_ModeDelivery
 * 52  | Pickup                                                                | VAS_282_ModePickup
 * 53  | Shipper                                                               | VAS_282_ModeShipper
 * 54  | Lines                                                                 | VAS_282_StatLines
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

    // Fixed order and colour per mode CODE (not row position) - a month where a mode
    // drops to zero never reshuffles the others. Fallback English names match the
    // confirmed D/P/S override mapping exactly.
    var MODE_SCAFFOLD = [
        { code: 'D', msgKey: 'VAS_282_ModeDelivery', fallback: 'Delivery', color: '#A9D2FF' },
        { code: 'P', msgKey: 'VAS_282_ModePickup', fallback: 'Pickup', color: '#A3E0D4' },
        { code: 'S', msgKey: 'VAS_282_ModeShipper', fallback: 'Shipper', color: '#FFDCA1' }
    ];

    var now = new Date();
    var CUR_M = now.getMonth();
    var CUR_Y = now.getFullYear();

    /* design.md §Widget Header / §Measurement Setup: keep --dash-inline-size on
       :root equal to the dashboard container's current pixel width so the widget
       clamp resolves against the dashboard's visible width, not the viewport. A
       single document-level ResizeObserver serves every widget (matches VAS_269-281). */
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

    VAS.VAS_282_DeliveryModeWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas282-root">');
        var $shell, $list, $monthSel, $yearSel;
        var $mask, $modal, $mHead, $mTitle, $mSub, $mBack, $mBody, $mFoot;

        var SELF_ENDPOINT = 'VAS_282_DeliveryModeWidget/';
        // VAS163 2026-11-20: Sr 247 the document number opens the Sales Order record (as VAS_286).
        var ZOOM_WINDOW_NAME = 'VAS_SalesOrder';
        var zoomWindowId = 0;

        var mixState = 'loading'; // 'loading' | 'ready' | 'error'
        var rows = [];             // always 3 rows, D/P/S fixed order, zero-filled + overlaid
        var currency = { iso: '', symbol: '', precision: null }; // VAS163: base currency from GetDeliveryModeMix

        var docState = null;       // { modeCode, modeName, summary, docs:{page,size,total,rows} }
        var lineState = null;      // { order, lines, page, size, tableId }
        var cfgStack = [];
        var currentCfg = null;

        var translatedTexts = null;   // message-key -> translated text (see loadMessages)

        // Every message key used by this widget, translated in ONE call.
        function loadMessages() {
            var elements = [
                'VAS_282_Title', 'VAS_282_Subtitle', 'VAS_282_ZeroState', 'VAS_282_ErrorState', 'VAS_282_SubtitlePrefix',
                'VAS_282_StatShare', 'VAS_282_StatDispatchValue', 'VAS_282_StatSalesOrders', 'VAS_282_StatDispatches',
                'VAS_282_SectionHeading', 'VAS_282_ColSoNo', 'VAS_282_Customer', 'VAS_282_ShipFrom',
                'VAS_282_ColDeliveryMode', 'VAS_282_ColPromised', 'VAS_282_ColValue', 'VAS_282_Back', 'VAS_282_Close',
                'VAS_282_SoDate', 'VAS_282_DatePromised', 'VAS_282_SoValue', 'VAS_282_DocumentStatus',
                'VAS_282_DeliveryStatus', 'VAS_282_SalesOrderLines', 'VAS_282_ColLine', 'VAS_282_ColProduct',
                'VAS_282_ColAttribute', 'VAS_282_ColUom', 'VAS_282_ColOrdered', 'VAS_282_ColDelivered', 'VAS_282_ColPending',
                'VAS_282_ColInStock', 'VAS_282_ColRate', 'VAS_282_ColAmount', 'VAS_282_ColLineStatus',
                'VAS_282_DeliveryFull', 'VAS_282_LinePartial', 'VAS_282_LineInProcess', 'VAS_282_SalesOrderPrefix',
                'VAS_282_LinesSuffix', 'VAS_282_QtyOrderedSuffix', 'VAS_282_QtyShortSuffix', 'VAS_282_PrevPage',
                'VAS_282_NextPage', 'VAS_282_Of', 'VAS_282_Showing', 'VAS_282_LoadError', 'VAS_282_Month', 'VAS_282_Year',
                'VAS_282_ModeDelivery', 'VAS_282_ModePickup', 'VAS_282_ModeShipper', 'VAS_282_StatLines'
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
            if (hasLines && allDelivered) { return 'VAS_282_DeliveryFull'; }
            if (anyDelivered) { return 'VAS_282_DeliveryPartial'; }
            return 'VAS_282_DeliveryNone';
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

        // VAS163 2026-11-12: formatPercent was called but never defined (ReferenceError) - locale percent.
        function formatPercent(value) {
            if (value === null || value === undefined) { return '—'; }
            var num = Number(value);
            // VAS163 2026-11-25: Sr 290 percentage always with 1 decimal (browser culture), never rounded off.
            // VAS163 2026-11-30: Sr 311 percentage with 2 decimals (was 1)
            try { return (num / 100).toLocaleString(window.navigator.language, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
            catch (e) { return num.toFixed(2) + '%'; }
        }

        // VAS163 2026-11-25: Sr 290 share rounded to one decimal (not to a whole percent).
        function roundPercent1(value) {
            return Math.round(Number(value || 0) * 10) / 10;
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

        // VAS163 2026-11-20: Sr 251 quantities in the selected UOM can be fractional (browser culture).
        function formatQty(value) {
            return Number(value || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 2 });
        }

        // VAS163 2026-11-20: Sr 250 a description made only of blanks / separators is not an attribute value (as VAS_271).
        function hasAttributeValue(line) {
            var text = line ? line.AttributeText : '';
            return !!text && (line.HasAttribute !== false) && /[^\s\-‐-―_.,:;()\[\]\/\\|]/.test(String(text));
        }

        // VAS163 2026-11-20: Sr 252 In stock is in the product's base UOM; its name is shown when the line uses another UOM.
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
            return '<span class="vas282-cell' + (align === 'right' ? ' right' : '') + ' ' + cls + '" title="' + escapeHtml(value) + '">' + escapeHtml(value) + '</span>';
        }

        // VAS163 2026-12-01: lk / vk = message key of the caption / value (data-msgkey).
        function statTile(l, v, lk, vk) {
            return '<div class="vas282-mstat"><div class="l"' + mk(lk) + '>' + escapeHtml(l) + '</div><div class="v"' + mk(vk) + ' title="' + escapeHtml(v) + '">' + escapeHtml(v) + '</div></div>';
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
            $shell = $('<div class="vas282-shell"></div>');

            var $head = $('<div class="vas282-head"></div>');
            var $htxt = $('<div class="vas282-head-txt"></div>');
            $htxt.append('<p class="vas282-title" data-msgkey="VAS_282_Title">' + escapeHtml(label('VAS_282_Title', 'Delivery Mode')) + '</p>');
            $htxt.append('<p class="vas282-sub" data-msgkey="VAS_282_Subtitle">' + escapeHtml(label('VAS_282_Subtitle', 'Dispatches this month')) + '</p>');

            var $filter = $('<div class="vas282-mfilter"></div>');
            $monthSel = $('<select class="vas282-msel" data-msgkey="VAS_282_Month" aria-label="' + escapeHtml(label('VAS_282_Month', 'Month')) + '"></select>');
            $yearSel = $('<select class="vas282-msel" data-msgkey="VAS_282_Year" aria-label="' + escapeHtml(label('VAS_282_Year', 'Year')) + '"></select>');
            fillMonthSelect($monthSel);
            fillYearSelect($yearSel);
            $filter.append($monthSel, $yearSel);

            $head.append($htxt, $filter);

            $list = $('<div class="vas282-mixlist"></div>');

            $shell.append($head, $list);
            $root.append($shell);

            $monthSel.on('click', function (event) { event.stopPropagation(); });
            $yearSel.on('click', function (event) { event.stopPropagation(); });
            $monthSel.on('change', function () { loadDeliveryModeMix(); });
            $yearSel.on('change', function () { loadDeliveryModeMix(); });

            $list.on('click', function (event) {
                var row = event.target.closest ? event.target.closest('[data-mode]') : null;
                if (row) { openModeModal(row.getAttribute('data-mode')); }
            });
        }

        function skeletonRows() {
            var rows2 = '';
            for (var i = 0; i < MODE_SCAFFOLD.length; i++) {
                rows2 += '<div class="vas282-mixrow vas282-skel-row">' +
                    '<span class="vas282-skel-line"></span>' +
                    '<span class="vas282-track"><span class="vas282-fill"></span></span></div>';
            }
            return rows2;
        }

        function loadDeliveryModeMix() {
            mixState = 'loading';
            renderList();

            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetDeliveryModeMix',
                type: 'GET', dataType: 'json', cache: false,
                data: { month: selectedMonth(), year: selectedYear() },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error) { mixState = 'error'; rows = []; }
                    else { mixState = 'ready'; applyCurrency(parsed); rows = buildScaffoldRows(parsed.Modes || []); }
                    renderList();
                },
                error: function () {
                    mixState = 'error'; rows = [];
                    renderList();
                }
            });
        }

        // Zero-fills the fixed D/P/S scaffold with whatever modes the server
        // actually returned (per the prompt's own instruction that this overlay
        // happens in JS, not the API), then computes rounded percentages with the
        // residue assigned to the largest share so the bars always sum to 100.
        function buildScaffoldRows(serverModes) {
            var byCode = {};
            serverModes.forEach(function (m) { byCode[String(m.ModeCode || '').toUpperCase()] = m; });

            var totalValue = 0;
            var scaffolded = MODE_SCAFFOLD.map(function (s) {
                var m = byCode[s.code];
                var value = m ? Number(m.Value) || 0 : 0;
                totalValue += value;
                return {
                    ModeCode: s.code,
                    ModeName: m ? m.ModeName : label(s.msgKey, s.fallback),
                    ModeKey: m ? '' : s.msgKey, // VAS163 2026-12-01: message key of ModeName (data-msgkey) - the server name is a list value
                    Color: s.color,
                    Value: value,
                    Percent: 0
                };
            });

            if (totalValue > 0) {
                // VAS163 2026-11-25: Sr 290 shares to one decimal; the residue (in tenths) still goes to the
                // largest share so the bars sum to exactly 100.0.
                var sum = 0, largestIdx = 0, largestValue = -1;
                scaffolded.forEach(function (r, i) {
                    var tenths = Math.round((r.Value / totalValue) * 1000);
                    r.Percent = tenths / 10;
                    sum += tenths;
                    if (r.Value > largestValue) { largestValue = r.Value; largestIdx = i; }
                });
                var residue = 1000 - sum;
                if (residue !== 0) { scaffolded[largestIdx].Percent = (Math.round(scaffolded[largestIdx].Percent * 10) + residue) / 10; }
            }

            return scaffolded;
        }

        function renderList() {
            if (mixState === 'loading') {
                $list.html(skeletonRows());
                return;
            }
            if (mixState === 'error') {
                $list.html('<div class="vas282-empty" data-msgkey="VAS_282_ErrorState">' + escapeHtml(label('VAS_282_ErrorState', 'Mix unavailable')) + '</div>');
                VASSONet.retry($root, $self);
                return;
            }

            var totalValue = rows.reduce(function (sum, r) { return sum + r.Value; }, 0);
            if (totalValue <= 0) {
                $list.html('<div class="vas282-empty" data-msgkey="VAS_282_ZeroState">' + escapeHtml(label('VAS_282_ZeroState', 'No dispatches recorded this month')) + '</div>');
                return;
            }

            $list.html(rows.map(function (r) {
                return '<button type="button" class="vas282-mixrow" data-mode="' + r.ModeCode + '">' +
                    '<span class="vas282-line"><span class="vas282-n"' + mk(r.ModeKey) + ' title="' + escapeHtml(r.ModeName) + '">' + escapeHtml(r.ModeName) + '</span>' +
                    '<span class="vas282-v" title="' + escapeHtml(formatPercent(r.Percent)) + '">' + escapeHtml(formatPercent(r.Percent)) + '</span></span>' +
                    '<span class="vas282-track"><span class="vas282-fill" style="width:' + r.Percent + '%;background:' + r.Color + '"></span></span></button>';
            }).join(''));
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
            $mask = $('<div class="vas282-mask" role="dialog" aria-modal="true"></div>');
            $modal = $('<div class="vas282-modal"></div>');
            $mHead = $('<div class="vas282-mhead"></div>');
            var $htxt = $('<div class="vas282-htxt"></div>');
            $mBack = $('<button type="button" class="vas282-xbtn" data-msgkey="VAS_282_Back" aria-label="' + escapeHtml(label('VAS_282_Back', 'Back')) + '" hidden>' + icon('back') + '</button>');
            var $titleWrap = $('<div></div>');
            $mTitle = $('<h2></h2>');
            $mSub = $('<div class="vas282-msub"></div>');
            $titleWrap.append($mTitle, $mSub);
            $htxt.append($mBack, $titleWrap);
            var $closeBtn = $('<button type="button" class="vas282-xbtn" data-msgkey="VAS_282_Close" aria-label="' + escapeHtml(label('VAS_282_Close', 'Close')) + '">' + icon('close') + '</button>');
            $mHead.append($htxt, $closeBtn);

            $mBody = $('<div class="vas282-mbody"></div>');
            $mFoot = $('<div class="vas282-mfoot"></div>');

            $modal.append($mHead, $mBody, $mFoot);
            $mask.append($modal);
            $('body').append($mask);

            $closeBtn.on('click', closeModal);
            $mBack.on('click', backModal);
            $mBody.on('click', function (event) {
                var pageBtn = event.target.closest ? event.target.closest('[data-dir]') : null;
                if (pageBtn) { turnPage(pageBtn.getAttribute('data-table'), Number(pageBtn.getAttribute('data-dir'))); return; }
                var soBtn = event.target.closest ? event.target.closest('[data-so]') : null;
                // VAS163 2026-11-20: Sr 247 the document number navigates to the record on the Sales Order screen.
                if (soBtn) { openRecordInWindow(Number(soBtn.getAttribute('data-so'))); return; }
                var linesBtn = event.target.closest ? event.target.closest('[data-lines]') : null;
                if (linesBtn) { openLinesModal(Number(linesBtn.getAttribute('data-lines'))); return; }
            });
        }

        function bindDocumentLevelEvents() {
            var ns = '.vas282-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');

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
            docState = null;
            lineState = null;
        }

        function showLoading(title, titleKey) {
            $mBack.prop('hidden', !cfgStack.length);
            $mTitle.text(title || '').attr('data-msgkey', titleKey || null);
            $mSub.text('').attr('data-msgkey', null);
            $mBody.html('<div class="vas282-mstate">…</div>');
            $mFoot.html('');
            $mask.addClass('is-open');
        }

        function showLoadError() {
            $mBody.html('<div class="vas282-mstate" data-msgkey="VAS_282_LoadError">' + escapeHtml(label('VAS_282_LoadError', 'Search is unavailable right now. Try again in a moment.')) + '</div>');
        }

        /* ============================================================
         * Mode drill-down (top-level modal opened from a row click)
         * ============================================================ */
        function openModeModal(modeCode) {
            var row = rows.filter(function (r) { return r.ModeCode === modeCode; })[0];
            if (!row) { return; }

            showLoading(row.ModeName, row.ModeKey);

            fetchModeDispatches(modeCode, 0, MAX_ROWS_PER_PAGE, function (ok, summary, total, list) {
                if (!ok) { showLoadError(); return; }
                docState = { modeCode: modeCode, modeName: row.ModeName, modeKey: row.ModeKey, summary: summary, docs: { page: 0, size: MAX_ROWS_PER_PAGE, total: total, rows: list } };
                showScreen(buildModeCfg(row), false);
            });
        }

        function buildModeCfg(row) {
            return {
                title: row.ModeName,
                titleKey: row.ModeKey,
                subtitleKey: 'VAS_282_SubtitlePrefix',
                subtitle: label('VAS_282_SubtitlePrefix', 'Dispatches by delivery mode') + ' · ' + periodLabel(),
                size: '',
                render: renderModeBody
            };
        }

        function fetchModeDispatches(modeCode, page, size, cb) {
            VASSONet.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetModeDispatches',
                type: 'GET', dataType: 'json', cache: false,
                data: { modeCode: modeCode, month: selectedMonth(), year: selectedYear(), page: page, size: size },
                success: function (res) {
                    var parsed = parseResponse(res);
                    if (parsed.Error || !parsed.Summary) { cb(false); return; }
                    cb(true, parsed.Summary, Number(parsed.Total || 0), (parsed.Rows || []).map(normalizeDispatchRow));
                },
                error: function () { cb(false); }
            });
        }

        function normalizeDispatchRow(row) {
            return {
                SalesOrderId: Number(row.SalesOrderId) || 0,
                SalesOrderNumber: row.SalesOrderNumber || '',
                CustomerName: row.CustomerName || '',
                WarehouseName: row.WarehouseName || '',
                ModeLabel: row.ModeLabel || '',
                PromisedDate: row.PromisedDate || '',
                DispatchValue: Number(row.DispatchValue) || 0,
                // VAS163 2026-11-11: Row 93 - document (price list) currency of the value column.
                CurrencySymbol: row.CurrencySymbol || '',
                CurrencyIso: row.CurrencyIso || '',
                CurrencyPrecision: (typeof row.CurrencyPrecision === 'number') ? row.CurrencyPrecision : 2
            };
        }

        function renderModeBody() {
            var summary = docState.summary;
            var share = summary.TotalValue > 0 ? roundPercent1((summary.ModeValue / summary.TotalValue) * 100) : 0; // VAS163 2026-11-25: Sr 290 one decimal

            var statsHtml = '<div class="vas282-mstats">' +
                statTile(label('VAS_282_StatShare', 'Share of dispatch value'), formatPercent(share), 'VAS_282_StatShare') +
                statTile(label('VAS_282_StatDispatchValue', 'Dispatch value'), formatMoney(summary.ModeValue), 'VAS_282_StatDispatchValue') +
                statTile(label('VAS_282_StatSalesOrders', 'Sales orders'), formatNum(summary.OrderCount), 'VAS_282_StatSalesOrders') +
                statTile(label('VAS_282_StatDispatches', 'Dispatches'), formatNum(summary.DispatchCount), 'VAS_282_StatDispatches') +
            '</div>';

            var secHtml = '<div class="vas282-msec" data-msgkey="VAS_282_SectionHeading">' + escapeHtml(label('VAS_282_SectionHeading', 'Sales orders dispatched on this mode')) + '</div>';

            if (docState.docs.total <= 0) {
                $mBody.html(statsHtml + secHtml + '<div class="vas282-mstate" data-msgkey="VAS_282_ZeroState">' + escapeHtml(label('VAS_282_ZeroState', 'No dispatches recorded this month')) + '</div>');
            } else {
                $mBody.html(statsHtml + secHtml + '<div class="vas282-mtwrap"><div class="vas282-mtbl" id="vas282-docstbl"></div></div>');
                drawDocumentsTable();
            }

            $mFoot.html('<span class="vas282-foot-note"></span><span><button type="button" class="vas282-btn" id="vas282-mclose" data-msgkey="VAS_282_Close">' + escapeHtml(label('VAS_282_Close', 'Close')) + '</button></span>');
            $mFoot.find('#vas282-mclose').on('click', closeModal);
        }

        // Minimal column set per the confirmed override (SO No / Customer /
        // Ship from / Delivery mode / Promised / Value) - the leading icon column
        // is preserved from the shared reference pattern (view lines quick-access),
        // but there is no Representative/Status/Delivery-status chip here.
        var DOC_COLS = [
            { key: 'icon', label: '', w: .32 },
            { key: 'so', label: label('VAS_282_ColSoNo', 'SO No'), mk: 'VAS_282_ColSoNo', w: 1.15 },
            { key: 'customer', label: label('VAS_282_Customer', 'Customer'), mk: 'VAS_282_Customer', w: 1.7 },
            { key: 'wh', label: label('VAS_282_ShipFrom', 'Ship from'), mk: 'VAS_282_ShipFrom', w: 1.2 },
            { key: 'mode', label: label('VAS_282_ColDeliveryMode', 'Delivery mode'), mk: 'VAS_282_ColDeliveryMode', w: 1.2 },
            { key: 'promised', label: label('VAS_282_ColPromised', 'Promised'), mk: 'VAS_282_ColPromised', w: 1 },
            { key: 'value', label: label('VAS_282_ColValue', 'Value'), mk: 'VAS_282_ColValue', w: .95, align: 'right' }
        ];

        function drawDocumentsTable() {
            var el = ($mask ? $mask.find('#vas282-docstbl')[0] : null); // VAS163 2026-12-02: Sr 212 look inside this widget's own pop-up (a duplicate id elsewhere left the lines empty)
            if (!el || !docState) { return; }
            var docs = docState.docs;
            var tpl = DOC_COLS.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(docs.total / docs.size));

            var head = '<div class="vas282-mrow vas282-mhead-row" style="grid-template-columns:' + tpl + '">' +
                DOC_COLS.map(function (c) { return '<span class="vas282-cell' + (c.align === 'right' ? ' right' : '') + '"' + mk(c.mk) + ' title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = docs.rows.map(function (row) {
                var cells = [
                    '<span class="vas282-cell center"><button type="button" class="vas282-iconbtn" data-lines="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + icon('lines') + '</button></span>',
                    '<span class="vas282-cell"><button type="button" class="vas282-lnk" data-so="' + row.SalesOrderId + '" title="' + escapeHtml(row.SalesOrderNumber) + '">' + escapeHtml(row.SalesOrderNumber) + '</button></span>',
                    cellHtml(row.CustomerName, 'vas282-c-prim'),
                    cellHtml(row.WarehouseName || '—', 'vas282-c-std'),
                    cellHtml(row.ModeLabel, 'vas282-c-std'),
                    cellHtml(formatDateFull(row.PromisedDate), 'vas282-c-std'),
                    // VAS163 2026-11-11: Row 93 - value in the order's own (price list) currency.
                    cellHtml(formatDocAmount(row.DispatchValue, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), 'vas282-c-emph', 'right')
                ];
                return '<div class="vas282-mrow" style="grid-template-columns:' + tpl + '">' + cells.join('') + '</div>';
            }).join('');

            var start = docs.page * docs.size;
            var showingLabel = label('VAS_282_Showing', 'Showing') + ' ' + formatNum(docs.total ? (start + 1) : 0) + '–' + formatNum(start + docs.rows.length) + ' ' + label('VAS_282_Of', 'of') + ' ' + formatNum(docs.total) + ' · ' + docState.modeName.toLowerCase();

            var foot = '<div class="vas282-mtfoot"><span class="vas282-helper"' + mk('VAS_282_Showing, VAS_282_Of' + (docState.modeKey ? ', ' + docState.modeKey : '')) + '>' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas282-pager">' +
                        '<button type="button" class="vas282-pbtn" data-table="docs" data-dir="-1"' + (docs.page === 0 ? ' disabled' : '') + ' data-msgkey="VAS_282_PrevPage" aria-label="' + escapeHtml(label('VAS_282_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas282-ptxt" data-msgkey="VAS_282_Of">' + formatNum(docs.page + 1) + ' ' + escapeHtml(label('VAS_282_Of', 'of')) + ' ' + formatNum(pages) + '</span>' +
                        '<button type="button" class="vas282-pbtn" data-table="docs" data-dir="1"' + (docs.page >= pages - 1 ? ' disabled' : '') + ' data-msgkey="VAS_282_NextPage" aria-label="' + escapeHtml(label('VAS_282_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas282-mbody-rows">' + body + '</div>' + foot;
        }

        function turnPage(table, dir) {
            if (table === 'docs' && docState) {
                var docs = docState.docs;
                var pages = Math.max(1, Math.ceil(docs.total / docs.size));
                var next = Math.min(pages - 1, Math.max(0, docs.page + dir));
                if (next === docs.page) { return; }
                fetchModeDispatches(docState.modeCode, next, docs.size, function (ok, summary, total, list) {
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
            if (line.QtyDelivered >= line.QtyOrdered && line.QtyOrdered > 0) { return { text: label('VAS_282_DeliveryFull', 'Delivered'), key: 'VAS_282_DeliveryFull', cls: 'vas282-chip-info' }; }
            if (line.QtyDelivered > 0) { return { text: label('VAS_282_LinePartial', 'Partly delivered'), key: 'VAS_282_LinePartial', cls: 'vas282-chip-warn' }; }
            return { text: label('VAS_282_LineInProcess', 'In process'), key: 'VAS_282_LineInProcess', cls: 'vas282-chip-neutral' };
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

        /* VAS163 2026-11-20: Sr 247 navigates to the Sales Order record (same as VAS_286 openRecordInWindow).
           Hosted inside the Sales Order window (windowNo >= 0) the host's value-changed channel re-queries
           the window it is in; on the Home page the shared zoom helper opens the Sales Order window. */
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

        function openRecordModal(orderId) {
            showLoading((docState ? docState.modeName : label('VAS_282_Title', 'Delivery Mode')) + '…', docState ? docState.modeKey : 'VAS_282_Title');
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
            return '<div class="vas282-mstats">' +
                statTile(label('VAS_282_Customer', 'Customer'), order.CustomerName, 'VAS_282_Customer') +
                statTile(label('VAS_282_SoDate', 'SO date'), formatDateFull(order.SalesOrderDate), 'VAS_282_SoDate') +
                statTile(label('VAS_282_DatePromised', 'Date promised'), formatDateFull(order.DatePromised), 'VAS_282_DatePromised') +
                statTile(label('VAS_282_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || ''), 'VAS_282_SoValue') +
                statTile(label('VAS_282_ShipFrom', 'Ship from'), order.WarehouseName, 'VAS_282_ShipFrom') +
                statTile(label('VAS_282_ColDeliveryMode', 'Delivery mode'), order.DeliveryMode, 'VAS_282_ColDeliveryMode') +
                statTile(label('VAS_282_DocumentStatus', 'Document status'), order.DocumentStatus, 'VAS_282_DocumentStatus') +
                statTile(label('VAS_282_DeliveryStatus', 'Delivery status'), order.DeliveryStatus, 'VAS_282_DeliveryStatus', orderDeliveryKey(lines)) +
            '</div>';
        }

        function renderRecordBody(order, lines) {
            var secHtml = '<div class="vas282-msec" data-msgkey="VAS_282_SalesOrderLines">' + escapeHtml(label('VAS_282_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(soHeaderStats(order, lines) + secHtml + '<div class="vas282-mtwrap"><div class="vas282-mtbl" id="vas282-linetbl-record"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas282-linetbl-record', showAttribute: lines.some(hasAttributeValue) }; // VAS163 2026-11-20: Sr 250
            drawLineTable('vas282-linetbl-record');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas282-mback').on('click', backModal);
            $mFoot.find('#vas282-mclose').on('click', closeModal);
        }

        function lineFootHtml(order, lines) {
            // VAS163 2026-11-20: Sr 249 / 251 Item-type lines only, quantities in the selected UOM.
            var qtyOrdered = 0, qtyShort = 0;
            lines.forEach(function (line) {
                if (!line.IsItem) { return; }
                qtyOrdered += Number(line.QtyOrdered) || 0;
                qtyShort += Number(line.QtyShort) || 0;
            });
            var footNote = formatNum(lines.length) + ' ' + label('VAS_282_LinesSuffix', 'lines') +
                ' · ' + formatQty(qtyOrdered) + ' ' + label('VAS_282_QtyOrderedSuffix', 'qty ordered') +
                ' · ' + order.DeliveryStatus +
                (qtyShort > 0 ? ' · ' + formatQty(qtyShort) + ' ' + label('VAS_282_QtyShortSuffix', 'qty short of stock') : '');

            var footKeys = 'VAS_282_LinesSuffix, VAS_282_QtyOrderedSuffix, ' + orderDeliveryKey(lines) + (qtyShort > 0 ? ', VAS_282_QtyShortSuffix' : '');

            return '<span class="vas282-foot-note"' + mk(footKeys) + '>' + escapeHtml(footNote) + '</span>' +
                '<span><button type="button" class="vas282-btn" id="vas282-mback" data-msgkey="VAS_282_Back">' + escapeHtml(label('VAS_282_Back', 'Back')) + '</button> ' +
                '<button type="button" class="vas282-btn" id="vas282-mclose" data-msgkey="VAS_282_Close">' + escapeHtml(label('VAS_282_Close', 'Close')) + '</button></span>';
        }

        function openLinesModal(orderId) {
            showLoading(label('VAS_282_SalesOrderLines', 'Sales order lines') + '…', 'VAS_282_SalesOrderLines');
            fetchOrderDetail(orderId, function (detail) {
                if (!detail) { showLoadError(); return; }
                showScreen(buildLinesCfg(detail.order, detail.lines), true);
            });
        }

        function buildLinesCfg(order, lines) {
            return {
                title: label('VAS_282_SalesOrderLines', 'Sales order lines') + ' · ' + order.SalesOrderNumber,
                titleKey: 'VAS_282_SalesOrderLines',
                subtitleKey: order.DeliveryStatus ? orderDeliveryKey(lines) : '',
                subtitle: [order.CustomerName, formatDateFull(order.SalesOrderDate), order.DeliveryStatus].filter(function (p) { return p; }).join(' · '),
                size: 'md',
                render: function () { renderLinesBody(order, lines); }
            };
        }

        function renderLinesBody(order, lines) {
            // VAS163 2026-11-20: Sr 253 the Ordered / Pending cards count Item-type product lines only.
            var qtyOrdered = 0, qtyPending = 0;
            lines.forEach(function (l) {
                if (!l.IsItem) { return; }
                qtyOrdered += Number(l.QtyOrdered) || 0;
                qtyPending += Number(l.QtyPending) || 0;
            });

            var breadcrumb = '<div class="vas282-polink" data-msgkey="VAS_282_SalesOrderPrefix">' + escapeHtml(label('VAS_282_SalesOrderPrefix', 'Sales order')) +
                ' <button type="button" class="vas282-lnk" data-so="' + order.SalesOrderId + '">' + escapeHtml(order.SalesOrderNumber) + '</button>' +
                ' · ' + escapeHtml(formatDateFull(order.SalesOrderDate)) + ' · ' + escapeHtml(order.DocumentStatus) + '</div>';

            var stats = '<div class="vas282-mstats">' +
                statTile(label('VAS_282_StatLines', 'Lines'), formatNum(lines.length), 'VAS_282_StatLines') +
                statTile(label('VAS_282_SoValue', 'SO value'), formatMoney(order.OrderValue, order.CurrencySymbol || '', order.CurrencyPrecision, order.CurrencyIso || ''), 'VAS_282_SoValue') +
                statTile(label('VAS_282_ColOrdered', 'Ordered'), formatQty(qtyOrdered), 'VAS_282_ColOrdered') +
                statTile(label('VAS_282_ColPending', 'Pending'), formatQty(qtyPending), 'VAS_282_ColPending') +
            '</div>';

            var secHtml = '<div class="vas282-msec" data-msgkey="VAS_282_SalesOrderLines">' + escapeHtml(label('VAS_282_SalesOrderLines', 'Sales order lines')) + '</div>';
            $mBody.html(breadcrumb + stats + secHtml + '<div class="vas282-mtwrap"><div class="vas282-mtbl" id="vas282-linetbl-lines"></div></div>');

            lineState = { order: order, lines: lines, page: 0, size: MAX_ROWS_PER_PAGE, tableId: 'vas282-linetbl-lines', showAttribute: lines.some(hasAttributeValue) }; // VAS163 2026-11-20: Sr 250
            drawLineTable('vas282-linetbl-lines');

            $mFoot.html(lineFootHtml(order, lines));
            $mFoot.find('#vas282-mback').on('click', backModal);
            $mFoot.find('#vas282-mclose').on('click', closeModal);
        }

        var LINE_COLS = [
            { key: 'no', label: label('VAS_282_ColLine', 'Line'), mk: 'VAS_282_ColLine', w: .35, align: 'right' },
            { key: 'product', label: label('VAS_282_ColProduct', 'Product'), mk: 'VAS_282_ColProduct', w: 1.5 },
            { key: 'attr', label: label('VAS_282_ColAttribute', 'Attribute'), mk: 'VAS_282_ColAttribute', w: 1.1 },
            { key: 'uom', label: label('VAS_282_ColUom', 'UoM'), mk: 'VAS_282_ColUom', w: .5 },
            { key: 'ordered', label: label('VAS_282_ColOrdered', 'Ordered'), mk: 'VAS_282_ColOrdered', w: .7, align: 'right' },
            { key: 'delivered', label: label('VAS_282_ColDelivered', 'Delivered'), mk: 'VAS_282_ColDelivered', w: .7, align: 'right' },
            { key: 'pending', label: label('VAS_282_ColPending', 'Pending'), mk: 'VAS_282_ColPending', w: .7, align: 'right' },
            { key: 'instock', label: label('VAS_282_ColInStock', 'In stock'), mk: 'VAS_282_ColInStock', w: .7, align: 'right' },
            { key: 'rate', label: label('VAS_282_ColRate', 'Rate'), mk: 'VAS_282_ColRate', w: .7, align: 'right' },
            { key: 'amount', label: label('VAS_282_ColAmount', 'Amount'), mk: 'VAS_282_ColAmount', w: .9, align: 'right' },
            { key: 'status', label: label('VAS_282_ColLineStatus', 'Line status'), mk: 'VAS_282_ColLineStatus', w: 1 }
        ];

        function drawLineTable(tableId) {
            var el = document.getElementById(tableId);
            if (!el || !lineState) { return; }

            // VAS163 2026-11-20: Sr 250 Attribute column hidden when no line of the order has one.
            var showAttribute = !!lineState.showAttribute;
            var cols = LINE_COLS.filter(function (c) { return showAttribute || c.key !== 'attr'; });
            var tpl = cols.map(function (c) { return 'minmax(0,' + c.w + 'fr)'; }).join(' ');
            var pages = Math.max(1, Math.ceil(lineState.lines.length / lineState.size));
            if (lineState.page > pages - 1) { lineState.page = pages - 1; }
            var start = lineState.page * lineState.size;
            var slice = lineState.lines.slice(start, start + lineState.size);

            var head = '<div class="vas282-mrow vas282-mhead-row" style="grid-template-columns:' + tpl + '">' +
                cols.map(function (c) { return '<span class="vas282-cell' + (c.align === 'right' ? ' right' : '') + '"' + mk(c.mk) + ' title="' + escapeHtml(c.label) + '">' + escapeHtml(c.label) + '</span>'; }).join('') +
            '</div>';

            var body = slice.map(function (line) {
                // VAS163 2026-11-20: Sr 248 / 249 / 251 / 252 charge and non-item lines show the name and the
                // ordered qty only (dash for delivered / pending / stock, no line status); quantities in the
                // selected UOM; In stock in the base UOM.
                var isItem = !!line.IsItem;
                var st = isItem ? lineStatus(line) : null;
                var cells = [
                    cellHtml(formatNum(line.LineNo), 'vas282-c-std', 'right'),
                    cellHtml(line.ProductName, 'vas282-c-prim'),
                    showAttribute ? cellHtml(hasAttributeValue(line) ? line.AttributeText : '', 'vas282-c-std') : '',
                    cellHtml(line.UomName, 'vas282-c-std'),
                    cellHtml(isItem ? formatQty(line.QtyOrdered) : '—', 'vas282-c-std', 'right'), // VAS163 2026-11-25: Sr 249 non-item lines show '—' in Ordered too (as VAS_288)
                    cellHtml(isItem ? formatQty(line.QtyDelivered) : '—', 'vas282-c-std', 'right'),
                    cellHtml(isItem ? formatQty(line.QtyPending) : '—', 'vas282-c-prim', 'right'),
                    cellHtml(isItem ? inStockText(line) : '—', (isItem && Number(line.QtyShort) > 0 ? 'vas282-c-short' : 'vas282-c-ok'), 'right'),
                    cellHtml(formatMoney(line.Rate, lineState.order.CurrencySymbol || '', Math.max(2, (typeof lineState.order.CurrencyPrecision === 'number') ? lineState.order.CurrencyPrecision : 2), lineState.order.CurrencyIso || ''), 'vas282-c-std', 'right'),
                    cellHtml(formatMoney(line.Amount, lineState.order.CurrencySymbol || '', lineState.order.CurrencyPrecision, lineState.order.CurrencyIso || ''), 'vas282-c-emph', 'right')
                ].join('') + (st
                    ? '<span class="vas282-cell"><span class="vas282-chip ' + st.cls + '"' + mk(st.key) + ' title="' + escapeHtml(st.text) + '">' + escapeHtml(st.text) + '</span></span>'
                    : '<span class="vas282-cell"></span>');
                return '<div class="vas282-mrow" style="grid-template-columns:' + tpl + '">' + cells + '</div>';
            }).join('');

            var showingLabel = label('VAS_282_Showing', 'Showing') + ' ' + formatNum(lineState.lines.length ? (start + 1) : 0) + '–' + formatNum(start + slice.length) + ' ' + label('VAS_282_Of', 'of') + ' ' + formatNum(lineState.lines.length);

            var foot = '<div class="vas282-mtfoot"><span class="vas282-helper" data-msgkey="VAS_282_Showing, VAS_282_Of">' + escapeHtml(showingLabel) + '</span>' +
                (pages > 1 ?
                    '<span class="vas282-pager">' +
                        '<button type="button" class="vas282-pbtn" data-table="lines" data-dir="-1"' + (lineState.page === 0 ? ' disabled' : '') + ' data-msgkey="VAS_282_PrevPage" aria-label="' + escapeHtml(label('VAS_282_PrevPage', 'Previous page')) + '">' + icon('prev') + '</button>' +
                        '<span class="vas282-ptxt" data-msgkey="VAS_282_Of">' + formatNum(lineState.page + 1) + ' ' + escapeHtml(label('VAS_282_Of', 'of')) + ' ' + formatNum(pages) + '</span>' +
                        '<button type="button" class="vas282-pbtn" data-table="lines" data-dir="1"' + (lineState.page >= pages - 1 ? ' disabled' : '') + ' data-msgkey="VAS_282_NextPage" aria-label="' + escapeHtml(label('VAS_282_NextPage', 'Next page')) + '">' + icon('next') + '</button>' +
                    '</span>' : '<span></span>') +
            '</div>';

            el.innerHTML = head + '<div class="vas282-mbody-rows">' + body + '</div>' + foot;
        }

        /* Sizes each visible table's rows-per-page to the space actually left in
           the modal body, so the body never grows an inner scrollbar. */
        function fitTable(id, currentSize, onResize) {
            var el = document.getElementById(id);
            if (!el) { return; }
            var avail = el.clientHeight;
            if (avail < 40) { return; }
            var head = el.querySelector('.vas282-mhead-row');
            var foot = el.querySelector('.vas282-mtfoot');
            var row = el.querySelector('.vas282-mbody-rows .vas282-mrow');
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
                fitTable('vas282-docstbl', docState.docs.size, function (n) {
                    var docs = docState.docs;
                    var newPages = Math.max(1, Math.ceil(docs.total / n));
                    var page = Math.min(docs.page, newPages - 1);
                    fetchModeDispatches(docState.modeCode, page, n, function (ok, summary, total, list) {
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
            loadDeliveryModeMix();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            var ns = '.vas282-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');
            $(document).off(ns);
            $(window).off(ns);
            if ($mask) { $mask.remove(); }
            $root.remove();
        };

        this.refreshWidget = function () { loadDeliveryModeMix(); };
    };

    VAS.VAS_282_DeliveryModeWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_282_DeliveryModeWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_282_DeliveryModeWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_282_DeliveryModeWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_282_DeliveryModeWidget.prototype.dispose = function () {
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
