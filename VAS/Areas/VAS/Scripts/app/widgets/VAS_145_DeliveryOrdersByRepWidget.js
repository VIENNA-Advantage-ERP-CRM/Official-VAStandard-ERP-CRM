/**
 * Delivery Orders by Representative Widget (Delivery Order dashboard)
 * Widget number 145.
 * Widget size: 4 columns x 2 rows.
 * Per-representative 100% stacked status-mix bars (Drafted / In Progress /
 * Completed / Closed / Voided / Reversed) of outbound customer delivery orders
 * for one selected Month + Year (defaults: current month/year; every month
 * selectable). 5 representatives per page, most orders first. A row
 * click opens the drill-down modal listing that representative's delivery
 * orders (DO Number | Customer | Date | Status | Value) with values and one
 * total in the base currency. Read-only. The representative is strictly
 * M_InOut.SalesRep_ID (resolved to AD_User.Name server-side).
 * Backend - VAS_145_DeliveryOrdersByRepWidget/GetRepresentativeSummary
 *           VAS_145_DeliveryOrdersByRepWidget/GetRepresentativeOrders
 * Summary Message Table
 *  # | Current Text                                     | Message Key
 * ---+--------------------------------------------------+------------------------
 *  1 | Delivery Orders by Representative                | VAS_145_Title
 *  2 | In Progress                                      | VAS_145_InProgress
 *  3 | Draft                                            | VAS_145_Draft
 *  4 | Completed                                        | VAS_145_Completed
 *  5 | Voided                                           | VAS_145_Voided
 *  5a| Closed / Reversed (VAS163 2026-11-30: Sr 75/78)  | VAS_145_Closed / VAS_145_Reversed
 *  6 | Filter by month                                  | VAS_145_FilterByMonth
 *  7 | Filter by year                                   | VAS_145_FilterByYear
 *  8 | Delivery Orders                                  | VAS_145_DeliveryOrders
 *  9 | orders                                           | VAS_145_Orders
 * 10 | delivery orders                                  | VAS_145_DeliveryOrdersLower
 * 11 | Total value                                      | VAS_145_TotalValue
 * 12 | Total values                                     | VAS_145_TotalValues
 * 13 | No delivery orders in (period appended in code)  | VAS_145_NoOrdersInPeriod
 * 14 | No delivery orders found for / in (name/period assembled in code) | VAS_145_NoOrdersForRep / VAS_145_NoOrdersForRepIn
 * 15 | View delivery orders for (name appended in code) | VAS_145_ViewOrdersFor
 * 16 | DO Number                                        | VAS_145_DONumber
 * 17 | Customer                                         | VAS_145_Customer
 * 18 | Movement Date (VAS163 2026-12-04: Sr 80)         | MovementDate (standard element, VIS.Msg.translate)
 * 19 | Status                                           | VAS_145_Status
 * 20 | Value                                            | VAS_145_Value
 * 21 | Retry                                            | VAS_145_Retry
 * 22 | total                                            | VAS_145_Total
 * 23 | Showing / of                                     | VAS_Showing / VAS_Of
 * 24 | Couldn't load                                    | VAS_CouldntLoad
 * 25 | Previous page / Next page                        | VAS_PreviousPage / VAS_NextPage
 * 26 | Close                                            | Close
 * VAS163 2026-12-01: data-msgkey on every element showing a message (coding standard).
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

    VAS.VAS_145_DeliveryOrdersByRepWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="MPC-dor-root">');
        var $card;
        var $monthSelect;
        var $yearSelect;
        var $body;
        var $footer;
        var $footHelper;
        var $pager;
        var $pageText;
        var $prevButton;
        var $nextButton;
        var summaryRequest;
        var ordersRequest;
        var $modal;
        var $modalTitle;
        var $modalSubtitle;
        var $modalRows;
        var $modalFooter;
        var modalEventNamespace = '.MPCDorModal';
        var eventNamespace = 'MPCDeliveryOrdersByRep';
        var lastFocusedRow = -1;

        var modalItem = null;
        var modalOrders = [];
        var modalPage = 0;
        var modalSummaryText = '';
        var MODAL_ROWS_PER_PAGE = 5;

        var ROWS_PER_PAGE = 5;
        /* The ONE status mapping (spec section 5): DR = Draft, CO/CL =
           Completed, VO/RE = Voided, everything else (IP, WC, WP, AP, NA, IN,
           unknown, null) = In Progress. The summary counts arrive already
           bucketed by the matching SQL CASEs; this constant buckets the
           drill-down rows, chips and labels. */
        /* VAS163 2026-11-30: Sr 75/78 one bucket (legend entry, colour, bar segment) per document status:
           DR Drafted, IP (and every other open status) In Progress, CO Completed, CL Closed, VO Voided,
           RE Reversed - CO+CL and VO+RE were grouped before. "count" is the summary field of the bucket. */
        var STATUS_BUCKETS = [
            { key: 'draft', codes: ['DR'], count: 'draftCount', msgKey: 'VAS_145_Draft', fallback: 'Draft', seg: 'MPC-dor-seg-draft', chip: 'MPC-dor-st-draft' },
            { key: 'inProgress', codes: [], count: 'inProgressCount', msgKey: 'VAS_145_InProgress', fallback: 'In Progress', seg: 'MPC-dor-seg-inprogress', chip: 'MPC-dor-st-inprogress' },
            { key: 'completed', codes: ['CO'], count: 'completedCount', msgKey: 'VAS_145_Completed', fallback: 'Completed', seg: 'MPC-dor-seg-completed', chip: 'MPC-dor-st-completed' },
            { key: 'closed', codes: ['CL'], count: 'closedCount', msgKey: 'VAS_145_Closed', fallback: 'Closed', seg: 'MPC-dor-seg-closed', chip: 'MPC-dor-st-closed' },
            { key: 'voided', codes: ['VO'], count: 'voidedCount', msgKey: 'VAS_145_Voided', fallback: 'Voided', seg: 'MPC-dor-seg-voided', chip: 'MPC-dor-st-voided' },
            { key: 'reversed', codes: ['RE'], count: 'reversedCount', msgKey: 'VAS_145_Reversed', fallback: 'Reversed', seg: 'MPC-dor-seg-reversed', chip: 'MPC-dor-st-reversed' }
        ];
        var IN_PROGRESS_BUCKET = STATUS_BUCKETS[1];
        // data-msgkey of a summary row (its title / aria-label name every status bucket).
        var BUCKET_MSG_KEYS = STATUS_BUCKETS.map(function (b) { return b.msgKey; }).join(', ');

        var now = new Date();
        var CURRENT_MONTH = now.getMonth() + 1;
        var CURRENT_YEAR = now.getFullYear();
        /* Year options: current year and the previous two (spec section 12 -
           no extra query just to populate the year selector). */
        var YEARS = [CURRENT_YEAR, CURRENT_YEAR - 1, CURRENT_YEAR - 2];

        var state = { month: CURRENT_MONTH, year: CURRENT_YEAR, items: [], page: 0 };

        function label(key, fallback) {
            var text = VIS.Msg.getMsg(key);
            if (!text || text === key || text === '[' + key + ']') { return fallback || key; }
            return text;
        }

        // VAS163 2026-12-04: Sr 80 "Movement Date" = translated name of the standard element MovementDate.
        function movementDateLabel() {
            var text = '';
            try { text = VIS.Msg.translate(VIS.Env.getCtx(), 'MovementDate'); } catch (e) { text = ''; }
            if (!text || text === 'MovementDate' || text === '[MovementDate]') { return 'Movement Date'; }
            return text;
        }

        function escapeHtml(value) {
            return String(value == null ? '' : value).replace(/[&<>"']/g, function (character) {
                return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
            });
        }

        function parseResponse(response) {
            var parsed = response;
            if (typeof parsed === 'string' && parsed.length) { parsed = JSON.parse(parsed); }
            if (typeof parsed === 'string' && parsed.length) { parsed = JSON.parse(parsed); }
            return parsed || {};
        }

        function statusBucket(docStatus) {
            var code = String(docStatus || '').toUpperCase();
            for (var i = 0; i < STATUS_BUCKETS.length; i++) {
                if (STATUS_BUCKETS[i].codes.indexOf(code) >= 0) { return STATUS_BUCKETS[i]; }
            }
            return IN_PROGRESS_BUCKET;
        }

        /* VAS163 2026-11-30: Sr 75 "<count> <status>" for every bucket of a summary row (tooltip / aria text). */
        function bucketCountParts(item) {
            var parts = [];
            for (var i = 0; i < STATUS_BUCKETS.length; i++) {
                var b = STATUS_BUCKETS[i];
                parts.push(formatCount(item[b.count]) + ' ' + label(b.msgKey, b.fallback));
            }
            return parts;
        }

        /* VAS163 2026-11-12: the document currency (currencyIso / currencyPrecision from the
           server) through the shared helper - no fixed 2 decimals, no "ISO + ' ' + number";
           the browser culture decides symbol position and separators. */
        // VAS163 2026-12-02: Sr 110/77 server symbol passed as the fallback sign (browser without a sign for the ISO).
        function formatValue(value, iso, precision, symbol) {
            return VAS.formatAmountByBrowser(Number(value || 0), iso || '', precision, { symbol: symbol || '' });
        }
        function formatCount(value) {
            return Number(value || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 0 });
        }

        function monthName(month) {
            return new Date(2000, month - 1, 1).toLocaleDateString(window.navigator.language, { month: 'long' });
        }

        function periodLabel() {
            // VAS163 2026-11-12: month + year composed by the browser culture.
            return new Date(state.year, state.month - 1, 1).toLocaleDateString(window.navigator.language, { month: 'long', year: 'numeric' });
        }

        function formatDate(value) {
            var parts = String(value || '').split('-');
            if (parts.length !== 3) { return value || ''; }
            var date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
            if (isNaN(date.getTime())) { return value; }
            return date.toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' });
        }

        /* ---- Filters ---- */
        function renderFilterOptions() {
            var monthOptions = '';
            for (var m = 1; m <= 12; m++) {
                monthOptions += '<option value="' + m + '">' + escapeHtml(monthName(m)) + '</option>';
            }
            $monthSelect.html(monthOptions).val(String(state.month));

            var yearOptions = '';
            for (var y = 0; y < YEARS.length; y++) {
                yearOptions += '<option value="' + YEARS[y] + '">' + YEARS[y] + '</option>';
            }
            $yearSelect.html(yearOptions).val(String(state.year));

            clampFutureMonths();
        }

        /* VAS163 2026-11-30: Sr 79 every month is selectable, as in the other DO widgets (VAS_146 / VAS_154).
           Months after the current month of the current year were disabled here (in November 2026 December
           could not be picked), although Delivery Orders can carry a future movement date. The server already
           accepts month 12. Kept as a function so the existing callers stay unchanged. */
        function clampFutureMonths() {
            $monthSelect.find('option').prop('disabled', false);
        }

        /* ---- Summary (status-mix rows) ---- */
        function loadSummary() {
            if (summaryRequest && summaryRequest.readyState !== 4) { summaryRequest.abort(); }

            closeModal();
            state.page = 0;
            renderSkeleton();

            summaryRequest = $.ajax({
                url: VIS.Application.contextUrl + 'VAS_145_DeliveryOrdersByRepWidget/GetRepresentativeSummary',
                type: 'GET',
                cache: false,
                data: { year: state.year, month: state.month },
                success: function (response) {
                    var result = parseResponse(response);
                    if (!result || result.error) {
                        showSummaryError();
                        return;
                    }
                    state.items = result.items || [];
                    state.page = 0;
                    renderSummary();
                },
                error: function (xhr, status) {
                    if (status !== 'abort') { showSummaryError(); }
                }
            });
        }

        /* Five skeleton rows with the same height as loaded rows, so the
           widget never resizes while loading. */
        function renderSkeleton() {
            var html = '';
            for (var i = 0; i < ROWS_PER_PAGE; i++) {
                html +=
                    '<div class="MPC-dor-row MPC-dor-skeleton" aria-hidden="true">' +
                        '<span class="MPC-dor-skel MPC-dor-skel-label"></span>' +
                        '<span class="MPC-dor-skel MPC-dor-skel-track"></span>' +
                        '<span class="MPC-dor-skel MPC-dor-skel-total"></span>' +
                    '</div>';
            }
            $body.html(html);
            $footHelper.text('').removeAttr('data-msgkey');
            $pager.addClass('MPC-dor-hidden');
        }

        function showSummaryError() {
            state.items = [];
            $body.html(
                '<div class="MPC-dor-state">' +
                    '<span data-msgkey="VAS_CouldntLoad">' + escapeHtml(label('VAS_CouldntLoad', "Couldn't load")) + '</span>' +
                    '<button type="button" class="MPC-dor-retry" data-msgkey="VAS_145_Retry">' + escapeHtml(label('VAS_145_Retry', 'Retry')) + '</button>' +
                '</div>'
            );
            $body.find('.MPC-dor-retry').on('click.' + eventNamespace, loadSummary);
            $footHelper.text('').removeAttr('data-msgkey');
            $pager.addClass('MPC-dor-hidden');
        }

        function segHtml(bucket, count, total) {
            if (count <= 0) { return ''; }
            return '<span class="MPC-dor-seg ' + bucket.seg + '" style="width:' + ((count / total) * 100).toFixed(1) + '%"></span>';
        }

        function rowAriaLabel(item) {
            /* e.g. "View delivery orders for Diana Morris - 4 In Progress, 2
               Draft, 9 Completed, 1 Voided, 16 total". */
            var parts = bucketCountParts(item); // VAS163 2026-11-30: Sr 75 all six statuses
            return label('VAS_145_ViewOrdersFor', 'View delivery orders for') + ' ' + item.representativeName +
                ' - ' + parts.join(', ') + ', ' + formatCount(item.totalCount) + ' ' + label('VAS_145_Total', 'total'); // VAS163 2026-11-12: locale counts
        }

        function renderSummary() {
            var total = state.items.length;

            if (!total) {
                $body.html('<div class="MPC-dor-state" data-msgkey="VAS_145_NoOrdersInPeriod">' + escapeHtml(label('VAS_145_NoOrdersInPeriod', 'No delivery orders in') + ' ' + periodLabel()) + '</div>');
                $footHelper.text('').removeAttr('data-msgkey');
                $pager.addClass('MPC-dor-hidden');
                return;
            }

            var pageCount = Math.max(1, Math.ceil(total / ROWS_PER_PAGE));
            if (state.page > pageCount - 1) { state.page = pageCount - 1; }
            if (state.page < 0) { state.page = 0; }

            var start = state.page * ROWS_PER_PAGE;
            var end = Math.min(start + ROWS_PER_PAGE, total);

            var html = '';
            for (var index = start; index < end; index++) {
                var item = state.items[index];
                var tooltipParts = bucketCountParts(item); // VAS163 2026-11-30: Sr 75 all six statuses
                var segments = '';
                for (var b = 0; b < STATUS_BUCKETS.length; b++) {
                    segments += segHtml(STATUS_BUCKETS[b], Number(item[STATUS_BUCKETS[b].count] || 0), item.totalCount);
                }
                html +=
                    '<button type="button" class="MPC-dor-row MPC-dor-mix-row" data-index="' + index + '"' +
                        ' data-msgkey="' + escapeHtml(BUCKET_MSG_KEYS + ', VAS_145_Total, VAS_145_ViewOrdersFor') + '"' +
                        ' title="' + escapeHtml(tooltipParts.join(', ') + ', ' + formatCount(item.totalCount) + ' ' + label('VAS_145_Total', 'total')) + '"' +
                        ' aria-label="' + escapeHtml(rowAriaLabel(item)) + '">' +
                        '<span class="MPC-dor-mix-label" title="' + escapeHtml(item.representativeName) + '">' + escapeHtml(item.representativeName) + '</span>' +
                        '<span class="MPC-dor-mix-track">' + segments + '</span>' +
                        '<span class="MPC-dor-mix-total">' + escapeHtml(formatCount(item.totalCount)) + '</span>' +
                    '</button>';
            }
            $body.html(html);

            $footHelper.text(label('VAS_Showing', 'Showing') + ' ' + formatCount(start + 1) + '–' + formatCount(end) + ' ' + label('VAS_Of', 'of') + ' ' + formatCount(total)).attr('data-msgkey', 'VAS_Showing, VAS_Of'); // VAS163 2026-11-12: locale counts
            $pager.removeClass('MPC-dor-hidden');
            $pageText.text(formatCount(state.page + 1) + ' ' + label('VAS_Of', 'of') + ' ' + formatCount(pageCount)).attr('data-msgkey', 'VAS_Of');
            $prevButton.prop('disabled', state.page === 0);
            $nextButton.prop('disabled', state.page >= pageCount - 1);
        }

        /* ---- Drill-down modal ---- */
        function createModal() {
            if ($modal) { return; }

            $modal = $(
                '<div class="MPC-dor-overlay" aria-hidden="true">' +
                    '<div class="MPC-dor-modal" role="dialog" aria-modal="true" aria-labelledby="MPC-dor-modal-title-' + ($self.AD_UserHomeWidgetID || 0) + '">' +
                        '<div class="MPC-dor-m-head">' +
                            '<div>' +
                                '<div class="MPC-dor-m-title" id="MPC-dor-modal-title-' + ($self.AD_UserHomeWidgetID || 0) + '"></div>' +
                                '<div class="MPC-dor-m-sub"></div>' +
                            '</div>' +
                            '<button type="button" class="MPC-dor-m-close">' +
                                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>' +
                            '</button>' +
                        '</div>' +
                        '<div class="MPC-dor-m-body">' +
                            '<div class="MPC-dor-do-row MPC-dor-do-head">' +
                                '<div data-msgkey="VAS_145_DONumber">' + escapeHtml(label('VAS_145_DONumber', 'DO Number')) + '</div>' +
                                '<div data-msgkey="VAS_145_Customer">' + escapeHtml(label('VAS_145_Customer', 'Customer')) + '</div>' +
                                // VAS163 2026-12-04: Sr 80 column caption "Movement Date" from the standard element MovementDate (was VAS_145_Date "Date").
                                '<div data-msgkey="MovementDate">' + escapeHtml(movementDateLabel()) + '</div>' +
                                '<div data-msgkey="VAS_145_Status">' + escapeHtml(label('VAS_145_Status', 'Status')) + '</div>' +
                                '<div class="MPC-dor-ta-r" data-msgkey="VAS_145_Value">' + escapeHtml(label('VAS_145_Value', 'Value')) + '</div>' +
                            '</div>' +
                            '<div class="MPC-dor-m-rows"></div>' +
                        '</div>' +
                        '<div class="MPC-dor-m-foot"></div>' +
                    '</div>' +
                '</div>'
            );

            $modalTitle = $modal.find('.MPC-dor-m-title');
            $modalSubtitle = $modal.find('.MPC-dor-m-sub');
            $modalRows = $modal.find('.MPC-dor-m-rows');
            $modalFooter = $modal.find('.MPC-dor-m-foot');

            // Own key, like VAS_144 / VAS_146: the framework "Close" text reads "Close Window".
            var closeText = label('VAS_145_Close', 'Close');
            $modal.find('.MPC-dor-m-close').attr({ 'aria-label': closeText, title: closeText, 'data-msgkey': 'VAS_145_Close' });
            $('body').append($modal);

            $modal.on('click' + modalEventNamespace, '.MPC-dor-m-close', closeModal);
            $modal.on('click' + modalEventNamespace, '.MPC-dor-do-link', function (event) {
                event.preventDefault();
                zoomDeliveryOrder($(this).attr('data-id'));
            });
        }

        function openModal(index) {
            var item = state.items[index];
            if (!item) { return; }

            createModal();
            lastFocusedRow = index;

            $modalTitle.text(label('VAS_145_DeliveryOrders', 'Delivery Orders') + ' · ' + (item.representativeName || '')).attr('data-msgkey', 'VAS_145_DeliveryOrders');
            $modalSubtitle.text(periodLabel() + ' · ' + formatCount(item.totalCount) + ' ' + label('VAS_145_Orders', 'orders')).attr('data-msgkey', 'VAS_145_Orders');
            $modalFooter.text('');

            $modal.addClass('MPC-dor-open').attr('aria-hidden', 'false');
            $('body').addClass('MPC-dor-body-lock');
            $modal.find('.MPC-dor-m-close').trigger('focus');

            loadRepresentativeOrders(item);
        }

        function modalSkeleton() {
            var html = '';
            for (var i = 0; i < 5; i++) {
                html += '<div class="MPC-dor-do-row MPC-dor-m-skel-row" aria-hidden="true"><span class="MPC-dor-skel MPC-dor-m-skel"></span></div>';
            }
            return html;
        }

        function loadRepresentativeOrders(item) {
            if (ordersRequest && ordersRequest.readyState !== 4) { ordersRequest.abort(); }

            $modalRows.html(modalSkeleton());

            ordersRequest = $.ajax({
                url: VIS.Application.contextUrl + 'VAS_145_DeliveryOrdersByRepWidget/GetRepresentativeOrders',
                type: 'GET',
                cache: false,
                data: { year: state.year, month: state.month, representativeId: item.representativeId },
                success: function (response) {
                    var result = parseResponse(response);
                    if (!result || result.error) {
                        showModalError(item);
                        return;
                    }
                    renderModalRows(item, result.items || [], result.currency || {}, result.totalValue); // VAS163 2026-12-02: Sr 77
                },
                error: function (xhr, status) {
                    if (status !== 'abort') { showModalError(item); }
                }
            });
        }

        function showModalError(item) {
            $modalRows.html(
                '<div class="MPC-dor-m-state">' +
                    '<span data-msgkey="VAS_CouldntLoad">' + escapeHtml(label('VAS_CouldntLoad', "Couldn't load")) + '</span>' +
                    '<button type="button" class="MPC-dor-retry" data-msgkey="VAS_145_Retry">' + escapeHtml(label('VAS_145_Retry', 'Retry')) + '</button>' +
                '</div>'
            );
            $modalRows.find('.MPC-dor-retry').on('click' + modalEventNamespace, function () {
                loadRepresentativeOrders(item);
            });
            $modalFooter.text('');
        }

        function renderModalRows(item, orders, currency, totalBase) {
            modalItem = item;
            modalOrders = orders || [];
            modalPage = 0;

            if (!modalOrders.length) {
                modalSummaryText = '';
                $modalRows.html('<div class="MPC-dor-m-state" data-msgkey="VAS_145_NoOrdersForRep, VAS_145_NoOrdersForRepIn">' +
                    escapeHtml(label('VAS_145_NoOrdersForRep', 'No delivery orders found for') + ' ' + item.representativeName +
                        ' ' + label('VAS_145_NoOrdersForRepIn', 'in') + ' ' + periodLabel()) +
                    '</div>');
                $modalFooter.empty();
                return;
            }

            /* VAS163 2026-12-02: Sr 77 the footer shows ONE total in the base currency (the payload "currency"):
               the server sums the per-DO values converted to the base currency (rows are in their SO currency,
               Sr 110, so they are never added up here). */
            currency = currency || {};
            var totalValue = Number(totalBase || 0);
            modalSummaryText =
                formatCount(modalOrders.length) + ' ' + label('VAS_145_DeliveryOrdersLower', 'delivery orders') +
                ' · ' + label('VAS_145_TotalValue', 'Total value') + ' ' + formatValue(totalValue, currency.iso || '', currency.precision, currency.symbol);

            renderModalPage();
        }

        /* Render the current modal page (fixed 5 rows/page); the rows area keeps
           its full 5-row height regardless of how many rows this page holds. */
        function renderModalPage() {
            var pageCount = Math.max(1, Math.ceil(modalOrders.length / MODAL_ROWS_PER_PAGE));
            if (modalPage > pageCount - 1) { modalPage = pageCount - 1; }
            if (modalPage < 0) { modalPage = 0; }

            var start = modalPage * MODAL_ROWS_PER_PAGE;
            var pageRows = modalOrders.slice(start, start + MODAL_ROWS_PER_PAGE);

            var html = '';
            for (var index = 0; index < pageRows.length; index++) {
                var order = pageRows[index];
                var bucket = statusBucket(order.documentStatus);
                html +=
                    '<div class="MPC-dor-do-row">' +
                        '<div class="MPC-dor-do-id" title="' + escapeHtml(order.deliveryOrderNumber) + '"><a href="javascript:void(0)" class="MPC-dor-do-link" data-id="' + Number(order.deliveryOrderId || 0) + '">' + escapeHtml(order.deliveryOrderNumber) + '</a></div>' +
                        '<div class="MPC-dor-do-cell" title="' + escapeHtml(order.customerName) + '">' + escapeHtml(order.customerName) + '</div>' +
                        '<div class="MPC-dor-do-cell" title="' + escapeHtml(formatDate(order.documentDate)) + '">' + escapeHtml(formatDate(order.documentDate)) + '</div>' +
                        '<div><span class="MPC-dor-do-status ' + bucket.chip + '" data-msgkey="' + escapeHtml(bucket.msgKey) + '"><span class="MPC-dor-dot"></span>' + escapeHtml(label(bucket.msgKey, bucket.fallback)) + '</span></div>' +
                        // VAS163 2026-12-02: Sr 110 value in the DO's sales order (price list) currency.
                        '<div class="MPC-dor-do-amount" title="' + escapeHtml(formatValue(order.value, order.currencyIso, order.currencyPrecision, order.currencySymbol)) + '">' + escapeHtml(formatValue(order.value, order.currencyIso, order.currencyPrecision, order.currencySymbol)) + '</div>' +
                    '</div>';
            }
            $modalRows.html(html);

            renderModalFooter(pageCount);
        }

        function renderModalFooter(pageCount) {
            var pagerHtml = '';
            if (pageCount > 1) {
                // VAS163 2026-11-30: Sr 76 bigger pager (CSS) with hover text on the buttons.
                var prevText = escapeHtml(label('VAS_PreviousPage', 'Previous page'));
                var nextText = escapeHtml(label('VAS_NextPage', 'Next page'));
                pagerHtml =
                    '<span class="MPC-dor-m-pager">' +
                        '<button type="button" class="MPC-dor-pgbtn MPC-dor-m-prev" data-msgkey="VAS_PreviousPage" title="' + prevText + '" aria-label="' + prevText + '">' +
                            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>' +
                        '</button>' +
                        '<span class="MPC-dor-m-pgtext">' + formatCount(modalPage + 1) + ' / ' + formatCount(pageCount) + '</span>' +
                        '<button type="button" class="MPC-dor-pgbtn MPC-dor-m-next" data-msgkey="VAS_NextPage" title="' + nextText + '" aria-label="' + nextText + '">' +
                            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>' +
                        '</button>' +
                    '</span>';
            }
            $modalFooter.html(
                '<span class="MPC-dor-m-foot-text" data-msgkey="VAS_145_DeliveryOrdersLower, VAS_145_TotalValue">' + escapeHtml(modalSummaryText) + '</span>' +
                pagerHtml
            );
            $modalFooter.find('.MPC-dor-m-prev')
                .prop('disabled', modalPage === 0)
                .on('click' + modalEventNamespace, function () {
                    if (modalPage > 0) { modalPage--; renderModalPage(); }
                });
            $modalFooter.find('.MPC-dor-m-next')
                .prop('disabled', modalPage >= pageCount - 1)
                .on('click' + modalEventNamespace, function () {
                    if (modalPage < pageCount - 1) { modalPage++; renderModalPage(); }
                });
        }

        function closeModal() {
            if (ordersRequest && ordersRequest.readyState !== 4) { ordersRequest.abort(); }
            if (!$modal) { return; }
            $modal.removeClass('MPC-dor-open').attr('aria-hidden', 'true');
            $('body').removeClass('MPC-dor-body-lock');
            if (lastFocusedRow >= 0) {
                var $row = $body.find('.MPC-dor-mix-row[data-index="' + lastFocusedRow + '"]');
                if ($row.length) { $row.trigger('focus'); }
                lastFocusedRow = -1;
            }
        }

        function legendItemHtml(bucket) {
            var text = label(bucket.msgKey, bucket.fallback);
            return '<span class="MPC-dor-legend-item" data-msgkey="' + escapeHtml(bucket.msgKey) + '" title="' + escapeHtml(text) + '"><span class="MPC-dor-sw ' + bucket.seg + '"></span>' + escapeHtml(text) + '</span>';
        }

        /* VAS163 2026-11-30: Sr 75 a legend entry for every status bucket. */
        function legendHtml() {
            var html = '';
            for (var i = 0; i < STATUS_BUCKETS.length; i++) { html += legendItemHtml(STATUS_BUCKETS[i]); }
            return html;
        }

        /* Navigate to the Delivery Order record WITHOUT spawning a second window
           (same two paths as VAS_078_ProductSearchWidget.zoomProductRecord):
             - Hosted inside a window (windowNo >= 0): fire the host's value-changed
               channel with a TabWhereClause; the host re-queries in place.
             - Standalone (Home / landing dashboard): VAS.ZoomUtil opens the standard
               Delivery Order window (VAS_DeliveryOrder, else Shipment (Customer)).
           The resolved AD_Window_ID is cached so later clicks skip the lookup. */
        var ZOOM_WINDOW_NAME_NEW = 'VAS_DeliveryOrder';
        var ZOOM_WINDOW_NAME_OLD = 'Shipment (Customer)';
        var doWindowId = 0;
        function zoomDeliveryOrder(doId) {
            var recordId = Number(doId || 0);
            if (recordId <= 0) { return; }
            try {
                if ($self.windowNo >= 0) {
                    lastFocusedRow = -1;
                    closeModal();
                    $self.widgetFirevalueChanged({
                        "TabWhereClause": "M_InOut.M_InOut_ID=" + recordId,
                        "TabLayout": "Y",   /* 'N' Grid, 'Y' Single, 'C' Card */
                        "TabIndex": "0"
                    });
                    return;
                }
                if (!VAS.ZoomUtil || typeof VAS.ZoomUtil.zoomToRecord !== 'function') { return; }
                VAS.ZoomUtil.zoomToRecord("M_InOut_ID", recordId, doWindowId, ZOOM_WINDOW_NAME_NEW, ZOOM_WINDOW_NAME_OLD)
                    .done(function (id) {
                        if (id > 0) { doWindowId = id; lastFocusedRow = -1; closeModal(); }
                    });
            } catch (e) { /* best-effort */ }
        }

        this.Initalize = function () {
            var previousLabel = label('VAS_PreviousPage', 'Previous page');
            var nextLabel = label('VAS_NextPage', 'Next page');

            /* Widget size: 4 columns x 2 rows (the dashboard grid owns the
               outer size; the card only fills its cell). */
            $card = $(
                '<div class="MPC-dor-card" aria-live="polite">' +
                    '<div class="MPC-dor-head">' +
                        '<div class="MPC-dor-head-left">' +
                            '<span class="MPC-dor-ico" aria-hidden="true">' +
                                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                                    '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/>' +
                                    '<path d="M15 18H9"/>' +
                                    '<path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>' +
                                    '<circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>' +
                                '</svg>' +
                            '</span>' +
                            '<span class="MPC-dor-titles">' +
                                /* Full title on hover when it is truncated. */
                                '<span class="MPC-dor-title" data-msgkey="VAS_145_Title" title="' + escapeHtml(label('VAS_145_Title', 'Delivery Orders by Representative')) + '">' + escapeHtml(label('VAS_145_Title', 'Delivery Orders by Representative')) + '</span>' +
                            '</span>' +
                            /* Month / Year filters on the header row, right after
                               the title (5-Nov sheet row 15 - supersedes the 30-Oct
                               own-row layout); the title truncates first. */
                            '<div class="MPC-dor-filters">' +
                                '<select class="MPC-dor-select MPC-dor-month" data-msgkey="VAS_145_FilterByMonth" aria-label="' + escapeHtml(label('VAS_145_FilterByMonth', 'Filter by month')) + '"></select>' +
                                '<select class="MPC-dor-select MPC-dor-year" data-msgkey="VAS_145_FilterByYear" aria-label="' + escapeHtml(label('VAS_145_FilterByYear', 'Filter by year')) + '"></select>' +
                            '</div>' +
                        '</div>' +
                    '</div>' +
                    /* Status legend on its own full-width row so all four
                       statuses and their colors are always visible (never
                       clipped by the title column). */
                    '<div class="MPC-dor-legend">' + legendHtml() + '</div>' +
                    '<div class="MPC-dor-body"></div>' +
                    '<div class="MPC-dor-foot">' +
                        '<span class="MPC-dor-helper"></span>' +
                        '<span class="MPC-dor-pager">' +
                            '<button type="button" class="MPC-dor-pgbtn MPC-dor-prev">' +
                                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>' +
                            '</button>' +
                            '<span class="MPC-dor-pgtext"></span>' +
                            '<button type="button" class="MPC-dor-pgbtn MPC-dor-next">' +
                                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>' +
                            '</button>' +
                        '</span>' +
                    '</div>' +
                '</div>'
            );

            $monthSelect = $card.find('.MPC-dor-month');
            $yearSelect = $card.find('.MPC-dor-year');
            $body = $card.find('.MPC-dor-body');
            $footer = $card.find('.MPC-dor-foot');
            $footHelper = $card.find('.MPC-dor-helper');
            $pager = $card.find('.MPC-dor-pager');
            $pageText = $card.find('.MPC-dor-pgtext');
            $prevButton = $card.find('.MPC-dor-prev').attr({ 'aria-label': previousLabel, title: previousLabel, 'data-msgkey': 'VAS_PreviousPage' });
            $nextButton = $card.find('.MPC-dor-next').attr({ 'aria-label': nextLabel, title: nextLabel, 'data-msgkey': 'VAS_NextPage' });

            modalEventNamespace += '-' + ($self.AD_UserHomeWidgetID || $self.windowNo || 'widget');

            renderFilterOptions();

            $monthSelect.on('change.' + eventNamespace, function () {
                state.month = Number($(this).val()) || state.month;
                loadSummary();
            });
            $yearSelect.on('change.' + eventNamespace, function () {
                state.year = Number($(this).val()) || state.year;
                clampFutureMonths();
                loadSummary();
            });
            $prevButton.on('click.' + eventNamespace, function () {
                if (state.page > 0) { state.page--; renderSummary(); }
            });
            $nextButton.on('click.' + eventNamespace, function () {
                var pageCount = Math.ceil(state.items.length / ROWS_PER_PAGE);
                if (state.page < pageCount - 1) { state.page++; renderSummary(); }
            });
            $root.on('click.' + eventNamespace, '.MPC-dor-mix-row', function () {
                openModal(Number($(this).attr('data-index')));
            });

            $root.append($card);
            loadSummary();
        };

        this.refreshWidget = function () {
            closeModal();
            loadSummary();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            closeModal();
            if (summaryRequest && summaryRequest.readyState !== 4) { summaryRequest.abort(); }
            $root.off('.' + eventNamespace);
            if ($monthSelect) { $monthSelect.off('.' + eventNamespace); }
            if ($yearSelect) { $yearSelect.off('.' + eventNamespace); }
            if ($prevButton) { $prevButton.off('.' + eventNamespace); }
            if ($nextButton) { $nextButton.off('.' + eventNamespace); }
            if ($modal) { $modal.remove(); $modal = null; }
            $root.remove();
            state.items = [];
        };
    };

    VAS.VAS_145_DeliveryOrdersByRepWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.windowNo = windowNo;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_145_DeliveryOrdersByRepWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_145_DeliveryOrdersByRepWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_145_DeliveryOrdersByRepWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_145_DeliveryOrdersByRepWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_145_DeliveryOrdersByRepWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
        this.frame = null;
    };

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
