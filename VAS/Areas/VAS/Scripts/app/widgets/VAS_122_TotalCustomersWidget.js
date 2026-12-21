/**
 * VAS_122 Total Customers KPI Widget (Customers module dashboard)
 * Purpose - Static 2x1 glass KPI tile. Main value is the count of active
 *           customers (C_BPartner.IsCustomer='Y') in the logged-in tenant and the
 *           organizations the role may access. Sub-line is the truthful combined
 *           customer value (SUM of ActualLifeTimeValue) formatted in the tenant
 *           currency - never labelled ARR, because the schema has no recurring-
 *           revenue column. No click / navigation (static KPI).
 * Design  - kpi-total-customers.html (attached) + Design Specs/dashboard-widgets.md
 *           "KPI And Summary Widget". Matches the shipped Total-Value KPI tile
 *           (VAS_075): label, big value, muted meta. Internal sizing in em against
 *           the widget-root clamp; borders/radii/shadows in px. CSS namespaced
 *           vas122-* (Prompt_Instructions MPC prefix rule).
 *
 * Backend - VAS_122_TotalCustomersWidget/GetTotalCustomers
 *
 * Routing - 2026-08-17: a drill-through row opens the customer. Hosted on a window
 *           that navigates the host grid in place (widgetFirevalueChanged); on the
 *           Home / landing dashboard (windowNo < 0) there is no host grid, so the
 *           record is opened in the standard Customer window via VAS.ZoomUtil.
 *           The same change declares CUSTOMER_WINDOW_NAME, which the in-place
 *           fallback referenced without it ever being defined.
 *           2026-11-10 - Messages via VIS.Msg.translate (single batched lookup); amounts
 *           formatted with the browser culture (Intl, currency symbol placed per locale).
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────────
 *  # | Current Text                | Message Key
 * ---+-----------------------------+--------------------------------
 *  1 | Total customers             | VAS_122_TotalCustomers
 *  2 | Combined lifetime value     | VAS_122_CombinedLifetimeValue
 *  3 | Combined ARR                | VAS_122_CombinedARR
 *  4 | Active customers            | VAS_122_ActiveCustomers
 *  5 | Unable to load customer total | VAS_122_UnableToLoad
 *  6 | Customers                   | VAS_122_DrillTitle
 *  7 | No contact                  | VAS_122_NoContact
 *  8 | more                        | VAS_122_MoreContacts
 * ──────────────────────────────────────────────────────────────────────────
 * VAI052 16-Dec-2026: data-msgkey added on elements that show AD_Message text.
 */
; VAS = window.VAS || {};

