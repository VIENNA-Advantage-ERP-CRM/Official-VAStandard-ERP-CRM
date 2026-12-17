/**
 * VAS_140 Contracts Expiring Widget (Customers module dashboard)
 * Purpose - 3x1 glass widget: active contracts expiring in the next 90 days split
 *           into three urgency windows (<=30d red, 31-60d amber, 61-90d blue). Each
 *           card shows the distinct contract count, converted value at stake and a
 *           high-value count. Header shows "Next 90 days · N high-value" and a
 *           "High-value ->" link. Clicking a card opens that window's contract list;
 *           the header link opens all high-value contracts. High-value = converted
 *           value >= 1.5x the average across the whole 0-90 population.
 * Design  - contracts-expiring.html (attached) + Design Specs/dashboard-widgets.md.
 *           Glass surface, icon-well header, three tinted urgency columns; drill-down
 *           contract-list modal with the shared circular pager. Internal sizing in em
 *           against the widget-root clamp; borders/strokes in px. CSS vas140-*.
 *
 * Backend - VAS_140_ContractsExpiringWidget/GetBuckets                (three windows + totals)
 *           VAS_140_ContractsExpiringWidget/GetContracts (bucket)     (paged drill-down list)
 *
 * Routing - 2026-12-14: a list row opens the CONTRACT record (not the customer),
 *           in the window of the register it came from: VAS_ContractMaster for
 *           Contract Master rows, the Service Contract window for C_Contract rows.
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                       | Message Key
 * ----+------------------------------------+--------------------------------
 *  1  | Contracts expiring                 | VAS_140_ContractsExpiring
 *  2  | Next 90 days                       | VAS_140_Next90Days
 *  3  | high-value                         | VAS_140_HighValue
 *  4  | High-value                         | VAS_140_HighValueLink
 *  5  | Expiring                           | VAS_140_Expiring
 *  6  | value                              | VAS_140_Value
 *  7  | ≤30d                               | VAS_140_Le30
 *  8  | 31–60d                             | VAS_140_D3160
 *  9  | 61–90d                             | VAS_140_D6190
 * 10  | of                                 | VAS_140_Of
 * 10a | Showing                            | VAS_140_Showing
 * 10b | Previous page                      | VAS_140_PrevPage
 * 10c | Next page                          | VAS_140_NextPage
 * 11  | Nothing here right now.            | VAS_140_NothingHere
 * 12  | No contracts.                      | VAS_140_NoContracts
 * 13  | Unable to load contracts.          | VAS_140_UnableToLoad
 * 14  | Retry                              | VAS_140_Retry
 * 15  | Close                              | VAS_140_Close
 * 16  | Contracts expiring                 | VAS_140_ListTitle (prefix)
 * 17  | High-value contracts               | VAS_140_HighValueTitle
 * 18  | Next 90 days                       | VAS_140_All90Title
 * 19  | Automatic                          | VAS_140_RenewalA
 * 20  | Manual                             | VAS_140_RenewalM
 * 21  | No owner                           | VAS_140_NoOwner
 * 22  | expires in                         | VAS_140_ExpiresIn
 * 23  | d                                  | VAS_140_Days
 * ──────────────────────────────────────────────────────────────────────────
 * VAI052 16-Dec-2026: data-msgkey added on elements that show AD_Message text.
 */
; VAS = window.VAS || {};

