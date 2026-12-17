/**
 * VAS_138 Delayed Payments List Widget (Customers module dashboard)
 * Purpose - 3x2 glass triage list: customers with overdue receivable payment
 *           schedules, ranked by outstanding amount. Header shows
 *           "{clients} clients · {total} overdue" and an "All ->" link that opens
 *           the full server-paged list. Each row shows the customer, the invoice
 *           number, days overdue and the outstanding amount (danger red) with an
 *           "Open" action. Row / Open opens the customer detail modal.
 * Design  - delayed-payments.html (attached) + Design Specs/dashboard-widgets.md
 *           "Grid Data Widget". Glass surface, icon-well header, paged rows (7),
 *           circular pager. Internal sizing in em against the widget-root clamp;
 *           borders/radii in px. CSS namespaced vas138-* (MPC prefix rule).
 *
 * Backend - VAS_138_DelayedPaymentsListWidget/GetSummary
 *           VAS_138_DelayedPaymentsListWidget/GetRows          (paged ranked rows)
 *           Customer detail reuses the generic VAS_126 endpoint:
 *             VAS_126_OpenTicketsWidget/GetCustomerDetail
 *
 * Routing - 2026-08-17: hosted on a window, opening the customer navigates the host
 *           grid in place (widgetFirevalueChanged); on the Home / landing dashboard
 *           (windowNo < 0) there is no host grid, so the record is opened in the
 *           standard Customer window via VAS.ZoomUtil.
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                       | Message Key
 * ----+------------------------------------+--------------------------------
 *  1  | Delayed payments                   | VAS_138_DelayedPayments
 *  2  | clients                            | VAS_138_Clients
 *  3  | client                             | VAS_138_Client
 *  4  | overdue                            | VAS_138_Overdue
 *  5  | All                                | VAS_138_All
 *  6  | Open                               | VAS_138_Open
 *  7  | of                                 | VAS_138_Of
 * 7a  | Showing                            | VAS_138_Showing
 * 7b  | Previous page                      | VAS_138_PrevPage
 * 7c  | Next page                          | VAS_138_NextPage
 *  8  | Nothing here right now.            | VAS_138_NothingHere
 *  9  | Unable to load delayed payments.   | VAS_138_UnableToLoad
 * 10  | Retry                              | VAS_138_Retry
 * 11  | Overdue receivables                | VAS_138_AllTitle
 * 12  | Close                              | VAS_138_Close
 * 13  | Customer details                   | VAS_138_CustomerDetails
 * 14  | {0}d (days short, e.g. 12d)        | VAS_138_DaysShort
 * ──────────────────────────────────────────────────────────────────────────
 * VAI052 16-Dec-2026: data-msgkey added on elements that show AD_Message text.
 */
; VAS = window.VAS || {};

