/************************************************************
 * Module Name    : VAS
 * Purpose        : Payable Aging + Payment Health KPI Widget
 * chronological  : Development
 * Created Date   : 13 May 2026
 * Created by     : Humam Yousif
 *
 * AD_Message keys needed (add via System Messages):
 *   VAS_019_PayableAging     => "Payable Aging"
 *   VAS_019_PaymentHealth    => "Payment Health"
 *   VAS_019_Overdue          => "overdue"
 *   VAS_019_Aging0to30       => "0–30d"
 *   VAS_019_Aging31to60      => "31–60d"
 *   VAS_019_Aging61to90      => "61–90d"
 *   VAS_019_Aging90Plus      => "90+d"
 *   VAS_019_PaidOnTime       => "Paid on time"
 *   VAS_019_Paid             => "Paid"
 *   VAS_019_Pending          => "Pending"
 *   VAS_019_OverdueLabel     => "Overdue"
 *   VAS_019_InvSuffix        => "inv."
 *   VAS_019_Crore            => "Cr"
 *   VAS_019_Lakh             => "L"
 *   VAS_019_Thousand         => "K"
 *   VAS_019_Million          => "M"
 *   VAS_019_Billion          => "B"
 *   VAS_019_Trillion         => "T"
 ***********************************************************/
