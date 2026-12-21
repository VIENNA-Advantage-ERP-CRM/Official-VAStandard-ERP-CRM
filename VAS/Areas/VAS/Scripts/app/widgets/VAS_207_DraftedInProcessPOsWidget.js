/**
 * Module Name : VAS
 * Purpose     : Widget 05 - Drafted / In-Process POs (Purchase Order Dashboard)
 *               Read-only 3x1 glass KPI tile with drill-down modal work queue for
 *               Drafted ('DR') and In Progress ('IP') Purchase Orders.
 * Prefix      : VAS_207_
 * VAS163 2026-12-01: data-msgkey on every element showing a message (coding standard).
 *
 * Summary Message Table:
 *  #  | Current Text                         | Message Key
 * ----+--------------------------------------+-----------------------------------
 *  1  | Drafted / In-Process POs             | VAS_207_DraftedInProcessPOs
 *  2  | Drafted                              | VAS_Drafted
 *  3  | In Progress                          | VAS_207_InProgress
 *  4  | Total documents                      | VAS_207_TotalDocuments
 *  5  | Value                                | VAS_Value
 *  6  | Documents                            | VAS_207_Documents
 *  7  | PO No                                | VAS_PONo
 *  8  | PO date                              | VAS_PODate
 *  9  | Vendor                               | VAS_Vendor
 * 10  | Representative                       | VAS_Representative
 * 11  | Lines                                | VAS_Lines
 * 12  | Stage                                | VAS_207_Stage
 * 13  | drafted -<br/>in process             | VAS_DraftedInProcessLabel
 * 14  | Purchase order lines                 | VAS_207_POLines
 * 15  | Product                              | VAS_Product
 * 16  | Attribute                            | VAS_Attribute
 * 17  | UoM                                  | VAS_UOM
 * 18  | Ordered                              | VAS_Ordered
 * 19  | Received                             | VAS_Received
 * 20  | Pending                              | VAS_Pending
 * 21  | Rate                                 | VAS_Rate
 * 22  | Amount                               | VAS_Amount
 * 23  | Line status                          | VAS_LineStatus
 * 24  | Qty ordered                          | VAS_QtyOrdered
 * 25  | Qty pending                          | VAS_QtyPending
 * 26  | Showing                              | VAS_Showing
 * 27  | of                                   | VAS_Of
 * 28  | newest first                         | VAS_207_NewestFirst
 * 29  | No drafted or in-process POs         | VAS_207_NoDraftedInProcessPOs
 * 30  | Couldn't load data                   | VAS_CouldntLoad
 * 31  | Close                                | VAS_Close
 * 32  | Back                                 | VAS_Back
 * 33  | View lines                           | VAS_207_ViewLines
 * 34  | Open record                          | VAS_OpenRecord
 * 35  | Purchase order                       | VAS_PurchaseOrder
 * 36  | No line items found.                 | VAS_207_NoRecordsFound
 * 37  | lines of                             | VAS_LinesOf
 * 38  | Previous                             | VAS_207_Previous
 * 39  | Next                                 | VAS_207_Next
 */

; VAS = window.VAS || {};