; (function (VAS, $) {

    // Generic customer detail / activity-log endpoints (built with VAS_126).
    var CUSTOMER_ENDPOINT = 'VAS_126_OpenTicketsWidget/';
    // Customer projects endpoints (built with VAS_135).
    var PROJECT_ENDPOINT = 'VAS_135_ActiveProjectsWidget/';
    var CUSTOMER_WINDOW_NAME = 'Business Partner';

    /* 2026-08-17: zoom target when the widget is NOT hosted inside a window
       (windowNo < 0 - the Home / landing dashboard). There is no host grid to navigate
       there, so the record is opened in the standard Customer window; VAS.ZoomUtil
       resolves the AD_Window_ID from the new name, then the old name, then
       VAS_ZoomScreenConfig. */
    var ZOOM_WINDOW_NAME_NEW = 'VAS_CustomerMaster';
    var ZOOM_WINDOW_NAME_OLD = CUSTOMER_WINDOW_NAME;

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

    VAS.VAS_138_DelayedPaymentsListWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas138-root">');
        var $sub;
        var $body;

        var pageSize = 7;
        var pageOffset = 0;
        var listTotal = 0;
        var rowsSeq = 0;
        var widgetCurrency = { symbol: '', iso: '', precision: 2 };

        // All-list modal state.
        var $all, $allBody, $allPager, $allCount;
        var allOffset = 0, allTotal = 0, allSeq = 0;
        var ALL_PAGE = 25;

        // Detail + log modal state (reuses VAS_126 generic endpoints).
        var $detail, $detailBody, $detailSummary, currentDetailId = 0, currentDetailName = '';
        var detailCurrency = { symbol: '', iso: '', precision: 2 };

        // Projects modal state (reuses VAS_135 project endpoints).
        var $proj, $projBody, $projCust, currentProjId = 0, activeProjState = null;
        var PROJECT_STATES = ['delayed', 'ontime', 'ongoing', 'upcoming', 'completed'];

        // AD_Window_ID of the Customer window, resolved once on the first Home-page
        // zoom and reused afterwards (0 = not resolved yet).
        var zoomWindowId = 0;

        var translatedTexts = null;

        /** Loads every message key used by this widget in one VIS.Msg.translate call. */
        function loadMessages() {
            var elements = [
                'Loading',
                'VAS_138_DelayedPayments',
                'VAS_138_Clients',
                'VAS_138_Client',
                'VAS_138_Overdue',
                'VAS_138_All',
                'VAS_138_Open',
                'VAS_138_Of',
                'VAS_138_Showing',
                'VAS_138_PrevPage',
                'VAS_138_NextPage',
                'VAS_138_NothingHere',
                'VAS_138_UnableToLoad',
                'VAS_138_Retry',
                'VAS_138_AllTitle',
                'VAS_138_Close',
                'VAS_138_CustomerDetails',
                'VAS_138_Invoice',
                'VAS_138_Invoices',
                'VAS_138_DaysShort',
                'VAS_138_KeyClient',
                'VAS_138_Tier',
                'VAS_138_Segment',
                'VAS_138_Owner',
                'VAS_138_LifetimeValue',
                'VAS_138_OpenTicketsFact',
                'VAS_138_Projects',
                'VAS_138_Pipeline',
                'VAS_138_Onboarding',
                'VAS_138_DaysPastDue',
                'VAS_138_OpenSupportTickets',
                'VAS_138_KeyPrioritise',
                'VAS_138_OpenRequests',
                'VAS_138_Signals',
                'VAS_138_OpenRecord',
                'VAS_138_StateDelayed',
                'VAS_138_StateOnTime',
                'VAS_138_StateOngoing',
                'VAS_138_StateUpcoming',
                'VAS_138_StateCompleted',
                'VAS_138_Activities',
                'VAS_138_Due',
                'VAS_138_NoProjects',
                'VAS_138_NoActivities',
                'VAS_138_ActiveProjects',
                'VAS_138_Customer'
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
        // "{0}d" - a day count with its unit suffix, word order left to the translation.
        function daysShort(value) {
            return label('VAS_138_DaysShort', '{0}d').replace('{0}', formatCount(value));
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

        // Projects fact: name the customer's delivery project rather than only
        // counting it. The server sends the first project name plus the total, so
        // a customer with several reads "Name +2"; none renders the empty dash.
        function projectText(name, count, dash) {
            if (!name) { return dash; }
            var extra = Number(count || 0) - 1;
            return escapeHtml(extra > 0 ? name + ' +' + formatCount(extra) : name);
        }

        function formatCount(value) {
            var n = Number(value || 0);
            if (!isFinite(n)) { n = 0; }
            return Math.round(n).toLocaleString(window.navigator.language);
        }

        // Locale-aware percentage (value is already 0..100, e.g. 45 -> "45%").
        function formatPercent(value, maxFraction) {
            var n = Number(value || 0);
            if (!isFinite(n)) { n = 0; }
            try {
                return new Intl.NumberFormat(window.navigator.language, { style: 'percent', minimumFractionDigits: 0, maximumFractionDigits: maxFraction || 0 }).format(n / 100);
            } catch (e) { return n + '%'; }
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
        // behind a compact amount. fullTitleAttr() gives a ' title="..."' fragment (or '').
        function fullTitleAttr(value, cur) {
            if (!(window.VIS && VIS.Util && VIS.Util.BrowserCultureFormatter && typeof VIS.Util.BrowserCultureFormatter.formatFullAmount === 'function')) { return ''; }
            var n = Number(value || 0); if (!isFinite(n)) { n = 0; }
            var full = VIS.Util.BrowserCultureFormatter.formatFullAmount(n, (cur && cur.iso) || '', precisionOf(cur));
            return full ? ' title="' + escapeHtml(full) + '"' : '';
        }
        function moneyHtml(value, cur) {
            return '<span' + fullTitleAttr(value, cur) + '>' + escapeHtml(formatMoney(value, cur)) + '</span>';
        }

        function icon(name) {
            if (name === 'cash') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"></rect><circle cx="12" cy="12" r="2"></circle><path d="M6 12h.01M18 12h.01"></path></svg>';
            }
            if (name === 'ticket') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1a2 2 0 0 0 0 4v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1a2 2 0 0 0 0-4z"></path><line x1="9" y1="7" x2="9" y2="17"></line></svg>';
            }
            if (name === 'folder') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2z"></path></svg>';
            }
            if (name === 'phone') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>';
            }
            if (name === 'check') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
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

        var AVATAR_COLORS = ['#1F83FF', '#5F4AA6', '#0B6B45', '#D78B10', '#0083DA', '#A33F3F'];
        function avatarColor(text) {
            var hash = 0, value = String(text || '');
            for (var i = 0; i < value.length; i++) { hash = (hash * 31 + value.charCodeAt(i)) % AVATAR_COLORS.length; }
            return AVATAR_COLORS[hash];
        }
        function initials(name) {
            return String(name || '').split(' ').slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase();
        }
        function tierTagHtml(tier) {
            if (!tier) { return ''; }
            var cls = 'vas138-tag-neutral';
            if (tier === 'Platinum') { cls = 'vas138-tag-violet'; }
            else if (tier === 'Gold') { cls = 'vas138-tag-amber'; }
            else if (tier === 'Silver') { cls = 'vas138-tag-info'; }
            return '<span class="vas138-tag ' + cls + '">' + escapeHtml(tier) + '</span>';
        }

        /* ---------- Summary header ---------- */

        function loadSummary() {
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_138_DelayedPaymentsListWidget/GetSummary',
                type: 'GET', cache: false,
                success: function (response) {
                    var data = parseResponse(response);
                    if (data && data.error) { return; }
                    widgetCurrency = { symbol: data.currency_symbol || '', iso: data.currency_iso || '', precision: data.std_precision };
                    var clients = Number(data.overdue_customer_count || 0);
                    var clientWord = clients === 1 ? label('VAS_138_Client', 'client') : label('VAS_138_Clients', 'clients');
                    var total = Number(data.overdue_amount || 0);
                    $sub.html(escapeHtml(formatCount(clients) + ' ' + clientWord + ' · ') + moneyHtml(total, widgetCurrency) + escapeHtml(' ' + label('VAS_138_Overdue', 'overdue')))
                        .attr('data-msgkey', (clients === 1 ? 'VAS_138_Client' : 'VAS_138_Clients') + ', VAS_138_Overdue');
                },
                error: function () { /* header subtitle stays blank on summary error */ }
            });
        }

        /* ---------- Rows ---------- */

        function loadRows() {
            var seq = ++rowsSeq;
            renderState(label('Loading', 'Loading…'), 'Loading');
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_138_DelayedPaymentsListWidget/GetRows',
                type: 'GET', cache: false,
                data: { offset: pageOffset, limit: pageSize },
                success: function (response) {
                    if (seq !== rowsSeq) { return; }
                    var data = parseResponse(response);
                    if (data && data.error) { console.log(data.error); renderErrorState(); return; }
                    listTotal = Number(data.total || 0);
                    widgetCurrency = { symbol: data.currency_symbol || widgetCurrency.symbol, iso: data.currency_iso || widgetCurrency.iso, precision: data.std_precision };
                    renderRows(data.items || []);
                },
                error: function () { if (seq === rowsSeq) { renderErrorState(); } }
            });
        }

        function renderState(message, msgKey) {
            $body.html('<div class="vas138-state"' + msgKeyAttr(msgKey) + '>' + escapeHtml(message) + '</div>');
        }

        function renderErrorState(detail) {
            var extra = detail ? '<div class="vas138-errdetail">' + escapeHtml(String(detail)) + '</div>' : '';
            $body.html('<div class="vas138-state" data-msgkey="VAS_138_UnableToLoad">' + escapeHtml(label('VAS_138_UnableToLoad', 'Unable to load delayed payments.')) +
                ' <button type="button" class="vas138-retry" data-msgkey="VAS_138_Retry">' + escapeHtml(label('VAS_138_Retry', 'Retry')) + '</button>' + extra + '</div>');
        }

        // One row per customer in arrears: "N invoices · Md overdue" (the worst age
        // across that customer's overdue AR invoices).
        function rowHtml(item, cur) {
            var days = Number(item.overdueDays || 0);
            var invoices = Number(item.invoiceCount || 0);
            var invoiceWord = invoices === 1
                ? label('VAS_138_Invoice', 'invoice')
                : label('VAS_138_Invoices', 'invoices');
            var meta = [
                invoices > 0 ? formatCount(invoices) + ' ' + invoiceWord : '',
                daysShort(days) + ' ' + label('VAS_138_Overdue', 'overdue')
            ].filter(function (p) { return p; }).join(' · ');
            var metaKeyAttr = msgKeyAttr(invoices > 0 ? (invoices === 1 ? 'VAS_138_Invoice' : 'VAS_138_Invoices') : '', 'VAS_138_DaysShort', 'VAS_138_Overdue');
            return '<div class="vas138-row" data-id="' + Number(item.customerId) + '">' +
                '<span class="vas138-row-ic">' + icon('cash') + '</span>' +
                '<span class="vas138-row-main">' +
                    '<span class="vas138-row-title" title="' + escapeHtml(item.customerName) + '">' + escapeHtml(item.customerName) + '</span>' +
                    '<span class="vas138-row-meta"' + metaKeyAttr + ' title="' + escapeHtml(meta) + '">' + escapeHtml(meta) + '</span>' +
                '</span>' +
                '<span class="vas138-row-amt">' +
                    '<span class="vas138-amt-val"' + fullTitleAttr(item.overdueAmt, cur) + '>' + escapeHtml(formatMoney(item.overdueAmt, cur)) + '</span>' +
                    '<span class="vas138-amt-lab" data-msgkey="VAS_138_Overdue">' + escapeHtml(label('VAS_138_Overdue', 'overdue')) + '</span>' +
                '</span>' +
                '<button type="button" class="vas138-open" data-id="' + Number(item.customerId) + '" data-msgkey="VAS_138_Open">' + escapeHtml(label('VAS_138_Open', 'Open')) + '</button>' +
            '</div>';
        }

        function renderRows(items) {
            if (!items.length) {
                renderState(label('VAS_138_NothingHere', 'Nothing here right now.'), 'VAS_138_NothingHere');
                return;
            }
            var cur = widgetCurrency;
            var rows = items.map(function (it) { return rowHtml(it, cur); }).join('');
            var start = pageOffset + 1;
            var end = pageOffset + items.length;
            var pages = Math.max(1, Math.ceil(listTotal / pageSize));
            var current = Math.floor(pageOffset / pageSize);
            /* Footer pager (dashboard-widgets.md §"Widget Footer Pager"): helper
               left, compact prev · "N of M" · next right. The control stays put
               on a single page with both arrows disabled, so the widget's row
               grid never shifts height between pages. */
            var of = label('VAS_138_Of', 'of');
            var helper = label('VAS_138_Showing', 'Showing') + ' ' + formatCount(start) + '–' + formatCount(end) + ' ' + of + ' ' + formatCount(listTotal);
            var pager = '<div class="vas138-pager">' +
                '<span class="vas138-pglabel" data-msgkey="VAS_138_Showing, VAS_138_Of">' + escapeHtml(helper) + '</span>' +
                '<span class="vas138-pgctl">' +
                    '<button type="button" class="vas138-pgbtn" data-dir="prev" data-msgkey="VAS_138_PrevPage" aria-label="' + escapeHtml(label('VAS_138_PrevPage', 'Previous page')) + '" ' + (current <= 0 ? 'disabled' : '') + '>' + icon('chevL') + '</button>' +
                    '<span class="vas138-pgtext" data-msgkey="VAS_138_Of">' + escapeHtml(formatCount(current + 1) + ' ' + of + ' ' + formatCount(pages)) + '</span>' +
                    '<button type="button" class="vas138-pgbtn" data-dir="next" data-msgkey="VAS_138_NextPage" aria-label="' + escapeHtml(label('VAS_138_NextPage', 'Next page')) + '" ' + (current >= pages - 1 ? 'disabled' : '') + '>' + icon('chev') + '</button>' +
                '</span>' +
            '</div>';
            // Divide the body into pageSize equal rows so records fill the widget
            // top-to-bottom; partial pages stay top-aligned (empty tracks below).
            $body.html('<div class="vas138-list" style="grid-template-rows: repeat(' + pageSize + ', minmax(0, 1fr))">' + rows + '</div>' + pager);
        }

        function turnPage(direction) {
            var next = pageOffset + (direction === 'next' ? pageSize : -pageSize);
            if (next < 0) { next = 0; }
            if (next >= listTotal) { return; }
            pageOffset = next;
            loadRows();
        }

        /* ---------- All (full list) modal ---------- */

        function openAll() {
            allOffset = 0;
            $all.addClass('is-open').attr('aria-hidden', 'false');
            $('body').addClass('vas138-modal-open');
            loadAll();
        }
        function closeAll() {
            if (!$all) { return; }
            $all.removeClass('is-open').attr('aria-hidden', 'true');
            if (!anyModalOpen()) { $('body').removeClass('vas138-modal-open'); }
        }
        function loadAll() {
            var seq = ++allSeq;
            $allBody.html('<div class="vas138-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            $allPager.empty();
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_138_DelayedPaymentsListWidget/GetRows',
                type: 'GET', cache: false,
                data: { offset: allOffset, limit: ALL_PAGE },
                success: function (response) {
                    if (seq !== allSeq) { return; }
                    var data = parseResponse(response);
                    if (data && data.error) { $allBody.html('<div class="vas138-state" data-msgkey="VAS_138_UnableToLoad">' + escapeHtml(label('VAS_138_UnableToLoad', 'Unable to load delayed payments.')) + '</div>'); return; }
                    allTotal = Number(data.total || 0);
                    if ($allCount) { $allCount.text(formatCount(allTotal)); }
                    var cur = { symbol: data.currency_symbol || widgetCurrency.symbol, iso: data.currency_iso || widgetCurrency.iso, precision: data.std_precision };
                    renderAll(data.items || [], cur);
                },
                error: function () { if (seq === allSeq) { $allBody.html('<div class="vas138-state" data-msgkey="VAS_138_UnableToLoad">' + escapeHtml(label('VAS_138_UnableToLoad', 'Unable to load delayed payments.')) + '</div>'); } }
            });
        }
        function renderAll(items, cur) {
            if (!items.length) {
                $allBody.html('<div class="vas138-state" data-msgkey="VAS_138_NothingHere">' + escapeHtml(label('VAS_138_NothingHere', 'Nothing here right now.')) + '</div>');
                $allPager.empty();
                return;
            }
            $allBody.html('<div class="vas138-list">' + items.map(function (it) { return rowHtml(it, cur); }).join('') + '</div>');
            var start = allOffset + 1, end = allOffset + items.length;
            var pages = Math.max(1, Math.ceil(allTotal / ALL_PAGE));
            var current = Math.floor(allOffset / ALL_PAGE);
            var allOf = label('VAS_138_Of', 'of');
            $allPager.html(
                '<span class="vas138-pglabel" data-msgkey="VAS_138_Showing, VAS_138_Of">' + escapeHtml(label('VAS_138_Showing', 'Showing') + ' ' + formatCount(start) + '–' + formatCount(end) + ' ' + allOf + ' ' + formatCount(allTotal)) + '</span>' +
                '<span class="vas138-pgctl">' +
                    '<button type="button" class="vas138-pgbtn" data-alldir="prev" data-msgkey="VAS_138_PrevPage" aria-label="' + escapeHtml(label('VAS_138_PrevPage', 'Previous page')) + '" ' + (current <= 0 ? 'disabled' : '') + '>' + icon('chevL') + '</button>' +
                    '<span class="vas138-pgtext" data-msgkey="VAS_138_Of">' + escapeHtml(formatCount(current + 1) + ' ' + allOf + ' ' + formatCount(pages)) + '</span>' +
                    '<button type="button" class="vas138-pgbtn" data-alldir="next" data-msgkey="VAS_138_NextPage" aria-label="' + escapeHtml(label('VAS_138_NextPage', 'Next page')) + '" ' + (current >= pages - 1 ? 'disabled' : '') + '>' + icon('chev') + '</button>' +
                '</span>'
            );
        }
        function turnAllPage(direction) {
            var next = allOffset + (direction === 'next' ? ALL_PAGE : -ALL_PAGE);
            if (next < 0) { next = 0; }
            if (next >= allTotal) { return; }
            allOffset = next;
            loadAll();
        }

        function createAllDialog() {
            $all = $(
                '<div class="vas138-dialog" role="dialog" aria-modal="true" aria-hidden="true" data-msgkey="VAS_138_AllTitle" aria-label="' + escapeHtml(label('VAS_138_AllTitle', 'Overdue receivables')) + '">' +
                    '<div class="vas138-scrim"></div>' +
                    '<section class="vas138-panel">' +
                        '<header class="vas138-phead">' +
                            '<h2 class="vas138-ptitle" data-msgkey="VAS_138_AllTitle">' + escapeHtml(label('VAS_138_AllTitle', 'Overdue receivables')) + '</h2>' +
                            '<div class="vas138-phead-right"><span class="vas138-pcount"></span>' +
                                '<button type="button" class="vas138-close" data-all-close data-msgkey="VAS_138_Close" aria-label="' + escapeHtml(label('VAS_138_Close', 'Close')) + '">' + icon('close') + '</button></div>' +
                        '</header>' +
                        '<div class="vas138-pbody"></div>' +
                        '<footer class="vas138-pfoot"><div class="vas138-pager"></div></footer>' +
                    '</section>' +
                '</div>'
            );
            $('body').append($all);
            $allBody = $all.find('.vas138-pbody');
            $allPager = $all.find('.vas138-pager');
            $allCount = $all.find('.vas138-pcount');

            $all.on('click', '[data-all-close]', closeAll);
            $all.on('click', '.vas138-row, .vas138-open', function (e) { e.stopPropagation(); openCustomer(Number($(this).attr('data-id'))); });
            $all.on('click', '.vas138-pgbtn', function () { turnAllPage($(this).attr('data-alldir')); });
        }

        /* ---------- Customer detail modal (reuses VAS_126 endpoint) ---------- */

        function anyModalOpen() {
            return ($all && $all.hasClass('is-open')) || ($detail && $detail.hasClass('is-open')) ||
                ($proj && $proj.hasClass('is-open'));
        }

        function openCustomer(bpId) {
            if (!bpId) { return; }
            currentDetailId = bpId;
            $detail.addClass('is-open').attr('aria-hidden', 'false');
            $('body').addClass('vas138-modal-open');
            $detailSummary.text('').removeAttr('data-msgkey');
            $detailBody.html('<div class="vas138-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            $.ajax({
                url: VIS.Application.contextUrl + CUSTOMER_ENDPOINT + 'GetCustomerDetail',
                type: 'GET', cache: false, data: { C_BPartner_ID: bpId },
                success: function (response) {
                    var data = parseResponse(response);
                    if (data && data.error) { $detailBody.html('<div class="vas138-state" data-msgkey="VAS_138_UnableToLoad">' + escapeHtml(label('VAS_138_UnableToLoad', 'Unable to load delayed payments.')) + '</div>'); return; }
                    renderCustomerDetail(data || {});
                },
                error: function () { $detailBody.html('<div class="vas138-state" data-msgkey="VAS_138_UnableToLoad">' + escapeHtml(label('VAS_138_UnableToLoad', 'Unable to load delayed payments.')) + '</div>'); }
            });
        }

        function fact(fallback, valueHtml, labelKey) {
            return '<div class="vas138-fact"><div class="vas138-fl"' + msgKeyAttr(labelKey) + '>' + escapeHtml(fallback) + '</div><div class="vas138-fv">' + valueHtml + '</div></div>';
        }
        function signalRow(iconName, color, titleHtml, detailText, titleKey, detailKey) {
            return '<div class="vas138-signal"><span class="vas138-sig-ic" style="color:' + color + ';background:' + color + '1f">' + icon(iconName) + '</span>' +
                '<div class="vas138-sig-main"><div class="vas138-sig-name"' + msgKeyAttr(titleKey) + '>' + titleHtml + '</div><div class="vas138-sig-detail"' + msgKeyAttr(detailKey) + '>' + escapeHtml(detailText) + '</div></div></div>';
        }

        function renderCustomerDetail(data) {
            detailCurrency = { symbol: data.currency_symbol || '', iso: data.currency_iso || '', precision: data.std_precision };
            var dash = '—';
            var name = data.name || '';
            currentDetailName = name;
            var sub = [data.contactName, data.contactEmail].filter(function (p) { return p; }).join(' · ');
            var tierLabel = data.tier || data.tierCode || '';
            var summaryParts = [];
            if (tierLabel) { summaryParts.push(tierLabel); }
            if (data.isKeyClient) { summaryParts.push(label('VAS_138_KeyClient', 'Key client')); }
            $detailSummary.text(summaryParts.join(' · '));
            if (data.isKeyClient) { $detailSummary.attr('data-msgkey', 'VAS_138_KeyClient'); }
            else { $detailSummary.removeAttr('data-msgkey'); }

            var projects = Number(data.projects || 0), pipeline = Number(data.pipelineValue || 0);
            var facts = '<div class="vas138-factgrid">' +
                fact(label('VAS_138_Tier', 'Tier'), tierLabel ? escapeHtml(tierLabel) : dash, 'VAS_138_Tier') +
                fact(label('VAS_138_Segment', 'Segment'), escapeHtml(data.segment || dash), 'VAS_138_Segment') +
                fact(label('VAS_138_Owner', 'Owner'), escapeHtml(data.rep || dash), 'VAS_138_Owner') +
                fact(label('VAS_138_LifetimeValue', 'Lifetime value'), moneyHtml(data.value, detailCurrency), 'VAS_138_LifetimeValue') +
                fact(label('VAS_138_OpenTicketsFact', 'Open tickets'), escapeHtml(formatCount(data.openTickets || 0)), 'VAS_138_OpenTicketsFact') +
                fact(label('VAS_138_Projects', 'Projects'), projectText(data.projectName, projects, dash), 'VAS_138_Projects') +
                fact(label('VAS_138_Pipeline', 'Pipeline'), pipeline > 0 ? moneyHtml(pipeline, detailCurrency) : dash, 'VAS_138_Pipeline') +
                fact(label('VAS_138_Onboarding', 'Onboarding'), data.onboardingPercent == null ? dash : escapeHtml(formatPercent(data.onboardingPercent, 2)), 'VAS_138_Onboarding') +
            '</div>';

            var signals = '';
            var overdue = Number(data.overdueAmount || 0);
            if (overdue > 0) {
                var invPart = data.overdueInvoice ? ' · ' + data.overdueInvoice : '';
                signals += signalRow('cash', '#ED1C24', moneyHtml(overdue, detailCurrency) + escapeHtml(' ' + label('VAS_138_Overdue', 'overdue') + invPart),
                    formatCount(data.overdueDays || 0) + ' ' + label('VAS_138_DaysPastDue', 'days past due'),
                    'VAS_138_Overdue', 'VAS_138_DaysPastDue');
            }
            var openT = Number(data.openTickets || 0);
            if (openT > 0) {
                signals += signalRow('ticket', '#ED1C24', escapeHtml(formatCount(openT) + ' ' + label('VAS_138_OpenSupportTickets', 'open support tickets')),
                    data.isKeyClient ? label('VAS_138_KeyPrioritise', 'Key client — prioritise') : label('VAS_138_OpenRequests', 'Open support requests'),
                    'VAS_138_OpenSupportTickets', data.isKeyClient ? 'VAS_138_KeyPrioritise' : 'VAS_138_OpenRequests');
            }
            var signalsBlock = signals ? '<div class="vas138-signals"><div class="vas138-sig-title" data-msgkey="VAS_138_Signals">' + escapeHtml(label('VAS_138_Signals', 'Signals')) + '</div>' + signals + '</div>' : '';

            var identity = '<div class="vas138-id">' +
                '<span class="vas138-id-avatar" style="background:' + avatarColor(name) + '">' + escapeHtml(initials(name)) + '</span>' +
                '<div class="vas138-id-main"><div class="vas138-id-name" title="' + escapeHtml(name) + '">' + escapeHtml(name) + '</div>' +
                    '<div class="vas138-id-sub" title="' + escapeHtml(sub) + '">' + escapeHtml(sub) + '</div></div>' +
                (tierLabel ? '<div class="vas138-id-tier">' + tierTagHtml(data.tier || data.tierCode) + '</div>' : '') +
            '</div>';

            $detailBody.html(identity + facts + signalsBlock);
        }

        function closeDetail() {
            if (!$detail) { return; }
            if (document.activeElement && $detail[0].contains(document.activeElement)) { document.activeElement.blur(); }
            $detail.removeClass('is-open').attr('aria-hidden', 'true');
            if (!anyModalOpen()) { $('body').removeClass('vas138-modal-open'); }
        }

        function zoomToCustomer(bpId) {
            if (!bpId) { return; }
            closeDetail();
            try {
                if ($self.windowNo >= 0) {
                    $self.widgetFirevalueChanged({ "TabWhereClause": "C_BPartner.C_BPartner_ID=" + Number(bpId), "TabLayout": "Y", "TabIndex": "0", "ActionName": CUSTOMER_WINDOW_NAME, "ActionType": "W" });
                }
                else {
                    /* Home / landing page: no host grid, so open the standard Customer window. */
                    VAS.ZoomUtil.zoomToRecord("C_BPartner_ID", Number(bpId), zoomWindowId, ZOOM_WINDOW_NAME_NEW, ZOOM_WINDOW_NAME_OLD)
                        .done(function (id) {
                            if (id > 0) { zoomWindowId = id; }
                        });
                }
            } catch (e) { /* best-effort */ }
        }

        function createDetailDialog() {
            $detail = $(
                '<div class="vas138-detail" role="dialog" aria-modal="true" aria-hidden="true" data-msgkey="VAS_138_CustomerDetails" aria-label="' + escapeHtml(label('VAS_138_CustomerDetails', 'Customer details')) + '">' +
                    '<div class="vas138-scrim"></div>' +
                    '<section class="vas138-dpanel">' +
                        '<header class="vas138-phead"><h2 class="vas138-ptitle" data-msgkey="VAS_138_CustomerDetails">' + escapeHtml(label('VAS_138_CustomerDetails', 'Customer details')) + '</h2>' +
                            '<div class="vas138-phead-right"><span class="vas138-dsummary"></span>' +
                                '<button type="button" class="vas138-close" data-detail-close data-msgkey="VAS_138_Close" aria-label="' + escapeHtml(label('VAS_138_Close', 'Close')) + '">' + icon('close') + '</button></div></header>' +
                        '<div class="vas138-dbody"></div>' +
                        '<footer class="vas138-dfoot">' +
                            '<button type="button" class="vas138-btn vas138-btn-ghost" data-detail-act="projects" data-msgkey="VAS_138_Projects">' + icon('folder') + escapeHtml(label('VAS_138_Projects', 'Projects')) + '</button>' +
                            '<button type="button" class="vas138-btn vas138-btn-primary" data-detail-act="open" data-msgkey="VAS_138_OpenRecord">' + icon('arrow') + escapeHtml(label('VAS_138_OpenRecord', 'Open record')) + '</button>' +
                        '</footer>' +
                    '</section>' +
                '</div>'
            );
            $('body').append($detail);
            $detailBody = $detail.find('.vas138-dbody');
            $detailSummary = $detail.find('.vas138-dsummary');
            $detail.on('click', '[data-detail-close]', closeDetail);
            $detail.on('click', '[data-detail-act="open"]', function () { var id = currentDetailId; closeDetail(); zoomToCustomer(id); });
            $detail.on('click', '[data-detail-act="projects"]', function () { openProjects(currentDetailId, currentDetailName); });
        }

        /* ---------- Projects modal (reuses VAS_135 project endpoints) ---------- */

        function formatDate(iso) {
            if (!iso) { return '—'; }
            var parts = String(iso).split('-');
            if (parts.length !== 3) { return iso; }
            var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
            if (isNaN(d.getTime())) { return iso; }
            try {
                return new Intl.DateTimeFormat(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
            } catch (e) { return iso; }
        }
        function projStateLabel(state) {
            if (state === 'delayed') { return label('VAS_138_StateDelayed', 'Delayed'); }
            if (state === 'ontime') { return label('VAS_138_StateOnTime', 'On time'); }
            if (state === 'ongoing') { return label('VAS_138_StateOngoing', 'Ongoing'); }
            if (state === 'upcoming') { return label('VAS_138_StateUpcoming', 'Upcoming'); }
            return label('VAS_138_StateCompleted', 'Completed');
        }
        /* Message key behind projStateLabel(state). */
        function projStateKey(state) {
            if (state === 'delayed') { return 'VAS_138_StateDelayed'; }
            if (state === 'ontime') { return 'VAS_138_StateOnTime'; }
            if (state === 'ongoing') { return 'VAS_138_StateOngoing'; }
            if (state === 'upcoming') { return 'VAS_138_StateUpcoming'; }
            return 'VAS_138_StateCompleted';
        }
        // VAI154: the server sends the state as an English word; shown through AD_Message
        function projectStatusText(status) {
            if (status === 'Delayed') { return label('VAS_138_StateDelayed'); }
            if (status === 'On time') { return label('VAS_138_StateOnTime'); }
            if (status === 'Ongoing') { return label('VAS_138_StateOngoing'); }
            if (status === 'Upcoming') { return label('VAS_138_StateUpcoming'); }
            if (status === 'Completed') { return label('VAS_138_StateCompleted'); }
            return status;
        }
        /* Message key behind projectStatusText(status); '' when the server word is shown as is. */
        function projectStatusKey(status) {
            if (status === 'Delayed') { return 'VAS_138_StateDelayed'; }
            if (status === 'On time') { return 'VAS_138_StateOnTime'; }
            if (status === 'Ongoing') { return 'VAS_138_StateOngoing'; }
            if (status === 'Upcoming') { return 'VAS_138_StateUpcoming'; }
            if (status === 'Completed') { return 'VAS_138_StateCompleted'; }
            return '';
        }

        function projStatusClass(status) {
            if (status === 'Delayed') { return 'vas138-tag-delayed'; }
            if (status === 'Ongoing') { return 'vas138-tag-ongoing'; }
            if (status === 'Upcoming') { return 'vas138-tag-upcoming'; }
            return 'vas138-tag-ontime';
        }

        function openProjects(bpId, name) {
            if (!bpId) { return; }
            currentProjId = bpId;
            activeProjState = null;
            $projCust.text(name || currentDetailName || '');
            $proj.addClass('is-open').attr('aria-hidden', 'false');
            $('body').addClass('vas138-modal-open');
            $projBody.html('<div class="vas138-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            $.ajax({
                url: VIS.Application.contextUrl + PROJECT_ENDPOINT + 'GetProjects',
                type: 'GET', cache: false, data: { C_BPartner_ID: bpId },
                success: function (response) {
                    var data = parseResponse(response);
                    if (data && data.error) { $projBody.html('<div class="vas138-state" data-msgkey="VAS_138_UnableToLoad">' + escapeHtml(label('VAS_138_UnableToLoad', 'Unable to load delayed payments.')) + '</div>'); return; }
                    renderProjects(data || {});
                },
                error: function () { $projBody.html('<div class="vas138-state" data-msgkey="VAS_138_UnableToLoad">' + escapeHtml(label('VAS_138_UnableToLoad', 'Unable to load delayed payments.')) + '</div>'); }
            });
        }
        function closeProjects() {
            if (!$proj) { return; }
            if (document.activeElement && $proj[0].contains(document.activeElement)) { document.activeElement.blur(); }
            $proj.removeClass('is-open').attr('aria-hidden', 'true');
            if (!anyModalOpen()) { $('body').removeClass('vas138-modal-open'); }
        }
        function projStatCellHtml(state, count) {
            return '<button type="button" class="vas138-astat vas138-astat-' + state + (activeProjState === state ? ' is-active' : '') + '" data-state="' + state + '">' +
                '<b>' + formatCount(count) + '</b><span' + msgKeyAttr(projStateKey(state)) + '>' + escapeHtml(projStateLabel(state)) + '</span></button>';
        }
        function projectRowHtml(project) {
            var total = Number(project.total || 0);
            var progress = Number(project.progressPercent || 0);
            var breakdown = PROJECT_STATES.map(function (s) {
                var n = Number(project[s] || 0);
                return n > 0 ? '<span class="vas138-bd vas138-bd-' + s + '"' + msgKeyAttr(projStateKey(s)) + '>' + formatCount(n) + ' ' + escapeHtml(projStateLabel(s)) + '</span>' : '';
            }).filter(function (x) { return x; }).join('');
            return '<div class="vas138-proj">' +
                '<div class="vas138-proj-head">' +
                    '<span class="vas138-proj-name" title="' + escapeHtml(project.name) + '">' + escapeHtml(project.name) + '</span>' +
                    '<span class="vas138-tag ' + projStatusClass(project.status) + '"' + msgKeyAttr(projectStatusKey(project.status)) + '>' + escapeHtml(projectStatusText(project.status)) + '</span>' +
                '</div>' +
                (breakdown ? '<div class="vas138-proj-bd">' + breakdown + '</div>' : '') +
                '<div class="vas138-bar"><div style="width:' + Math.max(0, Math.min(100, progress)) + '%"></div></div>' +
                '<div class="vas138-proj-foot">' +
                    '<span data-msgkey="VAS_138_Activities">' + formatCount(project.completed) + '/' + formatCount(total) + ' ' + escapeHtml(label('VAS_138_Activities', 'activities')) + ' · ' + formatPercent(progress, 2) + '</span>' +
                    '<span data-msgkey="VAS_138_Due">' + escapeHtml(label('VAS_138_Due', 'Due')) + ' ' + escapeHtml(formatDate(project.dueDate)) + '</span>' +
                '</div>' +
            '</div>';
        }
        function renderProjects(data) {
            var summary = data.summary || {};
            var projects = data.projects || [];
            var cells = PROJECT_STATES.map(function (s) { return projStatCellHtml(s, summary[s] || 0); }).join('');
            var projRows = projects.length
                ? projects.map(projectRowHtml).join('')
                : '<div class="vas138-state" data-msgkey="VAS_138_NoProjects">' + escapeHtml(label('VAS_138_NoProjects', 'No active projects.')) + '</div>';
            $projBody.html(
                '<div class="vas138-statgrid">' + cells + '</div>' +
                '<div class="vas138-actdetail"></div>' +
                (projects.length ? '<div class="vas138-projtitle" data-msgkey="VAS_138_Projects">' + escapeHtml(label('VAS_138_Projects', 'Projects')) + ' (' + formatCount(projects.length) + ')</div>' : '') +
                '<div class="vas138-projects">' + projRows + '</div>'
            );
        }
        function toggleProjState(state) {
            var $detailBox = $proj.find('.vas138-actdetail');
            if (activeProjState === state) {
                activeProjState = null;
                $proj.find('.vas138-astat').removeClass('is-active');
                $detailBox.empty();
                return;
            }
            activeProjState = state;
            $proj.find('.vas138-astat').removeClass('is-active').filter('[data-state="' + state + '"]').addClass('is-active');
            $detailBox.html('<div class="vas138-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            $.ajax({
                url: VIS.Application.contextUrl + PROJECT_ENDPOINT + 'GetActivityDetail',
                type: 'GET', cache: false, data: { C_BPartner_ID: currentProjId, state: state },
                success: function (response) {
                    if (activeProjState !== state) { return; }
                    var data = parseResponse(response);
                    var items = (data && data.items) || [];
                    if (!items.length) { $detailBox.html('<div class="vas138-state" data-msgkey="VAS_138_NoActivities">' + escapeHtml(label('VAS_138_NoActivities', 'No activities in this state.')) + '</div>'); return; }
                    var rows = items.map(function (a) {
                        return '<div class="vas138-act">' +
                            '<div class="vas138-act-main"><span class="vas138-act-name" title="' + escapeHtml(a.phaseName) + '">' + escapeHtml(a.phaseName) + '</span>' +
                                '<span class="vas138-act-proj" title="' + escapeHtml(a.projectName) + '">' + escapeHtml(a.projectName) + '</span></div>' +
                            '<span class="vas138-act-due" data-msgkey="VAS_138_Due">' + escapeHtml(label('VAS_138_Due', 'Due')) + ' ' + escapeHtml(formatDate(a.dueDate)) + '</span>' +
                        '</div>';
                    }).join('');
                    $detailBox.html('<div class="vas138-actlist">' + rows + '</div>');
                },
                error: function () { if (activeProjState === state) { $detailBox.html('<div class="vas138-state" data-msgkey="VAS_138_UnableToLoad">' + escapeHtml(label('VAS_138_UnableToLoad', 'Unable to load delayed payments.')) + '</div>'); } }
            });
        }
        function createProjectsDialog() {
            $proj = $(
                '<div class="vas138-proj-modal" role="dialog" aria-modal="true" aria-hidden="true" data-msgkey="VAS_138_ActiveProjects" aria-label="' + escapeHtml(label('VAS_138_ActiveProjects', 'Active projects')) + '">' +
                    '<div class="vas138-scrim"></div>' +
                    '<section class="vas138-ppanel">' +
                        '<header class="vas138-phead"><h2 class="vas138-ptitle" data-msgkey="VAS_138_ActiveProjects">' + escapeHtml(label('VAS_138_ActiveProjects', 'Active projects')) + '</h2>' +
                            '<div class="vas138-phead-right"><span class="vas138-psummary"></span>' +
                                '<button type="button" class="vas138-close" data-proj-close data-msgkey="VAS_138_Close" aria-label="' + escapeHtml(label('VAS_138_Close', 'Close')) + '">' + icon('close') + '</button></div></header>' +
                        '<div class="vas138-projbody"></div>' +
                        '<footer class="vas138-dfoot">' +
                            '<button type="button" class="vas138-btn vas138-btn-ghost" data-proj-close data-msgkey="VAS_138_Customer">' + escapeHtml(label('VAS_138_Customer', 'Customer')) + '</button>' +
                            '<button type="button" class="vas138-btn vas138-btn-primary" data-proj-act="open" data-msgkey="VAS_138_OpenRecord">' + icon('arrow') + escapeHtml(label('VAS_138_OpenRecord', 'Open record')) + '</button>' +
                        '</footer>' +
                    '</section>' +
                '</div>'
            );
            $('body').append($proj);
            $projBody = $proj.find('.vas138-projbody');
            $projCust = $proj.find('.vas138-psummary');
            $proj.on('click', '[data-proj-close]', closeProjects);
            $proj.on('click', '[data-proj-act="open"]', function () { var id = currentProjId; closeProjects(); zoomToCustomer(id); });
            $proj.on('click', '.vas138-astat', function () { toggleProjState($(this).attr('data-state')); });
        }

        /* ---------- Widget shell ---------- */

        function createWidget() {
            var $card = $(
                '<div class="vas138-card">' +
                    '<div class="vas138-head">' +
                        '<div class="vas138-head-l">' +
                            '<span class="vas138-iconwell">' + icon('cash') + '</span>' +
                            '<div class="vas138-head-txt"><div class="vas138-title" data-msgkey="VAS_138_DelayedPayments">' + escapeHtml(label('VAS_138_DelayedPayments', 'Delayed payments')) + '</div>' +
                                '<div class="vas138-sub"></div></div>' +
                        '</div>' +
                        '<button type="button" class="vas138-alllink" data-msgkey="VAS_138_All">' + escapeHtml(label('VAS_138_All', 'All')) + ' ' + icon('chev') + '</button>' +
                    '</div>' +
                    '<div class="vas138-body"></div>' +
                '</div>'
            );
            $sub = $card.find('.vas138-sub');
            $body = $card.find('.vas138-body');

            $card.on('click', '.vas138-alllink', function () { openAll(); });
            $card.on('click', '.vas138-open', function (e) { e.stopPropagation(); openCustomer(Number($(this).attr('data-id'))); });
            $card.on('click', '.vas138-row', function () { openCustomer(Number($(this).attr('data-id'))); });
            $card.on('click', '.vas138-pgbtn', function () { turnPage($(this).attr('data-dir')); });
            $card.on('click', '.vas138-retry', function () { loadSummary(); loadRows(); });

            $root.append($card);
        }

        this.Initalize = function () {
            loadMessages();
            createWidget();
            createAllDialog();
            createDetailDialog();
            createProjectsDialog();

            loadSummary();
            loadRows();
        };

        this.refreshWidget = function () {
            pageOffset = 0;
            loadSummary();
            loadRows();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            if ($all) { $all.remove(); $all = null; }
            if ($detail) { $detail.remove(); $detail = null; }
            if ($proj) { $proj.remove(); $proj = null; }
            $('body').removeClass('vas138-modal-open');
            $root.remove();
        };
    };

    VAS.VAS_138_DelayedPaymentsListWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };
    VAS.VAS_138_DelayedPaymentsListWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };
    VAS.VAS_138_DelayedPaymentsListWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };
    VAS.VAS_138_DelayedPaymentsListWidget.prototype.widgetSizeChange = function (height, width) { };
    VAS.VAS_138_DelayedPaymentsListWidget.prototype.refreshWidget = function () { this.refreshWidget(); };
    VAS.VAS_138_DelayedPaymentsListWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
        this.frame = null;
    };

})(VAS, jQuery);