; (function (VAS, $) {

    /* A list row opens the contract record. The list combines two contract
       registers, so the target depends on the row's source ('VAS' or 'CORE').
       VAS.ZoomUtil resolves the AD_Window_ID from the new name, then the old name,
       then VAS_ZoomScreenConfig. */
    var CONTRACT_ZOOM = {
        VAS: { column: 'VAS_ContractMaster_ID', newName: 'VAS_ContractMaster', oldName: 'Contract Master' },
        CORE: { column: 'C_Contract_ID', newName: 'VAS_ServiceContract', oldName: 'Service Contract' }
    };

    // 2026-09-23: ".vis-widget-container" is the dashboard's outer 9-column grid
    // wrapper shared by every widget on the page, not this widget's own cell -
    // measuring it pinned the font clamp at its max regardless of this widget's
    // real (narrower, window-embedded) column width, which squeezed
    // .vas140-col-val down to zero height (see .vas140-col-val's flex-shrink: 0
    // fix in the CSS). Fixed by measuring the widget's own root element directly.
    function ensureDashInlineSizeVar($el) {
        if (typeof ResizeObserver === 'undefined') { return; }
        var el = $el[0];
        if (!el) { return; }
        var write = function () { el.style.setProperty('--dash-inline-size', el.clientWidth + 'px'); };
        var observer = new ResizeObserver(write);
        observer.observe(el);
        write();
        $el.data('vas140-size-observer', observer);
    }

    VAS.VAS_140_ContractsExpiringWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas140-root">');
        var $sub;
        var $band;

        var widgetCurrency = { symbol: '', iso: '', precision: 2 };

        // Drill-down modal state.
        var $list, $listBody, $listPager, $listTitle;
        var listBucket = 'ALL_90', listOffset = 0, listTotal = 0, listSeq = 0;
        var listCurrency = { symbol: '', iso: '', precision: 2 };
        var LIST_PAGE = 7;


        // Urgency windows (red -> amber -> blue).
        var WINDOWS = [
            { key: 'LE_30', labelKey: 'VAS_140_Le30', labelText: '≤30d', color: '#ED1C24' },
            { key: 'D31_60', labelKey: 'VAS_140_D3160', labelText: '31–60d', color: '#D78B10' },
            { key: 'D61_90', labelKey: 'VAS_140_D6190', labelText: '61–90d', color: '#0083DA' }
        ];

        var translatedTexts = null;

        /** Loads every message key used by this widget in one VIS.Msg.translate call. */
        function loadMessages() {
            var elements = [
                'Loading',
                'VAS_140_ContractsExpiring',
                'VAS_140_Next90Days',
                'VAS_140_HighValue',
                'VAS_140_HighValueLink',
                'VAS_140_Expiring',
                'VAS_140_Value',
                'VAS_140_Le30',
                'VAS_140_D3160',
                'VAS_140_D6190',
                'VAS_140_Of',
                'VAS_140_Showing',
                'VAS_140_PrevPage',
                'VAS_140_NextPage',
                'VAS_140_NoContracts',
                'VAS_140_UnableToLoad',
                'VAS_140_Retry',
                'VAS_140_Close',
                'VAS_140_HighValueTitle',
                'VAS_140_All90Title',
                'VAS_140_RenewalA',
                'VAS_140_RenewalM',
                'VAS_140_NoOwner',
                'VAS_140_Days'
            ];
            try {
                translatedTexts = VIS.Msg.translate(VIS.Env.getCtx(), elements, true) || {};
            } catch (e) {
                translatedTexts = {};
            }
        }
        function label(key, fallback) {
            if (translatedTexts === null) { loadMessages(); }
            var v = translatedTexts ? translatedTexts[key] : null;
            if (v == null || v === '' || v === key || String(v).charAt(0) === '[') {
                return key;   // VAI154: text only from AD_Message, no English backup
            }
            return v;
        }
        /* data-msgkey attribute for the message key(s) an element shows (comma-separated). */
        function msgKeyAttr() {
            var keys = [];
            for (var i = 0; i < arguments.length; i++) {
                if (arguments[i] && keys.indexOf(arguments[i]) < 0) { keys.push(arguments[i]); }
            }
            return keys.length ? ' data-msgkey="' + keys.join(', ') + '"' : '';
        }
        function escapeHtml(value) {
            if (value == null) { return ''; }
            return String(value).replace(/[&<>"']/g, function (c) {
                return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
            });
        }
        function parseResponse(response) {
            var parsed = response;
            if (typeof parsed === 'string' && parsed.length) { parsed = JSON.parse(parsed); }
            if (typeof parsed === 'string' && parsed.length) { parsed = JSON.parse(parsed); }
            return parsed || {};
        }
        function formatCount(value) {
            var n = Number(value || 0);
            if (!isFinite(n)) { n = 0; }
            return Math.round(n).toLocaleString(window.navigator.language);
        }
        // Currency symbol placement for the browser locale: returns { symbol, before, space }.
        // With no ISO available the server-supplied symbol is kept, in front.
        function currencyAffix(iso, serverSymbol) {
            var fallback = { symbol: serverSymbol || iso || '', before: true, space: '' };
            if (!iso) { return fallback; }
            try {
                var parts = new Intl.NumberFormat(window.navigator.language, { style: 'currency', currency: iso }).formatToParts(1);
                var ci = -1, ii = -1, i;
                for (i = 0; i < parts.length; i++) {
                    if (parts[i].type === 'currency' && ci < 0) { ci = i; }
                    if (parts[i].type === 'integer' && ii < 0) { ii = i; }
                }
                if (ci < 0) { return fallback; }
                var before = ii < 0 || ci < ii;
                var adj = before ? parts[ci + 1] : parts[ci - 1];
                var space = adj && adj.type === 'literal' ? adj.value : '';
                return { symbol: parts[ci].value, before: before, space: space };
            } catch (e) { return fallback; }
        }
        // Standard precision of the supplied base-currency descriptor, falling back to
        // the session context when the endpoint did not send one.
        function precisionOf(cur) {
            var p = Number(cur && cur.precision);
            if (!isNaN(p) && p >= 0) { return p; }
            if (VIS.Env && VIS.Env.getCtx && VIS.Env.getCtx().getStdPrecision) {
                p = Number(VIS.Env.getCtx().getStdPrecision());
            }
            return !isNaN(p) && p >= 0 ? p : 0;
        }
        // Compact money against the base (accounting-schema) currency the endpoint
        // reported. VIS.Util.BrowserCultureFormatter.formatCompactAmount supplies the scaled magnitude at the
        // system-configured precision; the sign is composed before the symbol here.
        function formatMoney(value, cur) {
            var n = Number(value || 0); if (!isFinite(n)) { n = 0; }
            var sign = n < 0 ? '-' : '';
            var iso = (cur && cur.iso) || '';
            var aff = currencyAffix(iso, cur && cur.symbol);
            var compact = VIS.Util.BrowserCultureFormatter.formatCompactAmount(n, iso, precisionOf(cur));
            return sign + (aff.before ? aff.symbol + aff.space + compact : compact + aff.space + aff.symbol);
        }
        // 2026-11-18: hover tooltip - the FULL amount (browser culture, currency precision)
        // behind a compact amount (title text / ' title="..."' fragment, '' when unavailable).
        function fullMoney(value, cur) {
            if (!(window.VIS && VIS.Util && VIS.Util.BrowserCultureFormatter && typeof VIS.Util.BrowserCultureFormatter.formatFullAmount === 'function')) { return ''; }
            var n = Number(value || 0); if (!isFinite(n)) { n = 0; }
            return VIS.Util.BrowserCultureFormatter.formatFullAmount(n, (cur && cur.iso) || '', precisionOf(cur));
        }
        function fullTitleAttr(value, cur) {
            var full = fullMoney(value, cur);
            return full ? ' title="' + escapeHtml(full) + '"' : '';
        }
        function renewalLabel(code) {
            // VAS Contract Master uses ATC/MNL; core C_Contract used A/M.
            if (code === 'ATC' || code === 'A') { return label('VAS_140_RenewalA', 'Automatic'); }
            if (code === 'MNL' || code === 'M') { return label('VAS_140_RenewalM', 'Manual'); }
            return code || '';
        }
        // Message key behind renewalLabel(); a code shown as received has none.
        function renewalKey(code) {
            if (code === 'ATC' || code === 'A') { return 'VAS_140_RenewalA'; }
            if (code === 'MNL' || code === 'M') { return 'VAS_140_RenewalM'; }
            return '';
        }
        function urgencyColor(days) {
            var d = Number(days || 0);
            if (d <= 30) { return '#ED1C24'; }
            if (d <= 60) { return '#D78B10'; }
            return '#0083DA';
        }

        function icon(name) {
            if (name === 'doc') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path></svg>';
            }
            if (name === 'star') {
                return '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>';
            }
            if (name === 'chev') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>';
            }
            if (name === 'chevL') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>';
            }
            if (name === 'arrow') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>';
            }
            if (name === 'close') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>';
            }
            return '';
        }

        /* ---------- Cards ---------- */

        function loadBuckets() {
            renderCardsState(label('Loading', 'Loading…'), 'Loading');
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_140_ContractsExpiringWidget/GetBuckets',
                type: 'GET', cache: false,
                success: function (response) {
                    var data = parseResponse(response);
                    if (data && data.error) { console.log(data.error); renderCardsError(); return; }
                    widgetCurrency = { symbol: data.currency_symbol || '', iso: data.currency_iso || '', precision: data.std_precision };
                    var hv90 = Number(data.highValueCount90 || 0);
                    $sub.text(label('VAS_140_Next90Days', 'Next 90 days') + ' · ' + formatCount(hv90) + ' ' + label('VAS_140_HighValue', 'high-value'))
                        .attr('data-msgkey', 'VAS_140_Next90Days, VAS_140_HighValue');
                    renderCards(data.buckets || []);
                },
                error: function () { renderCardsError(); }
            });
        }

        function renderCardsState(message, msgKey) {
            $band.html('<div class="vas140-state"' + msgKeyAttr(msgKey) + '>' + escapeHtml(message) + '</div>');
        }
        function renderCardsError(detail) {
            var extra = detail ? '<div class="vas140-errdetail">' + escapeHtml(String(detail)) + '</div>' : '';
            $band.html('<div class="vas140-state" data-msgkey="VAS_140_UnableToLoad">' + escapeHtml(label('VAS_140_UnableToLoad', 'Unable to load contracts.')) +
                ' <button type="button" class="vas140-retry" data-msgkey="VAS_140_Retry">' + escapeHtml(label('VAS_140_Retry', 'Retry')) + '</button>' + extra + '</div>');
        }

        function cardHtml(win, bucket) {
            var count = Number((bucket && bucket.contractCount) || 0);
            var value = Number((bucket && bucket.valueAtStake) || 0);
            var hv = Number((bucket && bucket.highValueCount) || 0);
            var winLabel = label(win.labelKey, win.labelText);
            var valTail = ' ' + label('VAS_140_Value', 'value') +
                (hv > 0 ? ' · ' + formatCount(hv) + ' ' + label('VAS_140_HighValue', 'high-value') : '');
            var valLine = formatMoney(value, widgetCurrency) + valTail;
            // Tooltip = the same line with the amount shown in full (2026-11-18).
            var valTitle = (fullMoney(value, widgetCurrency) || formatMoney(value, widgetCurrency)) + valTail;
            return '<button type="button" class="vas140-col" data-bucket="' + win.key + '" data-label="' + escapeHtml(winLabel) + '" ' +
                'style="background:' + win.color + '0d;border-color:' + win.color + '33">' +
                '<div class="vas140-col-top">' +
                    '<div class="vas140-col-win"' + msgKeyAttr('VAS_140_Expiring', win.labelKey) + '>' + escapeHtml(label('VAS_140_Expiring', 'Expiring')) + ' ' + escapeHtml(winLabel) + '</div>' +
                    '<div class="vas140-col-n" style="color:' + win.color + '">' + formatCount(count) + '</div>' +
                '</div>' +
                '<div class="vas140-col-val"' + msgKeyAttr('VAS_140_Value', hv > 0 ? 'VAS_140_HighValue' : '') + ' title="' + escapeHtml(valTitle) + '">' + escapeHtml(valLine) + '</div>' +
            '</button>';
        }

        function renderCards(buckets) {
            var byKey = {};
            for (var i = 0; i < buckets.length; i++) { byKey[buckets[i].key] = buckets[i]; }
            $band.html(WINDOWS.map(function (w) { return cardHtml(w, byKey[w.key]); }).join(''));
        }

        /* ---------- Drill-down contract list modal ---------- */

        function listTitleFor(bucket, cardLabel) {
            if (bucket === 'HIGH_VALUE') { return label('VAS_140_HighValueTitle', 'High-value contracts'); }
            if (bucket === 'ALL_90') { return label('VAS_140_ContractsExpiring', 'Contracts expiring') + ' · ' + label('VAS_140_All90Title', 'Next 90 days'); }
            return label('VAS_140_ContractsExpiring', 'Contracts expiring') + ' ' + (cardLabel || '');
        }

        // Message key(s) behind listTitleFor().
        function listTitleKeys(bucket) {
            if (bucket === 'HIGH_VALUE') { return 'VAS_140_HighValueTitle'; }
            if (bucket === 'ALL_90') { return 'VAS_140_ContractsExpiring, VAS_140_All90Title'; }
            var keys = 'VAS_140_ContractsExpiring';
            for (var i = 0; i < WINDOWS.length; i++) {
                if (WINDOWS[i].key === bucket) { keys += ', ' + WINDOWS[i].labelKey; }
            }
            return keys;
        }

        function openList(bucket, cardLabel) {
            listBucket = bucket;
            listOffset = 0;
            $listTitle.text(listTitleFor(bucket, cardLabel)).attr('data-msgkey', listTitleKeys(bucket));
            $list.addClass('is-open').attr('aria-hidden', 'false');
            $('body').addClass('vas140-modal-open');
            loadList();
        }
        function closeList() {
            if (!$list) { return; }
            $list.removeClass('is-open').attr('aria-hidden', 'true');
            $('body').removeClass('vas140-modal-open');
        }
        function loadList() {
            var seq = ++listSeq;
            $listBody.html('<div class="vas140-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            $listPager.empty();
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_140_ContractsExpiringWidget/GetContracts',
                type: 'GET', cache: false,
                data: { bucket: listBucket, offset: listOffset, limit: LIST_PAGE },
                success: function (response) {
                    if (seq !== listSeq) { return; }
                    var data = parseResponse(response);
                    if (data && data.error) { $listBody.html('<div class="vas140-state" data-msgkey="VAS_140_UnableToLoad">' + escapeHtml(label('VAS_140_UnableToLoad', 'Unable to load contracts.')) + '</div>'); return; }
                    listTotal = Number(data.total || 0);
                    listCurrency = { symbol: data.currency_symbol || widgetCurrency.symbol, iso: data.currency_iso || widgetCurrency.iso, precision: data.std_precision };
                    renderList(data.items || []);
                },
                error: function () { if (seq === listSeq) { $listBody.html('<div class="vas140-state" data-msgkey="VAS_140_UnableToLoad">' + escapeHtml(label('VAS_140_UnableToLoad', 'Unable to load contracts.')) + '</div>'); } }
            });
        }

        function contractRowHtml(item) {
            var days = Number(item.daysToExpiry || 0);
            var color = urgencyColor(days);
            var hvStar = item.isHighValue ? '<span class="vas140-hv" data-msgkey="VAS_140_HighValue" title="' + escapeHtml(label('VAS_140_HighValue', 'high-value')) + '">' + icon('star') + '</span>' : '';
            var metaParts = [item.contractNumber, renewalLabel(item.renewalTypeCode), item.salesRepName || label('VAS_140_NoOwner', 'No owner')]
                .filter(function (p) { return p; });
            var meta = metaParts.join(' · ');
            return '<div class="vas140-row" data-id="' + Number(item.id) + '" data-source="' + escapeHtml(item.source) + '">' +
                '<span class="vas140-row-ic" style="color:' + color + ';background:' + color + '1f">' + icon('doc') + '</span>' +
                '<span class="vas140-row-main">' +
                    '<span class="vas140-row-title" title="' + escapeHtml(item.customerName) + '">' + escapeHtml(item.customerName) + hvStar + '</span>' +
                    '<span class="vas140-row-meta"' + msgKeyAttr(renewalKey(item.renewalTypeCode), item.salesRepName ? '' : 'VAS_140_NoOwner') + ' title="' + escapeHtml(meta) + '">' + escapeHtml(meta) + '</span>' +
                '</span>' +
                '<span class="vas140-row-right">' +
                    '<span class="vas140-row-val"' + fullTitleAttr(item.contractValue, listCurrency) + '>' + escapeHtml(formatMoney(item.contractValue, listCurrency)) + '</span>' +
                    '<span class="vas140-row-days" style="color:' + color + ';background:' + color + '14" data-msgkey="VAS_140_Days">' + formatCount(days) + escapeHtml(label('VAS_140_Days', 'd')) + '</span>' +
                '</span>' +
            '</div>';
        }

        function renderList(items) {
            if (!items.length) {
                $listBody.html('<div class="vas140-state" data-msgkey="VAS_140_NoContracts">' + escapeHtml(label('VAS_140_NoContracts', 'No contracts.')) + '</div>');
                $listPager.empty();
                return;
            }
            $listBody.html('<div class="vas140-list">' + items.map(contractRowHtml).join('') + '</div>');
            var start = listOffset + 1, end = listOffset + items.length;
            var pages = Math.max(1, Math.ceil(listTotal / LIST_PAGE));
            var current = Math.floor(listOffset / LIST_PAGE);
            /* Footer pager (dashboard-widgets.md §"Widget Footer Pager"): helper
               left, compact prev · "N of M" · next right. The control stays put
               on a single page with both arrows disabled. */
            var of = label('VAS_140_Of', 'of');
            var helper = label('VAS_140_Showing', 'Showing') + ' ' + formatCount(start) + '–' + formatCount(end) + ' ' + of + ' ' + formatCount(listTotal);
            $listPager.html(
                '<span class="vas140-pglabel" data-msgkey="VAS_140_Showing, VAS_140_Of">' + escapeHtml(helper) + '</span>' +
                '<span class="vas140-pgctl">' +
                    '<button type="button" class="vas140-pgbtn" data-dir="prev" data-msgkey="VAS_140_PrevPage" aria-label="' + escapeHtml(label('VAS_140_PrevPage', 'Previous page')) + '" ' + (current <= 0 ? 'disabled' : '') + '>' + icon('chevL') + '</button>' +
                    '<span class="vas140-pgtext" data-msgkey="VAS_140_Of">' + escapeHtml(formatCount(current + 1) + ' ' + of + ' ' + formatCount(pages)) + '</span>' +
                    '<button type="button" class="vas140-pgbtn" data-dir="next" data-msgkey="VAS_140_NextPage" aria-label="' + escapeHtml(label('VAS_140_NextPage', 'Next page')) + '" ' + (current >= pages - 1 ? 'disabled' : '') + '>' + icon('chev') + '</button>' +
                '</span>'
            );
        }
        function turnPage(direction) {
            var next = listOffset + (direction === 'next' ? LIST_PAGE : -LIST_PAGE);
            if (next < 0) { next = 0; }
            if (next >= listTotal) { return; }
            listOffset = next;
            loadList();
        }

        function zoomToContract(source, contractId) {
            var target = CONTRACT_ZOOM[source];
            if (!target || !contractId) { return; }
            closeList();
            try {
                VAS.ZoomUtil.zoomToRecord(target.column, Number(contractId), 0, target.newName, target.oldName);
            } catch (e) { /* best-effort */ }
        }

        function createListDialog() {
            $list = $(
                '<div class="vas140-dialog" role="dialog" aria-modal="true" aria-hidden="true">' +
                    '<div class="vas140-scrim"></div>' +
                    '<section class="vas140-panel">' +
                        '<header class="vas140-phead"><h2 class="vas140-ptitle"></h2>' +
                            '<button type="button" class="vas140-close" data-list-close data-msgkey="VAS_140_Close" aria-label="' + escapeHtml(label('VAS_140_Close', 'Close')) + '">' + icon('close') + '</button></header>' +
                        '<div class="vas140-pbody"></div>' +
                        '<footer class="vas140-pfoot"><div class="vas140-pager"></div></footer>' +
                    '</section>' +
                '</div>'
            );
            $('body').append($list);
            $listBody = $list.find('.vas140-pbody');
            $listPager = $list.find('.vas140-pager');
            $listTitle = $list.find('.vas140-ptitle');
            $list.on('click', '[data-list-close]', closeList);
            $list.on('click', '.vas140-row', function () { zoomToContract($(this).attr('data-source'), Number($(this).attr('data-id'))); });
            $list.on('click', '.vas140-pgbtn', function () { turnPage($(this).attr('data-dir')); });
        }

        /* ---------- Widget shell ---------- */

        function createWidget() {
            var $card = $(
                '<div class="vas140-card">' +
                    '<div class="vas140-head">' +
                        '<div class="vas140-head-l">' +
                            '<span class="vas140-iconwell">' + icon('doc') + '</span>' +
                            '<div class="vas140-head-txt"><div class="vas140-title" data-msgkey="VAS_140_ContractsExpiring">' + escapeHtml(label('VAS_140_ContractsExpiring', 'Contracts expiring')) + '</div>' +
                                '<div class="vas140-sub"></div></div>' +
                        '</div>' +
                        '<button type="button" class="vas140-hvlink" data-msgkey="VAS_140_HighValueLink">' + escapeHtml(label('VAS_140_HighValueLink', 'High-value')) + ' ' + icon('chev') + '</button>' +
                    '</div>' +
                    '<div class="vas140-body"><div class="vas140-band"></div></div>' +
                '</div>'
            );
            $sub = $card.find('.vas140-sub');
            $band = $card.find('.vas140-band');

            $card.on('click', '.vas140-hvlink', function () { openList('HIGH_VALUE', ''); });
            $card.on('click', '.vas140-col', function () { openList($(this).attr('data-bucket'), $(this).attr('data-label')); });
            $card.on('keydown', '.vas140-col', function (e) {
                if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); openList($(this).attr('data-bucket'), $(this).attr('data-label')); }
            });
            $card.on('click', '.vas140-retry', function () { loadBuckets(); });

            $root.append($card);
        }

        this.Initalize = function () {
            loadMessages();
            createWidget();
            createListDialog();
            loadBuckets();
        };

        this.refreshWidget = function () { loadBuckets(); };
        this.getRoot = function () { return $root; };
        this.disposeComponent = function () {
            if ($list) { $list.remove(); $list = null; }
            var sizeObserver = $root.data('vas140-size-observer');
            if (sizeObserver) { sizeObserver.disconnect(); }
            $('body').removeClass('vas140-modal-open');
            $root.remove();
        };
    };

    VAS.VAS_140_ContractsExpiringWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };
    VAS.VAS_140_ContractsExpiringWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };
    VAS.VAS_140_ContractsExpiringWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };
    VAS.VAS_140_ContractsExpiringWidget.prototype.widgetSizeChange = function (height, width) { };
    VAS.VAS_140_ContractsExpiringWidget.prototype.refreshWidget = function () { this.refreshWidget(); };
    VAS.VAS_140_ContractsExpiringWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
        this.frame = null;
    };

})(VAS, jQuery);
