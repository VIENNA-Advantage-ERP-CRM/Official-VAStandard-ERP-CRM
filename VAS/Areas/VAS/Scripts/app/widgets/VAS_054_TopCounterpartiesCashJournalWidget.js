/**
 * Top Counterparties - Cash Journal
 * Purpose - Shows top net counterparties from cash journal lines.
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────
 *  #  | Current Text                         | Message Key
 * ----+--------------------------------------+--------------------------------
 *  1  | Top Counterparties                   | VAS_054_TopCounterparties
 *  2  | Records Created in Last 30 Days      | VAS_054_DialogSubtitle
 *  3  | All parties ->                       | VAS_054_AllParties
 *  4  | No counterparties found              | VAS_054_NoData
 *  5  | Unable to load top counterparties    | VAS_054_LoadError
 *  6  | Previous                             | VAS_054_Previous
 *  7  | Next                                 | VAS_054_Next
 *  8  | Of                                   | VAS_054_Of
 *  9  | Showing                              | VAS_054_Showing
 * 10  | Session Expired                      | VAS_054_SessionExpired
 * 11  | Customer                             | VAS_054_Customer
 * 12  | Vendor                               | VAS_054_Vendor
 * 13  | Bank                                 | VAS_054_Bank
 * 14  | Cashbook                             | VAS_054_Cashbook
 * 15  | Other                                | VAS_054_Other
 * 16  | Unknown                              | VAS_054_Unknown
 * 17  | Empty response                       | VAS_054_EmptyResponse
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

    VAS.VAS_054_TopCounterpartiesCashJournalWidget = function () {
        var $self = this;

        this.frame = null;
        this.windowNo = 0;
        this.AD_UserHomeWidgetID = 0;

        var $root = null;
        var isDisposed = false;
        var ajaxRequest = null;

        var $footer = null;
        var $body = null;
        var $pageInfo = null;
        var $prevBtn = null;
        var $nextBtn = null;
        var $pageText = null;
        var resizeObserver = null;

        var pageNo = 1;
        var pageSize = 2;
        var totalPages = 0;
        var totalRecords = 0;

        function lbl(key, fallback) {
            return VIS.Msg.getMsg(key);
        }

        function safeNumber(value) {
            var numberValue = Number(value || 0);
            return isNaN(numberValue) ? 0 : numberValue;
        }

        function parseResponse(response) {
            var data = response;

            if (data && data.d) {
                data = data.d;
            }

            if (typeof data === 'string') {
                try {
                    data = JSON.parse(data);
                }
                catch (e1) {
                    return {
                        success: false,
                        error: data
                    };
                }
            }

            if (typeof data === 'string') {
                try {
                    data = JSON.parse(data);
                }
                catch (e2) {
                    return {
                        success: false,
                        error: data
                    };
                }
            }

            return data;
        }

        function getPrecision(precision) {
            var stdPrecision = Number(precision);
            return isNaN(stdPrecision) || stdPrecision < 0 ? 2 : stdPrecision;
        }

        /* ── Currency label ─────────────────────────────────────────────
           Prefer the currency symbol; fall back to the ISO code when no
           symbol is available (IQD's ISO renders as the short 'ID'). */
        function getCurrencyLabel(currencySymbol, currencyISO) {
            var symbol = String(currencySymbol || '').trim();
            if (symbol) {
                return symbol;
            }

            var iso = String(currencyISO || '').trim();
            return iso.toUpperCase() === 'IQD' ? 'ID' : iso;
        }

        /*
         * Per-row Volume — aggregate cash volume, so a compact amount (K/L/Cr or
         * M/B tiers by base currency) composed by VAS.formatAmountByBrowser: the
         * browser culture places the minus and the currency sign; falls back to
         * sign + currency + magnitude.
         */
        function formatVolume(item) {
            var numericValue = safeNumber(item && item.displayAmount);
            var currency = getCurrencyLabel(item && item.currencySymbol, item && item.currencyISO);

            if (window.VAS && typeof VAS.formatAmountByBrowser === 'function') {
                return VAS.formatAmountByBrowser(numericValue, item && item.currencyISO,
                    getPrecision(item && item.stdPrecision), { compact: true, symbol: currency });
            }

            var sign = numericValue < 0 ? '-' : '';
            var magnitude = VIS.Util.formatCompactAmount(
                numericValue,
                item && item.currencyISO,
                getPrecision(item && item.stdPrecision)
            );

            return sign + currency + magnitude;
        }

        function showBusy(show) {
            if (!$root) {
                return;
            }

            var widgetId = $self.AD_UserHomeWidgetID;
            var $busy = $root.find('#VAS_054_counterparties-busy-' + widgetId);

            if (show) {
                $busy.addClass('is-visible');
            }
            else {
                $busy.removeClass('is-visible');
            }
        }

        function buildLayout() {
            var widgetId = $self.AD_UserHomeWidgetID;

            var chevL =
                '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" ' +
                'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                '<polyline points="15 18 9 12 15 6"></polyline>' +
                '</svg>';

            var chevR =
                '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" ' +
                'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                '<polyline points="9 18 15 12 9 6"></polyline>' +
                '</svg>';

            $root = $('<div>', {
                'class': 'VAS_054_counterparties-root',
                'id': 'VAS_054_counterparties-root-' + widgetId
            });

            var $card = $('<section>', {
                'class': 'VAS_054_counterparties-card',
                'data-msgkey': 'VAS_054_TopCounterparties',
                'aria-label': lbl('VAS_054_TopCounterparties', 'Top Counterparties')
            });

            var $busy = $('<div>', {
                'class': 'VAS_054_counterparties-busy vis-busyindicatorouterwrap',
                'id': 'VAS_054_counterparties-busy-' + widgetId,
                'html': '<div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div>'
            });

            var $header = $('<div>', {
                'class': 'VAS_054_counterparties-header'
            });

            var $titleRow = $('<div>', {
                'class': 'VAS_054_counterparties-title-row'
            });

            var $icon = $(
                '<span class="VAS_054_counterparties-icon">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
                'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>' +
                '<circle cx="9" cy="7" r="4"></circle>' +
                '<path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>' +
                '<path d="M16 3.13a4 4 0 0 1 0 7.75"></path>' +
                '</svg>' +
                '</span>'
            );

            // Title + subtitle stack (shared Widget Header pattern) — replaces the
            // former "Last 30 Days" meta chip.
            var $titleWrap = $('<div>', {
                'class': 'VAS_054_counterparties-title-wrap'
            });

            var $title = $('<span>', {
                'class': 'VAS_054_counterparties-title',
                'id': 'VAS_054_counterparties-title-' + widgetId,
                'data-msgkey': 'VAS_054_TopCounterparties',
                'text': lbl('VAS_054_TopCounterparties', 'Top Counterparties')
            });

            var $subtitle = $('<span>', {
                'class': 'VAS_054_counterparties-subtitle',
                'id': 'VAS_054_counterparties-subtitle-' + widgetId,
                'data-msgkey': 'VAS_054_DialogSubtitle',
                'text': lbl('VAS_054_DialogSubtitle', 'Records Created in Last 30 Days'),
                'title': lbl('VAS_054_DialogSubtitle', 'Records Created in Last 30 Days')
            });

            $titleWrap.append($title).append($subtitle);

            $body = $('<div>', {
                'class': 'VAS_054_counterparties-body'
            });

            var $table = $('<table>', {
                'class': 'VAS_054_counterparties-table'
            });

            var $thead = $('<thead>').appendTo($table);
            var $headerRow = $('<tr>').appendTo($thead);

            $('<th>', { 'class': 'VAS_054_counterparties-col-avatar' }).appendTo($headerRow);
            $('<th>', { 'class': 'VAS_054_counterparties-col-party',  'data-msgkey': 'VAS_054_ColParty', 'text': lbl('VAS_054_ColParty',  'Party')     }).appendTo($headerRow);
            $('<th>', { 'class': 'VAS_054_counterparties-col-type',   'data-msgkey': 'VAS_054_ColType', 'text': lbl('VAS_054_ColType',   'Type')      }).appendTo($headerRow);
            $('<th>', { 'class': 'VAS_054_counterparties-col-txns',   'data-msgkey': 'VAS_054_ColTxns', 'text': lbl('VAS_054_ColTxns',   'Txns')      }).appendTo($headerRow);
            $('<th>', { 'class': 'VAS_054_counterparties-col-trend',  'data-msgkey': 'VAS_054_ColTrend', 'text': lbl('VAS_054_ColTrend',  '30d Trend') }).appendTo($headerRow);
            $('<th>', { 'class': 'VAS_054_counterparties-col-volume', 'data-msgkey': 'VAS_054_ColVolume', 'text': lbl('VAS_054_ColVolume', 'Volume')    }).appendTo($headerRow);

            var $list = $('<tbody>', {
                'id': 'VAS_054_counterparties-list-' + widgetId
            });

            $table.append($list);
            $body.append($table);

            var $state = $('<div>', {
                'class': 'VAS_054_counterparties-state',
                'id': 'VAS_054_counterparties-state-' + widgetId
            });

            $footer = $('<div>', {
                'class': 'VAS_054_counterparties-footer',
                'style': 'display:none;'
            });

            $pageInfo = $('<span>', {
                'class': 'VAS_054_counterparties-footer-info'
            });

            var $pager = $('<div>', {
                'class': 'VAS_054_counterparties-pager'
            });

            $prevBtn = $('<button>', {
                'type': 'button',
                'class': 'VAS_054_counterparties-page-btn VAS_054_counterparties-prev',
                'data-msgkey': 'VAS_054_Previous',
                'aria-label': lbl('VAS_054_Previous', 'Previous'),
                'html': chevL
            });

            $pageText = $('<span>', {
                'class': 'VAS_054_counterparties-page-text'
            });

            $nextBtn = $('<button>', {
                'type': 'button',
                'class': 'VAS_054_counterparties-page-btn VAS_054_counterparties-next',
                'data-msgkey': 'VAS_054_Next',
                'aria-label': lbl('VAS_054_Next', 'Next'),
                'html': chevR
            });

            $prevBtn.on('click', function () {
                if (pageNo <= 1) {
                    return;
                }

                pageNo--;
                loadData();
            });

            $nextBtn.on('click', function () {
                if (totalPages <= 1 || pageNo >= totalPages) {
                    return;
                }

                pageNo++;
                loadData();
            });

            $pager.append($prevBtn).append($pageText).append($nextBtn);
            $footer.append($pageInfo).append($pager);

            $titleRow.append($icon).append($titleWrap);
            $header.append($titleRow);

            $card
                .append($busy)
                .append($header)
                .append($body)
                .append($footer)
                .append($state);

            $root.append($card);
        }

        function setState(message, msgKey) {
            if (!$root) {
                return;
            }

            var widgetId = $self.AD_UserHomeWidgetID;

            totalRecords = 0;
            totalPages = 0;

            $root.find('#VAS_054_counterparties-state-' + widgetId)
                .text(message || '')
                .attr('data-msgkey', msgKey || null)
                .addClass('is-visible');

            $root.find('#VAS_054_counterparties-list-' + widgetId).empty();

            updatePager();
        }

        function clearState() {
            if (!$root) {
                return;
            }

            var widgetId = $self.AD_UserHomeWidgetID;

            $root.find('#VAS_054_counterparties-state-' + widgetId)
                .removeClass('is-visible')
                .text('')
                .attr('data-msgkey', null);
        }

        function updatePager() {
            if ($pageText) {
                $pageText.text(totalPages > 1 ? (pageNo + ' ' + lbl('VAS_054_Of', 'of') + ' ' + totalPages) : '').attr('data-msgkey', totalPages > 1 ? 'VAS_054_Of' : null);
            }

            if ($pageInfo) {
                if (totalRecords > 0) {
                    var from = (pageNo - 1) * pageSize + 1;
                    var to = Math.min(pageNo * pageSize, totalRecords);

                    $pageInfo.text(
                        lbl('VAS_054_Showing', 'Showing') +
                        ' ' +
                        from +
                        '–' +
                        to +
                        ' ' +
                        lbl('VAS_054_Of', 'of') +
                        ' ' +
                        totalRecords
                    ).attr('data-msgkey', 'VAS_054_Showing, VAS_054_Of');
                }
                else {
                    $pageInfo.text('').attr('data-msgkey', null);
                }
            }

            if ($prevBtn) {
                $prevBtn.prop('disabled', pageNo <= 1 || totalPages <= 1);
            }

            if ($nextBtn) {
                $nextBtn.prop('disabled', totalPages <= 1 || pageNo >= totalPages);
            }

            if ($footer) {
                $footer.css('display', totalPages > 1 ? 'flex' : 'none');
            }
        }

        function updateAdaptivePageSize(shouldReload) {
            if (!$body || !$body[0]) {
                return;
            }

            var headerHeight = $body.find('thead').outerHeight() || 0;
            var availableHeight = Math.max(0, $body[0].clientHeight - headerHeight);

            /* Measure an actual rendered row so the page fits exactly (rows are
               clipped rather than scrolled now); fall back to a scaled default. */
            var firstRow = $body.find('tbody tr')[0];
            var rowHeight = firstRow && firstRow.offsetHeight ? firstRow.offsetHeight : 48;
            var nextPageSize = Math.max(3, Math.floor(availableHeight / rowHeight));

            if (nextPageSize === pageSize) {
                return;
            }

            var firstVisibleRecord = ((pageNo - 1) * pageSize) + 1;
            pageSize = nextPageSize;
            pageNo = Math.max(1, Math.ceil(firstVisibleRecord / pageSize));

            if (shouldReload) {
                loadData();
            }
        }

        function setupAdaptivePagination() {
            updateAdaptivePageSize(false);

            window.setTimeout(function () {
                updateAdaptivePageSize(true);
            }, 0);

            if (!window.ResizeObserver || !$body || !$body[0]) {
                return;
            }

            resizeObserver = new ResizeObserver(function () {
                updateAdaptivePageSize(true);
            });

            resizeObserver.observe($body[0]);
        }

        function resetHorizontalScroll() {
            if (!$root) {
                return;
            }

            $root.find('.VAS_054_counterparties-body').scrollLeft(0);
        }

        function buildSparkline(trend) {
            var points = trend === 'down'
                ? '2,8 12,11 22,7 32,12 42,8 52,13 62,15'
                : trend === 'flat'
                    ? '2,10 12,10 22,10 32,10 42,10 52,10 62,10'
                    : '2,14 12,11 22,13 32,8 42,10 52,6 62,4';

            return '<svg class="VAS_054_counterparties-sparkline VAS_054_counterparties-sparkline-' + (trend || 'flat') + '" ' +
                'viewBox="0 0 64 20" preserveAspectRatio="none" aria-hidden="true">' +
                '<polyline points="' + points + '"></polyline>' +
                '</svg>';
        }

        function renderData(data) {
            if (!$root || isDisposed) {
                return;
            }

            var widgetId = $self.AD_UserHomeWidgetID;
            var items = data.items || [];
            var $list = $root.find('#VAS_054_counterparties-list-' + widgetId);

            pageNo = safeNumber(data.pageNo) > 0 ? safeNumber(data.pageNo) : pageNo;
            pageSize = safeNumber(data.pageSize) > 0 ? safeNumber(data.pageSize) : pageSize;
            totalRecords = safeNumber(data.totalRecords || data.totalCounterparties);
            totalPages = pageSize > 0 ? Math.ceil(totalRecords / pageSize) : 0;

            clearState();

            var title = data.title || lbl('VAS_054_TopCounterparties', 'Top Counterparties');
            $root.find('#VAS_054_counterparties-title-' + widgetId)
                .text(title)
                .attr('title', title)
                .attr('data-msgkey', data.title ? null : 'VAS_054_TopCounterparties');

            $list.empty();

            if (!items.length) {
                setState(lbl('VAS_054_NoData', 'No counterparties found'), 'VAS_054_NoData');
                return;
            }

            $.each(items, function (index, item) {
                var $row = $('<tr>', {
                    'class': 'VAS_054_counterparties-row'
                });

                var $avatarCell = $('<td>', {
                    'class': 'VAS_054_counterparties-cell-avatar'
                }).append(
                    $('<span>', {
                        'class': 'VAS_054_counterparties-avatar VAS_054_counterparties-avatar-' + (item.typeClass || 'other'),
                        'text': item.initials || '--'
                    })
                );

                var $nameCell = $('<td>', {
                    'class': 'VAS_054_counterparties-cell-party'
                }).append(
                    $('<div>', {
                        'class': 'VAS_054_counterparties-name',
                        'text': item.name || '-',
                        'title': item.name || '-'
                    })
                );

                // Type reads as plain text (no chip / pill) — the cell truncates
                // with an ellipsis and carries the full value as its tooltip.
                var $typeCell = $('<td>', {
                    'class': 'VAS_054_counterparties-cell-type',
                    'text': item.typeText || '-',
                    'title': item.typeText || '-'
                });

                var $count = $('<td>', {
                    'class': 'VAS_054_counterparties-count',
                    'text': safeNumber(item.entryCount).toLocaleString(window.navigator.language)
                });

                var $spark = $('<td>', {
                    'class': 'VAS_054_counterparties-spark-wrap',
                    'html': buildSparkline(item.trend)
                });

                var $amountCell = $('<td>', {
                    'class': 'VAS_054_counterparties-cell-volume'
                });

                var volumeText = formatVolume(item);

                var $amount = $('<span>', {
                    'class': 'VAS_054_counterparties-amount',
                    'text': volumeText,
                    'title': volumeText
                });

                $amountCell.append($amount);

                $row
                    .append($avatarCell)
                    .append($nameCell)
                    .append($typeCell)
                    .append($count)
                    .append($spark)
                    .append($amountCell);

                $list.append($row);
            });

            updatePager();
            resetHorizontalScroll();

            /* Rows are on screen now, so the capacity can be measured for real
               (the first pass only had the fallback height). No-ops when the size
               is unchanged, so it settles after at most one extra fetch. */
            if (items.length) {
                updateAdaptivePageSize(true);
            }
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
                url: VIS.Application.contextUrl + 'VAS/VAS_054_TopCounterpartiesCashJournal/GetTopCounterparties',
                type: 'GET',
                cache: false,
                data: {
                    pageNo: pageNo,
                    pageSize: pageSize
                },
                success: function (response) {
                    if (isDisposed) {
                        return;
                    }

                    var data = parseResponse(response);

                    if (!data) {
                        setState(lbl('VAS_054_EmptyResponse', 'Empty response'), 'VAS_054_EmptyResponse');
                        return;
                    }

                    if (data.error === 'VAS_054_SessionExpired') {
                        setState(lbl('VAS_054_SessionExpired', 'Session Expired'), 'VAS_054_SessionExpired');
                        return;
                    }

                    if (data.success === false || data.error) {
                        setState(data.error || lbl('VAS_054_LoadError', 'Unable to load top counterparties'), data.error ? null : 'VAS_054_LoadError');
                        return;
                    }

                    renderData(data);
                },
                error: function (xhr, status, errorThrown) {
                    if (isDisposed) {
                        return;
                    }

                    var msg = '';
                    var msgKey = null;

                    if (xhr && xhr.responseText) {
                        msg = xhr.responseText;
                    }
                    else if (errorThrown) {
                        msg = errorThrown;
                    }
                    else {
                        msg = status || lbl('VAS_054_LoadError', 'Unable to load top counterparties');
                        msgKey = status ? null : 'VAS_054_LoadError';
                    }

                    console.log('VAS_054 AJAX error:', status, errorThrown, xhr);
                    setState(msg, msgKey);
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
            setupAdaptivePagination();
            loadData();
        };

        this.refreshWidget = function () {
            pageNo = 1;
            loadData();
        };

        this.disposeComponent = function () {
            isDisposed = true;

            if (ajaxRequest && ajaxRequest.readyState !== 4) {
                ajaxRequest.abort();
            }

            if ($root) {
                $root.off();
                $root.remove();
            }

            if (resizeObserver) {
                resizeObserver.disconnect();
            }

            ajaxRequest = null;
            resizeObserver = null;
            $body = null;
            $root = null;
        };

        this.getRoot = function () {
            return $root;
        };
    };

    VAS.VAS_054_TopCounterpartiesCashJournalWidget.prototype.init = function (windowNo, frame) {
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

    VAS.VAS_054_TopCounterpartiesCashJournalWidget.prototype.widgetSizeChange = function (height, width) {
    };

    VAS.VAS_054_TopCounterpartiesCashJournalWidget.prototype.dispose = function () {
        this.disposeComponent();

        if (this.frame) {
            this.frame.dispose();
        }

        this.frame = null;
    };

    VAS.VAS_054_TopCounterpartiesCashJournal = VAS.VAS_054_TopCounterpartiesCashJournalWidget;

})(VAS, jQuery);
