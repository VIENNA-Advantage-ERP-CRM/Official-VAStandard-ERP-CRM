/**
 * VAS_243 Active Contracts KPI Widget (Service Contracts module dashboard)
 * Purpose - 2x1 read-only KPI tile: the COUNT of "live" contracts in the
 *           accessible portfolio (completed, not cancelled, not yet ended -
 *           MRole governs visibility) with the combined base-currency
 *           portfolio value as the sub-line and an informational "live" tag.
 *           A positive, at-a-glance health read-out for the contracts
 *           manager - NOT clickable (no drill, no hover-lift, no arrow),
 *           unlike the Expiring / Renewal / Unbilled tiles on the same
 *           dashboard.
 * Design  - 2026-09-08: rebuilt directly against the attached
 *           kpi-active-contracts.html mock's own literal CSS/DOM shape - an
 *           earlier pass leaned on Design Specs/dashboard-widgets.md's generic
 *           "KPI And Summary Widget" section instead and, confirmed by
 *           screenshot comparison, no longer matched the mock (title-style
 *           label instead of a small muted caption, a tight top-anchored
 *           3-line stack instead of label-far-above-a-close-set value+foot
 *           block, and the "live" tag folded into the sub-line instead of its
 *           own element). Matching the mock's real output wins here. DOM
 *           shape: label, then a plain wrapper div holding the value and a
 *           foot row (sub-line + the separate "live" tag) - the wrapper keeps
 *           value+foot close together while the card's own space-between
 *           pushes the label to the opposite edge. See
 *           VAS_243_ActiveContractsWidget.css for the exact token values.
 *
 * Backend - VAS_243_ActiveContractsWidget/GetActiveContracts (GET -> LiveCount, LiveValueBase, currency)
 *
 * Routing - Not clickable; this tile has no zoom/drill target of its own (the
 *           live count only needs to reconcile with the Service Contract
 *           window's own live filter, per the build spec).
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  # | Current Text        | Message Key
 * ---+---------------------+--------------------------------
 *  1 | Active Contracts    | VAS_243_Title
 *  2 | portfolio value     | VAS_243_PortfolioValue
 *  3 | live                | VAS_243_Live
 *  4 | Couldn't load       | VAS_243_LoadError
 * ──────────────────────────────────────────────────────────────────────────
 * Tooltip - 2026-11-18: compact amounts carry the full amount (browser culture, currency precision) as a hover tooltip; no K/M/B literals here.
 * VAI052 16-Dec-2026: data-msgkey added on elements that show AD_Message text.
 */
; VAS = window.VAS || {};

; (function (VAS, $) {

    // Populates --dash-inline-size (a shared, dashboard-wide CSS var read by
    // .vas243-root's own clamp() font-size formulas) from the actual dashboard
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

    VAS.VAS_243_ActiveContractsWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas243-root">');
        var $card;

        var translatedTexts = null;

        // Batch-translates every message key this widget uses in a single call.
        function loadMessages() {
            var elements = [
                'VAS_243_Title',
                'VAS_243_PortfolioValue',
                'VAS_243_Live',
                'VAS_243_LoadError'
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

        // Currency symbol + its position for the browser locale (before/after
        // the number, with the locale's own gap). Null when no ISO / Intl fails.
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
            var affix = currencyAffix(iso);
            var n = Number(value || 0); if (!isFinite(n)) { n = 0; }
            var sign = n < 0 ? '-' : '';
            var num;
            if (window.VIS && VIS.Util && VIS.Util.BrowserCultureFormatter && typeof VIS.Util.BrowserCultureFormatter.formatCompactAmount === 'function') {
                num = VIS.Util.BrowserCultureFormatter.formatCompactAmount(Math.abs(n), iso || '', precision);
            } else {
                num = plainAmount(Math.abs(n), precision);
            }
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

        function createWidget() {
            $card = $(
                '<div class="vas243-card">' +
                    '<div class="vas243-label" data-msgkey="VAS_243_Title">' + escapeHtml(label('VAS_243_Title', 'Active Contracts')) + '</div>' +
                    '<div class="vas243-valwrap">' +
                        '<div class="vas243-value vas243-skel-value">&nbsp;</div>' +
                        '<div class="vas243-foot">' +
                            '<span class="vas243-sub vas243-skel-sub">&nbsp;</span>' +
                            '<span class="vas243-tag"></span>' +
                        '</div>' +
                    '</div>' +
                '</div>'
            );
            $root.append($card);
        }

        function renderLoading() {
            $card.find('.vas243-value').addClass('vas243-skel-value').text(' ');
            $card.find('.vas243-sub').addClass('vas243-skel-sub').text(' ').removeAttr('data-msgkey');
            $card.find('.vas243-tag').text('').removeAttr('data-msgkey');
            $card.removeClass('is-error');
        }

        function renderError() {
            $card.find('.vas243-value').removeClass('vas243-skel-value').text('—');
            $card.find('.vas243-sub').removeClass('vas243-skel-sub').text(label('VAS_243_LoadError', "Couldn't load")).attr('data-msgkey', 'VAS_243_LoadError');
            $card.find('.vas243-tag').text('').removeAttr('data-msgkey');
            $card.addClass('is-error');
        }

        function renderData(data) {
            var count = Number(data.LiveCount || 0);
            var money = formatMoney(data.LiveValueBase, data.CurrencyIso, data.CurrencySymbol, data.CurrencyPrecision);

            $card.removeClass('is-error');
            $card.find('.vas243-value').removeClass('vas243-skel-value').text(formatCount(count));
            $card.find('.vas243-sub').removeClass('vas243-skel-sub').text(money + ' ' + label('VAS_243_PortfolioValue', 'portfolio value'))
                .attr('data-msgkey', 'VAS_243_PortfolioValue')
                .attr('title', fullMoney(data.LiveValueBase, data.CurrencyIso, data.CurrencyPrecision) || null);
            $card.find('.vas243-tag').text(label('VAS_243_Live', 'live')).attr('data-msgkey', 'VAS_243_Live');
        }

        function load() {
            renderLoading();
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_243_ActiveContractsWidget/GetActiveContracts',
                type: 'GET', dataType: 'json', cache: false,
                success: function (response) {
                    var parsed = parseResponse(response);
                    if (parsed.Error) { renderError(); return; }
                    renderData(parsed);
                },
                error: function () { renderError(); }
            });
        }

        this.Initalize = function () {
            loadMessages();
            createWidget();
            load();
        };

        this.refreshWidget = function () { load(); };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            $root.off();
            $root.remove();
        };
    };

    VAS.VAS_243_ActiveContractsWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_243_ActiveContractsWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_243_ActiveContractsWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_243_ActiveContractsWidget.prototype.widgetSizeChange = function (height, width) { };

    VAS.VAS_243_ActiveContractsWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_243_ActiveContractsWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
        this.frame = null;
    };

})(VAS, jQuery);