; (function (VAS, $) {

    function ensureDashInlineSizeVar($el) {
        if (window.__vasDashInlineSizeObserver) { return; }
        if (typeof ResizeObserver === 'undefined') { return; }

        var container = $el.closest('.vis-widget-container, [data-dashboard-container], .vis-widget-body, body')[0];
        if (!container) { return; }

        var write = function () {
            var w = container.clientWidth || window.innerWidth;
            if (w > 0) {
                document.documentElement.style.setProperty('--dash-inline-size', w + 'px');
            }
        };

        window.__vasDashInlineSizeObserver = new ResizeObserver(write);
        window.__vasDashInlineSizeObserver.observe(container);
        window.addEventListener('resize', write);
        write();
    }

    VAS.VAS_207_DraftedInProcessPOsWidget = function () {

        this.frame = null;
        this.windowNo = 0;
        this.AD_UserHomeWidgetID = 0;

        var $self = this;
        var $wrapper = $('<div class="vas-207-widget-container"></div>');
        var $card = null;
        var $kpiVal = null;
        var $kpiMeta = null;
        var $kpiSplit = null;
        var $kpiSplitLabel = null;
        var $busy = null;

        var widgetObserver = null;
        var cachedData = null;
        var $activeModalOverlay = null;

        var modalStack = [];
        var modalCurrentPage = 0;
        var modalPageSize = 10;
        var linesCurrentPage = 0;
        var linesPageSize = 10;
        var linesRefit = null;
        var mainRefit = null; // VAS163 2026-12-02: Sr 200 re-fit of the documents page on window resize

        function lbl(key, fallback) {
            return VIS.Msg.getMsg(key);
        }

        function esc(s) {
            return String(s == null ? '' : s)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        }

        function formatNumber(num) {
            return Number(num || 0).toLocaleString(window.navigator.language); // VAS163 2026-11-10: browser locale (6-Nov retest2).
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        // VAS163 2026-11-12: server ISO + precision through VAS.formatAmountByBrowser; the browser culture
        // places the symbol and picks the compact form (was symbol + ' ' + number and INR-specific compact tiers).
        // precision: the document currency's (lines) or, when omitted, the base currency's from the summary payload.
        function formatCurrency(val, symbol, iso, precision) {
            var v = Number(val || 0);
            var p = (typeof precision === 'number' && precision >= 0) ? precision
                : ((cachedData && typeof cachedData.precision === 'number' && cachedData.precision >= 0) ? cachedData.precision : undefined);
            return VAS.formatAmountByBrowser(v, iso || '', p, { compact: Math.abs(v) >= 1e5, symbol: symbol || '' });
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatIsoDate(iso) {
            var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
            if (!m) { return ''; }
            return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
                .toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' });
        }

        function showBusy(show) {
            if ($busy && $busy[0]) {
                $busy.toggleClass('vas-207-hidden', !show);
            }
        }

        this.Initalize = function () {
            createWidgetDOM();
            setupResizeObserver();
            loadWidgetData();
        };

        function setupResizeObserver() {
            if (typeof ResizeObserver === 'undefined') { return; }
            try {
                widgetObserver = new ResizeObserver(function (entries) {
                    for (var i = 0; i < entries.length; i++) {
                        var width = entries[i].contentRect.width;
                        if (width > 0 && $wrapper[0]) {
                            $wrapper[0].style.setProperty('--widget-inline-size', width + 'px');
                        }
                    }
                });
                widgetObserver.observe($wrapper[0]);
            } catch (e) { }
        }

        function createWidgetDOM() {
            var titleText = lbl("VAS_207_DraftedInProcessPOs", "Drafted / In-Process POs");

            $card = $(
                '<button type="button" class="vas-207-card vas-207-border-info" data-msgkey="VAS_207_DraftedInProcessPOs" aria-label="' + esc(titleText) + '">' +
                    '<p class="vas-207-title" data-msgkey="VAS_207_DraftedInProcessPOs">' + esc(titleText) + '</p>' +
                    '<div class="vas-207-kpi-row">' +
                        '<div class="vas-207-kpi-left">' +
                            '<p class="vas-207-kpi-val vas-207-val-info">—</p>' +
                            '<p class="vas-207-kpi-meta"></p>' +
                        '</div>' +
                        '<div class="vas-207-kpi-side">' +
                            // VAS163 2026-11-25: Sr 198 hyphen (not a dot) between the Drafted and In-Progress counts
                            '<div class="vas-207-side-v">— - —</div>' +
                            '<div class="vas-207-side-l" data-msgkey="VAS_Drafted, VAS_207_InProgress">' +
                                esc(lbl("VAS_Drafted", "drafted")) + ' -<br/>' +
                                esc(lbl("VAS_207_InProgress", "in process")) +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                '</button>'
            );

            $kpiVal = $card.find('.vas-207-kpi-val');
            $kpiMeta = $card.find('.vas-207-kpi-meta');
            $kpiSplit = $card.find('.vas-207-side-v');
            $kpiSplitLabel = $card.find('.vas-207-side-l');

            $card.on('click', function (e) {
                e.preventDefault();
                openDrilldownModal();
            });

            $card.on('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    openDrilldownModal();
                }
            });

            $wrapper.append($card);

            $busy = $('<div class="vas-207-busy vas-207-hidden"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $wrapper.append($busy);
        }

        function loadWidgetData() {
            showBusy(true);

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_207_DraftedInProcessPOsWidget/GetDraftedInProcessPOsData',
                type: 'GET',
                cache: false,
                dataType: 'json',
                success: function (res) {
                    var data = res;
                    if (typeof data === 'string') {
                        try { data = JSON.parse(data); } catch (e) { }
                    }
                    if (typeof data === 'string') {
                        try { data = JSON.parse(data); } catch (e) { }
                    }

                    if (!data || data.error) {
                        setError();
                        return;
                    }

                    cachedData = data;
                    renderMetric(data);
                },
                error: function () {
                    setError();
                },
                complete: function () {
                    showBusy(false);
                }
            });
        }

        function renderMetric(data) {
            var totalDocs = Number(data.totalDocuments || 0);
            var drafted = Number(data.draftedCount || 0);
            var inProgress = Number(data.inProgressCount || 0);
            var totalVal = Number(data.totalValue || 0);
            var sym = data.currencySymbol || data.currencyIso || ''; // VAS163 2026-11-10: browser locale (6-Nov retest2).
            var iso = data.currencyIso || '';

            if ($kpiVal) {
                $kpiVal.text(formatNumber(totalDocs));
                $kpiVal.attr('title', formatNumber(totalDocs));
            }

            if ($kpiMeta) {
                var metaFormatted = formatCurrency(totalVal, sym, iso);
                $kpiMeta.text(metaFormatted).removeAttr('data-msgkey');
                $kpiMeta.attr('title', metaFormatted);
            }

            if ($kpiSplit) {
                // VAS163 2026-11-30: each status followed by its count, one per row, labels and counts aligned:
                // "Drafted - 36" / "In Progress - 22" (as the Sales Order tile, Sr 310); replaces "36 - 22" over
                // stacked labels. Same labels as the drill-down pop-up of this widget.
                var draftedLabel = lbl("VAS_Drafted", "Drafted");
                var inProgressLabel = lbl("VAS_207_InProgress", "In Progress");
                if ($kpiSplitLabel) { $kpiSplitLabel.empty().removeAttr('data-msgkey'); }
                $kpiSplit.removeAttr('title').html(
                    '<span class="vas-207-st">' +
                        '<span class="vas-207-st-l" data-msgkey="VAS_Drafted" title="' + esc(draftedLabel) + '">' + esc(draftedLabel) + '</span><span class="vas-207-st-s">-</span>' +
                        '<span class="vas-207-st-n" title="' + esc(formatNumber(drafted)) + '">' + esc(formatNumber(drafted)) + '</span>' +
                        '<span class="vas-207-st-l" data-msgkey="VAS_207_InProgress" title="' + esc(inProgressLabel) + '">' + esc(inProgressLabel) + '</span><span class="vas-207-st-s">-</span>' +
                        '<span class="vas-207-st-n" title="' + esc(formatNumber(inProgress)) + '">' + esc(formatNumber(inProgress)) + '</span>' +
                    '</span>');
            }

            if ($card) {
                $card.prop('disabled', false);
            }
        }

        function setError() {
            cachedData = null;
            if ($kpiVal) {
                $kpiVal.text('—');
                $kpiVal.removeAttr('title');
            }
            if ($kpiMeta) {
                var errText = lbl("VAS_CouldntLoad", "Couldn't load data");
                $kpiMeta.text(errText).attr("data-msgkey", "VAS_CouldntLoad");
                $kpiMeta.attr('title', errText);
            }
            if ($kpiSplit) {
                $kpiSplit.text('— - —'); // VAS163 2026-11-25: Sr 198
                $kpiSplit.removeAttr('title');
            }
        }

        /* ============================================================
           DRILLDOWN MODAL ENGINE
           ============================================================ */

        function openDrilldownModal() {
            if (!cachedData) {
                loadWidgetData();
                return;
            }

            if ($activeModalOverlay) {
                $activeModalOverlay.remove();
                $activeModalOverlay = null;
            }

            modalStack = [];
            modalCurrentPage = 0;

            var sym = cachedData.currencySymbol || cachedData.currencyIso || ''; // VAS163 2026-11-10: browser locale (6-Nov retest2).
            var iso = cachedData.currencyIso || '';
            var formattedTotal = formatCurrency(cachedData.totalValue, sym, iso);

            var $overlay = $('<div class="vas-207-mask" role="dialog" aria-modal="true"></div>');
            var $dialog = $('<div class="vas-207-modal"></div>');

            // Header
            var $header = $(
                '<div class="vas-207-modal-header">' +
                    '<div class="vas-207-head-left">' +
                        '<button type="button" class="vas-207-xbtn vas-207-mback" data-msgkey="VAS_Back" aria-label="' + esc(lbl("VAS_Back", "Back")) + '" style="display:none;">' +
                            '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>' +
                        '</button>' +
                        '<div class="vas-207-htxt">' +
                            '<h2 class="vas-207-mtitle" data-msgkey="VAS_207_DraftedInProcessPOs">' + esc(lbl("VAS_207_DraftedInProcessPOs", "Drafted / In-Process POs")) + '</h2>' +
                            '<div class="vas-207-msub">' + esc(formattedTotal) + '</div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="vas-207-hact">' +
                        '<button type="button" class="vas-207-xbtn vas-207-mclose" data-msgkey="VAS_Close" aria-label="' + esc(lbl("VAS_Close", "Close")) + '">' +
                            '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>' +
                        '</button>' +
                    '</div>' +
                '</div>'
            );

            var $body = $('<div class="vas-207-modal-body"></div>');
            // Back button shown here too, alongside the header's back arrow icon - matches the
            // Back+Close footer pattern every other Purchase Order window widget's modal already
            // uses (2026-09-30, user request: "not showing back button Drafted / In-Process POs
            // widget"). Hidden by default; toggled in sync with .vas-207-mback in
            // renderMainTableView (hide) / openLinesDrilldown (show).
            var $foot = $(
                '<div class="vas-207-modal-foot">' +
                    '<span class="vas-207-foot-note"></span>' +
                    '<span>' +
                        '<button type="button" class="vas-207-btn vas-207-back-btn" data-msgkey="VAS_Back" style="display:none;">' + esc(lbl("VAS_Back", "Back")) + '</button> ' +
                        '<button type="button" class="vas-207-btn vas-207-close-btn" data-msgkey="VAS_Close">' + esc(lbl("VAS_Close", "Close")) + '</button>' +
                    '</span>' +
                '</div>'
            );

            $dialog.append($header).append($body).append($foot);
            $overlay.append($dialog);
            $('body').append($overlay);
            $activeModalOverlay = $overlay;

            // Events
            var closeModal = function () {
                $overlay.remove();
                $activeModalOverlay = null;
                modalStack = [];
                if ($card) { $card.focus(); }
            };

            $header.find('.vas-207-mclose').on('click', closeModal);
            $foot.find('.vas-207-close-btn').on('click', closeModal);

            var goBack = function () {
                if (modalStack.length > 0) {
                    var prevView = modalStack.pop();
                    if (prevView && prevView.render) {
                        prevView.render();
                    }
                }
            };
            $header.find('.vas-207-mback').on('click', goBack);
            $foot.find('.vas-207-back-btn').on('click', goBack);

            renderMainTableView($dialog, $header, $body, $foot);

            // Dynamic Row Fitting
            // VAS163 2026-12-02: Sr 200 rows are fitted inside renderMainTableRows; a resize re-renders the page
            // (the old fitModalTableRows only stored a new page size without re-rendering).
            $(window).off('resize.vas207modal').on('resize.vas207modal', function () {
                if ($activeModalOverlay) {
                    if (linesRefit && $body.find('.vas-207-lines-grid')[0]) {
                        linesRefit();
                    } else if (mainRefit && $body.find('.vas-207-data-row')[0]) {
                        mainRefit();
                    }
                }
            });
        }

        function renderMainTableView($dialog, $header, $body, $foot) {
            $header.find('.vas-207-mback').hide();
            $foot.find('.vas-207-back-btn').hide();
            $dialog.removeClass('vas-207-modal-md');

            var sym = cachedData.currencySymbol || cachedData.currencyIso || ''; // VAS163 2026-11-10: browser locale (6-Nov retest2).
            var iso = cachedData.currencyIso || '';
            var formattedTotal = formatCurrency(cachedData.totalValue, sym, iso);

            // Undo the clickable "open record" state the Lines view puts on the title
            // (see renderLinesContent) - the main KPI view's title is never clickable.
            $header.find('.vas-207-mtitle')
                .removeClass('vas-207-mtitle-link')
                .removeAttr('title')
                .off('click')
                .text(lbl("VAS_207_DraftedInProcessPOs", "Drafted / In-Process POs")).attr("data-msgkey", "VAS_207_DraftedInProcessPOs");
            $header.find('.vas-207-msub').text(formattedTotal);

            $body.empty();

            // Stat Strip (4 items)
            var $statStrip = $(
                '<div class="vas-207-mstats">' +
                    '<div class="vas-207-mstat">' +
                        '<div class="vas-207-stat-l" data-msgkey="VAS_207_TotalDocuments">' + esc(lbl("VAS_207_TotalDocuments", "Total documents")) + '</div>' +
                        '<div class="vas-207-stat-v" title="' + formatNumber(cachedData.totalDocuments) + '">' + formatNumber(cachedData.totalDocuments) + '</div>' +
                    '</div>' +
                    '<div class="vas-207-mstat">' +
                        '<div class="vas-207-stat-l" data-msgkey="VAS_Drafted">' + esc(lbl("VAS_Drafted", "Drafted")) + '</div>' +
                        '<div class="vas-207-stat-v" title="' + formatNumber(cachedData.draftedCount) + '">' + formatNumber(cachedData.draftedCount) + '</div>' +
                    '</div>' +
                    '<div class="vas-207-mstat">' +
                        '<div class="vas-207-stat-l" data-msgkey="VAS_207_InProgress">' + esc(lbl("VAS_207_InProgress", "In Progress")) + '</div>' +
                        '<div class="vas-207-stat-v" title="' + formatNumber(cachedData.inProgressCount) + '">' + formatNumber(cachedData.inProgressCount) + '</div>' +
                    '</div>' +
                    '<div class="vas-207-mstat">' +
                        '<div class="vas-207-stat-l" data-msgkey="VAS_Value">' + esc(lbl("VAS_Value", "Value")) + '</div>' +
                        '<div class="vas-207-stat-v" title="' + esc(formattedTotal) + '">' + esc(formattedTotal) + '</div>' +
                    '</div>' +
                '</div>'
            );
            $body.append($statStrip);

            // Section Header
            $body.append('<div class="vas-207-msec" data-msgkey="VAS_207_Documents">' + esc(lbl("VAS_207_Documents", "Documents")) + '</div>');

            // Table Wrapper
            var $tableWrap = $('<div class="vas-207-mtbl-wrap"></div>');
            $body.append($tableWrap);

            renderMainTableRows($tableWrap, $dialog, $header, $body, $foot);
        }

        function renderMainTableRows($tableWrap, $dialog, $header, $body, $foot, fitPass) {
            $tableWrap.empty();
            // VAS163 2026-12-02: Sr 200 the documents page is re-fitted to the rows that really fit (as the lines view);
            // the old fitter changed the page size only after rendering, so "Showing 1-10" counted clipped rows.
            fitPass = fitPass || 0;
            mainRefit = function () { renderMainTableRows($tableWrap, $dialog, $header, $body, $foot, 0); };

            var records = cachedData.records || [];
            if (records.length === 0) {
                $tableWrap.html('<div class="vas-207-empty-msg" data-msgkey="VAS_207_NoDraftedInProcessPOs">' + esc(lbl("VAS_207_NoDraftedInProcessPOs", "No drafted or in-process purchase orders found.")) + '</div>');
                return;
            }

            var totalCount = records.length;
            var totalPages = Math.max(1, Math.ceil(totalCount / modalPageSize));
            if (modalCurrentPage >= totalPages) { modalCurrentPage = totalPages - 1; }
            if (modalCurrentPage < 0) { modalCurrentPage = 0; }

            var startIdx = modalCurrentPage * modalPageSize;
            var endIdx = Math.min(startIdx + modalPageSize, totalCount);
            var pageRows = records.slice(startIdx, endIdx);

            var $table = $('<div class="vas-207-mtbl"></div>');

            // Table Header
            var $thead = $(
                '<div class="vas-207-mrow vas-207-mhead">' +
                    '<span class="vas-207-cell vas-207-w-icon"></span>' +
                    '<span class="vas-207-cell vas-207-w-pono" data-msgkey="VAS_PONo" title="' + esc(lbl("VAS_PONo", "PO No")) + '">' + esc(lbl("VAS_PONo", "PO No")) + '</span>' +
                    '<span class="vas-207-cell vas-207-w-date" data-msgkey="VAS_PODate" title="' + esc(lbl("VAS_PODate", "PO date")) + '">' + esc(lbl("VAS_PODate", "PO date")) + '</span>' +
                    '<span class="vas-207-cell vas-207-w-vendor" data-msgkey="VAS_Vendor" title="' + esc(lbl("VAS_Vendor", "Vendor")) + '">' + esc(lbl("VAS_Vendor", "Vendor")) + '</span>' +
                    '<span class="vas-207-cell vas-207-w-rep" data-msgkey="VAS_Representative" title="' + esc(lbl("VAS_Representative", "Representative")) + '">' + esc(lbl("VAS_Representative", "Representative")) + '</span>' +
                    '<span class="vas-207-cell vas-207-w-lines vas-207-right" data-msgkey="VAS_Lines" title="' + esc(lbl("VAS_Lines", "Lines")) + '">' + esc(lbl("VAS_Lines", "Lines")) + '</span>' +
                    '<span class="vas-207-cell vas-207-w-val vas-207-right" data-msgkey="VAS_Value" title="' + esc(lbl("VAS_Value", "Value")) + '">' + esc(lbl("VAS_Value", "Value")) + '</span>' +
                    '<span class="vas-207-cell vas-207-w-stage" data-msgkey="VAS_207_Stage" title="' + esc(lbl("VAS_207_Stage", "Stage")) + '">' + esc(lbl("VAS_207_Stage", "Stage")) + '</span>' +
                '</div>'
            );
            $table.append($thead);

            // Body Rows
            var $mbody = $('<div class="vas-207-mbody"></div>');
            var sym = cachedData.currencySymbol || cachedData.currencyIso || ''; // VAS163 2026-11-10: browser locale (6-Nov retest2).
            var iso = cachedData.currencyIso || '';

            for (var i = 0; i < pageRows.length; i++) {
                var r = pageRows[i];
                // Drafted shown in orange (2026-09-30, user request: "Drafted badge should be
                // visible in orange color") - was the neutral gray chip.
                var stageChipClass = r.DocStatus === 'DR' ? 'vas-207-chip-orange' : 'vas-207-chip-prop';
                var stageText = r.DocStatus === 'DR' ? lbl("VAS_Drafted", "Drafted") : lbl("VAS_207_InProgress", "In Progress");
                var stageKey = r.DocStatus === 'DR' ? "VAS_Drafted" : "VAS_207_InProgress";
                var formattedVal = formatCurrency(r.ConvertedValue, sym, iso);

                var $row = $(
                    '<div class="vas-207-mrow vas-207-data-row">' +
                        '<span class="vas-207-cell vas-207-w-icon vas-207-center">' +
                            '<button type="button" class="vas-207-iconbtn vas-207-lines-btn" data-id="' + r.PurchaseOrderId + '" data-msgkey="VAS_207_ViewLines" title="' + esc(lbl("VAS_207_ViewLines", "View lines")) + '" aria-label="' + esc(lbl("VAS_207_ViewLines", "View lines")) + '">' +
                                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>' +
                            '</button>' +
                        '</span>' +
                        '<span class="vas-207-cell vas-207-w-pono">' +
                            '<button type="button" class="vas-207-lnk vas-207-pono-btn" data-id="' + r.PurchaseOrderId + '" data-msgkey="VAS_OpenRecord" title="' + esc(lbl("VAS_OpenRecord", "Open record") + ' ' + r.PurchaseOrderNumber) + '">' +
                                esc(r.PurchaseOrderNumber) +
                            '</button>' +
                        '</span>' +
                        '<span class="vas-207-cell vas-207-w-date vas-207-c-std" title="' + esc(formatIsoDate(r.OrderDate)) + '">' + esc(formatIsoDate(r.OrderDate)) + '</span>' +
                        '<span class="vas-207-cell vas-207-w-vendor vas-207-c-std" title="' + esc(r.VendorName) + '">' + esc(r.VendorName) + '</span>' +
                        '<span class="vas-207-cell vas-207-w-rep vas-207-c-std" title="' + esc(r.RepresentativeName) + '">' + esc(r.RepresentativeName) + '</span>' +
                        '<span class="vas-207-cell vas-207-w-lines vas-207-right vas-207-c-std" title="' + formatNumber(r.LineCount) + '">' + formatNumber(r.LineCount) + '</span>' +
                        '<span class="vas-207-cell vas-207-w-val vas-207-right vas-207-c-emph" title="' + esc(formattedVal) + '">' + esc(formattedVal) + '</span>' +
                        '<span class="vas-207-cell vas-207-w-stage" data-msgkey="' + stageKey + '" title="' + esc(stageText) + '">' +
                            '<span class="vas-207-chip ' + stageChipClass + '" data-msgkey="' + stageKey + '">' + esc(stageText) + '</span>' +
                        '</span>' +
                    '</div>'
                );

                (function (poRec) {
                    $row.find('.vas-207-pono-btn').on('click', function (e) {
                        e.stopPropagation();
                        openPurchaseOrderRecord(poRec.PurchaseOrderId);
                    });

                    $row.find('.vas-207-lines-btn').on('click', function (e) {
                        e.stopPropagation();
                        openLinesDrilldown(poRec, $dialog, $header, $body, $foot);
                    });
                })(r);

                $mbody.append($row);
            }
            $table.append($mbody);
            $tableWrap.append($table);

            // Table Footer / Pager
            var helperText = lbl("VAS_Showing", "Showing") + ' ' + (startIdx + 1) + '–' + endIdx + ' ' +
                             lbl("VAS_Of", "of") + ' ' + totalCount + ' · ' +
                             lbl("VAS_207_NewestFirst", "newest first");

            var $tfoot = $(
                '<div class="vas-207-mtfoot">' +
                    '<span class="vas-207-helper" data-msgkey="VAS_Showing, VAS_Of, VAS_207_NewestFirst">' + esc(helperText) + '</span>' +
                    '<span class="vas-207-pager">' +
                        '<button type="button" class="vas-207-pbtn vas-207-prev-btn" ' + (modalCurrentPage === 0 ? 'disabled' : '') + ' data-msgkey="VAS_207_Previous" aria-label="' + esc(lbl("VAS_207_Previous")) + '">' +
                            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg>' +
                        '</button>' +
                        '<span class="vas-207-ptxt" data-msgkey="VAS_Of">' + (modalCurrentPage + 1) + ' ' + lbl("VAS_Of", "of") + ' ' + totalPages + '</span>' +
                        '<button type="button" class="vas-207-pbtn vas-207-next-btn" ' + (modalCurrentPage >= totalPages - 1 ? 'disabled' : '') + ' data-msgkey="VAS_207_Next" aria-label="' + esc(lbl("VAS_207_Next")) + '">' +
                            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>' +
                        '</button>' +
                    '</span>' +
                '</div>'
            );

            $tfoot.find('.vas-207-prev-btn').on('click', function () {
                if (modalCurrentPage > 0) {
                    modalCurrentPage--;
                    renderMainTableRows($tableWrap, $dialog, $header, $body, $foot);
                }
            });

            $tfoot.find('.vas-207-next-btn').on('click', function () {
                if (modalCurrentPage < totalPages - 1) {
                    modalCurrentPage++;
                    renderMainTableRows($tableWrap, $dialog, $header, $body, $foot);
                }
            });

            if (totalPages <= 1) {
                $tfoot.find('.vas-207-pager').hide();
            }

            $tableWrap.append($tfoot);

            // VAS163 2026-12-02: Sr 200 the body clips (never scrolls): measure how many rows fit the body at
            // this screen size / zoom and re-page by that count, so the visible rows and "Showing a-b of N" agree.
            if (fitPass < 3 && $mbody[0].isConnected) {
                var $firstRow = $mbody.find('.vas-207-data-row').first();
                var rowH = $firstRow[0] ? $firstRow[0].getBoundingClientRect().height : 0;
                // both measured with getBoundingClientRect: the opening scale animation shrinks both alike
                var bodyH = $mbody[0].getBoundingClientRect().height;
                if (rowH > 0 && bodyH > 0) {
                    var fit = Math.max(1, Math.min(25, Math.floor(bodyH / rowH + 0.02)));
                    if (fit !== modalPageSize) {
                        modalPageSize = fit;
                        modalCurrentPage = Math.floor(startIdx / fit);
                        renderMainTableRows($tableWrap, $dialog, $header, $body, $foot, fitPass + 1);
                    }
                }
            }
        }

        /* ============================================================
           LINES DRILLDOWN MODAL
           ============================================================ */

        function openLinesDrilldown(poRec, $dialog, $header, $body, $foot) {
            modalStack.push({
                render: function () {
                    renderMainTableView($dialog, $header, $body, $foot);
                }
            });

            $header.find('.vas-207-mback').show();
            $foot.find('.vas-207-back-btn').show();
            // The pop-up keeps one size across the documents list, the line details, their
            // pages and Back (no narrower "md" dialog for the lines view).

            var sym = cachedData.currencySymbol || cachedData.currencyIso || ''; // VAS163 2026-11-10: browser locale (6-Nov retest2).
            var iso = cachedData.currencyIso || '';
            var formattedVal = formatCurrency(poRec.ConvertedValue, sym, iso);

            $header.find('.vas-207-mtitle').text(lbl("VAS_Lines", "Lines") + ' · ' + poRec.PurchaseOrderNumber).attr("data-msgkey", "VAS_Lines");
            $header.find('.vas-207-msub').text(poRec.VendorName + ' · ' + formatIsoDate(poRec.OrderDate) + ' · ' + poRec.DocStatusName);

            $body.empty();
            $body.html('<div class="vas-207-empty-msg"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_207_DraftedInProcessPOsWidget/GetOrderLines',
                type: 'GET',
                data: { C_Order_ID: poRec.PurchaseOrderId },
                dataType: 'json',
                success: function (res) {
                    var data = res;
                    if (typeof data === 'string') {
                        try { data = JSON.parse(data); } catch (e) { }
                    }
                    if (typeof data === 'string') {
                        try { data = JSON.parse(data); } catch (e) { }
                    }

                    if (!data || data.error) {
                        $body.html('<div class="vas-207-empty-msg" data-msgkey="VAS_CouldntLoad">' + esc(lbl("VAS_CouldntLoad", "Couldn't load data")) + '</div>');
                        return;
                    }

                    renderLinesContent(poRec, data.lines || [], $dialog, $header, $body, $foot);
                },
                error: function () {
                    $body.html('<div class="vas-207-empty-msg" data-msgkey="VAS_CouldntLoad">' + esc(lbl("VAS_CouldntLoad", "Couldn't load data")) + '</div>');
                }
            });
        }

        function renderLinesContent(poRec, lines, $dialog, $header, $body, $foot) {
            $body.empty();

            var totalOrderedQty = 0;
            var totalPendingQty = 0;
            for (var i = 0; i < lines.length; i++) {
                // Per specification the summary cards count ITEM type products
                // only; charges and other non-item lines are excluded.
                // A charge line carries no product (ProductType is empty), so it must be
                // skipped too - only an explicit 'I' counts.
                if (lines[i].ProductType !== 'I') { continue; }
                totalOrderedQty += Number(lines[i].QtyOrdered || 0);
                totalPendingQty += Number(lines[i].QtyPending || 0);
            }

            // The value card is the sum of the Amount column below (every line, in the
            // order's own currency), so the card and the lines always agree.
            var linesAmount = 0;
            for (var a = 0; a < lines.length; a++) {
                linesAmount += Number(lines[a].LineNetAmt || 0);
            }
            var sym = (lines[0] && lines[0].CurrencySymbol) || cachedData.currencySymbol || cachedData.currencyIso || ''; // VAS163 2026-11-10: browser locale (6-Nov retest2).
            var iso = (lines[0] && lines[0].CurrencyIso) || cachedData.currencyIso || '';
            var formattedVal = formatCurrency(linesAmount, sym, iso,
                (lines[0] && typeof lines[0].CurrencyPrecision === 'number') ? lines[0].CurrencyPrecision : undefined); // VAS163 2026-11-12: document currency precision

            // The "Purchase order 800080 · date · status" link row that used to sit here
            // (2026-09-30 removed, user request: "Remove the highlighted details from the
            // pop-up, as they are already displayed at the top of the pop-up") duplicated the
            // header's own title ("Lines · 800080") and subtitle ("Vendor · date · status")
            // verbatim. Its "open record" click-through now lives on the header title itself.
            $header.find('.vas-207-mtitle')
                .addClass('vas-207-mtitle-link')
                .attr('title', lbl("VAS_OpenRecord", "Open record")).attr("data-msgkey", "VAS_Lines, VAS_OpenRecord")
                .off('click')
                .on('click', function () { openPurchaseOrderRecord(poRec.PurchaseOrderId); });

            // Stat Strip
            var $statStrip = $(
                '<div class="vas-207-mstats">' +
                    '<div class="vas-207-mstat">' +
                        '<div class="vas-207-stat-l" data-msgkey="VAS_Lines">' + esc(lbl("VAS_Lines", "Lines")) + '</div>' +
                        '<div class="vas-207-stat-v" title="' + formatNumber(lines.length) + '">' + formatNumber(lines.length) + '</div>' +
                    '</div>' +
                    '<div class="vas-207-mstat">' +
                        '<div class="vas-207-stat-l" data-msgkey="VAS_Value">' + esc(lbl("VAS_Value", "PO value")) + '</div>' +
                        '<div class="vas-207-stat-v" title="' + esc(formattedVal) + '">' + esc(formattedVal) + '</div>' +
                    '</div>' +
                    '<div class="vas-207-mstat">' +
                        '<div class="vas-207-stat-l" data-msgkey="VAS_QtyOrdered">' + esc(lbl("VAS_QtyOrdered", "Qty ordered")) + '</div>' +
                        '<div class="vas-207-stat-v" title="' + formatNumber(totalOrderedQty) + '">' + formatNumber(totalOrderedQty) + '</div>' +
                    '</div>' +
                    '<div class="vas-207-mstat">' +
                        '<div class="vas-207-stat-l" data-msgkey="VAS_QtyPending">' + esc(lbl("VAS_QtyPending", "Qty pending")) + '</div>' +
                        '<div class="vas-207-stat-v" title="' + formatNumber(totalPendingQty) + '">' + formatNumber(totalPendingQty) + '</div>' +
                    '</div>' +
                '</div>'
            );
            $body.append($statStrip);

            // Section
            $body.append('<div class="vas-207-msec" data-msgkey="VAS_207_POLines">' + esc(lbl("VAS_207_POLines", "Purchase order lines")) + '</div>');

            // Table
            var $tableWrap = $('<div class="vas-207-mtbl-wrap"></div>');
            $body.append($tableWrap);

            linesCurrentPage = 0;
            renderLinesTableRows(poRec, lines, $tableWrap);
        }

        function renderLinesTableRows(poRec, lines, $tableWrap, fitPass) {
            $tableWrap.empty();
            fitPass = fitPass || 0;
            linesRefit = function () { renderLinesTableRows(poRec, lines, $tableWrap, 0); };

            if (!lines || lines.length === 0) {
                $tableWrap.html('<div class="vas-207-empty-msg" data-msgkey="VAS_207_NoRecordsFound">' + esc(lbl("VAS_207_NoRecordsFound", "No line items found.")) + '</div>');
                return;
            }

            var totalCount = lines.length;
            var totalPages = Math.max(1, Math.ceil(totalCount / linesPageSize));
            if (linesCurrentPage >= totalPages) { linesCurrentPage = totalPages - 1; }
            if (linesCurrentPage < 0) { linesCurrentPage = 0; }

            var startIdx = linesCurrentPage * linesPageSize;
            var endIdx = Math.min(startIdx + linesPageSize, totalCount);
            var pageRows = lines.slice(startIdx, endIdx);

            var $table = $('<div class="vas-207-mtbl vas-207-lines-grid"></div>');

            // Table Header
            var $thead = $(
                '<div class="vas-207-mrow vas-207-mhead vas-207-lines-head">' +
                    '<span class="vas-207-cell vas-207-lh-num vas-207-right" title="#">#</span>' +
                    '<span class="vas-207-cell vas-207-lh-prod" data-msgkey="VAS_Product" title="' + esc(lbl("VAS_Product", "Product")) + '">' + esc(lbl("VAS_Product", "Product")) + '</span>' +
                    '<span class="vas-207-cell vas-207-lh-attr" data-msgkey="VAS_Attribute" title="' + esc(lbl("VAS_Attribute", "Attribute")) + '">' + esc(lbl("VAS_Attribute", "Attribute")) + '</span>' +
                    '<span class="vas-207-cell vas-207-lh-uom" data-msgkey="VAS_UOM" title="' + esc(lbl("VAS_UOM", "UoM")) + '">' + esc(lbl("VAS_UOM", "UoM")) + '</span>' +
                    '<span class="vas-207-cell vas-207-lh-ord vas-207-right" data-msgkey="VAS_Ordered" title="' + esc(lbl("VAS_Ordered", "Ordered")) + '">' + esc(lbl("VAS_Ordered", "Ordered")) + '</span>' +
                    '<span class="vas-207-cell vas-207-lh-rec vas-207-right" data-msgkey="VAS_Received" title="' + esc(lbl("VAS_Received", "Received")) + '">' + esc(lbl("VAS_Received", "Received")) + '</span>' +
                    '<span class="vas-207-cell vas-207-lh-pend vas-207-right" data-msgkey="VAS_Pending" title="' + esc(lbl("VAS_Pending", "Pending")) + '">' + esc(lbl("VAS_Pending", "Pending")) + '</span>' +
                    '<span class="vas-207-cell vas-207-lh-rate vas-207-right" data-msgkey="VAS_Rate" title="' + esc(lbl("VAS_Rate", "Rate")) + '">' + esc(lbl("VAS_Rate", "Rate")) + '</span>' +
                    '<span class="vas-207-cell vas-207-lh-amt vas-207-right" data-msgkey="VAS_Amount" title="' + esc(lbl("VAS_Amount", "Amount")) + '">' + esc(lbl("VAS_Amount", "Amount")) + '</span>' +
                    '<span class="vas-207-cell vas-207-lh-stat" data-msgkey="VAS_LineStatus" title="' + esc(lbl("VAS_LineStatus", "Line status")) + '">' + esc(lbl("VAS_LineStatus", "Line status")) + '</span>' +
                '</div>'
            );
            $table.append($thead);

            var $mbody = $('<div class="vas-207-mbody vas-207-lines-body"></div>');
            // Line rates / amounts are in the order's own currency
            var sym = (lines[0] && lines[0].CurrencySymbol) || cachedData.currencySymbol || cachedData.currencyIso || ''; // VAS163 2026-11-10: browser locale (6-Nov retest2).
            var iso = (lines[0] && lines[0].CurrencyIso) || cachedData.currencyIso || '';
            var linePrec = (lines[0] && typeof lines[0].CurrencyPrecision === 'number') ? lines[0].CurrencyPrecision : undefined; // VAS163 2026-11-12: server precision

            for (var i = 0; i < pageRows.length; i++) {
                var l = pageRows[i];
                var chipClass = 'vas-207-chip-neutral';
                if (l.LineStatus === 'Received') { chipClass = 'vas-207-chip-ok'; }
                else if (l.LineStatus === 'Partial received') { chipClass = 'vas-207-chip-warn'; }

                // VAS163 2026-11-12: rate in the document currency with its server precision (was symbol + ' ' + 2 decimals).
                var formattedRate = VAS.formatAmountByBrowser(Number(l.PriceActual || 0), iso, linePrec, { symbol: sym });
                var formattedAmount = formatCurrency(l.LineNetAmt, sym, iso, linePrec);

                var $row = $(
                    '<div class="vas-207-mrow vas-207-lines-row">' +
                        '<span class="vas-207-cell vas-207-lh-num vas-207-right vas-207-c-std" title="' + (startIdx + i + 1) + '">' + (startIdx + i + 1) + '</span>' +
                        '<span class="vas-207-cell vas-207-lh-prod vas-207-c-prim" title="' + esc(l.ProductName) + '">' + esc(l.ProductName) + '</span>' +
                        '<span class="vas-207-cell vas-207-lh-attr vas-207-c-std" title="' + esc(l.AttributeDesc || '') + '">' + esc(l.AttributeDesc || '') + '</span>' +
                        '<span class="vas-207-cell vas-207-lh-uom vas-207-c-std" title="' + esc(l.UOM) + '">' + esc(l.UOM) + '</span>' +
                        '<span class="vas-207-cell vas-207-lh-ord vas-207-right vas-207-c-std" title="' + formatNumber(l.QtyOrdered) + '">' + formatNumber(l.QtyOrdered) + '</span>' +
                        '<span class="vas-207-cell vas-207-lh-rec vas-207-right vas-207-c-std" title="' + nsDash(l, formatNumber(l.QtyDelivered)) + '">' + nsDash(l, formatNumber(l.QtyDelivered)) + '</span>' +
                        '<span class="vas-207-cell vas-207-lh-pend vas-207-right vas-207-c-prim" title="' + nsDash(l, formatNumber(l.QtyPending)) + '">' + nsDash(l, formatNumber(l.QtyPending)) + '</span>' +
                        '<span class="vas-207-cell vas-207-lh-rate vas-207-right vas-207-c-std" title="' + esc(formattedRate) + '">' + esc(formattedRate) + '</span>' +
                        '<span class="vas-207-cell vas-207-lh-amt vas-207-right vas-207-c-emph" title="' + esc(formattedAmount) + '">' + esc(formattedAmount) + '</span>' +
                        '<span class="vas-207-cell vas-207-lh-stat" title="' + esc(nsDash(l, l.LineStatus)) + '">' +
                            '<span class="vas-207-chip ' + chipClass + '">' + esc(nsDash(l, l.LineStatus)) + '</span>' +
                        '</span>' +
                    '</div>'
                );
                $mbody.append($row);
            }
            $table.append($mbody);
            $tableWrap.append($table);

            // Footer
            var helperText = lbl("VAS_Showing", "Showing") + ' ' + (startIdx + 1) + '–' + endIdx + ' ' +
                             lbl("VAS_Of", "of") + ' ' + totalCount + ' ' +
                             lbl("VAS_LinesOf", "lines of") + ' ' + poRec.PurchaseOrderNumber;

            var $tfoot = $(
                '<div class="vas-207-mtfoot">' +
                    '<span class="vas-207-helper" data-msgkey="VAS_Showing, VAS_Of, VAS_LinesOf">' + esc(helperText) + '</span>' +
                    '<span class="vas-207-pager">' +
                        '<button type="button" class="vas-207-pbtn vas-207-prev-btn" ' + (linesCurrentPage === 0 ? 'disabled' : '') + ' data-msgkey="VAS_207_Previous" aria-label="' + esc(lbl("VAS_207_Previous")) + '">' +
                            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="15 18 9 12 15 6"/></svg>' +
                        '</button>' +
                        '<span class="vas-207-ptxt" data-msgkey="VAS_Of">' + (linesCurrentPage + 1) + ' ' + lbl("VAS_Of", "of") + ' ' + totalPages + '</span>' +
                        '<button type="button" class="vas-207-pbtn vas-207-next-btn" ' + (linesCurrentPage >= totalPages - 1 ? 'disabled' : '') + ' data-msgkey="VAS_207_Next" aria-label="' + esc(lbl("VAS_207_Next")) + '">' +
                            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><polyline points="9 18 15 12 9 6"/></svg>' +
                        '</button>' +
                    '</span>' +
                '</div>'
            );

            $tfoot.find('.vas-207-prev-btn').on('click', function () {
                if (linesCurrentPage > 0) {
                    linesCurrentPage--;
                    renderLinesTableRows(poRec, lines, $tableWrap);
                }
            });

            $tfoot.find('.vas-207-next-btn').on('click', function () {
                if (linesCurrentPage < totalPages - 1) {
                    linesCurrentPage++;
                    renderLinesTableRows(poRec, lines, $tableWrap);
                }
            });

            if (totalPages <= 1) {
                $tfoot.find('.vas-207-pager').hide();
            }

            $tableWrap.append($tfoot);

            // The body clips (never scrolls), so a page holding more rows than the popup can
            // show hides its last rows while "from-to of total" still counts them. Measure
            // how many rows really fit the clipped body and re-page by that count; it
            // converges in a pass or two because the body height does not depend on the rows.
            if (fitPass < 3 && $mbody[0].isConnected) {
                var $firstRow = $mbody.find('.vas-207-lines-row').first();
                var rowH = $firstRow[0] ? $firstRow[0].getBoundingClientRect().height : 0;
                var bodyH = $mbody[0].clientHeight;
                if (rowH > 0 && bodyH > 0) {
                    var fit = Math.max(1, Math.min(20, Math.floor(bodyH / rowH + 0.02)));
                    if (fit !== linesPageSize) {
                        linesPageSize = fit;
                        linesCurrentPage = Math.floor(startIdx / fit);
                        renderLinesTableRows(poRec, lines, $tableWrap, fitPass + 1);
                    }
                }
            }
        }

        /* ============================================================
           RECORD NAVIGATION (C_Order_ID -> VAS_PurchaseOrder)
           ============================================================ */

        // Canonical Home/Landing-page zoom handling (2026-09-30, per user-supplied reference
        // pattern): $self.windowNo >= 0 means this widget is hosted inside an actual window tab,
        // so the host's own tab-panel router relays the value change; otherwise (Home dashboard
        // placement, windowNo < 0) VAS.ZoomUtil.zoomToRecord resolves and opens the window
        // directly, caching the resolved window id so repeat clicks skip re-resolving it by name.
        // Was: a hardcoded numeric AD_Window_ID fallback (181), which can resolve to the wrong
        // window on a real install and reads as a role/access error ("With your current role and
        // settings, you cannot view this information") even though the role has no actual access
        // problem.
        var poZoomWindowId = 0;

        function openPurchaseOrderRecord(orderId) {
            if (!orderId) { return; }

            // Navigating away must dismiss the popup. closeModal() here is a closure
            // private to the modal builder, so drop the overlay via the module-level
            // handle instead.
            if ($activeModalOverlay) {
                $activeModalOverlay.remove();
                $activeModalOverlay = null;
                modalStack = [];
            }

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

        /* VAS163 2026-12-02: Sr 200 fitModalTableRows removed - it only stored a page size after the page was
           rendered; both views now fit their rows in renderMainTableRows / renderLinesTableRows. */

        /* ============================================================
           PUBLIC WIDGET INTERFACES
           ============================================================ */

        this.getRoot = function () {
            return $wrapper;
        };

        this.refreshWidget = function () {
            loadWidgetData();
        };

        this.disposeComponent = function () {
            if (widgetObserver) {
                widgetObserver.disconnect();
                widgetObserver = null;
            }
            if ($activeModalOverlay) {
                $activeModalOverlay.remove();
                $activeModalOverlay = null;
            }
            $(window).off('resize.vas207modal');
            $(document).off('keydown.vas207modal');
            if ($card) {
                $card.off('click keydown');
            }
            $wrapper.remove();
        };
    };

    VAS.VAS_207_DraftedInProcessPOsWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_207_DraftedInProcessPOsWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_207_DraftedInProcessPOsWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_207_DraftedInProcessPOsWidget.prototype.widgetSizeChange = function (height, width) { };

    VAS.VAS_207_DraftedInProcessPOsWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_207_DraftedInProcessPOsWidget.prototype.dispose = function () {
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