; VAS = window.VAS || {};
; (function (VAS, $) {

    /* ---- Message helper: returns the AD_Message text, or the inline default
         when the system has no message for the key. ---- */
    function msg(key, fallback) {
        return VIS.Msg.getMsg(key);
    }

    /* data-msgkey: every element that shows a message carries the key(s) it shows (comma-separated). */
    function msgKeys() { var keys = []; for (var i = 0; i < arguments.length; i++) { var k = arguments[i]; if (k && keys.indexOf(k) < 0) keys.push(k); } return keys.join(", "); }
    function mk() { var keys = msgKeys.apply(null, arguments); return keys ? ' data-msgkey="' + String(keys).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '"' : ""; }

    /* Keep --dash-inline-size on :root equal to the dashboard container's current
       pixel width so the em-anchor clamps resolve against the dashboard's visible
       width, not the viewport. One document-level ResizeObserver serves every widget;
       without a marked container — or without ResizeObserver — the CSS falls back to
       100vw. (Mirrors VAS_024_TotalOutstandingWidget.) */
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

    /* Chart.js registers every chart against its canvas ELEMENT. Constructing a
       second chart on a canvas that still owns a live instance throws
       "Canvas is already in use. Chart with ID 'n' must be destroyed before the
       canvas can be reused." A widget's own _chartInst only tracks charts THIS
       instance created — one left behind by a previous instance (disposed without
       destroy, or a widget id that repeats across dashboards) is invisible to it.
       So ask Chart.js which instance owns the canvas and destroy that one too. */
    function releaseCanvas(el) {
        if (!el || typeof Chart === 'undefined') { return; }
        var owner = null;
        if (typeof Chart.getChart === 'function') {
            owner = Chart.getChart(el);                       // Chart.js v3 / v4
        } else if (Chart.instances) {                          // v2 fallback
            for (var k in Chart.instances) {
                if (Chart.instances[k] && Chart.instances[k].canvas === el) { owner = Chart.instances[k]; break; }
            }
        }
        if (owner) { try { owner.destroy(); } catch (e) { } }
    }

    VAS.VAS_019_PayableAgingWidget = function () {
        this.frame;
        this.windowNo;
        var $bsyDiv;
        var $self     = this;
        var $root     = $('<div class="h-100 w-100 vas-widget-bg vas-pawdg-root">');
        var $container;
        var widgetID  = null;
        var _chartInst = null;
        var _drawTimer = null;

        $self._kpiData   = null;
        $self._drawChart = null;
        $self._disposed  = false;

        /* Always resolve the canvas inside THIS widget's root. document.getElementById
           returns the first match in the document, so two widget instances that end up
           with the same widgetID would otherwise both draw onto the first canvas — the
           other classic trigger of the "canvas is already in use" error. */
        function canvasEl() { return $root.find('.vas-pawdg-donut-canvas')[0] || null; }

        /* Tear down this widget's chart plus any instance still holding its canvas,
           and cancel a deferred draw so it cannot fire after the canvas is gone. */
        function destroyChart() {
            if (_drawTimer) { window.clearTimeout(_drawTimer); _drawTimer = null; }
            if (_chartInst) { try { _chartInst.destroy(); } catch (e) { } _chartInst = null; }
            releaseCanvas(canvasEl());
        }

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
                url: VIS.Application.contextUrl + 'VAS/VAS_019_PayableAgingWidget/GetPayableAgingKpi',
                dataType: 'json',
                async: true,
                success: function (data) {
                    $self._kpiData = typeof data === 'string' ? JSON.parse(data) : data;
                    if ($self._kpiData) { renderKpi($self._kpiData); }
                    $bsyDiv[0].style.visibility = 'hidden';
                },
                error: function () {
                    $bsyDiv[0].style.visibility = 'hidden';
                }
            });
        };

        /* ---- Build root shell ---- */
        function buildShell() {
            $container = $('<div class="vas-pawdg-container" id="vas_pawdg_cont_' + widgetID + '">');
            $root.append($container);
        }

        /* ---- Render KPI content ---- */
        function renderKpi(data) {
            destroyChart();          // release the OLD canvas before it is removed
            $container.empty();

            var sym       = data.CurSymbol || '';
            var totalOpen = data.Bucket0to30 + data.Bucket31to60 + data.Bucket61to90 + data.Bucket90Plus;
            var totalAll  = data.PaidAmount  + data.PendingAmount + data.OverdueAmount;

            var paidPct    = totalAll > 0 ? Math.round((data.PaidAmount    / totalAll) * 100) : 0;
            var pendingPct = totalAll > 0 ? Math.round((data.PendingAmount / totalAll) * 100) : 0;
            var overduePct = totalAll > 0 ? Math.round((data.OverdueAmount / totalAll) * 100) : 0;

            var html = ''
                /* ---- Header ---- */
                + '<div class="vas-pawdg-header">'
                +   '<div class="vas-pawdg-title"' + mk('VAS_019_PayableAging') + '>'
                +     '<svg class="vas-pawdg-title-icon" viewBox="0 0 24 24" fill="none"'
                +         ' stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
                +       '<circle cx="12" cy="12" r="10"/>'
                +       '<polyline points="12 6 12 12 16 14"/>'
                +     '</svg>'
                +     msg('VAS_019_PayableAging', 'Payable Aging')
                +   '</div>'
                +   '<span class="vas-pawdg-chip"' + mk('VAS_019_Overdue') + '>' + data.OverdueCount + ' ' + msg('VAS_019_Overdue', 'overdue') + '</span>'
                + '</div>'

                /* ---- Aging bars ---- */
                + '<div class="vas-pawdg-aging-bars">'
                +   buildAgingRow('VAS_019_Aging0to30',  '0–30d',  data.Bucket0to30,  data.Count0to30,  totalOpen, sym, data.StdPrecision, 'vas-pawdg-ag-fill--green')
                +   buildAgingRow('VAS_019_Aging31to60', '31–60d', data.Bucket31to60, data.Count31to60, totalOpen, sym, data.StdPrecision, 'vas-pawdg-ag-fill--amber')
                +   buildAgingRow('VAS_019_Aging61to90', '61–90d', data.Bucket61to90, data.Count61to90, totalOpen, sym, data.StdPrecision, 'vas-pawdg-ag-fill--orange')
                +   buildAgingRow('VAS_019_Aging90Plus', '90+d',   data.Bucket90Plus, data.Count90Plus, totalOpen, sym, data.StdPrecision, 'vas-pawdg-ag-fill--red')
                + '</div>'

                /* ---- Divider ---- */
                + '<div class="vas-pawdg-divider"></div>'

                /* ---- Payment Health header ---- */
                + '<div class="vas-pawdg-section-header"' + mk('VAS_019_PaymentHealth') + '>'
                +   '<svg class="vas-pawdg-title-icon" viewBox="0 0 24 24" fill="none"'
                +       ' stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
                +     '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>'
                +   '</svg>'
                +   msg('VAS_019_PaymentHealth', 'Payment Health')
                + '</div>'

                /* ---- Donut (Chart.js) ---- */
                + '<div class="vas-pawdg-health-row">'
                +   '<div class="vas-pawdg-donut-wrap">'
                +     '<canvas class="vas-pawdg-donut-canvas" id="vas_pawdg_donut_' + widgetID + '"></canvas>'
                +   '</div>'
                + '</div>'

                /* ---- Legend ---- */
                + '<div class="vas-pawdg-legend">'
                +   buildLegendRow('vas-pawdg-dot--ok',   msg('VAS_019_PaidOnTime', 'Paid on time'),   formatAmount(data.PaidAmount,    sym, data.StdPrecision) + ' · ' + paidPct    + '%', 'vas-pawdg-lv-ok', 'VAS_019_PaidOnTime')
                +   buildLegendRow('vas-pawdg-dot--info', msg('VAS_019_Pending', 'Pending'),       formatAmount(data.PendingAmount, sym, data.StdPrecision) + ' · ' + pendingPct + '%', 'vas-pawdg-lv-info', 'VAS_019_Pending')
                +   buildLegendRow('vas-pawdg-dot--err',  msg('VAS_019_OverdueLabel', 'Overdue'),  formatAmount(data.OverdueAmount, sym, data.StdPrecision) + ' · ' + overduePct + '%', 'vas-pawdg-lv-err', 'VAS_019_OverdueLabel')
                + '</div>';

            $container.html(html);

            /* Animate aging bar fills from 0 → target width */
            window.setTimeout(function () {
                $container.find('.vas-pawdg-ag-fill').each(function () {
                    $(this).css('width', $(this).data('w') + '%');
                });
            }, 60);

            /* Draw Chart.js donut */
            _drawTimer = window.setTimeout(function () { _drawTimer = null; drawDonut(data, paidPct); }, 80);
        }

        /* ---- Chart.js Donut (Payment Health) ---- */
        function drawDonut(data, paidPct) {
            if (typeof Chart === 'undefined' || $self._disposed) { return; }
            var el = canvasEl();
            if (!el) { return; }

            destroyChart();          // own instance + whoever else owns this canvas

            var sym      = data.CurSymbol || '';
            var totalAll = data.PaidAmount + data.PendingAmount + data.OverdueAmount;
            if (totalAll <= 0) { return; }

            var pct = (paidPct !== undefined) ? paidPct
                    : Math.round((data.PaidAmount / totalAll) * 100);

            var centerPlugin = {
                id: 'VAS_019_pawdg_center_' + widgetID,
                afterDraw: function (chart) {
                    var ctx = chart.ctx;
                    var cx  = (chart.chartArea.left + chart.chartArea.right) / 2;
                    var cy  = (chart.chartArea.top  + chart.chartArea.bottom) / 2;
                    /* Font scales with the rendered donut size (chart.width, in CSS px),
                       so the center text auto-maintains its proportion on zoom / resize.
                       'fs' is the "Paid" label base; the percentage is drawn larger. */
                    var fs    = Math.max(12, Math.min(18, chart.width / 11));
                    var pctFs = fs + 8;
                    ctx.save();
                    ctx.textAlign    = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillStyle    = '#102C3F';
                    ctx.font         = 'bold ' + pctFs + 'px Roboto, sans-serif';
                    ctx.fillText(pct + '%', cx, cy - fs * 0.5);
                    ctx.font      = fs + 'px Roboto, sans-serif';
                    ctx.fillStyle = '#5F7283';
                    ctx.fillText(msg('VAS_019_Paid', 'Paid'), cx, cy + fs * 0.85);
                    ctx.restore();
                }
            };

            _chartInst = new Chart(el, {
                type: 'doughnut',
                data: {
                    labels: [
                        msg('VAS_019_PaidOnTime', 'Paid on time'),
                        msg('VAS_019_Pending', 'Pending'),
                        msg('VAS_019_OverdueLabel', 'Overdue')
                    ],
                    datasets: [{
                        data: [data.PaidAmount, data.PendingAmount, data.OverdueAmount],
                        backgroundColor: ['#20A464', '#0083DA', '#D14545'],
                        borderWidth: 2,
                        borderColor: 'rgba(255,255,255,0.8)',
                        hoverBorderWidth: 2
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '60%',
                    layout: { padding: 4 },
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            callbacks: {
                                label: function (ctx) {
                                    var p = Math.round((ctx.raw / totalAll) * 100);
                                    return ' ' + ctx.label + ': ' + formatAmount(ctx.raw, sym, data.StdPrecision) + '  (' + p + '%)';
                                }
                            }
                        }
                    }
                },
                plugins: [centerPlugin]
            });
        }

        /* ---- Build one aging row (label | bar | amount | count) ---- */
        function buildAgingRow(msgKey, defaultLabel, amount, count, totalOpen, sym, stdPrecision, colorClass) {
            var pct    = totalOpen > 0 ? Math.round((amount / totalOpen) * 100) : 0;
            var amtFmt = formatAmount(amount, sym, stdPrecision);
            var cntFmt = count + ' ' + msg('VAS_019_InvSuffix', 'inv.');
            return '<div class="vas-pawdg-aging-row">'
                + '<div class="vas-pawdg-ag-lbl"' + mk(msgKey) + '>' + msg(msgKey, defaultLabel) + '</div>'
                + '<div class="vas-pawdg-ag-track">'
                +   '<div class="vas-pawdg-ag-fill ' + colorClass + '" data-w="' + pct + '"></div>'
                + '</div>'
                + '<div class="vas-pawdg-ag-val">' + amtFmt + '</div>'
                + '<div class="vas-pawdg-ag-cnt"' + mk('VAS_019_InvSuffix') + '>' + cntFmt + '</div>'
                + '</div>';
        }

        /* ---- Build one legend row ---- */
        function buildLegendRow(dotClass, label, value, valueClass, labelKey) {
            return '<div class="vas-pawdg-legend-row">'
                +   '<span class="vas-pawdg-legend-lhs">'
                +     '<span class="vas-pawdg-legend-dot ' + dotClass + '"></span>'
                +     '<span class="vas-pawdg-legend-label"' + mk(labelKey) + '>' + label + '</span>'
                +   '</span>'
                +   '<span class="vas-pawdg-legend-value ' + valueClass + '">' + value + '</span>'
                + '</div>';
        }

        /* ---- Amount formatter ----
             Compact scaling (Indian vs international, chosen from the base-currency
             ISO) with the currency symbol; the browser culture places the sign and the
             minus (VAS.formatAmountByBrowser, 20-Nov-2026). Returns plain text. */
        function formatAmount(number, sym, stdPrecision) {
            number = Number(number || 0);
            var iso  = ($self._kpiData && $self._kpiData.CurIso) || '';
            return VAS.formatAmountByBrowser(number, iso, stdPrecision, { compact: true, symbol: sym });
        }

        /* ---- Busy indicator ---- */
        function createBusyIndicator() {
            $bsyDiv = $('<div class="vis-busyindicatorouterwrap vas-widget-busy-wrap"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $bsyDiv[0].style.visibility = 'visible';
            $root.append($bsyDiv);
        }

        /* ---- Refresh ---- */
        this.refreshWidget = function () {
            destroyChart();
            $self._kpiData = null;
            $bsyDiv[0].style.visibility = 'visible';
            $container.empty();
            $self.intialLoad();
        };

        this.getRoot = function () { return $root; };

        $self._drawChart = function (data) {
            if (!data) { return; }
            var totalAll = data.PaidAmount + data.PendingAmount + data.OverdueAmount;
            var paidPct  = totalAll > 0 ? Math.round((data.PaidAmount / totalAll) * 100) : 0;
            drawDonut(data, paidPct);
        };
        $self._destroyChart = destroyChart;
    };

    /* ---- Prototype ---- */
    VAS.VAS_019_PayableAgingWidget.prototype.init = function (windowNo, frame) {
        this.frame      = frame;
        this.widgetInfo = frame.widgetInfo;
        this.windowNo   = windowNo;
        this.initalize();
        this.frame.getContentGrid().append(this.getRoot());
        // Self-wire the dashboard-width CSS variable (--dash-inline-size) the clamps read.
        ensureDashInlineSizeVar(this.getRoot());
        var self = this;
        window.setTimeout(function () { self.intialLoad(); }, 50);
    };

    VAS.VAS_019_PayableAgingWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_019_PayableAgingWidget.prototype.widgetSizeChange = function (widget) {
        this.widgetInfo = widget;
        var self = this;
        if (self._kpiData && self._drawChart) {
            window.setTimeout(function () {
                if (!self._disposed) { self._drawChart(self._kpiData); }
            }, 100);
        }
    };

    VAS.VAS_019_PayableAgingWidget.prototype.dispose = function () {
        // Destroy the chart BEFORE the frame drops the DOM: a chart left registered
        // against a removed canvas keeps that canvas "in use", so the next widget
        // that reuses it fails with "Canvas is already in use".
        this._disposed = true;
        if (this._destroyChart) { this._destroyChart(); }
        if (this.frame) { this.frame.dispose(); }
        this.frame    = null;
        this.windowNo = null;
    };

})(VAS, jQuery);
