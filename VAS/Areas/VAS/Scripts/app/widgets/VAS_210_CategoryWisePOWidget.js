/**
 * VAS_210_CategoryWisePOWidget
 * 2x2 Category Wise PO Donut Widget for Purchase Order dashboard.
 * Displays monthly converted PO line value grouped by M_Product_Category (top 3 + Other),
 * with interactive donut hover/click, Category Drill-down Modal, and PO Lines Modal.
 *
 * Summary Message Table
 *  # | Current Text                          | Message Key
 * ---+---------------------------------------+------------------------------------
 *  1 | Category wise PO                      | VAS_210_CategoryWisePO
 *  2 | Total PO value                        | VAS_210_TotalPOValue
 *  3 | Category value                        | VAS_210_CategoryValue
 *  4 | Share                                 | VAS_210_Share
 *  5 | POs                                   | VAS_210_POs
 *  6 | Vendors                               | VAS_210_Vendors
 *  7 | Purchase orders in this category      | VAS_210_PurchaseOrdersInCategory
 *  8 | Purchase order lines                  | VAS_210_PurchaseOrderLines
 *  9 | Showing                               | VAS_210_Showing
 * 10 | of                                    | VAS_210_Of
 * 11 | Page                                  | VAS_210_Page
 * 12 | Close                                 | VAS_210_Close
 * 13 | Back                                  | VAS_210_Back
 * 14 | PO No                                 | VAS_210_PONo
 * 15 | PO date                               | VAS_210_PODate
 * 16 | Vendor                                | VAS_210_Vendor
 * 17 | Warehouse                             | VAS_210_Warehouse
 * 18 | Representative                        | VAS_210_Representative
 * 19 | Value                                 | VAS_210_Value
 * 20 | Delivery                              | VAS_210_Delivery
 * 21 | Status                                | VAS_210_Status
 * 22 | Product                               | VAS_210_Product
 * 23 | Attribute                             | VAS_210_Attribute
 * 24 | UoM                                   | VAS_210_UoM
 * 25 | Ordered                               | VAS_210_Ordered
 * 26 | Received                              | VAS_210_Received
 * 27 | Pending                               | VAS_210_Pending
 * 28 | Rate                                  | VAS_210_Rate
 * 29 | Amount                                | VAS_210_Amount
 * 30 | Line status                           | VAS_210_LineStatus
 * 31 | Lines                                 | VAS_210_Lines
 * 32 | Qty ordered                           | VAS_210_QtyOrdered
 * 33 | Qty pending                           | VAS_210_QtyPending
 * 34 | No purchase orders for this period.   | VAS_210_NoData
 * 35 | select a PO number to open record     | VAS_210_SelectPOToOpen
 * 36 | Other                                 | VAS_210_Other
 * 37 | Uncategorised                         | VAS_210_Uncategorised
 * 38 | Loading...                            | VAS_210_Loading
 * 39 | Purchase order                        | VAS_210_PurchaseOrder
 * 40 | Category purchase orders              | VAS_210_CategoryPurchaseOrders
 * 41 | % of PO value                         | VAS_210_OfPOValue
 * 42 | Error loading lines.                  | VAS_210_ErrorLoadingLines
 * 43 | No lines available.                   | VAS_210_NoLinesAvailable
 * 44 | lines of                              | VAS_210_LinesOf
 * 45 | PO value                              | VAS_210_POValue
 * 46 | Month                                 | VAS_210_Month
 * 47 | Year                                  | VAS_210_Year
 * 48 | Previous                              | VAS_210_Previous
 * 49 | Next                                  | VAS_210_Next
 * 50 | View lines of                         | VAS_210_ViewLinesOf
 * 51 | Open record                           | VAS_210_OpenRecord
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

    VAS.VAS_210_CategoryWisePOWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas-cpow-root">');
        var $card;
        var $monthSelect;
        var $yearSelect;
        var $donutWrap;
        var $donutSvg;
        var $donutCtr;
        var $busy;
        var $modal;

        var now = new Date();
        var selectedMonth = now.getMonth() + 1;
        var selectedYear = now.getFullYear();

        var categoriesData = [];
        var monthTotalValue = 0;
        var curSymbol = ""; // VAS163 2026-11-10: browser locale (6-Nov retest2).
        var curIso = "";
        var stdPrecision = null; // VAS163 2026-11-12: from the server, no fixed default
        var lineCur = null;      // VAS163 2026-11-12: { iso, symbol, precision } of the open PO's own currency

        var modalStack = [];
        var currentModalConfig = null;

        // VAS163 2026-11-12: unused English month-name arrays removed (month labels go through Intl).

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
            if (typeof data === 'string') { data = JSON.parse(data); }
            if (typeof data === 'string') { data = JSON.parse(data); }
            return data || {};
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: compact KPI amounts in the base currency via VAS.formatAmountByBrowser (server ISO +
        // precision); the browser culture places the symbol (was curSymbol + " " + compact number).
        function formatCurrency(val) {
            return VAS.formatAmountByBrowser(Number(val || 0), curIso || "", stdPrecision, { compact: true, symbol: curSymbol || "" });
        }

        function formatNumber(val) {
            var num = Number(val || 0);
            return num.toLocaleString(window.navigator.language);
        }

        // VAS163 2026-11-12: share percentages and line rate/amount as browser-locale numbers
        // (were raw server numbers concatenated with '%', and compact K/M for line values).
        function formatPctNumber(val) {
            // VAS163 2026-12-02: Sr 201 always 2 decimals (centre label, segment tooltip, pop-up share); the server
            // rounds each share to 2 decimals from the exact values with the residue on the largest segment.
            return Number(val || 0).toLocaleString(window.navigator.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }

        function formatPct(val) {
            return formatPctNumber(val) + '%';
        }

        // VAS163 2026-11-12: full amount via VAS.formatAmountByBrowser; cur = { iso, symbol, precision } of the
        // order's own currency (PO lines), omitted -> base currency. Was curSymbol + " " + locale number.
        function formatAmountFull(val, cur) {
            var c = cur || { iso: curIso, symbol: curSymbol, precision: stdPrecision };
            return VAS.formatAmountByBrowser(Number(val || 0), c.iso || "", c.precision, { symbol: c.symbol || "" });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function periodLabel() {
            return new Date(selectedYear, selectedMonth - 1, 1).toLocaleDateString(window.navigator.language, { month: 'short', year: 'numeric' });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatIsoDate(iso) {
            var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
            if (!m) { return ""; }
            return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
                .toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' });
        }

        function showBusy(show) {
            if (!$busy || !$busy[0]) { return; }
            $busy.toggleClass('vas-cpow-hidden', !show);
        }

        this.Initalize = function () {
            createWidget();
            setupWidgetSizeObserver();
            loadCategoryData();
        };

        /* Publishes the widget's own width as --widget-inline-size so the type scale
           (and with it the donut's surroundings) tracks this widget rather than the
           dashboard. Without it the stylesheet falls back to --dash-inline-size. */
        function setupWidgetSizeObserver() {
            if (typeof ResizeObserver === 'undefined' || !$root[0]) { return; }
            try {
                var ro = new ResizeObserver(function (entries) {
                    for (var i = 0; i < entries.length; i++) {
                        var width = entries[i].contentRect.width;
                        if (width > 0 && $root[0]) {
                            $root[0].style.setProperty('--widget-inline-size', width + 'px');
                        }
                    }
                });
                ro.observe($root[0]);
            } catch (e) { }
        }

        function createWidget() {
            var title = lbl("VAS_210_CategoryWisePO", "Category wise PO");

            $card = $(
                '<section class="vas-cpow-card vas-widget-bg">' +
                '  <div class="vas-cpow-head">' +
                '    <div class="vas-cpow-head-txt">' +
                '      <p class="vas-cpow-title" title="' + escapeHtml(title) + '">' + escapeHtml(title) + '</p>' +
                '    </div>' +
                '    <div class="vas-cpow-mfilter">' +
                '      <select class="vas-cpow-msel vas-cpow-m-sel" aria-label="' + escapeHtml(lbl("VAS_210_Month")) + '"></select>' +
                '      <select class="vas-cpow-msel vas-cpow-y-sel" aria-label="' + escapeHtml(lbl("VAS_210_Year")) + '"></select>' +
                '    </div>' +
                '  </div>' +
                '  <div class="vas-cpow-donutwrap">' +
                '    <div class="vas-cpow-donut">' +
                '      <svg viewBox="0 0 42 42" width="100%" height="100%" style="transform:rotate(-90deg);" class="vas-cpow-svg"></svg>' +
                '      <div class="vas-cpow-ctr"></div>' +
                '    </div>' +
                '  </div>' +
                '</section>'
            );

            $monthSelect = $card.find('.vas-cpow-m-sel');
            $yearSelect = $card.find('.vas-cpow-y-sel');
            $donutWrap = $card.find('.vas-cpow-donutwrap');
            $donutSvg = $card.find('.vas-cpow-svg');
            $donutCtr = $card.find('.vas-cpow-ctr');

            // Populate Month selector with full month names for arrow-less standard
            for (var m = 1; m <= 12; m++) {
                var mLabel = new Date(2000, m - 1, 1).toLocaleDateString(window.navigator.language, { month: 'long' }); // VAS163 2026-11-10: browser locale (6-Nov retest2).
                $monthSelect.append('<option value="' + m + '" ' + (m === selectedMonth ? 'selected' : '') + '>' + escapeHtml(mLabel) + '</option>');
            }

            // Populate Year selector
            var curYear = now.getFullYear();
            for (var y = curYear - 3; y <= curYear + 1; y++) {
                $yearSelect.append('<option value="' + y + '" ' + (y === selectedYear ? 'selected' : '') + '>' + y + '</option>');
            }

            $monthSelect.on('change', function () {
                selectedMonth = Number($(this).val());
                loadCategoryData();
            });

            $yearSelect.on('change', function () {
                selectedYear = Number($(this).val());
                loadCategoryData();
            });

            $root.append($card);

            $busy = $('<div class="vas-cpow-busy vas-cpow-hidden"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $root.append($busy);
        }

        function loadCategoryData() {
            showBusy(true);

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_210_CategoryWisePOWidget/GetCategoryWisePO',
                type: 'GET',
                data: { month: selectedMonth, year: selectedYear },
                cache: false,
                success: function (res) {
                    var data = parseResponse(res);
                    categoriesData = data.categories || [];
                    monthTotalValue = Number(data.totalValue || 0);
                    curSymbol = data.curSymbol || data.curIso || ""; // VAS163 2026-11-10: browser locale (6-Nov retest2).
                    curIso = data.curIso || "";
                    stdPrecision = data.stdPrecision != null ? data.stdPrecision : null; // VAS163 2026-11-12: no fixed 2
                    renderDonut();
                },
                error: function () {
                    categoriesData = [];
                    monthTotalValue = 0;
                    renderDonut();
                },
                complete: function () {
                    showBusy(false);
                }
            });
        }

        function renderDonut() {
            if (!$donutSvg || !$donutSvg[0]) { return; }

            var totalCaption = lbl("VAS_210_TotalPOValue", "Total PO value");
            var defaultCenterHtml = '<b>' + escapeHtml(formatCurrency(monthTotalValue)) + '</b><span>' + escapeHtml(totalCaption) + '</span>';

            if (!categoriesData || categoriesData.length === 0 || monthTotalValue <= 0) {
                var emptyTrack = '<circle cx="21" cy="21" r="15.9" fill="none" stroke="#EEF3F8" stroke-width="8" />';
                $donutSvg.html(emptyTrack);
                $donutCtr.html(defaultCenterHtml);
                return;
            }

            var trackCircle = '<circle cx="21" cy="21" r="15.9" fill="none" stroke="#EEF3F8" stroke-width="8" />';
            var segmentsHtml = trackCircle;
            var cumulativeOffset = 0;

            for (var i = 0; i < categoriesData.length; i++) {
                var cat = categoriesData[i];
                var pct = Number(cat.Share || 0);
                if (pct <= 0) { continue; }

                var dashArray = (pct > 0.8 ? (pct - 0.8) : pct) + ' ' + (100 - (pct > 0.8 ? (pct - 0.8) : pct));
                var strokeColor = cat.Color || '#A9D2FF';

                segmentsHtml +=
                    '<circle class="vas-cpow-seg" data-idx="' + i + '" cx="21" cy="21" r="15.9" fill="none" ' +
                    'stroke="' + strokeColor + '" stroke-width="8" ' +
                    'stroke-dasharray="' + dashArray + '" ' +
                    'stroke-dashoffset="' + (-cumulativeOffset) + '">' +
                    '<title>' + escapeHtml(cat.CategoryName) + ' — ' + formatPct(pct) + '</title>' +
                    '</circle>';

                cumulativeOffset += pct;
            }

            $donutSvg.html(segmentsHtml);
            $donutCtr.html(defaultCenterHtml);

            // Hover and click listeners
            $donutSvg.off('mouseover mouseout click');

            $donutSvg.on('mouseover', '.vas-cpow-seg', function () {
                var idx = Number($(this).data('idx'));
                var item = categoriesData[idx];
                if (!item) { return; }

                var hoverHtml = '<b>' + formatPct(item.Share) + '</b><span>' + escapeHtml(item.CategoryName) + ' · ' + escapeHtml(formatCurrency(item.CategoryValue)) + '</span>';
                $donutCtr.html(hoverHtml);
            });

            $donutSvg.on('mouseout', function () {
                $donutCtr.html(defaultCenterHtml);
            });

            $donutSvg.on('click', '.vas-cpow-seg', function () {
                var idx = Number($(this).data('idx'));
                var item = categoriesData[idx];
                if (!item) { return; }

                openCategoryModal(item);
            });
        }

        /* ============================================================
           MODAL ENGINE & DRILL-DOWNS
           ============================================================ */

        function openModalShell(cfg, isBack) {
            if (!isBack) {
                if (cfg.isChild && currentModalConfig) {
                    modalStack.push(currentModalConfig);
                } else {
                    modalStack = [];
                }
                currentModalConfig = cfg;
            } else {
                currentModalConfig = cfg;
            }

            if ($modal) { $modal.remove(); }

            var hasBack = modalStack.length > 0;
            var backBtnHtml = hasBack
                ? '<button type="button" class="vas-cpow-xbtn vas-cpow-m-back" aria-label="' + escapeHtml(lbl("VAS_210_Back", "Back")) + '">' +
                  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>' +
                  '</button>'
                : '';

            var modalHtml =
                '<div class="vas-cpow-mask open" role="dialog" aria-modal="true">' +
                '  <div class="vas-cpow-modal ' + (cfg.size ? cfg.size : '') + '">' +
                '    <div class="vas-cpow-modal-header">' +
                '      <div style="display:flex;align-items:center;gap:8px;min-width:0;">' +
                '        ' + backBtnHtml +
                '        <div class="vas-cpow-htxt">' +
                '          <h2 class="vas-cpow-m-title" title="' + escapeHtml(cfg.title) + '">' + escapeHtml(cfg.title) + '</h2>' +
                '          <div class="vas-cpow-m-sub" title="' + escapeHtml(cfg.subtitle || '') + '">' + escapeHtml(cfg.subtitle || '') + '</div>' +
                '        </div>' +
                '      </div>' +
                '      <div class="vas-cpow-hact">' +
                '        <button type="button" class="vas-cpow-xbtn vas-cpow-m-close" aria-label="' + escapeHtml(lbl("VAS_210_Close", "Close")) + '">' +
                '          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
                '        </button>' +
                '      </div>' +
                '    </div>' +
                '    <div class="vas-cpow-modal-body ' + (cfg.bodyClass || '') + '">' +
                '      ' + (cfg.bodyHtml || '') +
                '    </div>' +
                '    <div class="vas-cpow-modal-foot">' +
                '      <span class="vas-cpow-foot-note">' + escapeHtml(cfg.footNote || '') + '</span>' +
                '      <button type="button" class="vas-cpow-btn vas-cpow-m-close-btn">' + escapeHtml(lbl("VAS_210_Close", "Close")) + '</button>' +
                '    </div>' +
                '  </div>' +
                '</div>';

            $modal = $(modalHtml);
            $('body').append($modal);

            $modal.find('.vas-cpow-m-close, .vas-cpow-m-close-btn').on('click', closeModal);
            $modal.find('.vas-cpow-m-back').on('click', backModal);

            if (cfg.afterRender) { cfg.afterRender($modal); }
        }

        function closeModal() {
            if ($modal) { $modal.remove(); $modal = null; }
            modalStack = [];
            currentModalConfig = null;
        }

        function backModal() {
            var prev = modalStack.pop();
            if (!prev) { closeModal(); return; }
            if (prev.reopen) { prev.reopen(); }
            else { openModalShell(prev, true); }
        }

        // Canonical Home/Landing-page zoom handling (2026-09-30, per user-supplied reference
        // pattern): $self.windowNo >= 0 means this widget is hosted inside an actual window tab,
        // so the host's own tab-panel router relays the value change; otherwise (Home dashboard
        // placement, windowNo < 0) VAS.ZoomUtil.zoomToRecord resolves and opens the window
        // directly, caching the resolved window id so repeat clicks skip re-resolving it by name.
        // Was: an unconditional widgetFirevalueChanged call with no TabWhereClause/ActionName and
        // no Home-page fallback at all - on Home page placement the click did nothing.
        var poZoomWindowId = 0;

        function openRecord(orderId) {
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
                // VAS163 2026-11-12: pass the old window name too so the util can fall back.
                VAS.ZoomUtil.zoomToRecord("C_Order_ID", orderId, poZoomWindowId, "VAS_PurchaseOrder", "Purchase Order")
                    .done(function (id) {
                        if (id > 0) { poZoomWindowId = id; }
                    });
            }
        }

        /* ---------- CATEGORY PO DRILL-DOWN MODAL ---------- */
        function openCategoryModal(catItem) {
            var catIds = catItem.CategoryIds ? catItem.CategoryIds.join(',') : String(catItem.CategoryId);
            var subtitle = lbl("VAS_210_CategoryPurchaseOrders", "Category purchase orders") + ' · ' + periodLabel() + ' · ' + formatPctNumber(catItem.Share) + lbl("VAS_210_OfPOValue", "% of PO value");

            var statStripHtml =
                '<div class="vas-cpow-mstats">' +
                '  <div class="vas-cpow-mstat"><div class="l">' + escapeHtml(lbl("VAS_210_CategoryValue", "Category value")) + '</div><div class="v">' + escapeHtml(formatCurrency(catItem.CategoryValue)) + '</div></div>' +
                '  <div class="vas-cpow-mstat"><div class="l">' + escapeHtml(lbl("VAS_210_Share", "Share")) + '</div><div class="v">' + formatPct(catItem.Share) + '</div></div>' +
                '  <div class="vas-cpow-mstat"><div class="l">' + escapeHtml(lbl("VAS_210_POs", "POs")) + '</div><div class="v">' + formatNumber(catItem.PoCount) + '</div></div>' +
                '  <div class="vas-cpow-mstat"><div class="l">' + escapeHtml(lbl("VAS_210_Vendors", "Vendors")) + '</div><div class="v">' + formatNumber(catItem.VendorCount) + '</div></div>' +
                '</div>';

            var bodyHtml =
                statStripHtml +
                '<div class="vas-cpow-msec">' + escapeHtml(lbl("VAS_210_PurchaseOrdersInCategory", "Purchase orders in this category")) + '</div>' +
                '<div class="vas-cpow-table-container">' +
                '  <div class="vas-cpow-mtbl">' +
                '    <div class="vas-cpow-mrow vas-cpow-mhead">' +
                '      <span class="vas-cpow-cell center vas-cpow-col-icon"></span>' +
                '      <span class="vas-cpow-cell vas-cpow-col-pono">' + escapeHtml(lbl("VAS_210_PONo", "PO No")) + '</span>' +
                '      <span class="vas-cpow-cell vas-cpow-col-podate">' + escapeHtml(lbl("VAS_210_PODate", "PO date")) + '</span>' +
                '      <span class="vas-cpow-cell vas-cpow-col-vendor">' + escapeHtml(lbl("VAS_210_Vendor", "Vendor")) + '</span>' +
                '      <span class="vas-cpow-cell vas-cpow-col-wh">' + escapeHtml(lbl("VAS_210_Warehouse", "Warehouse")) + '</span>' +
                '      <span class="vas-cpow-cell vas-cpow-col-rep">' + escapeHtml(lbl("VAS_210_Representative", "Representative")) + '</span>' +
                '      <span class="vas-cpow-cell right vas-cpow-col-val">' + escapeHtml(lbl("VAS_210_Value", "Value")) + '</span>' +
                '      <span class="vas-cpow-cell vas-cpow-col-deliv">' + escapeHtml(lbl("VAS_210_Delivery", "Delivery")) + '</span>' +
                '      <span class="vas-cpow-cell vas-cpow-col-status">' + escapeHtml(lbl("VAS_210_Status", "Status")) + '</span>' +
                '    </div>' +
                '    <div class="vas-cpow-mbody vas-cpow-po-mbody">' +
                '      <div class="vas-cpow-mrow"><span class="vas-cpow-cell" style="grid-column:1/-1;text-align:center;padding:1em;">' + escapeHtml(lbl("VAS_210_Loading", "Loading...")) + '</span></div>' +
                '    </div>' +
                '  </div>' +
                '  <div class="vas-cpow-mtfoot">' +
                '    <span class="vas-cpow-helper vas-cpow-po-helper"></span>' +
                '    <span class="vas-cpow-pager vas-cpow-po-pager">' +
                '      <button type="button" class="vas-cpow-pbtn vas-cpow-po-prev" disabled aria-label="' + escapeHtml(lbl("VAS_210_Previous")) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg></button>' +
                '      <span class="vas-cpow-ptxt vas-cpow-po-ptxt">1 ' + escapeHtml(lbl("VAS_210_Of", "of")) + ' 1</span>' +
                '      <button type="button" class="vas-cpow-pbtn vas-cpow-po-next" disabled aria-label="' + escapeHtml(lbl("VAS_210_Next")) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg></button>' +
                '    </span>' +
                '  </div>' +
                '</div>';

            var cfg = {
                isChild: false,
                title: catItem.CategoryName,
                subtitle: subtitle,
                bodyHtml: bodyHtml,
                reopen: function () { openCategoryModal(catItem); },
                afterRender: function ($m) {
                    loadCategoryPODrilldownData($m, catItem, catIds);
                }
            };

            openModalShell(cfg, false);
        }

        function loadCategoryPODrilldownData($m, catItem, catIds) {
            var poList = [];
            var poPage = 0;
            var poPageSize = 8;

            var iconLines = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>';

            function renderPOTable() {
                var $mbody = $m.find('.vas-cpow-po-mbody');
                var $helper = $m.find('.vas-cpow-po-helper');
                var $ptxt = $m.find('.vas-cpow-po-ptxt');
                var $prev = $m.find('.vas-cpow-po-prev');
                var $next = $m.find('.vas-cpow-po-next');

                if (poList.length === 0) {
                    $mbody.html('<div class="vas-cpow-mrow"><span class="vas-cpow-cell" style="grid-column:1/-1;text-align:center;padding:1.5em;color:#5F7283;">' + escapeHtml(lbl("VAS_210_NoData", "No purchase orders for this period.")) + '</span></div>');
                    $helper.text('0 ' + lbl("VAS_210_Of", "of") + ' 0');
                    $ptxt.text('1 ' + lbl("VAS_210_Of", "of") + ' 1');
                    $prev.prop('disabled', true);
                    $next.prop('disabled', true);
                    return;
                }

                var totalPages = Math.max(1, Math.ceil(poList.length / poPageSize));
                if (poPage >= totalPages) { poPage = totalPages - 1; }
                if (poPage < 0) { poPage = 0; }

                var start = poPage * poPageSize;
                var slice = poList.slice(start, start + poPageSize);

                var rowsHtml = '';
                for (var i = 0; i < slice.length; i++) {
                    var p = slice[i];
                    rowsHtml +=
                        '<div class="vas-cpow-mrow">' +
                        '  <span class="vas-cpow-cell center vas-cpow-col-icon">' +
                        '    <button type="button" class="vas-cpow-iconbtn" data-orderid="' + p.OrderId + '" title="' + escapeHtml(lbl("VAS_210_ViewLinesOf")) + ' ' + escapeHtml(p.DocumentNo) + '">' + iconLines + '</button>' +
                        '  </span>' +
                        '  <span class="vas-cpow-cell vas-cpow-col-pono">' +
                        '    <button type="button" class="vas-cpow-lnk" data-orderid="' + p.OrderId + '" title="' + escapeHtml(lbl("VAS_210_OpenRecord")) + ' ' + escapeHtml(p.DocumentNo) + '">' + escapeHtml(p.DocumentNo) + '</button>' +
                        '  </span>' +
                        '  <span class="vas-cpow-cell c-std vas-cpow-col-podate" title="' + escapeHtml(formatIsoDate(p.DateOrdered)) + '">' + escapeHtml(formatIsoDate(p.DateOrdered)) + '</span>' +
                        '  <span class="vas-cpow-cell c-std vas-cpow-col-vendor" title="' + escapeHtml(p.Vendor) + '">' + escapeHtml(p.Vendor) + '</span>' +
                        '  <span class="vas-cpow-cell c-std vas-cpow-col-wh" title="' + escapeHtml(p.Warehouse) + '">' + escapeHtml(p.Warehouse) + '</span>' +
                        '  <span class="vas-cpow-cell c-std vas-cpow-col-rep" title="' + escapeHtml(p.Representative) + '">' + escapeHtml(p.Representative) + '</span>' +
                        '  <span class="vas-cpow-cell right c-emph vas-cpow-col-val" title="' + escapeHtml(formatCurrency(p.ValueNum)) + '">' + escapeHtml(formatCurrency(p.ValueNum)) + '</span>' +
                        '  <span class="vas-cpow-cell vas-cpow-col-deliv" title="' + escapeHtml(p.DeliveryStatus) + '"><span class="vas-cpow-chip ' + p.DeliveryChip + '">' + escapeHtml(p.DeliveryStatus) + '</span></span>' +
                        '  <span class="vas-cpow-cell vas-cpow-col-status" title="' + escapeHtml(p.StatusLabel) + '"><span class="vas-cpow-chip ' + p.StatusChip + '">' + escapeHtml(p.StatusLabel) + '</span></span>' +
                        '</div>';
                }

                $mbody.html(rowsHtml);

                var showingTxt = lbl("VAS_210_Showing", "Showing") + ' ' + (start + 1) + '–' + (start + slice.length) + ' ' +
                                 lbl("VAS_210_Of", "of") + ' ' + poList.length + ' · ' + catItem.CategoryName;
                $helper.text(showingTxt);
                $ptxt.text((poPage + 1) + ' ' + lbl("VAS_210_Of", "of") + ' ' + totalPages);
                $prev.prop('disabled', poPage === 0);
                $next.prop('disabled', poPage >= totalPages - 1);
            }

            $m.find('.vas-cpow-po-prev').on('click', function () {
                if (poPage > 0) { poPage--; renderPOTable(); }
            });
            $m.find('.vas-cpow-po-next').on('click', function () {
                var totalPages = Math.ceil(poList.length / poPageSize);
                if (poPage < totalPages - 1) { poPage++; renderPOTable(); }
            });

            $m.on('click', '.vas-cpow-lnk', function () {
                var orderId = Number($(this).data('orderid'));
                openRecord(orderId);
            });

            $m.on('click', '.vas-cpow-iconbtn', function () {
                var orderId = Number($(this).data('orderid'));
                openPOLinesModal(orderId);
            });

            // Fetch drilldown list from server
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_210_CategoryWisePOWidget/GetCategoryPODrillDown',
                type: 'GET',
                data: { month: selectedMonth, year: selectedYear, categoryIds: catIds },
                cache: false,
                success: function (res) {
                    var data = parseResponse(res);
                    poList = data.records || [];
                    poPage = 0;
                    renderPOTable();
                },
                error: function () {
                    poList = [];
                    poPage = 0;
                    renderPOTable();
                }
            });
        }

        /* ---------- PO LINES MODAL (CHILD MODAL) ---------- */
        function openPOLinesModal(orderId) {
            var cfg = {
                isChild: true,
                size: 'md',
                title: lbl("VAS_210_Lines", "Lines") + ' · ...',
                subtitle: '',
                bodyHtml: '<div class="vas-cpow-polines-loader" style="text-align:center;padding:2em;color:#5F7283;">' + escapeHtml(lbl("VAS_210_Loading", "Loading...")) + '</div>',
                afterRender: function ($m) {
                    loadPOLinesData($m, orderId);
                }
            };

            openModalShell(cfg, false);
        }

        function loadPOLinesData($m, orderId) {
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_210_CategoryWisePOWidget/GetPOLines',
                type: 'GET',
                data: { orderId: orderId },
                cache: false,
                success: function (res) {
                    var data = parseResponse(res);
                    var header = data.header || {};
                    var lines = data.lines || [];
                    // VAS163 2026-11-12: line rate / amount in the order's own currency (server), else base.
                    lineCur = data.docCurIso
                        ? { iso: data.docCurIso, symbol: data.docCurSymbol || '', precision: data.docCurPrecision }
                        : null;

                    renderPOLinesModalContent($m, header, lines);
                },
                error: function () {
                    $m.find('.vas-cpow-modal-body').html('<div style="text-align:center;padding:2em;color:#A33F3F;">' + escapeHtml(lbl("VAS_210_ErrorLoadingLines", "Error loading lines.")) + '</div>');
                }
            });
        }

        function renderPOLinesModalContent($m, header, lines) {
            $m.find('.vas-cpow-m-title').text(lbl("VAS_210_Lines", "Lines") + ' · ' + (header.DocumentNo || ''));
            $m.find('.vas-cpow-m-sub').text((header.Vendor || '') + ' · ' + formatIsoDate(header.DateOrderedIso) + ' · ' + (header.DeliveryStatus || ''));

            var polinkHtml =
                '<div class="vas-cpow-polink">' +
                '  ' + escapeHtml(lbl("VAS_210_PurchaseOrder", "Purchase order")) + ' ' +
                '  <button type="button" class="vas-cpow-lnk vas-cpow-open-po" data-orderid="' + header.OrderId + '">' + escapeHtml(header.DocumentNo) + '</button>' +
                '  · ' + escapeHtml(formatIsoDate(header.DateOrderedIso)) + ' · ' + escapeHtml(header.DocStatusLabel || header.DocStatus || '') +
                '</div>';

            var statStripHtml =
                '<div class="vas-cpow-mstats">' +
                '  <div class="vas-cpow-mstat"><div class="l">' + escapeHtml(lbl("VAS_210_Lines", "Lines")) + '</div><div class="v">' + lines.length + '</div></div>' +
                '  <div class="vas-cpow-mstat"><div class="l">' + escapeHtml(lbl("VAS_210_POValue", "PO value")) + '</div><div class="v">' + escapeHtml(formatCurrency(header.TotalValue)) + '</div></div>' +
                '  <div class="vas-cpow-mstat"><div class="l">' + escapeHtml(lbl("VAS_210_QtyOrdered", "Qty ordered")) + '</div><div class="v">' + formatNumber(header.TotalQtyOrdered) + '</div></div>' +
                '  <div class="vas-cpow-mstat"><div class="l">' + escapeHtml(lbl("VAS_210_QtyPending", "Qty pending")) + '</div><div class="v">' + formatNumber(header.TotalQtyPending) + '</div></div>' +
                '</div>';

            var bodyHtml =
                polinkHtml +
                statStripHtml +
                '<div class="vas-cpow-msec">' + escapeHtml(lbl("VAS_210_PurchaseOrderLines", "Purchase order lines")) + '</div>' +
                '<div class="vas-cpow-table-container">' +
                '  <div class="vas-cpow-mtbl">' +
                '    <div class="vas-cpow-mrow vas-cpow-lines-mhead">' +
                '      <span class="vas-cpow-cell right vas-cpow-lcol-seq">#</span>' +
                '      <span class="vas-cpow-cell vas-cpow-lcol-prod">' + escapeHtml(lbl("VAS_210_Product", "Product")) + '</span>' +
                '      <span class="vas-cpow-cell vas-cpow-lcol-attr">' + escapeHtml(lbl("VAS_210_Attribute", "Attribute")) + '</span>' +
                '      <span class="vas-cpow-cell vas-cpow-lcol-uom">' + escapeHtml(lbl("VAS_210_UoM", "UoM")) + '</span>' +
                '      <span class="vas-cpow-cell right vas-cpow-lcol-ord">' + escapeHtml(lbl("VAS_210_Ordered", "Ordered")) + '</span>' +
                '      <span class="vas-cpow-cell right vas-cpow-lcol-recd">' + escapeHtml(lbl("VAS_210_Received", "Received")) + '</span>' +
                '      <span class="vas-cpow-cell right vas-cpow-lcol-pend">' + escapeHtml(lbl("VAS_210_Pending", "Pending")) + '</span>' +
                '      <span class="vas-cpow-cell right vas-cpow-lcol-rate">' + escapeHtml(lbl("VAS_210_Rate", "Rate")) + '</span>' +
                '      <span class="vas-cpow-cell right vas-cpow-lcol-amt">' + escapeHtml(lbl("VAS_210_Amount", "Amount")) + '</span>' +
                '      <span class="vas-cpow-cell vas-cpow-lcol-st">' + escapeHtml(lbl("VAS_210_LineStatus", "Line status")) + '</span>' +
                '    </div>' +
                '    <div class="vas-cpow-mbody vas-cpow-lines-mbody"></div>' +
                '  </div>' +
                '  <div class="vas-cpow-mtfoot">' +
                '    <span class="vas-cpow-helper vas-cpow-lines-helper"></span>' +
                '    <span class="vas-cpow-pager vas-cpow-lines-pager">' +
                '      <button type="button" class="vas-cpow-pbtn vas-cpow-lines-prev" disabled aria-label="' + escapeHtml(lbl("VAS_210_Previous")) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg></button>' +
                '      <span class="vas-cpow-ptxt vas-cpow-lines-ptxt">1 ' + escapeHtml(lbl("VAS_210_Of", "of")) + ' 1</span>' +
                '      <button type="button" class="vas-cpow-pbtn vas-cpow-lines-next" disabled aria-label="' + escapeHtml(lbl("VAS_210_Next")) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg></button>' +
                '    </span>' +
                '  </div>' +
                '</div>';

            $m.find('.vas-cpow-modal-body').html(bodyHtml);
            $m.find('.vas-cpow-foot-note').text((header.DocumentNo || '') + ' · ' + (header.Vendor || ''));

            var linesPage = 0;
            var linesPageSize = 8;

            function renderLinesTable() {
                var $linesBody = $m.find('.vas-cpow-lines-mbody');
                var $linesHelper = $m.find('.vas-cpow-lines-helper');
                var $linesPtxt = $m.find('.vas-cpow-lines-ptxt');
                var $lPrev = $m.find('.vas-cpow-lines-prev');
                var $lNext = $m.find('.vas-cpow-lines-next');

                if (lines.length === 0) {
                    $linesBody.html('<div class="vas-cpow-mrow"><span class="vas-cpow-cell" style="grid-column:1/-1;text-align:center;padding:1.5em;color:#5F7283;">' + escapeHtml(lbl("VAS_210_NoLinesAvailable", "No lines available.")) + '</span></div>');
                    $linesHelper.text('0 ' + lbl("VAS_210_Of", "of") + ' 0');
                    $linesPtxt.text('1 ' + lbl("VAS_210_Of", "of") + ' 1');
                    $lPrev.prop('disabled', true);
                    $lNext.prop('disabled', true);
                    return;
                }

                var totalPages = Math.max(1, Math.ceil(lines.length / linesPageSize));
                if (linesPage >= totalPages) { linesPage = totalPages - 1; }
                if (linesPage < 0) { linesPage = 0; }

                var start = linesPage * linesPageSize;
                var slice = lines.slice(start, start + linesPageSize);

                var rowsHtml = '';
                for (var j = 0; j < slice.length; j++) {
                    var l = slice[j];
                    rowsHtml +=
                        '<div class="vas-cpow-mrow vas-cpow-lines-mrow">' +
                        '  <span class="vas-cpow-cell right c-std vas-cpow-lcol-seq">' + (start + j + 1) + '</span>' +
                        '  <span class="vas-cpow-cell c-prim vas-cpow-lcol-prod" title="' + escapeHtml(l.ProductName) + '">' + escapeHtml(l.ProductName) + '</span>' +
                        '  <span class="vas-cpow-cell c-std vas-cpow-lcol-attr" title="' + escapeHtml(l.Attribute || '') + '">' + escapeHtml(l.Attribute || '') + '</span>' +
                        '  <span class="vas-cpow-cell c-std vas-cpow-lcol-uom" title="' + escapeHtml(l.Uom || '—') + '">' + escapeHtml(l.Uom || '—') + '</span>' +
                        '  <span class="vas-cpow-cell right c-std vas-cpow-lcol-ord">' + formatNumber(l.QtyOrdered) + '</span>' +
                        '  <span class="vas-cpow-cell right c-std vas-cpow-lcol-recd">' + nsDash(l, formatNumber(l.QtyDelivered)) + '</span>' +
                        '  <span class="vas-cpow-cell right c-prim vas-cpow-lcol-pend">' + nsDash(l, formatNumber(l.QtyPending)) + '</span>' +
                        '  <span class="vas-cpow-cell right c-std vas-cpow-lcol-rate">' + escapeHtml(formatAmountFull(l.Rate, lineCur)) + '</span>' +
                        '  <span class="vas-cpow-cell right c-emph vas-cpow-lcol-amt">' + escapeHtml(formatAmountFull(l.Amount, lineCur)) + '</span>' +
                        '  <span class="vas-cpow-cell vas-cpow-lcol-st" title="' + escapeHtml(nsDash(l, l.LineStatus)) + '"><span class="vas-cpow-chip ' + l.LineStatusChip + '">' + escapeHtml(nsDash(l, l.LineStatus)) + '</span></span>' +
                        '</div>';
                }

                $linesBody.html(rowsHtml);

                var showingTxt = lbl("VAS_210_Showing", "Showing") + ' ' + (start + 1) + '–' + (start + slice.length) + ' ' +
                                 lbl("VAS_210_Of", "of") + ' ' + lines.length + ' · ' + lbl("VAS_210_LinesOf", "lines of") + ' ' + header.DocumentNo;
                $linesHelper.text(showingTxt);
                $linesPtxt.text((linesPage + 1) + ' ' + lbl("VAS_210_Of", "of") + ' ' + totalPages);
                $lPrev.prop('disabled', linesPage === 0);
                $lNext.prop('disabled', linesPage >= totalPages - 1);
            }

            renderLinesTable();

            $m.find('.vas-cpow-lines-prev').on('click', function () {
                if (linesPage > 0) { linesPage--; renderLinesTable(); }
            });
            $m.find('.vas-cpow-lines-next').on('click', function () {
                var totalPages = Math.ceil(lines.length / linesPageSize);
                if (linesPage < totalPages - 1) { linesPage++; renderLinesTable(); }
            });

            $m.find('.vas-cpow-open-po').on('click', function () {
                var oId = Number($(this).data('orderid'));
                openRecord(oId);
            });
        }

        this.refreshWidget = function () {
            loadCategoryData();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            if ($modal) { $modal.remove(); $modal = null; }
            $root.remove();
        };
    };

    VAS.VAS_210_CategoryWisePOWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_210_CategoryWisePOWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_210_CategoryWisePOWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_210_CategoryWisePOWidget.prototype.widgetSizeChange = function (height, width) { };

    VAS.VAS_210_CategoryWisePOWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_210_CategoryWisePOWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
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
