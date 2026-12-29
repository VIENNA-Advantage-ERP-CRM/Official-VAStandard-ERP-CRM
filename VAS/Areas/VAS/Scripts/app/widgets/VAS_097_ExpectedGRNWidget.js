/**
 * Expected GRN Widget (Material Receipt / GRN dashboard)
 * Purpose - 3x2 glass document list of completed vendor purchase orders whose
 *           promised (expected) date is today or later and that still have open
 *           quantity to receive. Each row shows PO number, supplier, ship-to
 *           address, destination warehouse, line count and PO value. A row click
 *           opens the shared GRN line-entry modal (Item | PO Qty | Received
 *           editable input, defaulting to open qty) whose "Create GRN"
 *           button creates and completes the receipt.
 * Backend - VAS_097_ExpectedGRNWidget/GetExpectedPurchaseOrders
 *           VAS_097_ExpectedGRNWidget/GetPurchaseOrderLines
 *           VAS_097_ExpectedGRNWidget/CreateGRN
 * Summary Message Table: see Labels / Message Keys below.
 *
 * Labels / Message Keys
 *  #  | Current Text                                     | Message Key
 * ----+--------------------------------------------------+-----------------------------------
 *  1  | Expected GRN                                      | VAS_097_ExpectedGRN
 *  2  | GRN Count                                         | VAS_097_GRNCount
 *  3  | No of Lines                                       | VAS_097_NoOfLines
 *  4  | Showing                                           | VAS_Showing
 *  5  | of                                                | VAS_Of
 *  6  | No data available                                | VAS_097_NoDataAvailable
 *  7  | Back                                              | VAS_Back
 *  8  | Close                                             | VAS_Close
 *  9  | Item                                              | VAS_097_Item
 * 10  | PO Qty                                            | VAS_097_POQty
 * 11  | Received                                          | VAS_Received
 * 12  | UOM                                               | VAS_Uom
 * 13  | Enter received quantity against each PO line...   | VAS_097_EnterReceivedQtyAgainstLine
 * 14  | Create GRN                                       | VAS_097_CreateGRN
 * 15  | Received quantity cannot be negative.             | VAS_097_NegativeReceivedQty
 * 16  | Enter received quantity for at least one line.    | VAS_097_ReceivedQtyRequired
 * 17  | Received quantity cannot be greater than order... | VAS_097_ReceivedQtyTooHigh
 * 18  | GRN could not be created.                         | VAS_097_GRNCouldNotBeCreated
 * 19  | Attribute                                         | VAS_Attribute
 * 20  | Purchase Order (modal document field)             | VAS_097_PurchaseOrder
 *
 * Correction 2026-07-18: the modal never scrolls (line rows fit the space and
 * page instead), the line grid is tightened (attribute chip next to the item,
 * managed column gaps, reduced row height) and the modal document field is
 * labelled "Purchase Order".
 *
 * VAS163 2026-12-28: a line whose product has an attribute set offers a "Select
 * attribute" button in the modal, as Receive Against PO (VAS_090) does; the picked
 * instance is saved on the GRN line (VAS_GRNLineAttribute.js).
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

    VAS.VAS_097_ExpectedGRNWidget = function () {

        this.frame;
        this.windowNo;
        this.widgetInfo;

        var $self = this;
        var $root = $('<div class="vas-egrn-root">');
        var $body, $busy, $footer, $pageInfo, $pageText, $prevBtn, $nextBtn, $countPill;
        var $dialog, $dialogBody, $dialogTitle, $dialogBadge, $dialogBusy;

        var ROWS = [];
        var rowsById = {};
        var currentPO = null;
        var currentLines = [];
        /* Line entry is paged, never scrolled: rcvPageSize adapts to the
           height the modal can give the list (fitModalLines). Typed received
           quantities live in lineEntry (poLineId -> value) so they survive
           page switches. */
        var RCV_PAGE_MAX = 4;
        var rcvPageSize = RCV_PAGE_MAX;
        var rcvPageNo = 1;
        var lineEntry = {};
        var lineAttr = {}; /* poLineId -> { id, name }: attribute picked in the modal */
        var selectedLines = {}; /* poLineId -> true: lines ticked for the GRN (QA sheet GRN #101) */
        var pageNo = 1;
        /* Lines shown on the card before paging. */
        var CARD_ROWS = 4;
        var pageSize = CARD_ROWS;
        var totalPages = 0;
        var totalRecords = 0;
        var loading = false;
        var rowResizeObserver = null;
        var modalResizeObserver = null;
        var modalFitRaf = null;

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
           the English fallback is shown instead of the raw key (QA sheet GRN #100 / #104). */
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

        function formatQty(value) {
            return Number(value || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 2 });
        }

        // VAS163 2026-11-12: no Indian-numbering list / "symbol + ' ' + number" - the PO currency
        // (currencyIso / curSymbol / stdPrecision from the server) goes through the shared helper;
        // the browser culture decides separators and symbol position.
        function formatMoney(value, precision, symbol, isoCode) {
            return VAS.formatAmountByBrowser(Number(value || 0), isoCode || '', precision, { symbol: symbol || '' });
        }
        function toInputValue(value) {
            var num = Number(value || 0);
            if (!isFinite(num)) { return "0"; }
            return String(Math.round(num * 1000000) / 1000000);
        }

        /* QA sheet GRN #25: the received quantity may carry at most as many decimal places as the
           line UOM's standard precision (C_UOM.StdPrecision) allows - Each / Milliliter whole numbers,
           Liter up to 3 decimals. */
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

        /* QA sheet GRN #25: typing is restricted as it happens - digits and one decimal point only,
           and no more decimals than the UOM's standard precision (0 = whole numbers only). */
        function sanitizeQty(raw, precision) {
            var t = String(raw == null ? '' : raw).replace(/[^0-9.]/g, '');
            var i = t.indexOf('.');
            if (i >= 0) {
                var p = Math.max(0, Number(precision || 0));
                t = t.substring(0, i) + (p > 0 ? '.' + t.substring(i + 1).replace(/\./g, '').substring(0, p) : '');
            }
            return t;
        }

        function lineById(lineId) {
            for (var i = 0; i < currentLines.length; i++) {
                if (Number(currentLines[i].poLineId) === Number(lineId)) { return currentLines[i]; }
            }
            return null;
        }

        function selectedCount() {
            var n = 0;
            for (var k in selectedLines) { if (selectedLines[k]) { n++; } }
            return n;
        }

        /* Input step matching the UOM precision: 1, 0.1, 0.01, 0.001 ... */
        function uomStep(precision) {
            var p = Math.max(0, Number(precision || 0));
            return p === 0 ? '1' : '0.' + new Array(p).join('0') + '1';
        }

        function showBusy(show) {
            if (!$busy || !$busy[0]) { return; }
            $busy.toggleClass('vas-egrn-hidden', !show);
        }

        function showDialogBusy(show) {
            if (!$dialogBusy || !$dialogBusy[0]) { return; }
            $dialogBusy.toggleClass('vas-egrn-hidden', !show);
        }

        function setBadge(text, cls) {
            if (!$dialogBadge) { return; }
            if (!text) {
                $dialogBadge.addClass('vas-egrn-hidden').empty();
                return;
            }
            $dialogBadge
                .html('<span class="vas-egrn-pill ' + escapeHtml(cls || "info") + '">' + escapeHtml(text) + '</span>')
                .removeClass('vas-egrn-hidden');
        }

        function measurePageSize() {
            /* VAS163 2026-12-02: Sr GRN rows overlapped on a short tile because a fixed CARD_ROWS (4) rows
               were squeezed into the list height. Rows now keep their natural height (CSS .vas-egrn-row) and
               the page holds as many WHOLE rows as fit the list height at this tile size / zoom. The list height
               does not depend on the number of rows (flex: 1, overflow hidden), so there is no feedback loop.
               Until a row exists to measure, the current size is kept. */
            var $list = $body ? $body.find('.vas-egrn-rows') : null;
            var $row = $list ? $list.find('.vas-egrn-row').first() : null;
            if (!$list || !$list[0] || !$row || !$row[0]) { return pageSize; }
            var listH = $list[0].getBoundingClientRect().height;
            var rowH = $row[0].getBoundingClientRect().height;
            if (!(listH > 0) || !(rowH > 0)) { return pageSize; }
            // +1px: the last row has no bottom divider
            return Math.max(1, Math.min(20, Math.floor((listH + 1) / rowH)));
        }

        function syncPageSize() {
            var nextPageSize = measurePageSize();
            if (nextPageSize === pageSize) { return; }

            var firstRecord = ((pageNo - 1) * pageSize) + 1;
            pageSize = nextPageSize;
            pageNo = Math.max(1, Math.ceil(firstRecord / pageSize));
            if (!loading) { loadExpected(pageNo); }
        }

        this.initalize = function () {
            createWidget();
            createDialog();
        };

        function createWidget() {
            var chevL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
            var chevR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';

            var $card = $('<div class="vas-egrn-card vas-widget-bg">');

            var $header = $(
                '<div class="vas-egrn-head">' +
                '<span class="vas-egrn-ico">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/></svg>' +
                '</span>' +
                '<div class="vas-egrn-titles">' +
                '<div class="vas-egrn-title">' + escapeHtml(lbl("VAS_097_ExpectedGRN", "Expected GRN")) + '</div>' +
                '</div>' +
                '<span class="vas-egrn-count vas-egrn-hidden"></span>' +
                '</div>'
            );

            $body = $(
                '<div class="vas-egrn-body">' +
                '<div class="vas-egrn-rows"></div>' +
                '</div>'
            );

            $footer = $(
                '<div class="vas-egrn-foot vas-egrn-hidden">' +
                '<span class="vas-egrn-foot-info"></span>' +
                '<div class="vas-egrn-pager">' +
                '<button type="button" class="vas-egrn-pgbtn vas-egrn-prev" aria-label="' + escapeHtml(lbl("VAS_Previous", "Previous")) + '">' + chevL + '</button>' +
                '<span class="vas-egrn-pgtext"></span>' +
                '<button type="button" class="vas-egrn-pgbtn vas-egrn-next" aria-label="' + escapeHtml(lbl("VAS_Next", "Next")) + '">' + chevR + '</button>' +
                '</div>' +
                '</div>'
            );

            $countPill = $header.find('.vas-egrn-count');
            $pageInfo = $footer.find('.vas-egrn-foot-info');
            $pageText = $footer.find('.vas-egrn-pgtext');
            $prevBtn = $footer.find('.vas-egrn-prev');
            $nextBtn = $footer.find('.vas-egrn-next');

            $card.append($header).append($body).append($footer);
            $root.append($card);

            $busy = $('<div class="vas-egrn-busy vas-egrn-hidden"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $root.append($busy);

            $body.on('click', '.vas-egrn-row', function () {
                selectPO(Number($(this).data('poid') || 0));
            });
            $prevBtn.on('click', function () {
                if (!loading && pageNo > 1) { loadExpected(pageNo - 1); }
            });
            $nextBtn.on('click', function () {
                if (!loading && pageNo < totalPages) { loadExpected(pageNo + 1); }
            });

            if (window.ResizeObserver) {
                rowResizeObserver = new ResizeObserver(function () {
                    window.setTimeout(syncPageSize, 0);
                });
                rowResizeObserver.observe($body.find('.vas-egrn-rows')[0]);
            }
        }

        function loadExpected(page) {
            loading = true;
            showBusy(true);
            if ($prevBtn) { $prevBtn.prop("disabled", true); }
            if ($nextBtn) { $nextBtn.prop("disabled", true); }

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_097_ExpectedGRNWidget/GetExpectedPurchaseOrders',
                type: 'GET',
                cache: false,
                data: { pageNo: page, pageSize: pageSize },
                success: function (res) {
                    var data = parseResponse(res);
                    loading = false;
                    showBusy(false);

                    if (!data || data.error) {
                        renderRows([], 0);
                        return;
                    }

                    pageNo = Number(data.pageNo || page);
                    totalPages = Number(data.totalPages || 0);
                    renderRows(data.rows || [], Number(data.totalRecords || 0));
                },
                error: function () {
                    loading = false;
                    showBusy(false);
                    renderRows([], 0);
                }
            });
        }

        function fileIcon() {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>';
        }

        function checkIcon() {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
        }

        function renderRows(rows, totalCount) {
            ROWS = rows || [];
            totalRecords = Number(totalCount || 0);
            rowsById = {};

            if ($countPill) {
                if (totalRecords > 0) {
                    $countPill.text(lbl("VAS_097_GRNCount", "GRN Count") + ' ' + totalRecords).removeClass('vas-egrn-hidden');
                } else {
                    $countPill.addClass('vas-egrn-hidden').empty();
                }
            }

            var $rows = $body.find('.vas-egrn-rows');
            $rows.empty();

            if (ROWS.length === 0) {
                $rows.append('<div class="vas-egrn-empty">' + escapeHtml(lbl("VAS_097_NoDataAvailable", "No data available")) + '</div>');
                updatePager();
                return;
            }

            for (var i = 0; i < ROWS.length; i++) {
                var r = ROWS[i];
                rowsById[r.poId] = r;

                var valueText = formatMoney(r.poValue, r.stdPrecision, r.curSymbol, r.currencyIso);

                $rows.append(
                    '<button type="button" class="vas-egrn-row" data-poid="' + escapeHtml(r.poId) + '">' +
                    '<span class="vas-egrn-fi">' + fileIcon() + '</span>' +
                    '<div class="vas-egrn-main">' +
                    '<div class="vas-egrn-top">' +
                    '<span class="vas-egrn-no" title="' + escapeHtml(r.poNo) + '">' + escapeHtml(r.poNo) + '</span>' +
                    '<span class="vas-egrn-qty" title="' + escapeHtml(lbl("VAS_NoOfLinesAbbr", "No. of Lines")) + '">' + escapeHtml(formatQty(r.lineCount)) + '</span>' + // VAS163 2026-11-12: locale count
                    '</div>' +
                    '<div class="vas-egrn-mid">' +
                    '<span class="vas-egrn-party" title="' + escapeHtml(r.supplier) + '">' + escapeHtml(r.supplier) + '</span>' +
                    '<span class="vas-egrn-val" title="' + escapeHtml(valueText) + '">' + escapeHtml(valueText) + '</span>' +
                    '</div>' +
                    '<div class="vas-egrn-sub">' +
                    '<span class="vas-egrn-addr" title="' + escapeHtml(r.addressLine) + '">' + escapeHtml(r.addressLine || '-') + '</span>' +
                    '<span class="vas-egrn-wh" title="' + escapeHtml(r.warehouseName) + '">' + escapeHtml(r.warehouseName || '-') + '</span>' +
                    '</div>' +
                    '</div>' +
                    '</button>'
                );
            }

            updatePager();
            window.setTimeout(syncPageSize, 0);
        }

        function updatePager() {
            var shownPages = totalPages > 0 ? totalPages : 1;
            if ($pageText) {
                $pageText.text(pageNo + ' ' + lbl("VAS_Of", "of") + ' ' + shownPages);
            }
            if ($pageInfo) {
                var from = totalRecords > 0 ? ((pageNo - 1) * pageSize + 1) : 0;
                var to = totalRecords > 0 ? Math.min(pageNo * pageSize, totalRecords) : 0;
                $pageInfo.text(lbl("VAS_Showing", "Showing") + ' ' + from + '-' + to + ' ' + lbl("VAS_Of", "of") + ' ' + totalRecords);
            }
            if ($prevBtn) { $prevBtn.prop('disabled', loading || pageNo <= 1); }
            if ($nextBtn) { $nextBtn.prop('disabled', loading || pageNo >= shownPages); }
            // Footer/pager stays visible at all times, even with no data.
            if ($footer) { $footer.removeClass('vas-egrn-hidden'); }
        }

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

            $dialogBody.on('input', '.vas-egrn-rcv-in', function () {
                var $row = $(this).closest('.vas-egrn-rcv-line[data-lineid]');
                var lineId = Number($row.data('lineid') || 0);
                var line = lineById(lineId);
                var clean = sanitizeQty($(this).val(), line ? line.uomPrecision : 0);
                if (clean !== $(this).val()) { $(this).val(clean); }
                if (lineId > 0) { lineEntry[lineId] = clean; }
                validateLines();
            });
            $dialogBody.on('change', '.vas-egrn-rcv-chk', function () {
                var lineId = Number($(this).closest('.vas-egrn-rcv-line[data-lineid]').data('lineid') || 0);
                if (lineId <= 0) { return; }
                if ($(this).is(':checked')) { selectedLines[lineId] = true; } else { delete selectedLines[lineId]; }
                validateLines();
            });
            $dialogBody.on('click', '[data-attr-lineid]', function () {
                var line = lineById(Number($(this).data('attr-lineid')));
                if (!line) { return; }
                attrHelper().open(line, lineAttr[line.poLineId], function (picked) {
                    lineAttr[line.poLineId] = picked;
                    renderLineEntry();
                });
            });
            $dialogBody.on('click', '.vas-egrn-create-btn', createGRN);
            $dialogBody.on('click', '.vas-egrn-rcv-prev', function () { if (rcvPageNo > 1) { rcvPageNo--; renderLineEntry(); } });
            $dialogBody.on('click', '.vas-egrn-rcv-next', function () { rcvPageNo++; renderLineEntry(); });

            /* The modal never scrolls: whenever its size changes (window
               resize, browser zoom), refit how many line rows are shown. */
            if (window.ResizeObserver) {
                modalResizeObserver = new ResizeObserver(function () {
                    if (modalFitRaf) { window.cancelAnimationFrame(modalFitRaf); }
                    modalFitRaf = window.requestAnimationFrame(fitModalLines);
                });
                modalResizeObserver.observe($dialogBody[0]);
            }

            $('body').append($dialog);
        }

        function selectPO(poId) {
            var po = rowsById[poId];
            if (!po || !$dialog) { return; }

            currentPO = po;
            currentLines = [];
            selectedLines = {};

            $dialogTitle.text(po.poNo);
            setBadge("", "info"); // VAS163 2026-11-13: row 572 'No. of Lines N' removed from the pop-up header (empty text hides the badge)

            $dialog.removeClass('vas-egrn-hidden');
            $('body').addClass('vas-egrn-body-lock');
            $dialogBody.html('');
            showDialogBusy(true);

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_097_ExpectedGRNWidget/GetPurchaseOrderLines',
                type: 'GET',
                cache: false,
                data: { poId: po.poId },
                success: function (res) {
                    var data = parseResponse(res);
                    showDialogBusy(false);
                    if (data.error) {
                        VIS.ADialog.error("", false, data.error, "");
                        return;
                    }
                    currentLines = data.rows || [];
                    rcvPageNo = 1;
                    rcvPageSize = RCV_PAGE_MAX;
                    lineEntry = {};
                    lineAttr = {};
                    for (var li = 0; li < currentLines.length; li++) {
                        lineEntry[currentLines[li].poLineId] = toInputValue(currentLines[li].defaultReceivedQty);
                    }
                    renderLineEntry();
                },
                error: function () {
                    showDialogBusy(false);
                    renderLineEntry();
                }
            });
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
        function linePagerHtml(pageNo, totalPages, totalRows, pageSize) {
            if (totalPages <= 1) { return ''; }
            var chevL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
            var chevR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
            var from = (pageNo - 1) * pageSize + 1;
            var to = Math.min(pageNo * pageSize, totalRows);
            return '<div class="vas-egrn-foot">' +
                '<span class="vas-egrn-foot-info">' + escapeHtml(VIS.Msg.getMsg("VAS_Showing") + ' ' + from + '-' + to + ' ' + VIS.Msg.getMsg("VAS_Of") + ' ' + totalRows) + '</span>' +
                '<div class="vas-egrn-pager">' +
                '<button type="button" class="vas-egrn-pgbtn vas-egrn-rcv-prev"' + (pageNo <= 1 ? ' disabled' : '') + '>' + chevL + '</button>' +
                '<span class="vas-egrn-pgtext">' + escapeHtml(pageNo + VIS.Msg.getMsg("VAS_Of") + totalPages) + '</span>' +
                '<button type="button" class="vas-egrn-pgbtn vas-egrn-rcv-next"' + (pageNo >= totalPages ? ' disabled' : '') + '>' + chevR + '</button>' +
                '</div>' +
                '</div>';
        }

        function renderLineEntry() {
            if (!currentPO) { return; }

            if (currentLines.length === 0) {
                $dialogBody.html('<div class="vas-egrn-empty">' + escapeHtml(lbl("VAS_097_NoDataAvailable", "No data available")) + '</div>');
                return;
            }

            /* Correction 2026-07-18: the document field is labelled "Purchase
               Order" (core message key), not "Expected GRN". */
            var fields =
                '<div class="vas-egrn-form-grid">' +
                fieldHtml(lbl("Vendor", "Vendor"), currentPO.supplier) +
                fieldHtml(lbl("VAS_VendorLocation", "Address"), currentPO.addressLine) +
                '</div>';

            /* Show at most rcvPageSize rows per page; further lines are paged,
               never scrolled (fitModalLines keeps the page size in step with
               the space available). Typed quantities persist in lineEntry. */
            var totalPages = Math.max(1, Math.ceil(currentLines.length / rcvPageSize));
            if (rcvPageNo > totalPages) { rcvPageNo = totalPages; }
            if (rcvPageNo < 1) { rcvPageNo = 1; }
            var start = (rcvPageNo - 1) * rcvPageSize;
            var end = Math.min(start + rcvPageSize, currentLines.length);

            /* QA sheet GRN #21/#22 (2026-09-15): the Attribute column is shown only when at least one
               line of the PO has a real attribute (dash-only instance descriptions do not count), and
               PO Qty / Received sit right after the item so the UOM column has room for full unit
               names. Order: Item | Attribute | PO Qty | Received | UOM (QA sheet GRN #180: attribute beside the
               product). The layout classes are
               Expected-GRN-only - Pending GRN shares the base .vas-egrn-rcv-line grid. */
            /* 29-Oct 4.12 (replaces QA sheet GRN #21's "hide when any line has none"): with several
               product lines the column is shown when ANY line has an attribute value, and every line
               shows its own product's values (a line without one shows "-").
               VAS163 2026-12-28: also when a line's product has an attribute set, so one can be picked. */
            var showAttr = attrHelper().needsColumn(currentLines);
            var layoutCls = ' vas-egrn-qtyfirst' + (showAttr ? '' : ' vas-egrn-noattr');

            var rows = '';
            for (var i = start; i < end; i++) {
                var line = currentLines[i];
                var qtyValue = lineEntry[line.poLineId] != null ? lineEntry[line.poLineId] : toInputValue(line.defaultReceivedQty);
                rows +=
                    '<div class="vas-egrn-rcv-line' + layoutCls + '" data-lineid="' + escapeHtml(line.poLineId) + '" data-openqty="' + escapeHtml(line.openQty) + '">' +
                    '<label class="vas-egrn-rcv-name vas-egrn-rcv-sel" title="' + escapeHtml(line.itemName) + '">' +
                    '<input type="checkbox" class="vas-egrn-rcv-chk"' + (selectedLines[line.poLineId] ? ' checked' : '') + '/>' +
                    '<span>' + escapeHtml(line.itemName) + '</span></label>' +
                    (showAttr ? attrHelper().cellHtml(line, lineAttr[line.poLineId]) : '') +
                    '<div class="vas-egrn-rcv-po">' + escapeHtml(Number(line.poQty || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: Math.max(0, Number(line.uomPrecision || 0)) })) + '</div>' +
                    '<input class="vas-egrn-rcv-in" type="text" inputmode="decimal" autocomplete="off" data-precision="' + escapeHtml(line.uomPrecision) + '" value="' + escapeHtml(qtyValue) + '" aria-label="' + escapeHtml(lbl("VAS_Received", "Received")) + '"/>' +
                    '<div class="vas-egrn-rcv-uom" title="' + escapeHtml(line.uom) + '">' + escapeHtml(line.uom) + '</div>' +
                    '</div>';
            }

            $dialogBody.html(
                fields +
                '<div class="vas-egrn-note">' + fileIcon() + '<span>' + escapeHtml(lbl("VAS_093_SelectLinesThenGRN", "Select the order lines to receive, then create the GRN.")) + '</span></div>' +
                '<div class="vas-egrn-rcv-line' + layoutCls + ' vas-egrn-rcv-head">' +
                '<div>' + escapeHtml(lbl("VAS_097_Item", "Item")) + '</div>' +
                (showAttr ? '<div>' + escapeHtml(lbl("VAS_Attribute", "Attribute")) + '</div>' : '') +
                '<div>' + escapeHtml(lbl("VAS_097_POQty", "PO Qty")) + '</div>' +
                '<div>' + escapeHtml(lbl("VAS_Received", "Received")) + '</div>' +
                '<div>' + escapeHtml(lbl("VAS_Uom", "UOM")) + '</div>' +
                '</div>' +
                '<div class="vas-egrn-rcv-viewport"><div class="vas-egrn-lines">' + rows + '</div></div>' +
                linePagerHtml(rcvPageNo, totalPages, currentLines.length, rcvPageSize) +
                '<div class="vas-egrn-error vas-egrn-hidden"></div>' +
                '<div class="vas-egrn-action"><button type="button" class="vas-egrn-create-btn" disabled>' + checkIcon() + '<span>' + escapeHtml(lbl("VAS_097_CreateGRN", "Create GRN")) + '</span></button></div>'
            );

            validateLines();
            window.setTimeout(fitModalLines, 0);
        }

        /* The modal never scrolls: the line rows live in a clipped viewport
           and rcvPageSize is recomputed to the largest row count that fits
           the space the modal can give it before hitting its height cap -
           zooming in or shrinking the window pages the rows instead of
           showing a scrollbar (reference design behaviour). */
        function fitModalLines() {
            if (!$dialog || $dialog.hasClass('vas-egrn-hidden') || currentLines.length === 0) { return; }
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
            var fit = Math.max(1, Math.min(RCV_PAGE_MAX, Math.floor(($vp[0].clientHeight + slack) / rowHeight)));

            if (fit !== rcvPageSize) {
                var firstIndex = (rcvPageNo - 1) * rcvPageSize;
                rcvPageSize = fit;
                rcvPageNo = Math.floor(firstIndex / rcvPageSize) + 1;
                renderLineEntry();
                return;
            }

            /* Widget-development-rules #15: the viewport must not resize
               with the number of lines on the CURRENT page. renderLineEntry
               rebuilds $dialogBody's innerHTML on every call (wiping any
               inline style on $vp), so this has to be reapplied on every
               settled render, not just when rcvPageSize changes above. */
            $vp.css('min-height', Math.ceil(rowHeight * rcvPageSize) + 'px');
        }

        /* Reads every line from lineEntry state (covers ALL pages, not just the
           visible one), so paging never drops a typed quantity. */
        function collectLines() {
            var lines = [];
            var invalid = false;
            var message = "";

            for (var i = 0; i < currentLines.length; i++) {
                var line = currentLines[i];
                var lineId = Number(line.poLineId);
                if (!selectedLines[lineId]) { continue; }
                var openQty = Number(line.openQty || 0);
                var raw = lineEntry[lineId] != null ? lineEntry[lineId] : toInputValue(line.defaultReceivedQty);
                var qty = Number(raw);

                if (!isFinite(qty) || qty < 0) {
                    invalid = true;
                    message = lbl("VAS_097_NegativeReceivedQty", "Received quantity cannot be negative.");
                    break;
                }
                if (exceedsUomPrecision(raw, line.uomPrecision)) {
                    invalid = true;
                    message = uomPrecisionMessage(line);
                    break;
                }
                if (qty > openQty) {
                    invalid = true;
                    message = lbl("VAS_097_ReceivedQtyTooHigh", "Received quantity cannot be greater than ordered quantity.");
                    break;
                }
                if (qty > 0) {
                    if (attrHelper().isMissing(line, lineAttr[lineId])) {
                        invalid = true;
                        message = attrHelper().missingMessage(line);
                        break;
                    }
                    lines.push({
                        poLineId: lineId,
                        receivedQty: qty,
                        attributeSetInstanceId: attrHelper().chosenId(line, lineAttr[lineId])
                    });
                }
            }

            return { lines: lines, invalid: invalid, message: message };
        }

        function validateLines() {
            var result = collectLines();
            var $error = $dialogBody.find('.vas-egrn-error');
            var $button = $dialogBody.find('.vas-egrn-create-btn');

            /* Flag invalid rows visible on the current page. */
            $dialogBody.find('.vas-egrn-rcv-line[data-lineid]').each(function () {
                var $row = $(this);
                var openQty = Number($row.data('openqty') || 0);
                var rawValue = $row.find('.vas-egrn-rcv-in').val();
                var qty = Number(rawValue || 0);
                var lineId = Number($row.data('lineid') || 0);
                if (!selectedLines[lineId]) { $row.removeClass('invalid'); return; }
                var precision = null;
                for (var li = 0; li < currentLines.length; li++) {
                    if (Number(currentLines[li].poLineId) === lineId) { precision = currentLines[li].uomPrecision; break; }
                }
                $row.toggleClass('invalid', !isFinite(qty) || qty < 0 || qty > openQty || exceedsUomPrecision(rawValue, precision));
            });

            if (result.invalid) {
                $error.text(result.message).removeClass('vas-egrn-hidden');
                $button.prop('disabled', true);
                return false;
            }

            if (selectedCount() === 0) {
                /* QA sheet GRN #101: Create GRN stays disabled until at least one row is ticked. */
                $error.addClass('vas-egrn-hidden').empty();
                $button.prop('disabled', true);
                return false;
            }

            if (result.lines.length === 0) {
                $error.text(lbl("VAS_097_ReceivedQtyRequired", "Enter received quantity for at least one line.")).removeClass('vas-egrn-hidden');
                $button.prop('disabled', true);
                return false;
            }

            $error.addClass('vas-egrn-hidden').empty();
            $button.prop('disabled', false);
            return true;
        }

        function createGRN() {
            if (!currentPO || !validateLines()) { return; }

            var result = collectLines();
            var $button = $dialogBody.find('.vas-egrn-create-btn');

            $button.prop('disabled', true);
            showDialogBusy(true);

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_097_ExpectedGRNWidget/CreateGRN',
                type: 'POST',
                data: {
                    poId: currentPO.poId,
                    linesJson: JSON.stringify(result.lines)
                },
                success: function (res) {
                    var data = parseResponse(res);
                    showDialogBusy(false);
                    if (data.error || data.success === false) {
                        VIS.ADialog.error("", false, data.message || data.error || lbl("VAS_097_GRNCouldNotBeCreated", "GRN could not be created."), "");
                        $button.prop('disabled', false);
                        return;
                    }

                    closeDialog();
                    $self.refreshWidget();
                    $(document).trigger('VAS_GRNCreated', [data]);

                    /* QA sheet GRN #24: confirm the creation with the generated GRN document number. */
                    var confirmText = lbl("VAS_GRNCreatedWithDocNo", "GRN created successfully with Document No.:") + ' ' + (data.grnNo || '');
                    if (VIS.ADialog && VIS.ADialog.info) {
                        VIS.ADialog.info("", "", confirmText);
                    }
                },
                error: function () {
                    showDialogBusy(false);
                    VIS.ADialog.error("", false, lbl("VAS_097_GRNCouldNotBeCreated", "GRN could not be created."), "");
                    $button.prop('disabled', false);
                }
            });
        }

        function closeDialog() {
            if (!$dialog) { return; }
            currentPO = null;
            currentLines = [];
            selectedLines = {};
            rcvPageNo = 1;
            rcvPageSize = RCV_PAGE_MAX;
            $dialog.addClass('vas-egrn-hidden');
            $('body').removeClass('vas-egrn-body-lock');
        }

        this.refreshWidget = function () {
            pageNo = 1;
            totalPages = 0;
            loadExpected(1);
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            $('body').removeClass('vas-egrn-body-lock');
            if (rowResizeObserver) { rowResizeObserver.disconnect(); rowResizeObserver = null; }
            if (modalResizeObserver) { modalResizeObserver.disconnect(); modalResizeObserver = null; }
            if (modalFitRaf) { window.cancelAnimationFrame(modalFitRaf); modalFitRaf = null; }
            if ($dialog) { $dialog.remove(); $dialog = null; }
            $root.remove();
        };
    };

    VAS.VAS_097_ExpectedGRNWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_097_ExpectedGRNWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_097_ExpectedGRNWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.widgetInfo = frame.widgetInfo;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
        var ssef = this;
        window.setTimeout(function () {
            ssef.refreshWidget();
        }, 50);
    };

    VAS.VAS_097_ExpectedGRNWidget.prototype.widgetSizeChange = function (widget) {
        this.widgetInfo = widget;
    };

    VAS.VAS_097_ExpectedGRNWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_097_ExpectedGRNWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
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
