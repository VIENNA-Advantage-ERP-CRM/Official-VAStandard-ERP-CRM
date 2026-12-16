/**
 * VAS_246 Unbilled Revenue KPI Widget (Service Contracts dashboard)
 * Purpose - 2x1 CLICKABLE, warn-tinted KPI tile: the total unbilled amount
 *           (base currency) across live contracts - sourced from the
 *           sanctioned rollup view CR_SERVICECONTRACT_V.UNBILLED_AMT, joined to
 *           C_Contract (MRole still anchors on C_Contract, never the view) -
 *           with the count of live contracts still carrying an unbilled
 *           balance as the sub-line and an informational "bill" tag. Clicking
 *           opens the paged (@7, largest unbilled first) "Unbilled contracts"
 *           drill list; a row opens the shared contract detail modal (reusing
 *           VAS_241_ContractSearchWidget's GetContract / GetContractProcess
 *           (process flow) endpoints, the same cross-widget endpoint-reuse
 *           pattern VAS_120 set with VAS_126 and VAS_244/VAS_245 already reused
 *           too), whose "Generate invoice" runs the real CreateContractInvoice
 *           process and "Open record" zooms to the Service Contract window.
 * Design  - service-contracts-dashboard.html was not attached with this build
 *           request - only the three reference screenshots (tile, drill list,
 *           contract detail) were. Layout below follows those screenshots
 *           pixel-for-pixel; re-verify against the real mock file if it becomes
 *           available.
 * Scope   - "Open in browser" (drill-list footer) opens the Service Contract
 *           window directly, no record/filter, the same scope decision
 *           VAS_244/VAS_245 already documented. 2026-09-08: when hosted
 *           (windowNo >= 0) this now goes through widgetFirevalueChanged /
 *           ActionName - the same channel "Open record" already used -
 *           instead of VAS.ZoomUtil's hardcoded AD_Window_ID 1000248, which
 *           turned out to resolve to a different window (Lead) on the real
 *           install; ActionName resolves by NAME through the host window
 *           framework, so it isn't exposed to that mismatch (same fix as
 *           VAS_244/VAS_245, matching VAS_126's openInBrowser precedent). The
 *           drill row's
 *           "Status" badge and the detail modal's Status/band are a computed
 *           LIFECYCLE read-out (Active beyond 90 days, Expiring within 90,
 *           etc.) - not the raw DocStatus decode; see VAS_241's
 *           ComputeLifecycleStatusCode for the shared server-side rule this
 *           mirrors for its own (always-live) rows client-side.
 *
 * Backend - VAS_246_UnbilledRevenueWidget/GetUnbilledSummary   (GET -> UnbilledTotalBase, UnbilledContractCount, currency)
 *           VAS_246_UnbilledRevenueWidget/GetUnbilledContracts (GET offset -> rows[≤7] + total)
 *           VAS_241_ContractSearchWidget/GetContract            (GET id -> contract detail + windowId) [reused]
 *           VAS_241_ContractSearchWidget/GetContractProcess   (GET id,buttonColumn -> process id; run by VAS.ContractProcessRunner)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                          | Message Key
 * ----+---------------------------------------+--------------------------------
 *  1  | Unbilled Revenue                      | VAS_246_Title
 *  2  | contracts pending · click             | VAS_246_ContractsPending
 *  3  | bill                                  | VAS_246_BillTag
 *  4  | Couldn't load                         | VAS_246_LoadError
 *  5  | Unbilled Contracts                    | VAS_246_ListTitle
 *  6  | contracts                             | VAS_246_ContractsCount
 *  7  | Contract                              | VAS_246_ColContract
 *  8  | Unbilled amount                       | VAS_246_ColValue
 *  9  | Ends                                  | VAS_246_ColEnds
 * 10  | Renewal                                | VAS_246_ColRenewal
 * 11  | Status                                | VAS_246_ColStatus
 * 12  | Active                                | VAS_246_StatusActive
 * 13  | Expiring                              | VAS_246_StatusExpiring
 * 14  | Ended                                 | VAS_246_StatusEnded
 * 15  | of                                    | VAS_246_Of
 * 16  | Previous page                         | VAS_246_PrevPage
 * 17  | Next page                             | VAS_246_NextPage
 * 18  | No contracts.                         | VAS_246_NoContracts
 * 19  | Unable to load contracts.             | VAS_246_UnableToLoad
 * 20  | Close                                 | VAS_246_Close
 * 21  | Open in browser                       | VAS_246_OpenInBrowser
 * 22  | Service Contract                      | VAS_246_ContractTitle
 * 23  | Open record                           | VAS_246_OpenRecord
 * 24  | rep                                   | VAS_246_Rep
 * 25  | cycles                                | VAS_246_Cycles
 * 26  | Contract cycle value                  | VAS_246_Value
 * 27  | Status                                | VAS_246_Status
 * 28  | Type                                  | VAS_246_Type
 * 29  | Renewal                               | VAS_246_Renewal
 * 30  | Ends                                  | VAS_246_Ends
 * 31  | in {n}d                               | VAS_246_EndsIn
 * 32  | Ended {n}d ago                        | VAS_246_EndedAgo
 * 33  | Notice days                           | VAS_246_NoticeDays
 * 34  | Billed amount                         | VAS_246_Billed
 * 35  | Unbilled amount                       | VAS_246_Unbilled
 * 36  | What needs attention                  | VAS_246_NeedsAttention
 * 37  | No open actions — contract is healthy. | VAS_246_NoOpenActions
 * 38  | Renewal notice overdue                | VAS_246_RenewalNoticeOverdue
 * 39  | Renewal notice due today              | VAS_246_RenewalNoticeDueToday
 * 40  | Manual renewal                        | VAS_246_ManualRenewal
 * 41  | notice {n}d overdue                   | VAS_246_NoticeOverdueBy
 * 42  | ends                                  | VAS_246_EndsPrefix
 * 43  | Billing overdue                       | VAS_246_BillingOverdue
 * 44  | Next period {n}d overdue              | VAS_246_NextPeriodOverdue
 * 45  | unbilled total                        | VAS_246_UnbilledTotal
 * 46  | open tickets for this customer        | VAS_246_OpenTickets
 * 47  | Billing schedule                      | VAS_246_BillingSchedule
 * 48  | Period                                | VAS_246_Period
 * 49  | Invoiced                              | VAS_246_Invoiced
 * 50  | Pending                               | VAS_246_SchedulePending
 * 51  | Generate invoice                      | VAS_246_GenerateInvoice
 * 52  | Renew                                 | VAS_246_Renew
 * 53  | Run RenewContract for this contract now? | VAS_246_ConfirmRenew
 * 54  | Generate invoices for the overdue billing periods now? | VAS_246_ConfirmGenerateInvoice
 * 55  | Working…                              | VAS_246_Working
 * 56  | The action failed.                    | VAS_246_ActionFailed
 * 57  | Couldn't load this contract.          | VAS_246_DetailLoadError
 * 58  | d (days-to-end suffix)                | VAS_246_DaysSuffix
 * 58a | d ago (past days-to-end suffix)       | VAS_246_DaysAgoSuffix
 * 59  | {0}–{1} of {2}                        | VAS_246_PagerRange
 * ──────────────────────────────────────────────────────────────────────────
 * Tooltip - 2026-11-18: compact amounts carry the full amount (browser culture, currency precision) as a hover tooltip; no K/M/B literals here.
 * VAI052 16-Dec-2026: data-msgkey added on elements that show AD_Message text.
 */
