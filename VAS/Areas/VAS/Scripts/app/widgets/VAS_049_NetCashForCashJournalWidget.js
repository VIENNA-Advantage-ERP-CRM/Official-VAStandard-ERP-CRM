/**
 * Net Cash — Cash Journal
 * Purpose - Shows today's net cash position from Cash Journal cash in minus cash out.
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────
 *  #  | Current Text                         | Message Key
 * ----+--------------------------------------+--------------------------------
 *  1  | Net cash                             | VAS_049_NetCash
 *  2  | Today’s Net Cash Movement            | VAS_049_Subtitle
 *  3  | Loading                              | VAS_049_Loading
 *  4  | No data                              | VAS_049_NoData
 *  5  | Unable to load net cash              | VAS_049_LoadError
 *  6  | Positive cash day                    | VAS_049_PositiveCashDay
 *  7  | Negative cash day                    | VAS_049_NegativeCashDay
 *  8  | Neutral cash day                     | VAS_049_NeutralCashDay
 *  9  | Session Expired                      | VAS_049_SessionExpired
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

    VAS.VAS_049_NetCashForCashJournalWidget = function () {
        var $self = this;
        var $root = null;
        var isDisposed = false;
        var ajaxRequest = null;

        function lbl(key, fallback) {
            return VIS.Msg.getMsg(key);
        }

        function getPrecision(precision) {
            var stdPrecision = Number(precision);

            return isNaN(stdPrecision) || stdPrecision < 0 ? 2 : stdPrecision;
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

        function getSignPrefix(value) {
            var numberValue = safeNumber(value);
            return numberValue > 0 ? '+' : numberValue < 0 ? '−' : '';
        }

        /*
         * KPI hero value — compact amount (K/L/Cr or M/B tiers by base currency)
         * composed by VAS.formatAmountByBrowser with the +/− markers of
         * getSignPrefix; the browser culture places the sign and the currency.
         * Falls back to sign + currency + magnitude.
         */
        function formatSignedAmount(value, currencySymbol, currencyISO, precision) {
            var numericValue = safeNumber(value);
            var currency = getCurrencyLabel(currencySymbol, currencyISO);

            if (window.VAS && typeof VAS.formatAmountByBrowser === 'function') {
                return VAS.formatAmountByBrowser(numericValue, currencyISO, getPrecision(precision),
                    { compact: true, symbol: currency, minusSign: '−', positiveSign: '+' });
            }

            var sign = getSignPrefix(numericValue);
            var magnitude = VIS.Util.formatCompactAmount(numericValue, currencyISO, getPrecision(precision));
            return sign + currency + magnitude;
        }

        function renderSignedAmount($target, value, currencySymbol, currencyISO, precision) {
            $target.text(formatSignedAmount(value, currencySymbol, currencyISO, precision));
        }

        function getStatusText(value) {
            var numberValue = safeNumber(value);

            if (numberValue > 0) {
                return lbl('VAS_049_PositiveCashDay', 'Positive cash day');
            }

            if (numberValue < 0) {
                return lbl('VAS_049_NegativeCashDay', 'Negative cash day');
            }

            return lbl('VAS_049_NeutralCashDay', 'Neutral cash day');
        }

        /* data-msgkey: key behind getStatusText(value). */
        function getStatusKey(value) {
            var numberValue = safeNumber(value);
            return numberValue > 0 ? 'VAS_049_PositiveCashDay' : numberValue < 0 ? 'VAS_049_NegativeCashDay' : 'VAS_049_NeutralCashDay';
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

        function buildLayout() {
            var widgetId = $self.AD_UserHomeWidgetID;

            $root = $('<div>', {
                'class': 'VAS_net-cash-cash-journal-root',
                'id': 'VAS_049_net-cash-cash-journal-root-' + widgetId
            });

            var $card = $('<section>', {
                'class': 'VAS_net-cash-cash-journal-card',
                'data-msgkey': 'VAS_049_NetCash',
                'aria-label': lbl('VAS_049_NetCash', 'Net cash')
            });

            var $busy = $('<div>', {
                'class': 'VAS_net-cash-cash-journal-busy vis-busyindicatorouterwrap',
                'id': 'VAS-gljtm-busy-' + widgetId,
                'html': '<div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div>'
            });

            var $header = $('<div>', {
                'class': 'VAS_net-cash-cash-journal-row'
            });

            var $titleWrap = $('<div>', {
                'class': 'VAS_net-cash-cash-journal-title-wrap'
            });

            var $title = $('<span>', {
                'class': 'VAS_net-cash-cash-journal-label',
                'id': 'VAS_049_net-cash-title-' + widgetId,
                'data-msgkey': 'VAS_049_NetCash',
                'text': lbl('VAS_049_NetCash', 'Net cash')
            });

            // Static widget subtitle (not the server's badge text, which only
            // carries the period name).
            var subtitleText = lbl('VAS_049_Subtitle', 'Today’s Net Cash Movement');

            var $date = $('<span>', {
                'class': 'VAS_net-cash-cash-journal-subtitle',
                'id': 'VAS_049_net-cash-date-' + widgetId,
                'data-msgkey': 'VAS_049_Subtitle',
                'text': subtitleText,
                'title': subtitleText
            });

            var $value = $('<div>', {
                'class': 'VAS_net-cash-cash-journal-value VAS_net-cash-cash-journal-value-neutral',
                'id': 'VAS_049_net-cash-value-' + widgetId
            });

            renderSignedAmount($value, 0);

            var $footer = $('<div>', {
                'class': 'VAS_net-cash-cash-journal-footer'
            });

            var $delta = $('<span>', {
                'class': 'VAS_net-cash-cash-journal-delta VAS_net-cash-cash-journal-delta-neutral',
                'id': 'VAS_049_net-cash-delta-' + widgetId
            });

            var $icon = $(
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<polyline points="18 15 12 9 6 15"></polyline>' +
                '</svg>'
            );

            var $deltaText = $('<span>', {
                'id': 'VAS_049_net-cash-delta-text-' + widgetId,
                'text': formatSignedAmount(0)
            });

            var $description = $('<span>', {
                'class': 'VAS_net-cash-cash-journal-description',
                'id': 'VAS_049_net-cash-description-' + widgetId,
                'data-msgkey': getStatusKey(0),
                'text': getStatusText(0)
            });

            var $state = $('<div>', {
                'class': 'VAS_net-cash-cash-journal-state',
                'id': 'VAS_049_net-cash-state-' + widgetId
            });

            var $iconWell = $('<span>', {
                'class': 'VAS_net-cash-cash-journal-icon',
                'aria-hidden': 'true',
                'html': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21 16-4 4-4-4"/><path d="M17 20V4"/><path d="m3 8 4-4 4 4"/><path d="M7 4v16"/></svg>'
            });

            $delta.append($icon).append($deltaText);
            $footer.append($delta).append($description);
            $titleWrap.append($title).append($date);
            $header.append($iconWell).append($titleWrap);
            $card.append($busy).append($header).append($value).append($footer).append($state);
            $root.append($card);
        }

        function setState(message, msgKey) {
            if (!$root) {
                return;
            }

            var widgetId = $self.AD_UserHomeWidgetID;

            $root.find('#VAS_049_net-cash-state-' + widgetId)
                .text(message || '')
                .attr('data-msgkey', msgKey || null)
                .addClass('is-visible');

            $root.find('#VAS_049_net-cash-value-' + widgetId)
                .removeClass('VAS_net-cash-cash-journal-value-positive VAS_net-cash-cash-journal-value-negative VAS_net-cash-cash-journal-value-neutral')
                .addClass('VAS_net-cash-cash-journal-value-neutral')
                .text('')
                .hide();

            $root.find('#VAS_049_net-cash-delta-' + widgetId)
                .removeClass('VAS_net-cash-cash-journal-delta-positive VAS_net-cash-cash-journal-delta-negative VAS_net-cash-cash-journal-delta-neutral')
                .addClass('VAS_net-cash-cash-journal-delta-neutral');

            $root.find('#VAS_049_net-cash-delta-text-' + widgetId)
                .text('');

            $root.find('#VAS_049_net-cash-description-' + widgetId)
                .text('')
                .attr('title', '')
                .attr('data-msgkey', null);

            $root.find('.VAS_net-cash-cash-journal-footer').hide();
        }

        function renderData(data) {
            if (!$root || isDisposed) {
                return;
            }

            var widgetId = $self.AD_UserHomeWidgetID;
            var title = data.title || lbl('VAS_049_NetCash', 'Net cash');
            var netAmount = safeNumber(data.mainMetric);
            var deltaAmount = safeNumber(data.deltaAmount);
            var valueClass = getStateClass(netAmount, 'VAS_net-cash-cash-journal-value');
            var deltaClass = getStateClass(deltaAmount, 'VAS_net-cash-cash-journal-delta');

            $root.find('#VAS_049_net-cash-state-' + widgetId).removeClass('is-visible').text('').attr('data-msgkey', null);
            // The subtitle is static (set in buildLayout) — nothing to refresh here.
            $root.find('#VAS_049_net-cash-title-' + widgetId).text(title).attr('title', title).attr('data-msgkey', data.title ? null : 'VAS_049_NetCash');

            $root.find('#VAS_049_net-cash-value-' + widgetId)
                .removeClass('VAS_net-cash-cash-journal-value-positive VAS_net-cash-cash-journal-value-negative VAS_net-cash-cash-journal-value-neutral')
                .addClass(valueClass)
                .show();
            renderSignedAmount($root.find('#VAS_049_net-cash-value-' + widgetId), netAmount, data.currencySymbol, data.currencyISO, data.stdPrecision);

            $root.find('.VAS_net-cash-cash-journal-footer').show();

            $root.find('#VAS_049_net-cash-delta-' + widgetId)
                .removeClass('VAS_net-cash-cash-journal-delta-positive VAS_net-cash-cash-journal-delta-negative VAS_net-cash-cash-journal-delta-neutral')
                .addClass(deltaClass);

            $root.find('#VAS_049_net-cash-delta-text-' + widgetId)
                .text(formatSignedAmount(deltaAmount, data.currencySymbol, data.currencyISO, data.stdPrecision));

            var description = data.description || getStatusText(netAmount);
            $root.find('#VAS_049_net-cash-description-' + widgetId)
                .text(description)
                .attr('title', description)
                .attr('data-msgkey', data.description ? null : getStatusKey(netAmount));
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
                url: VIS.Application.contextUrl + 'VAS/VAS_049_NetCashForCashJournalWidget/GetNetCashForCashJournal',
                type: 'GET',
                dataType: 'json',
                cache: false,
                success: function (response) {
                    if (isDisposed) {
                        return;
                    }

                    if (!response) {
                        setState(lbl('VAS_049_LoadError', 'Unable to load net cash'), 'VAS_049_LoadError');
                        return;
                    }

                    if (response.error === 'VAS_049_SessionExpired') {
                        setState(lbl('VAS_049_SessionExpired', 'Session Expired'), 'VAS_049_SessionExpired');
                        return;
                    }

                    if (response.success === false || response.error) {
                        setState(response.error || lbl('VAS_049_LoadError', 'Unable to load net cash'), response.error ? null : 'VAS_049_LoadError');
                        return;
                    }

                    if (response.hasData === false) {
                        setState(lbl('VAS_049_NoData', 'No data'), 'VAS_049_NoData');
                        return;
                    }

                    renderData(response);
                },
                error: function () {
                    if (!isDisposed) {
                        setState(lbl('VAS_049_LoadError', 'Unable to load net cash'), 'VAS_049_LoadError');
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

            if ($root) {
                $root.off();
                $root.remove();
            }

            ajaxRequest = null;
            $root = null;
            $self = null;
        };

        this.getRoot = function () {
            return $root;
        };
    };

    VAS.VAS_049_NetCashForCashJournalWidget.prototype.init = function (windowNo, frame) {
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

    VAS.VAS_049_NetCashForCashJournalWidget.prototype.widgetSizeChange = function (height, width) {
    };

    VAS.VAS_049_NetCashForCashJournalWidget.prototype.dispose = function () {
        this.disposeComponent();

        if (this.frame) {
            this.frame.dispose();
        }

        this.frame = null;
    };
})(VAS, jQuery);
