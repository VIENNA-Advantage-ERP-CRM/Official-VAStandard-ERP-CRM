/**
 * Current Cash — Cash Journal
 * Purpose - Shows the latest ending balance for the selected Cash Book / Drawer.
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────
 *  #  | Current Text                         | Message Key
 * ----+--------------------------------------+--------------------------------
 *  1  | Cash on hand (widget title)          | VAS_050_WidgetTitle
 *  2  | Drawer                               | VAS_050_Drawer
 *  3  | Live                                 | VAS_050_Live
 *  4  | Loading                              | VAS_050_Loading
 *  5  | No Data Found                        | VAS_050_NoData
 *  6  | Unable to load current cash          | VAS_050_LoadError
 *  7  | short of float                       | VAS_050_ShortOfFloat
 *  8  | cash on hand                         | VAS_050_CashOnHand
 *  9  | no cash left                         | VAS_050_NoCashLeft
 * 10  | Session Expired                      | VAS_050_SessionExpired
 * 11  | Cash Book Balance History            | VAS_050_DialogTitle
 * 12  | Journals for the selected cash book  | VAS_050_DialogSubtitle
 *     | of last 15 days                      |
 * 13  | Document No.                         | VAS_050_DocumentNo
 * 14  | Beginning Balance                    | VAS_050_BeginningBalance
 * 15  | Ending Balance                       | VAS_050_EndingBalance
 * 16  | Status                               | VAS_050_Status
 * 17  | Statement Difference                 | VAS_050_StatementDifference
 * 18  | Currency                             | VAS_050_Currency
 * 19  | Close                                | VAS_050_Close
 * 20  | No cash journals found               | VAS_050_NoJournals
 * 21  | journal                              | VAS_050_Journal
 * 22  | journals                             | VAS_050_Journals
 * 23  | Showing                              | VAS_050_Showing
 * 24  | of                                   | VAS_050_Of
 * 25  | Previous                             | VAS_050_Previous
 * 26  | Next                                 | VAS_050_Next
 * ─────────────────────────────────────────────────────────────────────
 */


; VAS = window.VAS || {};

