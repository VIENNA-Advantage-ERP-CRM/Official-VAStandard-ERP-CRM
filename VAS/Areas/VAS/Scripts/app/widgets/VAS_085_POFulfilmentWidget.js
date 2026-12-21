/**
 * PO Fulfilment % Widget (Material Receipt / GRN dashboard)
 * Purpose - Read-only 2x1 glass KPI tile showing the overall purchase-order
 *           fulfilment percentage (delivered qty / ordered qty) across completed
 *           POs for the period, in success-green, with a "▲/▼ X pts vs last month"
 *           point-change meta line and the previous month's % ("Oct: 56.9%").
 *           Not clickable, no icon.
 *           VAS163 2026-11-30: Completed POs only, Item product lines only (no other product
 *           types, no charge lines), month of the line promise date (current and previous
 *           month alike).
 * VAS163 2026-12-01: data-msgkey on every element showing a message (coding standard).
 * Design  - design.md (Onfinity) "KPI And Summary Widget"; sizes in `em` against
 *           a widget-root clamp; label clamp anchored to --dash-inline-size.
 *           Namespaced vas-pof-*.
 *
 * Backend - VAS_085_POFulfilmentWidget/GetPOFulfilment
 * Summary Message Table: see Labels / Message Keys below.
 *
 * ── Labels / Message Keys ─────────────────────────────────────────────
 *  #  | Current Text          | Message Key
 * ----+-----------------------+----------------------------------------
 *  1  | PO Fulfilment %       | VAS_085_POFulfilmentPct
 *  2  | vs last month         | VAS_085_VsLastMonthShort
 *  3  | pts                   | VAS_085_PointsShort
 * ─────────────────────────────────────────────────────────────────────
 */
; VAS = window.VAS || {};