; (function (VAS, $) {

    /* Fallback ActionName for the in-place zoom when the resolved host window name is
       not available (2026-08-17: the name was referenced but never declared here, so
       the fallback threw and the drill-through row silently did nothing). */
    var CUSTOMER_WINDOW_NAME = 'Business Partner';

    /* 2026-08-17: zoom target when the widget is NOT hosted inside a window
       (windowNo < 0 - the Home / landing dashboard). There is no host grid to navigate
       there, so the record is opened in the standard Customer window; VAS.ZoomUtil
       resolves the AD_Window_ID from the new name, then the old name, then
       VAS_ZoomScreenConfig. */
    var ZOOM_WINDOW_NAME_NEW = 'VAS_CustomerMaster';
    var ZOOM_WINDOW_NAME_OLD = CUSTOMER_WINDOW_NAME;

    /* Keep --dash-inline-size on :root equal to the dashboard container width so
       the widget clamp resolves against the dashboard's visible width. */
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

    VAS.VAS_122_TotalCustomersWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var drill;
        var $root = $('<div class="vas122-root">');
        var $card;
        var $value;
        var $meta;
        /* AD_Window_ID of the Customer window, resolved once on the first Home-page
           zoom and reused afterwards (0 = not resolved yet). */
        var zoomWindowId = 0;

        var translatedTexts = null;

        /* Loads every message key used by this widget in ONE VIS.Msg.translate call. */
        function loadMessages() {
            var elements = [
                'VAS_122_TotalCustomers',
                'VAS_122_CombinedLifetimeValue',
                'VAS_122_CombinedARR',
                'VAS_122_ActiveCustomers',
                'VAS_122_UnableToLoad',
                'VAS_122_DrillTitle',
                'VAS_122_NoContact',
                'VAS_122_MoreContacts'
            ];
            try {
                translatedTexts = VIS.Msg.translate(VIS.Env.getCtx(), elements, true) || {};
            } catch (e) { translatedTexts = {}; }
        }

        function label(key, fallback) {
            if (translatedTexts === null) { loadMessages(); }
            var v = translatedTexts ? translatedTexts[key] : null;
            if (!v || v === key || String(v).charAt(0) === '[') { return key; }   // VAI154: text only from AD_Message, no English backup
            return v;
        }

        // Currency symbol split into the text that goes before / after the number for
        // the browser culture (e.g. "$" + n in en-US, n + " €" in de-DE). Falls back to
        // the server-supplied symbol in front when no ISO code is available.
        function currencyAffixes(symbol, isoCode) {
            var fallback = { before: symbol || isoCode || '', after: '' };
            if (!isoCode) { return fallback; }
            try {
                var parts = new Intl.NumberFormat(window.navigator.language, { style: 'currency', currency: isoCode }).formatToParts(1);
                var before = '', after = '', seenInteger = false;
                for (var i = 0; i < parts.length; i++) {
                    if (parts[i].type === 'integer') { seenInteger = true; continue; }
                    if (parts[i].type === 'decimal' || parts[i].type === 'fraction') { continue; }
                    if (seenInteger) { after += parts[i].value; } else { before += parts[i].value; }
                }
                return { before: before, after: after };
            } catch (e) { return fallback; }
        }

        function getPrecision(value) {
            var precision = Number(value);
            if (!isNaN(precision) && precision >= 0) { return precision; }
            if (VIS.Env && VIS.Env.getCtx && VIS.Env.getCtx().getStdPrecision) {
                precision = Number(VIS.Env.getCtx().getStdPrecision());
            }
            return !isNaN(precision) && precision >= 0 ? precision : 0;
        }

        // Full, precise integer count for the main value (localized, no compaction).
        function formatCount(value) {
            var number = Number(value || 0);
            if (!isFinite(number)) { number = 0; }
            return Math.round(number).toLocaleString(window.navigator.language);
        }

        // Compact currency amount for the sub-line (e.g. ₹3.42Cr / $34.2M / -$5.3T).
        // The magnitude comes from VIS.Util.BrowserCultureFormatter.formatCompactAmount, which scales against
        // the base (accounting-schema) currency's numbering system and renders at the
        // system-configured standard precision. Composition stays local: the sign sits
        // BEFORE the currency symbol ("-$5.3T", not "$-5.3T").
        function formatCompactAmount(value, symbol, isoCode, precision) {
            var number = Number(value || 0);
            if (!isFinite(number)) { number = 0; }
            var sign = number < 0 ? '-' : '';
            var affix = currencyAffixes(symbol, isoCode);
            return sign + affix.before + VIS.Util.BrowserCultureFormatter.formatCompactAmount(Math.abs(number), isoCode, getPrecision(precision)) + affix.after;
        }

        // Full, precise currency amount for the sub-line tooltip. The sign sits
        // before the currency symbol to match the compact form.
        function formatFullAmount(value, symbol, isoCode, precision) {
            var number = Number(value || 0);
            if (!isFinite(number)) { number = 0; }
            var sign = number < 0 ? '-' : '';
            var abs = Math.abs(number);
            var currency = symbol || isoCode || '';
            var stdPrecision = getPrecision(precision);
            var opts = { minimumFractionDigits: stdPrecision, maximumFractionDigits: stdPrecision };
            try {
                if (isoCode) {
                    return sign + new Intl.NumberFormat(window.navigator.language,
                        { style: 'currency', currency: isoCode, minimumFractionDigits: stdPrecision, maximumFractionDigits: stdPrecision }).format(abs);
                }
                var formatted = abs.toLocaleString(window.navigator.language, opts);
                return sign + (currency ? currency + ' ' + formatted : formatted);
            } catch (e) {
                return sign + (currency ? currency + ' ' + abs.toFixed(stdPrecision) : abs.toFixed(stdPrecision));
            }
        }

        function parseResponse(response) {
            var parsed = response;
            if (typeof parsed === 'string' && parsed.length) { parsed = JSON.parse(parsed); }
            if (typeof parsed === 'string' && parsed.length) { parsed = JSON.parse(parsed); }
            return parsed || {};
        }

        // Drill-through row meta: the customer's contact people, all of them when there
        // is more than one. The server caps the listed names and reports the full
        // count, so a long address book collapses to "…· +N more". The row's title
        // attribute carries the whole string, so truncation loses nothing.
        function contactMeta(item) {
            var contacts = (item.contacts || []).filter(function (name) { return name; });
            if (!contacts.length) { return label('VAS_122_NoContact', 'No contact'); }

            var meta = contacts.join(' · ');
            var hidden = Number(item.contactCount || 0) - contacts.length;
            if (hidden > 0) {
                meta += ' · +' + formatCount(hidden) + ' ' + label('VAS_122_MoreContacts', 'more');
            }
            return meta;
        }

        /* Message key(s) behind contactMeta(item); '' when it is contact names only. */
        function contactMetaKey(item) {
            var contacts = (item.contacts || []).filter(function (name) { return name; });
            if (!contacts.length) { return 'VAS_122_NoContact'; }
            return Number(item.contactCount || 0) - contacts.length > 0 ? 'VAS_122_MoreContacts' : '';
        }

        /* Message key behind valueModeLabel(mode). */
        function valueModeKey(mode) {
            if (mode === 'arr') { return 'VAS_122_CombinedARR'; }
            if (mode === 'count_only') { return 'VAS_122_ActiveCustomers'; }
            return 'VAS_122_CombinedLifetimeValue';
        }

        function valueModeLabel(mode) {
            if (mode === 'arr') { return label('VAS_122_CombinedARR', 'Combined ARR'); }
            if (mode === 'count_only') { return label('VAS_122_ActiveCustomers', 'Active customers'); }
            return label('VAS_122_CombinedLifetimeValue', 'Combined lifetime value');
        }

        function loadKpi() {
            // Layout-stable skeleton; never briefly render zero (spec §Loading).
            $value.text('—').removeAttr('title');
            $meta.text('…').removeAttr('data-msgkey');

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_122_TotalCustomersWidget/GetTotalCustomers',
                type: 'GET',
                cache: false,
                success: function (response) {
                    var data = parseResponse(response);
                    if (data && data.error) { showError(); return; }
                    renderMetric(data || {});
                },
                error: showError
            });
        }

        function renderMetric(data) {
            var total = Number(data.total_customers || 0);
            var mode = data.value_mode || 'lifetime_value';

            $value.text(formatCount(total)).attr('title', formatCount(total));

            if (mode === 'count_only') {
                // Count-only mode: the meta is a plain descriptor, no amount.
                $meta.text(valueModeLabel(mode)).attr('data-msgkey', valueModeKey(mode)).removeAttr('title');
                return;
            }

            var compact = formatCompactAmount(data.total_customer_value, data.currency_symbol, data.currency_iso, data.std_precision);
            var full = formatFullAmount(data.total_customer_value, data.currency_symbol, data.currency_iso, data.std_precision);
            var subLabel = valueModeLabel(mode);

            $meta.text(compact + ' ' + subLabel).attr('title', full + ' ' + subLabel).attr('data-msgkey', valueModeKey(mode));
        }

        // Error state - keep the tile + label, show a dash, do not break the
        // dashboard, never substitute demo values (spec §Error).
        function showError() {
            $value.text('—').removeAttr('title');
            $meta.text(label('VAS_122_UnableToLoad', 'Unable to load customer total')).attr('data-msgkey', 'VAS_122_UnableToLoad').removeAttr('title');
        }

        // Resolve the window hosting this widget so the framework navigates the
        // current grid in place; falls back to the Business Partner window name.
        function hostWindowName() {
            try {
                var listener = $self.listener;
                for (var i = 0; i < 6 && listener; i++) {
                    if (listener.apanel && listener.apanel.gridWindow && listener.apanel.gridWindow.getName) {
                        return listener.apanel.gridWindow.getName();
                    }
                    if (listener.gridWindow && listener.gridWindow.getName) {
                        return listener.gridWindow.getName();
                    }
                    listener = listener.listener;
                }
            } catch (e) { /* best-effort */ }
            return '';
        }

        // Drill-through: the customers behind the count, ranked by lifetime value
        // (VAS_122 GetCustomers); a row opens the customer record - in the host grid
        // when the widget sits on a window, otherwise (Home / landing page,
        // windowNo < 0) in the standard Customer window.
        function zoomToCustomer(bpId) {
            if (!bpId) { return; }
            if (drill) { drill.close(); }
            try {
                if ($self.windowNo >= 0) {
                    $self.widgetFirevalueChanged({ "TabWhereClause": "C_BPartner.C_BPartner_ID=" + Number(bpId), "TabLayout": "Y", "TabIndex": "0", "ActionName": hostWindowName() || CUSTOMER_WINDOW_NAME, "ActionType": "W" });
                }
                else {
                    VAS.ZoomUtil.zoomToRecord("C_BPartner_ID", Number(bpId), zoomWindowId, ZOOM_WINDOW_NAME_NEW, ZOOM_WINDOW_NAME_OLD)
                        .done(function (id) {
                            if (id > 0) { zoomWindowId = id; }
                        });
                }
            } catch (e) { /* best-effort */ }
        }

        function createDrill() {
            drill = VAS.KpiDrill({
                title: label('VAS_122_DrillTitle', 'Customers'),
                titleMsgKey: 'VAS_122_DrillTitle',
                endpoint: 'VAS_122_TotalCustomersWidget/GetCustomers',
                pageSize: 7,
                mapData: function (data) {
                    return {
                        items: data.items || [],
                        total: Number(data.total || 0),
                        currency: { symbol: data.currency_symbol || '', iso: data.currency_iso || '', precision: data.std_precision }
                    };
                },
                mapRow: function (item, cur, h) {
                    return { bpId: item.customerId, title: item.customerName, meta: contactMeta(item), metaMsgKey: contactMetaKey(item), valueText: h.formatMoney(item.customerValue, cur), valueTitle: h.fullMoney(item.customerValue, cur) };
                },
                navigate: zoomToCustomer
            });
        }

        this.Initalize = function () {
            loadMessages();
            $card = $(
                '<div class="vas122-card MPC-kpi-clickable" aria-live="polite" role="button" tabindex="0">' +
                    '<div class="vas122-label"></div>' +
                    '<div class="vas122-group">' +
                        '<div class="vas122-value">—</div>' +
                        '<div class="vas122-meta"></div>' +
                    '</div>' +
                '</div>'
            );

            $card.find('.vas122-label').text(label('VAS_122_TotalCustomers', 'Total Customers')).attr('data-msgkey', 'VAS_122_TotalCustomers');
            $value = $card.find('.vas122-value');
            $meta = $card.find('.vas122-meta');
            $root.append($card);

            createDrill();
            $card.on('click', function () { drill.open(); });
            $card.on('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); drill.open(); }
            });
            loadKpi();
        };

        this.refreshWidget = function () {
            loadKpi();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            if (drill) { drill.dispose(); drill = null; }
            $root.remove();
        };
    };

    VAS.VAS_122_TotalCustomersWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_122_TotalCustomersWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_122_TotalCustomersWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_122_TotalCustomersWidget.prototype.widgetSizeChange = function (height, width) { };

    VAS.VAS_122_TotalCustomersWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_122_TotalCustomersWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
        this.frame = null;
    };

})(VAS, jQuery);
