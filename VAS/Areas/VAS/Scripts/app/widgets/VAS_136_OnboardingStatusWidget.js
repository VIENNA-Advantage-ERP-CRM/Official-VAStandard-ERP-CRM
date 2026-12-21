/**
 * VAS_136 Onboarding Status Widget (Customers module dashboard)
 * Purpose - 3x1 donut showing how far customer onboarding has got overall. The ring
 *           and its centre label are the MEAN Profile Completion % across active
 *           customers (scored 20 points per profile section that holds data, so
 *           0..100); the two legend counts split those customers into fully
 *           onboarded (100%) vs still in progress. Each legend row opens that
 *           group's filtered, paged customer list; a row opens the customer record.
 * Design  - onboarding-status.html (attached) + Design Specs/dashboard-widgets.md.
 *           Glass surface, icon-well header, SVG ring (onboarded #20A464 /
 *           in-progress #D78B10) with the completion percent in the centre and a
 *           two-row legend. Internal sizing in em; SVG strokes/borders in px.
 *           CSS namespaced vas136-* (Prompt_Instructions MPC prefix rule).
 *
 * Backend - VAS_136_OnboardingStatusWidget/GetSummary
 *           VAS_136_OnboardingStatusWidget/GetList  (status=done|incomplete, paged)
 *
 * Routing - 2026-08-17: hosted on a window, opening the customer navigates the host
 *           grid in place (widgetFirevalueChanged); on the Home / landing dashboard
 *           (windowNo < 0) there is no host grid, so the record is opened in the
 *           standard Customer window via VAS.ZoomUtil.
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                      | Message Key
 * ----+----------------------------------+--------------------------------
 *  1  | Onboarding status                | VAS_136_OnboardingStatus
 *  2  | complete                         | VAS_136_Complete
 *  3  | Onboarded                        | VAS_136_Onboarded
 *  4  | In progress                      | VAS_136_InProgress
 *  5  | Onboarded customers              | VAS_136_OnboardedTitle
 *  6  | In-progress customers            | VAS_136_InProgressTitle
 *  7  | No owner                         | VAS_136_NoOwner
 *  8  | Nothing here right now.          | VAS_136_NothingHere
 *  9  | Unable to load onboarding status.| VAS_136_UnableToLoad
 * 10  | Retry                            | VAS_136_Retry
 * 11  | of                               | VAS_136_Of
 * 12  | Close                            | VAS_136_Close
 * 13  | Showing                          | VAS_136_Showing
 * 14  | Previous page                    | VAS_136_PrevPage
 * 15  | Next page                        | VAS_136_NextPage
 * ──────────────────────────────────────────────────────────────────────────
 * VAI052 16-Dec-2026: data-msgkey added on elements that show AD_Message text.
 */
; VAS = window.VAS || {};

