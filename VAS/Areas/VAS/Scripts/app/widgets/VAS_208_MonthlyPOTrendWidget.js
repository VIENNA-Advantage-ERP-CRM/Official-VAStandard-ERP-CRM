/**
 * VAS_208_MonthlyPOTrendWidget
 * 4x2 Column Chart Widget for Purchase Order Dashboard.
 * Visualizes up to 12 months of Purchase Order value by DateOrdered with month bars
 * opening the matching PO drill-down list and lines.
 *
 * 2026-09-30: Close/Back/Showing/of used to be looked up with bare, unprefixed keys
 * ("Close"/"Back"/"Showing"/"of" - no "VAS_" prefix, unlike every other row in this table).
 * That collided with an unrelated, already-registered core AD_Message also named "Close",
 * which carried the text "Close Window" - so the footer button showed "Close Window" instead
 * of "Close". Prefixed to match every other shared label in this file (VAS_Close/VAS_Back/
 * VAS_Showing/VAS_Of).
 *
 * VAS163 2026-12-10: the chart now always shows the range in the From / To pickers, as VAS_277
 * does. The pickers snap onto months with PO data after the first load (e.g. Jan -> Mar 2026), but
 * the chart stayed on the range it had loaded (Jan-Dec), so bars, pickers and the subtitle ("12
 * months") disagreed; a snapped range is now reloaded. Bar labels carry the base currency and its
 * precision through VIS.Util.BrowserCultureFormatter ("₹15.94K"), as VAS_277.
 *
 * Summary Message Table
 *  #  | Current Text                           | Message Key
 * ----+----------------------------------------+-----------------------------------
 *  1  | Monthly Purchase Order Trend           | VAS_208_MonthlyPurchaseOrderTrend
 *  2  | PO value in                            | VAS_208_POValueIn
 *  3  | months                                 | VAS_208_Months
 *  4  | Range limited to 12 months             | VAS_208_RangeLimited12Months
 *  5  | Purchase Orders                        | VAS_PurchaseOrders
 *  6  | All POs raised in the selected month   | VAS_208_AllPOsRaisedInSelectedMonth
 *  7  | PO count                               | VAS_208_POCount
 *  8  | PO value                               | VAS_POValue
 *  9  | Vendors                                | VAS_208_Vendors
 *  10 | Avg PO value                           | VAS_208_AvgPOValue
 *  11 | PO No                                  | VAS_PONo
 *  12 | PO date                                | VAS_PODate
 *  13 | Vendor                                 | VAS_Vendor
 *  14 | Warehouse                              | VAS_Warehouse
 *  15 | Representative                         | VAS_Representative
 *  16 | Value                                  | VAS_Value
 *  17 | Delivery                               | VAS_Delivery
 *  18 | Status                                 | VAS_Status
 *  19 | Lines                                  | VAS_Lines
 *  20 | Product                                | VAS_Product
 *  21 | Attribute                              | VAS_Attribute
 *  22 | UoM                                    | VAS_UOM
 *  23 | Ordered                                | VAS_Ordered
 *  24 | Received                               | VAS_Received
 *  25 | Pending                                | VAS_Pending
 *  26 | Rate                                   | VAS_Rate
 *  27 | Amount                                 | VAS_Amount
 *  28 | Line status                            | VAS_LineStatus
 *  29 | Close                                  | VAS_Close
 *  30 | Back                                   | VAS_Back
 *  31 | Showing                                | VAS_Showing
 *  32 | of                                     | VAS_Of
 *  33 | No purchase orders found for this month| VAS_208_NoPOsFoundForMonth
 *  34 | Purchase order lines                   | VAS_PurchaseOrderLines
 *  35 | From month                             | VAS_208_FromMonth
 *  36 | To month                               | VAS_208_ToMonth
 */
; VAS = window.VAS || {};

