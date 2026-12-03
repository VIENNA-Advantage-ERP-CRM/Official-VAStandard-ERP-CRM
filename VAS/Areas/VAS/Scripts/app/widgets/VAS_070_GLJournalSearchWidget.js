/************************************************************
 * Module Name    : VAS
 * Purpose        : GL Journal Search Widget
 *                  Full-width 9x1 dashboard search bar that searches
 *                  GL journals (GL_Journal) and shows the most relevant
 *                  matches in a dropdown. Clicking a result zooms to
 *                  the GL journal record.
 * chronological  : Development
 * Created Date   : 13 June 2026
 * Created by     : Claude (VAS widget pattern)
 *
 * AD_Message keys used (add via System Messages):
 *   VAS_070_Placeholder       => "Search GL journals by Document No., Accounting Schema, Posting type, Ledger, Amount, Status"
 *   VAS_070_Kind              => "GL Journal"
 *   VAS_070_DocSearch_TypeToSearch=> "Type at least 2 characters to search"
 *   VAS_070_DocSearch_NoResults   => "No matching documents"
 *   VAS_070_DocSearch_Error       => "Search failed. Please try again."
 *   VAS_070_DocSearch_Results     => "results"
 *   VAS_070_Posted            => "Posted"
 *   VAS_070_Unposted          => "Unposted"
 *   VAS_070_Ledger            => "Ledger"
 *   VAS_070_StatusCompleted      => "Completed"
 *   VAS_070_StatusClosed         => "Closed"
 *   VAS_070_StatusApproved       => "Approved"
 *   VAS_070_StatusDraft          => "Draft"
 *   VAS_070_StatusInProcess      => "In Process"
 *   VAS_070_StatusWaitingConfirm => "Waiting Confirm"
 *   VAS_070_StatusWaitingPayment => "Waiting Payment"
 *   VAS_070_StatusNotApproved    => "Not Approved"
 *   VAS_070_StatusInvalid        => "Invalid"
 *   VAS_070_StatusVoided         => "Voided"
 *   VAS_070_StatusReversed       => "Reversed"
 ***********************************************************/