; VAS = window.VAS || {};

; (function (VAS, $) {

    var ZOOM_WINDOW_ID = 1000248;
    var ZOOM_TABLE = 'C_Contract';
    var CONTRACT_WINDOW_NAME = 'Service Contract';

    var DETAIL_ENDPOINT = 'VAS_241_ContractSearchWidget/';
    var SELF_ENDPOINT = 'VAS_246_UnbilledRevenueWidget/';

    var LIST_PAGE = 7;

    // Message cache shared by the module-level helpers below (endsText,
    // rowLifecycleStatus ...) as well as the widget instance; filled by
    // loadMessages().
    var translatedTexts = null;

    // Batch-translates every message key this widget uses in a single call.
    function loadMessages() {
        var elements = [
            'VAS_246_Title',
            'VAS_246_ContractsPending',
            'VAS_246_BillTag',
            'VAS_246_LoadError',
            'VAS_246_ListTitle',
            'VAS_246_ContractsCount',
            'VAS_246_ColContract',
            'VAS_246_ColValue',
            'VAS_246_ColEnds',
            'VAS_246_ColRenewal',
            'VAS_246_ColStatus',
            'VAS_246_StatusActive',
            'VAS_246_StatusExpiring',
            'VAS_246_StatusEnded',
            'VAS_246_Of',
            'VAS_246_PrevPage',
            'VAS_246_NextPage',
            'VAS_246_NoContracts',
            'VAS_246_UnableToLoad',
            'VAS_246_Close',
            'VAS_246_OpenInBrowser',
            'VAS_246_ContractTitle',
            'VAS_246_OpenRecord',
            'VAS_246_Rep',
            'VAS_246_Cycles',
            'VAS_246_Value',
            'VAS_246_Status',
            'VAS_246_Type',
            'VAS_246_Renewal',
            'VAS_246_Ends',
            'VAS_246_EndsIn',
            'VAS_246_EndedAgo',
            'VAS_246_NoticeDays',
            'VAS_246_Billed',
            'VAS_246_Unbilled',
            'VAS_246_NeedsAttention',
            'VAS_246_NoOpenActions',
            'VAS_246_RenewalNoticeOverdue',
            'VAS_246_RenewalNoticeDueToday',
            'VAS_246_ManualRenewal',
            'VAS_246_NoticeOverdueBy',
            'VAS_246_EndsPrefix',
            'VAS_246_BillingOverdue',
            'VAS_246_NextPeriodOverdue',
            'VAS_246_UnbilledTotal',
            'VAS_246_OpenTickets',
            'VAS_246_BillingSchedule',
            'VAS_246_Period',
            'VAS_246_Invoiced',
            'VAS_246_SchedulePending',
            'VAS_246_GenerateInvoice',
            'VAS_246_Renew',
            'VAS_246_ConfirmRenew',
            'VAS_246_ConfirmGenerateInvoice',
            'VAS_246_Working',
            'VAS_246_ActionFailed',
            'VAS_246_DetailLoadError',
            'VAS_246_DaysSuffix',
            'VAS_246_DaysAgoSuffix',
            'VAS_246_Cancel',
            'VAS_246_Ok',
            'VAS_246_PagerRange',
            'Loading'
        ];
        try {
            translatedTexts = VIS.Msg.translate(VIS.Env.getCtx(), elements, true) || {};
        } catch (e) {
            translatedTexts = {};
        }
    }

    function label(key, fallback) {
        if (translatedTexts === null) { loadMessages(); }
        var t = translatedTexts[key];
        return (t && t !== key && t.charAt(0) !== '[') ? t : fallback;
    }

    /* data-msgkey attribute for the message key(s) an element shows (comma-separated). */
    function msgKeyAttr() {
        var keys = [];
        for (var i = 0; i < arguments.length; i++) {
            if (arguments[i] && keys.indexOf(arguments[i]) < 0) { keys.push(arguments[i]); }
        }
        return keys.length ? ' data-msgkey="' + keys.join(', ') + '"' : '';
    }

    // AD_Message key behind the server's LifecycleStatus text (VAS_241 LifecycleStatusLabel);
    // DRAFT / CLOSED show the DocStatus list name instead, so they carry no key.
    var LIFECYCLE_MSG_KEYS = {
        ACTIVE: 'VAS_241_StatusActive', EXPIRING: 'VAS_241_StatusExpiring', ENDED: 'VAS_241_StatusEnded',
        CANCELLED: 'VAS_241_StatusCancelled', VOIDED: 'VAS_241_StatusVoided', REVERSED: 'VAS_241_StatusReversed'
    };
    function lifecycleKey(code) { return LIFECYCLE_MSG_KEYS[String(code || '').toUpperCase()] || null; }

    // Key of the ContractProcessRunner result text - only its two client-side messages have a known key.
    function resultMsgKey(message, failedText) {
        if (message === failedText) { return 'VAS_246_ActionFailed'; }
        return message === VIS.Msg.getMsg('AccessTableNoView') ? 'AccessTableNoView' : null;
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

    // Plain number in the browser culture - fallback only when VIS.Util.BrowserCultureFormatter.formatCompactAmount is unavailable.
    function plainAmount(v, precision) {
        var p = Number(precision); if (isNaN(p) || p < 0) { p = 2; }
        try { return v.toLocaleString(window.navigator.language, { minimumFractionDigits: p, maximumFractionDigits: p }); }
        catch (e) { return String(v); }
    }

    // Currency symbol + its position for the browser locale (before/after the
    // number, with the locale's own gap). Null when no ISO / Intl fails.
    function currencyAffix(iso) {
        if (!iso) { return null; }
        try {
            var parts = new Intl.NumberFormat(window.navigator.language, { style: 'currency', currency: iso }).formatToParts(1);
            var seenInteger = false;
            for (var i = 0; i < parts.length; i++) {
                if (parts[i].type === 'integer') { seenInteger = true; }
                else if (parts[i].type === 'currency') {
                    var before = !seenInteger;
                    var next = before ? parts[i + 1] : parts[i - 1];
                    return {
                        symbol: parts[i].value,
                        before: before,
                        gap: (next && next.type === 'literal') ? next.value : ''
                    };
                }
            }
        } catch (e) { /* fall through */ }
        return null;
    }

    function formatMoney(value, iso, symbol, precision) {
        var tag = symbol || iso || '';
        var n = Number(value || 0); if (!isFinite(n)) { n = 0; }
        var sign = n < 0 ? '-' : '';
        var num;
        if (window.VIS && VIS.Util && VIS.Util.BrowserCultureFormatter && typeof VIS.Util.BrowserCultureFormatter.formatCompactAmount === 'function') {
            num = VIS.Util.BrowserCultureFormatter.formatCompactAmount(Math.abs(n), iso || '', precision);
        } else {
            num = plainAmount(Math.abs(n), precision);
        }
        var affix = currencyAffix(iso);
        if (affix) {
            return sign + (affix.before ? affix.symbol + affix.gap + num : num + affix.gap + affix.symbol);
        }
        return sign + tag + num;
    }

    // Full (non-compact) amount for the hover tooltip: same value / ISO / precision as formatMoney.
    function fullMoney(value, iso, precision) {
        var n = Number(value || 0); if (!isFinite(n)) { n = 0; }
        if (window.VIS && VIS.Util && VIS.Util.BrowserCultureFormatter && typeof VIS.Util.BrowserCultureFormatter.formatFullAmount === 'function') {
            return VIS.Util.BrowserCultureFormatter.formatFullAmount(n, iso || '', precision);
        }
        return '';
    }

    // ' title="..."' attribute carrying the full amount (empty when it is unavailable).
    function titleAttr(value, iso, precision) {
        var full = fullMoney(value, iso, precision);
        return full ? ' title="' + escapeHtml(full) + '"' : '';
    }

    // Compact amount wrapped in a span whose tooltip is the full amount.
    function moneyHtml(value, iso, symbol, precision) {
        return '<span' + titleAttr(value, iso, precision) + '>' + escapeHtml(formatMoney(value, iso, symbol, precision)) + '</span>';
    }

    // 'yyyy-mm-dd' (server date-only string) -> locale date, e.g. 10 Nov 2026.
    // Parsed as a LOCAL date so no timezone shift; invalid/empty values are
    // returned unchanged.
    function formatDate(value) {
        if (!value) { return ''; }
        try {
            var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value));
            var d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
            if (isNaN(d.getTime())) { return String(value); }
            return new Intl.DateTimeFormat(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
        } catch (e) { return String(value); }
    }

    function endsText(days) {
        var d = Number(days || 0);
        if (d < 0) { return label('VAS_246_EndedAgo', 'Ended {n}d ago').replace('{n}', formatCount(-d)); }
        return label('VAS_246_EndsIn', 'in {n}d').replace('{n}', formatCount(d));
    }
    function endsKey(days) { return Number(days || 0) < 0 ? 'VAS_246_EndedAgo' : 'VAS_246_EndsIn'; }

    function isManualRenewal(code) {
        var c = String(code || '').toUpperCase();
        return c === 'M' || c === 'MNL';
    }

    function bandClass(lifecycleStatusCode) {
        var code = String(lifecycleStatusCode || '').toUpperCase();
        if (code === 'ACTIVE') { return 'vas246-band-ok'; }
        if (code === 'EXPIRING') { return 'vas246-band-warn'; }
        if (code === 'CANCELLED' || code === 'VOIDED' || code === 'REVERSED' || code === 'ENDED') { return 'vas246-band-danger'; }
        return 'vas246-band-info';
    }

    // This widget's own predicate only guarantees "live", not "≤90 days", so
    // every row computes its own lifecycle read from daysToEnd (mirrors
    // VAS_241's ComputeLifecycleStatusCode for the always-live case).
    function rowLifecycleStatus(daysToEnd) {
        var d = Number(daysToEnd || 0);
        if (d < 0) { return label('VAS_246_StatusEnded', 'Ended'); }
        if (d <= 90) { return label('VAS_246_StatusExpiring', 'Expiring'); }
        return label('VAS_246_StatusActive', 'Active');
    }
    function rowLifecycleKey(daysToEnd) {
        var d = Number(daysToEnd || 0);
        if (d < 0) { return 'VAS_246_StatusEnded'; }
        return d <= 90 ? 'VAS_246_StatusExpiring' : 'VAS_246_StatusActive';
    }
    function rowLifecycleClass(daysToEnd) {
        var d = Number(daysToEnd || 0);
        if (d < 0) { return 'vas246-band-danger'; }
        if (d <= 90) { return 'vas246-band-warn'; }
        return 'vas246-band-ok';
    }

    var AVATAR_COLORS = ['#1F83FF', '#5F4AA6', '#0B6B45', '#D78B10', '#0083DA', '#A33F3F'];
    function avatarColor(text) {
        var hash = 0;
        var value = String(text || '');
        for (var i = 0; i < value.length; i++) { hash = (hash * 31 + value.charCodeAt(i)) % AVATAR_COLORS.length; }
        return AVATAR_COLORS[hash];
    }
    function initials(name) {
        return String(name || '').split(' ').slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase();
    }

    function icon(name) {
        if (name === 'arrow') {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>';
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
        if (name === 'open') {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><path d="M15 3h6v6"></path><path d="M10 14 21 3"></path></svg>';
        }
        if (name === 'refresh') {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"></path><polyline points="21 3 21 9 15 9"></polyline></svg>';
        }
        if (name === 'invoice') {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path><path d="M9 13h6M9 17h4"></path></svg>';
        }
        if (name === 'warning') {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>';
        }
        if (name === 'ticket') {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2z"></path><path d="M13 5v2M13 11v2M13 17v2"></path></svg>';
        }
        if (name === 'doc') {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><path d="M14 2v6h6"></path></svg>';
        }
        return '';
    }

    // Populates --dash-inline-size (a shared, dashboard-wide CSS var read by
    // .vas246-root's own clamp() font-size formulas) from the actual dashboard
    // grid container's width via a page-wide singleton ResizeObserver -
    // without this, clamp() falls back to 100vw and pegs near its max on any
    // normal desktop window, rendering everything larger than the mock. Same
    // helper ~180 other production widgets in this codebase already use (see
    // VAS_126_OpenTicketsWidget's own copy).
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

    VAS.VAS_246_UnbilledRevenueWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas246-root">');
        var $card, $value, $sub;

        var $list, $listBody, $listPager, $listCount;
        var listOffset = 0, listTotal = 0, listSeq = 0;

        var $detail, $detailBody, $detailMsg;
        var detailBusy = false;

        var $confirm, $confirmMsg;
        var confirmCallback = null;

        var zoomWindowId = ZOOM_WINDOW_ID;

        /* ---------- KPI tile ---------- */

        function createWidget() {
            $card = $(
                '<button type="button" class="vas246-card">' +
                    '<span class="vas246-label" data-msgkey="VAS_246_Title">' + escapeHtml(label('VAS_246_Title', 'Unbilled Revenue')) + ' ' + icon('arrow') + '</span>' +
                    '<span class="vas246-valwrap">' +
                        '<span class="vas246-value vas246-skel-value">&nbsp;</span>' +
                        '<span class="vas246-foot">' +
                            '<span class="vas246-sub vas246-skel-sub">&nbsp;</span>' +
                            '<span class="vas246-tag" data-msgkey="VAS_246_BillTag">' + escapeHtml(label('VAS_246_BillTag', 'bill')) + '</span>' +
                        '</span>' +
                    '</span>' +
                '</button>'
            );
            $value = $card.find('.vas246-value');
            $sub = $card.find('.vas246-sub');
            $card.on('click', function () { openList(); });
            $root.append($card);
        }

        function renderLoading() {
            $value.addClass('vas246-skel-value').text(' ');
            $sub.addClass('vas246-skel-sub').text(' ').removeAttr('data-msgkey');
            $card.removeClass('is-error');
        }

        function renderError() {
            $value.removeClass('vas246-skel-value').text('—');
            $sub.removeClass('vas246-skel-sub').text(label('VAS_246_LoadError', "Couldn't load")).attr('data-msgkey', 'VAS_246_LoadError');
            $card.addClass('is-error');
        }

        function renderSummary(data) {
            $card.removeClass('is-error');
            $value.removeClass('vas246-skel-value').text(formatMoney(data.UnbilledTotalBase, data.CurrencyIso, data.CurrencySymbol, data.CurrencyPrecision))
                .attr('title', fullMoney(data.UnbilledTotalBase, data.CurrencyIso, data.CurrencyPrecision) || null);
            $sub.removeClass('vas246-skel-sub').text(
                formatCount(data.UnbilledContractCount) + ' ' + label('VAS_246_ContractsPending', 'contracts pending · click')).attr('data-msgkey', 'VAS_246_ContractsPending');
        }

        function loadSummary() {
            renderLoading();
            $.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetUnbilledSummary',
                type: 'GET', dataType: 'json', cache: false,
                success: function (response) {
                    var parsed = parseResponse(response);
                    if (parsed.Error) { renderError(); return; }
                    renderSummary(parsed);
                },
                error: function () { renderError(); }
            });
        }

        /* ---------- Drill list modal ---------- */

        function createListDialog() {
            $list = $(
                '<div class="vas246-dialog" role="dialog" aria-modal="true" aria-hidden="true">' +
                    '<div class="vas246-scrim"></div>' +
                    '<section class="vas246-panel">' +
                        '<header class="vas246-phead">' +
                            '<h2 class="vas246-ptitle" data-msgkey="VAS_246_ListTitle">' + escapeHtml(label('VAS_246_ListTitle', 'Unbilled Contracts')) + '</h2>' +
                            '<span class="vas246-pcount"></span>' +
                            '<button type="button" class="vas246-close" data-list-close aria-label="' + escapeHtml(label('VAS_246_Close', 'Close')) + '" data-msgkey="VAS_246_Close">' + icon('close') + '</button>' +
                        '</header>' +
                        '<div class="vas246-colhead">' +
                            '<span data-msgkey="VAS_246_ColContract">' + escapeHtml(label('VAS_246_ColContract', 'Contract')) + '</span>' +
                            '<span class="vas246-col-r" data-msgkey="VAS_246_ColValue">' + escapeHtml(label('VAS_246_ColValue', 'Unbilled amount')) + '</span>' +
                            '<span class="vas246-col-r" data-msgkey="VAS_246_ColEnds">' + escapeHtml(label('VAS_246_ColEnds', 'Ends')) + '</span>' +
                            '<span data-msgkey="VAS_246_ColRenewal">' + escapeHtml(label('VAS_246_ColRenewal', 'Renewal')) + '</span>' +
                            '<span class="vas246-col-r" data-msgkey="VAS_246_ColStatus">' + escapeHtml(label('VAS_246_ColStatus', 'Status')) + '</span>' +
                        '</div>' +
                        '<div class="vas246-pbody"></div>' +
                        '<footer class="vas246-pfoot">' +
                            '<div class="vas246-pager"></div>' +
                            '<div class="vas246-pfoot-actions">' +
                                '<button type="button" class="vas246-btn vas246-btn-ghost" data-list-close data-msgkey="VAS_246_Close">' + escapeHtml(label('VAS_246_Close', 'Close')) + '</button>' +
                                '<button type="button" class="vas246-btn vas246-btn-primary" data-open-browser data-msgkey="VAS_246_OpenInBrowser">' + icon('open') + escapeHtml(label('VAS_246_OpenInBrowser', 'Open in browser')) + '</button>' +
                            '</div>' +
                        '</footer>' +
                    '</section>' +
                '</div>'
            );
            $('body').append($list);
            $listBody = $list.find('.vas246-pbody');
            $listPager = $list.find('.vas246-pager');
            $listCount = $list.find('.vas246-pcount');
            $list.on('click', '[data-list-close]', closeList);
            $list.on('click', '[data-open-browser]', function () { openInBrowser(); });
            $list.on('click', '.vas246-row', function () { openDetail(Number($(this).attr('data-cid'))); });
            $list.on('click', '.vas246-pgbtn', function () { turnPage($(this).attr('data-dir')); });
            $(document).on('keydown.MPCvas246', function (event) {
                if (event.key !== 'Escape') { return; }
                if ($confirm && $confirm.hasClass('is-open')) { closeConfirm(); }
            });
        }

        function openList() {
            listOffset = 0;
            $list.addClass('is-open').attr('aria-hidden', 'false');
            $('body').addClass('vas246-modal-open');
            loadList();
        }

        function closeList() {
            $list.removeClass('is-open').attr('aria-hidden', 'true');
            if (!($detail && $detail.hasClass('is-open'))) { $('body').removeClass('vas246-modal-open'); }
        }

        function loadList() {
            var seq = ++listSeq;
            $listBody.html('<div class="vas246-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            $listPager.empty();

            $.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetUnbilledContracts',
                type: 'GET', dataType: 'json', cache: false,
                data: { offset: listOffset },
                success: function (response) {
                    if (seq !== listSeq) { return; }
                    var parsed = parseResponse(response);
                    if (parsed.Error) {
                        $listBody.html('<div class="vas246-state" data-msgkey="VAS_246_UnableToLoad">' + escapeHtml(label('VAS_246_UnableToLoad', 'Unable to load contracts.')) + '</div>');
                        return;
                    }
                    listTotal = Number(parsed.Total || 0);
                    $listCount.text(formatCount(listTotal) + ' ' + label('VAS_246_ContractsCount', 'contracts')).attr('data-msgkey', 'VAS_246_ContractsCount');
                    renderList(parsed.Rows || []);
                },
                error: function () {
                    if (seq === listSeq) {
                        $listBody.html('<div class="vas246-state" data-msgkey="VAS_246_UnableToLoad">' + escapeHtml(label('VAS_246_UnableToLoad', 'Unable to load contracts.')) + '</div>');
                    }
                }
            });
        }

        function rowHtml(row) {
            var meta = [row.DocumentNo, row.ProductName].filter(function (p) { return p; }).join(' · ');
            return '<div class="vas246-row" data-cid="' + Number(row.ContractId) + '">' +
                '<span class="vas246-row-main">' +
                    '<span class="vas246-avatar" style="background:' + avatarColor(row.CustomerName) + '">' + escapeHtml(initials(row.CustomerName)) + '</span>' +
                    '<span class="vas246-row-text">' +
                        '<span class="vas246-row-name" title="' + escapeHtml(row.CustomerName || '') + '">' + escapeHtml(row.CustomerName || '') + '</span>' +
                        '<span class="vas246-row-meta" title="' + escapeHtml(meta) + '">' + escapeHtml(meta) + '</span>' +
                    '</span>' +
                '</span>' +
                '<span class="vas246-row-val vas246-col-r"' + titleAttr(row.UnbilledAmt, row.CurrencyIso, row.CurrencyPrecision) + '>' + escapeHtml(formatMoney(row.UnbilledAmt, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision)) + '</span>' +
                '<span class="vas246-row-ends vas246-col-r" data-msgkey="' + (Number(row.DaysToEnd || 0) < 0 ? 'VAS_246_DaysAgoSuffix' : 'VAS_246_DaysSuffix') + '">' + escapeHtml(Number(row.DaysToEnd || 0) < 0 ? formatCount(-row.DaysToEnd) + label('VAS_246_DaysAgoSuffix', 'd ago') : formatCount(row.DaysToEnd) + label('VAS_246_DaysSuffix', 'd')) + '</span>' +
                // no renewal type -> empty cell (keeps the column), never an "auto" badge
                (row.RenewalType
                    ? '<span class="vas246-renewal ' + (isManualRenewal(row.RenewalTypeCode) ? 'vas246-renewal-manual' : 'vas246-renewal-auto') + '"><span class="vas246-dot"></span>' + escapeHtml(row.RenewalType) + '</span>'
                    : '<span></span>') +
                '<span class="vas246-col-r"><span class="vas246-status ' + rowLifecycleClass(row.DaysToEnd) + '" data-msgkey="' + rowLifecycleKey(row.DaysToEnd) + '">' + escapeHtml(rowLifecycleStatus(row.DaysToEnd)) + '</span></span>' +
            '</div>';
        }

        function renderList(rows) {
            if (!rows.length) {
                $listBody.html('<div class="vas246-state" data-msgkey="VAS_246_NoContracts">' + escapeHtml(label('VAS_246_NoContracts', 'No contracts.')) + '</div>');
                $listPager.empty();
                return;
            }

            $listBody.html(rows.map(rowHtml).join(''));

            var start = listOffset + 1, end = listOffset + rows.length;
            var pages = Math.max(1, Math.ceil(listTotal / LIST_PAGE));
            var current = Math.floor(listOffset / LIST_PAGE);
            var rangeText = label('VAS_246_PagerRange', '{0}–{1} of {2}')
                .replace('{0}', formatCount(start)).replace('{1}', formatCount(end)).replace('{2}', formatCount(listTotal));

            $listPager.html(
                '<span class="vas246-pglabel" data-msgkey="VAS_246_PagerRange">' + escapeHtml(rangeText) + '</span>' +
                '<span class="vas246-pgctl">' +
                    '<button type="button" class="vas246-pgbtn" data-dir="prev" aria-label="' + escapeHtml(label('VAS_246_PrevPage', 'Previous page')) + '" data-msgkey="VAS_246_PrevPage" ' + (current <= 0 ? 'disabled' : '') + '>' + icon('chevL') + '</button>' +
                    '<button type="button" class="vas246-pgbtn" data-dir="next" aria-label="' + escapeHtml(label('VAS_246_NextPage', 'Next page')) + '" data-msgkey="VAS_246_NextPage" ' + (current >= pages - 1 ? 'disabled' : '') + '>' + icon('chev') + '</button>' +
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

        // "Open in browser": zooms to the Service Contract window filtered down
        // to exactly this KPI's live-and-unbilled population, fetched as a plain
        // Contract_ID list (GetUnbilledContractIds) rather than reconstructed as
        // a raw CR_SERVICECONTRACT_V-joined where fragment client-side (see the
        // file-header Scope note for why).
        function openInBrowser() {
            closeList();
            try {
                if ($self.windowNo >= 0) {
                    var fire = function (whereClause) {
                        $self.widgetFirevalueChanged({
                            "TabWhereClause": whereClause || "",
                            "TabLayout": "N",
                            "TabIndex": "0",
                            "ActionName": hostWindowName() || CONTRACT_WINDOW_NAME,
                            "ActionType": "W"
                        });
                    };
                    $.ajax({
                        url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetUnbilledContractIds',
                        type: 'GET', dataType: 'json', cache: false,
                        success: function (response) {
                            var parsed = parseResponse(response);
                            var ids = (parsed && parsed.Ids) || [];
                            fire(ids.length ? (ZOOM_TABLE + '.' + ZOOM_TABLE + '_ID IN (' + ids.join(',') + ')') : '');
                        },
                        error: function () { fire(''); }
                    });
                } else if (window.VAS && VAS.ZoomUtil) {
                    VAS.ZoomUtil.zoomToRecord(ZOOM_TABLE + '_ID', 0, zoomWindowId, null, null);
                }
            } catch (e) { /* best-effort */ }
        }

        /* ---------- Contract detail modal (VAS_241 endpoints, reused) ---------- */

        function createDetailDialog() {
            $detail = $(
                '<div class="vas246-modal" role="dialog" aria-modal="true" aria-hidden="true">' +
                    '<div class="vas246-scrim"></div>' +
                    '<section class="vas246-panel">' +
                        '<header class="vas246-mhead">' +
                            '<h2 class="vas246-mtitle" data-msgkey="VAS_246_ContractTitle">' + escapeHtml(label('VAS_246_ContractTitle', 'Service Contract')) + '</h2>' +
                            '<span class="vas246-mhead-meta"></span>' +
                            '<button type="button" class="vas246-mclose" data-detail-close aria-label="' + escapeHtml(label('VAS_246_Close', 'Close')) + '" data-msgkey="VAS_246_Close">' + icon('close') + '</button>' +
                        '</header>' +
                        '<div class="vas246-mbody"></div>' +
                        '<div class="vas246-mmsg" role="status"></div>' +
                        '<footer class="vas246-mfoot">' +
                            '<button type="button" class="vas246-btn vas246-btn-ghost" data-detail-invoice data-msgkey="VAS_246_GenerateInvoice">' + icon('invoice') + escapeHtml(label('VAS_246_GenerateInvoice', 'Generate invoice')) + '</button>' +
                            '<button type="button" class="vas246-btn vas246-btn-ghost" data-detail-renew data-msgkey="VAS_246_Renew">' + icon('refresh') + escapeHtml(label('VAS_246_Renew', 'Renew')) + '</button>' +
                            '<button type="button" class="vas246-btn vas246-btn-primary" data-detail-open data-msgkey="VAS_246_OpenRecord">' + icon('open') + escapeHtml(label('VAS_246_OpenRecord', 'Open record')) + '</button>' +
                        '</footer>' +
                    '</section>' +
                '</div>'
            );
            $('body').append($detail);
            $detailMsg = $detail.find('.vas246-mmsg');
            $detail.on('click', '[data-detail-close]', closeDetail);
            $detail.on('click', '[data-detail-open]', function () { zoomToContract(Number($detail.attr('data-cid'))); });
            $detail.on('click', '[data-detail-renew]', function () { runContractAction('RenewContract', label('VAS_246_ConfirmRenew', 'Run RenewContract for this contract now?'), 'VAS_246_ConfirmRenew'); });
            $detail.on('click', '[data-detail-invoice]', function () { runContractAction('GenerateInvoice', label('VAS_246_ConfirmGenerateInvoice', 'Generate invoices for the overdue billing periods now?'), 'VAS_246_ConfirmGenerateInvoice'); });
        }

        /* ---------- Confirm dialog (app-styled - replaces the native window.confirm()) ---------- */

        function createConfirmDialog() {
            $confirm = $(
                '<div class="vas246-confirm-overlay" role="alertdialog" aria-modal="true" aria-hidden="true">' +
                    '<div class="vas246-confirm-scrim" data-confirm-cancel></div>' +
                    '<div class="vas246-confirm-box">' +
                        '<p class="vas246-confirm-msg"></p>' +
                        '<div class="vas246-confirm-actions">' +
                            '<button type="button" class="vas246-btn vas246-btn-ghost" data-confirm-cancel data-msgkey="VAS_246_Cancel">' + escapeHtml(label('VAS_246_Cancel', 'Cancel')) + '</button>' +
                            '<button type="button" class="vas246-btn vas246-btn-primary" data-confirm-ok data-msgkey="VAS_246_Ok">' + escapeHtml(label('VAS_246_Ok', 'OK')) + '</button>' +
                        '</div>' +
                    '</div>' +
                '</div>'
            );
            $('body').append($confirm);
            $confirmMsg = $confirm.find('.vas246-confirm-msg');
            $confirm.on('click', '[data-confirm-cancel]', closeConfirm);
            $confirm.on('click', '[data-confirm-ok]', function () {
                var callback = confirmCallback;
                closeConfirm();
                if (typeof callback === 'function') { callback(); }
            });
        }

        function showConfirm(message, onConfirm, msgKey) {
            confirmCallback = onConfirm;
            $confirmMsg.text(message).attr('data-msgkey', msgKey || null);
            $confirm.addClass('is-open').attr('aria-hidden', 'false');
        }

        function closeConfirm() {
            confirmCallback = null;
            $confirm.removeClass('is-open').attr('aria-hidden', 'true');
        }

        function statHtml(labelKey, fallback, value, valueTitle, valueKey) {
            return '<div class="vas246-stat">' +
                '<span class="vas246-slabel" data-msgkey="' + labelKey + '">' + escapeHtml(label(labelKey, fallback)) + '</span>' +
                '<span class="vas246-sval"' + msgKeyAttr(valueKey) + (valueTitle ? ' title="' + escapeHtml(valueTitle) + '"' : '') + '>' + escapeHtml(value == null ? '' : String(value)) + '</span>' +
            '</div>';
        }

        function showDetailMessage(message, isError, msgKey) {
            if (!message) { $detailMsg.removeClass('is-error is-open').empty().removeAttr('data-msgkey'); return; }
            $detailMsg.text(message).toggleClass('is-error', !!isError).addClass('is-open').attr('data-msgkey', msgKey || null);
        }

        function setDetailBusy(busy) {
            detailBusy = busy;
            $detail.find('[data-detail-renew], [data-detail-invoice]').prop('disabled', busy);
        }

        function openDetail(contractId) {
            if (!contractId) { return; }
            $detail.attr('data-cid', contractId);
            $detailBody = $detail.find('.vas246-mbody');
            $detail.find('.vas246-mhead-meta').empty().removeAttr('data-msgkey');
            $detail.find('[data-detail-renew], [data-detail-invoice]').hide();
            $detailBody.html('<div class="vas246-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            showDetailMessage('');
            $detail.addClass('is-open').attr('aria-hidden', 'false');
            $('body').addClass('vas246-modal-open');

            $.ajax({
                url: VIS.Application.contextUrl + DETAIL_ENDPOINT + 'GetContract',
                type: 'GET', dataType: 'json', cache: false,
                data: { id: contractId },
                success: function (response) {
                    var parsed = parseResponse(response);
                    var row = parsed && parsed.Contract;
                    if (parsed && parsed.WindowId) { zoomWindowId = Number(parsed.WindowId) || ZOOM_WINDOW_ID; }
                    if (!row || !row.ContractId) {
                        $detailBody.html('<div class="vas246-state" data-msgkey="VAS_246_DetailLoadError">' + escapeHtml(label('VAS_246_DetailLoadError', "Couldn't load this contract.")) + '</div>');
                        return;
                    }
                    renderDetail(row);
                },
                error: function () {
                    $detailBody.html('<div class="vas246-state" data-msgkey="VAS_246_DetailLoadError">' + escapeHtml(label('VAS_246_DetailLoadError', "Couldn't load this contract.")) + '</div>');
                }
            });
        }

        function attentionCards(row) {
            var cards = '';

            if (isManualRenewal(row.RenewalTypeCode) && !row.HasSuccessor && row.NoticeSlackDays != null && row.NoticeSlackDays <= 0) {
                var noticeTitle = row.NoticeSlackDays < 0
                    ? label('VAS_246_RenewalNoticeOverdue', 'Renewal notice overdue')
                    : label('VAS_246_RenewalNoticeDueToday', 'Renewal notice due today');
                var noticeDescParts = [label('VAS_246_ManualRenewal', 'Manual renewal')];
                if (row.NoticeSlackDays < 0) {
                    noticeDescParts.push(label('VAS_246_NoticeOverdueBy', 'notice {n}d overdue').replace('{n}', formatCount(-row.NoticeSlackDays)));
                }
                noticeDescParts.push(label('VAS_246_EndsPrefix', 'ends') + ' ' + endsText(row.DaysToEnd));
                cards += '<div class="vas246-attn-card">' +
                    '<span class="vas246-attn-ic vas246-attn-ic-danger">' + icon('warning') + '</span>' +
                    '<span class="vas246-attn-main">' +
                        '<span class="vas246-attn-title2"' + msgKeyAttr(row.NoticeSlackDays < 0 ? 'VAS_246_RenewalNoticeOverdue' : 'VAS_246_RenewalNoticeDueToday') + '>' + escapeHtml(noticeTitle) + '</span>' +
                        '<span class="vas246-attn-desc"' + msgKeyAttr('VAS_246_ManualRenewal', row.NoticeSlackDays < 0 ? 'VAS_246_NoticeOverdueBy' : null, 'VAS_246_EndsPrefix', endsKey(row.DaysToEnd)) + '>' + escapeHtml(noticeDescParts.join(' · ')) + '</span>' +
                    '</span>' +
                '</div>';
            }

            if (Number(row.OverdueDays || 0) > 0) {
                var overdueDesc = escapeHtml(label('VAS_246_NextPeriodOverdue', 'Next period {n}d overdue').replace('{n}', formatCount(row.OverdueDays)) + ' · ') + moneyHtml(row.OverdueAmount, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision) +
                    escapeHtml(' · ') + moneyHtml(row.Unbilled, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision) + escapeHtml(' ' + label('VAS_246_UnbilledTotal', 'unbilled total'));
                cards += '<div class="vas246-attn-card">' +
                    '<span class="vas246-attn-ic">' + icon('invoice') + '</span>' +
                    '<span class="vas246-attn-main">' +
                        '<span class="vas246-attn-title2" data-msgkey="VAS_246_BillingOverdue">' + escapeHtml(label('VAS_246_BillingOverdue', 'Billing overdue')) + '</span>' +
                        '<span class="vas246-attn-desc" data-msgkey="VAS_246_NextPeriodOverdue, VAS_246_UnbilledTotal">' + overdueDesc + '</span>' +
                    '</span>' +
                '</div>';
            }

            if (!cards) {
                cards = '<div class="vas246-attn-empty" data-msgkey="VAS_246_NoOpenActions">' + escapeHtml(label('VAS_246_NoOpenActions', 'No open actions — contract is healthy.')) + '</div>';
            }
            return '<div class="vas246-attn">' +
                '<div class="vas246-attn-title" data-msgkey="VAS_246_NeedsAttention">' + escapeHtml(label('VAS_246_NeedsAttention', 'What needs attention')) + '</div>' +
                cards +
            '</div>';
        }

        function scheduleHtml(row) {
            var rows = row.Schedule || [];
            if (!rows.length) { return ''; }

            var periodLabel = label('VAS_246_Period', 'Period');
            var invoicedLabel = label('VAS_246_Invoiced', 'Invoiced');
            var pendingLabel = label('VAS_246_SchedulePending', 'Pending');

            var body = rows.map(function (period) {
                var dateRange = (period.FromDate || period.ToDate) ? ' · ' + escapeHtml(formatDate(period.FromDate)) + ' – ' + escapeHtml(formatDate(period.ToDate)) : '';
                var left = periodLabel + ' ' + period.Period + (period.FrequencyName ? ' · ' + escapeHtml(period.FrequencyName) : '') + dateRange;
                var badgeClass = period.Invoiced ? 'vas246-band-ok' : 'vas246-band-warn';
                var badgeText = period.Invoiced ? invoicedLabel : pendingLabel;
                return '<div class="vas246-sched-row">' +
                    '<span class="vas246-sched-left" data-msgkey="VAS_246_Period">' + left + '</span>' +
                    '<span class="vas246-sched-right">' +
                        '<span class="vas246-sched-amt"' + titleAttr(period.Amount, row.CurrencyIso, row.CurrencyPrecision) + '>' + escapeHtml(formatMoney(period.Amount, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision)) + '</span>' +
                        '<span class="vas246-band ' + badgeClass + '" data-msgkey="' + (period.Invoiced ? 'VAS_246_Invoiced' : 'VAS_246_SchedulePending') + '">' + escapeHtml(badgeText) + '</span>' +
                    '</span>' +
                '</div>';
            }).join('');

            return '<div class="vas246-sched">' +
                '<div class="vas246-sched-title" data-msgkey="VAS_246_BillingSchedule">' + escapeHtml(label('VAS_246_BillingSchedule', 'Billing schedule')) + '</div>' +
                '<div class="vas246-sched-list">' + body + '</div>' +
            '</div>';
        }

        function renderDetail(row) {
            $detail.find('.vas246-mhead-meta').text(row.DocumentNo + ' · ' + (row.LifecycleStatus || '')).attr('data-msgkey', lifecycleKey(row.LifecycleStatusCode));
            // A draft contract cannot be renewed or invoiced yet, and only a manual-renewal
            // one can be renewed from here.
            $detail.find('[data-detail-invoice]').toggle(row.LifecycleStatusCode !== 'DRAFT');
            $detail.find('[data-detail-renew]').toggle(row.LifecycleStatusCode !== 'DRAFT' && String(row.RenewalTypeCode || '').toUpperCase() === 'M');

            var band = bandClass(row.LifecycleStatusCode);
            var subtitleParts = [row.DocumentNo, row.ProductName, row.ContactName, row.SalesRepName ? label('VAS_246_Rep', 'rep') + ' ' + row.SalesRepName : '']
                .filter(function (p) { return p; });
            var cyclesText = [row.FrequencyName, (row.Cycles != null ? formatCount(row.Cycles) + ' ' + label('VAS_246_Cycles', 'cycles') : '')]
                .filter(function (p) { return p; }).join(' · ');

            var html =
                '<div class="vas246-dtop2">' +
                    '<span class="vas246-davatar" style="background:' + avatarColor(row.CustomerName) + '">' + escapeHtml(initials(row.CustomerName)) + '</span>' +
                    '<span class="vas246-dhead-main">' +
                        '<span class="vas246-dname">' + escapeHtml(row.CustomerName || '') + '</span>' +
                        '<span class="vas246-dsub"' + msgKeyAttr(row.SalesRepName ? 'VAS_246_Rep' : null) + '>' + escapeHtml(subtitleParts.join(' · ')) + '</span>' +
                    '</span>' +
                    '<span class="vas246-dhead-right">' +
                        '<span class="vas246-band ' + band + '"' + msgKeyAttr(lifecycleKey(row.LifecycleStatusCode)) + '>' + escapeHtml(row.LifecycleStatus || '') + '</span>' +
                        (cyclesText ? '<span class="vas246-dcycles"' + msgKeyAttr(row.Cycles != null ? 'VAS_246_Cycles' : null) + '>' + escapeHtml(cyclesText) + '</span>' : '') +
                    '</span>' +
                '</div>' +
                '<div class="vas246-stats">' +
                    statHtml('VAS_246_Value', 'Contract cycle value', formatMoney(row.GrandTotal, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), fullMoney(row.GrandTotal, row.CurrencyIso, row.CurrencyPrecision)) +
                    statHtml('VAS_246_Status', 'Status', row.LifecycleStatus, '', lifecycleKey(row.LifecycleStatusCode)) +
                    statHtml('VAS_246_Type', 'Type', row.ContractType) +
                    statHtml('VAS_246_Renewal', 'Renewal', row.RenewalType) +
                    statHtml('VAS_246_Ends', 'Ends', endsText(row.DaysToEnd), '', endsKey(row.DaysToEnd)) +
                    statHtml('VAS_246_NoticeDays', 'Notice days', row.NoticeDays != null ? formatCount(row.NoticeDays) : '') +
                    statHtml('VAS_246_Billed', 'Billed amount', formatMoney(row.Billed, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), fullMoney(row.Billed, row.CurrencyIso, row.CurrencyPrecision)) +
                    statHtml('VAS_246_Unbilled', 'Unbilled amount', formatMoney(row.Unbilled, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), fullMoney(row.Unbilled, row.CurrencyIso, row.CurrencyPrecision)) +
                '</div>' +
                attentionCards(row) +
                scheduleHtml(row);

            $detailBody.html(html);
        }

        // Renew / Generate invoice through the framework's process flow (parameter
        // dialog included). The detail is re-fetched when the process succeeds.
        function runContractAction(buttonColumn, confirmMessage, confirmKey) {
            if (detailBusy) { return; }
            var contractId = Number($detail.attr('data-cid'));
            if (!contractId) { return; }

            var failedText = label('VAS_246_ActionFailed', 'The action failed.');

            VAS.ContractProcessRunner.run({
                buttonColumn: buttonColumn,
                contractId: contractId,
                windowNo: $self.windowNo,
                failedText: failedText,
                confirm: function (proceed) { showConfirm(confirmMessage, proceed, confirmKey); },
                setBusy: function (busy) {
                    setDetailBusy(busy);
                    showDetailMessage(busy ? label('VAS_246_Working', 'Working…') : '', false, busy ? 'VAS_246_Working' : null);
                },
                onDone: function (success, message) {
                    showDetailMessage(message || '', !success, resultMsgKey(message, failedText));
                    if (success) { openDetail(contractId); }
                }
            });
        }

        function closeDetail() {
            $detail.removeClass('is-open').attr('aria-hidden', 'true');
            if (!($list && $list.hasClass('is-open'))) { $('body').removeClass('vas246-modal-open'); }
        }

        function hostWindowName() {
            try {
                var listener = $self.listener;
                for (var i = 0; i < 6 && listener; i++) {
                    if (listener.apanel && listener.apanel.gridWindow && listener.apanel.gridWindow.getName) { return listener.apanel.gridWindow.getName(); }
                    if (listener.gridWindow && listener.gridWindow.getName) { return listener.gridWindow.getName(); }
                    listener = listener.listener;
                }
            } catch (e) { /* best-effort */ }
            return '';
        }

        function zoomToContract(contractId) {
            if (!contractId) { return; }
            closeDetail();
            closeList();
            try {
                if ($self.windowNo >= 0) {
                    $self.widgetFirevalueChanged({
                        "TabWhereClause": "C_Contract.C_Contract_ID=" + Number(contractId),
                        "TabLayout": "Y", "TabIndex": "0",
                        "ActionName": hostWindowName() || CONTRACT_WINDOW_NAME,
                        "ActionType": "W"
                    });
                } else if (window.VAS && VAS.ZoomUtil) {
                    VAS.ZoomUtil.zoomToRecord(ZOOM_TABLE + '_ID', Number(contractId), zoomWindowId, null, null);
                }
            } catch (e) { /* best-effort */ }
        }

        this.Initalize = function () {
            loadMessages();
            createWidget();
            createListDialog();
            createDetailDialog();
            createConfirmDialog();
            loadSummary();
        };

        this.refreshWidget = function () { loadSummary(); };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            $(document).off('keydown.MPCvas246');
            if ($list) { $list.remove(); $list = null; }
            if ($detail) { $detail.remove(); $detail = null; }
            if ($confirm) { $confirm.remove(); $confirm = null; }
            $('body').removeClass('vas246-modal-open');
            $root.remove();
        };
    };

    VAS.VAS_246_UnbilledRevenueWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_246_UnbilledRevenueWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_246_UnbilledRevenueWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_246_UnbilledRevenueWidget.prototype.widgetSizeChange = function (height, width) { };

    VAS.VAS_246_UnbilledRevenueWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_246_UnbilledRevenueWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
        this.frame = null;
    };

})(VAS, jQuery);
