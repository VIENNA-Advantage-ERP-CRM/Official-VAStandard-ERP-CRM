/************************************************************
 * Module Name    : VAS
 * Purpose        : Total Outstanding KPI Widget
 *                  Shows total outstanding AP balance, invoice count,
 *                  vendor count, trend vs last month, and a 7-month sparkline.
 * chronological  : Development
 * Created Date   : 13 May 2026
 * Created by     : Humam Yousif
 *
 * AD_Message keys used in this file (add via System Messages):
 *   VAS_024_TotalOutstanding  => "Total Outstanding"
 *   VAS_024_Invoices          => "Invoices"
 *   VAS_024_Vendors           => "Vendors"
 *   VAS_024_Worsening         => "worsening"
 *   VAS_024_Improving         => "improving"
 *   VAS_024_Crore             => "Cr"
 *   VAS_024_Lakh              => "L"
 *   VAS_024_Thousand          => "K"
 *   VAS_024_Million           => "M"
 *   VAS_024_Billion           => "B"
 *   VAS_024_Trillion          => "T"
 *   VAS_024_OpenDrilldown     => "Open outstanding payables breakdown"
 *   VAS_024_OutstandingBreakdown => "Outstanding Payables - Drill-down"
 *   VAS_024_OutstandingPayables => "Outstanding Payables"
 *   VAS_024_OverdueExposure   => "Overdue Exposure"
 *   VAS_024_OverdueInvoices   => "Overdue Invoices"
 *   VAS_024_TopVendors        => "Top Vendors"
 *   VAS_024_RemainUnpaid      => "remain unpaid across"
 *   VAS_024_InvoicesLower     => "invoices"
 *   VAS_024_VendorsLower      => "vendors"
 *   VAS_024_OverdueAttention  => "Immediate attention required for overdue invoices."
 *   VAS_024_Share             => "Share"
 *   VAS_024_MaxDpd            => "Max DPD"
 *   VAS_024_Days              => "d"
 *   VAS_024_Loading           => "Loading..."
 *   VAS_024_NoOutstandingData => "No outstanding purchase payables found."
 *   VAS_024_DrilldownError    => "Unable to load outstanding payables details."
 *   VAS_024_Close             => "Close"
 *   VAS_024_Showing           => "Showing"
 *   VAS_024_Of                => "of"
 *   VAS_024_PrevPage          => "Previous page"
 *   VAS_024_NextPage          => "Next page"
 ***********************************************************/