; (function (VAS, $) {

    /**
     * Creates a single ResizeObserver that monitors the dashboard container's
     * width. Whenever the container is resized, it updates the global CSS
     * variable '--dash-inline-size' with the container's current width (in px),
     * so the widget title/header clamp() tracks the dashboard width rather than
     * the viewport. One observer per document is sufficient — every widget reads
     * the same var.
     */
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

    VAS.VAS_050_CurrentCashForCashJournalWidget = function () {
        var $self = this;
        var $root = null;
        var isDisposed = false;
        var ajaxRequest = null;
        var rowsRequest = null;
        var selectedCashBookId = 0;
        var $dialog = null;
        var $dialogTbody = null;
        var $dialogBusy = null;
        var $pagerHelper = null;
        var $pagerPrev = null;
        var $pagerNext = null;
        var $pagerText = null;
        var $previousFocus = null;
        var rowsLoading = false;
        var pageNo = 1;
        var pageSize = 6; /* fallback until the body is measured (see computePageSize) */
        var totalPages = 0;
        var totalRecords = 0;
        var eventNamespace = '';

        /* Adaptive paging: page size is derived from the visible dialog body
           height, clamped to a floor, and recomputed on resize. */
        var MIN_ROWS = 3;
        var ROW_HEIGHT = 44; /* px fallback: tbody row ≈ 13px*2 padding + ~17px line + 1px border */
        var dialogResizeObserver = null;
        var resizeDebounce = null;

        function lbl(key, fallback) {
            return VIS.Msg.getMsg(key);
        }

        function escapeHtml(value) {
            return $('<div>').text(value === null || value === undefined ? '' : String(value)).html();
        }

        function getPrecision(precision) {
            var stdPrecision = Number(precision);

            return isNaN(stdPrecision) || stdPrecision < 0 ? 2 : stdPrecision;
        }

        /* Exact amount; the shared browser-culture formatter places the sign and the
           currency sign like the compact KPI value. positiveSign ("+") marks amounts
           above zero. Falls back to sign + currency + number. */
        function formatCurrencyAmount(value, currencySymbol, currencyISO, precision, positiveSign) {
            var numericValue = Number(value || 0);
            var stdPrecision = getPrecision(precision);
            var currencyLabel = getCurrencyLabel(currencySymbol, currencyISO);

            if (window.VAS && typeof VAS.formatAmountByBrowser === 'function') {
                try {
                    return VAS.formatAmountByBrowser(numericValue, currencyISO, stdPrecision,
                        { symbol: currencyLabel, positiveSign: positiveSign || '' });
                }
                catch (e) { if (window.console) { console.log(e); } }
            }

            var amount = Math.abs(numericValue).toLocaleString(window.navigator.language, {
                minimumFractionDigits: stdPrecision,
                maximumFractionDigits: stdPrecision
            });
            var sign = numericValue < 0 ? '-' : (numericValue > 0 && positiveSign ? positiveSign : '');

            return currencyLabel ? sign + currencyLabel + amount : sign + amount;
        }

        /* Prefer the currency symbol; fall back to the ISO code when no
           symbol is available (IQD's ISO renders as the short 'ID'). */
        function getCurrencyLabel(currencySymbol, currencyISO) {
            var symbol = String(currencySymbol || '').trim();
            if (symbol) {
                return symbol;
            }

            var iso = String(currencyISO || '').trim();
            return iso.toUpperCase() === 'IQD' ? 'ID' : iso;
        }

        function showBusy(show) {
            var $b = $root.find('#VAS-gljtm-busy-' + $self.AD_UserHomeWidgetID);
            if (show) { $b.addClass('is-visible'); } else { $b.removeClass('is-visible'); }
        }

        function safeNumber(value) {
            var numberValue = Number(value || 0);
            return isNaN(numberValue) ? 0 : numberValue;
        }

        function formatSignedAmount(value, currencySymbol, currencyISO, precision, showPositiveSign) {
            return formatCurrencyAmount(safeNumber(value), currencySymbol, currencyISO, precision,
                showPositiveSign === true ? '+' : '');
        }

        /*
         * KPI hero value — compact amount (K/L/Cr or M/B tiers by base currency)
         * composed by VAS.formatAmountByBrowser ("+" for positives when
         * showPositiveSign); the browser culture places the sign and the currency.
         * Falls back to sign + currency + magnitude.
         */
        function renderSignedAmount($target, value, currencySymbol, currencyISO, precision, showPositiveSign) {
            var numericValue = safeNumber(value);
            var currency = getCurrencyLabel(currencySymbol, currencyISO);

            if (window.VAS && typeof VAS.formatAmountByBrowser === 'function') {
                $target.text(VAS.formatAmountByBrowser(numericValue, currencyISO, getPrecision(precision),
                    { compact: true, symbol: currency, positiveSign: showPositiveSign === true ? '+' : '' }));
                return;
            }

            var sign = numericValue < 0
                ? '-'
                : (numericValue > 0 && showPositiveSign === true ? '+' : '');
            var magnitude = VIS.Util.formatCompactAmount(numericValue, currencyISO, getPrecision(precision));
            $target.text(sign + currency + magnitude);
        }

        function getStatusText(balance) {
            var numberValue = safeNumber(balance);

            if (numberValue < 0) {
                return lbl('VAS_050_ShortOfFloat', 'short of float');
            }

            if (numberValue > 0) {
                return lbl('VAS_050_CashOnHand', 'cash on hand');
            }

            return lbl('VAS_050_NoCashLeft', 'no cash left');
        }

        /* data-msgkey: key behind getStatusText(balance). */
        function getStatusKey(balance) {
            var numberValue = safeNumber(balance);
            return numberValue < 0 ? 'VAS_050_ShortOfFloat' : numberValue > 0 ? 'VAS_050_CashOnHand' : 'VAS_050_NoCashLeft';
        }

        function getStateClass(value, prefix) {
            var numberValue = safeNumber(value);

            if (numberValue > 0) {
                return prefix + '-positive';
            }

            if (numberValue < 0) {
                return prefix + '-negative';
            }

            return prefix + '-neutral';
        }

        function getTrendIcon(value) {
            var numberValue = safeNumber(value);

            if (numberValue > 0) {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"></polyline></svg>';
            }

            if (numberValue < 0) {
                return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';
            }

            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="6" y1="12" x2="18" y2="12"></line></svg>';
        }

        function showDialogBusy(show) {
            if ($dialogBusy && $dialogBusy[0]) {
                $dialogBusy[0].style.visibility = show ? 'visible' : 'hidden';
            }
        }

        function renderDialogMessage(message, msgKey) {
            if ($dialogTbody) {
                $dialogTbody.html('<tr><td class="VAS-047-cash-in-dialog-empty" colspan="7"' + (msgKey ? ' data-msgkey="' + escapeHtml(msgKey) + '"' : '') + '>' + escapeHtml(message) + '</td></tr>');
            }
        }

        function getStatusTone(value) {
            value = String(value || '').toUpperCase();
            if (value === 'CO' || value === 'CL') { return ' is-success'; }
            if (value === 'DR' || value === 'IP') { return ' is-info'; }
            if (value === 'VO' || value === 'RE') { return ' is-danger'; }
            return ' is-warning';
        }

        function renderDialogRows(rows) {
            $dialogTbody.empty();

            if (!rows || !rows.length) {
                renderDialogMessage(lbl('VAS_050_NoData', 'No Data Found'), 'VAS_050_NoData');
                return;
            }

            $.each(rows, function (index, row) {
                var documentNo = row.documentNo || '-';
                var cashDate = row.statementDate || '-';
                var cashType = row.cashTypeName || row.cashTypeValue || '-';
                var charge = row.chargeName || '-';
                var amountWithCurrency = formatCurrencyAmount(safeNumber(row.amount),
                    row.currencySymbol, row.currencyISO, row.stdPrecision);
                var status = row.docStatusName || row.docStatusValue || '-';
                var description = row.description || '-';

                $dialogTbody.append(
                    '<tr>' +
                    '<td class="VAS-050-current-cash-td-document" style="text-align:left" title="' + escapeHtml(documentNo) + '"><span class="VAS-047-cash-in-truncate">' + escapeHtml(documentNo) + '</span></td>' +
                    '<td class="VAS-050-current-cash-td-date" style="text-align:left" title="' + escapeHtml(cashDate) + '">' + escapeHtml(cashDate) + '</td>' +
                    '<td class="VAS-050-current-cash-td-type" style="text-align:left" title="' + escapeHtml(cashType) + '"><span class="VAS-047-cash-in-truncate">' + escapeHtml(cashType) + '</span></td>' +
                    '<td class="VAS-050-current-cash-td-charge" style="text-align:left" title="' + escapeHtml(charge) + '"><span class="VAS-047-cash-in-truncate">' + escapeHtml(charge) + '</span></td>' +
                    '<td class="VAS-050-current-cash-td-amount" style="text-align:right" title="' + escapeHtml(amountWithCurrency) + '">' + escapeHtml(amountWithCurrency) + '</td>' +
                    '<td class="VAS-050-current-cash-td-status" style="text-align:left" title="' + escapeHtml(status) + '"><span class="VAS-050-current-cash-status' + getStatusTone(row.docStatusValue) + '">' + escapeHtml(status) + '</span></td>' +
                    '<td class="VAS-050-current-cash-td-description" style="text-align:left" title="' + escapeHtml(description) + '"><span class="VAS-047-cash-in-truncate">' + escapeHtml(description) + '</span></td>' +
                    '</tr>'
                );
            });
        }

        function updateDialogPager() {
            var from = totalRecords ? ((pageNo - 1) * pageSize) + 1 : 0;
            var to = Math.min(pageNo * pageSize, totalRecords);

            var journalKey = totalRecords === 1 ? 'VAS_050_Journal' : 'VAS_050_Journals';
            if ($pagerHelper) {
                $pagerHelper.text(totalRecords ?
                    lbl('VAS_050_Showing', 'Showing') + ' ' + from + '\u2013' + to + ' ' +
                    lbl('VAS_050_Of', 'of') + ' ' + totalRecords + ' ' +
                    lbl(totalRecords === 1 ? 'VAS_050_Journal' : 'VAS_050_Journals', totalRecords === 1 ? 'journal' : 'journals') : '')
                    .attr('data-msgkey', totalRecords ? 'VAS_050_Showing, VAS_050_Of, ' + journalKey : null);
            }
            if ($pagerText) {
                $pagerText.text(totalPages ? pageNo + ' ' + lbl('VAS_050_Of', 'of') + ' ' + totalPages : '').attr('data-msgkey', totalPages ? 'VAS_050_Of' : null);
            }
            if ($pagerPrev) { $pagerPrev.prop('disabled', rowsLoading || pageNo <= 1); }
            if ($pagerNext) { $pagerNext.prop('disabled', rowsLoading || totalPages <= 1 || pageNo >= totalPages); }
        }

        function loadDialogRows() {
            if (!$dialogTbody || rowsLoading || selectedCashBookId <= 0) {
                if (selectedCashBookId <= 0) { renderDialogMessage(lbl('VAS_050_NoData', 'No Data Found'), 'VAS_050_NoData'); }
                return;
            }

            rowsLoading = true;
            showDialogBusy(true);
            updateDialogPager();
            rowsRequest = $.ajax({
                url: VIS.Application.contextUrl + 'VAS/VAS_050_CurrentCashForCashJournal/GetCurrentCashRows',
                type: 'GET',
                dataType: 'json',
                cache: false,
                data: { cashBookId: selectedCashBookId, pageNo: pageNo, pageSize: pageSize },
                success: function (response) {
                    if (!response || response.success === false || response.error) {
                        renderDialogMessage(response && response.error === 'VAS_050_SessionExpired' ?
                            lbl('VAS_050_SessionExpired', 'Session Expired') :
                            (response && response.error) || lbl('VAS_050_LoadError', 'Could not load data'),
                            response && response.error === 'VAS_050_SessionExpired' ? 'VAS_050_SessionExpired' :
                            ((response && response.error) ? null : 'VAS_050_LoadError'));
                        return;
                    }
                    pageNo = Number(response.pageNo || pageNo);
                    totalPages = Number(response.totalPages || 0);
                    totalRecords = Number(response.totalRecords || 0);
                    renderDialogRows(response.rows || []);
                },
                error: function () { renderDialogMessage(lbl('VAS_050_LoadError', 'Could not load data'), 'VAS_050_LoadError'); },
                complete: function () {
                    rowsLoading = false;
                    rowsRequest = null;
                    showDialogBusy(false);
                    updateDialogPager();
                }
            });
        }

        /* Rows that fit the visible dialog body: (body content height − thead)
           / row height, floored, clamped to MIN_ROWS. Uses an actual rendered
           row's height once data exists; otherwise the ROW_HEIGHT fallback. */
        function computePageSize() {
            var bodyEl = $dialog && $dialog.find('.VAS-047-cash-in-dialog-body')[0];

            if (!bodyEl) {
                return pageSize;
            }

            var theadEl = $dialog.find('.VAS-047-cash-in-dialog-table thead')[0];
            var styles = window.getComputedStyle(bodyEl);
            var padY = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
            var theadH = theadEl ? theadEl.offsetHeight : 40;
            var firstRow = totalRecords > 0
                ? $dialog.find('.VAS-047-cash-in-dialog-tbody tr')[0]
                : null;
            var rowH = (firstRow && firstRow.offsetHeight) ? firstRow.offsetHeight : ROW_HEIGHT;
            var avail = bodyEl.clientHeight - padY - theadH;

            if (!(avail > 0) || !(rowH > 0)) {
                return pageSize;
            }

            return Math.max(MIN_ROWS, Math.floor(avail / rowH));
        }

        /* Re-derive the page size when the dialog is resized; only re-fetch when
           the fit actually changes, and keep the current page in range. */
        function recomputeDialogPageSize() {
            if (!$dialog || !$dialog.is(':visible')) {
                return;
            }

            var next = computePageSize();

            if (next === pageSize) {
                return;
            }

            pageSize = next;

            var pages = totalRecords > 0 ? Math.ceil(totalRecords / pageSize) : 1;

            if (pageNo > pages) {
                pageNo = pages;
            }

            if (pageNo < 1) {
                pageNo = 1;
            }

            loadDialogRows();
        }

        function onDialogResize() {
            if (resizeDebounce) {
                clearTimeout(resizeDebounce);
            }

            resizeDebounce = setTimeout(recomputeDialogPageSize, 120);
        }

        function openDialog() {
            if (!$dialog) { return; }
            $previousFocus = $(document.activeElement);
            pageNo = 1;
            totalPages = 0;
            totalRecords = 0;
            $dialog.css('display', 'flex');
            $('body').addClass('VAS-047-cash-in-body-lock');
            $dialog.find('.VAS-047-cash-in-dialog-close').trigger('focus');
            pageSize = computePageSize();
            loadDialogRows();
        }

        function closeDialog() {
            if (!$dialog) { return; }
            if (rowsRequest && rowsRequest.readyState !== 4) { rowsRequest.abort(); }
            $dialog.hide();
            $('body').removeClass('VAS-047-cash-in-body-lock');
            if ($previousFocus && $previousFocus.length) { $previousFocus.trigger('focus'); }
            $previousFocus = null;
        }

        function createDialog() {
            var uid = $self.AD_UserHomeWidgetID;
            var titleId = 'VAS-050-current-cash-dialog-title-' + uid;
            var heading = function (key, fallback, cssClass) {
                var text = escapeHtml(lbl(key, fallback));
                var align = cssClass.indexOf('-amount') >= 0 ? 'right' : 'left';
                return '<th class="' + cssClass + '" data-msgkey="' + escapeHtml(key) + '" title="' + text + '" style="text-align:' + align + '">' + text + '</th>';
            };

            $dialog = $(
                '<div class="VAS-047-cash-in-dialog VAS-050-current-cash-dialog" style="display:none" role="dialog" aria-modal="true" aria-labelledby="' + titleId + '">' +
                '<div class="VAS-047-cash-in-dialog-scrim"></div><div class="VAS-047-cash-in-dialog-card">' +
                '<div class="VAS-047-cash-in-dialog-header"><div class="VAS-047-cash-in-dialog-icon" aria-hidden="true">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M8 15h3"/></svg></div>' +
                '<div class="VAS-047-cash-in-dialog-title-group"><div class="VAS-047-cash-in-dialog-title" id="' + titleId + '" data-msgkey="VAS_050_DialogTitle">' + escapeHtml(lbl('VAS_050_DialogTitle', 'Cash Book Balance History')) + '</div>' +
                '<div class="VAS-047-cash-in-dialog-subtitle" data-msgkey="VAS_050_DialogSubtitle">' + escapeHtml(lbl('VAS_050_DialogSubtitle', 'Journals for the selected cash book of last 15 days')) + '</div></div>' +
                '<button type="button" class="VAS-047-cash-in-dialog-close" data-msgkey="VAS_050_Close" aria-label="' + escapeHtml(lbl('VAS_050_Close', 'Close')) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></div>' +
                '<div class="VAS-047-cash-in-dialog-body"><div class="VAS-047-cash-in-dialog-busy"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>' +
                '<table class="VAS-047-cash-in-dialog-table VAS-050-current-cash-table"><thead><tr>' +
                heading('VAS_050_DocumentNo', 'Document No.', 'VAS-050-current-cash-th-document') +
                heading('VAS_050_CashDate', 'Cash Date', 'VAS-050-current-cash-th-date') +
                heading('VAS_050_CashType', 'Cash Type', 'VAS-050-current-cash-th-type') +
                heading('VAS_050_Charge', 'Charge', 'VAS-050-current-cash-th-charge') +
                heading('VAS_050_Amount', 'Amount', 'VAS-050-current-cash-th-amount') +
                heading('VAS_050_Status', 'Status', 'VAS-050-current-cash-th-status') +
                heading('VAS_050_Description', 'Description', 'VAS-050-current-cash-th-description') +
                '</tr></thead><tbody class="VAS-047-cash-in-dialog-tbody"></tbody></table></div>' +
                '<div class="VAS-047-cash-in-dialog-footer"><span class="VAS-047-cash-in-pager-helper"></span><div class="VAS-047-cash-in-dialog-actions">' +
                '<div class="VAS-047-cash-in-pager"><button type="button" class="VAS-047-cash-in-pager-btn VAS-047-cash-in-pager-prev" data-msgkey="VAS_050_Previous" aria-label="' + escapeHtml(lbl('VAS_050_Previous', 'Previous')) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="15 18 9 12 15 6"/></svg></button>' +
                '<span class="VAS-047-cash-in-pager-text"></span><button type="button" class="VAS-047-cash-in-pager-btn VAS-047-cash-in-pager-next" data-msgkey="VAS_050_Next" aria-label="' + escapeHtml(lbl('VAS_050_Next', 'Next')) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg></button></div>' +
                '</div></div></div></div>'
            );

            $dialogTbody = $dialog.find('.VAS-047-cash-in-dialog-tbody');
            $dialogBusy = $dialog.find('.VAS-047-cash-in-dialog-busy');
            $pagerHelper = $dialog.find('.VAS-047-cash-in-pager-helper');
            $pagerPrev = $dialog.find('.VAS-047-cash-in-pager-prev');
            $pagerNext = $dialog.find('.VAS-047-cash-in-pager-next');
            $pagerText = $dialog.find('.VAS-047-cash-in-pager-text');
            showDialogBusy(false);

            if (typeof ResizeObserver !== 'undefined') {
                dialogResizeObserver = new ResizeObserver(onDialogResize);
                dialogResizeObserver.observe($dialog.find('.VAS-047-cash-in-dialog-body')[0]);
            }

            $dialog.find('.VAS-047-cash-in-dialog-close').on('click', closeDialog);
            $pagerPrev.on('click', function () { if (!rowsLoading && pageNo > 1) { pageNo--; loadDialogRows(); } });
            $pagerNext.on('click', function () { if (!rowsLoading && pageNo < totalPages) { pageNo++; loadDialogRows(); } });
            $('body').append($dialog);
        }

        function buildLayout() {
            var widgetId = $self.AD_UserHomeWidgetID;

            $root = $('<div>', {
                'class': 'VAS_current-cash-cash-journal-root',
                'id': 'VAS_050_current-cash-cash-journal-root-' + widgetId
            });

            var $card = $('<section>', {
                'class': 'VAS_current-cash-cash-journal-card',
                'role': 'button',
                'tabindex': '0',
                'data-msgkey': 'VAS_050_DialogTitle',
                'aria-label': lbl('VAS_050_DialogTitle', 'Cash Book Balance History')
            });

            var $busy = $('<div>', {
                'class': 'VAS_current-cash-cash-journal-busy vis-busyindicatorouterwrap',
                'id': 'VAS-gljtm-busy-' + widgetId,
                'html': '<div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div>'
            });

            var $header = $('<div>', {
                'class': 'VAS_current-cash-cash-journal-row'
            });

            var $title = $('<span>', {
                'class': 'VAS_current-cash-cash-journal-label',
                'id': 'VAS_050_current-cash-title-' + widgetId,
                'data-msgkey': 'VAS_050_WidgetTitle',
                'text': lbl('VAS_050_WidgetTitle', 'Cash on hand')
            });

            var $filter = $('<div>', {
                'class': 'VAS_current-cash-cash-journal-filter'
            });

            var $select = $('<select>', {
                'class': 'VAS_current-cash-cash-journal-select',
                'id': 'VAS_050_current-cash-cashbook-' + widgetId,
                'data-msgkey': 'VAS_050_Drawer',
                'aria-label': lbl('VAS_050_Drawer', 'Drawer')
            });

            var $headerTools = $('<div>', {
                'class': 'VAS_current-cash-cash-journal-header-tools'
            });

            var $value = $('<div>', {
                'class': 'VAS_current-cash-cash-journal-value VAS_current-cash-cash-journal-value-neutral',
                'id': 'VAS_050_current-cash-value-' + widgetId
            });

            renderSignedAmount($value, 0);

            var $footer = $('<div>', {
                'class': 'VAS_current-cash-cash-journal-footer'
            });

            var $delta = $('<span>', {
                'class': 'VAS_current-cash-cash-journal-delta VAS_current-cash-cash-journal-delta-neutral',
                'id': 'VAS_050_current-cash-delta-' + widgetId
            });

            var $deltaText = $('<span>', {
                'id': 'VAS_050_current-cash-delta-text-' + widgetId,
                'text': formatCurrencyAmount(0)
            });

            var $description = $('<span>', {
                'class': 'VAS_current-cash-cash-journal-description',
                'id': 'VAS_050_current-cash-description-' + widgetId,
                'data-msgkey': getStatusKey(0),
                'text': getStatusText(0)
            });

            var $state = $('<div>', {
                'class': 'VAS_current-cash-cash-journal-state',
                'id': 'VAS_050_current-cash-state-' + widgetId
            });

            var $iconWell = $('<span>', {
                'class': 'VAS_current-cash-cash-journal-icon',
                'aria-hidden': 'true',
                'html': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M8 15h3"/></svg>'
            });

            var $titleCluster = $('<div>', {
                'class': 'VAS_current-cash-cash-journal-title-cluster'
            });

            $delta.html(getTrendIcon(0)).append($deltaText);
            $footer.append($delta).append($description);
            $filter.append($select);
            $headerTools.append($filter);
            $titleCluster.append($iconWell).append($title);
            $header.append($titleCluster).append($headerTools);
            $card.append($busy).append($header).append($value).append($footer).append($state);
            $root.append($card);

            /* The whole card is the interactive element (ExpectedThisWeek pattern) —
               no absolute button overlay. Click or Enter/Space opens the dialog. */
            $card.on('click', openDialog);
            $card.on('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    openDialog();
                }
            });

            /* The cashbook selector is interactive on its own — keep its clicks/keys
               from bubbling to the card (which would open the drill-down dialog). */
            $select.on('click mousedown keydown', function (event) {
                event.stopPropagation();
            });

            $select.on('change', function () {
                selectedCashBookId = Number($(this).val() || 0);
                loadData();
            });

            createDialog();
        }

        function renderCashBookOptions(cashBooks) {
            var widgetId = $self.AD_UserHomeWidgetID;
            var $select = $root.find('#VAS_050_current-cash-cashbook-' + widgetId);

            $select.empty();

            if (!cashBooks || !cashBooks.length) {
                $('<option>', {
                    value: '0',
                    'data-msgkey': 'VAS_050_Drawer',
                    text: lbl('VAS_050_Drawer', 'Drawer')
                }).appendTo($select);
                return;
            }

            $.each(cashBooks, function (index, cashBook) {
                $('<option>', {
                    value: cashBook.cCashBookId || cashBook.C_CashBook_ID || 0,
                    'data-msgkey': cashBook.name ? null : 'VAS_050_Drawer',
                    text: cashBook.name || lbl('VAS_050_Drawer', 'Drawer')
                }).appendTo($select);
            });

            if (selectedCashBookId > 0) {
                $select.val(String(selectedCashBookId));
            }
        }

        function setState(message, msgKey) {
            if (!$root) {
                return;
            }

            var widgetId = $self.AD_UserHomeWidgetID;

            $root.find('#VAS_050_current-cash-state-' + widgetId)
                .text(message || '')
                .attr('data-msgkey', msgKey || null)
                .addClass('is-visible');

            $root.find('#VAS_050_current-cash-value-' + widgetId)
                .removeClass('VAS_current-cash-cash-journal-value-positive VAS_current-cash-cash-journal-value-negative VAS_current-cash-cash-journal-value-neutral')
                .addClass('VAS_current-cash-cash-journal-value-neutral')
                .text('')
                .hide();

            $root.find('#VAS_050_current-cash-delta-' + widgetId)
                .removeClass('VAS_current-cash-cash-journal-delta-positive VAS_current-cash-cash-journal-delta-negative VAS_current-cash-cash-journal-delta-neutral')
                .addClass('VAS_current-cash-cash-journal-delta-neutral')
                .html(getTrendIcon(0))
                .append($('<span>', {
                    'id': 'VAS_050_current-cash-delta-text-' + widgetId,
                    'text': ''
                }));

            $root.find('#VAS_050_current-cash-description-' + widgetId)
                .text('')
                .attr('title', '')
                .attr('data-msgkey', null);

            $root.find('.VAS_current-cash-cash-journal-footer').hide();
        }

        function renderData(data) {
            if (!$root || isDisposed) {
                return;
            }

            var widgetId = $self.AD_UserHomeWidgetID;
            var balance = safeNumber(data.mainMetric);
            var footerAmount = data.footerAmount !== null && data.footerAmount !== undefined ? safeNumber(data.footerAmount) : Math.abs(balance);
            var valueClass = getStateClass(balance, 'VAS_current-cash-cash-journal-value');
            var deltaClass = getStateClass(balance, 'VAS_current-cash-cash-journal-delta');

            if (data.cCashBookId) {
                selectedCashBookId = Number(data.cCashBookId);
            }

            renderCashBookOptions(data.cashBooks || []);

            $root.find('#VAS_050_current-cash-state-' + widgetId).removeClass('is-visible').text('').attr('data-msgkey', null);

            $root.find('#VAS_050_current-cash-value-' + widgetId)
                .removeClass('VAS_current-cash-cash-journal-value-positive VAS_current-cash-cash-journal-value-negative VAS_current-cash-cash-journal-value-neutral')
                .addClass(valueClass)
                .show();
            renderSignedAmount($root.find('#VAS_050_current-cash-value-' + widgetId), balance, data.currencySymbol, data.currencyISO, data.stdPrecision, false);

            $root.find('.VAS_current-cash-cash-journal-footer').show();

            $root.find('#VAS_050_current-cash-delta-' + widgetId)
                .removeClass('VAS_current-cash-cash-journal-delta-positive VAS_current-cash-cash-journal-delta-negative VAS_current-cash-cash-journal-delta-neutral')
                .addClass(deltaClass)
                .html(getTrendIcon(balance))
                .append($('<span>', {
                    'id': 'VAS_050_current-cash-delta-text-' + widgetId,
                    'text': formatSignedAmount(balance < 0 ? 0 - footerAmount : footerAmount, data.currencySymbol, data.currencyISO, data.stdPrecision, true)
                }));

            var description = data.description || getStatusText(balance);
            $root.find('#VAS_050_current-cash-description-' + widgetId)
                .text(description)
                .attr('title', description)
                .attr('data-msgkey', data.description ? null : getStatusKey(balance));
        }

        function loadData() {
            if (!$root || isDisposed) {
                return;
            }

            if (ajaxRequest && ajaxRequest.readyState !== 4) {
                ajaxRequest.abort();
            }

            showBusy(true);

            ajaxRequest = $.ajax({
                url: VIS.Application.contextUrl + 'VAS/VAS_050_CurrentCashForCashJournal/GetCurrentCash',
                type: 'GET',
                dataType: 'json',
                cache: false,
                data: {
                    cashBookId: selectedCashBookId || 0
                },
                success: function (response) {
                    if (isDisposed) {
                        return;
                    }

                    if (!response) {
                        setState(lbl('VAS_050_LoadError', 'Unable to load current cash'), 'VAS_050_LoadError');
                        return;
                    }

                    if (response.error === 'VAS_050_SessionExpired') {
                        setState(lbl('VAS_050_SessionExpired', 'Session Expired'), 'VAS_050_SessionExpired');
                        return;
                    }

                    if (response.success === false || response.error) {
                        setState(response.error || lbl('VAS_050_LoadError', 'Unable to load current cash'), response.error ? null : 'VAS_050_LoadError');
                        return;
                    }

                    if (response.hasData === false) {
                        renderCashBookOptions(response.cashBooks || []);
                        setState(lbl('VAS_050_NoData', 'No Data Found'), 'VAS_050_NoData');
                        return;
                    }

                    renderData(response);
                },
                error: function () {
                    if (!isDisposed) {
                        setState(lbl('VAS_050_LoadError', 'Unable to load current cash'), 'VAS_050_LoadError');
                    }
                },
                complete: function () {
                    if (!isDisposed && $root) {
                        showBusy(false);
                    }
                }
            });
        }

        this.initalize = function () {
            buildLayout();
            loadData();
        };

        this.refreshWidget = function () {
            loadData();
        };

        this.disposeComponent = function () {
            isDisposed = true;

            if (ajaxRequest && ajaxRequest.readyState !== 4) {
                ajaxRequest.abort();
            }

            if (rowsRequest && rowsRequest.readyState !== 4) {
                rowsRequest.abort();
            }

            if (eventNamespace) {
                $(document).off(eventNamespace);
            }

            if (resizeDebounce) {
                clearTimeout(resizeDebounce);
                resizeDebounce = null;
            }

            if (dialogResizeObserver) {
                dialogResizeObserver.disconnect();
                dialogResizeObserver = null;
            }

            $('body').removeClass('VAS-047-cash-in-body-lock');

            if ($dialog) {
                $dialog.remove();
            }

            if ($root) {
                $root.off();
                $root.remove();
            }

            ajaxRequest = null;
            rowsRequest = null;
            $dialog = null;
            $dialogTbody = null;
            $root = null;
            $self = null;
        };

        this.getRoot = function () {
            return $root;
        };
    };

    VAS.VAS_050_CurrentCashForCashJournalWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.windowNo = windowNo;

        if (frame && frame.widgetInfo) {
            this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        }

        if (!this.AD_UserHomeWidgetID) {
            this.AD_UserHomeWidgetID = windowNo || new Date().getTime();
        }

        this.initalize();

        if (this.frame && this.frame.getContentGrid) {
            this.frame.getContentGrid().append(this.getRoot());
        }

        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_050_CurrentCashForCashJournalWidget.prototype.widgetSizeChange = function (height, width) {
    };

    VAS.VAS_050_CurrentCashForCashJournalWidget.prototype.dispose = function () {
        this.disposeComponent();

        if (this.frame) {
            this.frame.dispose();
        }

        this.frame = null;
    };
})(VAS, jQuery);
