/************************************************************
 * Module Name    : VAS
 * Purpose        : Pending GRN dashboard - overdue vendor purchase orders
 *                  (promised before today) that still have quantity to
 *                  receive. A row click opens the shared GRN modal where
 *                  order lines are picked with checkboxes, the received
 *                  quantity is edited per line and the GRN is generated.
 * Backend        : VAS_097_ExpectedGRNWidget/GetExpectedPurchaseOrders (type PG)
 *                  VAS_097_ExpectedGRNWidget/GetPurchaseOrderLines
 *                  VAS_097_ExpectedGRNWidget/CreateGRN
 * chronological  : Development
 * Created Date   : 20 Sep 2024
 * Created by     : VAI050
 * Correction     : 2026-07-18 - purchase orders stay listed until every line
 *                  is fully delivered or the PO is closed (draft GRN qty no
 *                  longer hides them), the modal never scrolls (line rows fit
 *                  the available space and page instead), tightened line
 *                  grid, no navigation to the created GRN, and the modal
 *                  document field is labelled "Purchase Order".
 * VAS163         : 2026-12-28 - a line whose product has an attribute set offers
 *                  a "Select attribute" button in the modal, as Receive Against
 *                  PO (VAS_090) does; the picked instance is saved on the GRN
 *                  line (VAS_GRNLineAttribute.js).
 *
 * Labels / Message Keys
 *  #  | Current Text                                     | Message Key
 * ----+--------------------------------------------------+---------------------------
 *  1  | Pending GRN                                      | VAS_093_PendingGRN
 *  2  | GRN Count                                        | VAS_093_GRNCount
 *  3  | Purchase Order                                   | VAS_093_PurchaseOrder
 *  4  | Vendor                                           | Vendor
 *  5  | Vendor Location                                  | VAS_VendorLocation
 *  6  | No of Lines                                      | VAS_093_NoOfLines
 *  7  | Item                                             | VAS_093_Item
 *  8  | Attribute                                        | VAS_Attribute
 *  9  | Remaining Qty                                    | VAS_093_RemianingQty
 * 10  | UOM                                              | VAS_Uom
 * 11  | Select the order lines to receive, then create.. | VAS_093_SelectLinesThenGRN
 * 12  | Generate GRN                                     | VAS_093_GenerateGRN
 * 13  | Showing / of                                     | VAS_Showing / VAS_Of
 * 14  | No data available                                | VAS_093_NoDataAvailable
 * 15  | Back / Close                                     | VAS_Back / VAS_Close
 * 16  | Document No / Total Amount / Product Location    | VAS_093_Document_No / VAS_093_TotalAmount / VAS_093_ProductLocation
 * 17  | Received quantity must be between 0 and the ...  | VAS_093_ReceivedQtyInvalid
 * 18  | GRN could not be generated.                      | VAS_093_DeliveryOrderNotGenerated
 ***********************************************************/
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

    /* VAS163 2026-12-29: stand-in used only when util/VAS_GRNLineAttribute.js is not part of the loaded
       VAS.all.min.js (stale or partial build). The pop-up then still lists and receives the lines, without
       the Attribute column, instead of staying blank. */
    var NO_ATTRIBUTE_HELPER = {
        chosenId: function (line, picked) { return Number(picked ? picked.id : (line && line.attributeSetInstanceId)) || 0; },
        isMissing: function () { return false; },
        needsColumn: function () { return false; },
        cellHtml: function () { return ''; },
        missingMessage: function () { return ''; },
        open: function () { }
    };

    VAS.VAS_093_PendingGRNWidget = function () {
        this.frame;
        this.windowNo;
        this.widgetInfo;
        var $bsyDiv;
        var $self = this;
        // Review #25: the root carries the Expected GRN design scope so this
        // widget renders with the same glass card / rows / pager styling.
        var $root = $('<div class="h-100 w-100 vas-egrn-root">'); // Root container
        this.currentPage = 1;
        this.totalPages = 0;
        var widgetID = 0;
        /* Lines shown on the card before paging. */
        var CARD_ROWS = 4;
        var pageSize = CARD_ROWS;
        var isLoading = false;
        var rowResizeObserver = null;
        var rowsByPoId = {}; // poId -> list row (feeds the drill-down modal)
        var selectedOrderLineIDs = []; // Array to keep track of selected order line IDs
        /* The modal line list is paged, never scrolled: linePageSize adapts to
           the height the modal can give the list (fitModalLines). Checkbox
           picks live in selectedOrderLineIDs and typed quantities in
           lineQtyById (poLineId -> value) so both survive page switches. */
        var LINE_PAGE_MAX = 4;
        var linePageSize = LINE_PAGE_MAX;
        var linePageNo = 1;
        var lineQtyById = {};
        var lineAttrById = {}; // poLineId -> { id, name }: attribute picked in the modal
        // Review #25 (follow-up): the drill-down opens the same modal shell the
        // Expected GRN widget uses instead of the old inline panel.
        var $dialog, $dialogBody, $dialogTitle, $dialogBadge, $dialogBusy;
        var modalResizeObserver = null;
        var modalFitRaf = null;
        var currentOrder = null;
        var currentChildRecords = [];

        /* VAS163 2026-12-29: the attribute helper (util/VAS_GRNLineAttribute.js) is looked up when the pop-up
           is used, never assumed. A bundle without it used to throw "Cannot read properties of undefined
           (reading 'needsColumn')" inside the GetPurchaseOrderLines callback and leave the pop-up blank.
           Now the lines still show and can be received (no Attribute column) and the cause is logged. */
        var attrHelperWarned = false;
        function attrHelper() {
            var helper = (window.VAS && window.VAS.GRNLineAttribute) || VAS.GRNLineAttribute;
            if (helper) { return helper; }
            if (!attrHelperWarned) {
                attrHelperWarned = true;
                if (window.console && console.error) {
                    console.error('VAS: VAS.GRNLineAttribute (util/VAS_GRNLineAttribute.js) is not in the loaded VAS.all.min.js - rebuild and redeploy it. The Attribute column is switched off.');
                }
            }
            return NO_ATTRIBUTE_HELPER;
        }

        /* Resolves an AD_Message key; when the key is missing (getMsg returns the bare key or "[key]")
           the English fallback is shown instead of the raw key (QA sheet Pending GRN #105 / #100). */
        function lbl(key, fallback) {
            var text = VIS.Msg.getMsg(key);
            if (text == null || text === '' || text === key || text === '[' + key + ']') {
                return fallback != null ? fallback : key;
            }
            return text;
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

        // VAS163 2026-11-12: no Indian-numbering lists / own grouping - the PO currency
        // (currencyIso / curSymbol / stdPrecision from the server) goes through the shared
        // helper; the browser culture decides separators and symbol position.
        function formatMoney(value, iso, precision, symbol) {
            return VAS.formatAmountByBrowser(Number(value || 0), iso || '', precision, { symbol: symbol || '' });
        }
        /* QA sheet Pending GRN #61 (2026-09-15): decimals of the received quantity follow the line
           UOM's standard precision (0 = whole numbers only, 2 = 1.25 / 10.50 ...); same rules as the
           Expected GRN widget. */
        function decimalPlaces(raw) {
            var text = String(raw == null ? '' : raw).trim();
            if (text === '') { return 0; }
            var sci = text.match(/^[-+]?\d*(?:\.(\d*))?e([-+]?\d+)$/i);
            if (sci) {
                return Math.max(0, (sci[1] || '').replace(/0+$/, '').length - Number(sci[2]));
            }
            var dot = text.indexOf('.');
            return dot < 0 ? 0 : text.substring(dot + 1).replace(/0+$/, '').length;
        }

        function exceedsUomPrecision(raw, precision) {
            if (precision == null || !isFinite(Number(precision))) { return false; }
            return decimalPlaces(raw) > Math.max(0, Number(precision));
        }

        function uomPrecisionMessage(line) {
            var p = Math.max(0, Number(line.uomPrecision || 0));
            var name = (line.itemName || '') + (line.uom ? ' (' + line.uom + ')' : '');
            if (p === 0) {
                return lbl("VAS_QtyWholeNumberOnly", "Enter a whole number as the received quantity for") + ' ' + name + '.';
            }
            return lbl("VAS_QtyDecimalPlacesAllowed", "Decimal places allowed in the received quantity for") + ' ' + name + ': ' + p + '.';
        }

        /* QA sheet Pending GRN #61: typing is restricted as it happens - digits and one decimal point
           only, no more decimals than the UOM's standard precision (0 = whole numbers only). */
        function sanitizeQty(raw, precision) {
            var t = String(raw == null ? '' : raw).replace(/[^0-9.]/g, '');
            var i = t.indexOf('.');
            if (i >= 0) {
                var p = Math.max(0, Number(precision || 0));
                t = t.substring(0, i) + (p > 0 ? '.' + t.substring(i + 1).replace(/\./g, '').substring(0, p) : '');
            }
            return t;
        }

        /* Input step matching the UOM precision: 1, 0.1, 0.01, 0.001 ... */
        function uomStep(precision) {
            var p = Math.max(0, Number(precision || 0));
            return p === 0 ? '1' : '0.' + new Array(p).join('0') + '1';
        }

        function toInputValue(value) {
            var num = Number(value || 0);
            if (!isFinite(num)) { return "0"; }
            return String(Math.round(num * 1000000) / 1000000);
        }
        this.initalize = function () {
            widgetID = this.widgetInfo.AD_UserHomeWidgetID;
            // Review #25: same structure and classes as the Expected GRN widget
            // (glass card, icon+title head, count pill, flat rows, footer pager).
            const orderContainer =
                '<div id="VAS_DeliveryContainer_' + widgetID + '" class="vas-egrn-card vas-widget-bg">' +
                '    <div class="vas-egrn-head">' +
                '        <span class="vas-egrn-ico">' +
                '            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/></svg>' +
                '        </span>' +
                '        <div class="vas-egrn-titles">' +
                '            <div class="vas-egrn-title">' + VIS.Msg.getMsg("VAS_093_PendingGRN") + '</div>' +
                '        </div>' +
                '        <span class="vas-egrn-count">' + VIS.Msg.getMsg("VAS_093_GRNCount") + ' <span id="VAS_DeliveryCount_' + widgetID + '">0</span></span>' +
                '    </div>' +
                '    <div class="vas-egrn-body">' +
                '        <div id="VAS_DeliveryBox_' + widgetID + '" class="vas-egrn-rows"></div>' +
                '    </div>' +
                '    <div class="vas-egrn-foot">' +
                '        <span class="vas-egrn-foot-info" id="VAS_FootInfo_' + widgetID + '"></span>' +
                '        <div class="VAS-pagination-container"></div>' +
                '    </div>' +
                '</div>';
            // Create busy indicator
            createBusyIndicator();

            $root.append(orderContainer);
            createDialog();
            bindResizeObserver();

            // Attach click event listener to delivery rows (delegated once).
            $root.on('click', '.vas-pgrn-row', function () {
                openOrderDialog(rowsByPoId[Number($(this).data('poid') || 0)]);
            });
        };


        /* This function will load data in widget.
           Correction 2026-07-18: the list is served by the widget-owned
           VAS_097_ExpectedGRNWidget controller (type 'PG' = promised before
           today) whose open quantity is QtyOrdered - QtyDelivered, so a
           purchase order stays listed until every line is fully received or
           the PO is closed - a GRN saved with less quantity than the PO no
           longer removes it. */
        this.intialLoad = function (pageNo) {
            // Show busy indicator
            isLoading = true;
            $bsyDiv.css('visibility', 'visible');
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_097_ExpectedGRNWidget/GetExpectedPurchaseOrders",
                data: { pageNo: pageNo, pageSize: pageSize, type: "PG" },
                dataType: 'json',
                cache: false,
                success: function (response) {
                    var data = parseResponse(response);
                    var rows = (data && !data.error && data.rows) ? data.rows : [];
                    var $box = $root.find('#VAS_DeliveryBox_' + widgetID);
                    $box.empty();
                    rowsByPoId = {};
                    if (rows.length > 0) {
                        // Review #25: rows use the Expected GRN row layout -
                        // doc no + line-count pill / supplier + value / locations.
                        for (var i = 0; i < rows.length; i++) {
                            var order = rows[i];
                            rowsByPoId[order.poId] = order;
                            var amountText = formatMoney(order.poValue, order.currencyIso, order.stdPrecision, order.curSymbol); // VAS163 2026-11-12: Intl places the symbol
                            var boxHtml = (
                                '<button type="button" class="vas-egrn-row vas-pgrn-row" data-poid="' + escapeHtml(order.poId) + '">' +
                                '<span class="vas-egrn-fi">' +
                                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>' +
                                '</span>' +
                                '<div class="vas-egrn-main">' +
                                '<div class="vas-egrn-top">' +
                                '<span class="vas-egrn-no" title="' + escapeHtml(VIS.Msg.getMsg("VAS_093_Document_No")) + '">' + escapeHtml(order.poNo) + '</span>' +
                                '<span class="vas-egrn-qty" title="' + escapeHtml(lbl("VAS_NoOfLinesAbbr", "No. of Lines")) + '">' + escapeHtml(Number(order.lineCount || 0).toLocaleString(window.navigator.language)) + '</span>' + // VAS163 2026-11-12: locale count
                                '</div>' +
                                '<div class="vas-egrn-mid">' +
                                '<span class="vas-egrn-party" title="' + escapeHtml(VIS.Msg.getMsg("Vendor")) + '">' + escapeHtml(order.supplier) + '</span>' +
                                '<span class="vas-egrn-val" title="' + escapeHtml(VIS.Msg.getMsg("VAS_093_TotalAmount")) + '">' + escapeHtml(amountText) + '</span>' +
                                '</div>' +
                                '<div class="vas-egrn-sub">' +
                                '<span class="vas-egrn-addr" title="' + escapeHtml(VIS.Msg.getMsg("VAS_VendorLocation")) + '">' + escapeHtml(order.addressLine || '-') + '</span>' +
                                '<span class="vas-egrn-wh" title="' + escapeHtml(VIS.Msg.getMsg("VAS_093_ProductLocation")) + '">' + escapeHtml(order.warehouseName || '-') + '</span>' +
                                '</div>' +
                                '</div>' +
                                '</button>');
                            $box.append(boxHtml);
                        }
                        $self.recordCount = Number(data.totalRecords || rows.length);
                        $root.find('#VAS_DeliveryCount_' + widgetID).text($self.recordCount);
                        buildPagination($self.recordCount);
                        $root.find('#VAS_PaginationText_' + widgetID).text($self.currentPage + VIS.Msg.getMsg("VAS_Of") + $self.totalPages);
                        // Review #25: "Showing x-y of N" footer info like Expected GRN.
                        var fromRecord = ($self.currentPage - 1) * pageSize + 1;
                        var toRecord = fromRecord + rows.length - 1;
                        $root.find('#VAS_FootInfo_' + widgetID).text(
                            VIS.Msg.getMsg("VAS_Showing") + ' ' + fromRecord + '-' + toRecord + ' ' + VIS.Msg.getMsg("VAS_Of") + ' ' + ($self.recordCount || toRecord)
                        );
                    }
                    else {
                        $box.html(
                            '<div class="vas-egrn-empty">' + VIS.Msg.getMsg("VAS_093_NoDataAvailable") + '</div>'
                        );
                        $root.find('#VAS_DeliveryCount_' + widgetID).text('0');
                        $root.find('#VAS_FootInfo_' + widgetID).text('');
                        $root.find('.VAS-pagination-container').empty();
                    }
                    window.setTimeout(syncPageSize, 0);
                    isLoading = false;
                    $bsyDiv.css('visibility', 'hidden');

                },
                error: function (xhr, status, error) {
                    // Handle errors
                    console.log('Failed to fetch data:', status, error);
                    isLoading = false;
                    $bsyDiv[0].style.visibility = "hidden";
                }
            });
        };

        function measurePageSize() {
            /* VAS163 2026-12-02: Sr GRN rows overlapped on a short tile because a fixed CARD_ROWS (4) rows
               were squeezed into the list height. Rows now keep their natural height (shared CSS .vas-egrn-row
               in VAS_097_ExpectedGRNWidget.css) and the page holds as many WHOLE rows as fit the list height at
               this tile size / zoom. The list height does not depend on the number of rows (flex: 1, overflow
               hidden), so there is no feedback loop. Until a row exists to measure, the current size is kept. */
            var $list = $root.find('#VAS_DeliveryBox_' + widgetID);
            var $row = $list.find('.vas-egrn-row').first();
            if (!$list[0] || !$row[0]) { return pageSize; }
            var listH = $list[0].getBoundingClientRect().height;
            var rowH = $row[0].getBoundingClientRect().height;
            if (!(listH > 0) || !(rowH > 0)) { return pageSize; }
            // +1px: the last row has no bottom divider
            return Math.max(1, Math.min(20, Math.floor((listH + 1) / rowH)));
        }

        function syncPageSize() {
            var nextPageSize = measurePageSize();
            if (nextPageSize === pageSize) { return; }

            var firstRecord = (($self.currentPage - 1) * pageSize) + 1;
            pageSize = nextPageSize;
            $self.currentPage = Math.max(1, Math.ceil(firstRecord / pageSize));

            if (!isLoading) {
                $self.intialLoad($self.currentPage);
            }
        }

        function bindResizeObserver() {
            var $list = $root.find('#VAS_DeliveryBox_' + widgetID);
            if (!$list.length || typeof ResizeObserver === 'undefined') { return; }
            if (rowResizeObserver) { rowResizeObserver.disconnect(); }

            rowResizeObserver = new ResizeObserver(syncPageSize);
            rowResizeObserver.observe($list[0]);
        }

        /* Review #25 (follow-up): the drill-down uses the same modal shell,
           form grid, line table and primary action as the Expected GRN widget.
           Order lines are selected with checkboxes and the GRN is generated
           for the selection. */
        function createDialog() {
            $dialog = $(
                '<div class="vas-egrn-dialog vas-egrn-hidden" role="dialog" aria-modal="true">' +
                '<div class="vas-egrn-scrim"></div>' +
                '<div class="vas-egrn-modal">' +
                '<div class="vas-egrn-modal-head">' +
                '<div class="vas-egrn-modal-title-wrap">' +
                '<h3 class="vas-egrn-modal-title"></h3>' +
                '<span class="vas-egrn-modal-badge vas-egrn-hidden"></span>' +
                '</div>' +
                '<button type="button" class="vas-egrn-modal-close" aria-label="' + escapeHtml(lbl("VAS_Close", "Close")) + '">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>' +
                '</button>' +
                '</div>' +
                '<div class="vas-egrn-modal-body"></div>' +
                '<div class="vas-egrn-modal-busy vas-egrn-hidden"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>' +
                '</div>' +
                '</div>'
            );

            $dialogBody = $dialog.find('.vas-egrn-modal-body');
            $dialogTitle = $dialog.find('.vas-egrn-modal-title');
            $dialogBadge = $dialog.find('.vas-egrn-modal-badge');
            $dialogBusy = $dialog.find('.vas-egrn-modal-busy');

            $dialog.find('.vas-egrn-modal-close').on('click', closeDialog);

            $dialogBody.on('change', '.vas-pgrn-check', function () {
                var orderlineID = Number($(this).data('orderlineid'));
                if ($(this).is(':checked')) {
                    if (selectedOrderLineIDs.indexOf(orderlineID) < 0) { selectedOrderLineIDs.push(orderlineID); }
                } else {
                    selectedOrderLineIDs = selectedOrderLineIDs.filter(function (id) { return id !== orderlineID; });
                }
                updateGenerateState();
            });
            $dialogBody.on('input', '.vas-pgrn-qty', function () {
                var orderLineId = Number($(this).data('orderlineid') || 0);
                var qtyLine = childLineById(orderLineId);
                var clean = sanitizeQty($(this).val(), qtyLine ? qtyLine.uomPrecision : 0);
                if (clean !== $(this).val()) { $(this).val(clean); }
                if (orderLineId > 0) { lineQtyById[orderLineId] = clean; }
                updateGenerateState();
            });
            $dialogBody.on('click', '[data-attr-lineid]', function () {
                var line = childLineById(Number($(this).data('attr-lineid')));
                if (!line) { return; }
                attrHelper().open(line, lineAttrById[line.poLineId], function (picked) {
                    lineAttrById[line.poLineId] = picked;
                    renderOrderLines();
                });
            });
            $dialogBody.on('click', '.vas-egrn-create-btn', function () {
                if (currentOrder) { generateGRN(currentOrder.poId); }
            });
            $dialogBody.on('click', '.vas-egrn-rcv-prev', function () { if (linePageNo > 1) { linePageNo--; renderOrderLines(); } });
            $dialogBody.on('click', '.vas-egrn-rcv-next', function () { linePageNo++; renderOrderLines(); });

            /* The modal never scrolls: whenever its size changes (window
               resize, browser zoom), refit how many line rows are shown. */
            if (typeof ResizeObserver !== 'undefined') {
                modalResizeObserver = new ResizeObserver(function () {
                    if (modalFitRaf) { window.cancelAnimationFrame(modalFitRaf); }
                    modalFitRaf = window.requestAnimationFrame(fitModalLines);
                });
                modalResizeObserver.observe($dialogBody[0]);
            }

            $('body').append($dialog);
        }

        function closeDialog() {
            if (!$dialog) { return; }
            $dialog.addClass('vas-egrn-hidden');
            $('body').removeClass('vas-egrn-body-lock');
            currentOrder = null;
            selectedOrderLineIDs = [];
            currentChildRecords = [];
            lineQtyById = {};
            linePageNo = 1;
            linePageSize = LINE_PAGE_MAX;
            showDialogBusy(false);
        }

        function showDialogBusy(show) {
            if ($dialogBusy) { $dialogBusy.toggleClass('vas-egrn-hidden', !show); }
        }

        function setDialogError(message) {
            var $error = $dialogBody.find('.vas-egrn-error');
            $error.text(message || '').toggleClass('vas-egrn-hidden', !message);
        }

        /* The child line for an order-line id in the current order (for its
           remaining-qty cap), from the persisted list - not the DOM, which only
           holds the visible page. */
        function childLineById(orderLineId) {
            for (var i = 0; i < currentChildRecords.length; i++) {
                if (Number(currentChildRecords[i].poLineId) === Number(orderLineId)) { return currentChildRecords[i]; }
            }
            return null;
        }

        /* QA sheet Pending GRN #58 / #61 (2026-09-15): validation message for a typed quantity, '' when
           it is valid. Above the remaining quantity -> "Entered Quantity should be less than or equal
           than PO Quantity"; more decimals than the line UOM's standard precision -> precision message
           (UOM precision 0 allows whole numbers only). */
        function lineQtyError(orderLineId) {
            var raw = lineQtyById[orderLineId];
            var line = childLineById(orderLineId);
            if (raw == null || !line) { return ''; }
            var text = String(raw).replace(/,/g, "").trim();
            if (text === '') { return ''; }
            var qty = Number(text);
            if (!isFinite(qty) || qty < 0) {
                return lbl("VAS_ReceivedQtyInvalid", "Received quantity must be between 0 and the remaining quantity.");
            }
            var max = Number(line.openQty);
            if (isFinite(max) && qty > max + 0.000001) {
                return lbl("VAS_EnteredQtyAbovePOQty", "Entered Quantity should be less than or equal than PO Quantity");
            }
            if (exceedsUomPrecision(text, line.uomPrecision)) {
                return uomPrecisionMessage(line);
            }
            return '';
        }

        /* Reads a selected line's editable quantity from lineQtyById state (so it
           works across pages); null when invalid (see lineQtyError) or not above 0. */
        function selectedLineQty(orderLineId) {
            if (lineQtyError(orderLineId)) { return null; }
            var raw = lineQtyById[orderLineId];
            if (raw == null) { return null; }
            var qty = Number(String(raw).replace(/,/g, ""));
            if (!isFinite(qty) || qty <= 0) { return null; }
            return qty;
        }

        /* Message of the first ticked line whose product needs an attribute that is not picked yet. */
        function missingAttributeError() {
            for (var i = 0; i < selectedOrderLineIDs.length; i++) {
                var line = childLineById(selectedOrderLineIDs[i]);
                if (line && attrHelper().isMissing(line, lineAttrById[line.poLineId])) {
                    return attrHelper().missingMessage(line);
                }
            }
            return '';
        }

        /* True while the error line shows a quantity / attribute message (not a server error). */
        var qtyErrorShown = false;

        function updateGenerateState() {
            var valid = selectedOrderLineIDs.length > 0;
            for (var i = 0; i < selectedOrderLineIDs.length && valid; i++) {
                if (selectedLineQty(selectedOrderLineIDs[i]) == null) { valid = false; }
            }
            var attributeError = missingAttributeError();
            $dialogBody.find('.vas-egrn-create-btn').prop('disabled', !valid || !!attributeError);

            /* Quantities are validated as they are typed: every offending input on the visible page is
               flagged and the first message of any line (all pages) is shown. */
            var firstError = '';
            for (var c = 0; c < currentChildRecords.length && !firstError; c++) {
                firstError = lineQtyError(currentChildRecords[c].poLineId);
            }
            firstError = firstError || attributeError;
            $dialogBody.find('.vas-pgrn-qty').each(function () {
                var $input = $(this);
                $input.toggleClass('vas-pgrn-qty-invalid', !!lineQtyError(Number($input.data('orderlineid') || 0)));
            });
            if (firstError) {
                setDialogError(firstError);
                qtyErrorShown = true;
            } else if (qtyErrorShown) {
                setDialogError('');
                qtyErrorShown = false;
            }
        }

        function fieldHtml(label, value, strong) {
            var shown = value == null || value === "" ? "-" : value;
            return '<div class="vas-egrn-field">' +
                '<div class="vas-egrn-field-lbl">' + escapeHtml(label) + '</div>' +
                '<div class="vas-egrn-field-val' + (strong ? ' strong' : '') + '" title="' + escapeHtml(shown) + '">' + escapeHtml(shown) + '</div>' +
                '</div>';
        }

        /* Footer pager matching the widget's own pagination design: "Showing
           X-Y of Z" on the left, the ‹ X of Y › pager on the right (same
           vas-egrn-foot / vas-egrn-pager markup and text). */
        function linePagerHtml(pageNo, totalPages, totalRows, pageSizeUsed) {
            if (totalPages <= 1) { return ''; }
            var chevL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
            var chevR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
            var from = (pageNo - 1) * pageSizeUsed + 1;
            var to = Math.min(pageNo * pageSizeUsed, totalRows);
            return '<div class="vas-egrn-foot">' +
                '<span class="vas-egrn-foot-info">' + escapeHtml(VIS.Msg.getMsg("VAS_Showing") + ' ' + from + '-' + to + ' ' + VIS.Msg.getMsg("VAS_Of") + ' ' + totalRows) + '</span>' +
                '<div class="vas-egrn-pager">' +
                '<button type="button" class="vas-egrn-pgbtn vas-egrn-rcv-prev"' + (pageNo <= 1 ? ' disabled' : '') + '>' + chevL + '</button>' +
                '<span class="vas-egrn-pgtext">' + escapeHtml(pageNo + VIS.Msg.getMsg("VAS_Of") + totalPages) + '</span>' +
                '<button type="button" class="vas-egrn-pgbtn vas-egrn-rcv-next"' + (pageNo >= totalPages ? ' disabled' : '') + '>' + chevR + '</button>' +
                '</div>' +
                '</div>';
        }

        function openOrderDialog(order) {
            if (!$dialog || !order) { return; }

            currentOrder = order;
            selectedOrderLineIDs = [];
            linePageNo = 1;
            linePageSize = LINE_PAGE_MAX;
            lineQtyById = {};
            lineAttrById = {};
            currentChildRecords = [];

            $dialogTitle.text(order.poNo || '');
            // VAS163 2026-11-13: row 602 'No. of Lines N' removed from the pop-up header
            $dialogBadge.addClass('vas-egrn-hidden').empty();

            $dialog.removeClass('vas-egrn-hidden');
            $('body').addClass('vas-egrn-body-lock');
            $dialogBody.html('');
            showDialogBusy(true);

            $.ajax({
                url: VIS.Application.contextUrl + "VAS_097_ExpectedGRNWidget/GetPurchaseOrderLines",
                type: 'GET',
                cache: false,
                data: { poId: order.poId },
                success: function (res) {
                    var data = parseResponse(res);
                    showDialogBusy(false);
                    currentChildRecords = (data && !data.error && data.rows) ? data.rows : [];
                    for (var i = 0; i < currentChildRecords.length; i++) {
                        lineQtyById[currentChildRecords[i].poLineId] = toInputValue(currentChildRecords[i].openQty);
                    }
                    // VAS163 2026-11-13: row 602 no line-count badge in the pop-up header
                    renderOrderLines();
                },
                error: function () {
                    showDialogBusy(false);
                    renderOrderLines();
                }
            });
        }

        /* Paginated line render. Checkbox picks and typed quantities are
           restored from state so switching pages never loses them; the action
           button stays pinned below the pager. */
        function renderOrderLines() {
            if (!currentOrder) { return; }

            var childRecords = currentChildRecords;
            var order = currentOrder;

            if (childRecords.length === 0) {
                $dialogBody.html('<div class="vas-egrn-empty">' + escapeHtml(lbl("VAS_093_NoDataAvailable", "No data available")) + '</div>');
                return;
            }

            /* Correction 2026-07-18: the document field is labelled "Purchase
               Order" (core message key), not "Pending GRN". */
            var fields =
                '<div class="vas-egrn-form-grid">' +
                fieldHtml(lbl("Vendor", "Vendor"), order.supplier) +
                fieldHtml(lbl("VAS_VendorLocation", "Vendor Location"), order.addressLine) +
                '</div>';

            var totalPages = Math.max(1, Math.ceil(childRecords.length / linePageSize));
            if (linePageNo > totalPages) { linePageNo = totalPages; }
            if (linePageNo < 1) { linePageNo = 1; }
            var start = (linePageNo - 1) * linePageSize;
            var end = Math.min(start + linePageSize, childRecords.length);

            /* QA sheet Pending GRN #54 (2026-09-15): the Attribute column is shown only when at least one
               line of the PO has a real attribute; empty, whitespace and dash-only ("---") instance
               descriptions do not count.
               VAS163 2026-12-28: also when a line's product has an attribute set, so one can be picked. */
            var showAttr = attrHelper().needsColumn(childRecords);
            var lineCls = 'vas-egrn-rcv-line vas-pgrn-line' + (showAttr ? '' : ' vas-pgrn-noattr');

            var rows = '';
            for (var i = start; i < end; i++) {
                var line = childRecords[i];
                var checked = selectedOrderLineIDs.indexOf(Number(line.poLineId)) >= 0 ? ' checked' : '';
                var qtyValue = lineQtyById[line.poLineId] != null ? lineQtyById[line.poLineId] : toInputValue(line.openQty);
                rows +=
                    '<div class="' + lineCls + '">' +
                    '<label class="vas-egrn-rcv-name vas-pgrn-name" title="' + escapeHtml(line.itemName) + '">' +
                    '<input type="checkbox" class="vas-pgrn-check" data-orderlineid="' + escapeHtml(line.poLineId) + '"' + checked + '/>' +
                    '<span>' + escapeHtml(line.itemName) + '</span>' +
                    '</label>' +
                    (showAttr ? attrHelper().cellHtml(line, lineAttrById[line.poLineId]) : '') +
                    /* Editable received quantity, defaulting to the remaining qty. Text input restricted to the
                       UOM's standard precision while typing (QA sheet Pending GRN #61). */
                    '<input class="vas-egrn-rcv-in vas-pgrn-qty" type="text" inputmode="decimal" autocomplete="off" value="' + escapeHtml(qtyValue) + '" data-orderlineid="' + escapeHtml(line.poLineId) + '" aria-label="' + escapeHtml(lbl("VAS_093_RemainingQuantity", "Remaining Quantity")) + '"/>' +
                    '<div class="vas-egrn-rcv-uom" title="' + escapeHtml(line.uom) + '">' + escapeHtml(line.uom) + '</div>' +
                    '</div>';
            }

            $dialogBody.html(
                fields +
                '<div class="vas-egrn-note">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>' +
                '<span>' + escapeHtml(lbl("VAS_093_SelectLinesThenGRN", "Select the order lines to receive, then create the GRN.")) + '</span>' +
                '</div>' +
                '<div class="' + lineCls + ' vas-egrn-rcv-head">' +
                '<div>' + escapeHtml(lbl("VAS_093_Item", "Item")) + '</div>' +
                (showAttr ? '<div>' + escapeHtml(lbl("VAS_Attribute", "Attribute")) + '</div>' : '') +
                '<div>' + escapeHtml(lbl("VAS_093_RemainingQuantity", "Remaining Quantity")) + '</div>' +
                '<div>' + escapeHtml(lbl("VAS_Uom", "UOM")) + '</div>' +
                '</div>' +
                '<div class="vas-egrn-rcv-viewport"><div class="vas-egrn-lines">' + rows + '</div></div>' +
                linePagerHtml(linePageNo, totalPages, childRecords.length, linePageSize) +
                '<div class="vas-egrn-error vas-egrn-hidden"></div>' +
                '<div class="vas-egrn-action"><button type="button" class="vas-egrn-create-btn" disabled>' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>' +
                '<span>' + escapeHtml(lbl("VAS_097_CreateGRN", "Create GRN")) + '</span>' +
                '</button></div>'
            );

            updateGenerateState();
            window.setTimeout(fitModalLines, 0);
        }

        /* The modal never scrolls: the line rows live in a clipped viewport
           and linePageSize is recomputed to the largest row count that fits
           the space the modal can give it before hitting its height cap -
           zooming in or shrinking the window pages the rows instead of
           showing a scrollbar (reference design behaviour). */
        function fitModalLines() {
            if (!$dialog || $dialog.hasClass('vas-egrn-hidden') || currentChildRecords.length === 0) { return; }
            var $vp = $dialogBody.find('.vas-egrn-rcv-viewport');
            var $row = $vp.find('.vas-egrn-rcv-line').first();
            if (!$vp.length || !$row.length) { return; }
            var rowHeight = $row.outerHeight(true);
            if (!rowHeight || rowHeight <= 0) { return; }

            /* Space the list may use = its current height plus whatever the
               modal can still grow before reaching its 88vh cap (matches the
               CSS max-height on .vas-egrn-modal). */
            var $modal = $dialog.find('.vas-egrn-modal');
            var slack = Math.max(0, Math.floor(window.innerHeight * 0.88) - Math.ceil($modal.outerHeight()));
            var fit = Math.max(1, Math.min(LINE_PAGE_MAX, Math.floor(($vp[0].clientHeight + slack) / rowHeight)));

            if (fit !== linePageSize) {
                var firstIndex = (linePageNo - 1) * linePageSize;
                linePageSize = fit;
                linePageNo = Math.floor(firstIndex / linePageSize) + 1;
                renderOrderLines();
                return;
            }

            /* Widget-development-rules #15: the viewport must not resize
               with the number of lines on the CURRENT page. renderOrderLines
               rebuilds $dialogBody's innerHTML on every call (wiping any
               inline style on $vp), so this has to be reapplied on every
               settled render, not just when linePageSize changes above. */
            $vp.css('min-height', Math.ceil(rowHeight * linePageSize) + 'px');
        }

        function generateGRN(poId) {
            if (selectedOrderLineIDs.length === 0) { return; }

            /* Each selected line is sent with its entered quantity to the
               widget-owned VAS_097_ExpectedGRNWidget/CreateGRN endpoint, which
               validates against the live open quantity
               (QtyOrdered - QtyDelivered), then creates AND completes the
               receipt with the plain "MM Receipt" doc type. */
            var lines = [];
            for (var i = 0; i < selectedOrderLineIDs.length; i++) {
                var qty = selectedLineQty(selectedOrderLineIDs[i]);
                if (qty == null) {
                    setDialogError(lbl("VAS_093_ReceivedQtyInvalid", "Received quantity must be between 0 and the remaining quantity."));
                    return;
                }
                var line = childLineById(selectedOrderLineIDs[i]);
                lines.push({
                    poLineId: selectedOrderLineIDs[i],
                    receivedQty: qty,
                    attributeSetInstanceId: attrHelper().chosenId(line, lineAttrById[line.poLineId])
                });
            }

            showDialogBusy(true);
            setDialogError('');
            $dialogBody.find('.vas-egrn-create-btn').prop('disabled', true);

            $.ajax({
                url: VIS.Application.contextUrl + "VAS_097_ExpectedGRNWidget/CreateGRN",
                type: 'POST',
                cache: false,
                data: { poId: poId, linesJson: JSON.stringify(lines) },
                success: function (response) {
                    var data = parseResponse(response);
                    /* Normalize: legacy shape used Shipment_ID; the endpoint
                       returns shipmentId/grnId (+ error text on failure). */
                    data.Shipment_ID = Number(data.shipmentId || data.grnId || data.Shipment_ID || 0);
                    if (data.error && !data.message) { data.message = data.error; }
                    showDialogBusy(false);
                    if (data.Shipment_ID > 0) {
                        /* Correction 2026-07-18: stay on the dashboard after
                           the GRN completes - no navigation to the created
                           document; the list simply refreshes. */
                        closeDialog();
                        $(document).trigger('VAS_GRNCreated', [data]);
                        $self.currentPage = 1;
                        $self.intialLoad($self.currentPage);

                        /* QA sheet Pending GRN #60: confirm the creation with the generated GRN document number. */
                        var confirmText = lbl("VAS_GRNCreatedWithDocNo", "GRN created successfully with Document No.:") + ' ' + (data.grnNo || '');
                        if (VIS.ADialog && VIS.ADialog.info) {
                            VIS.ADialog.info("", "", confirmText);
                        }
                    }
                    else {
                        setDialogError(data.message != null && data.message !== ""
                            ? data.message
                            : lbl("VAS_093_DeliveryOrderNotGenerated", "GRN could not be generated."));
                        updateGenerateState();
                    }
                },
                error: function (xhr, status, error) {
                    console.log('Failed to fetch data:', status, error);
                    showDialogBusy(false);
                    setDialogError(lbl("VAS_093_DeliveryOrderNotGenerated", "GRN could not be generated."));
                    updateGenerateState();
                }
            });
        }



        /* This function is used to create the busy indicator */
        function createBusyIndicator() {
            $bsyDiv = $('<div class="vis-busyindicatorouterwrap"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $root.append($bsyDiv);
        }



        /* This function builds pagination controls */
        function buildPagination(recordCount) {
            var $paginationContainer = $root.find('.VAS-pagination-container');
            $paginationContainer.empty(); // Clear existing pagination
            $self.totalPages = Math.ceil(recordCount / pageSize); // Update totalPages
            // Review #25: pager styled like the Expected GRN footer pager.
            var chevL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
            var chevR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
            var $pagination = $('<div class="vas-egrn-pager">' +
                '        <button type="button" id="VAS_Prev_Page_' + widgetID + '" class="vas-egrn-pgbtn">' + chevL + '</button>' +
                '        <span id="VAS_PaginationText_' + widgetID + '" class="vas-egrn-pgtext">' + $self.currentPage + VIS.Msg.getMsg("VAS_Of") + $self.totalPages + '</span>' +
                '        <button type="button" id="VAS_Next_Page_' + widgetID + '" class="vas-egrn-pgbtn">' + chevR + '</button>' +
                '    </div>');

            // Add event listeners for arrows
            $pagination.find('#VAS_Prev_Page_' + widgetID + '').on('click', function (e) {
                e.preventDefault();
                if ($self.currentPage > 1) {
                    $self.currentPage--;
                    $self.intialLoad($self.currentPage);

                }
            });

            $pagination.find('#VAS_Next_Page_' + widgetID + '').on('click', function (e) {
                e.preventDefault();
                if ($self.currentPage < $self.totalPages) {
                    $self.currentPage++;
                    $self.intialLoad($self.currentPage);


                }
            });

            // Disable the arrows at the ends so they read as inactive when there
            // is no previous / next page (same as the Expected GRN and Material
            // Receipt Register widgets); the click guards above are kept too.
            $pagination.find('#VAS_Prev_Page_' + widgetID + '').prop('disabled', $self.currentPage <= 1);
            $pagination.find('#VAS_Next_Page_' + widgetID + '').prop('disabled', $self.currentPage >= $self.totalPages);

            // Append the pagination controls to the container
            $paginationContainer.append($pagination);

        }


        this.getRoot = function () {
            return $root;
        };

        /* This function is used to refresh the widget data */
        this.refreshWidget = function () {
            $self.currentPage = 1;
            $self.totalPages = 0;
            $self.intialLoad($self.currentPage);

        };

        this.disposeComponent = function () {
            if (rowResizeObserver) {
                rowResizeObserver.disconnect();
                rowResizeObserver = null;
            }
            if (modalResizeObserver) {
                modalResizeObserver.disconnect();
                modalResizeObserver = null;
            }
            if (modalFitRaf) {
                window.cancelAnimationFrame(modalFitRaf);
                modalFitRaf = null;
            }
            $('body').removeClass('vas-egrn-body-lock');
            if ($dialog) { $dialog.remove(); $dialog = null; }
            $root.off();
            $root.remove();
        };
    };

    VAS.VAS_093_PendingGRNWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener)
            this.listener.widgetFirevalueChanged(value);
    };

    VAS.VAS_093_PendingGRNWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_093_PendingGRNWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.widgetInfo = frame.widgetInfo;
        this.windowNo = windowNo;
        this.initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
        var ssef = this;
        window.setTimeout(function () {
            ssef.intialLoad(1);
        }, 50);
    };

    VAS.VAS_093_PendingGRNWidget.prototype.widgetSizeChange = function (widget) {
        this.widgetInfo = widget;
    };

    VAS.VAS_093_PendingGRNWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_093_PendingGRNWidget.prototype.dispose = function () {
        this.disposeComponent();
        this.frame = null;
        this.windowNo = null;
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
