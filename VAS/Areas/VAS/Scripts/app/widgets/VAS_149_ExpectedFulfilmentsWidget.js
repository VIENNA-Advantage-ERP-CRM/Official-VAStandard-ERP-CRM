/**
 * Expected Fulfilments Widget (Delivery Order dashboard)
 * Widget number 149.
 * Widget size: 3 columns x 2 rows.
 * Lists upcoming open sales-order fulfilments (promised date today or later) as a
 * paged document list; clicking a row opens the "Generate Delivery Order"
 * modal that converts the fulfilment into a DRAFT customer Delivery Order
 * (M_InOut + M_InOutLine). The widget never releases the document. Lists are
 * paged - never an inner scrollbar. Plain DOM/jQuery at the framework
 * boundary only.
 * Backend - VAS_149_ExpectedFulfilmentsWidget/{GetFulfilments, GetModalData,
 *           GetWarehouseData, GetLocatorOnHand, CreateDeliveryOrder}
 * VAS163 2026-11-30: Issues-30Nov Sr 86-106 - column headings, attribute column, shipper, numeric limits,
 *           quantities in the line UOM, availability in the product UOM, success message instead of the
 *           confirmation view, instruction line removed.
 * VAS163 2026-12-01: data-msgkey on every element showing a message (coding standard).
 * Summary Message Table
 *  #  | Current Text                                  | Message Key
 * ----+-----------------------------------------------+---------------------------
 *  1  | Expected Fulfilments                             | VAS_149_EXF_Title
 *  2  | Fulfilments                                   | VAS_149_EXF_CountLabel
 *  3  | No expected fulfilments                         | VAS_149_EXF_Empty
 *  4  | Showing                                       | VAS_149_EXF_Showing
 *  5  | of                                            | VAS_149_EXF_Of
 *  6  | lines                                         | VAS_149_EXF_Lines
 *  7  | New DO . Draft                                | VAS_149_EXF_NewDoDraft
 *  8  | Document Type                                 | VAS_149_EXF_DocType
 *  9  | Priority                                      | VAS_149_EXF_Priority
 * 10  | Warehouse                                     | VAS_149_EXF_Warehouse
 * 12  | Available                                     | VAS_149_EXF_Available
 * 13  | Short                                         | VAS_149_EXF_Short
 * 14  | Shipment                                      | VAS_149_EXF_Shipment
 * 15  | Shipping Method                               | VAS_149_EXF_ShippingMethod
 * 16  | Freight Category                              | VAS_149_EXF_FreightCategory
 * 17  | No. of Packages                               | VAS_149_EXF_Packages
 * 18  | Gross Weight (kg)                             | VAS_149_EXF_GrossWeight
 * 19  | Tare Weight (kg)                              | VAS_149_EXF_TareWeight
 * 20  | of {t} lines selected                         | VAS_149_EXF_SelSummary
 * 21  | qty                                           | VAS_149_EXF_Qty
 * 22  | DO will be created in Draft                   | VAS_149_EXF_WillBeDraft
 * 23  | Generate Delivery Order                       | VAS_149_EXF_Generate
 * 26  | Delivery Order could not be created.          | VAS_149_EXF_CreateFailed
 * 27  | Close                                         | VAS_149_EXF_Close
 * 36  | Locator                                       | VAS_149_EXF_Locator
 * 38  | Data unavailable                              | VAS_149_EXF_DataUnavailable
 * 39  | Include (prefix, product name appended)       | VAS_149_EXF_Include
 * 40  | Locator for (prefix, product name appended)   | VAS_149_EXF_LocatorFor
 * 41  | Quantity for (prefix, product name appended)  | VAS_149_EXF_QuantityFor
 * 42  | Shipper                                       | VAS_149_EXF_Shipper            (VAS163 2026-11-30 new)
 * 43  | Product                                       | VAS_149_EXF_Product            (VAS163 2026-11-30 new)
 * 44  | Attribute                                     | VAS_149_EXF_Attribute          (VAS163 2026-11-30 new)
 * 45  | Remaining Quantity                            | VAS_149_EXF_RemainingQty       (VAS163 2026-11-30 new)
 * 46  | UOM                                           | VAS_149_EXF_UOM                (VAS163 2026-11-30 new)
 * 47  | Entered Quantity should not be more than Ordered Quantity | VAS_149_EXF_QtyExceeds (VAS163 2026-11-30 new)
 * 48  | Delivery Order is created successfully with document number: | VAS_149_EXF_CreatedMsg (VAS163 2026-11-30 new)
 * 49  | Select the Shipper for shipping method Shipper. | VAS_149_EXF_ShipperRequired  (VAS163 2026-11-30 new)
 * 50  | On hand                                       | VAS_149_EXF_OnHand             (VAS163 2026-11-30 new)
 * Removed 2026-11-30: VAS_149_EXF_Instruction (Sr 98) and the confirmation view keys (Sr 103).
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

    VAS.VAS_149_ExpectedFulfilmentsWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas-exf-root">');
        var $dialog;

        // widget list state
        var pageNo = 1;
        var pageSize = 3;   // VAS163 2026-11-11: Row 8 3 records per page so each record's details are fully visible (CSS grid reserves 3 tracks)
        var totalPages = 0;
        var totalRecords = 0;
        var fulfilments = [];
        var loading = false;

        // modal state
        var modalOrderId = 0;
        var modalHeader = null;
        var modalData = null;          // dropdowns
        var lineState = {};            // keyed by orderLineId
        var lineOrder = [];            // ordered orderLineIds
        var linePage = 1;
        var linePageSize = 5;
        var selectedWarehouseId = 0;

        // Text fields of the shipment block: at most 10 characters, digits only (weights: one decimal point).
        var NUMERIC_MAX_LENGTH = 10;

        function lbl(key, fallback) {
            var text = VIS.Msg.getMsg(key);
            if (!text || text === key || text === '[' + key + ']') { return fallback || key; }
            return text;
        }

        function escapeHtml(value) {
            return String(value == null ? "" : value)
                .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
        }

        function parseResponse(res) {
            var data = res;
            try {
                if (typeof data === 'string') { data = JSON.parse(data); }
                if (typeof data === 'string') { data = JSON.parse(data); }
            } catch (e) { return null; }
            return data || {};
        }

        // VAS163 2026-11-10: browser locale (6-Nov retest2).
        function formatQty(value, decimals) {
            var max = (decimals == null) ? 2 : decimals;
            return Number(value || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: max });
        }

        function formatDate(iso) {
            if (!iso) { return ''; }
            var d = new Date(iso + 'T00:00:00');
            return isNaN(d.getTime()) ? iso : d.toLocaleDateString(window.navigator.language);
        }

        /* UOM precision (C_UOM.StdPrecision) of a line: 0 -> whole numbers only,
           2 -> up to two decimals (e.g. 1.25). */
        function uomPrecisionOf(line) {
            var p = Number(line && line.uomPrecision);
            return (isFinite(p) && p >= 0) ? Math.floor(p) : 0;
        }

        /* Truncates a quantity to the given number of decimals. */
        function truncateToPrecision(value, precision) {
            var n = Number(value);
            if (!isFinite(n)) { return 0; }
            var factor = Math.pow(10, precision);
            return Math.floor(n * factor + 1e-9) / factor;
        }

        /* Number of decimals typed in a raw input value. */
        function decimalsIn(raw) {
            var text = String(raw == null ? '' : raw);
            var dot = text.indexOf('.');
            return dot < 0 ? 0 : text.length - dot - 1;
        }

        var currency = {};

        // VAS163 2026-11-12: the fulfilment value in the ORDER's currency (currencyIso /
        // currencySymbol / currencyPrecision per row from the server; session currency as
        // fallback) through the shared helper. VAS163 2026-11-30: Sr 93 the server sends it without tax.
        function formatMoney(value, row) {
            var hasRow = !!(row && row.currencyIso);
            var iso = hasRow ? row.currencyIso : (currency.iso || '');
            var prec = hasRow ? row.currencyPrecision : currency.precision;
            var sym = hasRow ? row.currencySymbol : currency.symbol;
            return VAS.formatAmountByBrowser(Number(value || 0), iso, prec, { symbol: sym || '' });
        }

        // VAS163 2026-11-12: counts in the browser culture.
        function formatCount(value) {
            return (Number(value) || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 0 });
        }

        /* VAS163 2026-11-30: Sr 96 readable attribute set instance ("Size: 2, Lot No: AU180") from the server parts;
           the raw ASI description only when the server sent no parts; empty when the line has no attribute. */
        function attributeText(line) {
            var parts = line && line.attributeParts ? line.attributeParts : [];
            var list = [];
            // VAS163 2026-12-02: Sr 113 values only, joined with '_' like the ASI description ("2_AU180"), no
            // attribute names; the raw description without its '@' lot markers when no parts were sent.
            for (var i = 0; i < parts.length; i++) {
                var value = parts[i].isDate ? formatDate(parts[i].value) : parts[i].value;
                if (!value) { continue; }
                list.push(value);
            }
            if (list.length) { return list.join('_'); }
            var raw = String((line && line.asiDescription) || '').replace(/@/g, '').trim();
            return /^[-_\s]*$/.test(raw) ? '' : raw;
        }

        /* ================= WIDGET (3x2 list) ================= */

        this.Initalize = function () {
            buildWidget();
            loadFulfilments(1);
        };

        function buildWidget() {
            $root.html(
                '<div class="vas-exf-card vas-widget-bg">' +
                '<div class="vas-exf-head">' +
                '<span class="vas-exf-ico">' + planeIcon() + '</span>' +
                '<span class="vas-exf-title" data-msgkey="VAS_149_EXF_Title">' + escapeHtml(lbl('VAS_149_EXF_Title', 'Expected Fulfilments')) + '</span>' +
                '<span class="vas-exf-spacer"></span>' +
                '<span class="vas-exf-pill"></span>' +
                '</div>' +
                '<div class="vas-exf-body"></div>' +
                '<div class="vas-exf-foot"></div>' +
                '</div>'
            );
        }

        function loadFulfilments(target) {
            loading = true;
            pageNo = target || 1;
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_149_ExpectedFulfilmentsWidget/GetFulfilments',
                type: 'GET',
                data: { pageNo: pageNo, pageSize: pageSize },
                success: function (res) {
                    var data = parseResponse(res);
                    if (!data || data.error) { renderError(); return; }
                    fulfilments = data.rows || [];
                    totalPages = Number(data.totalPages || 0);
                    totalRecords = Number(data.totalRecords || 0);
                    currency = data.currency || {};
                    if (!fulfilments.length && pageNo > 1 && totalRecords > 0) { loadFulfilments(Math.max(1, totalPages)); return; }
                    renderList();
                },
                error: function () { renderError(); },
                complete: function () { loading = false; }
            });
        }

        function renderError() {
            $root.find('.vas-exf-pill').text('').removeAttr('data-msgkey');
            $root.find('.vas-exf-body').html('<div class="vas-exf-empty" data-msgkey="VAS_149_EXF_DataUnavailable">' + escapeHtml(lbl('VAS_149_EXF_DataUnavailable', 'Data unavailable')) + '</div>');
            $root.find('.vas-exf-foot').html('');
        }

        function renderList() {
            $root.find('.vas-exf-pill').text(lbl('VAS_149_EXF_CountLabel', 'Fulfilments') + ' ' + formatCount(totalRecords)).attr('data-msgkey', 'VAS_149_EXF_CountLabel');

            var $body = $root.find('.vas-exf-body');
            if (!fulfilments.length) {
                $body.html('<div class="vas-exf-empty" data-msgkey="VAS_149_EXF_Empty">' + escapeHtml(lbl('VAS_149_EXF_Empty', 'No expected fulfilments')) + '</div>');
                $root.find('.vas-exf-foot').html('');
                return;
            }

            var rows = '';
            for (var i = 0; i < fulfilments.length; i++) {
                var f = fulfilments[i];
                var value = formatMoney(f.fulfilmentValue, f);
                // VAS163 2026-11-30: Sr 89 - customer, warehouse and ship-to address wrap in full (CSS), with hover text
                rows +=
                    '<button type="button" class="vas-exf-row" data-id="' + escapeHtml(f.fulfilmentId) + '">' +
                    '<span class="vas-exf-fi">' + fileIcon() + '</span>' +
                    '<span class="vas-exf-main">' +
                    '<span class="vas-exf-r1">' +
                    '<span class="vas-exf-no" title="' + escapeHtml(f.fulfilmentNo) + '">' + escapeHtml(f.fulfilmentNo) + '</span>' +
                    '<span class="vas-exf-cust" title="' + escapeHtml(f.customerName) + '">' + escapeHtml(f.customerName) + '</span>' +
                    '<span class="vas-exf-val" title="' + escapeHtml(value) + '">' + escapeHtml(value) + '</span>' +
                    '</span>' +
                    '<span class="vas-exf-r2">' +
                    '<span class="vas-exf-wh" title="' + escapeHtml(f.warehouseName || '') + '">' + escapeHtml(f.warehouseName || '-') + '</span>' +
                    '<span class="vas-exf-addr" title="' + escapeHtml(f.shipToAddress || '') + '">' + escapeHtml(f.shipToAddress || '-') + '</span>' +
                    '<span class="vas-exf-lc" data-msgkey="VAS_149_EXF_Lines">' + escapeHtml(formatCount(f.lineCount)) + ' ' + escapeHtml(lbl('VAS_149_EXF_Lines', 'lines')) + '</span>' +
                    '</span>' +
                    '</span>' +
                    '</button>';
            }
            $body.html(rows);

            var first = totalRecords === 0 ? 0 : ((pageNo - 1) * pageSize) + 1;
            var last = Math.min(pageNo * pageSize, totalRecords);
            $root.find('.vas-exf-foot').html(
                '<span class="vas-exf-help" data-msgkey="VAS_149_EXF_Showing, VAS_149_EXF_Of">' + escapeHtml(lbl('VAS_149_EXF_Showing', 'Showing')) + ' ' + formatCount(first) + '–' + formatCount(last) + ' ' + escapeHtml(lbl('VAS_149_EXF_Of', 'of')) + ' ' + formatCount(totalRecords) + '</span>' +
                pagerHtml('vas-exf-prev', 'vas-exf-next', pageNo, totalPages)
            );
        }

        /* ================= MODAL ================= */

        function openModal(orderId) {
            modalOrderId = orderId;
            lineState = {}; lineOrder = []; linePage = 1;
            ensureDialog();
            $dialog.removeClass('vas-exf-hidden');
            $('body').addClass('vas-exf-body-lock');
            showModalBusy(true);
            setModalContent('<div class="vas-exf-mbody"></div>');

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_149_ExpectedFulfilmentsWidget/GetModalData',
                type: 'GET',
                data: { orderId: orderId },
                success: function (res) {
                    var data = parseResponse(res);
                    if (!data || data.error) { VIS.ADialog.error("", false, (data && data.error) || lbl('VAS_149_EXF_DataUnavailable', 'Data unavailable'), ""); closeDialog(); return; }
                    modalHeader = data.header;
                    modalData = data;
                    selectedWarehouseId = Number(data.header.defaultWarehouseId || 0);
                    ingestLines(data.lines);
                    renderModal();
                },
                error: function () { VIS.ADialog.error("", false, lbl('VAS_149_EXF_DataUnavailable', 'Data unavailable'), ""); closeDialog(); },
                complete: function () { showModalBusy(false); }
            });
        }

        /* VAS163 2026-11-30: Sr 100 requiredQty / qty in the line UOM; Sr 102 toBase converts them to the product UOM
           of the on-hand quantity; Sr 106 non-item / charge lines (isItem false) have no stock check. */
        function ingestLines(lines) {
            lineOrder = [];
            var kept = {};
            for (var i = 0; i < (lines || []).length; i++) {
                var ln = lines[i];
                var id = ln.orderLineId;
                lineOrder.push(id);
                var prev = lineState[id];
                var precision = uomPrecisionOf(ln);
                var required = truncateToPrecision(Number(ln.requiredQty || 0), precision);
                kept[id] = {
                    orderLineId: id,
                    productId: ln.productId,
                    productName: ln.productName,
                    isItem: ln.isItem !== false,
                    attribute: attributeText(ln),
                    uomName: ln.uomName || 'Each',
                    uomPrecision: precision,
                    baseUomName: ln.baseUomName || ln.uomName || '',
                    baseUomPrecision: Number(ln.baseUomPrecision || 0),
                    toBase: Number(ln.toBase) > 0 ? Number(ln.toBase) : 1,
                    requiredQty: required,
                    onHandQty: Number(ln.onHandQty || 0),
                    locatorId: Number(ln.defaultLocatorId || 0),
                    // preserve a user-typed qty across warehouse switches when possible
                    qty: prev && prev.qtyTouched ? Math.min(prev.qty, required) : required,
                    qtyTouched: prev ? prev.qtyTouched : false
                };
                kept[id].checked = isAvailable(kept[id]);
            }
            lineState = kept;
        }

        /* Sr 102: stock check in the product (base) UOM - the entered quantity converted with toBase. */
        function baseQtyOf(line) { return Number(line.qty || 0) * Number(line.toBase || 1); }
        function isAvailable(line) {
            if (!line.isItem) { return true; }
            var qty = baseQtyOf(line);
            return qty > 0 && Number(line.onHandQty || 0) + 1e-9 >= qty;
        }

        function ensureDialog() {
            if ($dialog) { return; }
            $dialog = $(
                '<div class="vas-exf-dialog vas-exf-hidden" role="dialog" aria-modal="true">' +
                '<div class="vas-exf-scrim"></div>' +
                '<div class="vas-exf-modal">' +
                '<div class="vas-exf-mtitle">' +
                '<div class="vas-exf-mtitle-l"><h3 class="vas-exf-mt-text"></h3><span class="vas-exf-mt-pill"></span></div>' +
                '<button type="button" class="vas-exf-mclose" data-msgkey="VAS_149_EXF_Close" aria-label="' + escapeHtml(lbl('VAS_149_EXF_Close', 'Close')) + '">' + closeIcon() + '</button>' +
                '</div>' +
                '<div class="vas-exf-mcontent"></div>' +
                '<div class="vas-exf-mbusy vas-exf-hidden"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>' +
                '</div>' +
                '</div>'
            );
            $dialog.find('.vas-exf-mclose').on('click', closeDialog);

            var $c = $dialog.find('.vas-exf-mcontent');
            $c.on('change', '.vas-exf-f-wh', onWarehouseChange);
            $c.on('change', '.vas-exf-f-ship', onShippingMethodChange);
            $c.on('change', '.vas-exf-f-frt', function () { fillShippers(); });
            $c.on('input', '.vas-exf-f-num', onNumericInput);
            $c.on('click', '.vas-exf-chk', function () { onToggleLine(Number($(this).data('id'))); });
            $c.on('change', '.vas-exf-loc', function () { onLocatorChange(Number($(this).data('id')), Number($(this).val())); });
            $c.on('keydown', '.vas-exf-qty', onQtyKeyDown);
            $c.on('input', '.vas-exf-qty', function () { onQtyChange(Number($(this).data('id')), $(this).val(), this); });
            $c.on('paste', '.vas-exf-qty', onQtyPaste);
            $c.on('change', '.vas-exf-qty', onQtyCommit);
            $c.on('click', '.vas-exf-lprev', function () { if (linePage > 1) { linePage--; renderLineList(); } });
            $c.on('click', '.vas-exf-lnext', function () { if (linePage < lineTotalPages()) { linePage++; renderLineList(); } });
            $c.on('click', '.vas-exf-gen', onGenerate);

            $('body').append($dialog);
        }

        function setModalContent(html) { $dialog.find('.vas-exf-mcontent').html(html); }
        function showModalBusy(show) { if ($dialog) { $dialog.find('.vas-exf-mbusy').toggleClass('vas-exf-hidden', !show); } }

        function closeDialog() {
            if (!$dialog) { return; }
            $dialog.addClass('vas-exf-hidden');
            $('body').removeClass('vas-exf-body-lock');
        }

        function optionList(items, idKey, nameKey, selectedVal) {
            var out = '';
            for (var i = 0; i < (items || []).length; i++) {
                var v = items[i][idKey];
                var sel = (String(v) === String(selectedVal)) ? ' selected' : '';
                out += '<option value="' + escapeHtml(v) + '"' + sel + '>' + escapeHtml(items[i][nameKey]) + '</option>';
            }
            return out;
        }

        function renderModal() {
            $dialog.find('.vas-exf-mt-text').text((modalHeader.fulfilmentNo || '') + ' - ' + (modalHeader.customerName || ''))
                .attr('title', (modalHeader.fulfilmentNo || '') + ' - ' + (modalHeader.customerName || ''));
            $dialog.find('.vas-exf-mt-pill').text(lbl('VAS_149_EXF_NewDoDraft', 'New DO · Draft')).attr('data-msgkey', 'VAS_149_EXF_NewDoDraft');

            var defaultPriority = modalHeader.defaultPriorityRule || '5';
            var header =
                '<div class="vas-exf-optrow">' +
                field3('VAS_149_EXF_DocType', 'Document Type', '<select class="vas-exf-f vas-exf-f-doc">' + optionList(modalData.docTypes, 'id', 'name', '') + '</select>') +
                field3('VAS_149_EXF_Priority', 'Priority', '<select class="vas-exf-f vas-exf-f-pri">' + optionList(modalData.priorities, 'value', 'name', defaultPriority) + '</select>') +
                field3('VAS_149_EXF_Warehouse', 'Warehouse', '<select class="vas-exf-f vas-exf-f-wh">' + optionList(modalData.warehouses, 'id', 'name', selectedWarehouseId) + '</select>') +
                '</div>';

            // VAS163 2026-11-30: Sr 98 - the instruction line under the header fields is removed.
            // VAS163 2026-11-30: Sr 97 - column headings above the lines, on the same grid as the line rows.
            var lineHead =
                '<div class="vas-exf-lhead">' +
                '<span></span>' +
                '<span data-msgkey="VAS_149_EXF_Product">' + escapeHtml(lbl('VAS_149_EXF_Product', 'Product')) + '</span>' +
                '<span data-msgkey="VAS_149_EXF_Attribute">' + escapeHtml(lbl('VAS_149_EXF_Attribute', 'Attribute')) + '</span>' +
                '<span data-msgkey="VAS_149_EXF_Locator">' + escapeHtml(lbl('VAS_149_EXF_Locator', 'Locator')) + '</span>' +
                '<span class="r" data-msgkey="VAS_149_EXF_RemainingQty">' + escapeHtml(lbl('VAS_149_EXF_RemainingQty', 'Remaining Quantity')) + '</span>' +
                '<span data-msgkey="VAS_149_EXF_UOM">' + escapeHtml(lbl('VAS_149_EXF_UOM', 'UOM')) + '</span>' +
                '</div>';

            // VAS163 2026-11-30: Sr 90 - Shipper (enabled only for shipping method Shipper); Sr 91 / 92 - packages and
            // weights are text boxes of at most 10 characters that accept digits only (weights: one decimal point).
            var shipment =
                '<div class="vas-exf-shhead" data-msgkey="VAS_149_EXF_Shipment">' + escapeHtml(lbl('VAS_149_EXF_Shipment', 'Shipment')) + '</div>' +
                '<div class="vas-exf-shiprow">' +
                field3('VAS_149_EXF_ShippingMethod', 'Shipping Method', '<select class="vas-exf-f vas-exf-f-ship">' + optionList(modalData.shippingMethods, 'value', 'name', 'D') + '</select>') +
                field3('VAS_149_EXF_FreightCategory', 'Freight Category', '<select class="vas-exf-f vas-exf-f-frt"><option value="0"></option>' + optionList(modalData.freightCategories, 'id', 'name', '') + '</select>') +
                field3('VAS_149_EXF_Shipper', 'Shipper', '<select class="vas-exf-f vas-exf-f-shp" disabled><option value="0"></option></select>') +
                field3('VAS_149_EXF_Packages', 'No. of Packages', '<input type="text" inputmode="numeric" maxlength="' + NUMERIC_MAX_LENGTH + '" data-decimals="0" class="vas-exf-f vas-exf-f-num vas-exf-f-pkg" placeholder="0" autocomplete="off" />') +
                field3('VAS_149_EXF_GrossWeight', 'Gross Weight (kg)', '<input type="text" inputmode="decimal" maxlength="' + NUMERIC_MAX_LENGTH + '" data-decimals="1" class="vas-exf-f vas-exf-f-num vas-exf-f-gw" placeholder="0.00" autocomplete="off" />') +
                field3('VAS_149_EXF_TareWeight', 'Tare Weight (kg)', '<input type="text" inputmode="decimal" maxlength="' + NUMERIC_MAX_LENGTH + '" data-decimals="1" class="vas-exf-f vas-exf-f-num vas-exf-f-tw" placeholder="0.00" autocomplete="off" />') +
                '</div>';

            setModalContent(
                '<div class="vas-exf-mbody">' +
                header +
                lineHead +
                '<div class="vas-exf-lines"></div>' +
                '<div class="vas-exf-linepager"></div>' +
                shipment +
                '</div>' +
                '<div class="vas-exf-mfoot">' +
                '<div class="vas-exf-sum"></div>' +
                '<button type="button" class="vas-exf-gen">' + sendIcon() + '<span data-msgkey="VAS_149_EXF_Generate">' + escapeHtml(lbl('VAS_149_EXF_Generate', 'Generate Delivery Order')) + '</span></button>' +
                '</div>'
            );
            fillShippers();
            onShippingMethodChange();
            renderLineList();
        }

        /* VAS163 2026-11-30: Sr 90 - shippers of the selected freight category (and shippers without one); all
           shippers while no freight category is selected. */
        function fillShippers() {
            var $shp = $dialog.find('.vas-exf-f-shp');
            var current = String($shp.val() || '0');
            var frt = Number($dialog.find('.vas-exf-f-frt').val() || 0);
            var list = [];
            for (var i = 0; i < (modalData.shippers || []).length; i++) {
                var s = modalData.shippers[i];
                if (!frt || !s.freightCategoryId || Number(s.freightCategoryId) === frt) { list.push(s); }
            }
            $shp.html('<option value="0"></option>' + optionList(list, 'id', 'name', current));
            if (String($shp.val() || '0') !== current) { $shp.val('0'); }
        }

        function onShippingMethodChange() {
            var isShipper = $dialog.find('.vas-exf-f-ship').val() === 'S';
            var $shp = $dialog.find('.vas-exf-f-shp');
            $shp.prop('disabled', !isShipper);
            if (!isShipper) { $shp.val('0'); }
            $shp.closest('.vas-exf-field').toggleClass('off', !isShipper);
        }

        /* VAS163 2026-11-30: Sr 91 / Sr 92 - only digits (and one decimal point for the weights), 10 characters. */
        function onNumericInput() {
            var allowDot = $(this).attr('data-decimals') === '1';
            var raw = String($(this).val() || '');
            var clean = raw.replace(allowDot ? /[^\d.]/g : /\D/g, '');
            if (allowDot) {
                var dot = clean.indexOf('.');
                if (dot >= 0) { clean = clean.substring(0, dot + 1) + clean.substring(dot + 1).replace(/\./g, ''); }
            }
            if (clean.length > NUMERIC_MAX_LENGTH) { clean = clean.substring(0, NUMERIC_MAX_LENGTH); }
            if (clean !== raw) { $(this).val(clean); }
        }

        function lineTotalPages() { return Math.max(1, Math.ceil(lineOrder.length / linePageSize)); }

        function renderLineList() {
            var tp = lineTotalPages();
            if (linePage > tp) { linePage = tp; }
            var start = (linePage - 1) * linePageSize;
            var pageIds = lineOrder.slice(start, start + linePageSize);

            var rows = '';
            for (var i = 0; i < pageIds.length; i++) {
                rows += lineRowHtml(lineState[pageIds[i]]);
            }
            $dialog.find('.vas-exf-lines').html(rows);

            var $lp = $dialog.find('.vas-exf-linepager');
            if (lineOrder.length > linePageSize) {
                var first = start + 1;
                var last = Math.min(start + linePageSize, lineOrder.length);
                $lp.html(
                    '<span class="vas-exf-help" data-msgkey="VAS_149_EXF_Showing, VAS_149_EXF_Of, VAS_149_EXF_Lines">' + escapeHtml(lbl('VAS_149_EXF_Showing', 'Showing')) + ' ' + formatCount(first) + '–' + formatCount(last) + ' ' + escapeHtml(lbl('VAS_149_EXF_Of', 'of')) + ' ' + formatCount(lineOrder.length) + ' ' + escapeHtml(lbl('VAS_149_EXF_Lines', 'lines')) + '</span>' +
                    pagerHtml('vas-exf-lprev', 'vas-exf-lnext', linePage, tp)
                );
            } else {
                $lp.html('');
            }
            updateSummary();
        }

        /* Sr 102: on-hand quantity in the product UOM on hover (e.g. "On hand: 5 Liter"). */
        function badgeFor(line) {
            if (!line.isItem) { return '<span class="vas-exf-badge none"></span>'; }
            var tip = lbl('VAS_149_EXF_OnHand', 'On hand') + ': ' + formatQty(line.onHandQty, line.baseUomPrecision) + ' ' + (line.baseUomName || '');
            return isAvailable(line)
                ? '<span class="vas-exf-badge ok" data-msgkey="VAS_149_EXF_Available, VAS_149_EXF_OnHand" title="' + escapeHtml(tip) + '">' + escapeHtml(lbl('VAS_149_EXF_Available', 'Available')) + '</span>'
                : '<span class="vas-exf-badge bad" data-msgkey="VAS_149_EXF_Short, VAS_149_EXF_OnHand" title="' + escapeHtml(tip) + '">' + escapeHtml(lbl('VAS_149_EXF_Short', 'Short')) + '</span>';
        }

        function rowClass(line) {
            return 'vas-exf-line' + (line.checked ? (isAvailable(line) ? ' avail' : ' short') : ' off');
        }

        function lineRowHtml(line) {
            var disabled = line.checked ? '' : ' disabled';
            var locOpts = optionList(modalData.locators, 'locatorId', 'locatorName', line.locatorId);
            var step = line.uomPrecision > 0 ? Math.pow(10, -line.uomPrecision).toFixed(line.uomPrecision) : '1';
            return '<div class="' + rowClass(line) + '" data-id="' + escapeHtml(line.orderLineId) + '">' +
                '<button type="button" class="vas-exf-chk' + (line.checked ? ' on' : '') + '" data-msgkey="VAS_149_EXF_Include" data-id="' + escapeHtml(line.orderLineId) + '" aria-label="' + escapeHtml(lbl('VAS_149_EXF_Include', 'Include') + ' ' + line.productName) + '">' + (line.checked ? checkIcon() : '') + '</button>' +
                '<span class="vas-exf-lprod"><span class="vas-exf-lname" title="' + escapeHtml(line.productName) + '">' + escapeHtml(line.productName) + '</span>' + badgeFor(line) + '</span>' +
                '<span class="vas-exf-lattr" title="' + escapeHtml(line.attribute) + '">' + escapeHtml(line.attribute) + '</span>' +
                '<select class="vas-exf-loc" data-msgkey="VAS_149_EXF_LocatorFor" data-id="' + escapeHtml(line.orderLineId) + '" aria-label="' + escapeHtml(lbl('VAS_149_EXF_LocatorFor', 'Locator for') + ' ' + line.productName) + '"' + disabled + '>' + locOpts + '</select>' +
                '<input type="number" min="0" max="' + escapeHtml(line.requiredQty) + '" step="' + step + '" inputmode="' + (line.uomPrecision > 0 ? 'decimal' : 'numeric') + '" class="vas-exf-qty" data-msgkey="VAS_149_EXF_QuantityFor" data-id="' + escapeHtml(line.orderLineId) + '" data-precision="' + line.uomPrecision + '" value="' + escapeHtml(line.qty) + '" title="' + escapeHtml(formatQty(line.requiredQty, line.uomPrecision) + ' ' + line.uomName) + '" aria-label="' + escapeHtml(lbl('VAS_149_EXF_QuantityFor', 'Quantity for') + ' ' + line.productName) + '"' + disabled + ' />' +
                '<span class="vas-exf-uom" title="' + escapeHtml(line.uomName) + '">' + escapeHtml(line.uomName) + '</span>' +
                '</div>';
        }

        function onToggleLine(id) {
            var line = lineState[id];
            if (!line) { return; }
            line.checked = !line.checked;
            renderLineList();
        }

        /* Blocks keys that cannot produce a valid quantity for the line's UOM:
           the decimal separator when the UOM precision is 0, and exponent/sign
           characters always. */
        function onQtyKeyDown(e) {
            var precision = Number($(this).attr('data-precision')) || 0;
            var key = e.key;
            if (key === 'e' || key === 'E' || key === '+' || key === '-') { e.preventDefault(); return; }
            if (precision <= 0 && (key === '.' || key === ',' || key === 'Decimal')) { e.preventDefault(); }
        }

        /* Pasted text: a number input rejects anything unparsable (the value
           then reads back as ''), so the clipboard is cleaned here and the
           quantity written at the line's UOM precision. */
        function onQtyPaste(e) {
            var clip = e.originalEvent && e.originalEvent.clipboardData;
            if (!clip) { return; }
            e.preventDefault();
            var precision = Number($(this).attr('data-precision')) || 0;
            var text = String(clip.getData('text') || '').replace(/[^\d.,]/g, '');
            // "1,000" / "1,000.50" -> group separators; a lone "1,5" -> decimal comma.
            text = (text.indexOf('.') < 0 && /^\d+,\d{1,2}$/.test(text)) ? text.replace(',', '.') : text.replace(/,/g, '');
            var n = Number(text);
            var fixed = (text !== '' && isFinite(n) && n > 0) ? truncateToPrecision(n, precision) : 0;
            $(this).val(fixed);
            onQtyChange(Number($(this).data('id')), String(fixed), this);
        }

        /* On commit (blur / Enter / spinner) the box always shows the stored,
           precision-correct quantity - never a negative, blank or over-precise
           value the browser let through. */
        function onQtyCommit() {
            var line = lineState[Number($(this).data('id'))];
            if (!line) { return; }
            var current = $(this).val();
            if (current === '' || Number(current) !== Number(line.qty)) { $(this).val(line.qty); }
        }

        function onQtyChange(id, val, input) {
            var line = lineState[id];
            if (!line) { return; }
            var precision = uomPrecisionOf(line);
            // More decimals than the UOM allows (typed or pasted): cut them off
            // and write the corrected value back into the box.
            if (val !== '' && decimalsIn(val) > precision) {
                var fixed = truncateToPrecision(val, precision);
                val = String(fixed);
                if (input) { $(input).val(fixed); }
            }
            var n = Number(val);
            n = isFinite(n) && n > 0 ? truncateToPrecision(n, precision) : 0;
            // VAS163 2026-11-30: Sr 95 - never more than the quantity still to deliver: message + back to the maximum
            if (n > Number(line.requiredQty) + 1e-9) {
                n = Number(line.requiredQty);
                if (input) { $(input).val(n); }
                VIS.ADialog.error("", false, lbl('VAS_149_EXF_QtyExceeds', 'Entered Quantity should not be more than Ordered Quantity'), "");
            }
            line.qty = n;
            line.qtyTouched = true;
            // update just this row's badge + row tint + summary without full re-render
            refreshLineRow(id);
            updateSummary();
        }

        function onLocatorChange(id, locatorId) {
            var line = lineState[id];
            if (!line) { return; }
            line.locatorId = locatorId;
            if (!line.isItem) { return; }
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_149_ExpectedFulfilmentsWidget/GetLocatorOnHand',
                type: 'GET',
                data: { productId: line.productId, locatorId: locatorId },
                success: function (res) {
                    var data = parseResponse(res);
                    line.onHandQty = Number((data && data.onHandQty) || 0);
                    refreshLineRow(id);
                    updateSummary();
                }
            });
        }

        function refreshLineRow(id) {
            var line = lineState[id];
            var $row = $dialog.find('.vas-exf-line[data-id="' + id + '"]');
            if (!$row.length) { return; }
            $row.attr('class', rowClass(line));
            $row.find('.vas-exf-badge').replaceWith(badgeFor(line));
        }

        function onWarehouseChange() {
            var whId = Number($dialog.find('.vas-exf-f-wh').val());
            if (!whId) { return; }
            selectedWarehouseId = whId;
            showModalBusy(true);
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_149_ExpectedFulfilmentsWidget/GetWarehouseData',
                type: 'GET',
                data: { orderId: modalOrderId, warehouseId: whId },
                success: function (res) {
                    var data = parseResponse(res);
                    if (!data || data.error) { return; }
                    modalData.locators = data.locators || [];
                    ingestLines(data.lines);   // resets checks/locators for the new warehouse, keeps typed qty
                    linePage = 1;
                    renderLineList();
                },
                complete: function () { showModalBusy(false); }
            });
        }

        function selectedLines() {
            var out = [];
            for (var i = 0; i < lineOrder.length; i++) {
                var line = lineState[lineOrder[i]];
                if (line && line.checked && Number(line.qty) > 0) {
                    out.push({ orderLineId: line.orderLineId, locatorId: line.locatorId, qty: Number(line.qty) });
                }
            }
            return out;
        }

        function updateSummary() {
            var sel = selectedLines();
            var total = lineOrder.length;
            var qtySum = 0;
            for (var i = 0; i < sel.length; i++) { qtySum += sel[i].qty; }
            $dialog.find('.vas-exf-sum').html(
                '<b>' + formatCount(sel.length) + '</b> ' + escapeHtml(lbl('VAS_149_EXF_SelSummary', 'of {t} lines selected').replace('{t}', formatCount(total))) +
                ' · ' + escapeHtml(lbl('VAS_149_EXF_Qty', 'qty')) + ' <b>' + formatQty(qtySum) + '</b>' +
                ' · ' + escapeHtml(lbl('VAS_149_EXF_WillBeDraft', 'DO will be created in Draft'))
            ).attr('data-msgkey', 'VAS_149_EXF_SelSummary, VAS_149_EXF_Qty, VAS_149_EXF_WillBeDraft');
            $dialog.find('.vas-exf-gen').prop('disabled', sel.length === 0);
        }

        function onGenerate() {
            var sel = selectedLines();
            if (sel.length === 0) { return; }

            var shipMethod = $dialog.find('.vas-exf-f-ship').val() || '';
            var shipperId = Number($dialog.find('.vas-exf-f-shp').val() || 0);
            if (shipMethod === 'S' && !shipperId) {
                VIS.ADialog.error("", false, lbl('VAS_149_EXF_ShipperRequired', 'Select the Shipper for shipping method Shipper.'), "");
                $dialog.find('.vas-exf-f-shp').trigger('focus');
                return;
            }

            var payload = {
                orderId: modalOrderId,
                warehouseId: selectedWarehouseId,
                docTypeId: Number($dialog.find('.vas-exf-f-doc').val() || 0),
                priorityRule: $dialog.find('.vas-exf-f-pri').val() || '',
                deliveryViaRule: shipMethod,
                freightCategoryId: Number($dialog.find('.vas-exf-f-frt').val() || 0),
                shipperId: shipMethod === 'S' ? shipperId : 0,
                noPackages: String($dialog.find('.vas-exf-f-pkg').val() || ''),
                grossWeight: Number($dialog.find('.vas-exf-f-gw').val() || 0) || 0,
                tareWeight: Number($dialog.find('.vas-exf-f-tw').val() || 0) || 0,
                linesJson: JSON.stringify(sel)
            };

            $dialog.find('.vas-exf-gen').prop('disabled', true);
            showModalBusy(true);
            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_149_ExpectedFulfilmentsWidget/CreateDeliveryOrder',
                type: 'POST',
                data: payload,
                success: function (res) {
                    var data = parseResponse(res);
                    if (!data || data.error || data.success === false) {
                        VIS.ADialog.error("", false, (data && (data.message || data.error)) || lbl('VAS_149_EXF_CreateFailed', 'Delivery Order could not be created.'), "");
                        $dialog.find('.vas-exf-gen').prop('disabled', false);
                        return;
                    }
                    // VAS163 2026-11-30: Sr 103 - no confirmation pop-up: close the pop-up, tell the document number
                    // and refresh the list (the remaining quantity is then net of this draft delivery order, Sr 104).
                    closeDialog();
                    VIS.ADialog.info("", true, lbl('VAS_149_EXF_CreatedMsg', 'Delivery Order is created successfully with document number:') + ' ' + (data.deliveryOrderNo || ''), null);
                    $self.refreshWidget();
                },
                error: function () {
                    VIS.ADialog.error("", false, lbl('VAS_149_EXF_CreateFailed', 'Delivery Order could not be created.'), "");
                    $dialog.find('.vas-exf-gen').prop('disabled', false);
                },
                complete: function () { showModalBusy(false); }
            });
        }

        /* ================= helpers / icons ================= */

        /* VAS163 2026-12-01: the label carries its message key (data-msgkey). */
        function field3(key, fallback, control) {
            return '<div class="vas-exf-field"><label class="vas-exf-flabel" data-msgkey="' + escapeHtml(key) + '">' + escapeHtml(lbl(key, fallback)) + '</label>' + control + '</div>';
        }
        function pagerHtml(prevCls, nextCls, page, pages) {
            return '<span class="vas-exf-pager">' +
                '<button type="button" class="vas-exf-pgbtn ' + prevCls + '"' + (page <= 1 ? ' disabled' : '') + '>' + chevL() + '</button>' +
                '<span class="vas-exf-pgtext" data-msgkey="VAS_149_EXF_Of">' + formatCount(page) + ' ' + escapeHtml(lbl('VAS_149_EXF_Of', 'of')) + ' ' + formatCount(Math.max(pages, 1)) + '</span>' +
                '<button type="button" class="vas-exf-pgbtn ' + nextCls + '"' + (page >= pages ? ' disabled' : '') + '>' + chevR() + '</button>' +
                '</span>';
        }
        function planeIcon() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>'; }
        function fileIcon() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>'; }
        function checkIcon() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>'; }
        function sendIcon() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>'; }
        function closeIcon() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'; }
        function chevL() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>'; }
        function chevR() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>'; }

        /* ================= events ================= */

        $root.on('click', '.vas-exf-row', function () { openModal(Number($(this).data('id'))); });
        $root.on('click', '.vas-exf-prev', function () { if (pageNo > 1) { loadFulfilments(pageNo - 1); } });
        $root.on('click', '.vas-exf-next', function () { if (pageNo < totalPages) { loadFulfilments(pageNo + 1); } });

        /* ================= lifecycle ================= */

        this.refreshWidget = function () { loadFulfilments(pageNo || 1); };
        this.getRoot = function () { return $root; };
        this.disposeComponent = function () {
            $('body').removeClass('vas-exf-body-lock');
            if ($dialog) { $dialog.remove(); $dialog = null; }
            $root.remove();
        };
    };

    VAS.VAS_149_ExpectedFulfilmentsWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };
    VAS.VAS_149_ExpectedFulfilmentsWidget.prototype.addChangeListener = function (listener) { this.listener = listener; };
    VAS.VAS_149_ExpectedFulfilmentsWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };
    VAS.VAS_149_ExpectedFulfilmentsWidget.prototype.widgetSizeChange = function (height, width) { };
    VAS.VAS_149_ExpectedFulfilmentsWidget.prototype.refreshWidget = function () { this.refreshWidget(); };
    VAS.VAS_149_ExpectedFulfilmentsWidget.prototype.dispose = function () {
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
