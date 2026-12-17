/**
 * VAS_245 Renewal Action Needed KPI Widget (Service Contracts dashboard)
 * Purpose - 2x1 CLICKABLE, danger-tinted KPI tile: the COUNT of manual-renewal
 *           contracts whose notice window is already open with no successor
 *           yet (act now or lose the renewal), with the sub-count already past
 *           the notice date as the sub-line and an informational "act" tag.
 *           Clicking opens the paged (@7, most-overdue-notice first) "Renewal
 *           action needed" drill list; a row opens the shared contract detail
 *           modal (reusing VAS_241_ContractSearchWidget's GetContract /
 *           GetContractProcess endpoints, the same cross-widget
 *           endpoint-reuse pattern VAS_120 set with VAS_126 and VAS_244 already
 *           reused too), whose "Renew" runs the real RenewContract process and
 *           "Open record" zooms to the Service Contract window.
 * Design  - service-contracts-dashboard.html was not attached with this build
 *           request - only the three reference screenshots (tile, drill list,
 *           contract detail) were. Layout below follows those screenshots
 *           pixel-for-pixel; re-verify against the real mock file if it becomes
 *           available. The detail-modal screenshot showed a "Renewal notice
 *           overdue" attention card not yet present in the shared VAS_241
 *           detail modal at the time this widget was built - since that card is
 *           central to THIS widget's own purpose, it was added to the shared
 *           VAS_241 endpoint/markup (and to VAS_244's own copy) rather than
 *           just to this widget, so every widget reusing that modal agrees.
 * Scope   - "Open in browser" (drill-list footer) opens the Service Contract
 *           window directly, no record/filter, matching the same scope
 *           decision VAS_244 already documented: this codebase's own VAS_140
 *           widget shows that inlining relative date arithmetic into a raw
 *           where-clause breaks across Postgres/Oracle, and neither companion
 *           .md file specifies this button's exact behaviour. 2026-09-08: when
 *           hosted (windowNo >= 0) this now goes through widgetFirevalueChanged /
 *           ActionName - the same channel "Open record" already used - instead
 *           of VAS.ZoomUtil's hardcoded AD_Window_ID 1000248, which turned out
 *           to resolve to a different window (Lead) on the real install;
 *           ActionName resolves by NAME through the host window framework, so
 *           it isn't exposed to that mismatch (matching VAS_126's
 *           openInBrowser precedent).
 *
 * Backend - VAS_245_RenewalActionWidget/GetRenewalActionSummary   (GET -> RenewalActionCount, NoticeOverdueCount)
 *           VAS_245_RenewalActionWidget/GetRenewalActionContracts (GET offset -> rows[≤7] + total)
 *           VAS_241_ContractSearchWidget/GetContract               (GET id -> contract detail + windowId) [reused]
 *           VAS_241_ContractSearchWidget/GetContractProcess   (GET id,buttonColumn -> process id; run by VAS.ContractProcessRunner)
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  #  | Current Text                          | Message Key
 * ----+---------------------------------------+--------------------------------
 *  1  | Renewal Action Needed                 | VAS_245_Title
 *  2  | notice overdue · click                | VAS_245_NoticeOverdue
 *  3  | act                                   | VAS_245_ActTag
 *  4  | Couldn't load                         | VAS_245_LoadError
 *  5  | Renewal Action Needed (list title)    | VAS_245_ListTitle
 *  6  | contracts                             | VAS_245_ContractsCount
 *  7  | Contract                              | VAS_245_ColContract
 *  8  | Value                                 | VAS_245_ColValue
 *  9  | Ends                                  | VAS_245_ColEnds
 * 10  | Renewal                                | VAS_245_ColRenewal
 * 11  | Status                                | VAS_245_ColStatus
 * 12  | Expiring                              | VAS_245_StatusExpiring
 * 13  | of                                    | VAS_245_Of
 * 14  | Previous page                         | VAS_245_PrevPage
 * 15  | Next page                             | VAS_245_NextPage
 * 16  | No contracts.                         | VAS_245_NoContracts
 * 17  | Unable to load contracts.             | VAS_245_UnableToLoad
 * 18  | Close                                 | VAS_245_Close
 * 19  | Open in browser                       | VAS_245_OpenInBrowser
 * 20  | Service Contract                      | VAS_245_ContractTitle
 * 21  | Open record                           | VAS_245_OpenRecord
 * 22  | rep                                   | VAS_245_Rep
 * 23  | cycles                                | VAS_245_Cycles
 * 24  | Contract cycle value                  | VAS_245_Value
 * 25  | Status                                | VAS_245_Status
 * 26  | Type                                  | VAS_245_Type
 * 27  | Renewal                               | VAS_245_Renewal
 * 28  | Ends                                  | VAS_245_Ends
 * 29  | in {n}d                               | VAS_245_EndsIn
 * 30  | Ended {n}d ago                        | VAS_245_EndedAgo
 * 31  | Notice days                           | VAS_245_NoticeDays
 * 32  | Billed amount                         | VAS_245_Billed
 * 33  | Unbilled amount                       | VAS_245_Unbilled
 * 34  | What needs attention                  | VAS_245_NeedsAttention
 * 35  | Renewal notice overdue                | VAS_245_RenewalNoticeOverdue
 * 36  | Renewal notice due today              | VAS_245_RenewalNoticeDueToday
 * 37  | Manual renewal                        | VAS_245_ManualRenewal
 * 38  | notice {n}d overdue                   | VAS_245_NoticeOverdueBy
 * 39  | ends                                  | VAS_245_EndsPrefix
 * 40  | Billing overdue                       | VAS_245_BillingOverdue
 * 41  | Next period {n}d overdue              | VAS_245_NextPeriodOverdue
 * 42  | unbilled total                        | VAS_245_UnbilledTotal
 * 43  | open tickets for this customer        | VAS_245_OpenTickets
 * 44  | Billing schedule                      | VAS_245_BillingSchedule
 * 45  | Period                                | VAS_245_Period
 * 46  | Invoiced                              | VAS_245_Invoiced
 * 47  | Unbilled                              | VAS_245_ScheduleUnbilled
 * 48  | Generate invoice                      | VAS_245_GenerateInvoice
 * 49  | Renew                                 | VAS_245_Renew
 * 50  | Run RenewContract for this contract now? | VAS_245_ConfirmRenew
 * 51  | Generate invoices for the overdue billing periods now? | VAS_245_ConfirmGenerateInvoice
 * 52  | Working…                              | VAS_245_Working
 * 53  | The action failed.                    | VAS_245_ActionFailed
 * 54  | Couldn't load this contract.          | VAS_245_DetailLoadError
 * 55  | d (days-to-end suffix)                | VAS_245_DaysSuffix
 * 55a | d ago (past days-to-end suffix)       | VAS_245_DaysAgoSuffix
 * 56  | {0}–{1} of {2}                        | VAS_245_PagerRange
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
    var SELF_ENDPOINT = 'VAS_245_RenewalActionWidget/';

    var LIST_PAGE = 7;

    // Message cache shared by the module-level helpers below (endsText,
    // rowLifecycleStatus ...) as well as the widget instance; filled by
    // loadMessages().
    var translatedTexts = null;

    // Batch-translates every message key this widget uses in a single call.
    function loadMessages() {
        var elements = [
            'VAS_245_Title',
            'VAS_245_NoticeOverdue',
            'VAS_245_ActTag',
            'VAS_245_LoadError',
            'VAS_245_ListTitle',
            'VAS_245_ContractsCount',
            'VAS_245_ColContract',
            'VAS_245_ColValue',
            'VAS_245_ColEnds',
            'VAS_245_ColRenewal',
            'VAS_245_ColStatus',
            'VAS_245_StatusExpiring',
            'VAS_245_StatusEnded',
            'VAS_245_StatusActive',
            'VAS_245_Of',
            'VAS_245_PrevPage',
            'VAS_245_NextPage',
            'VAS_245_NoContracts',
            'VAS_245_UnableToLoad',
            'VAS_245_Close',
            'VAS_245_OpenInBrowser',
            'VAS_245_ContractTitle',
            'VAS_245_OpenRecord',
            'VAS_245_Rep',
            'VAS_245_Cycles',
            'VAS_245_Value',
            'VAS_245_Status',
            'VAS_245_Type',
            'VAS_245_Renewal',
            'VAS_245_Ends',
            'VAS_245_EndsIn',
            'VAS_245_EndedAgo',
            'VAS_245_NoticeDays',
            'VAS_245_Billed',
            'VAS_245_Unbilled',
            'VAS_245_NeedsAttention',
            'VAS_245_RenewalNoticeOverdue',
            'VAS_245_RenewalNoticeDueToday',
            'VAS_245_ManualRenewal',
            'VAS_245_NoticeOverdueBy',
            'VAS_245_EndsPrefix',
            'VAS_245_NoOpenActions',
            'VAS_245_BillingOverdue',
            'VAS_245_NextPeriodOverdue',
            'VAS_245_UnbilledTotal',
            'VAS_245_OpenTickets',
            'VAS_245_BillingSchedule',
            'VAS_245_Period',
            'VAS_245_Invoiced',
            'VAS_245_SchedulePending',
            'VAS_245_ScheduleUnbilled',
            'VAS_245_GenerateInvoice',
            'VAS_245_Renew',
            'VAS_245_ConfirmRenew',
            'VAS_245_ConfirmGenerateInvoice',
            'VAS_245_Working',
            'VAS_245_ActionFailed',
            'VAS_245_DetailLoadError',
            'VAS_245_DaysSuffix',
            'VAS_245_DaysAgoSuffix',
            'VAS_245_Cancel',
            'VAS_245_Ok',
            'VAS_245_PagerRange',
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
        if (message === failedText) { return 'VAS_245_ActionFailed'; }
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
        if (d < 0) { return label('VAS_245_EndedAgo', 'Ended {n}d ago').replace('{n}', formatCount(-d)); }
        return label('VAS_245_EndsIn', 'in {n}d').replace('{n}', formatCount(d));
    }
    function endsKey(days) { return Number(days || 0) < 0 ? 'VAS_245_EndedAgo' : 'VAS_245_EndsIn'; }

    function isManualRenewal(code) {
        var c = String(code || '').toUpperCase();
        return c === 'M' || c === 'MNL';
    }

    // 2026-09-08: the predicate no longer restricts to manual renewals (the
    // RenewalType='M' filter was dropped), so rows can now be Auto or Manual -
    // the badge colour must be resolved per row, not assumed.
    function renewalClass(code) {
        var c = String(code || '').toUpperCase();
        if (c === 'A' || c === 'ATC') { return 'vas245-renewal-auto'; }
        if (c === 'M' || c === 'MNL') { return 'vas245-renewal-manual'; }
        return 'vas245-renewal-neutral';
    }

    // Server-computed LIFECYCLE status code (ACTIVE/EXPIRING/ENDED/CANCELLED/
    // VOIDED/REVERSED/DRAFT) from VAS_241's GetContract - NOT the raw DocStatus.
    function bandClass(lifecycleStatusCode) {
        var code = String(lifecycleStatusCode || '').toUpperCase();
        if (code === 'ACTIVE') { return 'vas245-band-ok'; }
        if (code === 'EXPIRING') { return 'vas245-band-warn'; }
        if (code === 'CANCELLED' || code === 'VOIDED' || code === 'REVERSED' || code === 'ENDED') { return 'vas245-band-danger'; }
        return 'vas245-band-info';
    }

    // The renewal-action predicate only guarantees daysToEnd <= CancelBeforeDays,
    // not <= 90 - so unlike VAS_244's own list (always within 90 days by
    // definition), this widget's rows need their own lifecycle read from
    // daysToEnd (every row here is already known live, so no DocStatus/IsCancel
    // is needed - just the same ≤90-day threshold VAS_244 uses).
    function rowLifecycleStatus(daysToEnd) {
        var d = Number(daysToEnd || 0);
        if (d < 0) { return label('VAS_245_StatusEnded', 'Ended'); }
        if (d <= 90) { return label('VAS_245_StatusExpiring', 'Expiring'); }
        return label('VAS_245_StatusActive', 'Active');
    }
    function rowLifecycleKey(daysToEnd) {
        var d = Number(daysToEnd || 0);
        if (d < 0) { return 'VAS_245_StatusEnded'; }
        return d <= 90 ? 'VAS_245_StatusExpiring' : 'VAS_245_StatusActive';
    }
    function rowLifecycleClass(daysToEnd) {
        var d = Number(daysToEnd || 0);
        if (d < 0) { return 'vas245-band-danger'; }
        if (d <= 90) { return 'vas245-band-warn'; }
        return 'vas245-band-ok';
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
    // .vas245-root's own clamp() font-size formulas) from the actual dashboard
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

    VAS.VAS_245_RenewalActionWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas245-root">');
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
                '<button type="button" class="vas245-card">' +
                    '<span class="vas245-label" data-msgkey="VAS_245_Title">' + escapeHtml(label('VAS_245_Title', 'Renewal Action Needed')) + ' ' + icon('arrow') + '</span>' +
                    '<span class="vas245-valwrap">' +
                        '<span class="vas245-value vas245-skel-value">&nbsp;</span>' +
                        '<span class="vas245-foot">' +
                            '<span class="vas245-sub vas245-skel-sub">&nbsp;</span>' +
                            '<span class="vas245-tag" data-msgkey="VAS_245_ActTag">' + escapeHtml(label('VAS_245_ActTag', 'act')) + '</span>' +
                        '</span>' +
                    '</span>' +
                '</button>'
            );
            $value = $card.find('.vas245-value');
            $sub = $card.find('.vas245-sub');
            $card.on('click', function () { openList(); });
            $root.append($card);
        }

        function renderLoading() {
            $value.addClass('vas245-skel-value').text(' ');
            $sub.addClass('vas245-skel-sub').text(' ').removeAttr('data-msgkey');
            $card.removeClass('is-error');
        }

        function renderError() {
            $value.removeClass('vas245-skel-value').text('—');
            $sub.removeClass('vas245-skel-sub').text(label('VAS_245_LoadError', "Couldn't load")).attr('data-msgkey', 'VAS_245_LoadError');
            $card.addClass('is-error');
        }

        function renderSummary(data) {
            $card.removeClass('is-error');
            $value.removeClass('vas245-skel-value').text(formatCount(data.RenewalActionCount));
            $sub.removeClass('vas245-skel-sub').text(
                formatCount(data.NoticeOverdueCount) + ' ' + label('VAS_245_NoticeOverdue', 'notice overdue · click')).attr('data-msgkey', 'VAS_245_NoticeOverdue');
        }

        function loadSummary() {
            renderLoading();
            $.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetRenewalActionSummary',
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
                '<div class="vas245-dialog" role="dialog" aria-modal="true" aria-hidden="true">' +
                    '<div class="vas245-scrim"></div>' +
                    '<section class="vas245-panel">' +
                        '<header class="vas245-phead">' +
                            '<h2 class="vas245-ptitle" data-msgkey="VAS_245_ListTitle">' + escapeHtml(label('VAS_245_ListTitle', 'Renewal Action Needed')) + '</h2>' +
                            '<span class="vas245-pcount"></span>' +
                            '<button type="button" class="vas245-close" data-list-close aria-label="' + escapeHtml(label('VAS_245_Close', 'Close')) + '" data-msgkey="VAS_245_Close">' + icon('close') + '</button>' +
                        '</header>' +
                        '<div class="vas245-colhead">' +
                            '<span data-msgkey="VAS_245_ColContract">' + escapeHtml(label('VAS_245_ColContract', 'Contract')) + '</span>' +
                            '<span class="vas245-col-r" data-msgkey="VAS_245_ColValue">' + escapeHtml(label('VAS_245_ColValue', 'Value')) + '</span>' +
                            '<span class="vas245-col-r" data-msgkey="VAS_245_ColEnds">' + escapeHtml(label('VAS_245_ColEnds', 'Ends')) + '</span>' +
                            '<span data-msgkey="VAS_245_ColRenewal">' + escapeHtml(label('VAS_245_ColRenewal', 'Renewal')) + '</span>' +
                            '<span class="vas245-col-r" data-msgkey="VAS_245_ColStatus">' + escapeHtml(label('VAS_245_ColStatus', 'Status')) + '</span>' +
                        '</div>' +
                        '<div class="vas245-pbody"></div>' +
                        '<footer class="vas245-pfoot">' +
                            '<div class="vas245-pager"></div>' +
                            '<div class="vas245-pfoot-actions">' +
                                '<button type="button" class="vas245-btn vas245-btn-ghost" data-list-close data-msgkey="VAS_245_Close">' + escapeHtml(label('VAS_245_Close', 'Close')) + '</button>' +
                                '<button type="button" class="vas245-btn vas245-btn-primary" data-open-browser data-msgkey="VAS_245_OpenInBrowser">' + icon('open') + escapeHtml(label('VAS_245_OpenInBrowser', 'Open in browser')) + '</button>' +
                            '</div>' +
                        '</footer>' +
                    '</section>' +
                '</div>'
            );
            $('body').append($list);
            $listBody = $list.find('.vas245-pbody');
            $listPager = $list.find('.vas245-pager');
            $listCount = $list.find('.vas245-pcount');
            $list.on('click', '[data-list-close]', closeList);
            $list.on('click', '[data-open-browser]', function () { openInBrowser(); });
            $list.on('click', '.vas245-row', function () { openDetail(Number($(this).attr('data-cid'))); });
            $list.on('click', '.vas245-pgbtn', function () { turnPage($(this).attr('data-dir')); });
            $(document).on('keydown.MPCvas245', function (event) {
                if (event.key !== 'Escape') { return; }
                if ($confirm && $confirm.hasClass('is-open')) { closeConfirm(); }
            });
        }

        function openList() {
            listOffset = 0;
            $list.addClass('is-open').attr('aria-hidden', 'false');
            $('body').addClass('vas245-modal-open');
            loadList();
        }

        function closeList() {
            $list.removeClass('is-open').attr('aria-hidden', 'true');
            if (!($detail && $detail.hasClass('is-open'))) { $('body').removeClass('vas245-modal-open'); }
        }

        function loadList() {
            var seq = ++listSeq;
            $listBody.html('<div class="vas245-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            $listPager.empty();

            $.ajax({
                url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetRenewalActionContracts',
                type: 'GET', dataType: 'json', cache: false,
                data: { offset: listOffset },
                success: function (response) {
                    if (seq !== listSeq) { return; }
                    var parsed = parseResponse(response);
                    if (parsed.Error) {
                        $listBody.html('<div class="vas245-state" data-msgkey="VAS_245_UnableToLoad">' + escapeHtml(label('VAS_245_UnableToLoad', 'Unable to load contracts.')) + '</div>');
                        return;
                    }
                    listTotal = Number(parsed.Total || 0);
                    $listCount.text(formatCount(listTotal) + ' ' + label('VAS_245_ContractsCount', 'contracts')).attr('data-msgkey', 'VAS_245_ContractsCount');
                    renderList(parsed.Rows || []);
                },
                error: function () {
                    if (seq === listSeq) {
                        $listBody.html('<div class="vas245-state" data-msgkey="VAS_245_UnableToLoad">' + escapeHtml(label('VAS_245_UnableToLoad', 'Unable to load contracts.')) + '</div>');
                    }
                }
            });
        }

        function rowHtml(row) {
            var meta = [row.DocumentNo, row.ProductName].filter(function (p) { return p; }).join(' · ');
            return '<div class="vas245-row" data-cid="' + Number(row.ContractId) + '">' +
                '<span class="vas245-row-main">' +
                    '<span class="vas245-avatar" style="background:' + avatarColor(row.CustomerName) + '">' + escapeHtml(initials(row.CustomerName)) + '</span>' +
                    '<span class="vas245-row-text">' +
                        '<span class="vas245-row-name" title="' + escapeHtml(row.CustomerName || '') + '">' + escapeHtml(row.CustomerName || '') + '</span>' +
                        '<span class="vas245-row-meta" title="' + escapeHtml(meta) + '">' + escapeHtml(meta) + '</span>' +
                    '</span>' +
                '</span>' +
                '<span class="vas245-row-val vas245-col-r"' + titleAttr(row.GrandTotal, row.CurrencyIso, row.CurrencyPrecision) + '>' + escapeHtml(formatMoney(row.GrandTotal, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision)) + '</span>' +
                '<span class="vas245-row-ends vas245-col-r" data-msgkey="' + (Number(row.DaysToEnd || 0) < 0 ? 'VAS_245_DaysAgoSuffix' : 'VAS_245_DaysSuffix') + '">' + escapeHtml(Number(row.DaysToEnd || 0) < 0 ? formatCount(-row.DaysToEnd) + label('VAS_245_DaysAgoSuffix', 'd ago') : formatCount(row.DaysToEnd) + label('VAS_245_DaysSuffix', 'd')) + '</span>' +
                (row.RenewalType ? '<span class="vas245-renewal ' + renewalClass(row.RenewalTypeCode) + '"><span class="vas245-dot"></span>' + escapeHtml(row.RenewalType) + '</span>' : '<span></span>') +
                '<span class="vas245-col-r"><span class="vas245-status ' + rowLifecycleClass(row.DaysToEnd) + '" data-msgkey="' + rowLifecycleKey(row.DaysToEnd) + '">' + escapeHtml(rowLifecycleStatus(row.DaysToEnd)) + '</span></span>' +
            '</div>';
        }

        function renderList(rows) {
            if (!rows.length) {
                $listBody.html('<div class="vas245-state" data-msgkey="VAS_245_NoContracts">' + escapeHtml(label('VAS_245_NoContracts', 'No contracts.')) + '</div>');
                $listPager.empty();
                return;
            }

            $listBody.html(rows.map(rowHtml).join(''));

            var start = listOffset + 1, end = listOffset + rows.length;
            var pages = Math.max(1, Math.ceil(listTotal / LIST_PAGE));
            var current = Math.floor(listOffset / LIST_PAGE);
            var rangeText = label('VAS_245_PagerRange', '{0}–{1} of {2}')
                .replace('{0}', formatCount(start)).replace('{1}', formatCount(end)).replace('{2}', formatCount(listTotal));

            $listPager.html(
                '<span class="vas245-pglabel" data-msgkey="VAS_245_PagerRange">' + escapeHtml(rangeText) + '</span>' +
                '<span class="vas245-pgctl">' +
                    '<button type="button" class="vas245-pgbtn" data-dir="prev" aria-label="' + escapeHtml(label('VAS_245_PrevPage', 'Previous page')) + '" data-msgkey="VAS_245_PrevPage" ' + (current <= 0 ? 'disabled' : '') + '>' + icon('chevL') + '</button>' +
                    '<button type="button" class="vas245-pgbtn" data-dir="next" aria-label="' + escapeHtml(label('VAS_245_NextPage', 'Next page')) + '" data-msgkey="VAS_245_NextPage" ' + (current >= pages - 1 ? 'disabled' : '') + '>' + icon('chev') + '</button>' +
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
        // to exactly this KPI's renewal-action population, fetched as a plain
        // Contract_ID list (GetRenewalActionContractIds) rather than
        // reconstructed as a raw correlated-NOT-EXISTS where fragment client-
        // side (see the file-header Scope note for why).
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
                        url: VIS.Application.contextUrl + SELF_ENDPOINT + 'GetRenewalActionContractIds',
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
                '<div class="vas245-modal" role="dialog" aria-modal="true" aria-hidden="true">' +
                    '<div class="vas245-scrim"></div>' +
                    '<section class="vas245-panel">' +
                        '<header class="vas245-mhead">' +
                            '<h2 class="vas245-mtitle" data-msgkey="VAS_245_ContractTitle">' + escapeHtml(label('VAS_245_ContractTitle', 'Service Contract')) + '</h2>' +
                            '<span class="vas245-mhead-meta"></span>' +
                            '<button type="button" class="vas245-mclose" data-detail-close aria-label="' + escapeHtml(label('VAS_245_Close', 'Close')) + '" data-msgkey="VAS_245_Close">' + icon('close') + '</button>' +
                        '</header>' +
                        '<div class="vas245-mbody"></div>' +
                        '<div class="vas245-mmsg" role="status"></div>' +
                        '<footer class="vas245-mfoot">' +
                            '<button type="button" class="vas245-btn vas245-btn-ghost" data-detail-invoice data-msgkey="VAS_245_GenerateInvoice">' + icon('invoice') + escapeHtml(label('VAS_245_GenerateInvoice', 'Generate invoice')) + '</button>' +
                            '<button type="button" class="vas245-btn vas245-btn-ghost" data-detail-renew data-msgkey="VAS_245_Renew">' + icon('refresh') + escapeHtml(label('VAS_245_Renew', 'Renew')) + '</button>' +
                            '<button type="button" class="vas245-btn vas245-btn-primary" data-detail-open data-msgkey="VAS_245_OpenRecord">' + icon('open') + escapeHtml(label('VAS_245_OpenRecord', 'Open record')) + '</button>' +
                        '</footer>' +
                    '</section>' +
                '</div>'
            );
            $('body').append($detail);
            $detailMsg = $detail.find('.vas245-mmsg');
            $detail.on('click', '[data-detail-close]', closeDetail);
            $detail.on('click', '[data-detail-open]', function () { zoomToContract(Number($detail.attr('data-cid'))); });
            $detail.on('click', '[data-detail-renew]', function () { runContractAction('RenewContract', label('VAS_245_ConfirmRenew', 'Run RenewContract for this contract now?'), 'VAS_245_ConfirmRenew'); });
            $detail.on('click', '[data-detail-invoice]', function () { runContractAction('GenerateInvoice', label('VAS_245_ConfirmGenerateInvoice', 'Generate invoices for the overdue billing periods now?'), 'VAS_245_ConfirmGenerateInvoice'); });
        }

        /* ---------- Confirm dialog (app-styled - replaces the native window.confirm()) ---------- */

        function createConfirmDialog() {
            $confirm = $(
                '<div class="vas245-confirm-overlay" role="alertdialog" aria-modal="true" aria-hidden="true">' +
                    '<div class="vas245-confirm-scrim" data-confirm-cancel></div>' +
                    '<div class="vas245-confirm-box">' +
                        '<p class="vas245-confirm-msg"></p>' +
                        '<div class="vas245-confirm-actions">' +
                            '<button type="button" class="vas245-btn vas245-btn-ghost" data-confirm-cancel data-msgkey="VAS_245_Cancel">' + escapeHtml(label('VAS_245_Cancel', 'Cancel')) + '</button>' +
                            '<button type="button" class="vas245-btn vas245-btn-primary" data-confirm-ok data-msgkey="VAS_245_Ok">' + escapeHtml(label('VAS_245_Ok', 'OK')) + '</button>' +
                        '</div>' +
                    '</div>' +
                '</div>'
            );
            $('body').append($confirm);
            $confirmMsg = $confirm.find('.vas245-confirm-msg');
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
            return '<div class="vas245-stat">' +
                '<span class="vas245-slabel" data-msgkey="' + labelKey + '">' + escapeHtml(label(labelKey, fallback)) + '</span>' +
                '<span class="vas245-sval"' + msgKeyAttr(valueKey) + (valueTitle ? ' title="' + escapeHtml(valueTitle) + '"' : '') + '>' + escapeHtml(value == null ? '' : String(value)) + '</span>' +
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
            $detailBody = $detail.find('.vas245-mbody');
            $detail.find('.vas245-mhead-meta').empty().removeAttr('data-msgkey');
            $detail.find('[data-detail-renew], [data-detail-invoice]').hide();
            $detailBody.html('<div class="vas245-state" data-msgkey="Loading">' + escapeHtml(label('Loading', 'Loading…')) + '</div>');
            showDetailMessage('');
            $detail.addClass('is-open').attr('aria-hidden', 'false');
            $('body').addClass('vas245-modal-open');

            $.ajax({
                url: VIS.Application.contextUrl + DETAIL_ENDPOINT + 'GetContract',
                type: 'GET', dataType: 'json', cache: false,
                data: { id: contractId },
                success: function (response) {
                    var parsed = parseResponse(response);
                    var row = parsed && parsed.Contract;
                    if (parsed && parsed.WindowId) { zoomWindowId = Number(parsed.WindowId) || ZOOM_WINDOW_ID; }
                    if (!row || !row.ContractId) {
                        $detailBody.html('<div class="vas245-state" data-msgkey="VAS_245_DetailLoadError">' + escapeHtml(label('VAS_245_DetailLoadError', "Couldn't load this contract.")) + '</div>');
                        return;
                    }
                    renderDetail(row);
                },
                error: function () {
                    $detailBody.html('<div class="vas245-state" data-msgkey="VAS_245_DetailLoadError">' + escapeHtml(label('VAS_245_DetailLoadError', "Couldn't load this contract.")) + '</div>');
                }
            });
        }

        function attentionCards(row) {
            var cards = '';

            if (isManualRenewal(row.RenewalTypeCode) && !row.HasSuccessor && row.NoticeSlackDays != null && row.NoticeSlackDays <= 0) {
                var noticeTitle = row.NoticeSlackDays < 0
                    ? label('VAS_245_RenewalNoticeOverdue', 'Renewal notice overdue')
                    : label('VAS_245_RenewalNoticeDueToday', 'Renewal notice due today');
                var noticeDescParts = [label('VAS_245_ManualRenewal', 'Manual renewal')];
                if (row.NoticeSlackDays < 0) {
                    noticeDescParts.push(label('VAS_245_NoticeOverdueBy', 'notice {n}d overdue').replace('{n}', formatCount(-row.NoticeSlackDays)));
                }
                noticeDescParts.push(label('VAS_245_EndsPrefix', 'ends') + ' ' + endsText(row.DaysToEnd));
                cards += '<div class="vas245-attn-card">' +
                    '<span class="vas245-attn-ic vas245-attn-ic-danger">' + icon('warning') + '</span>' +
                    '<span class="vas245-attn-main">' +
                        '<span class="vas245-attn-title2"' + msgKeyAttr(row.NoticeSlackDays < 0 ? 'VAS_245_RenewalNoticeOverdue' : 'VAS_245_RenewalNoticeDueToday') + '>' + escapeHtml(noticeTitle) + '</span>' +
                        '<span class="vas245-attn-desc"' + msgKeyAttr('VAS_245_ManualRenewal', row.NoticeSlackDays < 0 ? 'VAS_245_NoticeOverdueBy' : null, 'VAS_245_EndsPrefix', endsKey(row.DaysToEnd)) + '>' + escapeHtml(noticeDescParts.join(' · ')) + '</span>' +
                    '</span>' +
                '</div>';
            }

            if (Number(row.OverdueDays || 0) > 0) {
                var overdueDesc = escapeHtml(label('VAS_245_NextPeriodOverdue', 'Next period {n}d overdue').replace('{n}', formatCount(row.OverdueDays)) + ' · ') + moneyHtml(row.OverdueAmount, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision) +
                    escapeHtml(' · ') + moneyHtml(row.Unbilled, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision) + escapeHtml(' ' + label('VAS_245_UnbilledTotal', 'unbilled total'));
                cards += '<div class="vas245-attn-card">' +
                    '<span class="vas245-attn-ic">' + icon('invoice') + '</span>' +
                    '<span class="vas245-attn-main">' +
                        '<span class="vas245-attn-title2" data-msgkey="VAS_245_BillingOverdue">' + escapeHtml(label('VAS_245_BillingOverdue', 'Billing overdue')) + '</span>' +
                        '<span class="vas245-attn-desc" data-msgkey="VAS_245_NextPeriodOverdue, VAS_245_UnbilledTotal">' + overdueDesc + '</span>' +
                    '</span>' +
                '</div>';
            }

            if (!cards) {
                cards = '<div class="vas245-attn-empty" data-msgkey="VAS_245_NoOpenActions">' + escapeHtml(label('VAS_245_NoOpenActions', 'No open actions — contract is healthy.')) + '</div>';
            }
            return '<div class="vas245-attn">' +
                '<div class="vas245-attn-title" data-msgkey="VAS_245_NeedsAttention">' + escapeHtml(label('VAS_245_NeedsAttention', 'What needs attention')) + '</div>' +
                cards +
            '</div>';
        }

        function scheduleHtml(row) {
            var rows = row.Schedule || [];
            if (!rows.length) { return ''; }

            var periodLabel = label('VAS_245_Period', 'Period');
            var invoicedLabel = label('VAS_245_Invoiced', 'Invoiced');
            var pendingLabel = label('VAS_245_SchedulePending', 'Pending');

            var body = rows.map(function (period) {
                var dateRange = (period.FromDate || period.ToDate) ? ' · ' + escapeHtml(formatDate(period.FromDate)) + ' – ' + escapeHtml(formatDate(period.ToDate)) : '';
                var left = periodLabel + ' ' + period.Period + (period.FrequencyName ? ' · ' + escapeHtml(period.FrequencyName) : '') + dateRange;
                var badgeClass = period.Invoiced ? 'vas245-band-ok' : 'vas245-band-warn';
                var badgeText = period.Invoiced ? invoicedLabel : pendingLabel;
                return '<div class="vas245-sched-row">' +
                    '<span class="vas245-sched-left" data-msgkey="VAS_245_Period">' + left + '</span>' +
                    '<span class="vas245-sched-right">' +
                        '<span class="vas245-sched-amt"' + titleAttr(period.Amount, row.CurrencyIso, row.CurrencyPrecision) + '>' + escapeHtml(formatMoney(period.Amount, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision)) + '</span>' +
                        '<span class="vas245-band ' + badgeClass + '" data-msgkey="' + (period.Invoiced ? 'VAS_245_Invoiced' : 'VAS_245_SchedulePending') + '">' + escapeHtml(badgeText) + '</span>' +
                    '</span>' +
                '</div>';
            }).join('');

            return '<div class="vas245-sched">' +
                '<div class="vas245-sched-title" data-msgkey="VAS_245_BillingSchedule">' + escapeHtml(label('VAS_245_BillingSchedule', 'Billing schedule')) + '</div>' +
                '<div class="vas245-sched-list">' + body + '</div>' +
            '</div>';
        }

        function renderDetail(row) {
            $detail.find('.vas245-mhead-meta').text(row.DocumentNo + ' · ' + (row.LifecycleStatus || '')).attr('data-msgkey', lifecycleKey(row.LifecycleStatusCode));
            // A draft contract cannot be renewed or invoiced yet, and only a manual-renewal
            // one can be renewed from here.
            $detail.find('[data-detail-invoice]').toggle(row.LifecycleStatusCode !== 'DRAFT');
            $detail.find('[data-detail-renew]').toggle(row.LifecycleStatusCode !== 'DRAFT' && String(row.RenewalTypeCode || '').toUpperCase() === 'M');

            var band = bandClass(row.LifecycleStatusCode);
            var subtitleParts = [row.DocumentNo, row.ProductName, row.ContactName, row.SalesRepName ? label('VAS_245_Rep', 'rep') + ' ' + row.SalesRepName : '']
                .filter(function (p) { return p; });
            var cyclesText = [row.FrequencyName, (row.Cycles != null ? formatCount(row.Cycles) + ' ' + label('VAS_245_Cycles', 'cycles') : '')]
                .filter(function (p) { return p; }).join(' · ');

            var html =
                '<div class="vas245-dtop2">' +
                    '<span class="vas245-davatar" style="background:' + avatarColor(row.CustomerName) + '">' + escapeHtml(initials(row.CustomerName)) + '</span>' +
                    '<span class="vas245-dhead-main">' +
                        '<span class="vas245-dname">' + escapeHtml(row.CustomerName || '') + '</span>' +
                        '<span class="vas245-dsub"' + msgKeyAttr(row.SalesRepName ? 'VAS_245_Rep' : null) + '>' + escapeHtml(subtitleParts.join(' · ')) + '</span>' +
                    '</span>' +
                    '<span class="vas245-dhead-right">' +
                        '<span class="vas245-band ' + band + '"' + msgKeyAttr(lifecycleKey(row.LifecycleStatusCode)) + '>' + escapeHtml(row.LifecycleStatus || '') + '</span>' +
                        (cyclesText ? '<span class="vas245-dcycles"' + msgKeyAttr(row.Cycles != null ? 'VAS_245_Cycles' : null) + '>' + escapeHtml(cyclesText) + '</span>' : '') +
                    '</span>' +
                '</div>' +
                '<div class="vas245-stats">' +
                    statHtml('VAS_245_Value', 'Contract cycle value', formatMoney(row.GrandTotal, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), fullMoney(row.GrandTotal, row.CurrencyIso, row.CurrencyPrecision)) +
                    statHtml('VAS_245_Status', 'Status', row.LifecycleStatus, '', lifecycleKey(row.LifecycleStatusCode)) +
                    statHtml('VAS_245_Type', 'Type', row.ContractType) +
                    statHtml('VAS_245_Renewal', 'Renewal', row.RenewalType) +
                    statHtml('VAS_245_Ends', 'Ends', endsText(row.DaysToEnd), '', endsKey(row.DaysToEnd)) +
                    statHtml('VAS_245_NoticeDays', 'Notice days', row.NoticeDays != null ? formatCount(row.NoticeDays) : '') +
                    statHtml('VAS_245_Billed', 'Billed amount', formatMoney(row.Billed, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), fullMoney(row.Billed, row.CurrencyIso, row.CurrencyPrecision)) +
                    statHtml('VAS_245_Unbilled', 'Unbilled amount', formatMoney(row.Unbilled, row.CurrencyIso, row.CurrencySymbol, row.CurrencyPrecision), fullMoney(row.Unbilled, row.CurrencyIso, row.CurrencyPrecision)) +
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

            var failedText = label('VAS_245_ActionFailed', 'The action failed.');

            VAS.ContractProcessRunner.run({
                buttonColumn: buttonColumn,
                contractId: contractId,
                windowNo: $self.windowNo,
                failedText: failedText,
                confirm: function (proceed) { showConfirm(confirmMessage, proceed, confirmKey); },
                setBusy: function (busy) {
                    setDetailBusy(busy);
                    showDetailMessage(busy ? label('VAS_245_Working', 'Working…') : '', false, busy ? 'VAS_245_Working' : null);
                },
                onDone: function (success, message) {
                    showDetailMessage(message || '', !success, resultMsgKey(message, failedText));
                    if (success) { openDetail(contractId); }
                }
            });
        }

        function closeDetail() {
            $detail.removeClass('is-open').attr('aria-hidden', 'true');
            if (!($list && $list.hasClass('is-open'))) { $('body').removeClass('vas245-modal-open'); }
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
            $(document).off('keydown.MPCvas245');
            if ($list) { $list.remove(); $list = null; }
            if ($detail) { $detail.remove(); $detail = null; }
            if ($confirm) { $confirm.remove(); $confirm = null; }
            $('body').removeClass('vas245-modal-open');
            $root.remove();
        };
    };

    VAS.VAS_245_RenewalActionWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_245_RenewalActionWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_245_RenewalActionWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_245_RenewalActionWidget.prototype.widgetSizeChange = function (height, width) { };

    VAS.VAS_245_RenewalActionWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_245_RenewalActionWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
        this.frame = null;
    };

})(VAS, jQuery);
