/************************************************************
 * Module Name    : VAS
 * Purpose        : Monthly Purchase Spend Trend Widget (line chart)
 * Created Date   : 14 May 2026
 * Created by     : Humam Yousif
 *
 * AD_Message keys needed (add via System Messages):
 *   VAS_017_MonthlyPurchaseSpend => "Monthly Purchase Spend"
 *   VAS_017_ThisYear             => "This year"
 *   VAS_017_LastYear             => "Last year"
 *   VAS_017_Monthly              => "Monthly"
 *   VAS_017_Quarterly            => "Quarterly"
 *   VAS_017_Q1                   => "Q1"
 *   VAS_017_Q2                   => "Q2"
 *   VAS_017_Q3                   => "Q3"
 *   VAS_017_Q4                   => "Q4"
 *   VAS_017_Crore                => "Cr"
 *   VAS_017_Lakh                 => "L"
 *   VAS_017_Thousand             => "K"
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

    VAS.VAS_017_MonthlyPurchaseSpendWidget = function () {
        this.frame;
        this.windowNo;
        var $bsyDiv;
        var $self        = this;
        var $root        = $('<div class="h-100 w-100 vas-widget-bg vas-mpswdg-root">');
        var $container;
        var widgetID     = null;
        var _currentMode = 'monthly';
        var _chartInst   = null;
        var _drawTimer   = null;

        $self._kpiData   = null;
        $self._drawChart = null;
        $self._disposed  = false;

        /* Always resolve the canvas inside THIS widget's root. document.getElementById
           returns the first match in the document, so two widget instances that end up
           with the same widgetID would otherwise both draw onto the first canvas — the
           other classic trigger of the "canvas is already in use" error. */
        function canvasEl() { return $root.find('.vas-mpswdg-canvas')[0] || null; }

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
                url: VIS.Application.contextUrl + 'VAS/VAS_017_MonthlyPurchaseSpendWidget/GetMonthlyPurchaseSpend',
                dataType: 'json',
                async: true,
                success: function (data) {
                    $self._kpiData = typeof data === 'string' ? JSON.parse(data) : data;
                    if ($self._kpiData) { renderWidget($self._kpiData); }
                    $bsyDiv[0].style.visibility = 'hidden';
                },
                error: function () {
                    $bsyDiv[0].style.visibility = 'hidden';
                }
            });
        };

        /* ---- Shell ---- */
        function buildShell() {
            $container = $('<div class="vas-mpswdg-container" id="vas_mpswdg_cont_' + widgetID + '">');
            $root.append($container);
        }

        /* ---- Render HTML frame then draw chart ---- */
        function renderWidget(data) {
            destroyChart();          // release the OLD canvas before it is removed
            $container.empty();
            _currentMode = 'monthly';

            var html = '<div class="vas-mpswdg-header">'
                +   '<div class="vas-mpswdg-title"' + mk('VAS_017_MonthlyPurchaseSpend') + '>'
                +     '<svg class="vas-mpswdg-title-icon" viewBox="0 0 24 24" fill="none"'
                +         ' stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
                +       '<polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/>'
                +       '<polyline points="17 6 23 6 23 12"/>'
                +     '</svg>'
                +     msg('VAS_017_MonthlyPurchaseSpend', 'Monthly Purchase Spend')
                +   '</div>'
                +   '<div class="vas-mpswdg-header-right">'
                +     '<div class="vas-mpswdg-tabs">'
                +       '<button class="vas-mpswdg-tab vas-mpswdg-tab-active" data-mode="monthly"' + mk('VAS_017_Monthly') + '>'
                +         msg('VAS_017_Monthly', 'Monthly')
                +       '</button>'
                +       '<button class="vas-mpswdg-tab" data-mode="quarterly"' + mk('VAS_017_Quarterly') + '>'
                +         msg('VAS_017_Quarterly', 'Quarterly')
                +       '</button>'
                +     '</div>'
                +   '</div>'
                + '</div>'
                + '<div class="vas-mpswdg-chart-wrap">'
                +   '<canvas class="vas-mpswdg-canvas" id="vas_mpswdg_cv_' + widgetID + '"></canvas>'
                + '</div>'
                + '<div class="vas-mpswdg-footer">'
                +   '<div class="vas-mpswdg-legend">'
                +     '<span class="vas-mpswdg-legend-item"' + mk('VAS_017_ThisYear') + '>'
                +       '<span class="vas-mpswdg-leg-line vas-mpswdg-leg-solid"></span>'
                +       msg('VAS_017_ThisYear', 'This year')
                +     '</span>'
                +     '<span class="vas-mpswdg-legend-item"' + mk('VAS_017_LastYear') + '>'
                +       '<span class="vas-mpswdg-leg-line vas-mpswdg-leg-dashed"></span>'
                +       msg('VAS_017_LastYear', 'Last year')
                +     '</span>'
                +   '</div>'
                + '</div>';

            $container.html(html);

            $container.on('click', '.vas-mpswdg-tab', function () {
                $container.find('.vas-mpswdg-tab').removeClass('vas-mpswdg-tab-active');
                $(this).addClass('vas-mpswdg-tab-active');
                _currentMode = $(this).data('mode');
                drawChart(data);
            });

            _drawTimer = window.setTimeout(function () { _drawTimer = null; drawChart(data); }, 80);
        }

        /* ---- Chart.js Line Chart ---- */
        function drawChart(data) {
            if (typeof Chart === 'undefined' || $self._disposed) { return; }
            var el = canvasEl();
            if (!el) { return; }

            destroyChart();          // own instance + whoever else owns this canvas

            var cy  = data.CurrentYear || [];
            var ly  = data.LastYear    || [];
            var sym = data.CurSymbol   || '';
            var d1, d2, xLabels;

            if (_currentMode === 'quarterly') {
                d1 = [
                    cy[0] + cy[1] + cy[2],
                    cy[3] + cy[4] + cy[5],
                    cy[6] + cy[7] + cy[8],
                    cy[9] + cy[10] + cy[11]
                ];
                d2 = [
                    ly[0] + ly[1] + ly[2],
                    ly[3] + ly[4] + ly[5],
                    ly[6] + ly[7] + ly[8],
                    ly[9] + ly[10] + ly[11]
                ];
                xLabels = [
                    msg('VAS_017_Q1', 'Q1'),
                    msg('VAS_017_Q2', 'Q2'),
                    msg('VAS_017_Q3', 'Q3'),
                    msg('VAS_017_Q4', 'Q4')
                ];
            } else {
                /* Month axis driven by the client's fiscal calendar: 12 months from the FY
                   start, labelled "MMM yy" (e.g. Apr 26 … Mar 27). */
                var fyY = data.FyStartYear  || new Date().getFullYear();
                var fyM = data.FyStartMonth || 4;   /* 1-based month */
                xLabels = [];
                for (var k = 0; k < 12; k++) {
                    var dt  = new Date(fyY, (fyM - 1) + k, 1);
                    var mon = dt.toLocaleDateString(window.navigator.language, { month: 'short' });
                    var yy  = dt.getFullYear() % 100;
                    xLabels.push(mon + ' ' + (yy < 10 ? '0' + yy : yy));
                }
                d1 = cy.slice(0, 12);
                d2 = ly.slice(0, 12);
            }

            /* Replace zeros with null so Chart.js creates gaps (spanGaps: false) */
            d1 = d1.map(function (v) { return v > 0 ? v : null; });
            d2 = d2.map(function (v) { return v > 0 ? v : null; });

            _chartInst = new Chart(el, {
                type: 'line',
                data: {
                    labels: xLabels,
                    datasets: [
                        {
                            label: msg('VAS_017_ThisYear', 'This year'),
                            data: d1,
                            borderColor: '#0083DA',
                            backgroundColor: 'rgba(0,131,218,0.10)',
                            fill: true,
                            tension: 0.4,
                            spanGaps: false,
                            pointRadius: 3,
                            pointBackgroundColor: '#ffffff',
                            pointBorderColor: '#0083DA',
                            pointBorderWidth: 1.5,
                            borderWidth: 2
                        },
                        {
                            label: msg('VAS_017_LastYear', 'Last year'),
                            data: d2,
                            borderColor: 'rgba(0,131,218,0.38)',
                            backgroundColor: 'transparent',
                            fill: false,
                            tension: 0.4,
                            spanGaps: false,
                            borderDash: [5, 4],
                            pointRadius: 0,
                            /* Show a marker on hover so the previous-year value surfaces too. */
                            pointHoverRadius: 3,
                            pointHoverBackgroundColor: '#ffffff',
                            pointHoverBorderColor: 'rgba(0,131,218,0.6)',
                            pointHoverBorderWidth: 1.5,
                            borderWidth: 1.5
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    /* Hover a month to show BOTH this-year and last-year values at that point. */
                    interaction: { mode: 'index', intersect: false },
                    layout: { padding: { top: 4, right: 8 } },
                    plugins: {
                        legend: { display: false },   /* custom HTML legend at the bottom */
                        tooltip: {
                            callbacks: {
                                label: function (ctx) {
                                    if (ctx.raw === null) { return null; }
                                    return ' ' + ctx.dataset.label + ': ' + fmtMoney(ctx.raw, sym, data.StdPrecision);
                                }
                            }
                        }
                    },
                    scales: {
                        x: {
                            grid: { display: false },
                            ticks: {
                                font: { family: 'Roboto, sans-serif', size: 10 },
                                color: '#5F7283'
                            },
                            border: { display: false }
                        },
                        y: {
                            grid: { color: 'rgba(0,0,0,0.06)' },
                            ticks: {
                                font: { family: 'Roboto, sans-serif', size: 10 },
                                color: '#5F7283',
                                maxTicksLimit: 6,
                                callback: function (v) { return fmtMoney(v, sym, data.StdPrecision); }
                            },
                            border: { display: false }
                        }
                    }
                }
            });
        }

        /* ---- Compact amount formatter ----
             Compact scaling (Indian vs international, per base-currency ISO) with the
             currency sign; the browser culture places the sign and the minus
             (VAS.formatAmountByBrowser, 20-Nov-2026). Returns plain text. */
        function fmtMoney(val, sym, stdPrecision) {
            var d = $self._kpiData || {};
            return VAS.formatAmountByBrowser(val, d.CurIso || '', (d.StdPrecision != null ? d.StdPrecision : stdPrecision), { compact: true, symbol: sym });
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

        $self._drawChart    = drawChart;
        $self._destroyChart = destroyChart;
    };

    /* ---- Prototype ---- */
    VAS.VAS_017_MonthlyPurchaseSpendWidget.prototype.init = function (windowNo, frame) {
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

    VAS.VAS_017_MonthlyPurchaseSpendWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_017_MonthlyPurchaseSpendWidget.prototype.widgetSizeChange = function (widget) {
        this.widgetInfo = widget;
        var self = this;
        if (self._kpiData && self._drawChart) {
            window.setTimeout(function () {
                if (!self._disposed) { self._drawChart(self._kpiData); }
            }, 100);
        }
    };

    VAS.VAS_017_MonthlyPurchaseSpendWidget.prototype.dispose = function () {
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
