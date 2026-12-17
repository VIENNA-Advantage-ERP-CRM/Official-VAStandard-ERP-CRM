/********************************************************
 * Module Name    : CRM Extension VAS
 * Purpose        : Service Contract Right Detail Panel — client logic
 * Employee Code  : VAI154
 * Date           : 17-Sep-2026
 * VAI052 16-Dec-2026: data-msgkey added on elements that show AD_Message text.
 ******************************************************/
; VAS = window.VAS || {};
; (function (VAS, $) {

    VAS.VAS_290_ServiceContractRightPanel = function () {
        this.frame;
        this.windowNo;
        this.listener;

        var $self          = this;
        var $root          = null;
        var widgetID       = null;
        var currentCtrId   = 0;
        var pendingXhr     = {};
        var actionBusy     = false;   // a header action (schedule / invoice / renew) is running

        // Schedules client-side pagination (6 rows per page as per HTML design)
        var SCHED_PER_PAGE = 6;
        var schedPage      = 0;

        // Section open/closed state — all open by default per requirement
        var sectionsOpen = {
            customer:        true,
            contractDetails: true,
            productPricing:  true,
            billing:         true,
            renewal:         true,
            schedule:        true
        };

        // Per-API-call state: { loading, error, data, loaded }
        var sectionState = {};
        var SECTIONS = ['header', 'schedules'];
        for (var _si = 0; _si < SECTIONS.length; _si++) {
            sectionState[SECTIONS[_si]] = { loading: false, error: null, data: null, loaded: false };
        }

        // ── Helpers ───────────────────────────────────────────────────────────
        // VAI154: texts stored with HTML codes (&amp; ...) are decoded first, so they are not shown as codes
        var CODES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
        function decodeText(v) {
            return String(v == null ? '' : v).replace(/&(#[0-9]+|#[xX][0-9a-fA-F]+|amp|lt|gt|quot|apos|nbsp);/g, function (all, code) {
                if (code.charAt(0) !== '#') return CODES[code];
                var n = (code.charAt(1) === 'x' || code.charAt(1) === 'X') ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
                return (n > 0 && n <= 0x10FFFF) ? String.fromCodePoint(n) : all;
            });
        }

        function esc(v) {
            return decodeText(v)
                .replace(/&/g, '&amp;').replace(/</g, '&lt;')
                .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        }

        // Browser culture used for every date / number format in this panel
        var lang = (window.navigator && window.navigator.language) ? window.navigator.language : undefined;

        // All message keys used by this panel, translated once via VIS.Msg.translate
        var translatedTexts = null;

        function loadMessages() {
            var elements = [
                'VAS_290_AccountsPayable', 'VAS_290_AccountsReceivable', 'VAS_290_AccountType', 'VAS_290_ActionDone',
                'VAS_290_ActionFailed', 'VAS_290_Amount', 'VAS_290_Attribute', 'VAS_290_Billing',
                'VAS_290_BillingFrequency', 'VAS_290_BillingStatus', 'VAS_290_Confirm', 'VAS_290_ConfirmGenerateInvoice',
                'VAS_290_ConfirmGenerateSchedule', 'VAS_290_ConfirmRenew', 'VAS_290_ContractDetails', 'VAS_290_ContractReference',
                'VAS_290_ContractSchedule', 'VAS_290_ContractType', 'VAS_290_Currency', 'VAS_290_Customer',
                'VAS_290_CustomerDetails', 'VAS_290_CustomerName', 'VAS_290_Description', 'VAS_290_Discount',
                'VAS_290_Drafted', 'VAS_290_Due', 'VAS_290_EndDate', 'VAS_290_FullyBilled',
                'VAS_290_GenerateInvoice', 'VAS_290_GenerateSchedule', 'VAS_290_Invoiced', 'VAS_290_InvoiceStatus',
                'VAS_290_LineNetAmount', 'VAS_290_ListPrice', 'VAS_290_LoadError', 'VAS_290_Location',
                'VAS_290_Months', 'VAS_290_NextPage', 'VAS_290_NoContractSelected', 'VAS_290_NoOfSchedules',
                'VAS_290_NoSchedule', 'VAS_290_NoSchedulesAvailable', 'VAS_290_NoticeDays', 'VAS_290_NotYetBilled',
                'VAS_290_Of', 'VAS_290_OrderLine', 'VAS_290_PartiallyBilled', 'VAS_290_PaymentTerm',
                'VAS_290_PendingMonths', 'VAS_290_PeriodEnd', 'VAS_290_PeriodStart', 'VAS_290_PerScheduleContractValue',
                'VAS_290_PreviousPage', 'VAS_290_Price', 'VAS_290_PriceList', 'VAS_290_Processed',
                'VAS_290_Product', 'VAS_290_ProductAndPricing', 'VAS_290_Renew', 'VAS_290_RenewalAndCancellation',
                'VAS_290_RenewalType', 'VAS_290_Retry', 'VAS_290_Scheduled', 'VAS_290_Schedules',
                'VAS_290_Showing', 'VAS_290_SourceOrder', 'VAS_290_StartDate', 'VAS_290_Surcharge',
                'VAS_290_SurchargeAmount', 'VAS_290_Tax', 'VAS_290_TaxAmount', 'VAS_290_Total',
                'VAS_290_TotalContractValue', 'VAS_290_TotalInvoiced', 'VAS_290_UnitOfMeasure', 'VAS_290_Validity',
                'VAS_290_Vendor', 'VAS_290_VendorDetails', 'VAS_290_VendorName'
            ];
            try {
                translatedTexts = VIS.Msg.translate(VIS.Env.getCtx(), elements, true) || {};
            } catch (e) {
                translatedTexts = {};
            }
        }

        function msg(k) {
            if (translatedTexts === null) loadMessages();
            var v = translatedTexts ? translatedTexts[k] : '';
            // VAI154: texts come from AD_Message only; a missing row shows the key
            if (!v || v === k || String(v).charAt(0) === '[') return k;
            return v;
        }

        /* data-msgkey attribute for the message key(s) an element shows (comma-separated). */
        function msgKeyAttr() {
            var keys = [];
            for (var i = 0; i < arguments.length; i++) {
                if (arguments[i] && keys.indexOf(arguments[i]) < 0) { keys.push(arguments[i]); }
            }
            return keys.length ? ' data-msgkey="' + keys.join(', ') + '"' : '';
        }

        // One reference value for the contract: the linked contract's document number
        // (Ref_Contract_ID), or the stored RefContract text when there is no link.
        function contractReferenceText(data) {
            return (data && (data.refContractDocumentNo || data.refContract)) || '';
        }

        // Business partner wording follows the contract type: AP contracts are with a Vendor,
        // everything else (AR) with a Customer.
        // The ContractType reference stores 'ASP' (Accounts Payable) and 'ASR' (Accounts Receivable);
        // an empty type is treated as Receivable, as the Generate Invoice process does.
        function isAPContract(data) {
            return !!data && (data.contractType === 'ASP' || data.contractType === 'AP');
        }

        function partnerLabels(data) {
            var isAP = isAPContract(data);
            return {
                role:    isAP ? msg('VAS_290_Vendor')                : msg('VAS_290_Customer'),
                details: isAP ? msg('VAS_290_VendorDetails') : msg('VAS_290_CustomerDetails'),
                name:    isAP ? msg('VAS_290_VendorName')       : msg('VAS_290_CustomerName'),
                roleKey:    isAP ? 'VAS_290_Vendor'        : 'VAS_290_Customer',
                detailsKey: isAP ? 'VAS_290_VendorDetails' : 'VAS_290_CustomerDetails',
                nameKey:    isAP ? 'VAS_290_VendorName'    : 'VAS_290_CustomerName'
            };
        }

        // Message key of the account type text; none when the server supplied its own label
        function contractTypeKey(data) {
            if (data.contractTypeLabel) return '';
            return !isAPContract(data) ? 'VAS_290_AccountsReceivable' : 'VAS_290_AccountsPayable';
        }

        function toNum(v) { var n = Number(v); return isFinite(n) ? n : 0; }

        // Parse a YYYY-MM-DD string as a local calendar date (avoids UTC timezone shift)
        function parseIsoDate(value) {
            if (!value) return null;
            var parts = String(value).slice(0, 10).split('-').map(Number);
            if (parts.length < 3) return null;
            return new Date(parts[0], parts[1] - 1, parts[2]);
        }

        // Date as day, short month name, year - field order follows the browser culture
        function fmtDate(isoValue) {
            var dt = parseIsoDate(isoValue);
            if (!dt) return '—';
            try {
                return new Intl.DateTimeFormat(lang, { day: '2-digit', month: 'short', year: 'numeric' }).format(dt);
            } catch (e) {
                return dt.toDateString();
            }
        }

        // Whole-number / count formatting in the browser culture
        function fmtInt(v) {
            var n = toNum(v);
            try { return n.toLocaleString(lang); } catch (e) { return String(n); }
        }

        // Percentage (value given as 12.5 for 12.5%), two decimals, culture-aware sign placement
        function fmtPercent(v) {
            var n = toNum(v);
            try {
                return new Intl.NumberFormat(lang, { style: 'percent', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n / 100);
            } catch (e) {
                return n.toFixed(2) + '%';
            }
        }

        function fmtMoney(amount, currencyCode, precision) {
            if (amount == null) return '—';
            var d = sectionState.header.data;
            // VAI154: shared VAS formatter; the server symbol is used only when there is no ISO code
            return VAS.formatAmountByBrowser(toNum(amount), currencyCode || '', precision,
                { symbol: (d && d.currencySymbol) ? String(d.currencySymbol) : '' });
        }

        // Pending-months calculation from spec (§4.8, calendar-month logic in JS)
        function calculatePendingMonths(endDateValue) {
            if (!endDateValue) return null;
            var endDate = parseIsoDate(endDateValue);
            if (!endDate) return null;
            var today = new Date();
            today = new Date(today.getFullYear(), today.getMonth(), today.getDate());
            if (endDate < today) return 0;
            var months = (endDate.getFullYear() - today.getFullYear()) * 12;
            months += endDate.getMonth() - today.getMonth();
            if (endDate.getDate() < today.getDate()) { months -= 1; }
            return Math.max(0, months);
        }

        // Billing summary derived from already-loaded schedules (avoids a third DB query)
        function getBillingSummary(schedules) {
            var count = schedules ? schedules.length : 0;
            var invoicedCount = schedules
                ? schedules.filter(function (r) { return r.cInvoiceId != null && r.cInvoiceId !== 0; }).length
                : 0;
            var status = 'VAS_290_NoSchedule';
            if (count > 0 && invoicedCount === count) status = 'VAS_290_FullyBilled';
            else if (invoicedCount > 0)               status = 'VAS_290_PartiallyBilled';
            else if (count > 0)                       status = 'VAS_290_NotYetBilled';

            // Total invoiced = sum of the invoices that were generated for the schedules: each
            // invoice's own grand total (the schedule's amount when the invoice amount is not
            // available). Voided / reversed invoices are not counted.
            var invoicedTotal = 0;
            for (var i = 0; schedules && i < schedules.length; i++) {
                var r = schedules[i];
                if (r.cInvoiceId == null || r.cInvoiceId === 0) continue;
                if (r.invoiceDocStatus === 'VO' || r.invoiceDocStatus === 'RE') continue;
                invoicedTotal += toNum(r.invoiceGrandTotal != null ? r.invoiceGrandTotal : r.grandTotal);
            }
            return { count: count, invoicedCount: invoicedCount, invoicedTotal: invoicedTotal, status: status };
        }

        // ── SVG icon helpers (inline SVG for zero dependency) ──────────────────
        var ICONS = {
            contract: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
            user:     '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
            cal:      '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 11h18"/>',
            cash:     '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
            pin:      '<path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
            refresh:  '<path d="M20 11a8 8 0 1 0-2.3 6.1"/><path d="M20 5v6h-6"/>',
            file:     '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
            check:    '<path d="m5 12 5 5 9-10"/>',
            clock:    '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
            x:        '<path d="M18 6 6 18M6 6l12 12"/>',
            chevD:    '<path d="m6 9 6 6 6-6"/>',
            chevL:    '<path d="m15 18-6-6 6-6"/>',
            chevR:    '<path d="m9 18 6-6-6-6"/>',
            extLink:  '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>'
        };

        function svgIcon(name) {
            var d = ICONS[name] || '';
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
        }

        // ── Chip HTML ─────────────────────────────────────────────────────────
        function chip(labelKey, cls) {
            return '<span class="vas_290_sc-chip ' + esc(cls) + '"' + msgKeyAttr(labelKey) + '>' + esc(msg(labelKey)) + '</span>';
        }

        function chipLiteral(label, cls) {
            return '<span class="vas_290_sc-chip ' + esc(cls) + '">' + esc(label) + '</span>';
        }

        // ── Section ID helpers ────────────────────────────────────────────────
        function secBodyId(name) { return 'vas_290_sc_sb_' + name + '_' + widgetID; }
        function secHeadId(name) { return 'vas_290_sc_sh_' + name + '_' + widgetID; }
        function secWrapId(name) { return 'vas_290_sc_sw_' + name + '_' + widgetID; }

        // ── AJAX fetch ────────────────────────────────────────────────────────
        function fetchSection(secName, action, extra, callback) {
            if (pendingXhr[secName] && pendingXhr[secName].readyState !== 4) {
                try { pendingXhr[secName].abort(); } catch (e) { /* ignore */ }
            }
            sectionState[secName].loading = true;
            sectionState[secName].error   = null;
            renderSec(secName);

            var postData = $.extend({ contractId: currentCtrId }, extra || {});

            pendingXhr[secName] = $.ajax({
                url:   VIS.Application.contextUrl + 'VAS/VAS_290_ServiceContractRightPanel/' + action,
                type:  'POST',
                data:  postData,
                async: true,
                success: function (raw) {
                    pendingXhr[secName] = null;
                    var parsed = null;
                    try { parsed = (typeof raw === 'string') ? jQuery.parseJSON(raw) : raw; } catch (e) { parsed = null; }
                    sectionState[secName].data    = parsed;
                    sectionState[secName].loading = false;
                    sectionState[secName].loaded  = true;
                    if (callback) callback(parsed);
                    else renderSec(secName);
                },
                error: function (xhr, status) {
                    pendingXhr[secName] = null;
                    if (status === 'abort') return;
                    sectionState[secName].data    = null;
                    sectionState[secName].loading = false;
                    sectionState[secName].error   = status || 'error';
                    renderSec(secName);
                }
            });
        }

        // ── renderSec dispatcher ──────────────────────────────────────────────
        function renderSec(secName) {
            var s = sectionState[secName];
            if (secName === 'header') {
                if (s.loading) {
                    setIdentityHtml(skelLines(4));
                    setSecBodyHtml('customer',        skelLines(3));
                    setSecBodyHtml('contractDetails', skelLines(3));
                    setSecBodyHtml('productPricing',  skelLines(4));
                    setSecBodyHtml('billing',         skelLines(2));
                    setSecBodyHtml('renewal',         skelLines(2));
                    return;
                }
                if (s.error) {
                    setIdentityHtml(errorState(function () { fetchSection('header', 'GetContractOverview', {}, afterHeaderLoad); }));
                    return;
                }
                renderHeaderSections(s.data);
            } else if (secName === 'schedules') {
                if (s.loading) { setSecBodyHtml('schedule', skelLines(3)); return; }
                if (s.error)   { setSecBodyHtml('schedule', errorState(function () { fetchSection('schedules', 'GetContractSchedules', {}, null); })); return; }
                renderScheduleSection(s.data);
            }
        }

        function setIdentityHtml(html) {
            var el = $root ? $root.find('#vas_290_sc_identity_' + widgetID)[0] : null;
            if (el) el.innerHTML = html;
        }

        function setSecBodyHtml(name, html) {
            var el = $root ? $root.find('#' + secBodyId(name))[0] : null;
            if (el) el.innerHTML = html;
        }

        // ── Skeleton lines ────────────────────────────────────────────────────
        function skelLines(count) {
            var h = '';
            for (var i = 0; i < count; i++) {
                var w = (i % 3 === 0) ? '80%' : (i % 3 === 1 ? '60%' : '70%');
                h += '<div class="vas_290_sc-skel" style="width:' + w + ';"></div>';
            }
            return h;
        }

        // ── Error state (inline retry button) ─────────────────────────────────
        function errorState(retryFn) {
            var btnId = 'vas_290_sc_retry_' + widgetID + '_' + Date.now();
            setTimeout(function () {
                var btn = document.getElementById(btnId);
                if (btn) btn.addEventListener('click', function (e) { e.stopPropagation(); retryFn(); });
            }, 0);
            return '<div class="vas_290_sc-error" aria-live="polite">' +
                '<span class="vas_290_sc-errtxt" data-msgkey="VAS_290_LoadError">' + esc(msg('VAS_290_LoadError')) + '</span>' +
                '<button class="vas_290_sc-btn bg" id="' + btnId + '" data-msgkey="VAS_290_Retry">' + esc(msg('VAS_290_Retry')) + '</button>' +
            '</div>';
        }

        // ── Empty state ───────────────────────────────────────────────────────
        function emptyState(msgKey) {
            return '<div class="vas_290_sc-empty" aria-live="polite"' + msgKeyAttr(msgKey) + '>' + esc(msg(msgKey)) + '</div>';
        }

        // ── Field row helper ──────────────────────────────────────────────────
        function frow(label, valueHtml, valueCls, mod, labelKey, valueKey) {
            return '<div class="vas_290_sc-frow' + (mod ? ' ' + mod : '') + '">' +
                '<span class="vas_290_sc-f-label"' + msgKeyAttr(labelKey) + '>' + esc(label) + '</span>' +
                '<span class="vas_290_sc-f-value' + (valueCls ? ' ' + valueCls : '') + '"' + msgKeyAttr(valueKey) + '>' + valueHtml + '</span>' +
            '</div>';
        }

        function frowPlain(label, value, valueCls, mod, labelKey, valueKey) {
            return frow(label, esc(value || '—'), valueCls, mod, labelKey, valueKey);
        }

        // ── Collapsible section HTML builder ──────────────────────────────────
        function buildSection(name, titleMsgKey, iconName, sumText, bodyHtml) {
            var isOpen = sectionsOpen[name] !== false;
            var headId = secHeadId(name);
            var bodyId = secBodyId(name);
            var wrapId = secWrapId(name);
            return '<div class="vas_290_sc-sec" id="' + wrapId + '">' +
                '<button class="vas_290_sc-sec__head" id="' + headId + '" ' +
                        'aria-expanded="' + isOpen + '" ' +
                        'aria-controls="' + bodyId + '">' +
                    '<span class="vas_290_sc-sec__title"' + msgKeyAttr(titleMsgKey) + '>' +
                        svgIcon(iconName) + esc(msg(titleMsgKey)) +
                    '</span>' +
                    '<span class="vas_290_sc-sec__right">' +
                        (sumText ? '<span class="vas_290_sc-sec__sum">' + esc(sumText) + '</span>' : '') +
                        '<svg class="vas_290_sc-sec__chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' + ICONS.chevD + '</svg>' +
                    '</span>' +
                '</button>' +
                '<div class="vas_290_sc-sec__body' + (isOpen ? '' : ' vas_290_sc-sec__body--closed') + '" ' +
                     'id="' + bodyId + '">' +
                    bodyHtml +
                '</div>' +
            '</div>';
        }

        // ── Toggle collapsible section ────────────────────────────────────────
        function toggleSection(name) {
            sectionsOpen[name] = !sectionsOpen[name];
            var headEl = $root ? $root.find('#' + secHeadId(name))[0] : null;
            var bodyEl = $root ? $root.find('#' + secBodyId(name))[0] : null;
            if (!headEl || !bodyEl) return;
            var isOpen = sectionsOpen[name];
            headEl.setAttribute('aria-expanded', String(isOpen));
            if (isOpen) {
                bodyEl.classList.remove('vas_290_sc-sec__body--closed');
            } else {
                bodyEl.classList.add('vas_290_sc-sec__body--closed');
            }
        }

        // ── Wire section toggle buttons (event delegation) ────────────────────
        function wireSectionToggles() {
            var names = ['customer', 'contractDetails', 'productPricing', 'billing', 'renewal', 'schedule'];
            for (var i = 0; i < names.length; i++) {
                (function (n) {
                    var headEl = $root ? $root.find('#' + secHeadId(n))[0] : null;
                    if (!headEl) return;
                    $(headEl).off('click.sc_toggle').on('click.sc_toggle', function (e) {
                        e.stopPropagation();
                        toggleSection(n);
                    });
                }(names[i]));
            }
        }

        // ── Render identity (hero) section ────────────────────────────────────
        function renderIdentity(data) {
            if (!data || data.error === 'not_found') {
                setIdentityHtml(emptyState('VAS_290_NoContractSelected'));
                return;
            }

            var isProcessed = (data.processed === true || data.processed === 'Y');
            var ccy         = data.currencyIsoCode || '';
            var prec        = (data.currencyPrecision != null) ? parseInt(data.currencyPrecision, 10) : 2;

            // Validity in months from start/end dates
            var validityStr = '—';
            var validityKey = '';
            var startDt = parseIsoDate(data.startDate);
            var endDt   = parseIsoDate(data.endDate);
            if (startDt && endDt) {
                var mths = (endDt.getFullYear() - startDt.getFullYear()) * 12 + (endDt.getMonth() - startDt.getMonth());
                if (endDt.getDate() >= startDt.getDate()) mths += 1;
                validityStr = fmtInt(Math.max(0, mths)) + ' ' + msg('VAS_290_Months');
                validityKey = 'VAS_290_Months';
            }

            // Single status chip driven by Processed: Drafted until processed, then Processed.
            // (The separate "Read Only" chip is dropped - Processed already implies it.)
            var statusLabel = esc(isProcessed ? msg('VAS_290_Processed') : msg('VAS_290_Drafted'));
            var statusCls   = isProcessed ? 'cs' : 'ci';
            var statusKey   = isProcessed ? 'VAS_290_Processed' : 'VAS_290_Drafted';

            var contractTypeTxt = data.contractTypeLabel || (!isAPContract(data)   // VAI154: escaped once, by frowPlain
                ? msg('VAS_290_AccountsReceivable') : msg('VAS_290_AccountsPayable'));

            var customerLoc = esc(data.billingLocationName || data.billingLocationAddress || '');
            var partnerLbl  = partnerLabels(data);

            var html =
                '<div class="vas_290_sc-identity">' +
                    '<div class="vas_290_sc-hero-top">' +
                        '<div style="min-width:0;">' +
                            '<p class="vas_290_sc-hero-no">' + esc(data.documentNo || '') + '</p>' +
                            '<p class="vas_290_sc-hero-ref" data-msgkey="VAS_290_ContractReference">' +
                                esc(msg('VAS_290_ContractReference')) + ': ' + esc(contractReferenceText(data) || '—') +
                                (data.orderDocumentNo ? ' · ' + esc(data.orderDocumentNo) : '') +
                            '</p>' +
                            '<div class="vas_290_sc-hero-val">' +
                                '<span class="vas_290_sc-hero-amt" id="vas_290_sc_hero_amt_' + widgetID + '"></span>' +
                                '<span class="vas_290_sc-hero-amt-lbl" id="vas_290_sc_hero_lbl_' + widgetID + '"></span>' +
                            '</div>' +
                        '</div>' +
                        '<div>' +
                            '<p class="vas_290_sc-hero-cust__lbl"' + msgKeyAttr(partnerLbl.roleKey) + '>' + esc(partnerLbl.role) + '</p>' +
                            '<p class="vas_290_sc-hero-cust__name" title="' + esc(data.bPartnerName || '') + '">' + esc(data.bPartnerName || '—') + '</p>' +
                            (customerLoc ? '<p class="vas_290_sc-hero-cust__loc">' + svgIcon('pin') + '<span>' + customerLoc + '</span></p>' : '') +
                        '</div>' +
                        '<div>' +
                            '<span class="vas_290_sc-chip ' + statusCls + '"' + msgKeyAttr(statusKey) + '>' + statusLabel + '</span>' +
                        '</div>' +
                    '</div>' +
                    '<div class="vas_290_sc-frows">' +
                        frowPlain(msg('VAS_290_StartDate'),    fmtDate(data.startDate), '', '', 'VAS_290_StartDate') +
                        frowPlain(msg('VAS_290_EndDate'),      fmtDate(data.endDate),   '', '', 'VAS_290_EndDate') +
                        frowPlain(msg('VAS_290_Validity'),     validityStr,             '', '', 'VAS_290_Validity', validityKey) +
                        frowPlain(msg('VAS_290_ContractType'), contractTypeTxt,         '', '', 'VAS_290_ContractType', contractTypeKey(data)) +
                    '</div>' +
                    actionButtonsHtml(data) +
                '</div>';

            setIdentityHtml(html);
            refreshHeroContractValue();
        }

        // ── Refresh contract-value label and amount in the hero header ───────────
        // Called after header loads and again after schedules load.
        // Monthly billing: label = VAS_290_PerScheduleContractTotalValue,
        //                  value = sum of each schedule row's grandTotal.
        // All other frequencies: label = VAS_290_TotalContractValue,
        //                        value = grandTotal from the contract header.
        // Null inputs are treated as 0 so the display never shows NaN or "—".
        // VAI154: on a price list with tax included the line amount already carries tax and surcharge
        function netLineAmount(d) {
            if (d.lineNetAmt == null || !d.isTaxIncluded) return d.lineNetAmt == null ? null : toNum(d.lineNetAmt);
            return toNum(d.lineNetAmt) - toNum(d.taxAmt) - toNum(d.surchargeAmt);
        }

        function refreshHeroContractValue() {
            var d = sectionState.header.data;
            if (!d) return;

            var amtEl = document.getElementById('vas_290_sc_hero_amt_' + widgetID);
            var lblEl = document.getElementById('vas_290_sc_hero_lbl_' + widgetID);
            if (!amtEl || !lblEl) return;

            var ccy       = d.currencyIsoCode || '';
            var prec      = (d.currencyPrecision != null) ? parseInt(d.currencyPrecision, 10) : 2;
            var isMonthly = String(d.frequencyName || '').toLowerCase().indexOf('month') >= 0;

            var displayLabel, displayAmt;

            if (isMonthly) {
                // Monthly: sum the net amount (excl. tax) of every schedule row loaded so far.
                // Using per-row totalAmt (not lineNetAmt × count) because individual
                // schedules can carry different amounts when discounts vary.
                var schedItems = (sectionState.schedules.loaded && sectionState.schedules.data && sectionState.schedules.data.items)
                    ? sectionState.schedules.data.items : [];
                var schedTotal = 0;
                // VAI154: on a price list with tax included TotalAmt carries the tax, so the taxable amount is added up
                for (var i = 0; i < schedItems.length; i++) { schedTotal += toNum(d.isTaxIncluded ? schedItems[i].taxableAmt : schedItems[i].totalAmt); }
                displayLabel = msg('VAS_290_TotalContractValue');
                displayAmt   = fmtMoney(schedTotal, ccy, prec);
            } else {
                // Yearly and all other frequencies: Line Net Amount (excl. tax)
                displayLabel = msg('VAS_290_TotalContractValue');
                displayAmt   = fmtMoney(netLineAmount(d), ccy, prec);
            }

            // VAI154: a drafted contract is worth all its invoices: GrandTotal x TotalInvoice
            if (!(d.processed === true || d.processed === 'Y')) {
                displayAmt = fmtMoney(toNum(d.grandTotal) * toNum(d.totalInvoice), ccy, prec);
            }

            amtEl.textContent = displayAmt;
            lblEl.textContent = displayLabel;
            lblEl.setAttribute('data-msgkey', 'VAS_290_TotalContractValue');
        }

        // ── Header actions: Generate Schedule / Generate Invoice / Renew ─────────
        // Availability comes from the server (data.canGenerateSchedule / canGenerateInvoice /
        // canRenew, derived from ScheduleContract, RenewContract and RenewalType); the server
        // re-checks the same rules when the action is run, so the buttons only mirror them.
        //   Generate Schedule : shown only while ScheduleContract = N
        //   Generate Invoice  : shown once ScheduleContract = Y
        //   Renew             : always shown, enabled only when ScheduleContract = Y,
        //                       RenewContract = N and RenewalType is not Automatic
        function actionButtonsHtml(data) {
            var h = '';
            if (data.canGenerateSchedule) {
                h += '<button type="button" class="vas_290_sc-btn bs" data-sc-action="GenerateSchedule" data-msgkey="VAS_290_GenerateSchedule">' +
                        svgIcon('refresh') + esc(msg('VAS_290_GenerateSchedule')) +
                     '</button>';
            }
            if (data.canGenerateInvoice) {
                h += '<button type="button" class="vas_290_sc-btn bs" data-sc-action="GenerateInvoice" data-msgkey="VAS_290_GenerateInvoice">' +
                        svgIcon('file') + esc(msg('VAS_290_GenerateInvoice')) +
                     '</button>';
            }
            h += '<button type="button" class="vas_290_sc-btn bs" data-sc-action="Renew" data-msgkey="VAS_290_Renew"' +
                    (data.canRenew ? '' : ' disabled aria-disabled="true"') + '>' +
                    svgIcon('cal') + esc(msg('VAS_290_Renew')) +
                 '</button>';
            return '<div class="vas_290_sc-id-actions">' + h + '</div>';
        }

        function showInfo(text) {
            if (window.VIS && VIS.ADialog && VIS.ADialog.info) VIS.ADialog.info('', '', text);
        }

        function showError(text) {
            if (window.VIS && VIS.ADialog && VIS.ADialog.error) VIS.ADialog.error('', '', text);
        }

        function setActionBusy(busy) {
            actionBusy = busy;
            if ($root) $root.find('[data-sc-action]').prop('disabled', busy);
        }

        // Repaint the hosting window's CURRENT record so the header fields the process changed
        // (Processed, Schedule Contract, Renew Contract, ...) are not stale in the form.
        function refreshHostTab() {
            try {
                var t = $self.curTab;
                if (!t) return;
                if (typeof t.dataRefresh === 'function') { t.dataRefresh(); return; }
                if (typeof t.dataRefreshAll === 'function') t.dataRefreshAll();
            } catch (e) { if (window.console) console.log(e); }
        }

        // Re-read the header (and, through afterHeaderLoad, the schedules) for the same contract.
        // loadContract() is not used because it ignores a reload of the already-loaded contract.
        function reloadPanel() {
            if (!currentCtrId) return;
            abortAll();
            fetchSection('header', 'GetContractOverview', {}, afterHeaderLoad);
        }

        function headerActionAllowed(action, data) {
            if (!data || data.error || !data.id) return false;
            if (action === 'GenerateSchedule') return !!data.canGenerateSchedule;
            if (action === 'GenerateInvoice')  return !!data.canGenerateInvoice;
            if (action === 'Renew')            return !!data.canRenew;
            return false;
        }

        function executeHeaderAction(action, contractId) {
            setActionBusy(true);
            $.ajax({
                url:   VIS.Application.contextUrl + 'VAS/VAS_290_ServiceContractRightPanel/RunContractAction',
                type:  'POST',
                data:  { contractId: contractId, actionName: action },
                async: true,
                success: function (raw) {
                    var res = null;
                    try { res = (typeof raw === 'string') ? jQuery.parseJSON(raw) : raw; } catch (e) { res = null; }
                    setActionBusy(false);
                    if (res && res.success) {
                        refreshHostTab();
                        reloadPanel();
                        showInfo(res.message || msg('VAS_290_ActionDone'));
                    } else {
                        // Reload as well: a refused action usually means the panel was stale.
                        reloadPanel();
                        showError((res && res.message) || msg('VAS_290_ActionFailed'));
                    }
                },
                error: function () {
                    setActionBusy(false);
                    showError(msg('VAS_290_ActionFailed'));
                }
            });
        }

        function runHeaderAction(action) {
            var d = sectionState.header.data;
            if (actionBusy || !headerActionAllowed(action, d)) return;

            var question;
            if (action === 'GenerateSchedule') {
                question = msg('VAS_290_ConfirmGenerateSchedule');
            } else if (action === 'GenerateInvoice') {
                question = msg('VAS_290_ConfirmGenerateInvoice');
            } else {
                question = msg('VAS_290_ConfirmRenew');
            }

            // Platform confirmation dialog, with the question passed as resolved text so an
            // unseeded message key can never surface in the dialog.
            if (window.VIS && VIS.ADialog && typeof VIS.ADialog.confirm === 'function') {
                VIS.ADialog.confirm('', true, question, msg('VAS_290_Confirm'), function (ok) {
                    if (ok) executeHeaderAction(action, d.id);
                });
            } else {
                showError(question);
            }
        }

        // ── Zoom to Invoice window ────────────────────────────────────────────
        // AR contracts open the AR invoice window, AP contracts the AP (vendor) one. The window
        // is resolved by name through the shared VAS.ZoomUtil (new VAS_* window name first, then
        // the standard one), as the other VAS panels do. The old table-level lookup
        // (AD_Table.AD_Window_ID) always returned the AR window, whatever the contract type.
        //   Fallback: VIS.ZoomTarget.getZoomAD_Window_ID with the sales flag.
        var INVOICE_WINDOW_AR     = 'VAS_ARInvoice';
        var INVOICE_WINDOW_AR_OLD = 'Invoice (Customer)';
        var INVOICE_WINDOW_AP     = 'VAS_APInvoice';
        var INVOICE_WINDOW_AP_OLD = 'Invoice (Vendor)';

        function openInvoice(invoiceId, isSOTrx) {
            if (!invoiceId || +invoiceId <= 0 || !window.VIS) return;

            function startWindow(windowId) {
                if (windowId > 0 && VIS.viewManager && typeof VIS.viewManager.startWindow === 'function') {
                    var q = (VIS.Query && VIS.Query.prototype && typeof VIS.Query.prototype.getEqualQuery === 'function')
                        ? VIS.Query.prototype.getEqualQuery('C_Invoice_ID', +invoiceId)
                        : null;
                    VIS.viewManager.startWindow(windowId, q);
                }
            }

            function zoomFallback() {
                var wid = 0;
                if (VIS.ZoomTarget && typeof VIS.ZoomTarget.getZoomAD_Window_ID === 'function') {
                    try { wid = VIS.ZoomTarget.getZoomAD_Window_ID('C_Invoice', 0, null, !!isSOTrx) || 0; } catch (e) {}
                }
                startWindow(wid);
            }

            // VAI154: the Zoom Screen Setting for Forms decides first
            function byName() {
                if (window.VAS && VAS.ZoomUtil && typeof VAS.ZoomUtil.zoomToRecord === 'function') {
                    VAS.ZoomUtil.zoomToRecord('C_Invoice_ID', +invoiceId, 0,
                            isSOTrx ? INVOICE_WINDOW_AR     : INVOICE_WINDOW_AP,
                            isSOTrx ? INVOICE_WINDOW_AR_OLD : INVOICE_WINDOW_AP_OLD)
                        .done(function (usedWindowId) {
                            // 0 = no window found by name, so nothing opened: try the framework lookup
                            if (!usedWindowId) zoomFallback();
                        });
                } else {
                    zoomFallback();
                }
            }
            $.ajax({
                url:  VIS.Application.contextUrl + 'VAS/VAS_290_ServiceContractRightPanel/GetConfiguredWindowId',
                type: 'POST',
                data: { fields: isSOTrx ? INVOICE_WINDOW_AR : INVOICE_WINDOW_AP },
                success: function (raw) {
                    var id = 0;
                    try { id = parseInt(typeof raw === 'string' ? JSON.parse(raw) : raw, 10) || 0; } catch (e) {}
                    if (id > 0) startWindow(id); else byName();
                },
                error: function () { byName(); }
            });
        }

        // ── Render all sections from header data ──────────────────────────────
        function renderHeaderSections(data) {
            renderIdentity(data);
            if (!data || data.error) return;
            renderCustomerSection(data);
            renderContractDetailsSection(data);
            renderProductPricingSection(data);
            renderBillingSection(data);
            renderRenewalSection(data);
        }

        // ── Section 2: Customer Details ───────────────────────────────────────
        function renderCustomerSection(data) {
            var ccy  = esc(data.currencyIsoCode || '');
            var partnerLbl = partnerLabels(data);

            // Section title was drawn before the data (and so the contract type) was known
            var titleEl = $root ? $root.find('#' + secHeadId('customer') + ' .vas_290_sc-sec__title')[0] : null;
            if (titleEl) {
                titleEl.innerHTML = svgIcon('user') + esc(partnerLbl.details);
                titleEl.setAttribute('data-msgkey', partnerLbl.detailsKey);
            }

            var body =
                '<div class="vas_290_sc-frows">' +
                    frowPlain(partnerLbl.name, data.bPartnerName, '', '', partnerLbl.nameKey) +
                    frowPlain(msg('VAS_290_Location'),     data.billingLocationName || data.billingLocationAddress || '—', '', '', 'VAS_290_Location') +
                    frowPlain(msg('VAS_290_AccountType'),  data.contractTypeLabel || (!isAPContract(data) ? msg('VAS_290_AccountsReceivable') : msg('VAS_290_AccountsPayable')), '', '', 'VAS_290_AccountType', contractTypeKey(data)) +
                    frowPlain(msg('VAS_290_Currency'),     (data.currencyIsoCode ? data.currencyIsoCode + (data.currencySymbol ? ' (' + data.currencySymbol + ')' : '') : '—'), '', '', 'VAS_290_Currency') +
                    frowPlain(msg('VAS_290_PaymentTerm'),  data.paymentTermName, '', '', 'VAS_290_PaymentTerm') +
                    frowPlain(msg('VAS_290_PriceList'),    data.priceListName, '', '', 'VAS_290_PriceList') +
                '</div>';

            setSecBodyHtml('customer', body);
            updateSectionSum('customer', decodeText(data.billingLocationName || data.billingLocationAddress || ''));
        }

        // ── Section 3: Contract Details ───────────────────────────────────────
        function renderContractDetailsSection(data) {
            // One reference field, shared with the hero line (see contractReferenceText).
            var refContractTxt = contractReferenceText(data);

            var body =
                '<div class="vas_290_sc-frows">' +
                    frowPlain(msg('VAS_290_ContractType'),      data.contractTypeLabel || (!isAPContract(data) ? msg('VAS_290_AccountsReceivable') : msg('VAS_290_AccountsPayable')), '', '', 'VAS_290_ContractType', contractTypeKey(data)) +
                    frowPlain(msg('VAS_290_ContractReference'),  refContractTxt, '', '', 'VAS_290_ContractReference') +
                    frowPlain(msg('VAS_290_StartDate'),          fmtDate(data.startDate), '', '', 'VAS_290_StartDate') +
                    frowPlain(msg('VAS_290_EndDate'),            fmtDate(data.endDate), '', '', 'VAS_290_EndDate') +
                    frowPlain(msg('VAS_290_SourceOrder'),        data.orderDocumentNo, '', '', 'VAS_290_SourceOrder') +
                    frowPlain(msg('VAS_290_OrderLine'),          data.orderLineDisplay || (data.orderLineNo ? (data.orderLineNo + (data.orderDescription ? ' — ' + data.orderDescription : '')) : '—'), '', '', 'VAS_290_OrderLine') +
                    frow(msg('VAS_290_Description'), esc(data.description || '—'), '', 'span-full stacked', 'VAS_290_Description') +
                '</div>';

            setSecBodyHtml('contractDetails', body);
            updateSectionSum('contractDetails', decodeText(refContractTxt));
        }

        // ── Section 4: Product and Pricing ────────────────────────────────────
        function renderProductPricingSection(data) {
            var ccy  = data.currencyIsoCode;
            var prec = (data.currencyPrecision != null) ? parseInt(data.currencyPrecision, 10) : 2;
            // Per Schedule Contract Value = what one schedule is worth: line net amount + tax +
            // surcharge, i.e. the contract's grand total (the same figure as each schedule's Total).
            var body =
                '<div class="vas_290_sc-frows">' +
                    frowPlain(msg('VAS_290_Product'),        data.productName, '', 'span-full', 'VAS_290_Product') +
                    frowPlain(msg('VAS_290_UnitOfMeasure'),  data.uomName, '', '', 'VAS_290_UnitOfMeasure') +
                    frowPlain(msg('VAS_290_Attribute'),      data.attributeDisplay, '', '', 'VAS_290_Attribute') +
                    frowPlain(msg('VAS_290_Price'),          fmtMoney(data.priceEntered,   ccy, prec), '', '', 'VAS_290_Price') +
                    frowPlain(msg('VAS_290_ListPrice'),      fmtMoney(data.priceListAmount, ccy, prec), '', '', 'VAS_290_ListPrice') +
                    frowPlain(msg('VAS_290_Discount'),       (data.discount != null ? fmtPercent(data.discount) : '—'), '', '', 'VAS_290_Discount') +
                    frowPlain(msg('VAS_290_LineNetAmount'),  fmtMoney(netLineAmount(data), ccy, prec), '', '', 'VAS_290_LineNetAmount') +
                    frowPlain(msg('VAS_290_TaxAmount'),      fmtMoney(data.taxAmt,         ccy, prec), '', '', 'VAS_290_TaxAmount') +
                    frowPlain(msg('VAS_290_SurchargeAmount'), fmtMoney(data.surchargeAmt, ccy, prec), '', '', 'VAS_290_SurchargeAmount') +
                    frowPlain(msg('VAS_290_PerScheduleContractValue'), fmtMoney(data.grandTotal, ccy, prec), 'va', 'span-full', 'VAS_290_PerScheduleContractValue') +
                '</div>';

            setSecBodyHtml('productPricing', body);
            updateSectionSum('productPricing', decodeText(fmtMoney(data.grandTotal, ccy, prec)));
        }

        // ── Section 5: Billing ────────────────────────────────────────────────
        function renderBillingSection(data) {
            var ccy       = data.currencyIsoCode;
            var prec      = (data.currencyPrecision != null) ? parseInt(data.currencyPrecision, 10) : 2;
            var schedules = (sectionState.schedules.loaded && sectionState.schedules.data)
                ? (sectionState.schedules.data.items || []) : [];
            var summary   = getBillingSummary(schedules);

            // Total invoiced: the sum of the invoices generated for the contract, read from the
            // invoices themselves (server). Only if that is unavailable, fall back to the invoices
            // linked from the schedules; '—' until those are loaded so a wrong 0 never flashes.
            var invoicedTxt = (data.invoicedTotal != null)
                ? fmtMoney(data.invoicedTotal, ccy, prec)
                : (sectionState.schedules.loaded ? fmtMoney(summary.invoicedTotal, ccy, prec) : '—');

            var statusCls = summary.status === 'VAS_290_FullyBilled' ? 'cs'
                : summary.status === 'VAS_290_PartiallyBilled' ? 'cs'
                : summary.status === 'VAS_290_NotYetBilled' ? 'cw'
                : 'cn';

            var body =
                '<div class="vas_290_sc-frows">' +
                    frowPlain(msg('VAS_290_BillingFrequency'), data.frequencyName || '—', '', '', 'VAS_290_BillingFrequency') +
                    frowPlain(msg('VAS_290_NoOfSchedules'),    fmtInt(summary.count), '', '', 'VAS_290_NoOfSchedules') +
                    frowPlain(msg('VAS_290_TotalInvoiced'),    invoicedTxt, '', '', 'VAS_290_TotalInvoiced') +
                    frow(msg('VAS_290_InvoiceStatus'), chip(summary.status, statusCls), '', '', 'VAS_290_InvoiceStatus') +
                '</div>';

            setSecBodyHtml('billing', body);
            updateSectionSum('billing', decodeText(data.frequencyName || ''));
        }

        // ── Section 6: Renewal and Cancellation ──────────────────────────────
        function renderRenewalSection(data) {
            var pendingMonths = calculatePendingMonths(data.endDate);
            var pendingTxt = pendingMonths === null ? '—'
                : fmtInt(pendingMonths) + ' ' + msg('VAS_290_Months');
            var pendingKey = pendingMonths === null ? '' : 'VAS_290_Months';

            var renewalCls = (data.renewalTypeLabel || '').toLowerCase().indexOf('auto') >= 0 ? 'vs' : '';

            // The notice period only applies to automatic renewal, so it is hidden for Manual
            // (compared on the code, not the translated label).
            var isManualRenewal = data.renewalType === 'M';

            var body =
                '<div class="vas_290_sc-frows">' +
                    frow(msg('VAS_290_RenewalType'),    esc(data.renewalTypeLabel || data.renewalType || '—'), renewalCls, '', 'VAS_290_RenewalType') +
                    frowPlain(msg('VAS_290_PendingMonths'),  pendingTxt, '', '', 'VAS_290_PendingMonths', pendingKey) +
                    (isManualRenewal ? '' : frowPlain(msg('VAS_290_NoticeDays'), data.cancelBeforeDays != null ? fmtInt(data.cancelBeforeDays) : '—', '', '', 'VAS_290_NoticeDays')) +
                '</div>';

            setSecBodyHtml('renewal', body);
            updateSectionSum('renewal', decodeText(data.renewalTypeLabel || data.renewalType || ''));
        }

        // ── Section 7: Contract Schedule ──────────────────────────────────────
        function renderScheduleSection(schedData) {
            // Surface any server-side error (e.g. SQL exception) instead of showing empty state.
            if (schedData && schedData.error) {
                setSecBodyHtml('schedule', errorState(function () {
                    fetchSection('schedules', 'GetContractSchedules', {}, null);
                }));
                updateSectionSum('schedule', '');
                return;
            }
            var items = (schedData && schedData.items) ? schedData.items : [];
            var d     = sectionState.header.data;
            var ccy   = d ? d.currencyIsoCode : '';
            var prec  = (d && d.currencyPrecision != null) ? parseInt(d.currencyPrecision, 10) : 2;
            // Footer totals follow the schedules that were created (every page, not only the
            // visible one) - not the contract header, whose amounts are for a single period.
            var total     = 0;
            var tax       = 0;
            var surcharge = 0;
            for (var s = 0; s < items.length; s++) {
                total     += toNum(items[s].grandTotal);
                tax       += toNum(items[s].taxAmt);
                surcharge += toNum(items[s].surchargeAmt);
            }
            // The Surcharge column (and footer figure) only appears when a schedule has one.
            var hasSurcharge = surcharge > 0;
            var surCls       = hasSurcharge ? ' vas_290_sc-dg--sur' : '';

            if (items.length === 0) {
                setSecBodyHtml('schedule', '<div class="vas_290_sc-empty-row" data-msgkey="VAS_290_NoSchedulesAvailable">' + esc(msg('VAS_290_NoSchedulesAvailable')) + '</div>');
                updateSectionSum('schedule', '');
                // Refresh billing section status now that schedules are known
                if (d) renderBillingSection(d);
                // Update hero label/value — Monthly with 0 schedules should show 0, not stale data
                refreshHeroContractValue();
                return;
            }

            // Refresh billing section with actual schedule data
            if (d) renderBillingSection(d);

            var pages = Math.max(1, Math.ceil(items.length / SCHED_PER_PAGE));
            if (schedPage > pages - 1) schedPage = pages - 1;
            var from  = schedPage * SCHED_PER_PAGE;
            var slice = items.slice(from, from + SCHED_PER_PAGE);

            var statusIcon = { Invoiced: ['check', 't-success'], Due: ['clock', 't-warn'], Scheduled: ['cal', 't-info'] };
            var statusCls  = { Invoiced: 'cs', Due: 'cw', Scheduled: 'cn' };
            var statusMsgKey = { Invoiced: 'VAS_290_Invoiced', Due: 'VAS_290_Due', Scheduled: 'VAS_290_Scheduled' };

            var head =
                '<div class="vas_290_sc-dg-head' + surCls + '">' +
                    '<span class="vas_290_sc-cell"></span>' +
                    '<span class="vas_290_sc-cell" data-msgkey="VAS_290_PeriodStart">' + esc(msg('VAS_290_PeriodStart')) + '</span>' +
                    '<span class="vas_290_sc-cell" data-msgkey="VAS_290_PeriodEnd">' + esc(msg('VAS_290_PeriodEnd')) + '</span>' +
                    '<span class="vas_290_sc-cell rt" data-msgkey="VAS_290_Amount">' + esc(msg('VAS_290_Amount')) + '</span>' +
                    '<span class="vas_290_sc-cell rt" data-msgkey="VAS_290_Tax">' + esc(msg('VAS_290_Tax')) + '</span>' +
                    (hasSurcharge ? '<span class="vas_290_sc-cell rt" data-msgkey="VAS_290_Surcharge">' + esc(msg('VAS_290_Surcharge')) + '</span>' : '') +
                    '<span class="vas_290_sc-cell rt" data-msgkey="VAS_290_Total">' + esc(msg('VAS_290_Total')) + '</span>' +
                    '<span class="vas_290_sc-cell" data-msgkey="VAS_290_BillingStatus">' + esc(msg('VAS_290_BillingStatus')) + '</span>' +
                '</div>';

            // isSOTrx determined from header: AR contracts produce Sales Invoices, AP (ASP) ones
            // Vendor invoices, so the zoom opens the matching invoice window.
            var hdrIsSOTrx = isAPContract(d) ? 'N' : 'Y';

            var body = '';
            for (var i = 0; i < slice.length; i++) {
                var r = slice[i];
                var st  = r.billingStatus || 'Scheduled';
                var ico = statusIcon[st]  || ['cal', 't-info'];
                var cls = statusCls[st]   || 'cn';
                var lbl = statusMsgKey[st] || 'VAS_290_Scheduled';
                // Amount column = taxable amount (Total - Tax - Surcharge, computed server-side)
                var taxable = (r.taxableAmt != null) ? r.taxableAmt : r.totalAmt;

                // Invoiced rows are clickable — they carry the invoice ID and open C_Invoice
                var isInvoiced  = (st === 'Invoiced' && r.cInvoiceId && +r.cInvoiceId > 0);
                var rowLinkAttr = isInvoiced
                    ? ' data-open-invoice="' + esc(r.cInvoiceId) + '" data-sotrx="' + (r.invoiceIsSOTrx || hdrIsSOTrx) + '"' +
                      ' tabindex="0" role="button"' + msgKeyAttr(lbl) + ' aria-label="' + esc(msg(lbl)) +
                      (r.invoiceDocumentNo ? ' ' + r.invoiceDocumentNo : '') + '"'
                    : '';
                var rowCls = 'vas_290_sc-dg-row' + (isInvoiced ? ' vas_290_sc-dg-row--link' : '') + surCls;

                // Status chip: for invoiced rows append a tiny external-link icon
                var chipHtml = chip(lbl, cls);
                if (isInvoiced) {
                    chipHtml += '<span class="vas_290_sc-zoom-ico" aria-hidden="true">' + svgIcon('extLink') + '</span>';
                }

                body +=
                    '<div class="' + rowCls + '"' + rowLinkAttr + '>' +
                        '<span class="vas_290_sc-cell ico ' + ico[1] + '"' + msgKeyAttr(lbl) + ' title="' + esc(msg(lbl)) + '">' + svgIcon(ico[0]) + '</span>' +
                        '<span class="vas_290_sc-cell cp" title="' + esc(fmtDate(r.fromDate)) + '">' + esc(fmtDate(r.fromDate)) + '</span>' +
                        '<span class="vas_290_sc-cell" title="' + esc(fmtDate(r.endDate)) + '">'  + esc(fmtDate(r.endDate))  + '</span>' +
                        '<span class="vas_290_sc-cell rt" title="' + esc(fmtMoney(taxable, ccy, prec)) + '">' + esc(fmtMoney(taxable, ccy, prec)) + '</span>' +
                        '<span class="vas_290_sc-cell rt" title="' + esc(fmtMoney(r.taxAmt,     ccy, prec)) + '">' + esc(fmtMoney(r.taxAmt,     ccy, prec)) + '</span>' +
                        (hasSurcharge ? '<span class="vas_290_sc-cell rt" title="' + esc(fmtMoney(r.surchargeAmt, ccy, prec)) + '">' + esc(fmtMoney(r.surchargeAmt, ccy, prec)) + '</span>' : '') +
                        '<span class="vas_290_sc-cell rt ce" title="' + esc(fmtMoney(r.grandTotal, ccy, prec)) + '">' + esc(fmtMoney(r.grandTotal, ccy, prec)) + '</span>' +
                        '<span class="vas_290_sc-cell chc"' + msgKeyAttr(lbl) + ' title="' + esc(msg(lbl)) + (r.invoiceDocumentNo ? ' · ' + r.invoiceDocumentNo : '') + '">' +
                            chipHtml +
                        '</span>' +
                    '</div>';
            }

            var foot =
                '<div class="vas_290_sc-dg-foot">' +
                    '<span class="vas_290_sc-dg-foot__lbl"' +
                        msgKeyAttr('VAS_290_Total', 'VAS_290_Schedules', 'VAS_290_Tax', hasSurcharge ? 'VAS_290_Surcharge' : '') + '>' +
                        esc(msg('VAS_290_Total')) + ' · ' + fmtInt(items.length) + ' ' + esc(msg('VAS_290_Schedules')) +
                        ' · ' + esc(msg('VAS_290_Tax')) + ' ' + esc(fmtMoney(tax, ccy, prec)) +
                        (hasSurcharge ? ' · ' + esc(msg('VAS_290_Surcharge')) + ' ' + esc(fmtMoney(surcharge, ccy, prec)) : '') +
                    '</span>' +
                    '<span class="vas_290_sc-dg-foot__total">' + esc(fmtMoney(total, ccy, prec)) + '</span>' +
                '</div>';

            var pager = '';
            if (pages > 1) {
                var pgPrevId = 'vas_290_sc_pgprev_' + widgetID;
                var pgNextId = 'vas_290_sc_pgnext_' + widgetID;
                pager =
                    '<div class="vas_290_sc-pager">' +
                        '<span class="vas_290_sc-pager__info" data-msgkey="VAS_290_Showing, VAS_290_Of">' +
                            esc(msg('VAS_290_Showing')) + ' ' + fmtInt(from + 1) + '–' + fmtInt(from + slice.length) +
                            ' ' + esc(msg('VAS_290_Of')) + ' ' + fmtInt(items.length) +
                        '</span>' +
                        '<span class="vas_290_sc-pager__ctl">' +
                            '<button class="vas_290_sc-pgbtn" id="' + pgPrevId + '" data-msgkey="VAS_290_PreviousPage" aria-label="' + esc(msg('VAS_290_PreviousPage')) + '"' +
                                    (schedPage === 0 ? ' disabled' : '') + '>' +
                                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' + ICONS.chevL + '</svg>' +
                            '</button>' +
                            '<span>' + fmtInt(schedPage + 1) + ' / ' + fmtInt(pages) + '</span>' +
                            '<button class="vas_290_sc-pgbtn" id="' + pgNextId + '" data-msgkey="VAS_290_NextPage" aria-label="' + esc(msg('VAS_290_NextPage')) + '"' +
                                    (schedPage >= pages - 1 ? ' disabled' : '') + '>' +
                                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' + ICONS.chevR + '</svg>' +
                            '</button>' +
                        '</span>' +
                    '</div>';
                setTimeout(function () {
                    var prev = document.getElementById(pgPrevId);
                    var next = document.getElementById(pgNextId);
                    if (prev) prev.addEventListener('click', function (e) { e.stopPropagation(); schedPage--; renderSec('schedules'); });
                    if (next) next.addEventListener('click', function (e) { e.stopPropagation(); schedPage++; renderSec('schedules'); });
                }, 0);
            }

            setSecBodyHtml('schedule', head + body + foot + pager);
            updateSectionSum('schedule', (d && d.frequencyName ? d.frequencyName + ' · ' : '') + fmtInt(items.length) + ' ' + msg('VAS_290_Schedules'), 'VAS_290_Schedules');
            // Update hero label/value with final schedule count (Monthly: count × lineNetAmt)
            refreshHeroContractValue();
        }

        // ── Update section summary text ───────────────────────────────────────
        function updateSectionSum(name, text, msgKey) {
            var headEl = $root ? $root.find('#' + secHeadId(name))[0] : null;
            if (!headEl) return;
            var sumEl = headEl.querySelector('.vas_290_sc-sec__sum');
            if (!sumEl) return;
            sumEl.textContent = text || '';
            if (msgKey) sumEl.setAttribute('data-msgkey', msgKey);
            else sumEl.removeAttribute('data-msgkey');
        }

        // ── Build the static DOM skeleton ─────────────────────────────────────
        function buildBodyHtml() {
            var wid = widgetID;
            var hd  = sectionState.header.data;
            var d   = hd || {};

            // Sections 2-7: built with buildSection helper after data loads.
            // Pre-build skeletons so content divs exist for renderSec to target.
            return (
                '<div id="vas_290_sc_identity_' + wid + '"></div>' +

                buildSection('customer',        'VAS_290_CustomerDetails',         'user',    '', skelLines(3)) +
                buildSection('contractDetails', 'VAS_290_ContractDetails',          'file',    '', skelLines(3)) +
                buildSection('productPricing',  'VAS_290_ProductAndPricing',        'cash',    '', skelLines(4)) +
                buildSection('billing',         'VAS_290_Billing',                  'cal',     '', skelLines(2)) +
                buildSection('renewal',         'VAS_290_RenewalAndCancellation',   'refresh', '', skelLines(2)) +
                buildSection('schedule',        'VAS_290_ContractSchedule',         'cash',    '', skelLines(3))
            );
        }

        // ── No-selection placeholder ──────────────────────────────────────────
        function renderNoSelectionState() {
            var bodyEl = $root ? $root.find('#vas_290_sc_body_' + widgetID)[0] : null;
            if (bodyEl) bodyEl.innerHTML = emptyState('VAS_290_NoContractSelected');
        }

        // ── Abort all pending XHR ─────────────────────────────────────────────
        function abortAll() {
            for (var sec in pendingXhr) {
                if (!pendingXhr.hasOwnProperty(sec)) continue;
                if (pendingXhr[sec] && pendingXhr[sec].readyState !== 4) {
                    try { pendingXhr[sec].abort(); } catch (e) { /* ignore */ }
                }
            }
            pendingXhr = {};
        }

        // VAI154: window -> panel. A changed -> unchanged step (a save) on the shown record reloads the panel.
        var tabWasChanged = false, tabTimer = null;
        this.tabDataListener = {
            dataStatusChanged: function (e) {
                try {
                    if (!$self.curTab || !currentCtrId) return;
                    var rid = (typeof $self.curTab.getRecord_ID === 'function') ? (+$self.curTab.getRecord_ID() || 0) : 0;
                    if (rid !== currentCtrId) { tabWasChanged = false; return; }
                    if (e && typeof e.getIsChanged === 'function' && e.getIsChanged()) { tabWasChanged = true; return; }
                    if (!tabWasChanged || (e && typeof e.getIsError === 'function' && e.getIsError())) return;
                } catch (ex) { return; }
                tabWasChanged = false;
                clearTimeout(tabTimer);
                tabTimer = setTimeout(reloadPanel, 300);
            }
        };

        this.cleanup = function () {
            abortAll();
            currentCtrId = 0;
        };

        this.clear = function () {
            abortAll();
            currentCtrId = 0;
            schedPage    = 0;
            sectionState.header    = { loading: false, error: null, data: null, loaded: false };
            sectionState.schedules = { loading: false, error: null, data: null, loaded: false };
            if ($root) renderNoSelectionState();
        };

        // ── After header loads: render identity + sections 2-6 then fetch schedules ──
        function afterHeaderLoad(data) {
            renderHeaderSections(data);
            // Trigger schedule load immediately after header so billing section
            // can update its summary once schedules are also available
            fetchSection('schedules', 'GetContractSchedules', {}, null);
        }

        // ── Public: load a specific contract ─────────────────────────────────
        this.loadContract = function (contractId) {
            var newId = parseInt(contractId, 10) || 0;
            if (newId === currentCtrId) return;
            abortAll();
            currentCtrId = newId;
            schedPage    = 0;

            if (!newId) { renderNoSelectionState(); return; }

            // Restore section shells so callbacks have their target divs
            var $body = $root.find('#vas_290_sc_body_' + widgetID);
            $body.html(buildBodyHtml());
            wireSectionToggles();

            // Scroll to top on record change
            var bodyEl = $body[0];
            if (bodyEl) {
                bodyEl.scrollTop = 0;
                setTimeout(function () { if (bodyEl) bodyEl.scrollTop = 0; }, 0);
                setTimeout(function () { if (bodyEl) bodyEl.scrollTop = 0; }, 150);
            }

            fetchSection('header', 'GetContractOverview', {}, afterHeaderLoad);
        };

        // ── Initialize ────────────────────────────────────────────────────────
        this.Initialize = function () {
            loadMessages();
            widgetID = (this.widgetInfo && this.widgetInfo.AD_UserHomeWidgetID)
                ? this.widgetInfo.AD_UserHomeWidgetID
                : ($self.windowNo || 0);

            var wid = widgetID;

            $root = $(
                '<div class="vas_290_sc-shell" id="vas_290_sc_shell_' + wid + '">' +
                    '<div class="vas_290_sc-panel">' +
                        '<div class="vas_290_sc-body" id="vas_290_sc_body_' + wid + '" aria-live="polite" aria-busy="false">' +
                        '</div>' +
                    '</div>' +
                '</div>'
            );

            // Delegated click: invoiced schedule rows → zoom to C_Invoice window.
            // Wired once on $root so it survives every re-render of the schedule grid.
            $root.on('click', '[data-open-invoice]', function (e) {
                e.stopPropagation();
                var invoiceId = +$(this).attr('data-open-invoice') || 0;
                var isSOTrx   = $(this).attr('data-sotrx') === 'Y';
                openInvoice(invoiceId, isSOTrx);
            });
            $root.on('keydown', '[data-open-invoice]', function (e) {
                if (e.which !== 13 && e.which !== 32) return;
                e.preventDefault();
                e.stopPropagation();
                var invoiceId = +$(this).attr('data-open-invoice') || 0;
                var isSOTrx   = $(this).attr('data-sotrx') === 'Y';
                openInvoice(invoiceId, isSOTrx);
            });

            // Delegated click for the header action buttons - wired once on $root so it
            // survives every re-render of the hero card.
            $root.on('click', '[data-sc-action]', function (e) {
                e.stopPropagation();
                if (this.disabled) return;
                runHeaderAction($(this).attr('data-sc-action'));
            });

            // Initial empty state
            renderNoSelectionState();
        };

        this.getRoot = function () { return $root; };
    };

    // ── Prototype ─────────────────────────────────────────────────────────────

    /** Tab panel interface — called by the framework when the panel first opens */
    VAS.VAS_290_ServiceContractRightPanel.prototype.startPanel = function (windowNo, curTab) {
        this.windowNo = windowNo;
        this.curTab   = curTab;
        this.table_ID = curTab ? curTab.getAD_Table_ID() : 0;
        this.Initialize();
        // VAI154: changes saved on the window refresh the panel
        if (curTab && typeof curTab.addDataStatusListener === 'function') {
            try { curTab.addDataStatusListener(this.tabDataListener); } catch (e) { }
        }
    };

    /** Tab panel interface — called on every record navigation */
    VAS.VAS_290_ServiceContractRightPanel.prototype.refreshPanelData = function (recordID, selectedRow) {
        if (selectedRow === undefined || recordID <= 0) { this.clear(); return; }
        this.record_ID   = recordID;
        this.selectedRow = selectedRow;
        this.loadContract(recordID);
    };

    /** Tab panel interface — called on panel resize */
    VAS.VAS_290_ServiceContractRightPanel.prototype.sizeChanged = function (width) {
        this.panelWidth = width;
    };

    /** Dashboard widget interface */
    VAS.VAS_290_ServiceContractRightPanel.prototype.widgetSizeChange = function (width) {
        this.panelWidth = width;
    };

    VAS.VAS_290_ServiceContractRightPanel.prototype.refreshWidget = function () { };

    /** Dashboard widget init */
    VAS.VAS_290_ServiceContractRightPanel.prototype.init = function (windowNo, frame) {
        this.frame      = frame;
        this.widgetInfo = frame.widgetInfo;
        this.windowNo   = windowNo;
        this.Initialize();
        this.frame.getContentGrid().append(this.getRoot());
    };

    VAS.VAS_290_ServiceContractRightPanel.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) this.listener.widgetFirevalueChanged(value);
    };

    VAS.VAS_290_ServiceContractRightPanel.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_290_ServiceContractRightPanel.prototype.dispose = function () {
        if (typeof this.cleanup === 'function') this.cleanup();
        if (this.curTab && typeof this.curTab.removeDataStatusListener === 'function') {
            try { this.curTab.removeDataStatusListener(this.tabDataListener); } catch (e) { }
        }
        if (this.frame) this.frame.dispose();
        this.record_ID = this.table_ID = 0;
        this.curTab = this.frame = this.windowNo = null;
    };

})(VAS, jQuery);
