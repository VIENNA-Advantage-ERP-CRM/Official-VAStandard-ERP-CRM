/**
 * Bounced Cheques Widget
 * Purpose - KPI card showing count of bounced cheques from AR receipts.
 * Design   - Glass KPI/Summary card per design.md / dashboard-widgets.md. Anatomy
 *            mirrors TotalAmountReceivedThisMonthWidget: shared neutral glass surface,
 *            single-line icon-well + title header (no View link), large bold danger-red
 *            count, and a detail-text footer. Danger semantics come from icon/value
 *            color, not the surface.
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────
 *  #  | Current Text                | Message Key
 * ----+-----------------------------+--------------------------------
 *  1  | Bounced cheques             | VIS_BouncedCheques
 *  2  | Customer follow-up required | VIS_CustomerFollowUpRequired
 * ─────────────────────────────────────────────────────────────────────
 */
; VIS = window.VIS || {};

; (function (VIS, $) {

    /* design.md §Widget Header / §Measurement Setup: keep --dash-inline-size on
       :root equal to the dashboard container's current pixel width so the title
       clamp resolves against the dashboard's visible content area, not the
       viewport. A single document-level ResizeObserver serves every widget (the
       var is global); without a marked container — or without ResizeObserver —
       the CSS falls back to 100vw. */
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

    VIS.BouncedChequesWidget = function () {

        this.frame;
        this.windowNo;

        var $root = $('<div class="vas-bc-root">');
        var $metricEl;
        /* Busy/loading overlay shown while data is being fetched (initial load + refresh). */
        var $busy;

        function lbl(key, fallback) {
            return VIS.Msg.getMsg(key);
        }

        /* data-msgkey: every element that shows a message carries the key(s) it shows (comma-separated). */
        function msgKeys() { var keys = []; for (var i = 0; i < arguments.length; i++) { var k = arguments[i]; if (k && keys.indexOf(k) < 0) keys.push(k); } return keys.join(", "); }
        function mk() { var keys = msgKeys.apply(null, arguments); return keys ? ' data-msgkey="' + String(keys).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;") + '"' : ""; }

        function showBusy(show) {
            if (!$busy || !$busy[0]) { return; }
            $busy[0].style.visibility = show ? 'visible' : 'hidden';
        }

        this.Initalize = function () {
            createWidget();
            loadData();
        };

        function loadData() {
            showBusy(true);

            $.ajax({
                url: VIS.Application.contextUrl + 'BouncedCheques/GetBouncedCheques',
                type: 'GET',
                success: function (res) {
                    var data = typeof res === 'string' ? JSON.parse(res) : res;

                    if (data && data.error) {
                        setNoData();
                        return;
                    }

                    renderCount(data);
                },
                error: function () {
                    setNoData();
                },
                complete: function () { showBusy(false); }
            });
        }

        function setNoData() {
            if ($metricEl) {
                $metricEl.text("0");
            }
        }

        function renderCount(data) {
            var count = (data && data.bouncedChequeCount) || 0;
            if ($metricEl) {
                $metricEl.text(Number(count).toLocaleString(window.navigator.language));
            }
        }

        function createWidget() {
            var $card = $('<div class="vas-bc-card">');

            /* Header anatomy mirrors TotalAmountReceivedThisMonthWidget: a single-line
               icon-well + title (no eyebrow subtitle, no View link — there is no
               bounced-cheques drill-down). */
            var $header = $(
                '<div class="vas-bc-head">' +
                '<div class="vas-bc-head-left">' +
                '<div class="vas-bc-icon">' +
                '<svg viewBox="0 0 24 24" fill="none" ' +
                'stroke="currentColor" stroke-width="1.8" ' +
                'stroke-linecap="round" stroke-linejoin="round">' +
                '<circle cx="12" cy="12" r="10"/>' +
                '<line x1="12" y1="8" x2="12" y2="13"/>' +
                '<line x1="12" y1="16" x2="12.01" y2="16"/>' +
                '</svg>' +
                '</div>' +
                '<div class="vas-bc-title-group">' +
                '<span class="vas-bc-title"' + mk("VIS_BouncedCheques") + '>' + lbl("VIS_BouncedCheques", "Bounced cheques") + '</span>' +
                '<span class="vas-bc-subtitle"' + mk("VAS_004_ChequesDishonoured") + '>' + lbl("VAS_004_ChequesDishonoured", "Cheques Dishonoured") + '</span>' +
                '</div>' +
                '</div>' +
                '</div>'
            );

            $metricEl = $('<div class="vas-bc-metric">—</div>');

            /* Detail line mirrors .vas-tarm-detail-text. */
            var $detail = $('<span class="vas-bc-detail-text"' + mk("VIS_CustomerFollowUpRequired") + '>' +
                lbl("VIS_CustomerFollowUpRequired", "Customer follow-up required") +
                '</span>');

            $card.append($header).append($metricEl).append($detail);
            $root.append($card);

            $busy = $('<div class="vas-bc-busy"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $busy[0].style.visibility = 'hidden';
            $root.append($busy);
        }

        this.refreshWidget = function () {
            loadData();
        };

        this.getRoot = function () {
            return $root;
        };

        this.disposeComponent = function () {
            $root.remove();
        };
    };

    VIS.BouncedChequesWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());

        /* Self-wire the dashboard-width CSS variable the title clamp reads. */
        ensureDashInlineSizeVar(this.getRoot());
    };

    VIS.BouncedChequesWidget.prototype.widgetSizeChange = function (height, width) { };

    VIS.BouncedChequesWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VIS.BouncedChequesWidget.prototype.dispose = function () {
        this.disposeComponent();

        if (this.frame) {
            this.frame.dispose();
        }

        this.frame = null;
    };

})(VIS, jQuery);