; (function (VAS, $) {

    /* design.md §Widget Header / §Measurement Setup: keep --dash-inline-size on
       :root equal to the dashboard container's current pixel width so the label
       clamp resolves against the dashboard's visible content area. A single
       document-level ResizeObserver serves every widget. */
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

    VAS.VAS_085_POFulfilmentWidget = function () {

        this.frame;
        this.windowNo;

        var $self = this;
        var $root = $('<div class="vas-pof-root">');
        var $valueEl;
        var $metaEl;
        var $prevEl;
        var $busy;

        function lbl(key, fallback) {
            var m = VIS.Msg.getMsg(key);
            return (m && m !== key && m !== '[' + key + ']') ? m : fallback;
        }

        function showBusy(show) {
            if (!$busy || !$busy[0]) { return; }
            $busy.toggleClass('vas-pof-hidden', !show);
        }

        /* One decimal (e.g. 72.1%): a whole-number figure could not move when a single PO was
           created or a GRN was completed (QA sheet GRN #4). */
        function formatPercent(value) {
            return Number(value || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 1 }) + "%";
        }

        /* "▲ 7 pts vs last month" / "▼ 4 pts vs last month" / "0 pts vs last month".
           change is a percentage-POINT difference (current % − last month's %), so it is
           labelled "pts", not "%" (Book1 row 3, Sr. 5 - label pending confirmation). */
        function formatPoints(value) {
            // VAS163 2026-11-11: Row 5 the change is percentage POINTS - a message text of "%" (or blank) would
            // relabel it as a percent ("▲ 15% vs last month"), so "pts" is kept in that case.
            var unit = $.trim(lbl("VAS_085_PointsShort", "pts"));
            if (!unit || unit.indexOf('%') >= 0) { unit = "pts"; }
            return Number(value || 0).toLocaleString(window.navigator.language, { maximumFractionDigits: 1 }) + " " + unit;
        }

        function metaText(change) {
            var c = Number(change || 0);
            var suffix = lbl("VAS_085_VsLastMonthShort", "vs last month");
            if (c > 0) { return "▲ " + formatPoints(c) + " " + suffix; }
            if (c < 0) { return "▼ " + formatPoints(Math.abs(c)) + " " + suffix; }
            return formatPoints(0) + " " + suffix;
        }

        function escapeHtml(value) {
            return String(value == null ? "" : value)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#039;");
        }

        this.Initalize = function () {
            createWidget();
            /* A GRN completed from any receiving widget on the dashboard moves the percentage at once (QA sheet GRN #4). */
            $(document).on('VAS_GRNCreated.vas-pof', loadKpi);
            loadKpi();
        };

        function loadKpi() {
            showBusy(true);

            $.ajax({
                url: VIS.Application.contextUrl + 'VAS_085_POFulfilmentWidget/GetPOFulfilment',
                type: 'GET',
                cache: false,
                success: function (res) {
                    var data = typeof res === 'string' ? JSON.parse(res) : res;
                    if (data && typeof data === 'string') { data = JSON.parse(data); }

                    if (data && data.error) { setError(); return; }

                    renderMetric(data || {});
                },
                error: function () { setError(); },
                complete: function () { showBusy(false); }
            });
        }

        function renderMetric(data) {
            var current = Number(data.currentPercent || 0);
            var change = Number(data.changePercent || 0);

            if ($valueEl) {
                $valueEl.text(formatPercent(current));
                $valueEl.attr('title', formatPercent(current));
            }
            if ($metaEl) { $metaEl.text(metaText(change)).attr('data-msgkey', 'VAS_085_PointsShort, VAS_085_VsLastMonthShort'); }
            // VAS163 2026-11-30: previous month's % on the card ("Oct: 56.9%"), month name in the browser culture
            if ($prevEl) {
                var text = previousText(data);
                $prevEl.text(text).attr('title', text);
            }
        }

        function previousText(data) {
            if (data.previousPercent == null) { return ''; }
            var month = '';
            var parts = String(data.previousMonth || '').split('-');
            if (parts.length >= 2) {
                var d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
                try { month = d.toLocaleString(window.navigator.language, { month: 'short' }); } catch (e) { month = ''; }
            }
            return (month ? month + ': ' : '') + formatPercent(data.previousPercent);
        }

        /* Error state — keep the tile + label, show a dash; never break the
           dashboard (design spec §States). */
        function setError() {
            if ($valueEl) {
                $valueEl.text('—');
                $valueEl.removeAttr('title');
            }
            if ($metaEl) { $metaEl.text('').removeAttr('data-msgkey'); }
            if ($prevEl) { $prevEl.text('').removeAttr('title'); }
        }

        function createWidget() {
            var $card = $(
                '<div class="vas-pof-card vas-widget-bg">' +
                '<div class="vas-pof-label" data-msgkey="VAS_085_POFulfilmentPct">' + escapeHtml(lbl("VAS_085_POFulfilmentPct", "PO Fulfilment %")) + '</div>' +
                '<div class="vas-pof-value">—</div>' +
                '<div class="vas-pof-meta"></div>' +
                '<div class="vas-pof-meta vas-pof-prev"></div>' +
                '</div>'
            );

            $valueEl = $card.find('.vas-pof-value');
            $metaEl = $card.find('.vas-pof-meta').first();
            $prevEl = $card.find('.vas-pof-prev');

            $root.append($card);

            $busy = $('<div class="vas-pof-busy vas-pof-hidden"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $root.append($busy);
        }

        this.refreshWidget = function () {
            loadKpi();
        };

        this.getRoot = function () { return $root; };

        this.disposeComponent = function () {
            $(document).off('VAS_GRNCreated.vas-pof');
            $root.remove();
        };
    };

    VAS.VAS_085_POFulfilmentWidget.prototype.init = function (windowNo, frame) {
        this.frame = frame;
        this.AD_UserHomeWidgetID = frame.widgetInfo.AD_UserHomeWidgetID;
        this.windowNo = windowNo;
        this.Initalize();
        this.frame.getContentGrid().append(this.getRoot());
        /* Self-wire the dashboard-width CSS variable the label clamp reads. */
        ensureDashInlineSizeVar(this.getRoot());
    };

    VAS.VAS_085_POFulfilmentWidget.prototype.widgetSizeChange = function (height, width) { };

    VAS.VAS_085_POFulfilmentWidget.prototype.refreshWidget = function () {
        this.refreshWidget();
    };

    VAS.VAS_085_POFulfilmentWidget.prototype.dispose = function () {
        this.disposeComponent();
        if (this.frame) { this.frame.dispose(); }
        this.frame = null;
    };

})(VAS, jQuery);