; VAS = window.VAS || {};
; (function (VAS, $) {

    /* Keep --dash-inline-size on :root equal to the dashboard container's current
       pixel width so the title / subtitle / metric / why clamps resolve against the
       dashboard's visible width, not the viewport. One document-level ResizeObserver
       serves every widget; without a marked container — or without ResizeObserver —
       the CSS falls back to 100vw. (Mirrors VIS.OutstandingSalesOrderWidget.) */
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

    VAS.VAS_024_TotalOutstandingWidget = function () {
        this.frame;
        this.windowNo;
        var $bsyDiv;
        var $self = this;
        var $root = $('<div class="h-100 w-100 vas-towdg-root">');
        var $container;
        var $outstandingDialog = null;
        var widgetID = null;
        var drillData = null;          // cached drill-down payload for client-side paging
        var drillPage = 0;             // current 0-based page in the drill-down popup
        var DRILL_PAGE_SIZE = 6;       // vendor rows shown per page (rule 18 - paging)

        /* ---- Initialise ---- */
        this.initalize = function () {
            widgetID = (VIS.Utility.Util.getValueOfInt(this.widgetInfo.AD_UserHomeWidgetID) !== 0
                ? this.widgetInfo.AD_UserHomeWidgetID
                : $self.windowNo);
            createBusyIndicator();
            buildShell();
            $bsyDiv[0].style.visibility = 'visible';
        };

        /* ---- Data load ---- */
        this.intialLoad = function () {
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS/VAS_024_TotalOutstandingWidget/GetTotalOutstandingKpi',
                dataType: 'json',
                async: true,
                success: function (data) {
                    var kpiData = typeof data === 'string' ? JSON.parse(data) : data;
                    if (kpiData) {
                        renderKpi(kpiData);
                    }
                    $bsyDiv[0].style.visibility = 'hidden';
                },
                error: function () {
                    $bsyDiv[0].style.visibility = 'hidden';
                }
            });
        };

        /* ---- Build the root shell (empty container, filled after load) ---- */
        function buildShell() {
            $container = $('<div class="vas-towdg-container" id="vas_towdg_cont_' + widgetID + '">');
            $container.on('click', '.vas-towdg-open', function (e) {
                e.preventDefault();
                e.stopPropagation();
                openOutstandingDialog();
            });
            // The clickable overlay is a <div role="button">, so it has no native
            // keyboard activation — wire Enter / Space up manually.
            $container.on('keydown', '.vas-towdg-open', function (e) {
                if (e.key === 'Enter' || e.key === ' ' || e.keyCode === 13 || e.keyCode === 32) {
                    e.preventDefault();
                    e.stopPropagation();
                    openOutstandingDialog();
                }
            });
            $root.append($container);
        }

        /* ---- Render KPI content ---- */
        function renderKpi(data) {
            $container.empty();

            var count = data.InvoiceCount || 0;
            var vendorCount = data.VendorCount || 0;
            var invoicesLabel = count !== 1
                ? msg('VAS_024_InvoicesLower', 'invoices')
                : msg('VAS_024_InvoiceLower', 'invoice');
            var vendorsLabel = vendorCount !== 1
                ? msg('VAS_024_VendorsLower', 'vendors')
                : msg('VAS_024_VendorLower', 'vendor');
            var whyText = count > 0
                ? count + ' ' + invoicesLabel + ' ' + msg('VAS_024_RemainUnpaid', 'remain unpaid across')
                    + ' ' + vendorCount + ' ' + vendorsLabel + '.'
                : msg('VAS_024_NoOutstanding', 'No outstanding payables.');
            var whyKeys = count > 0
                ? msgKeys(count !== 1 ? 'VAS_024_InvoicesLower' : 'VAS_024_InvoiceLower', 'VAS_024_RemainUnpaid',
                    vendorCount !== 1 ? 'VAS_024_VendorsLower' : 'VAS_024_VendorLower')
                : 'VAS_024_NoOutstanding';

            // Structure mirrors VIS.OutstandingSalesOrderWidget: header (tinted icon +
            // title + subtitle), large metric, and a WHY explanatory line. No pills /
            // trend rows.
            var html = '<div class="vas-towdg-header">'
                +   '<div class="vas-towdg-icon">'
                /* Self-contained rising-bars + up-trend tile (ported from
                   VIS.OutstandingSalesOrderWidget), recolored to this widget's red semantic. */
                +     '<svg viewBox="0 0 40 40" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">'
                +       '<rect width="40" height="40" rx="10" fill="#FDECEC"/>'
                +       '<rect x="9" y="26" width="5" height="8" rx="1" fill="#D14545" opacity="0.4"/>'
                +       '<rect x="17" y="20" width="5" height="14" rx="1" fill="#D14545" opacity="0.7"/>'
                +       '<rect x="25" y="15" width="5" height="19" rx="1" fill="#D14545"/>'
                +       '<polyline points="23,12 27,7 31,12" fill="none" stroke="#D14545" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'
                +       '<line x1="27" y1="7" x2="27" y2="15" stroke="#D14545" stroke-width="1.6" stroke-linecap="round"/>'
                +     '</svg>'
                +   '</div>'
                +   '<div class="vas-towdg-head-text">'
                +     '<div class="vas-towdg-label"' + mk('VAS_024_TotalOutstanding') + '>' + msg('VAS_024_TotalOutstanding', 'Total Outstanding') + '</div>'
                +     '<div class="vas-towdg-subtitle"' + mk('VAS_024_Subtitle') + '>' + msg('VAS_024_Subtitle', 'Owed to vendors') + '</div>'
                +   '</div>'
                + '</div>'
                + '<div class="vas-towdg-value" id="vas_towdg_val_' + widgetID + '">'
                +   formatMetric(data.OutstandingTotal, data.CurSymbol, data.CurIso, data.StdPrecision)
                + '</div>'
                + '<div class="vas-towdg-why-wrap">'
                +   '<span class="vas-towdg-why-text"' + mk(whyKeys) + '>' + toEsc(whyText) + '</span>'
                + '</div>'
                + '<div class="vas-towdg-open" role="button" tabindex="0"' + mk('VAS_024_OpenDrilldown') + ' aria-label="'
                +   toEsc(msg('VAS_024_OpenDrilldown', 'Open outstanding payables breakdown'))
                + '"></div>';

            $container.append(html);
        }

        function openOutstandingDialog() {
            if ($outstandingDialog) {
                return;
            }

            $outstandingDialog = $('<div class="vas-towdg-dialog">');
            $('body').append($outstandingDialog);

            $outstandingDialog.dialog({
                autoOpen: false,
                modal: true,
                resizable: false,
                title: msg('VAS_024_OutstandingBreakdown', 'Outstanding Payables - Drill-down'),
                width: Math.min(780, Math.max(320, $(window).width() - 40)),
                minHeight: 300,
                maxHeight: Math.max(320, $(window).height() - 80),
                dialogClass: 'vas-towdg-dialog-shell',
                close: function () {
                    $outstandingDialog.dialog('destroy');
                    $outstandingDialog.remove();
                    $outstandingDialog = null;
                    drillData = null;
                    drillPage = 0;
                }
            });

            // Remove jQuery UI's default close button and inject our own fully-controlled one.
            var $toWidget = $outstandingDialog.dialog('widget');
            $toWidget.find('.ui-dialog-titlebar-close').remove();
            var $toClose = $('<button type="button" class="vas-towdg-dialog-close"' + mk('VAS_024_Close') + ' aria-label="' + toEsc(msg('VAS_024_Close', 'Close')) + '"><svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false"><path fill-rule="evenodd" clip-rule="evenodd" d="M0.331804 0.359434C0.544503 0.146971 0.832843 0.0276306 1.13348 0.0276306C1.43411 0.0276306 1.72245 0.146971 1.93515 0.359434L7.93569 6.36131L13.9376 0.359434C14.0415 0.248321 14.1667 0.159252 14.3058 0.0975303C14.4449 0.0358082 14.5949 0.00269401 14.7471 0.000157642C14.8992 -0.00237873 15.0503 0.0257147 15.1913 0.0827665C15.3324 0.139818 15.4605 0.224663 15.5681 0.332249C15.6757 0.439836 15.7605 0.567966 15.8176 0.709016C15.8746 0.850065 15.9027 1.00115 15.9002 1.15328C15.8976 1.30541 15.8645 1.45547 15.8028 1.59454C15.7411 1.73361 15.652 1.85884 15.5409 1.96278L9.53904 7.96332L15.5409 13.9652C15.742 14.1801 15.8516 14.4648 15.8467 14.759C15.8418 15.0533 15.7227 15.3341 15.5146 15.5422C15.3065 15.7504 15.0257 15.8694 14.7314 15.8743C14.4371 15.8792 14.1525 15.7696 13.9376 15.5685L7.93569 9.56667L1.93515 15.5685C1.72023 15.7696 1.43557 15.8792 1.14131 15.8743C0.847042 15.8694 0.566203 15.7504 0.358097 15.5422C0.149991 15.3341 0.0309118 15.0533 0.0260057 14.759C0.0210996 14.4648 0.130751 14.1801 0.331804 13.9652L6.33234 7.96332L0.331804 1.96278C0.119341 1.75008 0 1.46174 0 1.16111C0 0.860474 0.119341 0.572134 0.331804 0.359434Z"></path></svg></button>');
            $toClose.on('click', function () { $outstandingDialog.dialog('close'); });
            $toWidget.find('.ui-dialog-titlebar').append($toClose);

            loadOutstandingDrilldown();
        }

        function loadOutstandingDrilldown() {
            // Open the dialog immediately with the core busy spinner so the user sees
            // a loading state while the drill-down data is fetched.
            $outstandingDialog.html('<div class="vas-towdg-drill-busy"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            showOutstandingDialog();

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS/VAS_024_TotalOutstandingWidget/GetOutstandingDrilldown',
                dataType: 'json',
                async: true,
                success: function (data) {
                    var drilldown = typeof data === 'string' ? JSON.parse(data) : data;
                    renderOutstandingDrilldown(drilldown);
                },
                error: function () {
                    if (!$outstandingDialog) { return; }
                    $outstandingDialog.html('<div class="vas-towdg-drill-state vas-towdg-drill-error"' + mk('VAS_024_DrilldownError') + '>'
                        + toEsc(msg('VAS_024_DrilldownError', 'Unable to load outstanding payables details.'))
                        + '</div>');
                    showOutstandingDialog();
                }
            });
        }

        function renderOutstandingDrilldown(data) {
            if (!$outstandingDialog) { return; }

            var vendors = (data && data.Vendors) || [];
            if (!vendors.length) {
                $outstandingDialog.html('<div class="vas-towdg-drill-state"' + mk('VAS_024_NoOutstandingData') + '>'
                    + toEsc(msg('VAS_024_NoOutstandingData', 'No outstanding purchase payables found.'))
                    + '</div>');
                showOutstandingDialog();
                return;
            }

            drillData = data;
            drillPage = 0;
            paintOutstandingDrilldown();
        }

        /* Renders the current drill-down page. Rule 18: client-side paging over
           all vendors; Rule 14/15: each amount carries a hover tooltip with the
           currency symbol and the full thousand-separated value. */
        function paintOutstandingDrilldown() {
            if (!$outstandingDialog || !drillData) { return; }

            var data = drillData;
            var vendors = data.Vendors || [];
            var sym = data.CurSymbol || '';
            var precision = data.StdPrecision != null ? data.StdPrecision : 2;
            var total = data.OutstandingTotal ? data.OutstandingTotal : 0;

            var summaryText = formatQty(data.InvoiceCount || 0) + ' ' + msg('VAS_024_InvoicesLower', 'invoices')
                + ' ' + msg('VAS_024_RemainUnpaid', 'remain unpaid across') + ' '
                + formatQty(data.VendorCount || 0) + ' ' + msg('VAS_024_VendorsLower', 'vendors') + '. ';
            if ((data.OverdueInvoiceCount || 0) > 0) {
                summaryText += msg('VAS_024_OverdueAttention', 'Immediate attention required for overdue invoices.');
            }
            var summaryKeys = msgKeys('VAS_024_InvoicesLower', 'VAS_024_RemainUnpaid', 'VAS_024_VendorsLower',
                (data.OverdueInvoiceCount || 0) > 0 ? 'VAS_024_OverdueAttention' : '');

            var maxAmount = 0;
            for (var i = 0; i < vendors.length; i++) {
                maxAmount = Math.max(maxAmount, Number(vendors[i].OutstandingAmount || 0));
            }

            var pageCount = Math.ceil(vendors.length / DRILL_PAGE_SIZE);
            if (drillPage >= pageCount) { drillPage = pageCount - 1; }
            if (drillPage < 0) { drillPage = 0; }
            var start = drillPage * DRILL_PAGE_SIZE;
            var end = Math.min(start + DRILL_PAGE_SIZE, vendors.length);

            var totalTip = formatFullMoney(total, sym, data.CurIso, precision);
            var html = '<div class="vas-towdg-drill">'
                + '<div class="vas-towdg-drill-card">'
                +   '<span class="vas-towdg-drill-card-label"' + mk('VAS_024_TotalOutstanding') + '>' + toEsc(msg('VAS_024_TotalOutstanding', 'Total Outstanding')) + '</span>'
                +   '<strong class="vas-towdg-drill-card-value" title="' + toEsc(totalTip) + '">' + toEsc(VAS.formatAmountByBrowser(total, data.CurIso, precision, { compact: true, symbol: sym })) + '</strong>'
                + '</div>'
                + '<div class="vas-towdg-drill-copy">'
                +   '<p class="vas-towdg-drill-desc"' + mk(summaryKeys) + '>' + toEsc(summaryText) + '</p>'
                +   '<div class="vas-towdg-drill-rows">';

            for (var v = start; v < end; v++) {
                var vendor = vendors[v];
                var amount = Number(vendor.OutstandingAmount || 0);
                var width = maxAmount > 0 ? (amount / maxAmount) * 100 : 0;
                width = Math.max(0, Math.min(100, width));
                var barWidth = width > 0 ? Math.max(2, width) : 0;
                var rowTip = formatFullMoney(amount, sym, data.CurIso, precision);

                html += '<div class="vas-towdg-drill-row">'
                    + '<div class="vas-towdg-drill-row-head">'
                    +   '<span class="vas-towdg-drill-row-name">' + toEsc(vendor.VendorName || '-') + '</span>'
                    +   '<span class="vas-towdg-drill-row-val" title="' + toEsc(rowTip) + '">' + toEsc(VAS.formatAmountByBrowser(amount, data.CurIso, precision, { compact: true, symbol: sym })) + '</span>'
                    + '</div>'
                    + '<div class="vas-towdg-drill-track">'
                    +   '<div class="vas-towdg-drill-fill" style="width:' + barWidth.toFixed(1) + '%"></div>'
                    + '</div>'
                    + '</div>';
            }

            // Keep every popup the same (max) height: always pad the page up to
            // DRILL_PAGE_SIZE with invisible placeholder rows, so a short page or a
            // single-page popup is the same size as a full 6-row page.
            if (pageCount >= 1) {
                for (var pad = end - start; pad < DRILL_PAGE_SIZE; pad++) {
                    html += '<div class="vas-towdg-drill-row vas-towdg-drill-row--ph" aria-hidden="true">'
                        + '<div class="vas-towdg-drill-row-head"><span class="vas-towdg-drill-row-name">&nbsp;</span><span class="vas-towdg-drill-row-val">&nbsp;</span></div>'
                        + '<div class="vas-towdg-drill-track"></div>'
                        + '</div>';
                }
            }

            html += '</div>';
            html += buildDrillPager(drillPage, pageCount, vendors.length);
            html += '</div></div>';
            $outstandingDialog.html(html);

            $outstandingDialog.find('.vas-towdg-drill-pager-prev').on('click', function () {
                if (drillPage > 0) { drillPage--; paintOutstandingDrilldown(); }
            });
            $outstandingDialog.find('.vas-towdg-drill-pager-next').on('click', function () {
                if (drillPage < pageCount - 1) { drillPage++; paintOutstandingDrilldown(); }
            });

            showOutstandingDialog();
        }

        /* Footer pager (rule 18): "Showing X-Y of Z" on the left, "<  n of m  >" on
           the right (24px buttons / 14px chevrons per the design spec). */
        function buildDrillPager(page, pageCount, total) {
            // Always render the pager so the popup keeps a uniform height; on a single
            // page both nav buttons simply stay disabled ("1 of 1").
            if (pageCount < 1) { return ''; }
            var start = page * DRILL_PAGE_SIZE + 1;
            var end = Math.min((page + 1) * DRILL_PAGE_SIZE, total);
            var prevDis = page <= 0 ? ' disabled' : '';
            var nextDis = page >= pageCount - 1 ? ' disabled' : '';
            var showing = msg('VAS_024_Showing', 'Showing') + ' ' + start + '–' + end
                + ' ' + msg('VAS_024_Of', 'of') + ' ' + total;
            var ofLabel = (page + 1) + ' ' + msg('VAS_024_Of', 'of') + ' ' + pageCount;
            return '<div class="vas-towdg-drill-pager">'
                + '<span class="vas-towdg-drill-pager-info"' + mk('VAS_024_Showing', 'VAS_024_Of') + '>' + toEsc(showing) + '</span>'
                + '<div class="vas-towdg-drill-pager-nav">'
                +   '<button type="button" class="vas-towdg-drill-pager-btn vas-towdg-drill-pager-prev"' + prevDis
                +     mk('VAS_024_PrevPage') + ' aria-label="' + toEsc(msg('VAS_024_PrevPage', 'Previous page')) + '">'
                +     '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>'
                +   '</button>'
                +   '<span class="vas-towdg-drill-pager-label"' + mk('VAS_024_Of') + '>' + toEsc(ofLabel) + '</span>'
                +   '<button type="button" class="vas-towdg-drill-pager-btn vas-towdg-drill-pager-next"' + nextDis
                +     mk('VAS_024_NextPage') + ' aria-label="' + toEsc(msg('VAS_024_NextPage', 'Next page')) + '">'
                +     '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>'
                +   '</button>'
                + '</div>'
                + '</div>';
        }

        /* Full, thousand-separated amount for hover tooltips (rules 14/15).
           Precision comes from the system standard precision, never hard-coded. */
        function formatFull(number, stdPrecision) {
            var prec = VIS.Env.getCtx().getStdPrecision();
            if (prec == null || isNaN(prec)) { prec = stdPrecision != null ? stdPrecision : 2; }
            return Number(number || 0).toLocaleString(window.navigator.language, {
                minimumFractionDigits: prec,
                maximumFractionDigits: prec
            });
        }

        /* Full amount with the currency sign for tooltips; the browser culture places the sign
           and the minus (VAS.formatAmountByBrowser), old "symbol + space + number" as fallback. */
        function formatFullMoney(value, sym, isoCode, precision) {
            if (window.VAS && typeof VAS.formatAmountByBrowser === 'function') {
                try { return VAS.formatAmountByBrowser(value, isoCode, precision, { symbol: sym }); } catch (e) { if (window.console) { console.log(e); } }
            }
            return sym + ' ' + formatFull(value, precision);
        }

        function formatQty(value) {
            return Number(value || 0).toLocaleString(window.navigator.language, {
                maximumFractionDigits: 2
            });
        }

        function msg(key, fallback) {
            return VIS.Msg.getMsg(key);
        }

        function showOutstandingDialog() {
            if (!$outstandingDialog) { return; }
            $outstandingDialog.dialog('open');
            $outstandingDialog.dialog('option', 'position', { my: 'center', at: 'center', of: window });
        }

        function toEsc(value) {
            return $('<div>').text(value == null ? '' : value).html();
        }

        /* data-msgkey: every element that shows a message carries the key(s) it shows (comma-separated). */
        function msgKeys() { var keys = []; for (var i = 0; i < arguments.length; i++) { var k = arguments[i]; if (k && keys.indexOf(k) < 0) keys.push(k); } return keys.join(", "); }
        function mk() { var keys = msgKeys.apply(null, arguments); return keys ? ' data-msgkey="' + toEsc(keys) + '"' : ""; }

        this.closeOutstandingDialog = function () {
            if ($outstandingDialog) {
                if ($outstandingDialog.dialog('isOpen')) {
                    $outstandingDialog.dialog('close');
                } else {
                    $outstandingDialog.dialog('destroy');
                    $outstandingDialog.remove();
                    $outstandingDialog = null;
                    drillData = null;
                    drillPage = 0;
                }
            }
        };

        /* Compose the KPI metric: compact amount with the currency-symbol span; the
           browser culture places the sign and the minus (VAS.formatAmountByBrowser,
           20-Nov-2026). Mirrors VIS.OutstandingSalesOrderWidget.formatMetric. */
        function formatMetric(value, symbol, isoCode, precision) {
            value = Number(value || 0);
            return VAS.formatAmountByBrowser(value, isoCode, precision, {
                compact: true,
                symbol: symbol,
                symbolWrap: function (s) { return '<span class="vas-towdg-cur">' + toEsc(s) + '</span>'; }
            });
        }

        /* ---- Busy indicator ---- */
        function createBusyIndicator() {
            $bsyDiv = $('<div class="vis-busyindicatorouterwrap vas-widget-busy-wrap"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $bsyDiv[0].style.visibility = 'visible';
            $root.append($bsyDiv);
        }

        /* ---- Refresh ---- */
        this.refreshWidget = function () {
            $bsyDiv[0].style.visibility = 'visible';
            $container.empty();
            $self.intialLoad();
        };

        this.getRoot = function () {
            return $root;
        };
    };

    /* ---- Prototype ---- */
    VAS.VAS_024_TotalOutstandingWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.widgetInfo = frame.widgetInfo;
        this.windowNo = windowNo;
        this.initalize();
        this.frame.getContentGrid().append(this.getRoot());
        // Self-wire the dashboard-width CSS variable (--dash-inline-size) the clamps read.
        ensureDashInlineSizeVar(this.getRoot());
        var self = this;
        window.setTimeout(function () {
            self.intialLoad();
        }, 50);
    };

    VAS.VAS_024_TotalOutstandingWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_024_TotalOutstandingWidget.prototype.widgetSizeChange = function (widget) {
        this.widgetInfo = widget;
    };

    VAS.VAS_024_TotalOutstandingWidget.prototype.dispose = function () {
        if (this.closeOutstandingDialog) {
            this.closeOutstandingDialog();
        }
        if (this.frame) {
            this.frame.dispose();
        }
        this.frame = null;
        this.windowNo = null;
    };

})(VAS, jQuery);
