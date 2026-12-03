/**
 * DO Invoicing Status Widget (Delivery Order dashboard)
 * Widget number 143.
 * Widget size: 3 columns x 2 rows.
 * Period-scoped (Month/Quarter/FY) invoice status for customer delivery
 * orders: three stat blocks (Raised / Completed / Open Balance) with
 * count + compact monetary meta (without tax, base currency - VAS163 2026-11-30;
 * the coverage progress bar was removed), and a footer helper (DO count + trend % vs the
 * prior equivalent period) with a Month/Quarter/FY period switcher. Every
 * number comes from one aggregate summary call - never computed client-side
 * from raw invoice rows. A stat block click opens a drill-down modal
 * (Invoice | Against | Customer | Amount | Status) scoped to that category
 * + the active period, server-paginated with an adaptive page size computed
 * from the modal's actual rendered height (never a scrollbar). Read-only.
 * Backend - VAS_143_DOInvoicingWidget/GetSummary
 *           VAS_143_DOInvoicingWidget/GetDrillDown
 * Summary Message Table
 *  # | Current Text                                     | Message Key
 * ---+--------------------------------------------------+------------------------
 *  1 | DO Invoicing Status                              | VAS_143_DIS_Title
 *  2 | All delivery orders (period label appended in code) | VAS_143_DIS_Subtitle
 *  3 | Invoices Raised / Completed / Open Balance       | VAS_143_DIS_Raised / VAS_143_DIS_Completed / VAS_143_DIS_OpenBalance
 *  4 | billed / settled / pending (compact value appended in code) | VAS_143_DIS_Billed / VAS_143_DIS_Settled / VAS_143_DIS_Pending
 *  5 | (VAS163 2026-11-30: Sr 74 coverage bar removed - VAS_143_DIS_CoverageLabel no longer used)
 *  6 | DOs (count prepended in code)                    | VAS_143_DIS_DOsWord
 *  7 | vs prior month / vs prior quarter / vs prior year | VAS_143_DIS_VsPriorMonth / VAS_143_DIS_VsPriorQuarter / VAS_143_DIS_VsPriorYear
 *  8 | Month / Quarter / FY                             | VAS_143_DIS_Month / VAS_143_DIS_Quarter / VAS_143_DIS_FY
 *  9 | Invoices Raised / Invoices Completed / Open Balance Invoices | VAS_143_DIS_ModalTitleRaised / VAS_143_DIS_ModalTitleCompleted / VAS_143_DIS_ModalTitleOpen
 * 10 | All delivery orders                              | VAS_143_DIS_ModalContext
 * 11 | Invoice / Against / Customer / Amount / Status   | VAS_143_DIS_ColInvoice / VAS_143_DIS_ColAgainst / VAS_143_DIS_ColCustomer / VAS_143_DIS_ColAmount / VAS_143_DIS_ColStatus
 * 12 | Completed / Raised / Partially Paid              | VAS_143_DIS_StatusCompleted / VAS_143_DIS_StatusRaised / VAS_143_DIS_StatusPartial
 * 13 | No invoices in this period.                      | VAS_143_DIS_EmptyState
 * 14 | Showing / of                                     | VAS_Showing / VAS_Of
 * 15 | Previous page / Next page                        | VAS_PreviousPage / VAS_NextPage
 * 16 | Couldn't load / Close                             | VAS_CouldntLoad / Close
 * 17 | Previous period / Next period                    | VAS_143_PrevPeriod / VAS_143_NextPeriod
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

    VAS.VAS_143_DOInvoicingWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="MPC-dis-root">');
        var $card, $subtitle;
        var $blockRaisedCount, $blockRaisedMeta, $blockCompletedCount, $blockCompletedMeta, $blockOpenCount, $blockOpenMeta;
        var $footHelper, $prevPeriodBtn, $nextPeriodBtn, $periodLabels;
        var $modal, $modalTitle, $modalSubtitle, $modalClose, $modalBody, $modalFootHelper, $modalPager, $modalPageText, $modalPrev, $modalNext;
        var summaryRequest, drillRequest;
        var eventNamespace = 'MPCDoInvoicingStatus';
        var modalEventNamespace = '.MPCDisModal';
        var lastFocusedEl = null;
        var modalResizeTimer = null;

        var PERIODS = ['month', 'quarter', 'fy'];
        var PERIOD_MSG = {
            month: { msgKey: 'VAS_143_DIS_Month', fallback: 'Month' },
            quarter: { msgKey: 'VAS_143_DIS_Quarter', fallback: 'Quarter' },
            fy: { msgKey: 'VAS_143_DIS_FY', fallback: 'FY' }
        };
        var STATUS_META = {
            'Completed': { msgKey: 'VAS_143_DIS_StatusCompleted', fallback: 'Completed', cls: 'MPC-dis-pill-completed' },
            'Raised': { msgKey: 'VAS_143_DIS_StatusRaised', fallback: 'Raised', cls: 'MPC-dis-pill-raised' },
            'Partially Paid': { msgKey: 'VAS_143_DIS_StatusPartial', fallback: 'Partially Paid', cls: 'MPC-dis-pill-partial' }
        };

        // Fixed 5 rows per page (min == max disables the adaptive sizing so the
        // drill-down always pages 5 at a time).
        var MIN_PAGE_SIZE = 5;
        var MAX_PAGE_SIZE = 5;
        var ESTIMATED_ROW_HEIGHT = 46;

        var state = {
            period: 'month',
            summary: null,
            loaded: false
        };

        var modalState = {
            open: false,
            category: 'raised',
            page: 0,
            pageSize: 5,
            total: 0,
            rows: [],
            measured: false
        };

        function lbl(key, fallback) {
            return VIS.Msg.getMsg(key);
        }

        // Records the message key(s) a DOM node shows (data-msgkey coding standard).
        function withKey(node, keys) {
            node.setAttribute('data-msgkey', keys);
            return node;
        }

        function el(tag, className, text) {
            var node = document.createElement(tag);
            if (className) { node.className = className; }
            if (text != null) { node.textContent = text; }
            return node;
        }

        function svg(paths) {
            var span = document.createElement('span');
            span.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
            return span.firstChild;
        }

        function parseResponse(text) {
            var data = text;
            try {
                if (typeof data === 'string' && data.length) { data = JSON.parse(data); }
                if (typeof data === 'string' && data.length) { data = JSON.parse(data); }
            } catch (e) { return null; }
            return data || {};
        }

        // System currency (returned by the controller from the session base
        // currency: iso / symbol / precision).
        // VAS163 2026-11-12: no "token + ' ' + number" prefix, own sign handling or fixed
        // 2 decimals - the shared helper formats with the server currency in the browser culture.
        var currency = {};

        function formatCompact(value) {
            return VAS.formatAmountByBrowser(Number(value || 0), currency.iso || '', currency.precision,
                { compact: true, symbol: currency.symbol || '' });
        }

        // VAS163 2026-12-02: Sr 109 a drill-down row amount is in the invoice's own (price list) currency: the row
        // carries currencyIso / currencySymbol / currencyPrecision; the payload (base) currency only as fallback.
        function formatFull(value, row) {
            var c = (row && row.currencyIso) ? { iso: row.currencyIso, symbol: row.currencySymbol, precision: row.currencyPrecision } : currency;
            return VAS.formatAmountByBrowser(Number(value || 0), c.iso || '', c.precision,
                { symbol: c.symbol || '' });
        }
        function formatDate(value) {
            if (!value) { return '—'; }
            var iso = String(value).replace(' ', 'T');
            // VAS163 2026-11-12: a bare yyyy-MM-dd is parsed by parts as a LOCAL date
            // (new Date('yyyy-MM-dd') is UTC and shows the previous day west of GMT).
            var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
            var date = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(iso);
            if (isNaN(date.getTime())) { return String(value); }
            return date.toLocaleDateString(window.navigator.language, { day: '2-digit', month: 'short', year: 'numeric' });
        }

        /* ---- Build the static widget shell once ---- */
        function build() {
            var head = el('div', 'MPC-dis-head');
            var icon = el('span', 'MPC-dis-ico');
            icon.appendChild(svg('<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>'));
            var titles = el('div', 'MPC-dis-titles');
            titles.appendChild(withKey(el('div', 'MPC-dis-title', lbl('VAS_143_DIS_Title', 'DO Invoicing Status')), 'VAS_143_DIS_Title'));
            $subtitle = $('<div class="MPC-dis-subtitle"></div>');
            titles.appendChild($subtitle[0]);
            head.appendChild(icon);
            head.appendChild(titles);

            var stats = el('div', 'MPC-dis-stats');

            var raisedBlock = buildStatBlock('raised', 'VAS_143_DIS_Raised', 'Invoices Raised', 'MPC-dis-v-raised');
            $blockRaisedCount = raisedBlock.$count;
            $blockRaisedMeta = raisedBlock.$meta;

            var completedBlock = buildStatBlock('completed', 'VAS_143_DIS_Completed', 'Completed', 'MPC-dis-v-completed');
            $blockCompletedCount = completedBlock.$count;
            $blockCompletedMeta = completedBlock.$meta;
            completedBlock.$el.addClass('MPC-dis-divider');

            var openBlock = buildStatBlock('open', 'VAS_143_DIS_OpenBalance', 'Open Balance', 'MPC-dis-v-open');
            $blockOpenCount = openBlock.$count;
            $blockOpenMeta = openBlock.$meta;
            openBlock.$el.addClass('MPC-dis-divider');

            stats.appendChild(raisedBlock.$el[0]);
            stats.appendChild(completedBlock.$el[0]);
            stats.appendChild(openBlock.$el[0]);

            // VAS163 2026-11-30: Sr 74 the "Invoiced vs DO value" progress bar (label, % and bar) is removed.

            var foot = el('div', 'MPC-dis-foot');
            $footHelper = $('<span class="MPC-dis-foot-helper"></span>');
            var switcher = el('div', 'MPC-dis-switcher');
            $prevPeriodBtn = $('<button type="button" class="MPC-dis-chev"></button>').attr('aria-label', lbl('VAS_143_PrevPeriod')).attr('data-msgkey', 'VAS_143_PrevPeriod');
            $prevPeriodBtn.append(svg('<path d="m15 18-6-6 6-6"/>'));
            $periodLabels = $('<span class="MPC-dis-period-labels"></span>');
            PERIODS.forEach(function (p) {
                var meta = PERIOD_MSG[p];
                var btn = $('<button type="button" class="MPC-dis-period-btn"></button>').attr('data-period', p).text(lbl(meta.msgKey, meta.fallback)).attr('data-msgkey', meta.msgKey);
                $periodLabels.append(btn);
            });
            $nextPeriodBtn = $('<button type="button" class="MPC-dis-chev"></button>').attr('aria-label', lbl('VAS_143_NextPeriod')).attr('data-msgkey', 'VAS_143_NextPeriod');
            $nextPeriodBtn.append(svg('<path d="m9 18 6-6-6-6"/>'));
            switcher.appendChild($prevPeriodBtn[0]);
            switcher.appendChild($periodLabels[0]);
            switcher.appendChild($nextPeriodBtn[0]);
            $(foot).append($footHelper, switcher);

            $card = $('<div class="MPC-dis-card"></div>');
            $card.append(head, stats, foot);
            $root.append($card);

            buildModal();

            $root.on('click.' + eventNamespace, '.MPC-dis-stat', function () {
                openModal($(this).attr('data-category'), this);
            });
            $prevPeriodBtn.on('click.' + eventNamespace, function () { stepPeriod(-1); });
            $nextPeriodBtn.on('click.' + eventNamespace, function () { stepPeriod(1); });
            $periodLabels.on('click.' + eventNamespace, '.MPC-dis-period-btn', function () {
                setPeriod($(this).attr('data-period'));
            });
        }

        function buildStatBlock(category, msgKey, fallback, valueClass) {
            var $blockEl = $('<button type="button" class="MPC-dis-stat"></button>').attr({ 'data-category': category, 'aria-haspopup': 'dialog' });
            var $label = $('<span class="MPC-dis-stat-label"></span>').text(lbl(msgKey, fallback)).attr('data-msgkey', msgKey);
            var $count = $('<span class="MPC-dis-stat-value ' + valueClass + '">—</span>');
            var $meta = $('<span class="MPC-dis-stat-meta"></span>');
            $blockEl.append($label, $count, $meta);
            return { $el: $blockEl, $count: $count, $meta: $meta };
        }

        function buildModal() {
            var $overlay = $('<div class="MPC-dis-overlay" aria-hidden="true"></div>');
            $modal = $('<div class="MPC-dis-modal" role="dialog" aria-modal="true"></div>');

            var $head = $('<div class="MPC-dis-m-head"></div>');
            var $titleGroup = $('<div class="MPC-dis-m-titlegroup"></div>');
            $modalTitle = $('<div class="MPC-dis-m-title"></div>');
            $modalSubtitle = $('<div class="MPC-dis-m-subtitle"></div>');
            $titleGroup.append($modalTitle, $modalSubtitle);
            $modalClose = $('<button type="button" class="MPC-dis-m-close"></button>').attr('aria-label', lbl('Close', 'Close')).attr('data-msgkey', 'Close');
            $modalClose.append(svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'));
            $head.append($titleGroup, $modalClose);

            $modalBody = $('<div class="MPC-dis-m-body"></div>');

            var $footer = $('<div class="MPC-dis-m-foot"></div>');
            $modalFootHelper = $('<span class="MPC-dis-m-foot-helper"></span>');
            $modalPager = $('<span class="MPC-dis-pager"></span>');
            $modalPrev = $('<button type="button" class="MPC-dis-pgbtn"></button>').attr('aria-label', lbl('VAS_PreviousPage', 'Previous page')).attr('data-msgkey', 'VAS_PreviousPage');
            $modalPrev.append(svg('<path d="m15 18-6-6 6-6"/>'));
            $modalPageText = $('<span class="MPC-dis-pgtext"></span>');
            $modalNext = $('<button type="button" class="MPC-dis-pgbtn"></button>').attr('aria-label', lbl('VAS_NextPage', 'Next page')).attr('data-msgkey', 'VAS_NextPage');
            $modalNext.append(svg('<path d="m9 18 6-6-6-6"/>'));
            $modalPager.append($modalPrev, $modalPageText, $modalNext);
            $footer.append($modalFootHelper, $modalPager);

            $modal.append($head, $modalBody, $footer);
            $overlay.append($modal);
            $('body').append($overlay);
            $modal.data('overlay', $overlay);

            $modalClose.on('click', closeModal);
            $modalPrev.on('click', function () { if (modalState.page > 0) { modalState.page--; loadDrillDown(); } });
            $modalNext.on('click', function () {
                var pageCount = Math.max(1, Math.ceil(modalState.total / modalState.pageSize));
                if (modalState.page < pageCount - 1) { modalState.page++; loadDrillDown(); }
            });

            $(window).on('resize.' + eventNamespace, function () {
                if (!modalState.open) { return; }
                if (modalResizeTimer) { clearTimeout(modalResizeTimer); }
                modalResizeTimer = setTimeout(recomputeModalPageSize, 120);
            });
        }

        /* ---- Period switching ---- */
        function stepPeriod(direction) {
            var idx = PERIODS.indexOf(state.period);
            var next = idx + direction;
            if (next < 0 || next >= PERIODS.length) { return; }
            setPeriod(PERIODS[next]);
        }

        function setPeriod(period) {
            if (PERIODS.indexOf(period) < 0 || period === state.period) { return; }
            state.period = period;
            loadSummary();
        }

        function updatePeriodChrome() {
            $prevPeriodBtn.prop('disabled', state.period === PERIODS[0]);
            $nextPeriodBtn.prop('disabled', state.period === PERIODS[PERIODS.length - 1]);
            $periodLabels.find('.MPC-dis-period-btn').each(function () {
                $(this).toggleClass('MPC-dis-period-active', $(this).attr('data-period') === state.period);
            });
        }

        /* ---- Summary ---- */
        function loadSummary() {
            if (summaryRequest && typeof summaryRequest.abort === 'function') {
                try { summaryRequest.abort(); } catch (ignored) { }
            }
            summaryRequest = (typeof AbortController !== 'undefined') ? new AbortController() : null;

            updatePeriodChrome();

            var url = VIS.Application.contextUrl + 'VAS_143_DOInvoicingWidget/GetSummary?period=' + encodeURIComponent(state.period);
            fetch(url, {
                method: 'GET',
                credentials: 'same-origin',
                signal: summaryRequest ? summaryRequest.signal : undefined
            }).then(function (res) { return res.text(); }).then(function (text) {
                var data = parseResponse(text);
                if (!data || data.error) { showSummaryError(); return; }
                currency = data.currency || currency;
                state.summary = data;
                state.loaded = true;
                renderSummary();
            }).catch(function (err) {
                if (err && err.name === 'AbortError') { return; }
                showSummaryError();
            });
        }

        // VAS163 2026-11-12: counts / percents in the browser culture.
        function fmtNum(n) { return (Number(n) || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 0 }); }

        function renderSummary() {
            var s = state.summary;

            $subtitle.text(lbl('VAS_143_DIS_Subtitle', 'All delivery orders') + ' · ' + s.periodLabel).attr('data-msgkey', 'VAS_143_DIS_Subtitle');

            $blockRaisedCount.text(fmtNum(s.raisedCount));
            $blockRaisedMeta.text(formatCompact(s.raisedValue) + ' ' + lbl('VAS_143_DIS_Billed', 'billed')).attr('data-msgkey', 'VAS_143_DIS_Billed');

            $blockCompletedCount.text(fmtNum(s.completedCount));
            $blockCompletedMeta.text(formatCompact(s.completedValue) + ' ' + lbl('VAS_143_DIS_Settled', 'settled')).attr('data-msgkey', 'VAS_143_DIS_Settled');

            $blockOpenCount.text(fmtNum(s.openCount));
            $blockOpenMeta.text(formatCompact(s.openValue) + ' ' + lbl('VAS_143_DIS_Pending', 'pending')).attr('data-msgkey', 'VAS_143_DIS_Pending');

            // VAS163 2026-11-27: Sr 69 the "+100% vs prior month" trend text is removed; only "21 DOs" stays.
            $footHelper.text(fmtNum(s.doCount) + ' ' + lbl('VAS_143_DIS_DOsWord', 'DOs')).attr('data-msgkey', 'VAS_143_DIS_DOsWord');
        }

        function showSummaryError() {
            if (state.loaded) {
                // Keep last good data visible; surface a small inline note only.
                $footHelper.text($footHelper.text() + ' · ' + lbl('VAS_CouldntLoad', "Couldn't load")).attr('data-msgkey', 'VAS_143_DIS_DOsWord, VAS_CouldntLoad');
                return;
            }
            $blockRaisedCount.text('—');
            $blockCompletedCount.text('—');
            $blockOpenCount.text('—');
            $footHelper.text(lbl('VAS_CouldntLoad', "Couldn't load")).attr('data-msgkey', 'VAS_CouldntLoad');
        }

        /* ---- Modal ---- */
        function openModal(category, triggerEl) {
            lastFocusedEl = triggerEl || null;
            modalState = { open: true, category: category, page: 0, pageSize: modalState.pageSize || 5, total: 0, rows: [], measured: false };

            var $overlay = $modal.data('overlay');
            $overlay.addClass('MPC-dis-open').attr('aria-hidden', 'false');

            var titleKeys = {
                raised: ['VAS_143_DIS_ModalTitleRaised', 'Invoices Raised'],
                completed: ['VAS_143_DIS_ModalTitleCompleted', 'Invoices Completed'],
                open: ['VAS_143_DIS_ModalTitleOpen', 'Open Balance Invoices']
            };
            var t = titleKeys[category] || titleKeys.raised;
            $modalTitle.text(lbl(t[0], t[1])).attr('data-msgkey', t[0]);
            $modalSubtitle.text(state.summary ? state.summary.periodLabel : '');

            showModalMessage('');
            loadDrillDown();

            $modalClose.focus();
        }

        /* VAS163 2026-11-27: Sr 68 open the AR Invoice of a drill-down row (as VAS_288 openRecordInWindow). The
           widget's host window is the Delivery Order window (M_InOut), so a C_Invoice TabWhereClause cannot be
           applied there: the invoice always opens in its own window through VAS.ZoomUtil (VAS_ARInvoice, else
           Invoice (Customer)). The resolved window id is cached. */
        var INVOICE_ZOOM_WINDOW_NAME = 'VAS_ARInvoice';
        var invoiceWindowId = 0;
        function openInvoiceInWindow(invoiceId) {
            var recordId = Number(invoiceId || 0);
            if (recordId <= 0) { return; }
            if (!window.VAS || !VAS.ZoomUtil || typeof VAS.ZoomUtil.zoomToRecord !== 'function') { return; }
            try {
                VAS.ZoomUtil.zoomToRecord('C_Invoice_ID', recordId, invoiceWindowId, INVOICE_ZOOM_WINDOW_NAME, 'Invoice (Customer)')
                    .done(function (id) { if (id > 0) { invoiceWindowId = id; closeModal(); } });
            } catch (e) { /* best-effort */ }
        }

        /* VAS163 2026-11-30: Sr 71 open the Delivery Order of a drill-down row (as VAS_288 openRecordInWindow). The
           host window IS the Delivery Order window, so inside a window the DO tab is requeried in place with a
           TabWhereClause; on a dashboard without a window VAS.ZoomUtil opens VAS_DeliveryOrder (else Shipment
           (Customer)). The resolved window id is cached. */
        var DO_ZOOM_WINDOW_NAME = 'VAS_DeliveryOrder';
        var doWindowId = 0;
        function openDeliveryOrderRecord(doId) {
            var recordId = Number(doId || 0);
            if (recordId <= 0) { return; }
            closeModal();
            if ($self.windowNo >= 0) {
                $self.widgetFirevalueChanged({
                    "TabWhereClause": "M_InOut.M_InOut_ID=" + recordId,
                    "TabLayout": "Y",
                    "TabIndex": "0"
                });
                return;
            }
            if (!window.VAS || !VAS.ZoomUtil || typeof VAS.ZoomUtil.zoomToRecord !== 'function') { return; }
            VAS.ZoomUtil.zoomToRecord('M_InOut_ID', recordId, doWindowId, DO_ZOOM_WINDOW_NAME, 'Shipment (Customer)')
                .done(function (id) { if (id > 0) { doWindowId = id; } });
        }

        function closeModal() {
            if (!$modal) { return; }
            var $overlay = $modal.data('overlay');
            $overlay.removeClass('MPC-dis-open').attr('aria-hidden', 'true');
            modalState.open = false;
            if (drillRequest && typeof drillRequest.abort === 'function') {
                try { drillRequest.abort(); } catch (ignored) { }
            }
            if (lastFocusedEl && lastFocusedEl.focus) { lastFocusedEl.focus(); }
            lastFocusedEl = null;
        }

        function showModalMessage(message, msgKey) {
            if (message) {
                var stateNode = el('div', 'MPC-dis-m-state', message);
                $modalBody.empty().append(msgKey ? withKey(stateNode, msgKey) : stateNode);
            }
        }

        function loadDrillDown() {
            if (drillRequest && typeof drillRequest.abort === 'function') {
                try { drillRequest.abort(); } catch (ignored) { }
            }
            drillRequest = (typeof AbortController !== 'undefined') ? new AbortController() : null;

            var url = VIS.Application.contextUrl + 'VAS_143_DOInvoicingWidget/GetDrillDown' +
                '?category=' + encodeURIComponent(modalState.category) +
                '&period=' + encodeURIComponent(state.period) +
                '&page=' + encodeURIComponent(modalState.page) +
                '&size=' + encodeURIComponent(modalState.pageSize);

            fetch(url, {
                method: 'GET',
                credentials: 'same-origin',
                signal: drillRequest ? drillRequest.signal : undefined
            }).then(function (res) { return res.text(); }).then(function (text) {
                var data = parseResponse(text);
                if (!data || data.error) {
                    showModalMessage(lbl('VAS_CouldntLoad', "Couldn't load"), 'VAS_CouldntLoad');
                    return;
                }
                currency = data.currency || currency;
                modalState.total = data.total || 0;
                modalState.rows = data.rows || [];
                renderModalRows();
                if (!modalState.measured) {
                    modalState.measured = true;
                    window.setTimeout(recomputeModalPageSize, 0);
                }
            }).catch(function (err) {
                if (err && err.name === 'AbortError') { return; }
                showModalMessage(lbl('VAS_CouldntLoad', "Couldn't load"), 'VAS_CouldntLoad');
            });
        }

        function renderModalRows() {
            var rows = modalState.rows;
            var total = modalState.total;

            if (!rows.length) {
                $modalBody.empty().append(withKey(el('div', 'MPC-dis-m-state', lbl('VAS_143_DIS_EmptyState', 'No invoices in this period.')), 'VAS_143_DIS_EmptyState'));
                $modalFootHelper.text(lbl('VAS_Showing', 'Showing') + ' 0–0 ' + lbl('VAS_Of', 'of') + ' 0').attr('data-msgkey', 'VAS_Showing, VAS_Of');
                $modalPageText.text('1 ' + lbl('VAS_Of', 'of') + ' 1').attr('data-msgkey', 'VAS_Of');
                $modalPrev.prop('disabled', true);
                $modalNext.prop('disabled', true);
                return;
            }

            var grid = el('div', 'MPC-dis-grid');
            grid.appendChild(withKey(el('div', 'MPC-dis-gh', lbl('VAS_143_DIS_ColInvoice', 'invoice')), 'VAS_143_DIS_ColInvoice'));
            grid.appendChild(withKey(el('div', 'MPC-dis-gh', lbl('VAS_143_DIS_ColAgainst', 'against')), 'VAS_143_DIS_ColAgainst'));
            grid.appendChild(withKey(el('div', 'MPC-dis-gh MPC-dis-col-customer', lbl('VAS_143_DIS_ColCustomer', 'customer')), 'VAS_143_DIS_ColCustomer'));
            grid.appendChild(withKey(el('div', 'MPC-dis-gh MPC-dis-align-right', lbl('VAS_143_DIS_ColAmount', 'amount')), 'VAS_143_DIS_ColAmount'));
            grid.appendChild(withKey(el('div', 'MPC-dis-gh MPC-dis-align-right', lbl('VAS_143_DIS_ColStatus', 'status')), 'VAS_143_DIS_ColStatus'));

            rows.forEach(function (row) {
                var invoiceCell = el('div', 'MPC-dis-gc');
                // VAS163 2026-11-27: Sr 68 Invoice number as a link to the AR Invoice record.
                var invoiceId = Number(row.invoiceId || 0);
                if (invoiceId > 0) {
                    var invoiceLink = el('a', 'MPC-dis-cell-primary MPC-dis-invlink', row.invoiceNo || '');
                    invoiceLink.href = 'javascript:void(0)';
                    invoiceLink.title = row.invoiceNo || '';
                    invoiceLink.setAttribute('data-id', String(invoiceId));
                    invoiceLink.addEventListener('click', function (e) {
                        e.preventDefault();
                        openInvoiceInWindow(Number(this.getAttribute('data-id')));
                    });
                    var invoiceLinkWrap = el('div', '');
                    invoiceLinkWrap.appendChild(invoiceLink);
                    invoiceCell.appendChild(invoiceLinkWrap);
                } else {
                    invoiceCell.appendChild(el('div', 'MPC-dis-cell-primary', row.invoiceNo || ''));
                }
                invoiceCell.appendChild(el('div', 'MPC-dis-cell-sub', formatDate(row.invoiceDate)));
                grid.appendChild(invoiceCell);

                var againstCell = el('div', 'MPC-dis-gc');
                // VAS163 2026-11-30: Sr 71 a Source DO number links to the Delivery Order record; an SO reference
                // (no DO) stays plain text.
                var refDoId = Number(row.refDoId || 0);
                if (row.refType === 'DO' && refDoId > 0) {
                    var doLink = el('a', 'MPC-dis-cell-body MPC-dis-dolink', row.refNo || '');
                    doLink.href = 'javascript:void(0)';
                    doLink.title = row.refNo || '';
                    doLink.setAttribute('data-id', String(refDoId));
                    doLink.addEventListener('click', function (e) {
                        e.preventDefault();
                        openDeliveryOrderRecord(Number(this.getAttribute('data-id')));
                    });
                    var doLinkWrap = el('div', '');
                    doLinkWrap.appendChild(doLink);
                    againstCell.appendChild(doLinkWrap);
                } else {
                    againstCell.appendChild(el('div', 'MPC-dis-cell-body', row.refNo || '—'));
                }
                againstCell.appendChild(el('div', 'MPC-dis-cell-sub', formatDate(row.refDate)));
                grid.appendChild(againstCell);

                var customerCell = el('div', 'MPC-dis-gc MPC-dis-col-customer', row.customerName || '—');
                customerCell.title = row.customerName || ''; // VAS163 2026-11-30: hover text
                grid.appendChild(customerCell);
                var amountCell = el('div', 'MPC-dis-gc MPC-dis-align-right MPC-dis-cell-amount', formatFull(row.amount, row));
                amountCell.title = amountCell.textContent; // VAS163 2026-12-02: Sr 109 hover text (invoice currency, without tax)
                grid.appendChild(amountCell);

                var statusMeta = STATUS_META[row.status] || STATUS_META['Raised'];
                var statusCell = el('div', 'MPC-dis-gc MPC-dis-align-right');
                statusCell.appendChild(withKey(el('span', 'MPC-dis-pill ' + statusMeta.cls, lbl(statusMeta.msgKey, statusMeta.fallback)), statusMeta.msgKey));
                grid.appendChild(statusCell);
            });

            $modalBody.empty().append(grid);

            var from = (modalState.page * modalState.pageSize) + 1;
            var to = Math.min(total, from + rows.length - 1);
            // VAS163 2026-11-12: counts in the browser culture.
            $modalFootHelper.text(lbl('VAS_Showing', 'Showing') + ' ' + fmtNum(from) + '–' + fmtNum(to) + ' ' + lbl('VAS_Of', 'of') + ' ' + fmtNum(total)).attr('data-msgkey', 'VAS_Showing, VAS_Of');
            var pageCount = Math.max(1, Math.ceil(total / modalState.pageSize));
            $modalPageText.text(fmtNum(modalState.page + 1) + ' ' + lbl('VAS_Of', 'of') + ' ' + fmtNum(pageCount)).attr('data-msgkey', 'VAS_Of');
            $modalPrev.prop('disabled', modalState.page <= 0);
            $modalNext.prop('disabled', modalState.page >= pageCount - 1);
        }

        /* Adaptive page size: pageSize = floor((bodyHeight - headerRowHeight) /
           rowHeight), clamped [3,12]. Uses an estimated row height until a real
           row is measured, then re-renders once if the computed size changed. */
        function recomputeModalPageSize() {
            if (!modalState.open) { return; }
            var $body = $modalBody;
            if (!$body.length || !$body[0]) { return; }

            var bodyHeight = $body[0].clientHeight;
            var $headerRow = $body.find('.MPC-dis-gh').first();
            var headerHeight = $headerRow.length ? $headerRow[0].getBoundingClientRect().height : 0;
            var $dataRow = $body.find('.MPC-dis-gc').first();
            var rowHeight = $dataRow.length ? $dataRow[0].getBoundingClientRect().height : ESTIMATED_ROW_HEIGHT;
            if (!rowHeight || rowHeight <= 0) { rowHeight = ESTIMATED_ROW_HEIGHT; }

            var newSize = Math.floor((bodyHeight - headerHeight) / rowHeight);
            newSize = Math.max(MIN_PAGE_SIZE, Math.min(MAX_PAGE_SIZE, newSize || MIN_PAGE_SIZE));

            if (newSize === modalState.pageSize) { return; }

            var firstVisibleIndex = modalState.page * modalState.pageSize;
            modalState.pageSize = newSize;
            modalState.page = Math.floor(firstVisibleIndex / newSize);
            loadDrillDown();
        }

        /* ---- Lifecycle ---- */
        this.Initalize = function () {
            build();
            loadSummary();
        };

        this.refreshWidget = function () {
            closeModal();
            loadSummary();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            closeModal();
            if (summaryRequest && typeof summaryRequest.abort === 'function') { try { summaryRequest.abort(); } catch (ignored) { } }
            if (drillRequest && typeof drillRequest.abort === 'function') { try { drillRequest.abort(); } catch (ignored) { } }
            if (modalResizeTimer) { clearTimeout(modalResizeTimer); }
            $root.off('.' + eventNamespace);
            $(window).off('.' + eventNamespace);
            $(document).off('keydown' + modalEventNamespace);
            if ($modal) {
                var $overlay = $modal.data('overlay');
                if ($overlay) { $overlay.remove(); }
                $modal = null;
            }
            $root.remove();
        };
    };

    VAS.VAS_143_DOInvoicingWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.windowNo = windowNo;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_143_DOInvoicingWidget.prototype.widgetSizeChange = function () { };

    VAS.VAS_143_DOInvoicingWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_143_DOInvoicingWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_143_DOInvoicingWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_143_DOInvoicingWidget.prototype.dispose = function () {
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