; (function (VAS, $) {

    var CUSTOMER_WINDOW_NAME = 'Business Partner';

    /* 2026-08-17: zoom target when the widget is NOT hosted inside a window
       (windowNo < 0 - the Home / landing dashboard). There is no host grid to navigate
       there, so the record is opened in the standard Customer window; VAS.ZoomUtil
       resolves the AD_Window_ID from the new name, then the old name, then
       VAS_ZoomScreenConfig. */
    var ZOOM_WINDOW_NAME_NEW = 'VAS_CustomerMaster';
    var ZOOM_WINDOW_NAME_OLD = CUSTOMER_WINDOW_NAME;

    var RING_RADIUS = 42;
    var RING_CIRC = 2 * Math.PI * RING_RADIUS;   // ≈ 263.89

    function ensureDashInlineSizeVar($el) {
        if (window.__vasDashInlineSizeObserver) { return; }
        if (typeof ResizeObserver === 'undefined') { return; }
        var container = $el.closest('.vis-widget-container, [data-dashboard-container]')[0];
        if (!container) { return; }
        var write = function () { document.documentElement.style.setProperty('--dash-inline-size', container.clientWidth + 'px'); };
        window.__vasDashInlineSizeObserver = new ResizeObserver(write);
        window.__vasDashInlineSizeObserver.observe(container);
        write();
    }

    VAS.VAS_136_OnboardingStatusWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas136-root">');
        var $body;
        var $sub;

        var $list, $listBody, $listPager, $listTitle;
        var listStatus = 'incomplete';
        var listOffset = 0, listTotal = 0, listSeq = 0;
        var LIST_PAGE = 7;

        // Customer detail popup (reuses the generic VAS_126 endpoint).
        var CUSTOMER_ENDPOINT = 'VAS_126_OpenTicketsWidget/';
        var $detail, $detailBody, $detailSummary, currentDetailId = 0;
        var searchCurrency = { symbol: '', iso: '', precision: 0 };

        // AD_Window_ID of the Customer window, resolved once on the first Home-page
        // zoom and reused afterwards (0 = not resolved yet).
        var zoomWindowId = 0;

        var translatedTexts = null;

        /** Loads every message key used by this widget in one VIS.Msg.translate call. */
        function loadMessages() {
            var elements = [
                'VAS_136_StepComplete',
                'VAS_136_StepFinalReview',
                'VAS_136_StepProfileSetup',
                'VAS_136_StepStarted',
                'Loading',
                'VAS_136_OnboardingStatus',
                'VAS_136_Complete',
                'VAS_136_Onboarded',
                'VAS_136_InProgress',
                'VAS_136_OnboardedTitle',
                'VAS_136_InProgressTitle',
                'VAS_136_NoOwner',
                'VAS_136_NothingHere',
                'VAS_136_UnableToLoad',
                'VAS_136_Retry',
                'VAS_136_Of',
                'VAS_136_Close',
                'VAS_136_Showing',
                'VAS_136_PrevPage',
                'VAS_136_NextPage',
                'VAS_136_ClickHint',
                'VAS_136_KeyClient',
                'VAS_136_Tier',
                'VAS_136_Segment',
                'VAS_136_Owner',
                'VAS_136_LifetimeValue',
                'VAS_136_OpenTicketsFact',
                'VAS_136_Projects',
                'VAS_136_Pipeline',
                'VAS_136_Overdue',
                'VAS_136_OpenSupportTickets',
                'VAS_136_KeyPrioritise',
                'VAS_136_OpenRequests',
                'VAS_136_OverdueWord',
                'VAS_136_DaysPastDue',
                'VAS_136_Signals',
                'VAS_136_CustomerDetails',
                'VAS_136_OpenRecord'
            ];
            try {
                translatedTexts = VIS.Msg.translate(VIS.Env.getCtx(), elements, true) || {};
            } catch (e) {
                translatedTexts = {};
            }
        }
        // VAI154: the server sends the onboarding step as an English word; shown through AD_Message
        function stepText(step) {
            if (step === 'Complete') { return label('VAS_136_StepComplete'); }
            if (step === 'Final review') { return label('VAS_136_StepFinalReview'); }
            if (step === 'Profile setup') { return label('VAS_136_StepProfileSetup'); }
            if (step === 'Started') { return label('VAS_136_StepStarted'); }
            return step || '';
        }
        /* Message key behind stepText(step); '' when the server word is shown as is. */
        function stepKey(step) {
            if (step === 'Complete') { return 'VAS_136_StepComplete'; }
            if (step === 'Final review') { return 'VAS_136_StepFinalReview'; }
            if (step === 'Profile setup') { return 'VAS_136_StepProfileSetup'; }
            if (step === 'Started') { return 'VAS_136_StepStarted'; }
            return '';
        }
        /* data-msgkey attribute for the message key(s) an element shows (comma-separated). */
        function msgKeyAttr() {
            var keys = [];
            for (var i = 0; i < arguments.length; i++) {
                if (arguments[i] && keys.indexOf(arguments[i]) < 0) { keys.push(arguments[i]); }
            }
            return keys.length ? ' data-msgkey="' + keys.join(', ') + '"' : '';
        }

        function label(key, fallback) {
            if (translatedTexts === null) { loadMessages(); }
            var v = translatedTexts ? translatedTexts[key] : null;
            if (v == null || v === '' || v === key || String(v).charAt(0) === '[') {
                return key;   // VAI154: text only from AD_Message, no English backup
            }
            return v;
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
        // Locale-aware percentage, always 2 decimals (value is already 0..100, e.g. 45 -> "45.00%").
        function formatPercent(value) {
            var n = Number(value || 0);
            if (!isFinite(n)) { n = 0; }
            try {
                return new Intl.NumberFormat(window.navigator.language, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 100);
            } catch (e) { return n.toFixed(2) + '%'; }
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
        function icon(name) {
            if (name === 'rocket') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"></path><path d="m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"></path><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"></path></svg>';
            }
            if (name === 'close') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>';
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
            if (name === 'ticket') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v1a2 2 0 0 0 0 4v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1a2 2 0 0 0 0-4z"></path><line x1="9" y1="7" x2="9" y2="17"></line></svg>';
            }
            if (name === 'cash') {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"></rect><circle cx="12" cy="12" r="2"></circle><path d="M6 12h.01M18 12h.01"></path></svg>';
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
            var cls = 'vas136-tag-neutral';
            if (tier === 'Platinum') { cls = 'vas136-tag-violet'; }
            else if (tier === 'Gold') { cls = 'vas136-tag-warn'; }
            else if (tier === 'Silver') { cls = 'vas136-tag-info'; }
            return '<span class="vas136-tag ' + cls + '">' + escapeHtml(tier) + '</span>';
        }
        // Standard precision of the base currency reported by the detail endpoint,
        // falling back to the session context.
        function currencyPrecision() {
            var p = Number(searchCurrency.precision);
            if (!isNaN(p) && p >= 0) { return p; }
            if (VIS.Env && VIS.Env.getCtx && VIS.Env.getCtx().getStdPrecision) {
                p = Number(VIS.Env.getCtx().getStdPrecision());
            }
            return !isNaN(p) && p >= 0 ? p : 0;
        }
        // Compact amount in the base (accounting-schema) currency; the scale follows
        // that currency's numbering system at the system-configured precision.
        function formatArr(value) {
            var n = Number(value || 0); if (!isFinite(n)) { n = 0; }
            var sign = n < 0 ? '-' : '';
            var aff = currencyAffix(searchCurrency.iso, searchCurrency.symbol);
            var compact = VIS.Util.BrowserCultureFormatter.formatCompactAmount(n, searchCurrency.iso, currencyPrecision());
            return sign + (aff.before ? aff.symbol + aff.space + compact : compact + aff.space + aff.symbol);
        }
        // 2026-11-18: compact amount with the full amount (browser culture) as its hover tooltip.
        function amountHtml(value) {
            var full = (window.VIS && VIS.Util && VIS.Util.BrowserCultureFormatter && typeof VIS.Util.BrowserCultureFormatter.formatFullAmount === 'function')
                ? VIS.Util.BrowserCultureFormatter.formatFullAmount(Number(value) || 0, searchCurrency.iso, currencyPrecision()) : '';
            return '<span' + (full ? ' title="' + escapeHtml(full) + '"' : '') + '>' + escapeHtml(formatArr(value)) + '</span>';
        }

        function stepClass(step) {
            if (step === 'Complete') { return 'vas136-tag-ok'; }
            if (step === 'Final review') { return 'vas136-tag-info'; }
            if (step === 'Profile setup') { return 'vas136-tag-warn'; }
            return 'vas136-tag-neutral';
        }

        /* ---------- Donut ---------- */

        function loadSummary() {
            renderState(label('Loading', 'Loading…'), 'Loading');
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_136_OnboardingStatusWidget/GetSummary',
                type: 'GET', cache: false,
                success: function (response) {
                    var data = parseResponse(response);
                    if (data && data.error) { renderError(); return; }
                    renderDonut(data || {});
                },
                error: renderError
            });
        }

        function renderState(message, msgKey) {
            $body.html('<div class="vas136-state"' + msgKeyAttr(msgKey) + '>' + escapeHtml(message) + '</div>');
        }
        function renderError() {
            $body.html('<div class="vas136-state" data-msgkey="VAS_136_UnableToLoad">' + escapeHtml(label('VAS_136_UnableToLoad', 'Unable to load onboarding status.')) +
                ' <button type="button" class="vas136-retry" data-msgkey="VAS_136_Retry">' + escapeHtml(label('VAS_136_Retry', 'Retry')) + '</button></div>');
        }

        function renderDonut(data) {
            var total = Number(data.totalCustomers || 0);
            if (total <= 0) {
                if ($sub) { $sub.text(formatPercent(0) + ' ' + label('VAS_136_Complete', 'complete')).attr('data-msgkey', 'VAS_136_Complete'); }
                renderState(label('VAS_136_NothingHere', 'Nothing here right now.'), 'VAS_136_NothingHere');
                return;
            }

            var onboarded = Number(data.onboardedCount || 0);
            var inProgress = Number(data.inProgressCount || 0);
            // Headline = mean Profile Completion % across customers ("how far along is
            // onboarding overall"), NOT the share of customers already at 100% - that
            // is what the two legend counts below carry. Ring and centre therefore
            // always agree.
            var pct = Number(data.completionPercent || 0);
            if (!isFinite(pct) || pct < 0) { pct = 0; }
            if (pct > 100) { pct = 100; }
            if ($sub) { $sub.text(formatPercent(pct) + ' ' + label('VAS_136_Complete', 'complete')).attr('data-msgkey', 'VAS_136_Complete'); }
            // Arc length = completion reached; the base ring shows what is left.
            var dashOffset = RING_CIRC * (1 - pct / 100);

            var ring = '<div class="vas136-ring">' +
                '<svg viewBox="0 0 96 96" width="96" height="96">' +
                    '<circle class="vas136-ring-base" cx="48" cy="48" r="' + RING_RADIUS + '" fill="none" stroke-width="10"></circle>' +
                    '<circle class="vas136-ring-val" cx="48" cy="48" r="' + RING_RADIUS + '" fill="none" stroke-width="10" stroke-linecap="round"' +
                        ' stroke-dasharray="' + RING_CIRC.toFixed(2) + '" stroke-dashoffset="' + dashOffset.toFixed(2) + '"></circle>' +
                '</svg>' +
                '<div class="vas136-ring-mid"><b>' + formatPercent(pct) + '</b><span data-msgkey="VAS_136_Complete" title="' + escapeHtml(label('VAS_136_Complete', 'complete')) + '">' + escapeHtml(label('VAS_136_Complete', 'complete')) + '</span></div>' +
            '</div>';

            var legend = '<div class="vas136-legend">' +
                '<button type="button" class="vas136-leg" data-status="done">' +
                    '<span class="vas136-dot vas136-dot-ok"></span>' +
                    '<span class="vas136-leg-lab" data-msgkey="VAS_136_Onboarded">' + escapeHtml(label('VAS_136_Onboarded', 'Onboarded')) + '</span>' +
                    '<span class="vas136-leg-num vas136-num-ok">' + formatCount(onboarded) + '</span>' +
                '</button>' +
                '<button type="button" class="vas136-leg" data-status="incomplete">' +
                    '<span class="vas136-dot vas136-dot-warn"></span>' +
                    '<span class="vas136-leg-lab" data-msgkey="VAS_136_InProgress">' + escapeHtml(label('VAS_136_InProgress', 'In progress')) + '</span>' +
                    '<span class="vas136-leg-num vas136-num-warn">' + formatCount(inProgress) + '</span>' +
                '</button>' +
                '<div class="vas136-hint" data-msgkey="VAS_136_ClickHint">' + escapeHtml(label('VAS_136_ClickHint', 'Click a segment to work the list')) + '</div>' +
            '</div>';

            $body.html('<div class="vas136-wrap">' + ring + legend + '</div>');
        }

        /* ---------- Drill-down list modal ---------- */

        function openList(status) {
            listStatus = status;
            listOffset = 0;
            $listTitle.text(status === 'done'
                ? label('VAS_136_OnboardedTitle', 'Onboarded customers')
                : label('VAS_136_InProgressTitle', 'In-progress customers'))
                .attr('data-msgkey', status === 'done' ? 'VAS_136_OnboardedTitle' : 'VAS_136_InProgressTitle');
            $list.addClass('is-open').attr('aria-hidden', 'false');
            $('body').addClass('vas136-modal-open');
            loadList();
        }
        function closeList() {
            if (!$list) { return; }
            $list.removeClass('is-open').attr('aria-hidden', 'true');
            $('body').removeClass('vas136-modal-open');
        }
        function loadList() {
            var seq = ++listSeq;
            $listBody.html('<div class="vas136-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            $listPager.empty();
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_136_OnboardingStatusWidget/GetList',
                type: 'GET', cache: false,
                data: { status: listStatus, offset: listOffset, limit: LIST_PAGE },
                success: function (response) {
                    if (seq !== listSeq) { return; }
                    var data = parseResponse(response);
                    if (data && data.error) { $listBody.html('<div class="vas136-state" data-msgkey="VAS_136_UnableToLoad">' + escapeHtml(label('VAS_136_UnableToLoad', 'Unable to load onboarding status.')) + '</div>'); return; }
                    listTotal = Number(data.total || 0);
                    renderList(data.items || []);
                },
                error: function () { if (seq === listSeq) { $listBody.html('<div class="vas136-state" data-msgkey="VAS_136_UnableToLoad">' + escapeHtml(label('VAS_136_UnableToLoad', 'Unable to load onboarding status.')) + '</div>'); } }
            });
        }
        function renderList(items) {
            if (!items.length) {
                $listBody.html('<div class="vas136-state" data-msgkey="VAS_136_NothingHere">' + escapeHtml(label('VAS_136_NothingHere', 'Nothing here right now.')) + '</div>');
                $listPager.empty();
                return;
            }
            var noOwner = label('VAS_136_NoOwner', 'No owner');
            var rows = items.map(function (c) {
                var meta = [c.contact, c.rep || noOwner].filter(function (p) { return p; }).join(' · ');
                var progress = Number(c.onbProgress || 0);
                return '<button type="button" class="vas136-row" data-id="' + Number(c.id) + '">' +
                    '<span class="vas136-row-main">' +
                        '<span class="vas136-row-title" title="' + escapeHtml(c.name) + '">' + escapeHtml(c.name) + '</span>' +
                        '<span class="vas136-row-meta"' + msgKeyAttr(c.rep ? '' : 'VAS_136_NoOwner') + ' title="' + escapeHtml(meta) + '">' + escapeHtml(meta) + '</span>' +
                    '</span>' +
                    '<span class="vas136-tag ' + stepClass(c.onbStep) + '"' + msgKeyAttr(stepKey(c.onbStep)) + '>' + escapeHtml(stepText(c.onbStep)) + '</span>' +
                    '<span class="vas136-row-pct">' + formatPercent(progress) + '</span>' +
                '</button>';
            }).join('');

            var start = listOffset + 1;
            var end = listOffset + items.length;
            var pages = Math.max(1, Math.ceil(listTotal / LIST_PAGE));
            var current = Math.floor(listOffset / LIST_PAGE);
            /* Footer pager (dashboard-widgets.md §"Widget Footer Pager"): helper
               left, compact prev · "N of M" · next right. The control stays put
               on a single page with both arrows disabled. */
            var of = label('VAS_136_Of', 'of');
            var helper = label('VAS_136_Showing', 'Showing') + ' ' + formatCount(start) + '–' + formatCount(end) + ' ' + of + ' ' + formatCount(listTotal);
            var pageText = formatCount(current + 1) + ' ' + of + ' ' + formatCount(pages);

            $listBody.html('<div class="vas136-list">' + rows + '</div>');
            $listPager.html(
                '<span class="vas136-pglabel" data-msgkey="VAS_136_Showing, VAS_136_Of">' + escapeHtml(helper) + '</span>' +
                '<span class="vas136-pgctl">' +
                    '<button type="button" class="vas136-pgbtn" data-dir="prev" data-msgkey="VAS_136_PrevPage" aria-label="' + escapeHtml(label('VAS_136_PrevPage', 'Previous page')) + '" ' + (current <= 0 ? 'disabled' : '') + '>' + icon('chevL') + '</button>' +
                    '<span class="vas136-pgtext" data-msgkey="VAS_136_Of">' + escapeHtml(pageText) + '</span>' +
                    '<button type="button" class="vas136-pgbtn" data-dir="next" data-msgkey="VAS_136_NextPage" aria-label="' + escapeHtml(label('VAS_136_NextPage', 'Next page')) + '" ' + (current >= pages - 1 ? 'disabled' : '') + '>' + icon('chev') + '</button>' +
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

        function zoomToCustomer(bpId) {
            if (!bpId) { return; }
            closeList();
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

        function createListDialog() {
            $list = $(
                '<div class="vas136-dialog" role="dialog" aria-modal="true" aria-hidden="true">' +
                    '<div class="vas136-scrim"></div>' +
                    '<section class="vas136-panel">' +
                        '<header class="vas136-phead"><h2 class="vas136-ptitle"></h2>' +
                            '<button type="button" class="vas136-close" data-list-close data-msgkey="VAS_136_Close" aria-label="' + escapeHtml(label('VAS_136_Close', 'Close')) + '">' + icon('close') + '</button></header>' +
                        '<div class="vas136-pbody"></div>' +
                        '<footer class="vas136-pfoot"><div class="vas136-pager"></div></footer>' +
                    '</section>' +
                '</div>'
            );
            $('body').append($list);
            $listBody = $list.find('.vas136-pbody');
            $listPager = $list.find('.vas136-pager');
            $listTitle = $list.find('.vas136-ptitle');
            $list.on('click', '[data-list-close]', closeList);
            $list.on('click', '.vas136-row', function () { openCustomerDetail(Number($(this).attr('data-id'))); });
            $list.on('click', '.vas136-pgbtn', function () { turnPage($(this).attr('data-dir')); });
        }

        /* ---------- Customer detail popup (reuses VAS_126 endpoint) ---------- */

        function anyModalOpen() {
            return ($list && $list.hasClass('is-open')) || ($detail && $detail.hasClass('is-open'));
        }

        function openCustomerDetail(bpId) {
            if (!bpId) { return; }
            currentDetailId = bpId;
            $detail.addClass('is-open').attr('aria-hidden', 'false');
            $('body').addClass('vas136-modal-open');
            $detailSummary.text('').removeAttr('data-msgkey');
            $detailBody.html('<div class="vas136-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            $.ajax({
                url: VIS.Application.contextUrl + CUSTOMER_ENDPOINT + 'GetCustomerDetail',
                type: 'GET', cache: false, data: { C_BPartner_ID: bpId },
                success: function (response) {
                    var data = parseResponse(response);
                    if (data && data.error) { $detailBody.html('<div class="vas136-state" data-msgkey="VAS_136_UnableToLoad">' + escapeHtml(label('VAS_136_UnableToLoad', 'Unable to load onboarding status.')) + '</div>'); return; }
                    renderCustomerDetail(data || {});
                },
                error: function () { $detailBody.html('<div class="vas136-state" data-msgkey="VAS_136_UnableToLoad">' + escapeHtml(label('VAS_136_UnableToLoad', 'Unable to load onboarding status.')) + '</div>'); }
            });
        }

        function fact(fallback, valueHtml, labelKey) {
            return '<div class="vas136-fact"><div class="vas136-fl"' + msgKeyAttr(labelKey) + '>' + escapeHtml(fallback) + '</div><div class="vas136-fv">' + valueHtml + '</div></div>';
        }
        function signalRow(iconName, color, titleHtml, detailText, titleKey, detailKey) {
            return '<div class="vas136-signal"><span class="vas136-sig-ic" style="color:' + color + ';background:' + color + '1f">' + icon(iconName) + '</span>' +
                '<div class="vas136-sig-main"><div class="vas136-sig-name"' + msgKeyAttr(titleKey) + '>' + titleHtml + '</div><div class="vas136-sig-detail"' + msgKeyAttr(detailKey) + '>' + escapeHtml(detailText) + '</div></div></div>';
        }

        function renderCustomerDetail(data) {
            searchCurrency.symbol = data.currency_symbol || '';
            searchCurrency.iso = data.currency_iso || '';
            searchCurrency.precision = data.std_precision;
            var dash = '—';
            var name = data.name || '';
            var sub = [data.contactName, data.contactEmail].filter(function (p) { return p; }).join(' · ');
            var tierLabel = data.tier || data.tierCode || '';
            var summaryParts = [];
            if (tierLabel) { summaryParts.push(tierLabel); }
            if (data.isKeyClient) { summaryParts.push(label('VAS_136_KeyClient', 'Key client')); }
            $detailSummary.text(summaryParts.join(' · '));
            if (data.isKeyClient) { $detailSummary.attr('data-msgkey', 'VAS_136_KeyClient'); }
            else { $detailSummary.removeAttr('data-msgkey'); }

            var projects = Number(data.projects || 0), pipeline = Number(data.pipelineValue || 0);
            var facts = '<div class="vas136-factgrid">' +
                fact(label('VAS_136_Tier', 'Tier'), tierLabel ? escapeHtml(tierLabel) : dash, 'VAS_136_Tier') +
                fact(label('VAS_136_Segment', 'Segment'), escapeHtml(data.segment || dash), 'VAS_136_Segment') +
                fact(label('VAS_136_Owner', 'Owner'), escapeHtml(data.rep || dash), 'VAS_136_Owner') +
                fact(label('VAS_136_LifetimeValue', 'Lifetime value'), amountHtml(data.value), 'VAS_136_LifetimeValue') +
                fact(label('VAS_136_OpenTicketsFact', 'Open tickets'), escapeHtml(formatCount(data.openTickets || 0)), 'VAS_136_OpenTicketsFact') +
                fact(label('VAS_136_Projects', 'Projects'), projectText(data.projectName, projects, dash), 'VAS_136_Projects') +
                fact(label('VAS_136_Pipeline', 'Pipeline'), pipeline > 0 ? amountHtml(pipeline) : dash, 'VAS_136_Pipeline') +
                fact(label('VAS_136_Overdue', 'Overdue'), Number(data.overdueAmount || 0) > 0 ? amountHtml(data.overdueAmount) : dash, 'VAS_136_Overdue') +
            '</div>';

            var signals = '';
            var openT = Number(data.openTickets || 0);
            if (openT > 0) {
                signals += signalRow('ticket', '#ED1C24', escapeHtml(formatCount(openT) + ' ' + label('VAS_136_OpenSupportTickets', 'open support tickets')),
                    data.isKeyClient ? label('VAS_136_KeyPrioritise', 'Key client — prioritise') : label('VAS_136_OpenRequests', 'Open support requests'),
                    'VAS_136_OpenSupportTickets', data.isKeyClient ? 'VAS_136_KeyPrioritise' : 'VAS_136_OpenRequests');
            }
            var overdue = Number(data.overdueAmount || 0);
            if (overdue > 0) {
                var invPart = data.overdueInvoice ? ' · ' + data.overdueInvoice : '';
                signals += signalRow('cash', '#ED1C24', amountHtml(overdue) + escapeHtml(' ' + label('VAS_136_OverdueWord', 'overdue') + invPart),
                    formatCount(data.overdueDays || 0) + ' ' + label('VAS_136_DaysPastDue', 'days past due'),
                    'VAS_136_OverdueWord', 'VAS_136_DaysPastDue');
            }
            var signalsBlock = signals ? '<div class="vas136-signals"><div class="vas136-sig-title" data-msgkey="VAS_136_Signals">' + escapeHtml(label('VAS_136_Signals', 'Signals')) + '</div>' + signals + '</div>' : '';

            var identity = '<div class="vas136-id">' +
                '<span class="vas136-id-avatar" style="background:' + avatarColor(name) + '">' + escapeHtml(initials(name)) + '</span>' +
                '<div class="vas136-id-main"><div class="vas136-id-name" title="' + escapeHtml(name) + '">' + escapeHtml(name) + '</div>' +
                    '<div class="vas136-id-sub" title="' + escapeHtml(sub) + '">' + escapeHtml(sub) + '</div></div>' +
                (tierLabel ? '<div class="vas136-id-tier">' + tierTagHtml(data.tier || data.tierCode) + '</div>' : '') +
            '</div>';

            $detailBody.html(identity + facts + signalsBlock);
        }

        function closeDetail() {
            if (!$detail) { return; }
            if (document.activeElement && $detail[0].contains(document.activeElement)) { document.activeElement.blur(); }
            $detail.removeClass('is-open').attr('aria-hidden', 'true');
            if (!anyModalOpen()) { $('body').removeClass('vas136-modal-open'); }
        }

        function createDetailDialog() {
            $detail = $(
                '<div class="vas136-detail" role="dialog" aria-modal="true" aria-hidden="true" data-msgkey="VAS_136_CustomerDetails" aria-label="' + escapeHtml(label('VAS_136_CustomerDetails', 'Customer details')) + '">' +
                    '<div class="vas136-scrim"></div>' +
                    '<section class="vas136-dpanel">' +
                        '<header class="vas136-phead"><h2 class="vas136-ptitle" data-msgkey="VAS_136_CustomerDetails">' + escapeHtml(label('VAS_136_CustomerDetails', 'Customer details')) + '</h2>' +
                            '<div class="vas136-dhead-right"><span class="vas136-dsummary"></span>' +
                                '<button type="button" class="vas136-close" data-detail-close data-msgkey="VAS_136_Close" aria-label="' + escapeHtml(label('VAS_136_Close', 'Close')) + '">' + icon('close') + '</button></div></header>' +
                        '<div class="vas136-dbody"></div>' +
                        '<footer class="vas136-dfoot">' +
                            '<button type="button" class="vas136-btn vas136-btn-primary" data-detail-act="open" data-msgkey="VAS_136_OpenRecord">' + icon('arrow') + escapeHtml(label('VAS_136_OpenRecord', 'Open record')) + '</button>' +
                        '</footer>' +
                    '</section>' +
                '</div>'
            );
            $('body').append($detail);
            $detailBody = $detail.find('.vas136-dbody');
            $detailSummary = $detail.find('.vas136-dsummary');
            $detail.on('click', '[data-detail-close]', closeDetail);
            $detail.on('click', '[data-detail-act="open"]', function () { var id = currentDetailId; closeDetail(); zoomToCustomer(id); });
        }

        /* ---------- Widget shell ---------- */

        function createWidget() {
            var $card = $(
                '<div class="vas136-card">' +
                    '<div class="vas136-head">' +
                        '<span class="vas136-iconwell">' + icon('rocket') + '</span>' +
                        '<div class="vas136-head-txt">' +
                            '<div class="vas136-title" data-msgkey="VAS_136_OnboardingStatus">' + escapeHtml(label('VAS_136_OnboardingStatus', 'Onboarding status')) + '</div>' +
                            '<div class="vas136-sub"></div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="vas136-body"></div>' +
                '</div>'
            );
            $body = $card.find('.vas136-body');
            $sub = $card.find('.vas136-sub');
            $card.on('click', '.vas136-leg', function () { openList($(this).attr('data-status')); });
            $card.on('click', '.vas136-retry', function () { loadSummary(); });
            $root.append($card);
        }

        this.Initalize = function () {
            loadMessages();
            createWidget();
            createListDialog();
            createDetailDialog();
            loadSummary();
        };

        this.refreshWidget = function () { loadSummary(); };
        this.getRoot = function () { return $root; };
        this.disposeComponent = function () {
            if ($list) { $list.remove(); $list = null; }
            if ($detail) { $detail.remove(); $detail = null; }
            $('body').removeClass('vas136-modal-open');
            $root.remove();
        };
    };

    VAS.VAS_136_OnboardingStatusWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };
    VAS.VAS_136_OnboardingStatusWidget.prototype.addChangeListener = function (listener) { this.listener = listener; };
    VAS.VAS_136_OnboardingStatusWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };
    VAS.VAS_136_OnboardingStatusWidget.prototype.widgetSizeChange = function (height, width) { };
    VAS.VAS_136_OnboardingStatusWidget.prototype.refreshWidget = function () { this.refreshWidget(); };
    VAS.VAS_136_OnboardingStatusWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
        this.frame = null;
    };

})(VAS, jQuery);