; VAS = window.VAS || {};
; (function (VAS, $) {

    VAS.VAS_070_GLJournalSearchWidget = function () {
        // ---- Per-widget configuration ----
        var ENDPOINT      = 'VAS/VAS_070_GLJournalSearchWidget/Search';
        var ZOOM_TABLE    = 'GL_Journal';
        // Zoom target when the widget is NOT hosted inside a window (windowNo < 0).
        // The search payload already carries the resolved AD_Window_ID; these names
        // are the fallback VAS.ZoomUtil resolves from if it ever comes back 0.
        var ZOOM_WINDOW_NAME_NEW = 'VAS_GLJournal';
        var ZOOM_WINDOW_NAME_OLD = 'GL Journal';
        var CHIP_CLASS    = 'gljournal';
        var PLACEHOLDER_K = 'VAS_070_Placeholder';
        var PLACEHOLDER_D = 'Search GL journals by Document No., Accounting Schema, Posting type, Ledger, Amount, Status';
        var KIND_K        = 'VAS_070_Kind';
        var KIND_D        = 'GL Journal';

        this.frame;
        this.windowNo;
        var $bsyDiv;
        var $self = this;
        var $root = $('<div class="h-100 w-100 vas-widget-bg vas-dssrch-root">');
        var $bar, $input, $panel;
        var widgetID = null;

        var windowId = 0;
        var debounceTimer = null;
        var requestSeq = 0;
        var MIN_LEN = 2;
        var PAGE_SIZE = 25;
        var currentTerm = '';
        var loadedCount = 0;
        var hasMore = false;
        var isLoadingMore = false;

        /* ---- Initialise ---- */
        this.initalize = function () {
            widgetID = (VIS.Utility.Util.getValueOfInt(this.widgetInfo.AD_UserHomeWidgetID) !== 0
                ? this.widgetInfo.AD_UserHomeWidgetID
                : $self.windowNo);
            createBusyIndicator();
            buildShell();
            $bsyDiv[0].style.visibility = 'hidden';
        };

        /* ---- No initial data to load; framework hook just clears busy ---- */
        this.intialLoad = function () {
            $bsyDiv[0].style.visibility = 'hidden';
        };

        function buildShell() {
            var placeholder = msg(PLACEHOLDER_K, PLACEHOLDER_D);

            $bar = $('<div class="vas-dssrch-bar" id="vas_dssrch_bar_' + widgetID + '">');
            $bar.append(
                '<svg class="vas-dssrch-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                    '<circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>' +
                '</svg>' +
                '<span class="vas-dssrch-spin"></span>'
            );
            $input = $('<input type="text" class="vas-dssrch-input" autocomplete="off" spellcheck="false">')
                .attr('placeholder', placeholder).attr('data-msgkey', PLACEHOLDER_K);
            $bar.append($input);

            var $clear = $('<button type="button" class="vas-dssrch-clear" tabindex="-1">&#215;</button>');
            $bar.append($clear);
            $root.append($bar);

            // Dropdown lives on <body> so the dashboard cell's overflow:hidden
            // cannot clip it; positioned as a fixed popover under the bar.
            $panel = $('<div class="vas-dssrch-panel" id="vas_dssrch_panel_' + widgetID + '">');
            $('body').append($panel);
            $panel.on('scroll', onPanelScroll);

            wireEvents($clear);
        }

        function wireEvents($clear) {
            $input.on('input', function () {
                var term = $.trim($input.val());
                $bar.toggleClass('vas-dssrch-has-text', term.length > 0);
                scheduleSearch(term);
            });
            $input.on('focus', function () {
                var term = $.trim($input.val());
                if (term.length >= MIN_LEN && $panel.children().length > 0) { openPanel(); }
            });
            $input.on('keydown', function (e) {
                if (e.key === 'Escape' || e.keyCode === 27) { closePanel(); }
            });
            $clear.on('click', function () {
                $input.val('');
                $bar.removeClass('vas-dssrch-has-text');
                setBusy(false);
                closePanel();
                $input.focus();
            });

            $self._onDocClick = function (e) {
                if (!$panel.hasClass('vas-dssrch-open')) { return; }
                if ($bar[0].contains(e.target) || $panel[0].contains(e.target)) { return; }
                closePanel();
            };
            $self._onReflow = function () {
                if ($panel.hasClass('vas-dssrch-open')) { positionPanel(); }
            };
            document.addEventListener('mousedown', $self._onDocClick, true);
            window.addEventListener('resize', $self._onReflow, true);
            window.addEventListener('scroll', $self._onReflow, true);
        }

        /* ---- Debounced search ---- */
        function scheduleSearch(term) {
            if (debounceTimer) { window.clearTimeout(debounceTimer); }
            if (term.length === 0) { setBusy(false); closePanel(); return; }
            if (term.length < MIN_LEN) { setBusy(false); renderHint(); return; }
            setBusy(true);
            debounceTimer = window.setTimeout(function () { runSearch(term); }, 280);
        }

        function runSearch(term) {
            var mySeq = ++requestSeq;
            currentTerm = term;
            loadedCount = 0;
            hasMore = false;
            isLoadingMore = false;
            $.ajax({
                url: VIS.Application.contextUrl + ENDPOINT,
                data: { query: term, maxRows: PAGE_SIZE, offset: 0 },
                dataType: 'json',
                async: true,
                success: function (res) {
                    if (mySeq !== requestSeq) { return; }
                    setBusy(false);
                    var data = null;
                    try { data = (typeof res === 'string') ? JSON.parse(res) : res; } catch (e) { }
                    if (data) {
                        windowId = VIS.Utility.Util.getValueOfInt(data.WindowId);
                    }
                    var items = data ? (data.Items || []) : [];
                    loadedCount = items.length;
                    hasMore = data ? !!data.HasMore : (items.length === PAGE_SIZE);
                    renderResults(items);
                },
                error: function () {
                    if (mySeq !== requestSeq) { return; }
                    setBusy(false);
                    renderError();
                }
            });
        }

        /* ---- Infinite scroll: fetch the next page and append ---- */
        function onPanelScroll() {
            if (!hasMore || isLoadingMore) { return; }
            if (!$panel.hasClass('vas-dssrch-open')) { return; }
            var el = $panel[0];
            if (el.scrollTop + el.clientHeight >= el.scrollHeight - 56) { loadMore(); }
        }

        function loadMore() {
            if (isLoadingMore || !hasMore) { return; }
            isLoadingMore = true;
            var mySeq = requestSeq;
            var term = currentTerm;
            var offset = loadedCount;
            showMoreSpinner(true);
            $.ajax({
                url: VIS.Application.contextUrl + ENDPOINT,
                data: { query: term, maxRows: PAGE_SIZE, offset: offset },
                dataType: 'json',
                async: true,
                success: function (res) {
                    if (mySeq !== requestSeq) { isLoadingMore = false; return; }
                    var data = null;
                    try { data = (typeof res === 'string') ? JSON.parse(res) : res; } catch (e) { }
                    var items = data ? (data.Items || []) : [];
                    appendResults(items);
                    loadedCount += items.length;
                    hasMore = data ? !!data.HasMore : (items.length === PAGE_SIZE);
                    isLoadingMore = false;
                    showMoreSpinner(false);
                    updateCount();
                },
                error: function () {
                    if (mySeq !== requestSeq) { isLoadingMore = false; return; }
                    isLoadingMore = false;
                    showMoreSpinner(false);
                }
            });
        }

        /* ---- Rendering ---- */
        function renderHint() {
            $panel.html(stateHtml(searchSvg(), msg('VAS_070_DocSearch_TypeToSearch', 'Type at least 2 characters to search'), false, 'VAS_070_DocSearch_TypeToSearch'));
            openPanel();
        }

        function renderError() {
            $panel.html(stateHtml(alertSvg(), msg('VAS_070_DocSearch_Error', 'Search failed. Please try again'), true, 'VAS_070_DocSearch_Error'));
            openPanel();
        }

        function renderResults(items) {
            if (!items || items.length === 0) {
                $panel.html(stateHtml(searchSvg(), msg('VAS_070_DocSearch_NoResults', 'No matching documents'), false, 'VAS_070_DocSearch_NoResults'));
                openPanel();
                return;
            }

            var label = msg(KIND_K, KIND_D);
            var html = '<div class="vas-dssrch-count"></div><div class="vas-dssrch-list">';
            for (var i = 0; i < items.length; i++) {
                html += buildRow(items[i], label);
            }
            html += '</div><div class="vas-dssrch-more"><span class="vas-dssrch-more-spin"></span></div>';
            $panel.html(html);

            bindRowClicks($panel.find('.vas-dssrch-list .vas-dssrch-row'));
            updateCount();
            $panel.scrollTop(0);
            openPanel();
        }

        function appendResults(items) {
            if (!items || items.length === 0) { return; }
            var label = msg(KIND_K, KIND_D);
            var html = '';
            for (var i = 0; i < items.length; i++) {
                html += buildRow(items[i], label);
            }
            var $rows = $(html).filter('.vas-dssrch-row');
            $panel.find('.vas-dssrch-list').append($rows);
            bindRowClicks($rows);
        }

        function bindRowClicks($rows) {
            $rows.on('click', function () {
                if ($(this).hasClass('vas-dssrch-nozoom')) { return; }
                zoomTo(VIS.Utility.Util.getValueOfInt($(this).attr('data-id')));
            });
        }

        function updateCount() {
            var text = loadedCount + (hasMore ? '+' : '') + ' ' + msg('VAS_070_DocSearch_Results', 'results');
            $panel.find('.vas-dssrch-count').text(text).attr('data-msgkey', 'VAS_070_DocSearch_Results');
        }

        function showMoreSpinner(on) {
            $panel.find('.vas-dssrch-more').toggleClass('vas-dssrch-more-active', !!on);
        }

        function buildRow(item, label) {
            var hasZoom = item.RecordId > 0;
            var sub = buildSubline(item);
            return (
                '<div class="vas-dssrch-row' + (hasZoom ? '' : ' vas-dssrch-nozoom') + '" data-id="' + VIS.Utility.Util.getValueOfInt(item.RecordId) + '">' +
                    '<span class="vas-dssrch-chip vas-dssrch-chip-' + CHIP_CLASS + '" data-msgkey="' + dsEsc(KIND_K) + '">' + dsEsc(label) + '</span>' +
                    '<div class="vas-dssrch-main">' +
                        '<div class="vas-dssrch-docline">' +
                            '<span class="vas-dssrch-docno">' + dsEsc(item.DocumentNo || '') + '</span>' +
                            statusPill(item.DocStatus) +
                            postedPill(item.Posted) +
                        '</div>' +
                        '<div class="vas-dssrch-title">' + dsEsc(item.Title || '') + '</div>' +
                        (sub ? '<div class="vas-dssrch-subline">' + sub + '</div>' : '') +
                    '</div>' +
                    '<div class="vas-dssrch-meta">' +
                        '<div class="vas-dssrch-amount">' + formatAmount(item.Amount, item.CurSymbol, item.StdPrecision, item.ISOCode) + '</div>' +
                        '<div class="vas-dssrch-date">' + dsEsc(formatDate(item.DocDate)) + '</div>' +
                    '</div>' +
                '</div>'
            );
        }

        /* Muted detail line: posting type · accounting schema · ledger account codes. */
        function buildSubline(item) {
            var parts = [];
            if (item.PostingType) { parts.push(dsEsc(item.PostingType)); }
            if (item.AcctSchema)  { parts.push(dsEsc(item.AcctSchema)); }
            /*if (item.LedgerCode)  { parts.push(dsEsc(msg('VAS_070_Ledger', 'Ledger') + ': ' + item.LedgerCode)); }*/
            return parts.join(' &middot; ');
        }

        /* Posted / Unposted pill (green when posted, muted otherwise). */
        function postedPill(posted) {
            var isPosted = (posted === true) || String(posted).toUpperCase() === 'Y' || String(posted) === 'true';
            return '<span class="vas-dssrch-status vas-dssrch-status-' + (isPosted ? 'ok' : 'muted') + '" data-msgkey="' + (isPosted ? 'VAS_070_Posted' : 'VAS_070_Unposted') + '">' +
                dsEsc(isPosted ? msg('VAS_070_Posted', 'Posted') : msg('VAS_070_Unposted', 'Unposted')) + '</span>';
        }

        // The framework navigates IN-PLACE (no new window) only when the payload's
        // ActionName equals the name of the window currently HOSTING this widget;
        // otherwise it opens a new window. Resolve the host window name from the
        // listener chain and pass it as ActionName.
        function hostWindowName() {
            try {
                var l = $self.listener;
                for (var i = 0; i < 6 && l; i++) {
                    if (l.apanel && l.apanel.gridWindow && l.apanel.gridWindow.getName) {
                        return l.apanel.gridWindow.getName();
                    }
                    if (l.gridWindow && l.gridWindow.getName) {
                        return l.gridWindow.getName();
                    }
                    l = l.listener;
                }
            } catch (e) { }
            return '';
        }

        function zoomTo(recordId) {
            if (!recordId) { return; }
            closePanel();
            try {
                if ($self.windowNo >= 0) {
                    // Navigate the CURRENT window's grid to the clicked record (no new window).
                    $self.widgetFirevalueChanged({
                        "TabWhereClause": ZOOM_TABLE + "." + ZOOM_TABLE + "_ID=" + recordId,
                        "TabLayout": "Y",
                        "TabIndex": "0",
                        "ActionName": hostWindowName() || ZOOM_WINDOW_NAME_NEW,
                        "ActionType": "W"
                    });
                }
                else {
                    // Standalone dashboard - open the GL Journal window on the record.
                    // windowId already comes back with the search payload, so the util
                    // normally has nothing left to resolve.
                    VAS.ZoomUtil.zoomToRecord(ZOOM_TABLE + "_ID", recordId, windowId, ZOOM_WINDOW_NAME_NEW, ZOOM_WINDOW_NAME_OLD)
                        .done(function (id) {
                            if (id > 0) { windowId = id; }
                        });
                }
            } catch (e) { /* zoom is best-effort */ }
        }

        /* ---- Panel helpers ---- */
        function openPanel() { positionPanel(); $panel.addClass('vas-dssrch-open'); $bar.addClass('vas-dssrch-bar-focus'); }
        function closePanel() { $panel.removeClass('vas-dssrch-open'); $bar.removeClass('vas-dssrch-bar-focus'); }
        function positionPanel() {
            if (!$bar || !$bar[0]) { return; }
            var rect = $bar[0].getBoundingClientRect();
            $panel.css({ left: Math.round(rect.left) + 'px', top: Math.round(rect.bottom + 6) + 'px', width: Math.round(rect.width) + 'px' });
        }
        function setBusy(on) { $bar.toggleClass('vas-dssrch-busy', !!on); }

        /* ---- Formatters / helpers ---- */
        // Amount is shown in the journal's OWN document currency (symbol + precision come
        // per row from the server - no conversion). Sign goes BEFORE the currency symbol and
        // there is NO space between symbol and amount (e.g. -$134.99, not $ -134.99).
        // With the row's ISO code the shared formatter places sign and symbol in the browser culture.
        function formatAmount(number, symbol, precision, iso) {
            var n = (typeof number === 'number') ? number : parseFloat(number);
            if (isNaN(n)) { return ''; }
            var prec = (typeof precision === 'number' && precision >= 0) ? precision : 2;
            if (iso && window.VAS && typeof VAS.formatAmountByBrowser === 'function') {
                try { return dsEsc(VAS.formatAmountByBrowser(n, iso, prec, { symbol: symbol || '' })); } catch (e) { if (window.console) { console.log(e); } }
            }
            var sign = n < 0 ? '-' : '';
            var formatted = Math.abs(n).toLocaleString(window.navigator.language, { minimumFractionDigits: prec, maximumFractionDigits: prec });
            return sign + (symbol || '') + formatted;
        }
        function formatDate(iso) {
            if (!iso) { return ''; }
            var parts = String(iso).split('-');
            if (parts.length !== 3) { return iso; }
            var d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
            if (isNaN(d.getTime())) { return iso; }
            return d.toLocaleDateString(window.navigator.language, { year: 'numeric', month: 'short', day: '2-digit' });
        }
        function statusPill(code) {
            if (!code) { return ''; }
            var m = statusMeta(code);
            return '<span class="vas-dssrch-status vas-dssrch-status-' + m.tone + '"' + (m.key ? ' data-msgkey="' + m.key + '"' : '') + '>' + dsEsc(m.label) + '</span>';
        }

        function statusMeta(code) {
            switch (String(code).toUpperCase()) {
                case 'CO': return { label: msg('VAS_070_StatusCompleted'),      key: 'VAS_070_StatusCompleted',      tone: 'ok' };
                case 'CL': return { label: msg('VAS_070_StatusClosed'),         key: 'VAS_070_StatusClosed',         tone: 'ok' };
                case 'AP': return { label: msg('VAS_070_StatusApproved'),       key: 'VAS_070_StatusApproved',       tone: 'info' };
                case 'DR': return { label: msg('VAS_070_StatusDraft'),          key: 'VAS_070_StatusDraft',          tone: 'muted' };
                case 'IP': return { label: msg('VAS_070_StatusInProcess'),      key: 'VAS_070_StatusInProcess',      tone: 'warn' };
                case 'WC': return { label: msg('VAS_070_StatusWaitingConfirm'), key: 'VAS_070_StatusWaitingConfirm', tone: 'warn' };
                case 'WP': return { label: msg('VAS_070_StatusWaitingPayment'), key: 'VAS_070_StatusWaitingPayment', tone: 'warn' };
                case 'NA': return { label: msg('VAS_070_StatusNotApproved'),    key: 'VAS_070_StatusNotApproved',    tone: 'err' };
                case 'IN': return { label: msg('VAS_070_StatusInvalid'),        key: 'VAS_070_StatusInvalid',        tone: 'err' };
                case 'VO': return { label: msg('VAS_070_StatusVoided'),         key: 'VAS_070_StatusVoided',         tone: 'err' };
                case 'RE': return { label: msg('VAS_070_StatusReversed'),       key: 'VAS_070_StatusReversed',       tone: 'err' };
                default:   return { label: code,              tone: 'muted' };
            }
        }

        function msg(key, fallback) {
            return VIS.Msg.getMsg(key);
        }

        function dsEsc(str) {
            return String(str == null ? '' : str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        }
        function searchSvg() {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>';
        }
        function alertSvg() {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>';
        }
        function stateHtml(svg, text, isError, msgKey) {
            return '<div class="vas-dssrch-state' + (isError ? ' vas-dssrch-state-error' : '') + '"' + (msgKey ? ' data-msgkey="' + dsEsc(msgKey) + '"' : '') + '>' + svg + dsEsc(text) + '</div>';
        }

        function createBusyIndicator() {
            $bsyDiv = $('<div class="vis-busyindicatorouterwrap vas-widget-busy-wrap"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $bsyDiv[0].style.visibility = 'hidden';
            $root.append($bsyDiv);
        }

        this.refreshWidget = function () {
            if (debounceTimer) { window.clearTimeout(debounceTimer); }
            requestSeq++;
            currentTerm = '';
            loadedCount = 0;
            hasMore = false;
            isLoadingMore = false;
            $input.val('');
            $bar.removeClass('vas-dssrch-has-text');
            setBusy(false);
            $panel.empty();
            closePanel();
        };

        this.getRoot = function () { return $root; };

        this._teardown = function () {
            if (debounceTimer) { window.clearTimeout(debounceTimer); }
            if ($self._onDocClick) { document.removeEventListener('mousedown', $self._onDocClick, true); }
            if ($self._onReflow) {
                window.removeEventListener('resize', $self._onReflow, true);
                window.removeEventListener('scroll', $self._onReflow, true);
            }
            if ($panel) { $panel.remove(); }
        };
    };

    VAS.VAS_070_GLJournalSearchWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.widgetInfo = frame.widgetInfo;
        this.windowNo = windowNo;
        this.initalize();
        this.frame.getContentGrid().append(this.getRoot());
        var self = this;
        window.setTimeout(function () { self.intialLoad(); }, 50);
    };
    VAS.VAS_070_GLJournalSearchWidget.prototype.refreshWidget = function () { this.refreshWidget(); };
    VAS.VAS_070_GLJournalSearchWidget.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_070_GLJournalSearchWidget.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) {
            this.listener.widgetFirevalueChanged(value);
        }
    };

    VAS.VAS_070_GLJournalSearchWidget.prototype.widgetSizeChange = function (widget) { this.widgetInfo = widget; };
    VAS.VAS_070_GLJournalSearchWidget.prototype.dispose = function () {
        if (this._teardown) { this._teardown(); }
        if (this.frame) { this.frame.dispose(); }
        this.frame = null;
        this.windowNo = null;
    };

})(VAS, jQuery);