; (function (VAS, $) {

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

    function lbl(key, fallback) {
        return VIS.Msg.getMsg(key);
    }

    function escapeHtml(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function parseResponse(res) {
        var data = res;
        if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch (e) { }
        }
        if (typeof data === 'string') {
            try { data = JSON.parse(data); } catch (e) { }
        }
        return data || {};
    }

    // VAS163 2026-11-12: unused English month-name array removed (month labels go through Intl).

    // 12-entry calendar month pastel color palette (indexed by month - 1)
    var MONTH_TINTS = [
        ['#A9D2FF', '#7FB9F5'], // Jan - Blue
        ['#A3E0D4', '#5CC4AE'], // Feb - Teal
        ['#FFDCA1', '#F0BC66'], // Mar - Amber
        ['#CFC9F5', '#A79EE8'], // Apr - Lilac
        ['#FFC7C7', '#F09A9A'], // May - Rose
        ['#BEE9CD', '#84D3A4'], // Jun - Green
        ['#CFE8FF', '#93C6F2'], // Jul - Sky
        ['#FFE9B8', '#EFC978'], // Aug - Sand/Gold
        ['#C8F0DF', '#8FDCC0'], // Sep - Mint
        ['#E3D3F7', '#BFA6EA'], // Oct - Soft Purple
        ['#FFD6C2', '#F5AE8C'], // Nov - Peach
        ['#D7E3EE', '#A9BFD3']  // Dec - Slate
    ];

    VAS.VAS_208_MonthlyPOTrendWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas-mpt-root">');
        var $card;
        var $fromSel, $toSel;
        var $subLabel;
        var $plot, $axis;
        var $busy;
        var $toast;

        var now = new Date();
        var curYear = now.getFullYear();
        var curMonth = now.getMonth() + 1; // 1-12

        var minIdx = 2024 * 12; // Jan 2024
        var maxIdx = curYear * 12 + (curMonth - 1) + 4; // 4 months past current
        var toIdx = curYear * 12 + (curMonth - 1);
        var fromIdx = toIdx - 11; // 12 months rolling window

        var trendSeries = [];
        var currencyInfo = { symbol: '', iso: '', precision: null }; // VAS163 2026-11-12: filled from the server (base currency); no fixed precision.
        // Months that actually hold PO data, as [{ y, m }] from the server.
        // Null until the first load: the pickers then fall back to the calendar range.
        var availableMonths = null;

        // Modal engine state
        var $mask = null;
        var $modal = null;
        var modalHistoryStack = [];
        var currentModalCfg = null;

        function idxToYearMonth(idx) {
            var y = Math.floor(idx / 12);
            var m = (idx % 12) + 1;
            return { year: y, month: m };
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function ymLabel(year, month) {
            return new Date(year, month - 1, 1).toLocaleDateString(window.navigator.language, { month: 'short', year: 'numeric' });
        }
        function ymShort(year, month) {
            return new Date(year, month - 1, 1).toLocaleDateString(window.navigator.language, { month: 'short' });
        }

        function idxToLabel(idx) {
            var ym = idxToYearMonth(idx);
            return ymLabel(ym.year, ym.month);
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: VAS.formatAmountByBrowser (compact) with the server ISO + precision; the browser
        // culture places the symbol. curIso / curPrec: a document currency (PO lines); omitted -> base currency.
        function formatCompactMoney(val, curSym, curIso, curPrec) {
            var useBase = (curIso === undefined);
            var iso = useBase ? (currencyInfo.iso || '') : (curIso || '');
            var prec = useBase ? currencyInfo.precision : curPrec;
            prec = (typeof prec === 'number') ? prec : undefined;
            return VAS.formatAmountByBrowser(Number(val || 0), iso, prec, { compact: true, symbol: curSym || currencyInfo.symbol || '' });
        }

        // VAS163 2026-11-12: full amount (rates) in the given currency with its server precision.
        function formatFullMoney(val, curSym, curIso, curPrec) {
            return VAS.formatAmountByBrowser(Number(val || 0), curIso || '', (typeof curPrec === 'number') ? curPrec : undefined, { symbol: curSym || '' });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatIsoDate(iso) {
            var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
            if (!m) { return ''; }
            return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
                .toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' });
        }

        // VAS163 2026-11-12: formatRate (base-currency precision, default 2) replaced by formatFullMoney.

        function formatNumber(val) {
            var n = Number(val || 0);
            return n.toLocaleString(window.navigator.language);
        }

        function showBusy(show) {
            if (!$busy || !$busy[0]) { return; }
            $busy.toggleClass('vas-mpt-hidden', !show);
        }

        function showToast(msg) {
            if (!$toast) {
                // VAS163 2026-12-10: inside the widget, over the From / To filter (top right), as VAS_277 -
                // it was a page-wide toast at the bottom of the screen, away from the filter it explains.
                $toast = $('<div class="vas-mpt-toast"></div>');
                ($card || $root).append($toast);
            }
            $toast.text(msg).addClass('vas-mpt-toast-show');
            clearTimeout($toast._timer);
            $toast._timer = setTimeout(function () {
                $toast.removeClass('vas-mpt-toast-show');
            }, 2600);
        }

        function populateSelectOptions($sel, selectedVal) {
            var html = '';
            var values = [];
            if (availableMonths && availableMonths.length > 0) {
                for (var a = 0; a < availableMonths.length; a++) {
                    values.push(availableMonths[a].y * 12 + (availableMonths[a].m - 1));
                }
                values.sort(function (x, y2) { return x - y2; });
            } else {
                for (var i = minIdx; i <= maxIdx; i++) {
                    values.push(i);
                }
            }
            for (var v = 0; v < values.length; v++) {
                html += '<option value="' + values[v] + '"' + (values[v] === selectedVal ? ' selected' : '') + '>' + escapeHtml(idxToLabel(values[v])) + '</option>';
            }
            $sel.html(html);
            return values;
        }

        /* Re-fill both pickers from the months that hold PO data and snap the range onto them, as
           VAS_277 does: "to" down to the latest data month <= to, "from" up to the earliest data month
           in [from, to] (or, when none, in the last 12 months up to "to").
           VAS163 2026-12-10: returns true when the range moved - the chart was loaded for the old
           range, so the caller reloads it (it used to keep showing e.g. Jan-Dec while the pickers and
           subtitle said Mar-Dec). */
        function refreshFilterOptions() {
            var oldFrom = fromIdx, oldTo = toIdx;
            var list = populateSelectOptions($fromSel, fromIdx);
            if (list.length > 0) {
                var to = null, from = null, i;
                for (i = list.length - 1; i >= 0; i--) { if (list[i] <= toIdx) { to = list[i]; break; } }
                if (to === null) { to = list[0]; }
                for (i = 0; i < list.length; i++) { if (list[i] >= fromIdx && list[i] <= to) { from = list[i]; break; } }
                if (from === null) {
                    for (i = 0; i < list.length; i++) { if (list[i] >= to - 11 && list[i] <= to) { from = list[i]; break; } }
                }
                toIdx = to;
                fromIdx = (from === null) ? to : from;
            }
            populateSelectOptions($fromSel, fromIdx);
            populateSelectOptions($toSel, toIdx);
            return fromIdx !== oldFrom || toIdx !== oldTo;
        }

        /* VAS163 2026-12-10: bar label = compact amount WITH the base currency, as VAS_277
           (e.g. "₹36.82K"): the common VIS.Util.BrowserCultureFormatter gives the unit and digits in the
           browser culture, the browser culture places the currency sign; ISO code, symbol and precision
           come from the server. Was a currency-less 1-decimal "15.9K". */
        function formatBarAmount(value) {
            var n = Number(value || 0); if (!isFinite(n)) { n = 0; }
            var sign = n < 0 ? '-' : '';
            var isoCode = String(currencyInfo.iso || '').trim();
            var compact = VIS.Util.BrowserCultureFormatter.formatCompactAmount(n, isoCode, currencyInfo.precision);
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
            return sign + (String(currencyInfo.symbol || '').trim() || isoCode) + compact;
        }

        function buildWidget() {
            var title = lbl("VAS_208_MonthlyPurchaseOrderTrend", "Monthly Purchase Order Trend");

            $card = $(
                '<div class="vas-mpt-card">' +
                    '<div class="vas-mpt-head">' +
                        '<div class="vas-mpt-head-txt">' +
                            '<p class="vas-mpt-title">' + escapeHtml(title) + '</p>' +
                            '<p class="vas-mpt-sub"></p>' +
                        '</div>' +
                        '<div class="vas-mpt-filter">' +
                            '<select class="vas-mpt-sel vas-mpt-from" aria-label="' + escapeHtml(lbl("VAS_208_FromMonth")) + '"></select>' +
                            '<span class="vas-mpt-arrow">→</span>' +
                            '<select class="vas-mpt-sel vas-mpt-to" aria-label="' + escapeHtml(lbl("VAS_208_ToMonth")) + '"></select>' +
                        '</div>' +
                    '</div>' +
                    '<div class="vas-mpt-colchart">' +
                        '<div class="vas-mpt-plot"></div>' +
                        '<div class="vas-mpt-axis"></div>' +
                    '</div>' +
                '</div>'
            );

            $fromSel = $card.find('.vas-mpt-from');
            $toSel = $card.find('.vas-mpt-to');
            $subLabel = $card.find('.vas-mpt-sub');
            $plot = $card.find('.vas-mpt-plot');
            $axis = $card.find('.vas-mpt-axis');

            populateSelectOptions($fromSel, fromIdx);
            populateSelectOptions($toSel, toIdx);

            $fromSel.on('change', function () { handleFilterChange('from'); });
            $toSel.on('change', function () { handleFilterChange('to'); });

            $plot.on('click', '.vas-mpt-colwrap', function () {
                var year = parseInt($(this).attr('data-year'), 10);
                var month = parseInt($(this).attr('data-month'), 10);
                if (year && month) {
                    openMonthPODrilldown(year, month);
                }
            });

            $root.append($card);

            $busy = $('<div class="vas-mpt-busy vas-mpt-hidden"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $root.append($busy);
        }

        function handleFilterChange(changedSource) {
            reloadedForSnap = false;
            fromIdx = parseInt($fromSel.val(), 10);
            toIdx = parseInt($toSel.val(), 10);
            var clamped = false;

            if (fromIdx > toIdx) {
                if (changedSource === 'from') {
                    toIdx = fromIdx;
                } else {
                    fromIdx = toIdx;
                }
                clamped = true;
            }

            if (toIdx - fromIdx > 11) {
                if (changedSource === 'from') {
                    toIdx = fromIdx + 11;
                    if (toIdx > maxIdx) {
                        toIdx = maxIdx;
                        fromIdx = toIdx - 11;
                    }
                } else {
                    fromIdx = toIdx - 11;
                }
                clamped = true;
            }

            populateSelectOptions($fromSel, fromIdx);
            populateSelectOptions($toSel, toIdx);

            if (clamped) {
                showToast(lbl("VAS_208_RangeLimited12Months", "Range limited to 12 months"));
            }

            loadTrendData();
        }

        // VAS163 2026-12-10: at most one automatic reload per user action, so a range that cannot
        // settle never loops.
        var reloadedForSnap = false;

        var pendingLoads = 0; // VAS163 2026-12-10: the busy overlay stays up through an automatic reload

        function loadTrendData() {
            pendingLoads++;
            showBusy(true);

            var fromYM = idxToYearMonth(fromIdx);
            var toYM = idxToYearMonth(toIdx);

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_208_MonthlyPOTrendWidget/GetTrendData',
                type: 'GET',
                data: {
                    fromYear: fromYM.year,
                    fromMonth: fromYM.month,
                    toYear: toYM.year,
                    toMonth: toYM.month
                },
                cache: false,
                success: function (res) {
                    var data = parseResponse(res);
                    if (data && data.error) {
                        showToast(lbl("Error", "Error loading data"));
                    }
                    if (data && data.series) {
                        trendSeries = data.series;
                        if (data.currency) {
                            currencyInfo = data.currency;
                        }
                        // Restrict the From/To pickers to months that actually
                        // hold PO data (server reports them; falls back to the
                        // calendar range when absent).
                        if (data.availableMonths && data.availableMonths.length > 0) {
                            availableMonths = data.availableMonths;
                            // VAS163 2026-12-10: the snapped range differs from the one just loaded ->
                            // load it, so the bars match the pickers and the subtitle.
                            if (refreshFilterOptions() && !reloadedForSnap) {
                                reloadedForSnap = true;
                                loadTrendData();
                                return;
                            }
                        }
                    } else {
                        trendSeries = [];
                    }
                    renderChart();
                },
                error: function () {
                    trendSeries = [];
                    renderChart();
                },
                complete: function () {
                    pendingLoads = Math.max(0, pendingLoads - 1);
                    if (pendingLoads === 0) { showBusy(false); }
                }
            });
        }

        function renderChart() {
            if (!$plot || !$axis) { return; }

            var curSym = currencyInfo.symbol || currencyInfo.iso || ''; // VAS163 2026-11-10: browser locale (6-Nov retest2).
            var fromLabel = idxToLabel(fromIdx);
            var toLabel = idxToLabel(toIdx);
            var monthCount = toIdx - fromIdx + 1; // VAS163 2026-12-10: the selected range (the series now always matches it)

            var subTxt = fromLabel + ' – ' + toLabel + ' · ' + monthCount + ' ' + lbl("VAS_208_Months", "months") + ' · ' + lbl("VAS_208_POValueIn", "PO value in") + ' ' + curSym;
            $subLabel.text(subTxt);

            if (!trendSeries || trendSeries.length === 0) {
                $plot.html('<div class="vas-mpt-empty">' + escapeHtml(lbl("VAS_208_NoPOsFoundForMonth", "No purchase orders found for this period")) + '</div>');
                $axis.empty();
                return;
            }

            // Find maximum value to scale columns
            var maxVal = 0;
            for (var i = 0; i < trendSeries.length; i++) {
                if (trendSeries[i].value > maxVal) {
                    maxVal = trendSeries[i].value;
                }
            }

            var scaleCeiling = (maxVal > 0 ? maxVal : 1) * 1.18;

            var plotHtml = '';
            var axisHtml = '';

            for (var j = 0; j < trendSeries.length; j++) {
                var item = trendSeries[j];
                var mColorIdx = (item.month - 1) % 12;
                var palette = MONTH_TINTS[mColorIdx];
                var heightPct = maxVal > 0 ? Math.round((item.value / scaleCeiling) * 100) : 0;
                if (item.value > 0 && heightPct < 4) { heightPct = 4; } // minimum legible height

                // VAS163 2026-11-10: browser locale (6-Nov retest2). Bar value and month labels built client-side.
                // VAS163 2026-11-12: bar label = culture compact magnitude for every value (currency is named in the
                // subtitle); was a fixed 1e3 threshold + whole-unit rounding.
                // VAS163 2026-12-10: with the currency and its precision, as VAS_277 ("₹36.82K").
                var valDisplay = formatBarAmount(item.value > 0 ? item.value : 0);
                var itemLabel = ymLabel(item.year, item.month);
                var itemShort = ymShort(item.year, item.month);

                var tip = itemLabel + ' — ' + formatCompactMoney(item.value, curSym);

                plotHtml +=
                    '<button type="button" class="vas-mpt-colwrap" data-year="' + item.year + '" data-month="' + item.month + '" title="' + escapeHtml(tip) + '">' +
                        '<span class="vas-mpt-colval">' + escapeHtml(valDisplay) + '</span>' +
                        '<span class="vas-mpt-col" style="height:' + heightPct + '%; background:' + palette[0] + '; border-top-color:' + palette[1] + '"></span>' +
                    '</button>';

                axisHtml += '<span title="' + escapeHtml(itemLabel) + '">' + escapeHtml(itemShort) + '</span>';
            }

            $plot.html(plotHtml);
            $axis.html(axisHtml);
        }

        /* ============================================================
           MODAL / DRILL-DOWN SYSTEM
           ============================================================ */

        function ensureModalShell() {
            if ($mask && $mask[0]) { return; }

            $mask = $(
                '<div class="vas-mpt-mask" role="dialog" aria-modal="true">' +
                    '<div class="vas-mpt-modal">' +
                        '<div class="vas-mpt-modal-head">' +
                            '<div class="vas-mpt-modal-head-left">' +
                                '<button type="button" class="vas-mpt-xbtn vas-mpt-back-btn" aria-label="' + escapeHtml(lbl("VAS_Back", "Back")) + '" style="display:none;">' +
                                    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>' +
                                '</button>' +
                                '<div class="vas-mpt-modal-htxt">' +
                                    '<h2 class="vas-mpt-modal-title"></h2>' +
                                    '<div class="vas-mpt-modal-msub"></div>' +
                                '</div>' +
                            '</div>' +
                            '<div class="vas-mpt-modal-hact">' +
                                '<button type="button" class="vas-mpt-xbtn vas-mpt-close-btn" aria-label="' + escapeHtml(lbl("VAS_Close", "Close")) + '">' +
                                    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
                                '</button>' +
                            '</div>' +
                        '</div>' +
                        '<div class="vas-mpt-modal-body"></div>' +
                        '<div class="vas-mpt-modal-foot"></div>' +
                    '</div>' +
                '</div>'
            );

            $modal = $mask.find('.vas-mpt-modal');

            $mask.find('.vas-mpt-close-btn').on('click', closeModal);
            $mask.find('.vas-mpt-back-btn').on('click', backModal);

            $('body').append($mask);
        }

        function openModalView(cfg, isBackNav) {
            ensureModalShell();

            if (!isBackNav) {
                if (cfg.isChild && currentModalCfg) {
                    modalHistoryStack.push(currentModalCfg);
                } else if (!cfg.isChild) {
                    modalHistoryStack = [];
                }
                currentModalCfg = cfg;
            }

            var hasBack = modalHistoryStack.length > 0;
            $mask.find('.vas-mpt-back-btn').toggle(hasBack);

            $modal.toggleClass('vas-mpt-modal-md', !!cfg.isMedium);
            $modal.find('.vas-mpt-modal-title').text(cfg.title || '');
            $modal.find('.vas-mpt-modal-msub').text(cfg.subtitle || '');
            $modal.find('.vas-mpt-modal-body').html(cfg.body || '');
            // VAS163 2026-11-13: Row 302 - no bottom Close button: the X in the header is the one close control.
            $modal.find('.vas-mpt-modal-foot').html(cfg.foot || '<span class="vas-mpt-foot-note"></span>');

            $modal.find('.vas-mpt-close-action').on('click', closeModal);

            if (cfg.onRender) {
                cfg.onRender($modal);
            }

            $mask.addClass('vas-mpt-mask-open');
        }

        function backModal() {
            var prevCfg = modalHistoryStack.pop();
            if (!prevCfg) {
                closeModal();
                return;
            }
            currentModalCfg = prevCfg;
            openModalView(prevCfg, true);
        }

        function closeModal() {
            if ($mask) {
                $mask.removeClass('vas-mpt-mask-open');
            }
            modalHistoryStack = [];
            currentModalCfg = null;
        }

        // Canonical Home/Landing-page zoom handling (2026-09-30, per user-supplied reference
        // pattern): $self.windowNo >= 0 means this widget is hosted inside an actual window tab,
        // so the host's own tab-panel router relays the value change; otherwise (Home dashboard
        // placement, windowNo < 0) VAS.ZoomUtil.zoomToRecord resolves and opens the window
        // directly, caching the resolved window id so repeat clicks skip re-resolving it by name.
        // Was: an unconditional widgetFirevalueChanged call with no windowNo check - on Home page
        // placement (no listener attached) this silently no-ops instead of throwing, so the
        // try/catch fallback below it never ran and the click did nothing at all.
        var poZoomWindowId = 0;

        function zoomToPurchaseOrder(orderId) {
            if (!orderId) { return; }
            // Navigating away must dismiss the popup: the record opens behind it
            // otherwise, leaving the dialog stranded over the window it just opened.
            closeModal();
            if ($self.windowNo >= 0) {
                var windowParam = {
                    "TabWhereClause": "C_Order.C_Order_ID=" + orderId,
                    "TabLayout": "Y",
                    "TabIndex": "0"
                };
                $self.widgetFirevalueChanged(windowParam);
            } else {
                VAS.ZoomUtil.zoomToRecord("C_Order_ID", orderId, poZoomWindowId, "VAS_PurchaseOrder", "Purchase Order") /* VAS163 2026-11-12: old window name passed so the util can fall back */
                    .done(function (id) {
                        if (id > 0) { poZoomWindowId = id; }
                    });
            }
        }

        /* Drill-down: Month PO List */
        function openMonthPODrilldown(year, month) {
            var monthLabel = ymLabel(year, month); // VAS163 2026-11-10: browser locale (6-Nov retest2).
            var title = lbl("VAS_PurchaseOrders", "Purchase Orders") + ' — ' + monthLabel;
            var sub = lbl("VAS_208_AllPOsRaisedInSelectedMonth", "All POs raised in the selected month");

            showBusy(true);

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_208_MonthlyPOTrendWidget/GetMonthPODrilldown',
                type: 'GET',
                data: { year: year, month: month },
                cache: false,
                success: function (res) {
                    var data = parseResponse(res);
                    // A server-side failure returns { error: ... } with no records. Rendering it
                    // as an empty list would tell the user this month has no POs, which is a lie.
                    if (data.error) {
                        showToast(lbl("Error", "Error loading data"));
                        return;
                    }
                    var records = data.records || [];
                    var poCount = data.poCount || records.length;
                    var poVal = data.poValue || 0;
                    var vendorCount = data.vendorCount || 0;
                    var avgPoVal = data.avgPoValue || 0;
                    var sym = (data.currency && data.currency.symbol) ? data.currency.symbol : currencyInfo.symbol;

                    renderMonthPOModal(title, sub, monthLabel, records, poCount, poVal, vendorCount, avgPoVal, sym, year, month);
                },
                error: function () {
                    showToast(lbl("Error", "Error loading data"));
                },
                complete: function () {
                    showBusy(false);
                }
            });
        }

        function renderMonthPOModal(title, subtitle, monthLabel, records, poCount, poVal, vendorCount, avgPoVal, curSym, year, month) {
        // Rows per page in the modal table. The stylesheet sizes the table body to
        // exactly this many rows (--vas-mpt-rows), so the two must stay in step.
            var PAGE_SIZE = 6;
            var curPage = 0;
            var totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));

            function buildBodyHtml() {
                var statsHtml =
                    '<div class="vas-mpt-mstats">' +
                        '<div class="vas-mpt-mstat"><div class="l">' + escapeHtml(lbl("VAS_208_POCount", "PO count")) + '</div><div class="v">' + formatNumber(poCount) + '</div></div>' +
                        '<div class="vas-mpt-mstat"><div class="l">' + escapeHtml(lbl("VAS_POValue", "PO value")) + '</div><div class="v">' + formatCompactMoney(poVal, curSym) + '</div></div>' +
                        '<div class="vas-mpt-mstat"><div class="l">' + escapeHtml(lbl("VAS_208_Vendors", "Vendors")) + '</div><div class="v">' + formatNumber(vendorCount) + '</div></div>' +
                        '<div class="vas-mpt-mstat"><div class="l">' + escapeHtml(lbl("VAS_208_AvgPOValue", "Avg PO value")) + '</div><div class="v">' + formatCompactMoney(avgPoVal, curSym) + '</div></div>' +
                    '</div>' +
                    '<div class="vas-mpt-msec">' + escapeHtml(lbl("VAS_PurchaseOrders", "Purchase Orders")) + '</div>' +
                    '<div class="vas-mpt-mtwrap" id="vas-mpt-table-wrap">' +
                        '<div class="vas-mpt-mtbl">' +
                            '<div class="vas-mpt-mrow vas-mpt-mhead" style="grid-template-columns: minmax(0, 0.32fr) minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1.7fr) minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 0.9fr) minmax(0, 1.05fr) minmax(0, 1.1fr);">' +
                                '<span class="vas-mpt-cell center"></span>' +
                                '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_PONo", "PO No")) + '">' + escapeHtml(lbl("VAS_PONo", "PO No")) + '</span>' +
                                '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_PODate", "PO date")) + '">' + escapeHtml(lbl("VAS_PODate", "PO date")) + '</span>' +
                                '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_Vendor", "Vendor")) + '">' + escapeHtml(lbl("VAS_Vendor", "Vendor")) + '</span>' +
                                '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_Warehouse", "Warehouse")) + '">' + escapeHtml(lbl("VAS_Warehouse", "Warehouse")) + '</span>' +
                                '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_Representative", "Representative")) + '">' + escapeHtml(lbl("VAS_Representative", "Representative")) + '</span>' +
                                '<span class="vas-mpt-cell right" title="' + escapeHtml(lbl("VAS_Value", "Value")) + '">' + escapeHtml(lbl("VAS_Value", "Value")) + '</span>' +
                                '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_Delivery", "Delivery")) + '">' + escapeHtml(lbl("VAS_Delivery", "Delivery")) + '</span>' +
                                '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_Status", "Status").replace(/\s*:\s*$/, '')) + '">' + escapeHtml(lbl("VAS_Status", "Status").replace(/\s*:\s*$/, '')) + '</span>' +
                            '</div>' +
                            '<div class="vas-mpt-mbody" id="vas-mpt-rows-container"></div>' +
                        '</div>' +
                        '<div class="vas-mpt-mtfoot" id="vas-mpt-foot-container"></div>' +
                    '</div>';
                return statsHtml;
            }

            function renderRows($modalRoot) {
                var start = curPage * PAGE_SIZE;
                var slice = records.slice(start, start + PAGE_SIZE);
                var rowsHtml = '';

                if (slice.length === 0) {
                    rowsHtml = '<div class="vas-mpt-empty" style="padding: 2em 0;">' + escapeHtml(lbl("VAS_208_NoPOsFoundForMonth", "No purchase orders found for this month")) + '</div>';
                } else {
                    for (var i = 0; i < slice.length; i++) {
                        var p = slice[i];
                        var poValFormatted = formatCompactMoney(p.value, curSym);
                        rowsHtml +=
                            '<div class="vas-mpt-mrow" style="grid-template-columns: minmax(0, 0.32fr) minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1.7fr) minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 0.9fr) minmax(0, 1.05fr) minmax(0, 1.1fr);">' +
                                '<span class="vas-mpt-cell center"><button type="button" class="vas-mpt-iconbtn vas-mpt-lines-btn" data-id="' + p.orderId + '" data-no="' + escapeHtml(p.poNo) + '" title="' + escapeHtml(lbl("VAS_Lines", "Lines")) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg></button></span>' +
                                '<span class="vas-mpt-cell"><button type="button" class="vas-mpt-lnk vas-mpt-zoom-btn" data-id="' + p.orderId + '" title="' + escapeHtml(p.poNo) + '">' + escapeHtml(p.poNo) + '</button></span>' +
                                '<span class="vas-mpt-cell vas-mpt-c-std" title="' + escapeHtml(formatIsoDate(p.orderDate) || '—') + '">' + escapeHtml(formatIsoDate(p.orderDate) || '—') + '</span>' +
                                '<span class="vas-mpt-cell vas-mpt-c-std" title="' + escapeHtml(p.vendor) + '">' + escapeHtml(p.vendor) + '</span>' +
                                '<span class="vas-mpt-cell vas-mpt-c-std" title="' + escapeHtml(p.warehouse) + '">' + escapeHtml(p.warehouse) + '</span>' +
                                '<span class="vas-mpt-cell vas-mpt-c-std" title="' + escapeHtml(p.rep) + '">' + escapeHtml(p.rep) + '</span>' +
                                '<span class="vas-mpt-cell right vas-mpt-c-emph" title="' + escapeHtml(poValFormatted) + '">' + escapeHtml(poValFormatted) + '</span>' +
                                '<span class="vas-mpt-cell"><span class="vas-mpt-chip ' + p.deliveryChip + '" title="' + escapeHtml(p.deliveryStatus) + '">' + escapeHtml(p.deliveryStatus) + '</span></span>' +
                                '<span class="vas-mpt-cell"><span class="vas-mpt-chip ' + p.statusChip + '" title="' + escapeHtml(p.statusLabel) + '">' + escapeHtml(p.statusLabel) + '</span></span>' +
                            '</div>';
                    }
                }

                $modalRoot.find('#vas-mpt-rows-container').html(rowsHtml);

                var showingTxt = records.length === 0 ? '' :
                    lbl("VAS_Showing", "Showing") + ' ' + (start + 1) + '–' + (start + slice.length) + ' ' + lbl("VAS_Of", "of") + ' ' + records.length;

                var footHtml =
                    '<span class="helper">' + escapeHtml(showingTxt) + '</span>' +
                    (totalPages > 1 ?
                        '<span class="vas-mpt-pager">' +
                            '<button type="button" class="vas-mpt-pbtn vas-mpt-prev-btn"' + (curPage === 0 ? ' disabled' : '') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg></button>' +
                            '<span class="vas-mpt-ptxt">' + (curPage + 1) + ' ' + lbl("VAS_Of", "of") + ' ' + totalPages + '</span>' +
                            '<button type="button" class="vas-mpt-pbtn vas-mpt-next-btn"' + (curPage >= totalPages - 1 ? ' disabled' : '') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg></button>' +
                        '</span>' : '<span></span>');

                $modalRoot.find('#vas-mpt-foot-container').html(footHtml);

                // Wire action clicks
                $modalRoot.find('.vas-mpt-zoom-btn').on('click', function () {
                    var orderId = parseInt($(this).attr('data-id'), 10);
                    zoomToPurchaseOrder(orderId);
                });

                $modalRoot.find('.vas-mpt-lines-btn').on('click', function () {
                    var orderId = parseInt($(this).attr('data-id'), 10);
                    var poNo = $(this).attr('data-no');
                    openPOLinesDrilldown(orderId, poNo, curSym);
                });

                $modalRoot.find('.vas-mpt-prev-btn').on('click', function () {
                    if (curPage > 0) {
                        curPage--;
                        renderRows($modalRoot);
                    }
                });

                $modalRoot.find('.vas-mpt-next-btn').on('click', function () {
                    if (curPage < totalPages - 1) {
                        curPage++;
                        renderRows($modalRoot);
                    }
                });
            }

            openModalView({
                isChild: false,
                isMedium: false,
                title: title,
                subtitle: subtitle,
                body: buildBodyHtml(),
                // VAS163 2026-11-13: Row 302 - bottom Close removed; the header X is the only close control.
                foot: '<span class="vas-mpt-foot-note">' + records.length + ' ' + lbl("VAS_PurchaseOrders", "purchase orders") + '</span>',
                onRender: function ($m) {
                    renderRows($m);
                }
            });
        }

        /* Drill-down: PO Lines child modal */
        function openPOLinesDrilldown(orderId, poNo, curSym) {
            showBusy(true);

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_208_MonthlyPOTrendWidget/GetPOLineDetails',
                type: 'GET',
                data: { orderId: orderId },
                cache: false,
                success: function (res) {
                    var data = parseResponse(res);
                    if (data.error) {
                        showToast(lbl("Error", "Error loading line details"));
                        return;
                    }
                    var lines = data.lines || [];
                    renderPOLinesModal(orderId, poNo, lines, curSym);
                },
                error: function () {
                    showToast(lbl("Error", "Error loading line details"));
                },
                complete: function () {
                    showBusy(false);
                }
            });
        }

        function renderPOLinesModal(orderId, poNo, lines, curSym) {
            var title = lbl("VAS_Lines", "Lines") + ' · ' + poNo;
            var sub = lbl("VAS_PurchaseOrderLines", "Purchase order lines");
            var PAGE_SIZE = 10;
            var curPage = 0;
            var totalPages = Math.max(1, Math.ceil(lines.length / PAGE_SIZE));

            var totalOrdered = 0;
            var totalPending = 0;
            var totalAmt = 0;
            // VAS163 2026-11-12: line rate / amount are in the order's own currency (sent by GetPOLineDetails);
            // they were shown with the base currency symbol.
            var l0 = lines[0] || {};
            var lnSym = l0.currencyIso ? (l0.currencySymbol || '') : curSym;
            var lnIso = l0.currencyIso ? l0.currencyIso : (currencyInfo.iso || '');
            var lnPrec = l0.currencyIso ? l0.currencyPrecision : currencyInfo.precision;
            for (var k = 0; k < lines.length; k++) {
                // Qty ordered / Qty pending summary cards count Item-type products only (2026-09-30,
                // user request; ordered brought in line with pending 2026-10-08) - a charge/non-Item
                // line is never delivered, so it has no meaningful ordered or pending quantity.
                if (!lines[k].isNonStock) {
                    totalOrdered += (lines[k].qtyOrdered || 0);
                    totalPending += (lines[k].qtyPending || 0);
                }
                totalAmt += (lines[k].amount || 0);
            }

            function buildLinesBodyHtml() {
                return '<div class="vas-mpt-mstats">' +
                    '<div class="vas-mpt-mstat"><div class="l">' + escapeHtml(lbl("VAS_Lines", "Lines")) + '</div><div class="v">' + lines.length + '</div></div>' +
                    '<div class="vas-mpt-mstat"><div class="l">' + escapeHtml(lbl("VAS_Ordered", "Qty ordered")) + '</div><div class="v">' + formatNumber(totalOrdered) + '</div></div>' +
                    '<div class="vas-mpt-mstat"><div class="l">' + escapeHtml(lbl("VAS_Pending", "Qty pending")) + '</div><div class="v">' + formatNumber(totalPending) + '</div></div>' +
                    '<div class="vas-mpt-mstat"><div class="l">' + escapeHtml(lbl("VAS_POValue", "PO value")) + '</div><div class="v">' + escapeHtml(formatCompactMoney(totalAmt, lnSym, lnIso, lnPrec)) + '</div></div>' +
                '</div>' +
                '<div class="vas-mpt-msec">' + escapeHtml(lbl("VAS_PurchaseOrderLines", "Purchase order lines")) + '</div>' +
                '<div class="vas-mpt-mtwrap">' +
                    '<div class="vas-mpt-mtbl">' +
                        '<div class="vas-mpt-mrow vas-mpt-mhead" style="grid-template-columns: minmax(0, 0.3fr) minmax(0, 1.5fr) minmax(0, 1.2fr) minmax(0, 0.5fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 0.9fr) minmax(0, 1fr);">' +
                            '<span class="vas-mpt-cell right">#</span>' +
                            '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_Product", "Product")) + '">' + escapeHtml(lbl("VAS_Product", "Product")) + '</span>' +
                            '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_Attribute", "Attribute")) + '">' + escapeHtml(lbl("VAS_Attribute", "Attribute")) + '</span>' +
                            '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_UOM", "UoM")) + '">' + escapeHtml(lbl("VAS_UOM", "UoM")) + '</span>' +
                            '<span class="vas-mpt-cell right" title="' + escapeHtml(lbl("VAS_Ordered", "Ordered")) + '">' + escapeHtml(lbl("VAS_Ordered", "Ordered")) + '</span>' +
                            '<span class="vas-mpt-cell right" title="' + escapeHtml(lbl("VAS_Received", "Received")) + '">' + escapeHtml(lbl("VAS_Received", "Received")) + '</span>' +
                            '<span class="vas-mpt-cell right" title="' + escapeHtml(lbl("VAS_Pending", "Pending")) + '">' + escapeHtml(lbl("VAS_Pending", "Pending")) + '</span>' +
                            '<span class="vas-mpt-cell right" title="' + escapeHtml(lbl("VAS_Rate", "Rate")) + '">' + escapeHtml(lbl("VAS_Rate", "Rate")) + '</span>' +
                            '<span class="vas-mpt-cell right" title="' + escapeHtml(lbl("VAS_Amount", "Amount")) + '">' + escapeHtml(lbl("VAS_Amount", "Amount")) + '</span>' +
                            '<span class="vas-mpt-cell" title="' + escapeHtml(lbl("VAS_LineStatus", "Line status")) + '">' + escapeHtml(lbl("VAS_LineStatus", "Line status")) + '</span>' +
                        '</div>' +
                        '<div class="vas-mpt-mbody" id="vas-mpt-line-rows-container"></div>' +
                    '</div>' +
                    '<div class="vas-mpt-mtfoot" id="vas-mpt-line-foot-container"></div>' +
                '</div>';
            }

            function renderLineRows($mRoot) {
                var start = curPage * PAGE_SIZE;
                var slice = lines.slice(start, start + PAGE_SIZE);
                var html = '';

                if (slice.length === 0) {
                    html = '<div class="vas-mpt-empty" style="padding: 2em 0;">' + escapeHtml(lbl("VAS_208_NoPOsFoundForMonth", "No lines found")) + '</div>';
                } else {
                    for (var i = 0; i < slice.length; i++) {
                        var l = slice[i];
                        html +=
                            '<div class="vas-mpt-mrow" style="grid-template-columns: minmax(0, 0.3fr) minmax(0, 1.5fr) minmax(0, 1.2fr) minmax(0, 0.5fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 0.9fr) minmax(0, 1fr);">' +
                                '<span class="vas-mpt-cell right vas-mpt-c-std">' + l.lineNo + '</span>' +
                                '<span class="vas-mpt-cell vas-mpt-c-prim" title="' + escapeHtml(l.product) + '">' + escapeHtml(l.product) + '</span>' +
                                '<span class="vas-mpt-cell vas-mpt-c-std" title="' + escapeHtml(l.attribute) + '">' + escapeHtml(l.attribute) + '</span>' +
                                '<span class="vas-mpt-cell vas-mpt-c-std" title="' + escapeHtml(l.uom) + '">' + escapeHtml(l.uom) + '</span>' +
                                '<span class="vas-mpt-cell right" title="' + formatNumber(l.qtyOrdered) + '">' + formatNumber(l.qtyOrdered) + '</span>' +
                                '<span class="vas-mpt-cell right" title="' + nsDash(l, formatNumber(l.qtyDelivered)) + '">' + nsDash(l, formatNumber(l.qtyDelivered)) + '</span>' +
                                '<span class="vas-mpt-cell right vas-mpt-c-prim" title="' + nsDash(l, formatNumber(l.qtyPending)) + '">' + nsDash(l, formatNumber(l.qtyPending)) + '</span>' +
                                // VAS163 2026-11-12: document currency via VAS.formatAmountByBrowser (was curSym + ' ' + number).
                                '<span class="vas-mpt-cell right" title="' + escapeHtml(formatFullMoney(l.rate, lnSym, lnIso, lnPrec)) + '">' + escapeHtml(formatFullMoney(l.rate, lnSym, lnIso, lnPrec)) + '</span>' +
                                '<span class="vas-mpt-cell right vas-mpt-c-emph" title="' + escapeHtml(formatCompactMoney(l.amount, lnSym, lnIso, lnPrec)) + '">' + escapeHtml(formatCompactMoney(l.amount, lnSym, lnIso, lnPrec)) + '</span>' +
                                '<span class="vas-mpt-cell"><span class="vas-mpt-chip ' + l.statusChip + '" title="' + escapeHtml(nsDash(l, l.status)) + '">' + escapeHtml(nsDash(l, l.status)) + '</span></span>' +
                            '</div>';
                    }
                }

                $mRoot.find('#vas-mpt-line-rows-container').html(html);

                var showingTxt = lines.length === 0 ? '' :
                    lbl("VAS_Showing", "Showing") + ' ' + (start + 1) + '–' + (start + slice.length) + ' ' + lbl("VAS_Of", "of") + ' ' + lines.length;

                var footHtml =
                    '<span class="helper">' + escapeHtml(showingTxt) + '</span>' +
                    (totalPages > 1 ?
                        '<span class="vas-mpt-pager">' +
                            '<button type="button" class="vas-mpt-pbtn vas-mpt-l-prev"' + (curPage === 0 ? ' disabled' : '') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg></button>' +
                            '<span class="vas-mpt-ptxt">' + (curPage + 1) + ' ' + lbl("VAS_Of", "of") + ' ' + totalPages + '</span>' +
                            '<button type="button" class="vas-mpt-pbtn vas-mpt-l-next"' + (curPage >= totalPages - 1 ? ' disabled' : '') + '><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg></button>' +
                        '</span>' : '<span></span>');

                $mRoot.find('#vas-mpt-line-foot-container').html(footHtml);

                $mRoot.find('.vas-mpt-l-prev').on('click', function () {
                    if (curPage > 0) {
                        curPage--;
                        renderLineRows($mRoot);
                    }
                });

                $mRoot.find('.vas-mpt-l-next').on('click', function () {
                    if (curPage < totalPages - 1) {
                        curPage++;
                        renderLineRows($mRoot);
                    }
                });
            }

            openModalView({
                isChild: true,
                isMedium: true,
                title: title,
                subtitle: sub,
                body: buildLinesBodyHtml(),
                // VAS163 2026-11-13: Row 302 - bottom Back / Close removed; the header back arrow and X are the only controls.
                foot: '<span class="vas-mpt-foot-note">' + poNo + '</span>',
                onRender: function ($m) {
                    renderLineRows($m);
                }
            });
        }

        /* Lifecycle methods */
        this.Initalize = function () {
            buildWidget();
            loadTrendData();
        };

        this.refreshWidget = function () {
            reloadedForSnap = false;
            loadTrendData();
        };

        this.getRoot = function () {
            return $root;
        };

        this.disposeComponent = function () {
            closeModal();
            if ($toast) { $toast.remove(); $toast = null; }
            if ($mask) { $mask.remove(); $mask = null; }
            $root.remove();
        };
    };

    VAS.VAS_208_MonthlyPOTrendWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) {
            this.listener.widgetFirevalueChanged(value);
        }
    };

    VAS.VAS_208_MonthlyPOTrendWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_208_MonthlyPOTrendWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_208_MonthlyPOTrendWidget.prototype.widgetSizeChange = function (height, width) { };

    VAS.VAS_208_MonthlyPOTrendWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_208_MonthlyPOTrendWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) {
            this.frame.dispose();
        }
        this.frame = null;
    };


    /* A charge line, or a product that is not of Item type, is never received:
       received, pending and line status render as a dash instead of a figure. */
    function nsDash(l, v) {
        return (l && (l.IsNonStock || l.isNonStock)) ? '–' : v;
    }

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
