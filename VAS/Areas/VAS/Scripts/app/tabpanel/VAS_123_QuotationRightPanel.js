/********************************************************
 * Module Name : VAS_123
 * Purpose     : Sales Quotation Right Detail Panel — client logic
 *               Part 1: Identity, Key Facts, Next Meeting, Document Status
 * Employee Code: VAI154
 * Date        : 20-Jul-2026
 * 2026-11-19  : WhatsApp chat date shown through fmtDateTime (browser culture).
 * 2026-11-23  : Line detail "Open Record" opens the matching line in the window's Line child tab.
 * VAI052 16-Dec-2026: data-msgkey added on elements that show AD_Message text.
 ********************************************************/
; VAS = window.VAS || {};
; (function (VAS, $) {

    VAS.VAS_123_QuotationRightPanel = function () {
        this.frame;
        this.windowNo;
        this.listener;

        var $self      = this;
        var $root      = null;
        var widgetID   = null;
        var currentOrderId = 0;
        var pendingXhr = {};

        // Panel state
        var state = {
            header:                  null,
            nextMeeting:             null,
            headerLoading:           false,
            meetingLoading:          false,
            headerLoaded:            false,
            headerError:             null,
            // Part 2 — Details Section
            generatedOrders:         null,
            generatedOrdersLoading:  false,
            ordersPage:              0,
            opportunity:             null,
            opportunityLoading:      false,
            lines:                   null,
            linesLoading:            false,
            linesPage:               0,
            addresses:               null,
            addressesLoading:        false,
            terms:                   null,
            termsLoading:            false,
            // Part 3 — Footer Details
            tasks:                   null,
            tasksLoading:            false,
            taskTab:                 'up',
            tasksPage:               0,
            engagement:              null,
            engagementLoading:       false,
            engagementPage:          0,
            engagementChannel:       'all',
            // §9b  Line change history
            lineHistory:             null,
            lineHistoryLoading:      false,
            lineHistOpen:            {}
        };

        // Task modal assignee state — one array per panel instance
        var _taskAssg = [];

        // ── Helper: HTML escape ──────────────────────────────────────────────
        // VAI154: mail bodies are HTML written by outside senders. Before one is put on the page or into the reply editor,
        // drop elements that can run code or load other pages, and every on* handler / javascript: link.
        function sanitizeMailHtml(html) {
            var tpl = document.createElement('template');
            tpl.innerHTML = String(html || '');
            var bad = tpl.content.querySelectorAll('script,iframe,object,embed,link,meta,base,form');
            for (var i = 0; i < bad.length; i++) bad[i].parentNode.removeChild(bad[i]);
            var all = tpl.content.querySelectorAll('*');
            for (var j = 0; j < all.length; j++) {
                var attrs = all[j].attributes;
                for (var k = attrs.length - 1; k >= 0; k--) {
                    var n = attrs[k].name.toLowerCase(), v = String(attrs[k].value || '').replace(/\s+/g, '').toLowerCase();
                    if (n.indexOf('on') === 0 || ((n === 'href' || n === 'src') && v.indexOf('javascript:') === 0)) {
                        all[j].removeAttribute(attrs[k].name);
                    }
                }
            }
            return tpl.innerHTML;
        }

        function esc(v) {
            return String(v == null ? '' : v)
                .replace(/&/g, '&amp;').replace(/</g, '&lt;')
                .replace(/>/g, '&gt;').replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        }

        // ── Helper: per-value hover tooltip ──────────────────────────────────
        // The header and the customer / contact cards clip long values with an
        // ellipsis, so EACH value carries its own native `title` holding its full text.
        // ttl(text)        → ' title="…"' attribute ('' when text is empty)
        // vspan(text,html) → <span title="text">html</span>; html defaults to esc(text)
        function ttl(text) {
            return (text == null || String(text).trim() === '') ? '' : ' title="' + esc(text) + '"';
        }
        function vspan(text, html, key) {
            return '<span' + ttl(text) + msgKeyAttr(key) + '>' + (html != null ? html : esc(text)) + '</span>';
        }
        // msg() with a readable fallback when the AD_Message key does not exist.
        function lbl(key, fallback) {
            var m = msg(key);
            return (m === key) ? fallback : m;
        }

        // ── Helper: AD_Message lookup with key fallback ──────────────────────
        // VIS.Msg.getMsg returns "[KeyName]" (truthy) when the key is missing from
        // AD_Message, so the normal `|| k` fallback never fires for missing keys.
        // The regex detects that bracket-wrapped pattern and falls back to the bare
        // key instead, so the UI shows "When" rather than "[When]".
        function msg(k) {
            var v = (VIS && VIS.Msg && VIS.Msg.getMsg) ? VIS.Msg.getMsg(k) : null;
            if (!v || /^\[.+\]$/.test(v)) return k;
            return v;
        }

        /* The message key(s) an element shows, comma-separated and without duplicates; '' when none. */
        function msgKeys() {
            var keys = [];
            for (var i = 0; i < arguments.length; i++) {
                if (!arguments[i]) continue;
                var parts = String(arguments[i]).split(', ');
                for (var j = 0; j < parts.length; j++) if (keys.indexOf(parts[j]) < 0) keys.push(parts[j]);
            }
            return keys.join(', ');
        }
        /* data-msgkey attribute for the message key(s) an element shows (comma-separated). */
        function msgKeyAttr() {
            var keys = msgKeys.apply(null, arguments);
            return keys ? ' data-msgkey="' + keys + '"' : '';
        }
        /* Sets (or removes) data-msgkey on an element whose content is changed after it was built. */
        function setMsgKey(el, keys) {
            if (!el) return;
            var k = msgKeys(keys);
            if (k) el.setAttribute('data-msgkey', k); else el.removeAttribute('data-msgkey');
        }

        // ── Helper: safe number coercion ─────────────────────────────────────
        function toNum(v) {
            var n = Number(v);
            return isFinite(n) ? n : 0;
        }

        // ── Browser-culture formatting (date / time / number / amount) ─────────
        // Same source as the platform: the browser language. Order, separators,
        // month names (always text, never numeric), 12h/24h clock, decimal mark and
        // the position of the currency sign all come from that culture.
        var VASLocale = (window.navigator && (navigator.language || (navigator.languages && navigator.languages[0]))) || undefined;

        // Localised plain number with a fixed / bounded number of decimals.
        function fmtNum(v, minFrac, maxFrac) {
            var n = toNum(v);
            try {
                return n.toLocaleString(VASLocale, { minimumFractionDigits: minFrac, maximumFractionDigits: maxFrac });
            } catch (e) { return n.toFixed(minFrac); }
        }

        // Localised percentage for a value expressed in percent (5 → "5%" / "5 %").
        function fmtPct(v) {
            try {
                return new Intl.NumberFormat(VASLocale, { style: 'percent', maximumFractionDigits: 2 }).format(toNum(v) / 100);
            } catch (e) { return toNum(v) + '%'; }
        }

        // Where the browser culture puts the currency sign relative to the number
        // (and any spacing between them), learnt once from Intl.
        var _curLayout = null;
        function curLayout() {
            if (_curLayout) return _curLayout;
            _curLayout = { before: true, gap: '' };
            try {
                var parts = new Intl.NumberFormat(VASLocale, { style: 'currency', currency: 'USD' }).formatToParts(1234.5);
                var ci = -1, ni = -1, i;
                for (i = 0; i < parts.length; i++) {
                    if (parts[i].type === 'currency' && ci < 0) ci = i;
                    if (parts[i].type === 'integer' && ni < 0) ni = i;
                }
                if (ci >= 0 && ni >= 0) {
                    _curLayout.before = ci < ni;
                    var near = _curLayout.before ? parts[ci + 1] : parts[ci - 1];
                    _curLayout.gap = (near && near.type === 'literal') ? near.value : '';
                }
            } catch (e) { /* keep sign-in-front default */ }
            return _curLayout;
        }

        // VAS163 2026-11-12: the quotation's currency ISO code as sent by the server
        // (GetHeader -> currencyISO); empty until the header has loaded.
        function curIso() {
            var h = state && state.header;
            return (h && (h.currencyISO || h.currencyIso || h.currencyCode)) || '';
        }

        // Amount in the browser culture: grouping + decimal mark per locale, the
        // server-supplied currency sign placed where that locale puts it.
        // VAS163 2026-11-12: the currency comes from the server (iso + precision) and the
        // whole layout from the browser culture via the shared VAS.formatAmountByBrowser
        // (Intl currency style) - no more symbol placement copied from a fixed 'USD' sample.
        // The server's symbol is only a fallback for a code the browser cannot render.
        function fmtCurrency(v, sym, prec, iso) {
            if (window.VIS && VIS.Util && typeof VAS.formatAmountByBrowser === 'function') {
                return VAS.formatAmountByBrowser(toNum(v), (iso != null ? iso : curIso()), prec, { symbol: sym || '' });
            }
            var s = (sym != null ? String(sym) : '');
            var p = (prec != null ? Math.max(0, parseInt(prec, 10) || 0) : 2);
            var n = toNum(v);
            var body = fmtNum(Math.abs(n), p, p);
            var sign = (n < 0 && Math.abs(n) * Math.pow(10, p) >= 0.5) ? '-' : '';
            if (!s) return sign + body;
            var lay = curLayout();
            return lay.before ? (sign + s + lay.gap + body) : (sign + body + lay.gap + s);
        }

        // "YYYY-MM-DD" or "YYYY-MM-DD[T ]HH:mm[:ss]" (server local time, no zone) → local Date.
        // Built from its parts so a date-only value never shifts a day across time zones.
        function parseStamp(v) {
            var m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(String(v));
            if (m) {
                return { date: new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)), hasTime: m[4] !== undefined };
            }
            var d = new Date(v);
            return isNaN(d.getTime()) ? null : { date: d, hasTime: true };
        }

        function fmtTimeOf(d) {
            try { return d.toLocaleTimeString(VASLocale, { hour: '2-digit', minute: '2-digit' }); }
            catch (e) { return ''; }
        }

        // ── Helper: date → browser culture, text month ("20. Aug. 2026" / "15 Oct 2026") ──
        function fmtDate(iso) {
            if (!iso) return '';
            var st = parseStamp(iso);
            if (!st) return String(iso);
            try { return st.date.toLocaleDateString(VASLocale, { day: '2-digit', month: 'short', year: 'numeric' }); }
            catch (e) { return String(iso); }
        }

        // ── Helper: datetime → browser culture date + time ──────────────────
        function fmtDateTime(iso) {
            if (!iso) return '';
            var st = parseStamp(iso);
            if (!st) return String(iso);
            if (!st.hasTime) return fmtDate(iso);
            // VAS163 2026-11-12: one Intl call, so the culture decides how date and time are
            // joined (no fixed ", " between them).
            try { return st.date.toLocaleString(VASLocale, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
            catch (e) { return fmtDate(iso) + ' ' + fmtTimeOf(st.date); }
        }

        // ── Helper: engagement timestamp → browser culture "day month, time" ──
        // The server returns its local time as text; it is read as local time (not UTC) so
        // the timezone offset is never applied twice.
        function fmtEngTs(ts) {
            if (!ts) return '';
            var st = parseStamp(ts);
            if (!st) return ts;
            try {
                // VAS163 2026-11-12: single Intl call - the culture joins date and time.
                return st.hasTime
                    ? st.date.toLocaleString(VASLocale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                    : st.date.toLocaleDateString(VASLocale, { day: '2-digit', month: 'short' });
            } catch (e) { return ts; }
        }

        // Date-only variant of fmtEngTs — used for meetings where only the date is relevant.
        function fmtEngDate(ts) {
            if (!ts) return '';
            var st = parseStamp(ts);
            if (!st) return ts;
            try { return st.date.toLocaleDateString(VASLocale, { day: '2-digit', month: 'short' }); }
            catch (e) { return ts; }
        }

        // ── Helper: inline SVG wrapper ────────────────────────────────────────
        function svg(paths) {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
        }

        // ── SVG icon constants ────────────────────────────────────────────────
        var SVG_QUOTE = svg('<path d="M6 2h9l4 4v16H6z"/><path d="M14 2v5h5"/><path d="M9 12h6M9 15.5h6M9 8.5h2"/>');
        var SVG_MAIL  = svg('<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>');
        var SVG_CAL   = svg('<rect x="3.5" y="5" width="17" height="16" rx="2"/><path d="M8 3v4M16 3v4M3.5 10h17"/>');
        var SVG_CHECK = svg('<path d="m5 12.5 4.5 4.5L19 7.5"/>');
        var SVG_X     = svg('<path d="M18 6 6 18M6 6l12 12"/>');
        var SVG_INFO  = svg('<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/>');
        var SVG_CLOCK = svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>');
        var SVG_ARROW = svg('<path d="M5 12h14m-6-6 6 6-6 6"/>');
        var SVG_VIDEO = svg('<rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="m15.5 10 6-3.5v11l-6-3.5"/>');
        var SVG_DOC_STATUS = svg('<circle cx="12" cy="12" r="9"/><path d="M9 12l2 2 4-4"/>');
        // Part 2 icon constants
        var SVG_CART   = svg('<path d="M6 6h15l-1.5 8.5a2 2 0 0 1-2 1.5H8.7a2 2 0 0 1-2-1.6L5 3H2"/><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/>');
        var SVG_TARGET = svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>');
        var SVG_BOX    = svg('<path d="M21 8 12 3 3 8v8l9 5 9-5V8Z"/><path d="M3 8l9 5 9-5M12 13v8"/>');
        var SVG_WRENCH = svg('<path d="M14.5 6.5a4.5 4.5 0 0 0-6 6L3 18l3 3 5.5-5.5a4.5 4.5 0 0 0 6-6L14 13l-3-3 3.5-3.5Z"/>');
        var SVG_USERS  = svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.2 3.5-5 6.5-5s5.5 1.8 6.5 5M16 3.7a3.5 3.5 0 0 1 0 8.6M18.5 15.4c1.7.8 2.9 2.4 3.5 4.6"/>');
        var SVG_PHONE  = svg('<path d="M5 3h4l1.6 4.4L8 9.4a13 13 0 0 0 6.6 6.6l2-2.6L21 15v4a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 3 5.2 2 2 0 0 1 5 3Z"/>');
        var SVG_PLUS    = svg('<path d="M12 5v14M5 12h14"/>');
        var SVG_LINK    = svg('<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1.5-1.5"/>');
        // Quotation line type icons: Expense (receipt), Charge (credit card), Resource (person)
        var SVG_RECEIPT = svg('<path d="M4 3v18l4-2 4 2 4-2 4 2V3z"/><path d="M9 9h6M9 13h4"/>');
        var SVG_CHARGE  = svg('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M7 15h2M13 15h4"/>');
        var SVG_PERSON  = svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.2-3.8 4.3-6 8-6s6.8 2.2 8 6"/>');
        // Part 3 icon constants
        var SVG_SEND  = svg('<path d="m3 11 18-7-7 18-2.5-7.5L3 11Z"/>');
        var SVG_LEFT  = svg('<path d="m14 6-6 6 6 6"/>');
        var SVG_RIGHT = svg('<path d="m10 6 6 6-6 6"/>');
        var SVG_CHAT  = svg('<path d="M21 12a8 8 0 0 1-11.6 7.2L4 21l1.8-5.4A8 8 0 1 1 21 12Z"/>');
        var SVG_DOC   = svg('<path d="M6 2h9l4 4v16H6z"/><path d="M14 2v5h5"/>');
        var SVG_USER  = svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.2-3.8 4.3-6 8-6s6.8 2.2 8 6"/>');

        // ── Helper: parse attendee info (JSON array or delimited string) ───────
        function parseAttendees(str) {
            if (!str) return [];
            try {
                var arr = JSON.parse(str);
                if (Array.isArray(arr)) {
                    return arr.map(function (a) {
                        return typeof a === 'string' ? a : (a.name || a.email || '');
                    }).filter(Boolean);
                }
            } catch (e) { /* not JSON — fall through to delimiter split */ }
            return String(str).split(/[;,|]/).map(function (s) { return s.trim(); }).filter(Boolean);
        }

        // ── Helper: derive meeting channel from URL / location ────────────────
        function resolveChannel(url, loc) {
            if (!url) return loc ? msg('VAS_123_InPerson') : '';
            var u = String(url).toLowerCase();
            if (u.indexOf('teams.microsoft') > -1 || u.indexOf('teams.') > -1) return 'Teams';
            if (u.indexOf('zoom.us') > -1) return 'Zoom';
            if (u.indexOf('meet.google') > -1) return 'Google Meet';
            if (u.indexOf('webex') > -1) return 'Webex';
            return msg('VAS_123_VideoCall');
        }

        // Message key behind resolveChannel's label ('' for a provider name, which is not a message).
        function channelKey(url, loc) {
            if (!url) return loc ? 'VAS_123_InPerson' : '';
            return /teams\.|zoom\.us|meet\.google|webex/.test(String(url).toLowerCase()) ? '' : 'VAS_123_VideoCall';
        }

        // ── Helper: first two initials from a name ────────────────────────────
        function initials(name) {
            return String(name || '').split(/\s+/).map(function (w) { return w.charAt(0); })
                .slice(0, 2).join('').toUpperCase() || '?';
        }

        // ── Helper: resolve DocStatus label from server-fetched AD_Ref_List dict ─
        // h.docStatusLabels is populated by GetHeader via GetRefListNames(ctx, "DocStatus", "C_Order")
        // and carries the translated name for every DocStatus value in the session language.
        function resolveStatusLabel(code) {
            var h = state.header;
            if (h && h.docStatusLabels && h.docStatusLabels[code]) {
                return h.docStatusLabels[code];
            }
            return code; // fallback: show raw code when dict not yet loaded
        }

        // Returns a CSS variable token (--neutral, --info, --success, --risk) for a DocStatus
        function statusTone(code) {
            return { DR: '--neutral', IP: '--info', CO: '--success', CL: '--neutral', VO: '--risk' }[code] || '--neutral';
        }

        // ── AJAX helper: abort previous call for the same action, then POST ───
        function postJSON(action, data, callback) {
            if (pendingXhr[action] && pendingXhr[action].readyState !== 4) {
                try { pendingXhr[action].abort(); } catch (e) {}
            }
            pendingXhr[action] = $.ajax({
                url:   VIS.Application.contextUrl + 'VAS/VAS_123_QuotationRightPanel/' + action,
                type:  'POST',
                data:  data || {},
                async: true,
                success: function (raw) {
                    var parsed = null;
                    try { parsed = (typeof raw === 'string') ? JSON.parse(raw) : raw; } catch (e) { parsed = null; }
                    if (callback) callback(null, parsed);
                },
                error: function (xhr, status) {
                    pendingXhr[action] = null;
                    if (status === 'abort') return;
                    if (callback) callback(status || 'error', null);
                }
            });
            return pendingXhr[action];
        }

        // ── State derivation from header data ─────────────────────────────────
        function deriveState() {
            var h = state.header;
            if (!h) return { docStatus: '', converted: false, expired: false, openDoc: false, daysToExpiry: 0 };
            var today = new Date(); today.setHours(0, 0, 0, 0);
            var validTo = h.orderValidTo ? new Date(h.orderValidTo) : null;
            var expired  = validTo ? (validTo < today) : false;
            var openDoc  = (h.docStatus !== 'CL' && h.docStatus !== 'VO');
            var daysToExpiry = validTo ? Math.ceil((validTo - today) / 86400000) : 0;
            var converted = !!(h.convertedOrder_ID || h.convertedOrderID);
            return {
                docStatus:    h.docStatus,
                converted:    converted,
                expired:      expired,
                openDoc:      openDoc,
                daysToExpiry: daysToExpiry,
                validTo:      validTo
            };
        }

        // ── Toast notification ────────────────────────────────────────────────
        function showToast(message, keys) {
            var t = document.getElementById('vas_123_toast_' + widgetID);
            if (!t) return;
            t.textContent = message;
            setMsgKey(t, keys);
            t.classList.add('vas_123_qrp-toast--show');
            setTimeout(function () { t.classList.remove('vas_123_qrp-toast--show'); }, 3000);
        }

        // ── Modal helpers ─────────────────────────────────────────────────────
        function showModal(title, meta, bodyHtml, footHtml, wide, titleKeys, metaKeys) {
            var overlay = document.getElementById('vas_123_overlay_' + widgetID);
            var modal   = document.getElementById('vas_123_modal_' + widgetID);
            var tEl     = document.getElementById('vas_123_mtitle_' + widgetID);
            var mEl     = document.getElementById('vas_123_mmeta_'  + widgetID);
            var bEl     = document.getElementById('vas_123_mbody_'  + widgetID);
            var fEl     = document.getElementById('vas_123_mfoot_'  + widgetID);
            if (!overlay) return;
            if (tEl) tEl.textContent = title || '';
            setMsgKey(tEl, titleKeys);
            setMsgKey(mEl, metaKeys);
            if (mEl) {
                // textContent, so callers pass PLAIN text (never esc()'d). The full text rides on a
                // tooltip because a long subtitle is clamped to two lines by the stylesheet.
                mEl.textContent = meta || '';
                if (meta) mEl.setAttribute('title', meta); else mEl.removeAttribute('title');
            }
            if (bEl) bEl.innerHTML   = bodyHtml || '';
            if (fEl) fEl.innerHTML   = footHtml || '';
            if (modal) {
                // wide === 'email' → the Customer Master-style e-mail dialog chrome.
                if (wide === true) modal.classList.add('vas_123_qrp-modal--wide');
                else               modal.classList.remove('vas_123_qrp-modal--wide');
                if (wide === 'email') modal.classList.add('vas_123_qrp-modal--email');
                else                  modal.classList.remove('vas_123_qrp-modal--email');
            }
            overlay.classList.add('vas_123_qrp-overlay--open');
        }

        function closeModal() {
            var overlay = document.getElementById('vas_123_overlay_' + widgetID);
            if (overlay) overlay.classList.remove('vas_123_qrp-overlay--open');
        }

        // ── Data loading ──────────────────────────────────────────────────────

        // Load quotation header data from server
        function loadHeader(orderId) {
            if (!orderId || orderId <= 0) return;
            // Restore the panel border now that a record is being loaded
            var panelEl = document.getElementById('vas_123_panel_' + widgetID);
            if (panelEl) panelEl.classList.remove('vas_123_qrp-panel--nosel');
            state.headerLoading = true;
            state.headerError   = null;
            renderPanel();

            postJSON('GetHeader', { C_Order_ID: orderId }, function (err, data) {
                state.headerLoading = false;
                // data.error check: server returns {error:"not_found",...} when the SQL fails
                // or the record doesn't match the quotation conditions. Treat this as a load
                // failure so the error block shows rather than silently rendering with empty fields.
                if (err || !data || data.error) {
                    state.headerError  = (data && data.error) ? data.error : (err || 'error');
                    state.headerLoaded = false;
                    VIS.log && VIS.log.warning('VAS_123', 'GetHeader failed: ' + state.headerError);
                } else {
                    state.header      = data;
                    state.headerLoaded = true;
                    state.headerError  = null;
                    // Trigger meeting load, all Part 2 section loads, and Part 3 loads after header arrives
                    loadNextMeeting(orderId);
                    loadGeneratedOrders(orderId);
                    loadOpportunity(orderId);
                    loadLines(orderId);
                    loadLineHistory(orderId);
                    loadAddresses(orderId);
                    loadTerms(orderId);
                    loadTasks(orderId);
                    loadEngagement(orderId);
                }
                renderPanel();
            });
        }

        // Load next upcoming meeting linked to this quotation
        function loadNextMeeting(orderId) {
            if (!orderId || orderId <= 0) return;
            state.meetingLoading = true;
            state.nextMeeting    = null;

            postJSON('GetNextMeeting', { C_Order_ID: orderId }, function (err, data) {
                state.meetingLoading = false;
                if (!err && data) {
                    state.nextMeeting = data; // null is valid (no meeting scheduled)
                } else {
                    state.nextMeeting = null;
                }
                renderNextMeetingSection();
            });
        }

        // ── Part 2 data loaders ───────────────────────────────────────────────

        // Load sales orders generated from this quotation
        function loadGeneratedOrders(orderId) {
            if (!orderId || orderId <= 0) return;
            state.generatedOrdersLoading = true;
            state.generatedOrders        = null;
            state.ordersPage             = 0;   // back to the first page on a fresh load

            postJSON('GetGeneratedOrders', { C_Order_ID: orderId }, function (err, data) {
                state.generatedOrdersLoading = false;
                state.generatedOrders        = (!err && Array.isArray(data)) ? data : [];
                renderOrders();
            });
        }

        // Load the linked CRM opportunity ID for this quotation
        function loadOpportunity(orderId) {
            if (!orderId || orderId <= 0) return;
            state.opportunityLoading = true;
            state.opportunity        = null;

            postJSON('GetOpportunity', { C_Order_ID: orderId }, function (err, data) {
                state.opportunityLoading = false;
                state.opportunity        = (!err && data) ? data : null;
                renderOpportunity();
            });
        }

        // Load active quotation lines
        function loadLines(orderId) {
            if (!orderId || orderId <= 0) return;
            state.linesLoading = true;
            state.lines        = null;
            state.linesPage    = 0;

            postJSON('GetQuotationLines', { C_Order_ID: orderId }, function (err, data) {
                state.linesLoading = false;
                state.lines        = (!err && Array.isArray(data)) ? data : [];
                renderLines();
            });
        }

        // §9b  Load line change history from C_OrderLineHistory for all lines
        function loadLineHistory(orderId) {
            if (!orderId || orderId <= 0) return;
            state.lineHistoryLoading = true;
            state.lineHistory        = null;
            state.deletedLines       = [];
            state.showDeletedLines   = false;
            state.lineHistOpen       = {}; // reset open drawers for new record

            postJSON('GetLineHistory', { C_Order_ID: orderId }, function (err, data) {
                state.lineHistoryLoading = false;
                // Build a map: c_OrderLine_ID → array of history rows (already newest-first from server)
                var map  = {};
                var deleted = [];
                var rows = (!err && Array.isArray(data)) ? data : [];
                for (var i = 0; i < rows.length; i++) {
                    var lineId = rows[i].c_OrderLine_ID || rows[i].C_OrderLine_ID || 0;
                    // VAI154: a history row without a line belongs to a line that has been deleted
                    if (!lineId) { deleted.push(rows[i]); continue; }
                    if (!map[lineId]) map[lineId] = [];
                    map[lineId].push(rows[i]);
                }
                state.lineHistory = map;
                state.deletedLines = deleted;
                renderLines(); // re-render lines with history toggles
            });
        }

        // Load selected billing and shipping addresses for this quotation
        function loadAddresses(orderId) {
            if (!orderId || orderId <= 0) return;
            state.addressesLoading = true;
            state.addresses        = null;

            postJSON('GetAddresses', { C_Order_ID: orderId }, function (err, data) {
                state.addressesLoading = false;
                state.addresses        = (!err && data) ? data : null;
                renderCustomer();
            });
        }

        // Load pricing & terms (PaymentRule, PriorityRule, PriceList, PaymentTerm)
        // Kept separate from loadHeader so a schema-missing column only breaks this section.
        function loadTerms(orderId) {
            if (!orderId || orderId <= 0) return;
            state.termsLoading = true;
            state.terms        = null;

            postJSON('GetPricingTerms', { C_Order_ID: orderId }, function (err, data) {
                state.termsLoading = false;
                state.terms        = (!err && data && !data.error) ? data : null;
                renderTerms();
            });
        }

        // ── Part 3 data loaders ───────────────────────────────────────────────

        // Load R_Request tasks linked to this quotation
        function loadTasks(orderId) {
            if (!orderId || orderId <= 0) return;
            state.tasksLoading = true;
            state.tasks        = null;
            state.tasksPage    = 0;   // reset to first page on fresh load
            renderTasks();

            postJSON('GetTasks', { C_Order_ID: orderId }, function (err, data) {
                state.tasksLoading = false;
                state.tasks        = (!err && Array.isArray(data)) ? data : [];
                renderTasks();
            });
        }

        // Load engagement timeline (meetings, notes, emails, calls, WhatsApp) for this quotation
        function loadEngagement(orderId) {
            if (!orderId || orderId <= 0) return;
            state.engagementLoading = true;
            state.engagement        = null;
            state.engagementPage    = 0;   // reset to first page on fresh load
            renderEngagement();

            postJSON('GetEngagement', { C_Order_ID: orderId }, function (err, data) {
                state.engagementLoading = false;
                // Server now returns { counts, items } — normalise to always have that shape
                if (!err && data && data.counts && Array.isArray(data.items)) {
                    state.engagement = data;
                } else if (!err && Array.isArray(data)) {
                    // Fallback for legacy list format
                    state.engagement = { counts: { total: data.length }, items: data };
                } else {
                    state.engagement = { counts: { total: 0 }, items: [] };
                }
                renderEngagement();
            });
        }

        // ── Panel render orchestration ────────────────────────────────────────
        function renderPanel() {
            var bodyEl = document.getElementById('vas_123_body_' + widgetID);
            if (!bodyEl) return;

            // On first render or after a clear: build the section skeleton
            if (!bodyEl.querySelector('.vas_123_qrp-sections')) {
                bodyEl.innerHTML =
                    '<div class="vas_123_qrp-sections">' +
                        '<div id="vas_123_identity_'      + widgetID + '"></div>' +
                        '<div id="vas_123_keyfacts_'      + widgetID + '"></div>' +
                        '<div id="vas_123_nextmeet_'      + widgetID + '" class="vas_123_qrp-sec"></div>' +
                        '<div id="vas_123_docstatus_'     + widgetID + '" class="vas_123_qrp-sec"></div>' +
                        '<div id="vas_123_orders_'        + widgetID + '" class="vas_123_qrp-sec"></div>' +
                        '<div id="vas_123_opportunity_'   + widgetID + '" class="vas_123_qrp-sec"></div>' +
                        '<div id="vas_123_lines_'         + widgetID + '" class="vas_123_qrp-sec"></div>' +
                        '<div id="vas_123_customer_'      + widgetID + '" class="vas_123_qrp-sec"></div>' +
                        '<div id="vas_123_terms_'         + widgetID + '" class="vas_123_qrp-sec"></div>' +
                        '<div id="vas_123_tasks_'         + widgetID + '" class="vas_123_qrp-sec"></div>' +
                        '<div id="vas_123_engagement_'    + widgetID + '" class="vas_123_qrp-sec"></div>' +
                    '</div>';
            }

            renderIdentity();
            renderKeyFacts();
            renderNextMeetingSection();
            renderDocumentStatus();
            renderOrders();
            renderOpportunity();
            renderLines();
            renderCustomer();
            renderTerms();
            renderTasks();
            renderEngagement();
        }

        // ── Section: Identity ─────────────────────────────────────────────────
        function renderIdentity() {
            var container = document.getElementById('vas_123_identity_' + widgetID);
            if (!container) return;

            // Loading skeleton
            if (state.headerLoading) {
                container.innerHTML =
                    '<div class="vas_123_qrp-identity vas_123_qrp-identity--loading">' +
                        '<div class="vas_123_qrp-skel vas_123_qrp-skel--title"></div>' +
                        '<div class="vas_123_qrp-skel vas_123_qrp-skel--sub"></div>' +
                        '<div class="vas_123_qrp-skel vas_123_qrp-skel--sub" style="width:60%"></div>' +
                    '</div>';
                return;
            }

            // Error state
            if (state.headerError) {
                container.innerHTML =
                    '<div class="vas_123_qrp-identity vas_123_qrp-error-block">' +
                        '<span class="vas_123_qrp-error-icon">' + SVG_INFO + '</span>' +
                        '<p class="vas_123_qrp-error-msg" data-msgkey="VAS_123_UnableToLoadQuotation">' + esc(msg('VAS_123_UnableToLoadQuotation')) + '</p>' +
                    '</div>';
                return;
            }

            var h = state.header;
            if (!h) { container.innerHTML = ''; return; }

            var ds         = deriveState();
            var statusCode = h.docStatus || '';
            var tone       = statusTone(statusCode);
            var statusLbl  = resolveStatusLabel(statusCode);

            // Build chip row
            var chips = '<span class="vas_123_qrp-chip vas_123_qrp-chip' + esc(tone) + '"' + ttl(statusLbl) + '>' + esc(statusLbl) + '</span>';

            // Converted chip — shown whenever the quotation has been converted
            if (ds.converted) {
                var _convTip = msg('VAS_123_Converted') + (h.convertedOrderNo ? ': ' + h.convertedOrderNo : '');
                chips += '<span class="vas_123_qrp-chip vas_123_qrp-chip--success" data-msgkey="VAS_123_Converted"' + ttl(_convTip) + '>' + esc(msg('VAS_123_Converted')) + '</span>';
            }

            // Credit status chip — only shown for non-OK statuses (O/X suppressed).
            // Label comes from AD_Ref_List via creditStatusName; colour driven by the code.
            var _hcs     = h.creditStatus     || '';
            var _hcsName = h.creditStatusName || '';
            if (_hcs && _hcs !== 'O' && _hcs !== 'X') {
                var _hcsTone = (_hcs === 'W') ? 'vas_123_qrp-chip--warn' : 'vas_123_qrp-chip--risk';
                chips += '<span class="vas_123_qrp-chip ' + _hcsTone + '"' + ttl(_hcsName || _hcs) + '>' + esc(_hcsName || _hcs) + '</span>';
            }

            // Sub-line: partner · quoted date · sales rep — each value hoverable on its own
            var subParts = [];
            if (h.bPartnerName) subParts.push(vspan(h.bPartnerName));
            if (h.dateOrdered)  { var _q = 'quoted ' + fmtDate(h.dateOrdered); subParts.push(vspan(_q)); }
            if (h.salesRepName) subParts.push(vspan(h.salesRepName));

            container.innerHTML =
                '<div class="vas_123_qrp-identity">' +
                    '<div class="vas_123_qrp-id-top">' +
                        '<div class="vas_123_qrp-id-tile">' + SVG_QUOTE + '</div>' +
                        '<div class="vas_123_qrp-id-main">' +
                            '<div class="vas_123_qrp-id-namerow">' +
                                '<span class="vas_123_qrp-id-name"' + ttl(h.documentNo) + '>' + esc(h.documentNo || '') + '</span>' +
                                chips +
                            '</div>' +
                            '<p class="vas_123_qrp-id-sub">' + subParts.join(' · ') + '</p>' +
                        '</div>' +
                        '<div class="vas_123_qrp-id-actions">' +
                            '<button class="vas_123_qrp-btn vas_123_qrp-btn--secondary" data-action="sendQuotation" data-msgkey="Send">' +
                                SVG_MAIL + ' ' + esc(msg('Send')) +
                            '</button>' +
                            '<button class="vas_123_qrp-btn vas_123_qrp-btn--secondary" data-action="scheduleMeeting" data-msgkey="VAS_123_Schedule">' +
                                SVG_CAL + ' ' + esc(msg('VAS_123_Schedule')) +
                            '</button>' +
                        '</div>' +
                    '</div>' +
                '</div>';
        }

        // ── Section: Key Facts (4-col metric grid) ────────────────────────────
        function renderKeyFacts() {
            var container = document.getElementById('vas_123_keyfacts_' + widgetID);
            if (!container) return;

            // Loading — em-dash placeholder in every cell
            if (state.headerLoading) {
                var skelCell = '<div class="vas_123_qrp-mcell">' +
                    '<p class="vas_123_qrp-m-label"><span class="vas_123_qrp-skel vas_123_qrp-skel--label"></span></p>' +
                    '<p class="vas_123_qrp-m-value">—</p>' +
                '</div>';
                container.innerHTML =
                    '<div class="vas_123_qrp-mgrid vas_123_qrp-mgrid--4">' +
                        skelCell + skelCell + skelCell + skelCell +
                    '</div>';
                return;
            }

            var h  = state.header;
            if (!h) { container.innerHTML = ''; return; }

            var ds   = deriveState();
            var sym  = h.currencySymbol || '';
            var prec = (h.currencyPrecision != null) ? parseInt(h.currencyPrecision, 10) : 2;

            // ── Cell 1: Grand Total ──────────────────────────────────────────
            var grandTotalHtml =
                '<div class="vas_123_qrp-mcell">' +
                    '<p class="vas_123_qrp-m-label" data-msgkey="VAS_123_GrandTotal">' + esc(msg('VAS_123_GrandTotal')) + '</p>' +
                    '<p class="vas_123_qrp-m-value">' + esc(fmtCurrency(h.grandTotal, sym, prec)) + '</p>' +
                '</div>';

            // ── Cell 2: Tax Amount — sum of actual tax charged (C_OrderTax.TaxAmt) ─
            // Read directly from C_OrderTax so IsTaxIncluded = 'Y' is handled
            // correctly (grand - totalLines would give 0 in that case).
            var taxAmtNum  = toNum(h.taxAmt);
            var taxHtml =
                '<div class="vas_123_qrp-mcell">' +
                    '<p class="vas_123_qrp-m-label" data-msgkey="VAS_123_Tax">' + esc(msg('VAS_123_Tax')) + '</p>' +
                    '<p class="vas_123_qrp-m-value">' + esc(fmtCurrency(taxAmtNum, sym, prec)) + '</p>' +
                '</div>';

            // ── Cell 3: Valid Until ──────────────────────────────────────────
            var validUntilVal  = h.orderValidTo ? fmtDate(h.orderValidTo) : '—';
            var validUntilMeta = '';
            var validUntilTone = '';

            // Show expiry meta only when document is open, not converted, and has a valid-to date
            if (ds.openDoc && !ds.converted && h.orderValidTo) {
                if (ds.expired) {
                    var daysAgo = Math.abs(ds.daysToExpiry);
                    validUntilMeta = 'expired ' + daysAgo + ' day' + (daysAgo !== 1 ? 's' : '') + ' ago';
                    validUntilTone = '--risk';
                } else if (ds.daysToExpiry <= 7) {
                    validUntilMeta = 'expires in ' + ds.daysToExpiry + ' day' + (ds.daysToExpiry !== 1 ? 's' : '');
                    validUntilTone = '--warn';
                } else {
                    validUntilMeta = 'expires in ' + ds.daysToExpiry + ' day' + (ds.daysToExpiry !== 1 ? 's' : '');
                }
            }

            var validUntilHtml =
                '<div class="vas_123_qrp-mcell">' +
                    '<p class="vas_123_qrp-m-label" data-msgkey="VAS_123_ValidUntil">' + esc(msg('VAS_123_ValidUntil')) + '</p>' +
                    '<p class="vas_123_qrp-m-value' + (validUntilTone === '--risk' ? ' vas_123_qrp-m-value--risk' : '') + '">' + esc(validUntilVal) + '</p>' +
                    (validUntilMeta ? '<p class="vas_123_qrp-m-meta' + (validUntilTone ? ' vas_123_qrp-m-meta' + esc(validUntilTone) : '') + '">' + esc(validUntilMeta) + '</p>' : '') +
                '</div>';

            // ── Cell 4: Converted ────────────────────────────────────────────
            var convertedVal  = '';
            var convertedMeta = '';
            var convertedTone = '';
            var convertedKey  = ds.converted ? 'VAS_123_Converted' : 'VAS_123_NotYet';
            var convertedMetaKey = (!ds.converted && h.docStatus === 'CO') ? 'VAS_123_AwaitingAcceptance' : '';

            if (ds.converted) {
                convertedVal  = msg('VAS_123_Converted');
                convertedMeta = h.convertedOrderNo || '';
                convertedTone = '--success';
            } else if (h.docStatus === 'CO') {
                convertedVal  = msg('VAS_123_NotYet');
                convertedMeta = msg('VAS_123_AwaitingAcceptance');
            } else {
                // DR or IP
                convertedVal  = msg('VAS_123_NotYet');
                convertedMeta = '—';
            }

            var convertedHtml =
                '<div class="vas_123_qrp-mcell">' +
                    '<p class="vas_123_qrp-m-label" data-msgkey="VAS_123_Converted">' + esc(msg('VAS_123_Converted')) + '</p>' +
                    '<p class="vas_123_qrp-m-value' + (convertedTone ? ' vas_123_qrp-m-value' + esc(convertedTone) : '') + '"' + msgKeyAttr(convertedKey) + '>' + esc(convertedVal) + '</p>' +
                    (convertedMeta ? '<p class="vas_123_qrp-m-meta"' + msgKeyAttr(convertedMetaKey) + '>' + esc(convertedMeta) + '</p>' : '') +
                '</div>';

            // 4-column metric grid
            container.innerHTML =
                '<div class="vas_123_qrp-mgrid vas_123_qrp-mgrid--4">' +
                    grandTotalHtml + taxHtml + validUntilHtml + convertedHtml +
                '</div>';
        }

        // ── Section: Upcoming meeting (IsTask = 'N') ─────────────────────────
        function renderNextMeetingSection() {
            var container = document.getElementById('vas_123_nextmeet_' + widgetID);
            if (!container) return;

            // Hidden when no meeting and not loading
            if (!state.meetingLoading && !state.nextMeeting) {
                container.innerHTML = '';
                return;
            }

            // Loading skeleton
            if (state.meetingLoading) {
                container.innerHTML =
                    '<div class="vas_123_qrp-skel vas_123_qrp-skel--row"></div>';
                return;
            }

            var m = state.nextMeeting;
            if (!m) { container.innerHTML = ''; return; }

            var meetingUrl   = m.meetingUrl || m.url || '';
            // Only show the header card when the meeting has a join URL.
            if (!meetingUrl) { container.innerHTML = ''; return; }

            var location     = m.location || '';
            var channel      = resolveChannel(meetingUrl, location);
            // Server-resolved names (AttendeeInfo stores user IDs); parse the raw value only as a fallback.
            var attendees    = (m.attendeeNames && m.attendeeNames.length) ? m.attendeeNames
                             : parseAttendees(m.attendeeInfo).filter(function (a) { return !/^\d+$/.test(a); });

            // Build attendee avatar stack (show up to 4)
            var avatarsHtml = '';
            var maxAvatars  = Math.min(attendees.length, 4);
            for (var ai = 0; ai < maxAvatars; ai++) {
                avatarsHtml +=
                    '<span class="vas_123_qrp-avatar" title="' + esc(attendees[ai]) + '">' +
                        esc(initials(attendees[ai])) +
                    '</span>';
            }
            if (attendees.length > 4) {
                avatarsHtml += '<span class="vas_123_qrp-avatar vas_123_qrp-avatar--more">+' + (attendees.length - 4) + '</span>';
            }

            container.innerHTML =
                '<div class="vas_123_qrp-nextmeet">' +
                    '<div class="vas_123_qrp-pcard-row">' +
                        '<div class="vas_123_qrp-etile vas_123_qrp-etile--info" style="border-radius:999px">' +
                            SVG_VIDEO +
                        '</div>' +
                        '<div class="vas_123_qrp-pc-main">' +
                            '<p class="vas_123_qrp-pc-name">' + esc(m.subject || '') + '</p>' +
                            '<p class="vas_123_qrp-pc-meta"' + msgKeyAttr(channelKey(meetingUrl, location)) + '>' +
                                esc(fmtDateTime(m.startDate)) +
                                (channel ? ' · ' + esc(channel) : '') +
                            '</p>' +
                        '</div>' +
                        '<div class="vas_123_qrp-pc-actions">' +
                            (avatarsHtml ? '<span class="vas_123_qrp-avstack">' + avatarsHtml + '</span>' : '') +
                            (meetingUrl
                                ? '<button class="vas_123_qrp-btn vas_123_qrp-btn--primary"' +
                                      ' data-action="joinMeeting" data-msgkey="VAS_123_Join"' +
                                      ' data-url="' + esc(meetingUrl) + '">' +
                                      SVG_VIDEO + ' ' + esc(msg('VAS_123_Join')) +
                                  '</button>'
                                : '') +
                        '</div>' +
                    '</div>' +
                '</div>';
        }

        // ── Section: Document Status ──────────────────────────────────────────
        function renderDocumentStatus() {
            var container = document.getElementById('vas_123_docstatus_' + widgetID);
            if (!container) return;

            if (state.headerLoading) {
                container.innerHTML =
                    '<div class="vas_123_qrp-skel vas_123_qrp-skel--block"></div>';
                return;
            }

            var h = state.header;
            if (!h) { container.innerHTML = ''; return; }

            var ds         = deriveState();
            var statusCode = h.docStatus || '';
            var stages     = ['DR', 'IP', 'CO', 'CL'];

            // ── Pipeline ────────────────────────────────────────────────────
            // Spec-compliant Stage Pipeline: CSS grid, one column per stage.
            // Connector segments are absolutely positioned inside each column
            // (left:50% → right:-50% spans this circle center to next circle center).
            var isVoided  = (statusCode === 'VO');
            var activeIdx = isVoided ? -1 : stages.indexOf(statusCode);

            var pipelineHtml =
                '<div class="vas_123_qrp-pipe">' +
                    '<div class="vas_123_qrp-pipe-grid" style="grid-template-columns:repeat(' + stages.length + ',minmax(0,1fr))">';

            for (var si = 0; si < stages.length; si++) {
                var stage      = stages[si];
                var stageLabel = resolveStatusLabel(stage);
                var isLast     = (si === stages.length - 1);
                var segDone    = (!isVoided && si < activeIdx);

                var circleClass, circleInner, labelClass;
                if (isVoided) {
                    if (si === 0) {
                        // First stage shows voided/blocked state
                        circleClass = 'vas_123_qrp-pipe-circle vas_123_qrp-pipe-circle--blocked';
                        circleInner = SVG_X;
                    } else {
                        circleClass = 'vas_123_qrp-pipe-circle';
                        circleInner = '';
                    }
                    labelClass = 'vas_123_qrp-pipe-label vas_123_qrp-pipe-label--pending';
                } else if (si < activeIdx) {
                    // Completed stage
                    circleClass = 'vas_123_qrp-pipe-circle vas_123_qrp-pipe-circle--done';
                    circleInner = SVG_CHECK;
                    labelClass  = 'vas_123_qrp-pipe-label vas_123_qrp-pipe-label--done';
                } else if (si === activeIdx) {
                    // Active stage — inner dot is rendered by CSS ::after (no child element)
                    circleClass = 'vas_123_qrp-pipe-circle vas_123_qrp-pipe-circle--active';
                    circleInner = '';
                    labelClass  = 'vas_123_qrp-pipe-label vas_123_qrp-pipe-label--active';
                } else {
                    // Pending stage
                    circleClass = 'vas_123_qrp-pipe-circle';
                    circleInner = '';
                    labelClass  = 'vas_123_qrp-pipe-label vas_123_qrp-pipe-label--pending';
                }

                pipelineHtml +=
                    '<div class="vas_123_qrp-pipe-col">' +
                        // Segment: hidden on last column, blue when left circle is done
                        (!isLast ? '<div class="vas_123_qrp-pipe-seg' + (segDone ? ' vas_123_qrp-pipe-seg--done' : '') + '"></div>' : '') +
                        '<div class="' + circleClass + '">' + circleInner + '</div>' +
                        '<span class="' + labelClass + '" title="' + esc(stageLabel) + '">' + esc(stageLabel) + '</span>' +
                    '</div>';
            }

            pipelineHtml += '</div></div>';

            // ── Stage summary label (top-right of section header) ────────────
            // Raw values — esc() is applied when written into innerHTML
            var stageSummary = '';
            var stageSummaryKey = statusCode === 'CL' ? 'VAS_123_Closed' : (statusCode === 'VO' ? 'VAS_123_Voided' : '');
            if (statusCode === 'CL') {
                stageSummary = msg('VAS_123_Closed');
            } else if (statusCode === 'VO') {
                stageSummary = msg('VAS_123_Voided');
            } else if (activeIdx >= 0) {
                stageSummary = 'Stage ' + (activeIdx + 1) + ' of ' + stages.length;
            }

            // ── Callout block ────────────────────────────────────────────────
            var calloutHtml = '';
            var calloutVariant = 'info'; // or 'warn'
            var calloutKey = { DR: 'VAS_123_CalloutDrafted', IP: 'VAS_123_CalloutInProgress', CL: 'VAS_123_CalloutClosed', VO: 'VAS_123_CalloutVoided' }[statusCode] || '';
            if (statusCode === 'CO') calloutKey = ds.converted ? 'VAS_123_CalloutConverted' : (ds.expired ? 'VAS_123_CalloutExpired' : 'VAS_123_CalloutValidOpen');

            if (statusCode === 'DR') {
                calloutHtml = '<b data-msgkey="VAS_123_CalloutDrafted">' + esc(msg('VAS_123_CalloutDrafted').split('|')[0] || msg('VAS_123_CalloutDrafted')) + '</b> ' +
                    esc(msg('VAS_123_CalloutDrafted').split('|')[1] || 'to lock pricing and send it to the customer.');
                // Rebuild using the full message key (the split approach is fragile — use the key directly)
                calloutHtml = msg('VAS_123_CalloutDrafted');

            } else if (statusCode === 'IP') {
                calloutHtml = msg('VAS_123_CalloutInProgress');

            } else if (statusCode === 'CO') {
                if (ds.converted) {
                    var convOrderNo   = esc(h.convertedOrderNo || '');
                    var convOrderId   = h.convertedOrder_ID || h.convertedOrderID || 0;
                    var convOrderDate = fmtDate(h.convertedOrderDate || '');
                    // Build translated link with converted order reference
                    calloutHtml = msg('VAS_123_CalloutConverted') +
                        ' <a class="vas_123_qrp-link" data-action="openOrder" data-order-id="' + esc(convOrderId) + '">' +
                        convOrderNo + '</a>' +
                        (convOrderDate ? ' on ' + esc(convOrderDate) : '') +
                        '. ' + 'Open the order to continue fulfillment.';
                } else if (ds.expired) {
                    calloutVariant = 'warn';
                    calloutHtml = msg('VAS_123_CalloutExpired') +
                        ' <b>' + esc(fmtDate(h.orderValidTo)) + '</b>.';
                } else {
                    var daysLeftStr = ds.daysToExpiry > 0 ? (' (' + ds.daysToExpiry + ' day' + (ds.daysToExpiry !== 1 ? 's' : '') + ' left)') : '';
                    calloutHtml = '<b data-msgkey="VAS_123_ValidUntil">' + esc(msg('VAS_123_ValidUntil')) + ' ' + esc(fmtDate(h.orderValidTo)) + '</b>' +
                        esc(daysLeftStr) + '. ' + msg('VAS_123_CalloutValidOpen');
                }

            } else if (statusCode === 'CL') {
                calloutHtml = msg('VAS_123_CalloutClosed');

            } else if (statusCode === 'VO') {
                calloutHtml = msg('VAS_123_CalloutVoided');
            }

            // SVG goes directly as first child of callout (CSS selects .vas_123_qrp-callout svg)
            var calloutIconHtml  = calloutVariant === 'warn' ? SVG_CLOCK : SVG_INFO;
            var calloutBlockHtml = calloutHtml
                ? '<div class="vas_123_qrp-callout vas_123_qrp-callout--' + calloutVariant + '">' +
                    calloutIconHtml +
                    '<div class="vas_123_qrp-co-text"' + msgKeyAttr(calloutKey) + '>' + calloutHtml + '</div>' +
                  '</div>'
                : '';

            // ── Footer: last action date (left) + action buttons (right) ─────
            var lastActionDate = h.lastDocumentActionDate ? fmtDate(h.lastDocumentActionDate) : '';
            var footLeftText   = '';
            var footLeftKey    = (statusCode === 'VO' && lastActionDate) ? 'VAS_123_Voided' : 'VAS_123_LastDocumentAction';
            if (statusCode === 'VO' && lastActionDate) {
                footLeftText = msg('VAS_123_Voided') + ' ' + lastActionDate;
            } else if (lastActionDate) {
                footLeftText = msg('VAS_123_LastDocumentAction') + ' ' + lastActionDate;
            }

            container.innerHTML =
                '<div class="vas_123_qrp-sec-head">' +
                    '<h4 class="vas_123_qrp-sh-title" data-msgkey="VAS_123_DocumentStatus">' + esc(msg('VAS_123_DocumentStatus')) + '</h4>' +
                    (stageSummary ? '<span class="vas_123_qrp-sh-sum"' + msgKeyAttr(stageSummaryKey) + '>' + esc(stageSummary) + '</span>' : '') +
                '</div>' +
                '<div class="vas_123_qrp-statuscard">' +
                    pipelineHtml +
                    calloutBlockHtml +
                '</div>' +
                (footLeftText ? '<div class="vas_123_qrp-sc-foot"><span class="vas_123_qrp-sc-meta"' + msgKeyAttr(footLeftKey) + '>' + esc(footLeftText) + '</span></div>' : '');
        }

        // ── Section 2.1: Orders ───────────────────────────────────────────────
        function renderOrders() {
            var container = document.getElementById('vas_123_orders_' + widgetID);
            if (!container) return;

            if (state.generatedOrdersLoading && !state.generatedOrders) {
                container.innerHTML = '<div class="vas_123_qrp-skel vas_123_qrp-skel--row"></div>';
                return;
            }

            var h = state.header;
            if (!h) { container.innerHTML = ''; return; }

            var orders    = state.generatedOrders || [];
            var docStatus = h.docStatus || '';

            // §2.1a: also hide on voided records when no orders exist
            if (!orders.length && docStatus === 'VO') {
                container.innerHTML = '';
                return;
            }

            // Spec §2.1: hide entire section while Drafted/In Progress when no orders exist
            if (!orders.length && (docStatus === 'DR' || docStatus === 'IP')) {
                container.innerHTML = '';
                return;
            }

            var sym  = h.currencySymbol || '';
            var prec = (h.currencyPrecision != null) ? parseInt(h.currencyPrecision, 10) : 2;

            var bodyHtml;
            if (!orders.length) {
                bodyHtml = '<p class="vas_123_qrp-emptyline" data-msgkey="VAS_123_OrdersEmpty">' + esc(msg('VAS_123_OrdersEmpty')) + '</p>';
            } else {
                var rowsHtml = '';
                var grandSum = 0;

                // The converted total always covers EVERY order; only the rows are paged.
                for (var gi = 0; gi < orders.length; gi++) {
                    grandSum += toNum(orders[gi].grandTotal || orders[gi].GrandTotal);
                }

                // Pagination — 5 orders per page
                var ORDER_PAGE_SIZE = 5;
                var orderTotalPages = Math.ceil(orders.length / ORDER_PAGE_SIZE) || 1;
                if (state.ordersPage >= orderTotalPages) state.ordersPage = orderTotalPages - 1;
                if (state.ordersPage < 0)                state.ordersPage = 0;
                var orderPageStart = state.ordersPage * ORDER_PAGE_SIZE;
                var orderPageEnd   = Math.min(orderPageStart + ORDER_PAGE_SIZE, orders.length);

                for (var i = orderPageStart; i < orderPageEnd; i++) {
                    var o       = orders[i];
                    var oId     = o.c_Order_ID    || o.C_Order_ID    || 0;
                    var oStatus = resolveStatusLabel(o.docStatus || o.DocStatus || '');
                    var oTone   = statusTone(o.docStatus || o.DocStatus || '');
                    var oTotal  = toNum(o.grandTotal || o.GrandTotal);
                    var oTotalTxt = fmtCurrency(oTotal, sym, prec);
                    var oOrdered  = msg('VAS_123_Ordered')  + ' ' + fmtDate(o.dateOrdered  || o.DateOrdered  || '');
                    var oPromised = msg('VAS_123_Promised') + ' ' + fmtDate(o.datePromised || o.DatePromised || '');

                    rowsHtml +=
                        '<div class="vas_123_qrp-erow" data-action="openOrder" data-order-id="' + esc(oId) + '">' +
                            '<div class="vas_123_qrp-etile vas_123_qrp-etile--info vas_123_qrp-etile--rect">' + SVG_CART + '</div>' +
                            '<div class="vas_123_qrp-emain">' +
                                '<div class="vas_123_qrp-e-titlerow">' +
                                    '<span class="vas_123_qrp-e-primary"' + ttl(o.documentNo || o.DocumentNo || '') + '>' + esc(o.documentNo || o.DocumentNo || '') + '</span>' +
                                    '<span class="vas_123_qrp-chip vas_123_qrp-chip' + esc(oTone) + '"' + ttl(oStatus) + '>' + esc(oStatus) + '</span>' +
                                '</div>' +
                                // Each date is its own hover target.
                                '<p class="vas_123_qrp-e-meta">' +
                                    vspan(oOrdered, null, 'VAS_123_Ordered') +
                                    ' · ' +
                                    vspan(oPromised, null, 'VAS_123_Promised') +
                                '</p>' +
                            '</div>' +
                            '<div class="vas_123_qrp-etrail">' +
                                '<p class="vas_123_qrp-e-value"' + ttl(oTotalTxt) + '>' + esc(oTotalTxt) + '</p>' +
                                '<p class="vas_123_qrp-e-sub" data-msgkey="VAS_123_OrderTotal">'   + esc(msg('VAS_123_OrderTotal'))      + '</p>' +
                            '</div>' +
                        '</div>';
                }

                var summaryHtml = '';
                if (orders.length > 1) {
                    summaryHtml =
                        '<div class="vas_123_qrp-esummary">' +
                            '<span class="vas_123_qrp-es-label" data-msgkey="VAS_123_Converted, VAS_123_OrdersCount">' +
                                esc(msg('VAS_123_Converted')) + ' · ' + orders.length + ' ' + esc(msg('VAS_123_OrdersCount')) +
                            '</span>' +
                            '<span class="vas_123_qrp-es-total">' + esc(fmtCurrency(grandSum, sym, prec)) + '</span>' +
                        '</div>';
                }
                // Pager — only when there is more than one page; same markup as Lines / Tasks.
                var ordersPagerHtml = '';
                if (orderTotalPages > 1) {
                    var oPrevDisabled = state.ordersPage <= 0;
                    var oNextDisabled = state.ordersPage >= orderTotalPages - 1;
                    var oChevL = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
                    var oChevR = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
                    ordersPagerHtml =
                        '<div class="vas_123_qrp-secpager">' +
                          '<span class="vas_123_qrp-secpager__info" data-msgkey="VAS_040_Showing, of">' +
                            esc(msg('VAS_040_Showing')) + ' <b>' + (orderPageStart + 1) + ' &ndash; ' + orderPageEnd + '</b> ' + esc(msg('of')) + ' <b>' + orders.length + '</b>' +
                          '</span>' +
                          '<nav class="vas_123_qrp-secpager__nav" role="navigation">' +
                            '<button type="button" class="vas_123_qrp-secpager__btn" data-action="ordersPagePrev"' + (oPrevDisabled ? ' disabled' : '') + '>' + oChevL + '</button>' +
                            '<span class="vas_123_qrp-secpager__page" data-msgkey="of"><b>' + (state.ordersPage + 1) + '</b>&nbsp;' + esc(msg('of')) + '&nbsp;' + orderTotalPages + '</span>' +
                            '<button type="button" class="vas_123_qrp-secpager__btn" data-action="ordersPageNext"' + (oNextDisabled ? ' disabled' : '') + '>' + oChevR + '</button>' +
                          '</nav>' +
                        '</div>';
                }

                bodyHtml = '<div class="vas_123_qrp-elist">' + rowsHtml + '</div>' + ordersPagerHtml + summaryHtml;
            }

            var countHtml = orders.length
                ? '<span class="vas_123_qrp-sh-sum"' + msgKeyAttr(orders.length === 1 ? 'VAS_123_OrderCount1' : 'VAS_123_OrdersCount') + '>' + orders.length + ' ' + esc(orders.length === 1 ? msg('VAS_123_OrderCount1') : msg('VAS_123_OrdersCount')) + '</span>'
                : '';

            container.innerHTML =
                '<div class="vas_123_qrp-sec-head">' +
                    '<h4 class="vas_123_qrp-sh-title" data-msgkey="VAS_123_Orders">' + SVG_CART + esc(msg('VAS_123_Orders')) + '</h4>' +
                    '<span class="vas_123_qrp-sh-right">' + countHtml + '</span>' +
                '</div>' +
                bodyHtml;
        }

        // ── Section 2.2: Opportunity ──────────────────────────────────────────
        function renderOpportunity() {
            var container = document.getElementById('vas_123_opportunity_' + widgetID);
            if (!container) return;

            if (state.opportunityLoading && !state.opportunity) {
                container.innerHTML = '<div class="vas_123_qrp-skel vas_123_qrp-skel--row"></div>';
                return;
            }

            var h = state.header;
            if (!h) { container.innerHTML = ''; return; }

            var docStatusOpp = h.docStatus || '';
            var opp          = state.opportunity;
            var oppId        = opp ? toNum(opp.vAS_Opportunity_ID || opp.VAS_Opportunity_ID) : 0;
            var isLinked     = (oppId > 0);

            // §2.2: hide when no linked opportunity and record is completed/closed/voided
            if (!isLinked && (docStatusOpp === 'CO' || docStatusOpp === 'CL' || docStatusOpp === 'VO')) {
                container.innerHTML = '';
                return;
            }

            var actionHtml = '';
            var bodyHtml;

            if (isLinked) {
                // Show opportunity details when the server provides them (display mapping confirmed later);
                // fall back to a placeholder row so the linked state is always visible.
                var oppName      = opp.opportunityName    || opp.OpportunityName    || '';
                var oppStage     = opp.stage              || opp.Stage              || '';
                var oppStageName = opp.stageName          || opp.StageName          || oppStage;
                var oppRep       = opp.salesRepName       || opp.SalesRepName       || '';
                var oppClose     = opp.expectedCloseDate  || opp.ExpectedCloseDate  || '';
                var oppAmt       = (opp.amount  != null)  ? opp.amount
                                 : (opp.Amount  != null)  ? opp.Amount : null;
                var sym          = h.currencySymbol || '';
                var prec         = (h.currencyPrecision != null) ? parseInt(h.currencyPrecision, 10) : 2;

                var primaryText = oppName || msg('VAS_123_OpportunityLinked');

                var stageTone = '--info';
                if (oppStage === 'Won'  || oppStage === 'WO') { stageTone = '--success'; }
                if (oppStage === 'Lost' || oppStage === 'LO') { stageTone = '--risk';    }

                var stageChip = oppStageName
                    ? '<span class="vas_123_qrp-chip vas_123_qrp-chip' + esc(stageTone) + '">' + esc(oppStageName) + '</span>'
                    : '';

                var metaParts = [];
                if (oppClose) { metaParts.push(esc(msg('VAS_123_ExpectedClose')) + ' ' + esc(fmtDate(oppClose))); }
                if (oppRep)   { metaParts.push(esc(oppRep)); }

                var trailHtml = (oppAmt != null)
                    ? '<div class="vas_123_qrp-etrail">' +
                          '<p class="vas_123_qrp-e-value">' + esc(fmtCurrency(oppAmt, sym, prec)) + '</p>' +
                          '<p class="vas_123_qrp-e-sub" data-msgkey="VAS_123_DealValue">'   + esc(msg('VAS_123_DealValue'))        + '</p>' +
                      '</div>'
                    : '';

                bodyHtml =
                    '<div class="vas_123_qrp-elist">' +
                        '<div class="vas_123_qrp-erow" data-action="openOpportunityRecord" data-opportunity-id="' + esc(oppId) + '">' +
                            '<div class="vas_123_qrp-etile vas_123_qrp-etile--success vas_123_qrp-etile--rect">' + SVG_TARGET + '</div>' +
                            '<div class="vas_123_qrp-emain">' +
                                '<div class="vas_123_qrp-e-titlerow">' +
                                    '<span class="vas_123_qrp-e-primary"' + msgKeyAttr(oppName ? '' : 'VAS_123_OpportunityLinked') + ' title="' + esc(primaryText) + '">' + esc(primaryText) + '</span>' +
                                    stageChip +
                                '</div>' +
                                (metaParts.length ? '<p class="vas_123_qrp-e-meta"' + msgKeyAttr(oppClose ? 'VAS_123_ExpectedClose' : '') + '>' + metaParts.join(' · ') + '</p>' : '') +
                            '</div>' +
                            trailHtml +
                        '</div>' +
                    '</div>';
            } else {
                actionHtml = '';
                bodyHtml = '<p class="vas_123_qrp-emptyline" data-msgkey="VAS_123_OpportunityEmpty">' + esc(msg('VAS_123_OpportunityEmpty')) + '</p>';
            }

            container.innerHTML =
                '<div class="vas_123_qrp-sec-head">' +
                    '<h4 class="vas_123_qrp-sh-title" data-msgkey="Opportunity">' + SVG_TARGET + esc(msg('Opportunity')) + '</h4>' +
                    '<span class="vas_123_qrp-sh-right">' + actionHtml + '</span>' +
                '</div>' +
                bodyHtml;
        }

        // ── Section 2.3: Quotation Lines ──────────────────────────────────────
        function renderLines() {
            var container = document.getElementById('vas_123_lines_' + widgetID);
            if (!container) return;

            if (state.linesLoading && !state.lines) {
                container.innerHTML = '<div class="vas_123_qrp-skel vas_123_qrp-skel--block"></div>';
                return;
            }

            var h = state.header;
            if (!h) { container.innerHTML = ''; return; }

            var lines     = state.lines || [];
            var docStatus = h.docStatus || '';
            var editable  = (docStatus === 'DR' || docStatus === 'IP');
            var sym       = h.currencySymbol || '';
            var prec      = (h.currencyPrecision != null) ? parseInt(h.currencyPrecision, 10) : 2;

            // §2.3: hide lines section when empty and record is closed/voided
            var deletedLines = state.deletedLines || [];
            if (!lines.length && !deletedLines.length && (docStatus === 'CL' || docStatus === 'VO')) {
                container.innerHTML = '';
                return;
            }

            var addBtnHtml = '';

            var LINE_PAGE_SIZE = 5;
            var totalLines     = lines.length;
            var totalPages     = Math.ceil(totalLines / LINE_PAGE_SIZE) || 1;
            // Clamp current page in case lines reload produced fewer pages
            if (state.linesPage >= totalPages) state.linesPage = totalPages - 1;
            if (state.linesPage < 0)           state.linesPage = 0;
            var pageStart      = state.linesPage * LINE_PAGE_SIZE;
            var pageEnd        = Math.min(pageStart + LINE_PAGE_SIZE, totalLines);
            var pageLines      = lines.slice(pageStart, pageEnd);

            // VAI154: deleted lines (history rows without a line) are listed above the current lines, only after the user opens
            // them with the history icon of the section header. They are for viewing only and are not counted in the number of
            // lines or in the totals.
            var deletedHtml = '';
            for (var d = 0; state.showDeletedLines && d < deletedLines.length; d++) {
                var dl    = deletedLines[d];
                var dName = dl.productName || dl.description || '';
                var dPrec = (dl.currencyPrec != null) ? parseInt(dl.currencyPrec, 10) : prec;
                var dAmt  = fmtCurrency(toNum(dl.lineNetAmt), sym, dPrec);
                var dMeta = (dl.productValue ? esc(dl.productValue) + ' · ' : '') +
                            esc(fmtNum(toNum(dl.qtyEntered), 0, 4)) + ' ' + esc(dl.uOMName || '') +
                            ' × ' + esc(fmtCurrency(toNum(dl.priceEntered || dl.priceActual), sym, dPrec));
                deletedHtml +=
                    '<div class="vas_123_qrp-lh-wrap">' +
                        '<div class="vas_123_qrp-erow vas_123_qrp-erow--deleted" data-action="openDeletedLine" data-del-idx="' + d + '">' +
                            '<div class="vas_123_qrp-etile vas_123_qrp-etile--info vas_123_qrp-etile--rect">' + (toNum(dl.c_Charge_ID) > 0 ? SVG_CHARGE : SVG_BOX) + '</div>' +
                            '<div class="vas_123_qrp-emain">' +
                                '<div class="vas_123_qrp-e-titlerow">' +
                                    '<span class="vas_123_qrp-e-primary" title="' + esc(dName) + '">' + esc(dName) + '</span>' +
                                    '<span class="vas_123_qrp-deltag" data-msgkey="Deleted">' + esc(msg('Deleted')) + '</span>' +
                                '</div>' +
                                '<p class="vas_123_qrp-e-meta" title="' + dMeta + '">' + dMeta + '</p>' +
                                '<p class="vas_123_qrp-e-meta" data-msgkey="VAS_123_HistChangedOn">' + esc(msg('VAS_123_HistChangedOn')) + ': ' + esc(fmtEngTs(dl.changedOn)) + '</p>' +
                            '</div>' +
                            '<div class="vas_123_qrp-etrail">' +
                                '<p class="vas_123_qrp-e-value" title="' + esc(dAmt) + '">' + esc(dAmt) + '</p>' +
                            '</div>' +
                        '</div>' +
                    '</div>';
            }

            var bodyHtml;
            if (!lines.length) {
                bodyHtml = (deletedHtml ? '<div class="vas_123_qrp-elist">' + deletedHtml + '</div>' : '') +
                    '<p class="vas_123_qrp-emptyline" data-msgkey="VAS_123_LinesEmpty">' + esc(msg('VAS_123_LinesEmpty')) + '</p>';
            } else {
                var histMap  = state.lineHistory || {};
                var rowsHtml = '';
                for (var i = 0; i < pageLines.length; i++) {
                    var l         = pageLines[i];
                    var lId         = l.c_OrderLine_ID || l.C_OrderLine_ID || 0;
                    var isService   = !!(l.isService    || l.IsService);
                    var productType = l.productType    || l.ProductType   || '';
                    var chargeId    = toNum(l.c_Charge_ID || l.C_Charge_ID);
                    // Pick icon: Charge → credit card, Expense → receipt, Resource → person, Service → wrench, Item → box
                    var lineIcon = chargeId > 0        ? SVG_CHARGE
                                 : productType === 'E' ? SVG_RECEIPT
                                 : productType === 'R' ? SVG_PERSON
                                 : productType === 'S' ? SVG_WRENCH
                                 :                      SVG_BOX;
                    var qty       = toNum(l.qtyEntered   || l.QtyEntered);
                    var uom       = l.uOMName             || l.UOMName    || '';
                    var price     = toNum(l.priceEntered  || l.PriceEntered  || l.priceActual || l.PriceActual);
                    var disc      = toNum(l.discount      || l.Discount);
                    var amt       = toNum(l.lineNetAmt    || l.LineNetAmt);
                    var sku       = l.productValue  || l.ProductValue  || '';
                    var product   = l.productName   || l.ProductName   || '';
                    var attrDesc  = $.trim(l.attributeDesc || l.AttributeDesc || '');
                    // VIS stores '--' or '---' as the default ASI description when no attribute is set — treat as empty
                    if (attrDesc === '--' || attrDesc === '---') attrDesc = '';
                    var lineDesc  = l.description   || l.Description   || '';
                    // For charge lines (no product), fall back to line description as the display name
                    if (!product) product = lineDesc;

                    var metaStr = (sku ? esc(sku) + ' · ' : '') + esc(fmtNum(qty, 0, 4)) + ' ' + esc(uom) + ' × ' + esc(fmtCurrency(price, sym, prec));
                    if (disc > 0) { metaStr += ' · −' + esc(fmtPct(disc)); }

                    // §9b  Build history toggle + drawer for this line
                    var lineHist   = histMap[lId] || [];
                    var hasHist    = lineHist.length > 0;
                    var isHistOpen = !!(state.lineHistOpen && state.lineHistOpen[lId]);
                    var toggleHtml = '';
                    var drawerHtml = '';
                    if (hasHist) {
                        var toggleTitle = isHistOpen
                            ? esc(msg('VAS_123_HistHide'))
                            : esc(msg('VAS_123_HistShow')) + ' (' + lineHist.length + ')';
                        toggleHtml =
                            '<button class="vas_123_qrp-lh-toggle' + (isHistOpen ? ' is-open' : '') + '"' +
                                msgKeyAttr(isHistOpen ? 'VAS_123_HistHide' : 'VAS_123_HistShow') +
                                ' data-action="toggleLineHistory" data-line-id="' + esc(lId) + '"' +
                                ' title="' + toggleTitle + '">' +
                                SVG_CLOCK +
                            '</button>';

                        var hRows = '';
                        for (var j = 0; j < lineHist.length; j++) {
                            var hr     = lineHist[j];
                            var hUom   = hr.uOMSymbol      || hr.UOMSymbol  || '';
                            var hPrec  = hr.uOMPrecision   != null ? parseInt(hr.uOMPrecision, 10)  : 0;
                            var hCPrec = hr.currencyPrec   != null ? parseInt(hr.currencyPrec, 10)  : prec;
                            var hQty   = toNum(hr.qtyEntered   || hr.QtyEntered);
                            var hOrd   = toNum(hr.qtyOrdered   || hr.QtyOrdered);
                            var hDel   = toNum(hr.qtyDelivered || hr.QtyDelivered);
                            var hPct   = hOrd > 0 ? Math.round((hDel / hOrd) * 100) : 0;
                            var hBarW  = Math.max(0, Math.min(100, hPct));
                            hRows +=
                                '<div class="vas_123_qrp-lh-row">' +
                                    '<span class="vas_123_qrp-lh-when">' + esc(fmtEngTs(hr.changedOn || hr.ChangedOn)) + '</span>' +
                                    '<span>' + esc(fmtCurrency(toNum(hr.priceActual || hr.PriceActual), sym, hCPrec)) + '</span>' +
                                    '<span>' + esc(fmtNum(hQty, hPrec, hPrec) + (hUom ? ' ' + hUom : '')) + '</span>' +
                                    '<span>' + esc(fmtCurrency(toNum(hr.lineNetAmt || hr.LineNetAmt), sym, hCPrec)) + '</span>' +
                                '</div>';
                        }
                        drawerHtml =
                            '<div id="vas_123_lhd_' + esc(lId) + '_' + widgetID + '"' +
                                ' class="vas_123_qrp-lh-drawer"' + (isHistOpen ? '' : ' style="display:none"') + '>' +
                                '<div class="vas_123_qrp-lh-table">' +
                                    '<div class="vas_123_qrp-lh-thead">' +
                                        '<span data-msgkey="VAS_123_HistChangedOn">' + esc(msg('VAS_123_HistChangedOn'))    + '</span>' +
                                        '<span data-msgkey="VAS_123_HistUnitPrice">' + esc(msg('VAS_123_HistUnitPrice'))    + '</span>' +
                                        '<span data-msgkey="VAS_123_HistQty">' + esc(msg('VAS_123_HistQty'))          + '</span>' +
                                        '<span data-msgkey="VAS_123_HistLineAmt">' + esc(msg('VAS_123_HistLineAmt'))      + '</span>' +
                                    '</div>' +
                                    hRows +
                                '</div>' +
                            '</div>';
                    }

                    rowsHtml +=
                        '<div class="vas_123_qrp-lh-wrap">' +
                            '<div class="vas_123_qrp-erow" data-action="openLine" data-line-id="' + esc(lId) + '">' +
                                '<div class="vas_123_qrp-etile vas_123_qrp-etile--info vas_123_qrp-etile--rect">' + lineIcon + '</div>' +
                                '<div class="vas_123_qrp-emain">' +
                                    '<div class="vas_123_qrp-e-titlerow">' +
                                        '<span class="vas_123_qrp-e-primary" title="' + esc(product) + '">' + esc(product) + '</span>' +
                                    '</div>' +
                                    // Only attrDesc shown in the list; lineDesc is shown in the detail modal only.
                                    (attrDesc ? '<p class="vas_123_qrp-e-sub">' + esc(attrDesc) + '</p>' : '') +
                                    '<p class="vas_123_qrp-e-meta" title="' + metaStr + '">' + metaStr + '</p>' +
                                '</div>' +
                                '<div class="vas_123_qrp-etrail">' +
                                    '<p class="vas_123_qrp-e-value">' + esc(fmtCurrency(amt, sym, prec)) + '</p>' +
                                    toggleHtml +
                                '</div>' +
                            '</div>' +
                            drawerHtml +
                        '</div>';
                }

                // Totals: TaxBaseAmt (taxable base) and per-tax-type rows from h.taxLines.
                // Falls back to a single consolidated Tax row when taxLines is unavailable.
                var grand      = toNum(h.grandTotal);
                var taxAmt     = toNum(h.taxAmt);
                var taxBaseAmt = toNum(h.taxBaseAmt);

                // Build individual tax rows (one per C_Tax entry on this order)
                var taxRowsHtml = '';
                var taxLines    = (h.taxLines && h.taxLines.length) ? h.taxLines : null;
                if (taxLines) {
                    for (var ti = 0; ti < taxLines.length; ti++) {
                        var tl = taxLines[ti];
                        taxRowsHtml +=
                            '<div class="vas_123_qrp-totrow">' +
                                '<span class="vas_123_qrp-t-label"' + msgKeyAttr(tl.taxName || tl.TaxName ? '' : 'VAS_123_Tax') + '>' + esc(tl.taxName || tl.TaxName || msg('VAS_123_Tax')) + '</span>' +
                                '<span class="vas_123_qrp-t-value">' + esc(fmtCurrency(toNum(tl.taxAmt != null ? tl.taxAmt : tl.TaxAmt), sym, prec)) + '</span>' +
                            '</div>';
                    }
                } else {
                    // Fallback: single consolidated row when taxLines not yet in response
                    taxRowsHtml =
                        '<div class="vas_123_qrp-totrow">' +
                            '<span class="vas_123_qrp-t-label" data-msgkey="VAS_123_Tax">' + esc(msg('VAS_123_Tax')) + '</span>' +
                            '<span class="vas_123_qrp-t-value">' + esc(fmtCurrency(taxAmt, sym, prec)) + '</span>' +
                        '</div>';
                }

                var totHtml =
                    '<div class="vas_123_qrp-totals-block">' +
                        '<div class="vas_123_qrp-totrow">' +
                            '<span class="vas_123_qrp-t-label" data-msgkey="VAS_123_TaxableAmt">' + esc(msg('VAS_123_TaxableAmt')) + '</span>' +
                            '<span class="vas_123_qrp-t-value">' + esc(fmtCurrency(taxBaseAmt, sym, prec)) + '</span>' +
                        '</div>' +
                        taxRowsHtml +
                        '<div class="vas_123_qrp-esummary">' +
                            '<span class="vas_123_qrp-es-label"' + msgKeyAttr('VAS_123_GrandTotal', lines.length === 1 ? 'VAS_123_Line' : 'VAS_123_Lines') + '>' +
                                esc(msg('VAS_123_GrandTotal')) + ' · ' + lines.length + ' ' + esc(lines.length === 1 ? msg('VAS_123_Line') : msg('VAS_123_Lines')) +
                            '</span>' +
                            '<span class="vas_123_qrp-es-total">' + esc(fmtCurrency(grand, sym, prec)) + '</span>' +
                        '</div>' +
                    '</div>';

                // Pagination bar — matches VAS_105 secpager style
                var pagingHtml = '';
                if (totalPages > 1) {
                    var prevDisabled = state.linesPage === 0;
                    var nextDisabled = state.linesPage >= totalPages - 1;
                    var chevL = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
                    var chevR = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
                    pagingHtml =
                        '<div class="vas_123_qrp-secpager">' +
                          '<span class="vas_123_qrp-secpager__info" data-msgkey="VAS_040_Showing, of">' +
                            esc(msg('VAS_040_Showing')) + ' <b>' + (pageStart + 1) + ' &ndash; ' + pageEnd + '</b> ' + esc(msg('of')) + ' <b>' + totalLines + '</b>' +
                          '</span>' +
                          '<nav class="vas_123_qrp-secpager__nav" role="navigation">' +
                            '<button type="button" class="vas_123_qrp-secpager__btn" data-action="linesPagePrev"' + (prevDisabled ? ' disabled' : '') + '>' + chevL + '</button>' +
                            '<span class="vas_123_qrp-secpager__page" data-msgkey="of"><b>' + (state.linesPage + 1) + '</b>&nbsp;' + esc(msg('of')) + '&nbsp;' + totalPages + '</span>' +
                            '<button type="button" class="vas_123_qrp-secpager__btn" data-action="linesPageNext"' + (nextDisabled ? ' disabled' : '') + '>' + chevR + '</button>' +
                          '</nav>' +
                        '</div>';
                }

                bodyHtml = '<div class="vas_123_qrp-elist">' + deletedHtml + rowsHtml + '</div>' + pagingHtml + totHtml;
            }

            var countHtml = lines.length
                ? '<span class="vas_123_qrp-sh-sum"' + msgKeyAttr(lines.length === 1 ? 'VAS_123_Line' : 'VAS_123_Lines') + '>' + lines.length + ' ' + esc(lines.length === 1 ? msg('VAS_123_Line') : msg('VAS_123_Lines')) + '</span>'
                : '';

            var deletedBtnHtml = '';
            if (deletedLines.length) {
                var delTitle = state.showDeletedLines
                    ? msg('VAS_123_HistHide')
                    : msg('VAS_123_HistShow') + ' (' + deletedLines.length + ')';
                deletedBtnHtml =
                    '<button type="button" class="vas_123_qrp-lh-toggle' + (state.showDeletedLines ? ' is-open' : '') + '"' +
                        ' data-action="toggleDeletedLines"' + msgKeyAttr(state.showDeletedLines ? 'VAS_123_HistHide' : 'VAS_123_HistShow') + ' title="' + esc(delTitle) + '">' + SVG_CLOCK + '</button>';
            }

            container.innerHTML =
                '<div class="vas_123_qrp-sec-head">' +
                    '<h4 class="vas_123_qrp-sh-title" data-msgkey="VAS_123_QuotationLines">' + SVG_BOX + esc(msg('VAS_123_QuotationLines')) + '</h4>' +
                    '<span class="vas_123_qrp-sh-right">' + countHtml + deletedBtnHtml + addBtnHtml + '</span>' +
                '</div>' +
                bodyHtml;
        }

        // ── Section 2.4: Customer & Contact ───────────────────────────────────
        function renderCustomer() {
            var container = document.getElementById('vas_123_customer_' + widgetID);
            if (!container) return;

            // Wait for both header and address loads to complete before rendering
            if (state.headerLoading || (state.addressesLoading && !state.addresses)) {
                container.innerHTML = '<div class="vas_123_qrp-skel vas_123_qrp-skel--block"></div>';
                return;
            }

            var h = state.header;
            if (!h) { container.innerHTML = ''; return; }

            var sym  = h.currencySymbol || '';
            var prec = (h.currencyPrecision != null) ? parseInt(h.currencyPrecision, 10) : 2;
            var bpId = h.c_BPartner_ID  || h.C_BPartner_ID || 0;

            // ── Credit chip — label from AD_Ref_List (creditStatusName); colour from code ──
            var creditStatus     = h.creditStatus     || h.CustomerCreditStatus || '';
            var creditStatusName = h.creditStatusName || '';
            var _chipLabel = creditStatusName || creditStatus;
            var creditChip;
            if (!_chipLabel) {
                creditChip = '';
            } else if (creditStatus === 'W') {
                creditChip = '<span class="vas_123_qrp-chip vas_123_qrp-chip--warn"'    + ttl(_chipLabel) + '>' + esc(_chipLabel) + '</span>';
            } else if (creditStatus === 'H' || creditStatus === 'C' || creditStatus === 'S') {
                creditChip = '<span class="vas_123_qrp-chip vas_123_qrp-chip--risk"'    + ttl(_chipLabel) + '>' + esc(_chipLabel) + '</span>';
            } else {
                creditChip = '<span class="vas_123_qrp-chip vas_123_qrp-chip--success"' + ttl(_chipLabel) + '>' + esc(_chipLabel) + '</span>';
            }

            // ── Open balance — comes from state.addresses (fetched separately) ──
            // TotalOpenBalance is always stored in the accounting (base) currency, so
            // use the base currency symbol/precision returned by GetAddresses, not the
            // document currency sym/prec.
            var addr        = state.addresses;
            var openBalance = (addr && addr.totalOpenBalance != null) ? addr.totalOpenBalance
                            : (h.totalOpenBalance    != null) ? h.totalOpenBalance
                            : (h.customerOpenBalance != null) ? h.customerOpenBalance : null;
            var balSym  = (addr && addr.baseCurrSymbol) ? addr.baseCurrSymbol : sym;
            var balPrec = (addr && addr.baseCurrPrec  != null) ? parseInt(addr.baseCurrPrec, 10) : prec;
            // VAS163 2026-11-12: the balance is in the base currency - pass its server ISO code.
            var balIso  = (addr && addr.baseCurrIso) ? addr.baseCurrIso : curIso();
            var balText = (openBalance != null) ? fmtCurrency(openBalance, balSym, balPrec, balIso) : '';
            var balHtml = balText ? esc(balText) : '—';

            // ── Bill-to / Ship-to from the separately loaded address record ──
            var billTo = addr ? (addr.billingLocationName  || addr.BillingLocationName  || '') : '';
            var shipTo = addr ? (addr.shippingLocationName || addr.ShippingLocationName || '') : '';
            var addrMeta = '';
            if (billTo || shipTo) {
                var addrParts = [];
                // Each address is its own hover target (full text of that one value).
                if (billTo) { var _bt = msg('VAS_123_BillTo') + ' ' + billTo; addrParts.push(vspan(_bt, null, 'VAS_123_BillTo')); }
                if (shipTo) { var _st = msg('VAS_123_ShipTo') + ' ' + shipTo; addrParts.push(vspan(_st, null, 'VAS_123_ShipTo')); }
                addrMeta = '<p class="vas_123_qrp-pc-meta">' + addrParts.join(' · ') + '</p>';
            }

            // ── Customer card (tinted, clickable) ────────────────────────────
            var bpName = h.bPartnerName || h.BPartnerName || h.customerName || h.CustomerName || '';
            var customerHtml =
                '<div class="vas_123_qrp-pcard vas_123_qrp-pcard--tinted" data-action="openCustomer" data-bp-id="' + esc(bpId) + '">' +
                    '<div class="vas_123_qrp-pcard-row">' +
                        '<div class="vas_123_qrp-etile vas_123_qrp-etile--info" style="border-radius:999px">' + SVG_USERS + '</div>' +
                        '<div class="vas_123_qrp-pc-main">' +
                            '<div class="vas_123_qrp-e-titlerow">' +
                                '<span class="vas_123_qrp-pc-name"' + ttl(bpName) + '>' + esc(bpName) + '</span>' +
                                creditChip +
                            '</div>' +
                            addrMeta +
                        '</div>' +
                        '<div class="vas_123_qrp-etrail">' +
                            '<p class="vas_123_qrp-e-value"' + ttl(balText) + '>' + balHtml + '</p>' +
                            '<p class="vas_123_qrp-e-sub" data-msgkey="VAS_123_OpenBalance">' + esc(msg('VAS_123_OpenBalance')) + '</p>' +
                        '</div>' +
                    '</div>' +
                '</div>';

            // ── Contact card ─────────────────────────────────────────────────
            var contactName   = h.contactName   || h.ContactName   || '';
            var contactTitle  = h.contactTitle  || h.ContactTitle  || '';
            var contactEmail  = h.contactEmail  || h.ContactEmail  || '';
            var contactMobile = h.contactMobile || h.ContactMobile || '';

            var contactHtml;
            if (!contactName) {
                contactHtml = '<p class="vas_123_qrp-emptyline" data-msgkey="VAS_123_ContactEmpty">' + esc(msg('VAS_123_ContactEmpty')) + '</p>';
            } else {
                var contactMetaParts = [];
                // Each value (e-mail, mobile) is its own hover target.
                if (contactEmail)  { contactMetaParts.push(vspan(contactEmail));  }
                if (contactMobile) { contactMetaParts.push(vspan(contactMobile)); }

                contactHtml =
                    '<div class="vas_123_qrp-pcard">' +
                        '<div class="vas_123_qrp-pcard-row">' +
                            '<span class="vas_123_qrp-contact-avatar">' + esc(initials(contactName)) + '</span>' +
                            '<div class="vas_123_qrp-pc-main">' +
                                '<p class="vas_123_qrp-pc-name"' + ttl(contactName) + '>' + esc(contactName) + '</p>' +
                                (contactTitle ? '<p class="vas_123_qrp-pc-meta"' + ttl(contactTitle) + '>' + esc(contactTitle) + '</p>' : '') +
                                (contactMetaParts.length ? '<p class="vas_123_qrp-pc-meta">' + contactMetaParts.join(' · ') + '</p>' : '') +
                            '</div>' +
                            '<div class="vas_123_qrp-pc-actions">' +
                                '<button class="vas_123_qrp-iconbtn" data-msgkey="VAS_123_Email" title="' + esc(msg('VAS_123_Email')) + '" data-action="sendQuotation">' + SVG_MAIL + '</button>' +
                                (contactMobile
                                    ? '<button class="vas_123_qrp-iconbtn" data-msgkey="Call" title="' + esc(msg('Call')) + '" data-action="callContact" data-mobile="' + esc(contactMobile) + '">' + SVG_PHONE + '</button>'
                                    : '') +
                            '</div>' +
                        '</div>' +
                    '</div>';
            }

            container.innerHTML =
                '<div class="vas_123_qrp-sec-head">' +
                    '<h4 class="vas_123_qrp-sh-title" data-msgkey="VAS_123_CustomerContact">' + SVG_USERS + esc(msg('VAS_123_CustomerContact')) + '</h4>' +
                '</div>' +
                '<div class="vas_123_qrp-customer-stack">' +
                    customerHtml +
                    contactHtml +
                '</div>';
        }

        // ── Section 2.5: Pricing & Terms ─────────────────────────────────────
        function renderTerms() {
            var container = document.getElementById('vas_123_terms_' + widgetID);
            if (!container) return;

            if (state.termsLoading) {
                container.innerHTML = '<div class="vas_123_qrp-skel vas_123_qrp-skel--block"></div>';
                return;
            }

            // Fall back to header for date/ref fields that are always present there
            var h = state.header || {};
            var t = state.terms  || {};

            if (!state.headerLoaded && !state.terms) { container.innerHTML = ''; return; }

            // Reusable 2-column metric cell for the terms grid
            function termCell(label, value, labelKey, valueKey) {
                var display = value || '—';
                return '<div class="vas_123_qrp-mcell">' +
                    '<p class="vas_123_qrp-m-label"' + msgKeyAttr(labelKey) + '>'    + esc(label)   + '</p>' +
                    '<p class="vas_123_qrp-m-value"' + msgKeyAttr(valueKey) + ' title="' + esc(display) + '">' + esc(display) + '</p>' +
                '</div>';
            }

            // terms has its own currencyISO; fall back to header currency
            var currCode    = t.currencyCode || t.currencyISO || h.currencyCode || h.currencyISO || '';
            var currDisplay = currCode ? (currCode + ' · ' + msg('VAS_123_DocumentCurrency')) : '';

            // Currency Rate Type — name of the conversion type (e.g. "Spot", "Corporate")
            var rateDisplay = t.currencyRateType || '';

            // PaymentRule and PriorityRule: server decodes list-reference labels; fall back to raw codes
            var paymentRule  = t.paymentRuleLabel  || t.paymentRule  || '';
            var priorityRule = t.priorityRuleLabel || t.priorityRule || '';

            // Date fields: prefer terms (self-contained), fall back to header
            var dateOrdered  = t.dateOrdered  || h.dateOrdered;
            var orderValidTo = t.orderValidTo || h.orderValidTo;

            container.innerHTML =
                '<div class="vas_123_qrp-sec-head">' +
                    '<h4 class="vas_123_qrp-sh-title" data-msgkey="VAS_123_PricingTerms">' + esc(msg('VAS_123_PricingTerms')) + '</h4>' +
                '</div>' +
                '<div class="vas_123_qrp-dcard">' +
                    '<div class="vas_123_qrp-mgrid">' +
                        termCell(msg('VAS_123_PriceList'),      t.priceListName   || '', 'VAS_123_PriceList') +
                        termCell(msg('VAS_123_Currency'),       currDisplay, 'VAS_123_Currency', currCode ? 'VAS_123_DocumentCurrency' : '') +
                        termCell(msg('VAS_123_CurrencyRateType'), rateDisplay, 'VAS_123_CurrencyRateType') +
                        termCell(msg('VAS_123_PaymentTerm'),    t.paymentTermName || '', 'VAS_123_PaymentTerm') +
                        termCell(msg('VAS_123_PaymentRule'),    paymentRule, 'VAS_123_PaymentRule') +
                        termCell(msg('VAS_123_ValidFrom'),      dateOrdered  ? fmtDate(dateOrdered)  : '', 'VAS_123_ValidFrom') +
                        termCell(msg('VAS_123_ValidUntil'),     orderValidTo ? fmtDate(orderValidTo) : '', 'VAS_123_ValidUntil') +
                        termCell(msg('Priority'),               priorityRule, 'Priority') +
                    '</div>' +
                '</div>';
        }

        // ── Section 3.2: Tasks ────────────────────────────────────────────────
        function renderTasks() {
            var container = document.getElementById('vas_123_tasks_' + widgetID);
            if (!container) return;

            if (state.tasksLoading) {
                container.innerHTML =
                    '<div class="vas_123_qrp-sec-head">' +
                        '<h4 class="vas_123_qrp-sh-title" data-msgkey="VAS_123_Tasks">' + SVG_CHECK + esc(msg('VAS_123_Tasks')) + '</h4>' +
                    '</div>' +
                    '<div class="vas_123_qrp-skel vas_123_qrp-skel--row"></div>';
                return;
            }

            var h = state.header;
            if (!h) { container.innerHTML = ''; return; }

            var allTasks = state.tasks || [];

            var upcoming = [];
            var previous = [];
            for (var i = 0; i < allTasks.length; i++) {
                var t = allTasks[i];
                var closed = !!(t.closed || t.Closed || (t.pct != null && toNum(t.pct) >= 100 && (t.closed || t.Closed)));
                t._closed = closed;
                if (closed) { previous.push(t); } else { upcoming.push(t); }
            }

            var listToShow = (state.taskTab === 'prev') ? previous : upcoming;

            // Clamp page to valid range whenever the list changes
            var TASK_PAGE_SIZE = 5;
            var taskTotalPages = Math.ceil(listToShow.length / TASK_PAGE_SIZE) || 1;
            if (state.tasksPage >= taskTotalPages) state.tasksPage = taskTotalPages - 1;
            if (state.tasksPage < 0)               state.tasksPage = 0;
            var taskPageStart = state.tasksPage * TASK_PAGE_SIZE;
            var taskPageEnd   = Math.min(taskPageStart + TASK_PAGE_SIZE, listToShow.length);
            var pageTaskList  = listToShow.slice(taskPageStart, taskPageEnd);

            var segHtml =
                '<span class="vas_123_qrp-seg">' +
                    '<button class="vas_123_qrp-seg-btn' + (state.taskTab === 'up'   ? ' vas_123_qrp-seg-btn--on' : '') + '" data-action="switchTaskTab" data-tab="up" data-msgkey="VAS_123_Upcoming">' +
                        esc(msg('VAS_123_Upcoming')) + ' · ' + upcoming.length +
                    '</button>' +
                    '<button class="vas_123_qrp-seg-btn' + (state.taskTab === 'prev' ? ' vas_123_qrp-seg-btn--on' : '') + '" data-action="switchTaskTab" data-tab="prev" data-msgkey="VIS_Previous">' +
                        esc(msg('VIS_Previous')) + ' · ' + previous.length +
                    '</button>' +
                '</span>';

            // New Task button is always available — tasks can be created regardless of doc status
            var newTaskBtnHtml =
                '<button class="vas_123_qrp-sh-action" data-action="newTask" data-msgkey="VAS_123_NewTask">' +
                    SVG_PLUS + esc(msg('VAS_123_NewTask')) +
                '</button>';

            var bodyHtml;
            if (!listToShow.length) {
                bodyHtml = state.taskTab === 'up'
                    ? '<p class="vas_123_qrp-emptyline" data-msgkey="VAS_123_TasksEmptyUp">' + esc(msg('VAS_123_TasksEmptyUp'))   + '</p>'
                    : '<p class="vas_123_qrp-emptyline" data-msgkey="VAS_123_TasksEmptyPrev">' + esc(msg('VAS_123_TasksEmptyPrev')) + '</p>';
            } else {
                var today = new Date(); today.setHours(0, 0, 0, 0);

                // Priority badge — colored dot + label, keyword-matched like VAS_105
                function priorityBadge(label, code) {
                    var text = label || code;
                    if (!text) return '';
                    var u = String(text).toUpperCase();
                    var bg, color, dot;
                    if (u.indexOf('URGENT') >= 0 || u.indexOf('CRITICAL') >= 0) {
                        bg = '#FEE2E2'; color = '#B91C1C'; dot = '#EF4444';
                    } else if (u.indexOf('HIGH') >= 0) {
                        bg = '#FEF3C7'; color = '#B45309'; dot = '#F59E0B';
                    } else if (u.indexOf('MED') >= 0) {
                        bg = '#EDE9FE'; color = '#6D28D9'; dot = '#7C3AED';
                    } else if (u.indexOf('MINOR') >= 0) {
                        bg = '#DCFCE7'; color = '#15803D'; dot = '#16A34A';
                    } else if (u.indexOf('LOW') >= 0) {
                        bg = '#CFFAFE'; color = '#0E7490'; dot = '#06B6D4';
                    } else {
                        bg = '#F1F5F9'; color = '#475569'; dot = '#94A3B8';
                    }
                    return '<span style="display:inline-flex;align-items:center;gap:0.3em;padding:0.2em 0.55em;border-radius:999px;font-size:0.75em;font-weight:600;background:' + bg + ';color:' + color + ';white-space:nowrap;">' +
                           '<span style="width:0.45em;height:0.45em;border-radius:50%;background:' + dot + ';flex-shrink:0;display:inline-block;"></span>' +
                           esc(text) + '</span>';
                }

                var rowsHtml = '';
                for (var ti = 0; ti < pageTaskList.length; ti++) {
                    var tk      = pageTaskList[ti];
                    var tkId    = tk.r_Request_ID || tk.R_Request_ID || 0;
                    var tkTitle = tk.title || tk.Title || '';
                    var tkDue   = tk.due   || tk.Due   || '';
                    var tkAssg  = tk.assigneeName || tk.AssigneeName || '';
                    var tkCl    = tk._closed;
                    // Closed tasks always show 100%; open tasks capped at 100 to guard against
                    // stale TaskStatus=100 rows where IsClosed was later reset to 'N'
                    var tkPct   = tkCl ? 100 : Math.min(toNum(tk.pct || tk.Pct), 100);
                    // Use server-resolved label; fall back to raw code only when label absent
                    var tkPriLabel = tk.priorityLabel || tk.PriorityLabel || '';
                    var tkPriCode  = tk.priorityCode  || tk.priority || tk.Priority || '';

                    var dueDate  = tkDue ? new Date(tkDue) : null;
                    dueDate && dueDate.setHours(0, 0, 0, 0);
                    var overdue  = !tkCl && dueDate && (dueDate < today);

                    rowsHtml +=
                        '<div class="vas_123_qrp-taskrow" data-action="openTask" data-task-id="' + esc(tkId) + '">' +
                            '<input type="checkbox" ' + (tkCl ? 'checked' : '') + ' data-action="toggleTask" data-task-id="' + esc(tkId) + '">' +
                            '<div class="vas_123_qrp-task-main">' +
                                '<p class="vas_123_qrp-task-title' + (tkCl ? ' vas_123_qrp-task-title--done' : '') + '" title="' + esc(tkTitle) + '">' + esc(tkTitle) + '</p>' +
                                '<p class="vas_123_qrp-task-meta">' +
                                    (tkDue ? '<span' + (overdue ? ' class="vas_123_qrp-task-overdue"' : '') + msgKeyAttr('VAS_123_Due', overdue ? 'VAS_123_Overdue' : '') + '>' +
                                        esc(msg('VAS_123_Due')) + ' ' + esc(fmtDate(tkDue)) + (overdue ? ' · ' + esc(msg('VAS_123_Overdue')) : '') +
                                    '</span>' : '') +
                                    (tkAssg ? '<span>' + esc(tkAssg) + '</span>' : '') +
                                    '<span>' + tkPct + '%</span>' +
                                '</p>' +
                            '</div>' +
                            priorityBadge(tkPriLabel, tkPriCode) +
                        '</div>';
                }

                // Task section pager (shown only when there is more than one page)
                var tasksPagerHtml = '';
                if (taskTotalPages > 1) {
                    var tPrevDisabled = state.tasksPage <= 0;
                    var tNextDisabled = state.tasksPage >= taskTotalPages - 1;
                    var chevL = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
                    var chevR = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
                    tasksPagerHtml =
                        '<div class="vas_123_qrp-secpager">' +
                            '<span class="vas_123_qrp-secpager__info" data-msgkey="VAS_040_Showing, of">' +
                                esc(msg('VAS_040_Showing')) + ' <b>' + (taskPageStart + 1) + ' &ndash; ' + taskPageEnd + '</b> ' + esc(msg('of')) + ' <b>' + listToShow.length + '</b>' +
                            '</span>' +
                            '<nav class="vas_123_qrp-secpager__nav" role="navigation">' +
                                '<button type="button" class="vas_123_qrp-secpager__btn" data-action="tasksPagePrev"' + (tPrevDisabled ? ' disabled' : '') + '>' + chevL + '</button>' +
                                '<span class="vas_123_qrp-secpager__page" data-msgkey="of"><b>' + (state.tasksPage + 1) + '</b>&nbsp;' + esc(msg('of')) + '&nbsp;' + taskTotalPages + '</span>' +
                                '<button type="button" class="vas_123_qrp-secpager__btn" data-action="tasksPageNext"' + (tNextDisabled ? ' disabled' : '') + '>' + chevR + '</button>' +
                            '</nav>' +
                        '</div>';
                }

                bodyHtml = rowsHtml + tasksPagerHtml;
            }

            container.innerHTML =
                '<div class="vas_123_qrp-sec-head">' +
                    '<h4 class="vas_123_qrp-sh-title" data-msgkey="VAS_123_Tasks">' + SVG_CHECK + esc(msg('VAS_123_Tasks')) + '</h4>' +
                    '<span class="vas_123_qrp-sh-right">' + segHtml + newTaskBtnHtml + '</span>' +
                '</div>' +
                bodyHtml;
        }

        // ── Section 3.3: Engagement timeline ─────────────────────────────────
        function renderEngagement() {
            var container = document.getElementById('vas_123_engagement_' + widgetID);
            if (!container) return;

            if (state.engagementLoading) {
                container.innerHTML =
                    '<div class="vas_123_qrp-sec-head">' +
                        '<h4 class="vas_123_qrp-sh-title" data-msgkey="VAS_123_Engagement">' + SVG_CHAT + esc(msg('VAS_123_Engagement')) + '</h4>' +
                    '</div>' +
                    '<div class="vas_123_qrp-skel vas_123_qrp-skel--block"></div>';
                return;
            }

            var h = state.header;
            if (!h) { container.innerHTML = ''; return; }

            var engData     = state.engagement || { counts: { total: 0 }, items: [] };
            var counts      = engData.counts || {};
            var items       = Array.isArray(engData.items) ? engData.items : [];

            // Pagination — 10 items per page
            var ENG_PAGE_SIZE   = 10;
            var engTotalPages   = Math.ceil(items.length / ENG_PAGE_SIZE) || 1;
            if (state.engagementPage >= engTotalPages) state.engagementPage = engTotalPages - 1;
            if (state.engagementPage < 0)              state.engagementPage = 0;
            var engPageStart    = state.engagementPage * ENG_PAGE_SIZE;
            var engPageEnd      = Math.min(engPageStart + ENG_PAGE_SIZE, items.length);
            var pageItems       = items.slice(engPageStart, engPageEnd);
            var engDocSt    = h.docStatus || '';
            var engEditable = (engDocSt === 'DR' || engDocSt === 'IP');

            // ── SVG icons (inline, no external dependency) ───────────────────
            var SVG_LIST      = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';
            var SVG_PHONE     = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 13a19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 3.77 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l.91-.91a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 17z"/></svg>';
            var SVG_CAL       = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>';
            var SVG_MAIL2     = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>';
            var SVG_NOTE2     = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>';
            var SVG_WA        = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
            var SVG_TRS       = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>';
            var SVG_REPLY2    = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>';

            var BADGE = {
                'NOTE':    { bg: '#FEF3C7', color: '#92400E', labelKey: 'Note'            },
                'MEETING': { bg: '#EDE9FE', color: '#5B21B6', labelKey: 'VAS_123_Meeting' },
                'EMAIL':   { bg: '#DBEAFE', color: '#1D4ED8', labelKey: 'EMail'           },
                'CALL':    { bg: '#D1FAE5', color: '#065F46', labelKey: 'VAS_123_Call'    },
                'CHAT':    { bg: '#D1FAE5', color: '#065F46', labelKey: 'VAS_123_Chat'    }
            };
            var DOT_COLOR = {
                'NOTE': '#F59E0B', 'MEETING': '#7C3AED', 'EMAIL': '#2563EB', 'CALL': '#059669', 'CHAT': '#059669'
            };
            var TYPE_SVG = {
                'NOTE': SVG_NOTE2, 'MEETING': SVG_CAL, 'EMAIL': SVG_MAIL2, 'CALL': SVG_PHONE, 'CHAT': SVG_WA
            };

            // ── Stat cards strip ─────────────────────────────────────────────
            var inCnt = 0, outCnt = 0;
            for (var ei = 0; ei < items.length; ei++) {
                if (items[ei].touchType === 'EMAIL') {
                    if (items[ei].direction === 'in') inCnt++; else outCnt++;
                }
            }
            var emailSub = inCnt + ' in · ' + outCnt + ' out';

            var totalMeetingMins = counts.totalMeetingMins || 0;
            var meetingAttendees = counts.meetingAttendees  || 0;
            var totalCallMins    = counts.totalCallMins     || 0;
            var connectedCalls   = counts.connectedCalls    || 0;

            var mtgParts = [];
            if (totalMeetingMins > 0) mtgParts.push(totalMeetingMins + 'm');
            if (meetingAttendees > 0) mtgParts.push(meetingAttendees + ' ' + msg('VAS_123_Attended'));
            var mtgSub = mtgParts.length ? mtgParts.join(' · ') : msg('Transcript');

            var callParts = [];
            if (totalCallMins  > 0) callParts.push(totalCallMins  + 'm');
            if (connectedCalls > 0) callParts.push(connectedCalls + ' ' + msg('VAS_123_Connected'));
            var callSub = callParts.length ? callParts.join(' · ') : msg('VAS_123_Connected');

            function statCard(svgIcon, count, labelKey, sub, action, subKey) {
                var cls   = 'vas_123_qrp-eng-statcard' + (action ? ' vas_123_qrp-eng-statcard--clickable' : '');
                var attrs = action ? ' data-action="' + action + '"' : '';
                return '<div class="' + cls + '"' + attrs + '>' +
                    '<div class="vas_123_qrp-eng-statcard-icon">' + svgIcon + '</div>' +
                    '<div class="vas_123_qrp-eng-statcard-count">' + count + '</div>' +
                    '<div class="vas_123_qrp-eng-statcard-label"' + msgKeyAttr(labelKey) + '>' + esc(msg(labelKey)) + '</div>' +
                    '<div class="vas_123_qrp-eng-statcard-sub"' + msgKeyAttr(subKey) + '>' + esc(sub) + '</div>' +
                    '</div>';
            }

            var mtgSubKey  = meetingAttendees > 0 ? 'VAS_123_Attended' : (mtgParts.length ? '' : 'Transcript');
            var callSubKey = (connectedCalls > 0 || !callParts.length) ? 'VAS_123_Connected' : '';

            var statHtml = '<div class="vas_123_qrp-eng-statstrip">';
            statHtml += statCard(SVG_LIST,  counts.total    || 0, 'VAS_123_AllTouches', msg('VAS_123_Last30Days'), '', 'VAS_123_Last30Days');
            statHtml += statCard(SVG_PHONE, counts.calls    || 0, 'VAS_123_Calls',      callSub, '', callSubKey);
            statHtml += statCard(SVG_CAL,   counts.meetings || 0, 'VAS_123_Meetings',   mtgSub, '', mtgSubKey);
            statHtml += statCard(SVG_MAIL2, counts.emails   || 0, 'VAS_123_Emails',     emailSub);
            statHtml += statCard(SVG_WA,    counts.chat     || 0, 'VAS_123_WhatsApp',   msg('VAS_123_WhatsApp'), 'openChat', 'VAS_123_WhatsApp');
            statHtml += '</div>';

            // ── Timeline ─────────────────────────────────────────────────────
            var tlHtml = '';
            if (!items.length) {
                tlHtml = '<p class="vas_123_qrp-emptyline" data-msgkey="VAS_123_EngagementEmpty">' + esc(msg('VAS_123_EngagementEmpty')) + '</p>';
            } else {
                tlHtml = '<div class="vas_123_qrp-tl">';
                for (var ii = 0; ii < pageItems.length; ii++) {
                    var item     = pageItems[ii];
                    var bCfg     = BADGE[item.touchType]    || BADGE['NOTE'];
                    var dotClr   = DOT_COLOR[item.touchType] || '#94A3B8';
                    var typeIcon = TYPE_SVG[item.touchType]  || SVG_NOTE2;
                    var isLast   = (ii === pageItems.length - 1);

                    var titleText = item.title || '';
                    var titleKeys = '';
                    if (item.touchType === 'NOTE') titleKeys = item.title ? '' : 'Notes';
                    else if (item.touchType === 'EMAIL') titleKeys = item.who ? (item.direction === 'in' ? 'From' : 'To') : '';
                    else if (item.touchType === 'CHAT') titleKeys = msgKeys('VAS_123_WhatsApp', item.who ? 'VAS_123_With' : '');
                    if (item.touchType === 'NOTE') {
                        titleText = (item.title || msg('Notes')) + (item.who ? ' · ' + item.who : '');
                    } else if (item.touchType === 'EMAIL') {
                        // Outgoing: mail was sent TO the contact; Incoming: mail came FROM the contact.
                        // item.who is now the contact-facing address (MailAddress or MailAddressFrom).
                        var emailPrefix = item.direction === 'in' ? msg('From') : msg('To');
                        titleText = (item.title || '') + (item.who ? ' · ' + emailPrefix + ' ' + item.who : '');
                    } else if (item.touchType === 'CHAT') {
                        titleText = msg('VAS_123_WhatsApp') + (item.who ? ' · ' + msg('VAS_123_With') + ' ' + item.who : '');
                    } else if (item.touchType === 'MEETING') {
                        var durStr = '';
                        if (item.durationMins > 0) {
                            var dh = Math.floor(item.durationMins / 60), dm = item.durationMins % 60;
                            durStr = dh > 0 ? (dh + 'h' + (dm > 0 ? ' ' + dm + 'm' : '')) : (dm + 'm');
                        }
                        titleText = (item.title || '')
                            + (item.location    ? ' · ' + item.location : '')
                            + (durStr           ? ' · ' + durStr        : '');
                    }

                    var dirBadge = '';
                    if (item.direction === 'in')  dirBadge = '<span class="vas_123_qrp-eng-dir-in" data-msgkey="VAS_123_Incoming">'  + esc(msg('VAS_123_Incoming')) + '</span>';
                    if (item.direction === 'out') dirBadge = '<span class="vas_123_qrp-eng-dir-out" data-msgkey="VAS_123_Outgoing">' + esc(msg('VAS_123_Outgoing')) + '</span>';

                    var metaHtml2 = '';
                    if (item.touchType === 'MEETING') {
                        if (item.hasTranscript) metaHtml2 = '<span class="vas_123_qrp-eng-meta-badge" data-msgkey="Transcript">' + SVG_TRS + ' ' + esc(msg('Transcript')) + '</span>';
                    } else if (item.touchType === 'EMAIL') {
                        var emParts2 = [];
                        if (item.who) emParts2.push(esc(item.who));
                        if (item.direction === 'in')  emParts2.push('<span class="vas_123_qrp-eng-meta-badge" data-msgkey="VAS_123_ReplyReceived">' + SVG_REPLY2 + ' ' + esc(msg('VAS_123_ReplyReceived')) + '</span>');
                        if (item.direction === 'out') emParts2.push('<span class="vas_123_qrp-eng-meta-badge" data-msgkey="Sent">' + SVG_SEND  + ' ' + esc(msg('Sent')) + '</span>');
                        metaHtml2 = emParts2.join('&nbsp;&nbsp;');
                    } else if (item.touchType === 'CALL' || item.touchType === 'CHAT') {
                        metaHtml2 = item.who ? esc(item.who) : '';
                    }

                    var meetingId2 = (item.touchType === 'MEETING') ? (item.meetingId || 0) : 0;
                    var noteId2    = (item.touchType === 'NOTE')    ? (item.noteId    || 0) : 0;
                    var emailId2   = (item.touchType === 'EMAIL')   ? (item.emailId   || 0) : 0;
                    var topicId2   = (item.touchType === 'CHAT')    ? (item.topicId   || 0) : 0;
                    var isClickable = meetingId2 > 0 || noteId2 > 0 || emailId2 > 0 || topicId2 > 0;
                    var cardCls   = 'vas_123_qrp-tl-card' + (isClickable ? ' vas_123_qrp-tl-card--clickable' : '');
                    var cardAttr  = meetingId2 > 0 ? ' data-meeting-id="' + meetingId2 + '"'
                                  : noteId2    > 0 ? ' data-note-id="'    + noteId2    + '"'
                                  : emailId2   > 0 ? ' data-email-id="'   + emailId2   + '"'
                                  : topicId2   > 0 ? ' data-chat-topic-id="' + topicId2 + '"'
                                  : '';

                    tlHtml +=
                        '<div class="vas_123_qrp-tl-entry">' +
                            '<div class="vas_123_qrp-tl-rail">' +
                                '<span class="vas_123_qrp-tl-dot" style="background:' + dotClr + '"></span>' +
                                (isLast ? '' : '<span class="vas_123_qrp-tl-trail"></span>') +
                            '</div>' +
                            '<div class="' + cardCls + '"' + cardAttr + '>' +
                                '<div class="vas_123_qrp-tl-top">' +
                                    '<span class="vas_123_qrp-eng-badge" style="background:' + bCfg.bg + ';color:' + bCfg.color + ';">' +
                                        '<span style="display:inline-flex;align-items:center;gap:.2em;vertical-align:middle;"' + msgKeyAttr(bCfg.labelKey) + '>' + typeIcon + ' ' + esc(msg(bCfg.labelKey)) + '</span>' +
                                    '</span>' +
                                    dirBadge +
                                    '<span class="vas_123_qrp-eng-ts">' + esc(fmtEngTs(item.whenTs || '')) + '</span>' +
                                '</div>' +
                                '<div class="vas_123_qrp-tl-title"' + msgKeyAttr(titleKeys) + '>' + esc(titleText) + '</div>' +
                                (item.preview ? '<p class="vas_123_qrp-tl-body">' + (item.touchType === 'CHAT' ? '&ldquo;' + esc(item.preview) + '&rdquo;' : esc(item.preview)) + '</p>' : '') +
                                (metaHtml2 ? '<p class="vas_123_qrp-tl-meta">' + metaHtml2 + '</p>' : '') +
                            '</div>' +
                        '</div>';
                }
                tlHtml += '</div>';

                // Engagement pager — shown only when there are more than 10 items
                if (engTotalPages > 1) {
                    var ePrevDisabled = state.engagementPage <= 0;
                    var eNextDisabled = state.engagementPage >= engTotalPages - 1;
                    var eChevL = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
                    var eChevR = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>';
                    tlHtml +=
                        '<div class="vas_123_qrp-secpager">' +
                            '<span class="vas_123_qrp-secpager__info" data-msgkey="VAS_040_Showing, of">' +
                                esc(msg('VAS_040_Showing')) + ' <b>' + (engPageStart + 1) + ' &ndash; ' + engPageEnd + '</b> ' + esc(msg('of')) + ' <b>' + items.length + '</b>' +
                            '</span>' +
                            '<nav class="vas_123_qrp-secpager__nav" role="navigation">' +
                                '<button type="button" class="vas_123_qrp-secpager__btn" data-action="engPagePrev"' + (ePrevDisabled ? ' disabled' : '') + '>' + eChevL + '</button>' +
                                '<span class="vas_123_qrp-secpager__page" data-msgkey="of"><b>' + (state.engagementPage + 1) + '</b>&nbsp;' + esc(msg('of')) + '&nbsp;' + engTotalPages + '</span>' +
                                '<button type="button" class="vas_123_qrp-secpager__btn" data-action="engPageNext"' + (eNextDisabled ? ' disabled' : '') + '>' + eChevR + '</button>' +
                            '</nav>' +
                        '</div>';
                }
            }

            // Note composer — always visible at the bottom of the engagement section
            var composerHtml =
                '<div class="vas_123_qrp-composer" style="margin-top:.75em">' +
                    '<textarea id="vas_123_noteBox_' + widgetID + '"' +
                        ' data-msgkey="VAS_123_NotePlaceholder" placeholder="' + esc(msg('VAS_123_NotePlaceholder')) + '"></textarea>' +
                    '<div class="vas_123_qrp-cmp-foot">' +
                        '<button class="vas_123_qrp-btn vas_123_qrp-btn--primary" data-action="postNote" data-msgkey="Send">' +
                            SVG_SEND + ' ' + esc(msg('Send')) +
                        '</button>' +
                    '</div>' +
                '</div>';

            var SVG_CLOCK_ENG = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';

            container.innerHTML =
                '<div class="vas_123_qrp-sec-head" style="border-bottom:none;margin-bottom:0.75em;">' +
                    '<h4 class="vas_123_qrp-sh-title" data-msgkey="VAS_123_Engagement" style="gap:0.625em;">' +
                        '<span class="vas_123_qrp-eng-icon-badge">' + SVG_CLOCK_ENG + '</span>' +
                        esc(msg('VAS_123_Engagement')) +
                    '</h4>' +
                    '<span class="vas_123_qrp-sh-right"><span class="vas_123_qrp-sh-sum" data-msgkey="VAS_123_Touches">' + (counts.total || 0) + ' ' + esc(msg('VAS_123_Touches')) + '</span></span>' +
                '</div>' +
                statHtml +
                tlHtml +
                composerHtml;
        }

        // ── Action: Open line detail modal (D1) ───────────────────────────────
        // VAI154: deletedLine = history row of a deleted line; its popup is for viewing only
        function openLineDetail(lineId, deletedLine) {
            var lines = deletedLine ? [] : (state.lines || []);
            var line  = deletedLine || null;
            for (var i = 0; i < lines.length; i++) {
                var lid = lines[i].c_OrderLine_ID || lines[i].C_OrderLine_ID || 0;
                if (String(lid) === String(lineId)) { line = lines[i]; break; }
            }
            if (!line) return;

            var h    = state.header || {};
            var sym  = h.currencySymbol || '';
            var prec = (h.currencyPrecision != null) ? parseInt(h.currencyPrecision, 10) : 2;

            var qty       = toNum(line.qtyEntered   || line.QtyEntered);
            var uom       = line.uOMName             || line.UOMName   || '';
            var price     = toNum(line.priceEntered  || line.PriceEntered || line.priceActual || line.PriceActual);
            var disc      = toNum(line.discount      || line.Discount);
            var amt       = toNum(line.lineNetAmt    || line.LineNetAmt);
            var product   = line.productName   || line.ProductName   || '';
            var attrDesc  = $.trim(line.attributeDesc || line.AttributeDesc || '');
            if (attrDesc === '--') attrDesc = '';
            var lineDesc  = line.description   || line.Description   || '';
            if (!product) product = lineDesc;
            var sku       = line.productValue        || line.ProductValue || '';
            var isService       = !!(line.isService        || line.IsService);
            var productTypeName = line.productTypeName      || line.ProductTypeName || '';
            var lId             = line.c_OrderLine_ID      || line.C_OrderLine_ID || 0;
            var chargeId        = parseInt(line.c_Charge_ID  || line.C_Charge_ID  || 0, 10);

            // For charge lines productTypeName is empty — show "Charge" label instead
            var typeDisplay = (chargeId > 0) ? msg('VAS_123_TypeCharge') : productTypeName;

            var priceDisplay = fmtCurrency(price, sym, prec) + (disc > 0 ? ' · −' + fmtPct(disc) : '');

            var bodyHtml =
                '<div class="vas_123_qrp-mgrid">' +
                    // Attribute — full-width row, shown only when the line has an ASI
                    (attrDesc
                        ? '<div class="vas_123_qrp-mcell" style="grid-column:1/-1">' +
                              '<p class="vas_123_qrp-m-label" data-msgkey="VAS_123_Attribute">' + esc(msg('VAS_123_Attribute')) + '</p>' +
                              '<p class="vas_123_qrp-m-value">' + esc(attrDesc)                 + '</p>' +
                          '</div>'
                        : '') +
                    // Line description — full-width row, shown only when it differs from the product name
                    (lineDesc && lineDesc !== product
                        ? '<div class="vas_123_qrp-mcell" style="grid-column:1/-1">' +
                              '<p class="vas_123_qrp-m-label" data-msgkey="VAS_123_LineDesc">' + esc(msg('VAS_123_LineDesc'))  + '</p>' +
                              '<p class="vas_123_qrp-m-value" style="white-space:normal;word-break:break-word">' + esc(lineDesc) + '</p>' +
                          '</div>'
                        : '') +
                    '<div class="vas_123_qrp-mcell">' +
                        '<p class="vas_123_qrp-m-label" data-msgkey="VAS_123_Quantity">' + esc(msg('VAS_123_Quantity'))   + '</p>' +
                        '<p class="vas_123_qrp-m-value">' + esc(qty + (uom ? ' ' + uom : '')) + '</p>' +
                    '</div>' +
                    '<div class="vas_123_qrp-mcell">' +
                        '<p class="vas_123_qrp-m-label" data-msgkey="VAS_123_UnitPrice">' + esc(msg('VAS_123_UnitPrice'))  + '</p>' +
                        '<p class="vas_123_qrp-m-value">' + esc(priceDisplay)               + '</p>' +
                    '</div>' +
                    '<div class="vas_123_qrp-mcell">' +
                        '<p class="vas_123_qrp-m-label" data-msgkey="VAS_123_LineAmount">' + esc(msg('VAS_123_LineAmount'))  + '</p>' +
                        '<p class="vas_123_qrp-m-value">' + esc(fmtCurrency(amt, sym, prec)) + '</p>' +
                    '</div>' +
                    // a deleted line has no product type; it shows when it was last recorded instead
                    '<div class="vas_123_qrp-mcell">' +
                        '<p class="vas_123_qrp-m-label"' + msgKeyAttr(deletedLine ? 'VAS_123_HistChangedOn' : 'Type') + '>' + esc(deletedLine ? msg('VAS_123_HistChangedOn') : msg('Type')) + '</p>' +
                        '<p class="vas_123_qrp-m-value"' + msgKeyAttr(!deletedLine && chargeId > 0 ? 'VAS_123_TypeCharge' : '') + '>' + esc(deletedLine ? fmtEngTs(line.changedOn) : typeDisplay) + '</p>' +
                    '</div>' +
                '</div>';

            // "Open Record" opens this line in the quotation window's Line tab
            var openRecordBtn = (!deletedLine && +lId > 0)
                ? '<button class="vas_123_qrp-btn vas_123_qrp-btn--primary"' +
                      ' data-action="openRecordFromLine" data-msgkey="VAS_123_OpenRecord"' +
                      ' data-line-id="' + (+lId) + '">' +
                      SVG_LINK + ' ' + esc(msg('VAS_123_OpenRecord')) +
                  '</button>'
                : '';

            var footHtml =
                openRecordBtn +
                '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" data-action="closeModal" data-msgkey="VIS_Close">' +
                    esc(msg('VIS_Close')) +
                '</button>';

            showModal(
                product,
                (sku ? sku + ' · ' : '') + msg('VAS_123_LineDetail') + (deletedLine ? ' · ' + msg('Deleted') : ''),
                bodyHtml,
                footHtml,
                false,
                '',
                msgKeys('VAS_123_LineDetail', deletedLine ? 'Deleted' : '')
            );
        }

        // ── Action: Open link-opportunity modal (D2) ──────────────────────────
        function openLinkOpportunity() {
            var h = state.header;
            if (!h) return;
            var bpId   = h.c_BPartner_ID  || h.C_BPartner_ID  || 0;
            var bpName = h.bPartnerName   || h.BPartnerName   || h.customerName || '';
            var sym    = h.currencySymbol  || '';
            var prec   = (h.currencyPrecision != null) ? parseInt(h.currencyPrecision, 10) : 2;

            // Open modal immediately with a loading body; opportunities load asynchronously
            showModal(
                msg('VAS_123_LinkOpportunity'),
                msg('VAS_123_OpenOpportunitiesFor') + ' ' + bpName,
                '<p class="vas_123_qrp-emptyline" data-msgkey="VAS_123_LoadingOpportunities">' + esc(msg('VAS_123_LoadingOpportunities')) + '</p>',
                '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" data-action="closeModal" data-msgkey="VAS_Cancel">' + esc(msg('VAS_Cancel')) + '</button>',
                false,
                'VAS_123_LinkOpportunity',
                'VAS_123_OpenOpportunitiesFor'
            );

            postJSON('GetOpenOpportunities', { C_BPartner_ID: bpId }, function (err, data) {
                var bEl = document.getElementById('vas_123_mbody_' + widgetID);
                if (!bEl) return;

                var opps = (!err && Array.isArray(data)) ? data : [];
                if (!opps.length) {
                    bEl.innerHTML = '<p class="vas_123_qrp-emptyline" data-msgkey="VAS_123_NoOpenOpportunities">' + esc(msg('VAS_123_NoOpenOpportunities')) + '</p>';
                    return;
                }

                var rows = '';
                for (var i = 0; i < opps.length; i++) {
                    var o     = opps[i];
                    var oId        = o.vAS_Opportunity_ID || o.VAS_Opportunity_ID || 0;
                    var oName      = o.opportunityName    || o.OpportunityName    || '';
                    var stage      = o.stage              || o.Stage              || '';
                    var oStageName = o.stageName          || o.StageName          || stage;
                    var oAmt       = (o.amount != null)   ? o.amount : ((o.Amount != null) ? o.Amount : null);
                    var meta       = oStageName + (oAmt != null ? ' · ' + fmtCurrency(oAmt, sym, prec) : '');

                    rows +=
                        '<div class="vas_123_qrp-crow">' +
                            '<div class="vas_123_qrp-cl-left">' +
                                '<span class="vas_123_qrp-cl-primary">' + esc(oName) + '</span>' +
                                '<span class="vas_123_qrp-cl-meta">'    + esc(meta)  + '</span>' +
                            '</div>' +
                            '<div class="vas_123_qrp-cl-right">' +
                                '<button class="vas_123_qrp-btn vas_123_qrp-btn--secondary" data-action="executeLinkOpportunity" data-msgkey="VAS_123_Link" data-opportunity-id="' + esc(oId) + '">' +
                                    esc(msg('VAS_123_Link')) +
                                '</button>' +
                            '</div>' +
                        '</div>';
                }
                bEl.innerHTML = '<div class="vas_123_qrp-clist">' + rows + '</div>';
            });
        }

        // ── Action: Send Quotation — record-linked VIS.Email compose window ─────
        function openSendQuotation() {
            if (!window.VIS || typeof VIS.Email !== 'function' || typeof VIS.CFrame !== 'function') return;
            var h        = state.header;
            var tableId  = $self.table_ID || 0;
            var recordId = currentOrderId || 0;
            var toAddr   = (h && h.contactEmail) ? h.contactEmail : '';
            var bpId     = (h && h.c_BPartner_ID) ? h.c_BPartner_ID : 0;
            var docNo    = (h && h.documentNo) ? h.documentNo : '';
            var subject  = docNo ? (msg('VAS_123_SalesQuotation') + ': ' + docNo) : '';
            // Pass currentOrderId (not bpId) as the record ID so the email is scoped to
            // this Sales Quotation — using bpId here caused the composer to open in
            // Contacts context because the bpId/C_Order table pair mismatched.
            var email    = new VIS.Email(toAddr, null, null, currentOrderId, true, true, tableId, null, subject, null);
            var c        = new VIS.CFrame();
            c.setName(msg('EMail'));
            c.setTitle(msg('EMail'));
            c.hideHeader(true);
            c.setContent(email);
            c.show();
            email.initializeComponent();
            // VIS.Email hard-codes "Contacts" in the window title — patch it to show
            // the Sales Quotation context so users know which record the email links to.
            email.getRoot().find('.vis-awindow-header p').first()
                .text(VIS.Msg.getMsg('EMail') + ' (' + msg('VAS_123_SalesQuotation') + ')')
                .attr('data-msgkey', 'EMail, VAS_123_SalesQuotation');
        }

        // ── Part 3 modal actions ──────────────────────────────────────────────

        // ── Assignee typeahead helpers (scoped to the task modal) ─────────────
        function renderAssgChips() {
            var chipsEl = document.getElementById('vas_123_assgChips_' + widgetID);
            if (!chipsEl) return;
            if (!_taskAssg.length) {
                chipsEl.innerHTML = '<span class="vas_123_qrp-sugempty" data-msgkey="VAS_123_NoAssigneeYet" style="padding:0">' + esc(msg('VAS_123_NoAssigneeYet')) + '</span>';
                return;
            }
            var html = '';
            for (var i = 0; i < _taskAssg.length; i++) {
                var u = _taskAssg[i];
                html +=
                    '<span class="vas_123_qrp-achip">' + esc(u.name) +
                        '<button type="button" data-msgkey="VAS_123_Remove" title="' + esc(msg('VAS_123_Remove')) + '"' +
                            ' data-action="removeAssg" data-user-id="' + esc(u.id) + '">' +
                            SVG_X +
                        '</button>' +
                    '</span>';
            }
            chipsEl.innerHTML = html;
        }

        function filterAssgSuggest(q) {
            var sugEl = document.getElementById('vas_123_assgSuggest_' + widgetID);
            if (!sugEl) return;
            var query = (q || '').trim();
            if (!query) { sugEl.classList.remove('vas_123_qrp-suggest--open'); sugEl.innerHTML = ''; return; }

            // Build exclusion list from current chip array
            var excludeIds = _taskAssg.map(function (u) { return u.id; }).join(',') || '0';

            postJSON('GetUserSuggest', { Query: query, ExcludeIds: excludeIds }, function (err, data) {
                var sugEl2 = document.getElementById('vas_123_assgSuggest_' + widgetID);
                if (!sugEl2) return;
                var hits = (!err && Array.isArray(data)) ? data : [];
                if (!hits.length) {
                    sugEl2.innerHTML = '<div class="vas_123_qrp-sugempty" data-msgkey="VAS_123_NoMatchingUser">' + esc(msg('VAS_123_NoMatchingUser')) + '</div>';
                } else {
                    var html = '';
                    for (var i = 0; i < hits.length; i++) {
                        var u = hits[i];
                        var uId   = u.aD_User_ID || u.AD_User_ID || 0;
                        var uName = u.name  || u.Name  || '';
                        var uMail = u.email || u.Email || '';
                        html +=
                            '<div class="vas_123_qrp-sugrow" data-action="addAssg"' +
                                ' data-user-id="' + esc(uId) + '" data-user-name="' + esc(uName) + '">' +
                                '<span class="vas_123_qrp-contact-avatar" style="font-size:.6875em">' + esc(initials(uName)) + '</span>' +
                                '<span class="vas_123_qrp-sg-main">' +
                                    '<span class="vas_123_qrp-sg-name">' + esc(uName) + '</span>' +
                                    '<span class="vas_123_qrp-sg-mail">' + esc(uMail)  + '</span>' +
                                '</span>' +
                            '</div>';
                    }
                    sugEl2.innerHTML = html;
                }
                sugEl2.classList.add('vas_123_qrp-suggest--open');
            });
        }

        // ── Modal F1: Task form (create / edit) ───────────────────────────────
        function openTaskForm(taskId) {
            var tasks    = state.tasks || [];
            var existing = null;
            if (taskId) {
                for (var i = 0; i < tasks.length; i++) {
                    var tid = tasks[i].r_Request_ID || tasks[i].R_Request_ID || 0;
                    if (String(tid) === String(taskId)) { existing = tasks[i]; break; }
                }
            }
            var t = existing || { title: '', due: '', pct: 0, priority: '5', closed: false, assigneeName: '' };

            // Pre-populate assignee chips from existing task's assignee name
            _taskAssg = [];
            if (t.assigneeName && t.assigneeName !== '') {
                // Single-assignee model from R_Request — pre-fill chip with display name only
                _taskAssg = [{ id: t.salesRep_ID || t.SalesRep_ID || 0, name: t.assigneeName }];
            }

            var isClosed = !!(t.closed || t._closed);

            var closeBtnHtml = '';
            if (taskId) {
                if (isClosed) {
                    closeBtnHtml =
                        '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" style="margin-right:auto"' +
                            ' data-action="closeReopenTask" data-task-id="' + esc(taskId) + '" data-reopen="Y" data-msgkey="VAS_123_ReopenTask">' +
                            esc(msg('VAS_123_ReopenTask')) +
                        '</button>';
                } else {
                    closeBtnHtml =
                        '<button class="vas_123_qrp-btn vas_123_qrp-btn--secondary" style="margin-right:auto"' +
                            ' data-action="closeReopenTask" data-task-id="' + esc(taskId) + '" data-reopen="N" data-msgkey="VAS_123_CloseTask">' +
                            SVG_CHECK + ' ' + esc(msg('VAS_123_CloseTask')) +
                        '</button>';
                }
            }

            var PRIORITY_OPTIONS = [
                { val: 'U', label: msg('VAS_123_PriorityUrgent'), key: 'VAS_123_PriorityUrgent' },
                { val: '3', label: msg('VAS_123_PriorityHigh'),   key: 'VAS_123_PriorityHigh' },
                { val: '5', label: msg('VAS_123_PriorityMedium'), key: 'VAS_123_PriorityMedium' },
                { val: '7', label: msg('VAS_123_PriorityLow'),    key: 'VAS_123_PriorityLow' }
            ];
            var priPickHtml = '<div class="vas_123_qrp-chiprow">';
            for (var pi = 0; pi < PRIORITY_OPTIONS.length; pi++) {
                var opt = PRIORITY_OPTIONS[pi];
                priPickHtml +=
                    '<button class="vas_123_qrp-pick' + (t.priority === opt.val ? ' vas_123_qrp-pick--on' : '') + '"' +
                        ' type="button"' + msgKeyAttr(opt.key) + ' data-action="pickPriority" data-priority="' + esc(opt.val) + '">' +
                        esc(opt.label) +
                    '</button>';
            }
            priPickHtml += '</div>';

            var bodyHtml =
                '<div class="vas_123_qrp-fieldrow">' +
                    '<div class="vas_123_qrp-field vas_123_qrp-field--full">' +
                        '<label data-msgkey="VAS_123_TaskLabel">' + esc(msg('VAS_123_TaskLabel')) + '</label>' +
                        '<input type="text" id="vas_123_taskTitle_' + widgetID + '" value="' + esc(t.title || '') + '" data-msgkey="VAS_123_TaskPlaceholder" placeholder="' + esc(msg('VAS_123_TaskPlaceholder')) + '">' +
                    '</div>' +
                    '<div class="vas_123_qrp-field">' +
                        '<label data-msgkey="DueDate">' + esc(msg('DueDate')) + '</label>' +
                        '<input type="date" id="vas_123_taskDue_' + widgetID + '" value="' + esc((t.due || '').substring(0, 10)) + '">' +
                    '</div>' +
                    '<div class="vas_123_qrp-field">' +
                        '<label data-msgkey="VAS_123_CompletionPct">' + esc(msg('VAS_123_CompletionPct')) + '</label>' +
                        '<input type="text" id="vas_123_taskPct_' + widgetID + '" value="' + esc(t.pct != null ? String(t.pct) : '0') + '">' +
                    '</div>' +
                    '<div class="vas_123_qrp-field vas_123_qrp-field--full">' +
                        '<label data-msgkey="VAS_123_Assignees">' + esc(msg('VAS_123_Assignees')) + '</label>' +
                        '<div class="vas_123_qrp-assg-box">' +
                            '<div class="vas_123_qrp-assg-chips" id="vas_123_assgChips_' + widgetID + '"></div>' +
                            '<input type="text" id="vas_123_assgInput_' + widgetID + '"' +
                                ' data-msgkey="VAS_123_AssigneePlaceholder" placeholder="' + esc(msg('VAS_123_AssigneePlaceholder')) + '"' +
                                ' autocomplete="off">' +
                            '<div class="vas_123_qrp-suggest" id="vas_123_assgSuggest_' + widgetID + '"></div>' +
                        '</div>' +
                    '</div>' +
                    '<div class="vas_123_qrp-field vas_123_qrp-field--full">' +
                        '<label data-msgkey="Priority">' + esc(msg('Priority')) + '</label>' +
                        priPickHtml +
                    '</div>' +
                '</div>';

            var footHtml =
                closeBtnHtml +
                '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" data-action="closeModal" data-msgkey="VAS_Cancel">' +
                    esc(msg('VAS_Cancel')) +
                '</button>' +
                '<button class="vas_123_qrp-btn vas_123_qrp-btn--primary" data-action="saveTask"' +
                    ' data-task-id="' + esc(taskId || 0) + '" data-msgkey="VAS_123_SaveTask">' +
                    esc(msg('VAS_123_SaveTask')) +
                '</button>';

            showModal(
                taskId ? msg('VAS_123_EditTask') : msg('VAS_123_NewTask'),
                esc(state.header ? (state.header.documentNo || '') : ''),
                bodyHtml,
                footHtml,
                false,
                taskId ? 'VAS_123_EditTask' : 'VAS_123_NewTask'
            );

            // Render assignee chips and wire up the input after the modal DOM is ready
            renderAssgChips();

            var inputEl = document.getElementById('vas_123_assgInput_' + widgetID);
            if (inputEl) {
                inputEl.addEventListener('input', function () { filterAssgSuggest(this.value); });
                inputEl.addEventListener('focus', function () { if (this.value) { filterAssgSuggest(this.value); } });
            }
        }

        // ── Engagement detail modals ──────────────────────────────────────────

        function openNoteDetailModal(noteId) {
            var SVG_NOTE2 = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/></svg>';
            showModal(msg('VAS_123_TouchPoint'), '', '<div class="vas_123_qrp-emptyline" data-msgkey="VAS_123_Loading">' + esc(msg('VAS_123_Loading')) + '</div>', '', false, 'VAS_123_TouchPoint');
            postJSON('GetNoteDetail', { noteId: noteId }, function (err, data) {
                var bodyEl = document.getElementById('vas_123_mbody_' + widgetID);
                var footEl = document.getElementById('vas_123_mfoot_' + widgetID);
                if (err || !data || !data.id) {
                    if (bodyEl) bodyEl.innerHTML = '<div class="vas_123_qrp-emptyline" data-msgkey="VIS_NoData">' + esc(msg('VIS_NoData')) + '</div>';
                    if (footEl) footEl.innerHTML = '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" id="' + widgetID + '_ndClose" data-msgkey="VIS_Close">' + esc(msg('VIS_Close')) + '</button>';
                    $root.find('#' + widgetID + '_ndClose').on('click', function (e) { e.stopPropagation(); e.stopImmediatePropagation(); closeModal(); });
                    return;
                }
                document.getElementById('vas_123_mmeta_' + widgetID).textContent = data.whenTs ? fmtEngTs(data.whenTs) : '';
                var bodyHtml = [
                    '<div style="margin-bottom:0.75em;">',
                    '  <span class="vas_123_qrp-eng-badge" style="background:#FEF3C7;color:#92400E;">',
                    '    <span style="display:inline-flex;align-items:center;gap:0.2em;vertical-align:middle;" data-msgkey="Note">', SVG_NOTE2, ' ', esc(msg('Note')), '</span>',
                    '  </span>',
                    '</div>',
                    data.title ? '<div style="font-size:1em;font-weight:700;color:var(--qrp-ink);margin-bottom:0.5em;">' + esc(data.title) + '</div>' : '',
                    '<table style="width:100%;border-collapse:collapse;font-size:0.875em;margin-bottom:0.75em;">',
                    '  <tr>',
                    '    <td style="color:var(--qrp-muted);padding:0.25em 0.5em 0.25em 0;" data-msgkey="VAS_123_When">' + esc(msg('VAS_123_When')) + '</td>',
                    '    <td style="color:var(--qrp-ink);">' + esc(fmtEngTs(data.whenTs || '')) + '</td>',
                    data.who ? '    <td style="color:var(--qrp-muted);padding:0.25em 0.5em 0.25em 1em;" data-msgkey="Details">' + esc(msg('Details')) + '</td><td style="color:var(--qrp-ink);">' + esc(data.who) + '</td>' : '<td></td><td></td>',
                    '  </tr>',
                    '</table>',
                    data.body ? '<div style="font-size:0.875em;color:var(--qrp-ink);background:#F6FAFE;border:0.0625em solid var(--qrp-border);border-radius:0.5em;padding:0.75em;white-space:pre-wrap;word-break:break-word;">' + esc(data.body) + '</div>' : ''
                ].join('');
                if (bodyEl) bodyEl.innerHTML = bodyHtml;
                if (footEl) footEl.innerHTML = '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" id="' + widgetID + '_ndClose" data-msgkey="VIS_Close">' + esc(msg('VIS_Close')) + '</button>';
                $root.find('#' + widgetID + '_ndClose').on('click', function (e) { e.stopPropagation(); e.stopImmediatePropagation(); closeModal(); });
            });
        }

        function openEmailDetailModal(emailId) {
            var SVG_MAIL2  = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>';
            var SVG_REPLY2 = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>';
            showModal(msg('VAS_123_TouchPoint'), '', '<div class="vas_123_qrp-emptyline" data-msgkey="VAS_123_Loading">' + esc(msg('VAS_123_Loading')) + '</div>', '', 'email', 'VAS_123_TouchPoint');
            postJSON('GetEmailDetail', { emailId: emailId }, function (err, data) {
                var bodyEl = document.getElementById('vas_123_mbody_' + widgetID);
                var footEl = document.getElementById('vas_123_mfoot_' + widgetID);
                if (err || !data || !data.id) {
                    if (bodyEl) bodyEl.innerHTML = '<div class="vas_123_qrp-emptyline" data-msgkey="VIS_NoData">' + esc(msg('VIS_NoData')) + '</div>';
                    if (footEl) footEl.innerHTML = '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" id="' + widgetID + '_emdClose" data-msgkey="VIS_Close">' + esc(msg('VIS_Close')) + '</button>';
                    $root.find('#' + widgetID + '_emdClose').on('click', function (e) { e.stopPropagation(); e.stopImmediatePropagation(); closeModal(); });
                    return;
                }

                document.getElementById('vas_123_mmeta_' + widgetID).textContent = data.whenTs ? fmtEngTs(data.whenTs) : '';

                var dirLabel = data.direction === 'in' ? msg('VAS_123_Incoming') : msg('VAS_123_Outgoing');

                // Split a semicolon/comma-delimited address string into a clean array.
                function splitAddrs(s) {
                    if (!s) return [];
                    return s.split(/[;,]/).map(function(v){ return v.trim(); }).filter(function(v){ return v.length > 0; });
                }
                // Render up to `limit` addresses with a "+N more" chip for the overflow.
                function renderAddrList(addrs, limit) {
                    if (!addrs || addrs.length === 0) return '';
                    var shown = addrs.slice(0, limit);
                    var rest  = addrs.length - limit;
                    var h     = esc(shown.join(', '));
                    if (rest > 0)
                        h += ' <span style="display:inline-block;font-size:0.75em;font-weight:700;' +
                             'background:#EFF6FF;color:#1D4ED8;border-radius:0.375em;padding:0.1em 0.5em;' +
                             'margin-left:0.25em;vertical-align:middle;">+' + rest + '</span>';
                    return h;
                }

                // Same layout as the Customer Master e-mail dialog.
                // From / To / CC — every address, in full. BCC is deliberately not shown.
                // From shows the SENDER'S NAME (server-resolved); the raw address is only a fallback.
                var fromHtml = data.fromName ? esc(data.fromName)
                             : renderAddrList(splitAddrs(data.fromEmail || ''), 50);
                var toHtml   = renderAddrList(splitAddrs(data.toEmail   || ''), 50);
                var ccHtml   = renderAddrList(splitAddrs(data.ccEmail   || ''), 50);

                // People: the To + CC recipients (name, or full e-mail when no user matches).
                // `people` is an array so a name containing "," or ";" stays whole.
                var peopleItems = (data.people && data.people.length) ? data.people.slice()
                                : splitAddrs(data.peopleNames || '');
                if (peopleItems.length === 0 && data.who) peopleItems = [data.who];
                var peopleHtml  = esc(peopleItems.join(', '));

                function addrRow(label, html, key) {
                    return html ? [
                        '  <tr>',
                        '    <td class="vas_123_qrp-emd-meta-label"' + msgKeyAttr(key) + '>', esc(label), '</td>',
                        '    <td class="vas_123_qrp-emd-meta-value" colspan="3">', html, '</td>',
                        '  </tr>'
                    ].join('') : '';
                }

                var bodyHtml = [
                    '<div class="vas_123_qrp-emd-top">',
                    '  <span class="vas_123_qrp-eng-badge" style="background:#DBEAFE;color:#1D4ED8;">',
                    '    <span style="display:inline-flex;align-items:center;gap:0.2em;vertical-align:middle;" data-msgkey="EMail">', SVG_MAIL2, ' ', esc(msg('EMail')), '</span>',
                    '  </span>',
                    '  <span class="vas_123_qrp-emd-heading"' + msgKeyAttr(data.subject ? '' : 'EMail') + '>', esc(data.subject || msg('EMail')), '</span>',
                    '</div>',
                    '<table class="vas_123_qrp-emd-meta">',
                    '  <tr>',
                    '    <td class="vas_123_qrp-emd-meta-label" data-msgkey="Type">', esc(msg('Type')), '</td>',
                    '    <td class="vas_123_qrp-emd-meta-value" data-msgkey="EMail">', esc(msg('EMail')), '</td>',
                    '    <td class="vas_123_qrp-emd-meta-label" data-msgkey="VAS_123_Direction">', esc(msg('VAS_123_Direction')), '</td>',
                    '    <td class="vas_123_qrp-emd-meta-value"' + msgKeyAttr(data.direction === 'in' ? 'VAS_123_Incoming' : 'VAS_123_Outgoing') + '>', esc(dirLabel), '</td>',
                    '  </tr>',
                    '  <tr>',
                    '    <td class="vas_123_qrp-emd-meta-label" data-msgkey="VAS_123_When">', esc(msg('VAS_123_When')), '</td>',
                    '    <td class="vas_123_qrp-emd-meta-value">', esc(fmtEngTs(data.whenTs || '')), '</td>',
                    '    <td class="vas_123_qrp-emd-meta-label" data-msgkey="VAS_123_People">', esc(msg('VAS_123_People')), '</td>',
                    '    <td class="vas_123_qrp-emd-meta-value">', peopleHtml, '</td>',
                    '  </tr>',
                    addrRow(msg('From'), fromHtml, 'From'),
                    addrRow(msg('To'),   toHtml,   'To'),
                    addrRow(msg('CC'),   ccHtml,   'CC'),
                    '</table>',
                    data.body ? '<div class="vas_123_qrp-emd-body">' + sanitizeMailHtml(data.body) + '</div>' : ''
                ].join('');

                var footHtml = [
                    '<button class="vas_123_qrp-btn vas_123_qrp-btn--secondary" id="', widgetID, '_emdClose" data-msgkey="Close">', esc(msg('Close')), '</button>',
                    '<button class="vas_123_qrp-btn vas_123_qrp-btn--primary" id="', widgetID, '_emdReply" data-msgkey="VAS_123_Reply">', SVG_REPLY2, ' ', esc(msg('VAS_123_Reply')), '</button>'
                ].join('');

                if (bodyEl) bodyEl.innerHTML = bodyHtml;
                if (footEl) footEl.innerHTML = footHtml;

                $root.find('#' + widgetID + '_emdClose').on('click', function (e) {
                    e.stopPropagation(); e.stopImmediatePropagation(); closeModal();
                });

                $root.find('#' + widgetID + '_emdReply').on('click', function (e) {
                    e.stopPropagation(); e.stopImmediatePropagation();
                    if (!window.VIS || typeof VIS.Email !== 'function' || typeof VIS.CFrame !== 'function') return;
                    closeModal();
                    // Pass currentOrderId (C_Order_ID) as the record ID so the email
                    // is linked to the Sales Quotation, not to the BPartner (Contacts).
                    var tableId   = $self.table_ID || 0;
                    var replyTo   = data.direction === 'in' ? (data.fromEmail || '') : (data.toEmail || '');
                    var subject   = 'RE: ' + (data.subject || '');
                    var replyBody = '<br><br><hr>' + sanitizeMailHtml(data.body);
                    var email     = new VIS.Email(replyTo, null, null, currentOrderId, true, true, tableId, replyBody, subject, null);
                    var c         = new VIS.CFrame();
                    c.setName(msg('EMail'));
                    c.setTitle(msg('EMail'));
                    c.hideHeader(true);
                    c.setContent(email);
                    c.show();
                    email.initializeComponent();
                    // email.js hard-codes "Contacts" in the window title when called outside a
                    // window frame — patch it to show the Sales Quotation context.
                    email.getRoot().find('.vis-awindow-header p').first()
                        .text(VIS.Msg.getMsg('EMail') + ' (' + msg('VAS_123_SalesQuotation') + ')')
                .attr('data-msgkey', 'EMail, VAS_123_SalesQuotation');
                });
            });
        }

        function openMeetingDetailModal(meetingId) {
            var SVG_TRS      = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>';
            var SVG_DOWNLOAD = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
            var SVG_CHECK2   = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
            var SVG_SPINNER  = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" class="vas_123_spin"><circle cx="12" cy="12" r="10" opacity="0.25"/><path d="M12 2a10 10 0 0 1 10 10"/></svg>';

            showModal(msg('VAS_123_Meeting'), '', '<div class="vas_123_qrp-emptyline" data-msgkey="VAS_123_Loading">' + esc(msg('VAS_123_Loading')) + '</div>', '', true, 'VAS_123_Meeting');

            postJSON('GetMeetingDetail', { meetingId: meetingId }, function (err, data) {
                var bodyEl = document.getElementById('vas_123_mbody_' + widgetID);
                var footEl = document.getElementById('vas_123_mfoot_' + widgetID);
                if (err || !data || !data.id) {
                    if (bodyEl) bodyEl.innerHTML = '<div class="vas_123_qrp-emptyline" data-msgkey="VIS_NoData">' + esc(msg('VIS_NoData')) + '</div>';
                    if (footEl) footEl.innerHTML = '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" id="' + widgetID + '_mtgClose" data-msgkey="VIS_Close">' + esc(msg('VIS_Close')) + '</button>';
                    $root.find('#' + widgetID + '_mtgClose').on('click', function (e) { e.stopPropagation(); e.stopImmediatePropagation(); closeModal(); });
                    return;
                }

                // Header meta: "Doc# · Apr 14, 10:00am"
                var docNo   = state.header ? (state.header.documentNo || '') : '';
                var metaStr = [docNo, data.startDate ? fmtEngTs(data.startDate) : ''].filter(Boolean).join(' · ');
                document.getElementById('vas_123_mmeta_' + widgetID).textContent = metaStr;

                // Duration string: "48m" or "1h 30m"
                var durStr = '';
                if (data.durationMins > 0) {
                    var dh = Math.floor(data.durationMins / 60), dm = data.durationMins % 60;
                    durStr = dh > 0 ? (dh + 'h' + (dm > 0 ? ' ' + dm + 'm' : '')) : (dm + 'm');
                }

                // Attendee list and count
                var attendeeList  = data.attendees ? data.attendees.split(',').filter(function (s) { return $.trim(s); }) : [];
                var attendeeCount = attendeeList.length;
                // Show full names (consistent with the timeline card)
                var displayNames  = attendeeList.map(function (n) { return $.trim(n); }).join(', ');

                // Details: "Google Meet · 48m · 4 Attended"
                var detailParts = [];
                if (data.location)  detailParts.push(esc(data.location));
                if (durStr)         detailParts.push(esc(durStr));
                if (attendeeCount)  detailParts.push(attendeeCount + ' ' + esc(msg('VAS_123_Attended')));
                var detailsHtml = detailParts.join(' &middot; ') || '&mdash;';

                var transcriptHtml = '';
                if (data.transcript) {
                    var tLines2 = String(data.transcript).replace(/\r\n/g, '\n').split('\n');
                    var tLinesHtml = '';
                    for (var i = 0; i < tLines2.length; i++) {
                        var tl = $.trim(tLines2[i]);
                        if (!tl) continue;
                        var ci = tl.indexOf(':');
                        if (ci > 0 && ci < 50) {
                            tLinesHtml += '<div class="vas_123_qrp-mtg-tline"><span class="vas_123_qrp-mtg-speaker">' + esc(tl.substring(0, ci)) + ':</span> ' + esc($.trim(tl.substring(ci + 1))) + '</div>';
                        } else {
                            tLinesHtml += '<div class="vas_123_qrp-mtg-tline">' + esc(tl) + '</div>';
                        }
                    }
                    transcriptHtml = [
                        '<hr class="vas_123_qrp-mtg-divider">',
                        '<div class="vas_123_qrp-mtg-trans-head">',
                        '  <span class="vas_123_qrp-mtg-trans-label" data-msgkey="Downloaded">', SVG_TRS, ' <strong data-msgkey="Transcript">', esc(msg('Transcript')), '</strong> &middot; ', esc(msg('Downloaded')), '</span>',
                        '  <button class="vas_123_qrp-btn vas_123_qrp-btn--ghost vas_123_qrp-btn--sm" id="', widgetID, '_btnSaveTxt" data-msgkey="Save">', SVG_DOWNLOAD, ' ', esc(msg('Save')), '</button>',
                        '</div>',
                        '<div class="vas_123_qrp-mtg-trans-box">', tLinesHtml, '</div>'
                    ].join('');
                }

                var bodyHtml = [
                    // ── Hero: badge chip + subject title ──
                    '<div class="vas_123_qrp-mtg-hero">',
                    '  <span class="vas_123_qrp-mtg-badge" data-msgkey="VAS_123_Meeting">', esc(msg('VAS_123_Meeting')), '</span>',
                    '  <span class="vas_123_qrp-mtg-title">', data.subject ? esc(data.subject) : '&mdash;', '</span>',
                    '</div>',

                    // ── Info grid: Type/When row + Details/People row ──
                    '<div class="vas_123_qrp-mtg-infogrid">',
                    '  <div class="vas_123_qrp-mtg-infogrid__row">',
                    '    <div class="vas_123_qrp-mtg-infogrid__cell">',
                    '      <span class="vas_123_qrp-mtg-info-lbl" data-msgkey="Type">', esc(msg('Type')), '</span>',
                    '      <span class="vas_123_qrp-mtg-info-val" data-msgkey="VAS_123_Meeting">', esc(msg('VAS_123_Meeting')), '</span>',
                    '    </div>',
                    '    <div class="vas_123_qrp-mtg-infogrid__cell">',
                    '      <span class="vas_123_qrp-mtg-info-lbl" data-msgkey="When">', esc(msg('When')), '</span>',
                    '      <span class="vas_123_qrp-mtg-info-val">', data.startDate ? esc(fmtEngTs(data.startDate)) : '&mdash;', '</span>',
                    '    </div>',
                    '  </div>',
                    '  <div class="vas_123_qrp-mtg-infogrid__row">',
                    '    <div class="vas_123_qrp-mtg-infogrid__cell">',
                    '      <span class="vas_123_qrp-mtg-info-lbl" data-msgkey="Details">', esc(msg('Details')), '</span>',
                    '      <span class="vas_123_qrp-mtg-info-val"' + msgKeyAttr(attendeeCount ? 'VAS_123_Attended' : '') + '>', detailsHtml, '</span>',
                    '    </div>',
                    '    <div class="vas_123_qrp-mtg-infogrid__cell">',
                    '      <span class="vas_123_qrp-mtg-info-lbl" data-msgkey="VAS_123_People">', esc(msg('VAS_123_People')), '</span>',
                    '      <span class="vas_123_qrp-mtg-info-val">', displayNames ? esc(displayNames) : '&mdash;', '</span>',
                    '    </div>',
                    '  </div>',
                    '</div>',

                    // ── Meeting URL (editable) ──
                    '<div class="vas_123_qrp-mtg-field">',
                    '  <label class="vas_123_qrp-mtg-field-label" data-msgkey="VAS_123_MeetingUrl">', esc(msg('VAS_123_MeetingUrl')), '</label>',
                    '  <input type="text" class="vas_123_qrp-mtg-input" id="', widgetID, '_mtgUrl" value="', esc(data.meetingUrl || ''), '">',
                    '</div>',

                    // ── Description (meeting agenda / purpose) ──
                    data.description
                        ? '<div class="vas_123_qrp-mtg-notes">' + esc(data.description) + '</div>'
                        : '',

                    // ── Comments: plain-text display block ──
                    data.comments
                        ? '<div class="vas_123_qrp-mtg-notes">' + esc(data.comments) + '</div>'
                        : '',

                    // ── Hidden textarea carries comments for Save ──
                    '<textarea id="', widgetID, '_mtgComments" style="display:none;">', esc(data.comments || ''), '</textarea>',

                    transcriptHtml
                ].join('');

                var footHtml = [
                    '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" id="', widgetID, '_mtgClose" data-msgkey="VIS_Close">', esc(msg('VIS_Close')), '</button>',
                    '<button class="vas_123_qrp-btn vas_123_qrp-btn--primary" id="', widgetID, '_mtgSave" data-msgkey="Save">', SVG_CHECK2, ' ', esc(msg('Save')), '</button>'
                ].join('');

                if (bodyEl) bodyEl.innerHTML = bodyHtml;
                if (footEl) footEl.innerHTML = footHtml;

                if (data.transcript) {
                    $root.find('#' + widgetID + '_btnSaveTxt').on('click', function (e) {
                        e.stopPropagation();
                        var blob = new Blob([data.transcript], { type: 'text/plain;charset=utf-8' });
                        var url  = URL.createObjectURL(blob);
                        var a    = document.createElement('a');
                        a.href     = url;
                        a.download = (data.subject || 'transcript').replace(/[^a-z0-9_\-\s]/gi, '') + '.txt';
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        URL.revokeObjectURL(url);
                    });
                }

                $root.find('#' + widgetID + '_mtgClose').on('click', function (e) {
                    e.stopPropagation(); e.stopImmediatePropagation(); closeModal();
                });

                $root.find('#' + widgetID + '_mtgSave').on('click', function (e) {
                    e.stopPropagation(); e.stopImmediatePropagation();
                    var $btn      = $(this).prop('disabled', true);
                    var $closeBtn = $root.find('#' + widgetID + '_mtgClose').prop('disabled', true);
                    var origHtml  = $btn.html();
                    $btn.html(SVG_SPINNER + ' ' + esc(msg('Save')));
                    var urlVal      = $.trim($root.find('#' + widgetID + '_mtgUrl').val());
                    var commentsVal = $root.find('#' + widgetID + '_mtgComments').val();
                    postJSON('SaveMeetingComments', { meetingId: meetingId, comments: commentsVal, meetingUrl: urlVal }, function (err, res) {
                        $btn.prop('disabled', false).html(origHtml);
                        $closeBtn.prop('disabled', false);
                        if (!err && res && res.success) {
                            closeModal();
                            loadEngagement(currentOrderId);
                        } else {
                            var errMsg = (res && res.error) ? res.error : msg('Error');
                            if (window.VIS && VIS.ADialog) VIS.ADialog.error(errMsg, true, '', '');
                        }
                    });
                });
            });
        }

        function openWhatsAppModal(topicId) {
            var SVG_WHATSAPP = '<svg width="1.1em" height="1.1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>';
            var SVG_SEND2    = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>';

            showModal(msg('VAS_123_WhatsApp'), '', '<div class="vas_123_qrp-emptyline" data-msgkey="VAS_123_Loading">' + esc(msg('VAS_123_Loading')) + '</div>', '', true, 'VAS_123_WhatsApp');

            postJSON('GetWhatsAppChat', { C_Order_ID: currentOrderId, topicId: topicId || 0 }, function (err, data) {
                var bodyEl = document.getElementById('vas_123_mbody_' + widgetID);
                var footEl = document.getElementById('vas_123_mfoot_' + widgetID);

                if (err || !data || !data.topic) {
                    if (bodyEl) bodyEl.innerHTML = '<div class="vas_123_qrp-emptyline" data-msgkey="VIS_NoData">' + esc(msg('VIS_NoData')) + '</div>';
                    if (footEl) footEl.innerHTML = '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" id="' + widgetID + '_wachatClose" data-msgkey="VIS_Close">' + esc(msg('VIS_Close')) + '</button>';
                    $root.find('#' + widgetID + '_wachatClose').on('click', function (e) {
                        e.stopPropagation(); e.stopImmediatePropagation(); closeModal();
                    });
                    return;
                }

                var topic    = data.topic    || {};
                var messages = data.messages || [];

                var contactHtml = [
                    '<div class="vas_123_qrp-wachat-contact">',
                    '  <span class="vas_123_qrp-wachat-avatar">', SVG_WHATSAPP, '</span>',
                    '  <div>',
                    '    <div class="vas_123_qrp-wachat-contact-name">', esc(topic.contactName || ''), '</div>',
                    '    <div class="vas_123_qrp-wachat-contact-meta" data-msgkey="VAS_123_WhatsApp">', esc(msg('VAS_123_WhatsApp')),
                             topic.chatDate ? ' &middot; ' + esc(fmtDateTime(topic.chatDate)) : '',   // 2026-11-19: browser culture, not the raw server text
                    '    </div>',
                    '  </div>',
                    '</div>'
                ].join('');

                var bubblesHtml = '<div class="vas_123_qrp-wachat-bubbles" id="' + widgetID + '_wachatBubbles">';
                if (messages.length === 0) {
                    bubblesHtml += '<div class="vas_123_qrp-emptyline" data-msgkey="VAS_123_NoEngagement">' + esc(msg('VAS_123_NoEngagement')) + '</div>';
                } else {
                    for (var i = 0; i < messages.length; i++) {
                        var m        = messages[i];
                        var isSender = (m.isSender === 'Y');
                        var bubCls   = 'vas_123_qrp-wachat-bubble ' + (isSender ? 'vas_123_qrp-wachat-bubble--out' : 'vas_123_qrp-wachat-bubble--in');
                        bubblesHtml += [
                            '<div class="', bubCls, '">',
                            '  <div class="vas_123_qrp-wachat-text">', esc(m.textMsg || ''), '</div>',
                            '  <div class="vas_123_qrp-wachat-ts">', esc(m.msgDate || ''), isSender ? ' ✓✓' : '', '</div>',
                            '</div>'
                        ].join('');
                    }
                }
                bubblesHtml += '</div>';

                var sendHtml = [
                    '<div class="vas_123_qrp-wachat-sendbox">',
                    '  <input type="text" class="vas_123_qrp-wachat-input" id="', widgetID, '_wachatInput"',
                    '    data-msgkey="VAS_123_TypeMessage" placeholder="', esc(msg('VAS_123_TypeMessage')), '" />',
                    '  <button class="vas_123_qrp-wachat-sendbtn" id="', widgetID, '_wachatSend">', SVG_SEND2, '</button>',
                    '</div>'
                ].join('');

                var footHtml = '<button class="vas_123_qrp-btn vas_123_qrp-btn--ghost" id="' + widgetID + '_wachatClose" data-msgkey="VIS_Close">' + esc(msg('VIS_Close')) + '</button>';

                if (bodyEl) bodyEl.innerHTML = contactHtml + bubblesHtml + sendHtml;
                if (footEl) footEl.innerHTML = footHtml;

                var bubblesEl = document.getElementById(widgetID + '_wachatBubbles');
                if (bubblesEl) bubblesEl.scrollTop = bubblesEl.scrollHeight;

                $root.find('#' + widgetID + '_wachatClose').on('click', function (e) {
                    e.stopPropagation(); e.stopImmediatePropagation(); closeModal();
                });

                var resolvedTopicId = topic.topicId || 0;
                function doSend() {
                    var text = $.trim($root.find('#' + widgetID + '_wachatInput').val());
                    if (!text) return;
                    var $btn = $root.find('#' + widgetID + '_wachatSend').prop('disabled', true);
                    var userId = (window.VIS && VIS.context && typeof VIS.context.getAD_User_ID === 'function')
                        ? VIS.context.getAD_User_ID() : 0;
                    postJSON('GetWhatsAppTopicMeta', { topicId: resolvedTopicId }, function (err1, meta) {
                        // chatId may be 0 when WSP_SMChat_ID is not set on the topic — still allow send
                        var chatId = (!err1 && meta) ? (meta.chatId || 0) : 0;
                        var mobile = (!err1 && meta) ? (meta.mobile || '') : '';
                        // WSP/Inbox endpoints require POST (matches VIS.dataContext.getJSONData behaviour)
                        $.ajax({
                            url:      VIS.Application.contextUrl + 'WSP/Inbox/GetUserSocialAcct',
                            type:     'POST',
                            dataType: 'json',
                            data:     { User_ID: userId, Provider: 'WHATSAPP' },
                            success:  function (raw) {
                                var accts = (typeof raw === 'string') ? JSON.parse(raw) : raw;
                                if (!accts || !accts.length) {
                                    $btn.prop('disabled', false);
                                    return;
                                }
                                var cfg = accts[0];
                                var chatDataObj = {
                                    smconfig_id:   cfg.SMConfigID   || 0,
                                    smpara_id:     cfg.SMParaID     || 0,
                                    table_id:      0,
                                    record_id:     0,
                                    account_type:  'WHATSAPP',
                                    account_id:    cfg.AccountValue || '',
                                    user_id:       userId,
                                    chat_id:       chatId || '',
                                    chatdate:      new Date(),
                                    attendee:      mobile,
                                    chatname:      topic.contactName || '',
                                    textmsg:       text,
                                    is_attachment: false,
                                    msgdocuments:  JSON.stringify([]),
                                    strDocAttach:  '',
                                    folderkey:     '',
                                    msgdate:       new Date(),
                                    quote_id:      ''
                                };
                                $.ajax({
                                    url:      VIS.Application.contextUrl + 'WSP/Inbox/CreateChat',
                                    type:     'POST',
                                    dataType: 'json',
                                    data:     { ChatData: JSON.stringify(chatDataObj) },
                                    success:  function () {
                                        $btn.prop('disabled', false);
                                        $root.find('#' + widgetID + '_wachatInput').val('');
                                        openWhatsAppModal(resolvedTopicId);
                                    },
                                    error: function () { $btn.prop('disabled', false); }
                                });
                            },
                            error: function () { $btn.prop('disabled', false); }
                        });
                    });
                }
                $root.find('#' + widgetID + '_wachatSend').on('click', function (e) {
                    e.stopPropagation(); e.stopImmediatePropagation(); doSend();
                });
                $root.find('#' + widgetID + '_wachatInput').on('keydown', function (e) {
                    if (e.which === 13) { e.preventDefault(); doSend(); }
                });
            });
        }

        // ── Action: Schedule Meeting — standard VIS.AppointmentsForm ─────────────
        function openScheduleMeeting() {
            if (!window.VIS || !VIS.AppointmentsForm || typeof VIS.AppointmentsForm.init !== 'function') return;
            var h        = state.header;
            var tableId  = $self.table_ID || 0;
            var bpId     = (h && h.c_BPartner_ID) ? h.c_BPartner_ID : 0;
            var userId   = (VIS.context && typeof VIS.context.getAD_User_ID  === 'function') ? VIS.context.getAD_User_ID()  : 0;
            var userName = (VIS.context && typeof VIS.context.getAD_UserName === 'function') ? VIS.context.getAD_UserName() : '';
            VIS.AppointmentsForm.init(tableId, currentOrderId, userId, userName, false);
            // Reload next meeting card after the appointments form closes
            $(document).one('ajaxComplete', function () { loadNextMeeting(currentOrderId); });
        }



        // ── Action: Confirm document action (CO / RE / VO / CL) ──────────────
        function confirmDocumentAction(docAction) {
            var h = state.header;
            if (!h) return;

            // Title and body message per action, via AD_Message keys
            var titleMap = {
                CO: msg('VAS_123_ConfirmComplete'),
                RE: msg('VAS_123_ConfirmReActivate'),
                VO: msg('VAS_123_ConfirmVoid'),
                CL: msg('VAS_123_ConfirmClose')
            };
            var bodyMap = {
                CO: msg('VAS_123_ConfirmComplete'),
                RE: msg('VAS_123_ConfirmReActivate'),
                VO: msg('VAS_123_ConfirmVoid'),
                CL: msg('VAS_123_ConfirmClose')
            };
            // Descriptive explanation texts — all user-visible strings must come from msg()
            // These secondary descriptions complement the title and provide action context
            var descMap = {
                CO: 'The document engine locks pricing and sets the quotation Completed, ready to send and convert.',
                RE: 'Re-opens the completed quotation for changes. Validity may need updating before re-sending.',
                VO: 'Voids the document. This cannot be undone.',
                CL: 'Closes the quotation; it can no longer be converted to an order.'
            };

            var keyMap = { CO: 'VAS_123_ConfirmComplete', RE: 'VAS_123_ConfirmReActivate', VO: 'VAS_123_ConfirmVoid', CL: 'VAS_123_ConfirmClose' };
            var title   = titleMap[docAction] || docAction;
            var meta    = esc(h.documentNo || '') + ' — ' + esc(resolveStatusLabel(h.docStatus || ''));
            var bodyHtml = '<p class="vas_123_qrp-mconfirm-desc">' + esc(descMap[docAction] || '') + '</p>';
            var footHtml =
                '<button class="vas_123_qrp-btn vas_123_qrp-btn--secondary" data-action="closeModal" data-msgkey="VAS_Cancel">' +
                    esc(msg('VAS_Cancel')) +
                '</button>' +
                '<button class="vas_123_qrp-btn vas_123_qrp-btn--primary" data-action="executeDocAction" data-doc-action="' + esc(docAction) + '" data-msgkey="VAS_123_Confirm">' +
                    esc(msg('VAS_123_Confirm')) +
                '</button>';

            showModal(title, meta, bodyHtml, footHtml, false, keyMap[docAction]);
        }

        // ── Action: Confirm Convert to Sales Order ─────────────────────────────
        function confirmConvertToOrder() {
            var h = state.header;
            if (!h) return;

            var title   = msg('VAS_123_ConvertToSalesOrder');
            var meta    = esc(h.documentNo || '') + ' → new sales order';
            var bodyHtml =
                '<p class="vas_123_qrp-mconfirm-desc" data-msgkey="VAS_123_ConfirmConvert">' +
                    esc(msg('VAS_123_ConfirmConvert') ||
                        'Creates a sales order from this quotation via the platform conversion process. ' +
                        'The quotation remains linked as the order\'s source document.') +
                '</p>';
            var footHtml =
                '<button class="vas_123_qrp-btn vas_123_qrp-btn--secondary" data-action="closeModal" data-msgkey="VAS_Cancel">' +
                    esc(msg('VAS_Cancel')) +
                '</button>' +
                '<button class="vas_123_qrp-btn vas_123_qrp-btn--primary" data-action="executeConvertToOrder" data-msgkey="VAS_123_ConvertToSalesOrder">' +
                    SVG_ARROW + ' ' + esc(msg('VAS_123_ConvertToSalesOrder')) +
                '</button>';

            showModal(title, meta, bodyHtml, footHtml, false, 'VAS_123_ConvertToSalesOrder');
        }

        // ── VAS163 2026-11-12: every record link goes through VAS.ZoomUtil ──────
        // The window is chosen by document type (VAS window name, old name as fallback),
        // not by table: ZoomTarget/startWindow could open the wrong C_Order / C_BPartner
        // window. The resolved id is kept per window name, so the lookup runs once.
        var zoomWinIds = {};
        function zoomTo(pkColumn, recordId, newName, oldName) {
            var id = +recordId || 0;
            if (id <= 0 || !(window.VAS && VAS.ZoomUtil && typeof VAS.ZoomUtil.zoomToRecord === 'function')) return;
            try {
                VAS.ZoomUtil.zoomToRecord(pkColumn, id, zoomWinIds[newName] || 0, newName, oldName || '')
                    .then(function (usedId) { if (+usedId > 0) zoomWinIds[newName] = +usedId; });
            } catch (e) { }
        }

        // ── Open a quotation line in the Line (child) tab of THIS Sales Quotation window ──
        // Shared helper VAS.TabNavUtil: switches the hosting window to the C_OrderLine tab (the
        // quotation stays the parent), selects the clicked line once the rows arrive and shows
        // it in single-row view. No second window is opened.
        function openLineInChildTab(lineId) {
            var record = +lineId || 0;
            if (record <= 0 || !(window.VAS && VAS.TabNavUtil && typeof VAS.TabNavUtil.openChildRecord === 'function')) return;
            VAS.TabNavUtil.openChildRecord($self, 'C_OrderLine', record, { singleRow: true, logPrefix: 'VAS_123' });
        }

        // ── Action: Open a Sales Order record in the platform window viewer ───
        // The converted order is a sales order (IsSOTrx='Y', not quotation/blanket/return
        // per GetHeader's ConvertedOrder_ID filter) -> the VAS Sales Order window.
        function openOrderRecord(orderId) {
            zoomTo('C_Order_ID', orderId, 'VAS_SalesOrder', 'Sales Order');
        }

        // ── Instance method: Initialize — builds DOM and wires events ───────────
        // Called by prototype.startPanel (tab-panel host) and prototype.init
        // (widget host) after this.windowNo has been set.
        this.Initialize = function () {
            widgetID = $self.windowNo || 0;

            // ── Build panel shell HTML ────────────────────────────────────────
            var shellHtml =
                '<div class="vas_123_qrp-panel" id="vas_123_panel_' + widgetID + '">' +
                    '<div class="vas_123_qrp-body" id="vas_123_body_' + widgetID + '"></div>' +
                '</div>' +
                // Modal overlay (sits outside the panel scroll container)
                '<div class="vas_123_qrp-overlay" id="vas_123_overlay_' + widgetID + '">' +
                    '<div class="vas_123_qrp-overlay__back" data-action="closeModal"></div>' +
                    '<div class="vas_123_qrp-modal" id="vas_123_modal_' + widgetID + '">' +
                        '<div class="vas_123_qrp-mhead">' +
                            '<div>' +
                                '<h3 class="vas_123_qrp-mh-title" id="vas_123_mtitle_' + widgetID + '"></h3>' +
                                '<p class="vas_123_qrp-mh-meta" id="vas_123_mmeta_' + widgetID + '"></p>' +
                            '</div>' +
                            '<button class="vas_123_qrp-ph-close" data-action="closeModal">' + SVG_X + '</button>' +
                        '</div>' +
                        '<div class="vas_123_qrp-mbody" id="vas_123_mbody_' + widgetID + '"></div>' +
                        '<div class="vas_123_qrp-mfoot" id="vas_123_mfoot_' + widgetID + '"></div>' +
                    '</div>' +
                '</div>' +
                // Toast notification strip
                '<div class="vas_123_qrp-toast" id="vas_123_toast_' + widgetID + '"></div>';

            $root = $('<div class="vas_123_qrp-shell" id="vas_123_shell_' + widgetID + '">' + shellHtml + '</div>');

            // ── Event delegation — ALL click handlers on $root ────────────────

            // Modal backdrop / close button
            $root.on('click', '[data-action="closeModal"]', function () {
                closeModal();
            });

            // Identity section actions
            $root.on('click', '[data-action="sendQuotation"]',   function () { openSendQuotation(); });
            $root.on('click', '[data-action="scheduleMeeting"]', function () { openScheduleMeeting(); });


            // Execute document action (inside confirmation modal)
            $root.on('click', '[data-action="executeDocAction"]', function () {
                var $btn   = $(this);
                var action = $btn.data('docAction');
                $btn.prop('disabled', true);
                postJSON('ExecuteDocAction', { C_Order_ID: currentOrderId, DocAction: action }, function (err, data) {
                    if (err || (data && data.error)) {
                        showToast(msg('VAS_123_UnableToExecuteAction'), 'VAS_123_UnableToExecuteAction');
                        $btn.prop('disabled', false);
                    } else {
                        closeModal();
                        showToast(msg('VAS_123_ActionSuccess'), 'VAS_123_ActionSuccess');
                        loadHeader(currentOrderId);
                    }
                });
            });

            // Execute convert to sales order (inside confirmation modal)
            $root.on('click', '[data-action="executeConvertToOrder"]', function () {
                var $btn = $(this);
                $btn.prop('disabled', true);
                postJSON('ConvertToSalesOrder', { C_Order_ID: currentOrderId }, function (err, data) {
                    if (err || (data && data.error)) {
                        showToast(msg('VAS_123_UnableToExecuteAction'), 'VAS_123_UnableToExecuteAction');
                        $btn.prop('disabled', false);
                    } else {
                        closeModal();
                        var orderLabel = (data && data.newOrderNo) ? (': ' + data.newOrderNo) : '';
                        showToast(msg('VAS_123_SalesOrderCreated') + orderLabel, 'VAS_123_SalesOrderCreated');
                        loadHeader(currentOrderId);
                    }
                });
            });

            // Open a linked order record in the platform viewer
            $root.on('click', '[data-action="openOrder"]', function (e) {
                openOrderRecord($(this).data('orderId'));
                e.stopPropagation();
            });

            // Join meeting — open URL in new tab
            $root.on('click', '[data-action="joinMeeting"]', function () {
                var u = $(this).data('url');
                if (u) { window.open(u, '_blank'); }
            });

            // Part 2 event bindings

            // Open quotation line detail modal (D1)
            // VAI154: the history icon of the section header shows or hides the deleted lines
            $root.on('click', '[data-action="toggleDeletedLines"]', function (e) {
                e.stopPropagation();
                state.showDeletedLines = !state.showDeletedLines;
                renderLines();
            });

            // VAI154: a deleted line can only be viewed
            $root.on('click', '[data-action="openDeletedLine"]', function (e) {
                var deleted = (state.deletedLines || [])[parseInt($(this).data('delIdx'), 10)];
                if (deleted) openLineDetail(0, deleted);
                e.stopPropagation();
            });

            $root.on('click', '[data-action="openLine"]', function (e) {
                openLineDetail($(this).data('lineId'));
                e.stopPropagation();
            });

            // Open link-opportunity modal (D2)
            $root.on('click', '[data-action="linkOpportunity"]', function () {
                openLinkOpportunity();
            });

            // Execute opportunity link inside D2 modal
            $root.on('click', '[data-action="executeLinkOpportunity"]', function () {
                var $btn  = $(this);
                var oppId = $btn.data('opportunityId');
                $btn.prop('disabled', true);
                postJSON('LinkOpportunity', { C_Order_ID: currentOrderId, VAS_Opportunity_ID: oppId }, function (err, data) {
                    if (err || (data && data.error)) {
                        showToast(msg('VAS_123_UnableToExecuteAction'), 'VAS_123_UnableToExecuteAction');
                        $btn.prop('disabled', false);
                    } else {
                        closeModal();
                        var docNo = state.header ? (state.header.documentNo || '') : '';
                        showToast(msg('VAS_123_OpportunityLinked') + (docNo ? ' ' + docNo : ''), 'VAS_123_OpportunityLinked');
                        loadOpportunity(currentOrderId);
                    }
                });
            });

            // Open quotation line record in the platform viewer (from D1 modal footer)
            $root.on('click', '[data-action="openLineRecord"]', function (e) {
                var lId = $(this).data('lineId');
                if (!lId || !window.VIS) return;
                closeModal();
                // VAS163 2026-11-12: there is no 'VAS_QuotationLine' window (and startWindow takes
                // an id, not a name), so this never opened anything. The line lives on the
                // quotation -> open the quotation in the VAS Sales Quotation window.
                zoomTo('C_Order_ID', currentOrderId, 'VAS_SalesQuotation', 'Sales Quotation');
                e.stopPropagation();
            });

            // Open the clicked line in the quotation window's Line (child) tab
            $root.on('click', '[data-action="openRecordFromLine"]', function (e) {
                var lineId = parseInt($(this).data('lineId') || 0, 10);
                if (!window.VIS) return;
                closeModal();
                if (window.console) console.log('VAS_123: Open Record -> Line tab, C_OrderLine_ID=' + lineId);
                openLineInChildTab(lineId);
                e.stopPropagation();
            });

            // Open customer record in VAS_CustomerMaster window
            $root.on('click', '[data-action="openCustomer"]', function (e) {
                e.stopPropagation();
                var bpId = parseInt($(this).data('bpId'), 10);
                if (!bpId || bpId <= 0) return;

                // VAS163 2026-11-12: VAS.ZoomUtil only - the customer of a sales quotation opens in
                // VAS_CustomerMaster ('Business Partner' as the old-name fallback; 'C_BPartner'
                // is a table name, not a window). The ZoomTarget/startWindow fallback is gone.
                zoomTo('C_BPartner_ID', bpId, 'VAS_CustomerMaster', 'Business Partner');
            });

            // Click on the linked opportunity row — zoom straight to the VAS_Opportunity record
            $root.on('click', '[data-action="openOpportunityRecord"]', function (e) {
                e.stopPropagation();
                var oppRecId = parseInt($(this).data('opportunityId') || 0, 10);
                if (!oppRecId || !window.VIS) return;
                // VAS163 2026-11-12: VAS.ZoomUtil - the active opportunity window is VAS_OpportunityNew.
                zoomTo('VAS_Opportunity_ID', oppRecId, 'VAS_OpportunityNew', 'VAS_Opportunity');
            });

            // Add line — directs user to line entry on the main window form
            $root.on('click', '[data-action="addLine"]', function () {
                showToast(msg('VAS_123_AddLineHint'), 'VAS_123_AddLineHint');
            });

            // Call contact — telephony integration placeholder
            $root.on('click', '[data-action="callContact"]', function () {
                var mobile = $(this).data('mobile');
                showToast((msg('VAS_123_Calling') || '') + ' ' + (mobile || ''), 'VAS_123_Calling');
            });

            // §9b  Line history toggle — show/hide per-line history drawer
            // Lines pagination — previous page
            $root.on('click', '[data-action="linesPagePrev"]', function (e) {
                e.stopPropagation();
                if (state.linesPage > 0) { state.linesPage--; renderLines(); }
            });

            // Lines pagination — next page
            $root.on('click', '[data-action="linesPageNext"]', function (e) {
                e.stopPropagation();
                var total   = (state.lines || []).length;
                var maxPage = Math.ceil(total / 5) - 1;
                if (state.linesPage < maxPage) { state.linesPage++; renderLines(); }
            });

            $root.on('click', '[data-action="toggleLineHistory"]', function (e) {
                e.stopPropagation(); // prevent openLine from firing on the row
                var lineId   = $(this).data('line-id');
                if (!lineId) return;
                if (!state.lineHistOpen) state.lineHistOpen = {};
                var nowOpen  = !state.lineHistOpen[lineId];
                state.lineHistOpen[lineId] = nowOpen;
                var drawer = document.getElementById('vas_123_lhd_' + lineId + '_' + widgetID);
                if (drawer) { drawer.style.display = nowOpen ? '' : 'none'; }
                $(this).toggleClass('is-open', nowOpen);
                var histRows = (state.lineHistory && state.lineHistory[lineId]) || [];
                $(this).attr('data-msgkey', nowOpen ? 'VAS_123_HistHide' : 'VAS_123_HistShow');
                $(this).attr('title', nowOpen
                    ? msg('VAS_123_HistHide')
                    : msg('VAS_123_HistShow') + ' (' + histRows.length + ')');
            });

            // Part 3 event bindings

            // Tasks — segmented tab toggle (Upcoming / Previous)
            $root.on('click', '[data-action="switchTaskTab"]', function () {
                state.taskTab   = $(this).data('tab') || 'up';
                state.tasksPage = 0;   // reset to first page when switching tabs
                renderTasks();
            });

            // Orders pagination — previous / next page (5 per page)
            $root.on('click', '[data-action="ordersPagePrev"]', function (e) {
                e.stopPropagation();
                if (state.ordersPage > 0) { state.ordersPage--; renderOrders(); }
            });
            $root.on('click', '[data-action="ordersPageNext"]', function (e) {
                e.stopPropagation();
                var maxPage = Math.ceil((state.generatedOrders || []).length / 5) - 1;
                if (state.ordersPage < maxPage) { state.ordersPage++; renderOrders(); }
            });

            // Tasks pagination — previous page
            $root.on('click', '[data-action="tasksPagePrev"]', function (e) {
                e.stopPropagation();
                if (state.tasksPage > 0) { state.tasksPage--; renderTasks(); }
            });

            // Tasks pagination — next page
            $root.on('click', '[data-action="tasksPageNext"]', function (e) {
                e.stopPropagation();
                var allTasks  = state.tasks || [];
                var upcoming  = []; var previous = [];
                for (var i = 0; i < allTasks.length; i++) {
                    var t = allTasks[i];
                    var closed = !!(t.closed || t.Closed || (t.pct != null && toNum(t.pct) >= 100 && (t.closed || t.Closed)));
                    if (closed) { previous.push(t); } else { upcoming.push(t); }
                }
                var listLen  = (state.taskTab === 'prev' ? previous : upcoming).length;
                var maxPage  = Math.ceil(listLen / 5) - 1;
                if (state.tasksPage < maxPage) { state.tasksPage++; renderTasks(); }
            });

            // Tasks — new task button → standard platform Appointments form (task mode)
            $root.on('click', '[data-action="newTask"]', function (e) {
                e.stopPropagation(); e.stopImmediatePropagation();
                if (!window.VIS || !VIS.AppointmentsForm || typeof VIS.AppointmentsForm.init !== 'function') return;
                var tableId  = $self.table_ID || 0;
                var userId   = (VIS.context && typeof VIS.context.getAD_User_ID  === 'function') ? VIS.context.getAD_User_ID()  : 0;
                var userName = (VIS.context && typeof VIS.context.getAD_UserName === 'function') ? VIS.context.getAD_UserName() : '';

                if (typeof window.$backBtn_ID === 'undefined') { window.$backBtn_ID = $(); }

                var tkNs          = 'ajaxComplete.vas123newtk' + Date.now();
                var taskCreated   = false;  // true once CreateJson_Task AJAX fires
                var formSeen      = false;  // true once the platform popup appears in DOM
                var listenersDone = false;
                var tkPrevErr     = window.onerror;
                var tkObs, tkPoll;

                function _cleanup() {
                    if (listenersDone) return;
                    listenersDone = true;
                    window.onerror = tkPrevErr;
                    $(document).off(tkNs);
                    if (tkObs)  { tkObs.disconnect();    tkObs  = null; }
                    if (tkPoll) { clearInterval(tkPoll); tkPoll = null; }
                }

                // Called only after the popup closes AND a task was actually created
                function _onPopupClosed() {
                    _cleanup();
                    if (taskCreated) { loadTasks(currentOrderId); }
                }

                // wsptask.js sometimes crashes after a successful save; detect and recover
                window.onerror = function (errMsg, src) {
                    if (src && src.indexOf('wsptask') >= 0 && !listenersDone) {
                        taskCreated = true;
                        setTimeout(_onPopupClosed, 300);
                    }
                    return tkPrevErr ? tkPrevErr.apply(this, arguments) : false;
                };

                VIS.AppointmentsForm.init(tableId, currentOrderId, userId, userName, true);

                // Flag task as created on successful CreateJson_Task response
                $(document).on(tkNs, function (ev, xhr, settings) {
                    if (settings && settings.url && settings.url.indexOf('CreateJson_Task') >= 0) {
                        taskCreated = true;
                    }
                });

                // MutationObserver: Phase 1 — wait for divAptBusy to appear (form open)
                //                   Phase 2 — wait for divAptBusy to be removed (form closed)
                tkObs = new MutationObserver(function (mutations) {
                    for (var mi = 0; mi < mutations.length; mi++) {
                        if (!formSeen) {
                            var added = mutations[mi].addedNodes;
                            for (var ai = 0; ai < added.length; ai++) {
                                var an = added[ai];
                                if (an.id === 'divAptBusy' ||
                                    (an.querySelector && an.querySelector('#divAptBusy'))) {
                                    formSeen = true; break;
                                }
                            }
                        }
                        if (formSeen) {
                            var removed = mutations[mi].removedNodes;
                            for (var ri = 0; ri < removed.length; ri++) {
                                var node = removed[ri];
                                if (node.id === 'divAptBusy' ||
                                    (node.querySelector && node.querySelector('#divAptBusy'))) {
                                    _onPopupClosed(); return;
                                }
                            }
                        }
                    }
                });
                tkObs.observe(document.body, { childList: true, subtree: true });

                // Polling fallback in case MutationObserver misses the DOM change
                tkPoll = setInterval(function () {
                    if (listenersDone) { clearInterval(tkPoll); return; }
                    var busyExists = !!document.getElementById('divAptBusy');
                    var formExists = !!document.getElementById('divTaskContinerFrom') ||
                                     !!$('.wsp-task-form').length;
                    if (!formSeen) {
                        if (busyExists || formExists) { formSeen = true; }
                        return;
                    }
                    if (!busyExists && !formExists) {
                        clearInterval(tkPoll); tkPoll = null;
                        _onPopupClosed();
                    }
                }, 400);

                // Safety: clean up listeners after 5 minutes even if form never closed
                setTimeout(function () { _cleanup(); }, 300000);
            });

            // Tasks — click task row to edit via standard platform form
            $root.on('click', '[data-action="openTask"]', function (e) {
                e.stopPropagation(); e.stopImmediatePropagation();
                var tid = parseInt($(this).data('taskId'), 10);
                if (!tid || tid <= 0) return;
                if (!window.WSP || !WSP.EditTaskForm || typeof WSP.EditTaskForm.init !== 'function') return;
                var tableId  = $self.table_ID || 0;
                var userId   = (VIS.context && typeof VIS.context.getAD_User_ID  === 'function') ? VIS.context.getAD_User_ID()  : 0;
                var userName = (VIS.context && typeof VIS.context.getAD_UserName === 'function') ? VIS.context.getAD_UserName() : '';
                var $busy    = $('<div id="divAptBusy" class="wsp-busy-indicater"></div>');
                $('body').append($busy); $busy.show();

                WSP.EditTaskForm.init(tid, tableId, currentOrderId, userId, userName, $busy);

                var refreshed = false;
                var ajaxNs   = 'ajaxComplete.vas123edittk' + tid;
                var obs = new MutationObserver(function (mutations) {
                    for (var i = 0; i < mutations.length; i++) {
                        var removed = mutations[i].removedNodes;
                        for (var j = 0; j < removed.length; j++) {
                            var node = removed[j];
                            if (node.id === 'divTaskContinerFrom' ||
                                (node.querySelector && node.querySelector('#divTaskContinerFrom'))) {
                                obs.disconnect();
                                $(document).off(ajaxNs);
                                if (!refreshed) { refreshed = true; loadTasks(currentOrderId); }
                                return;
                            }
                        }
                    }
                });
                obs.observe(document.body, { childList: true, subtree: true });

                $(document).on(ajaxNs, function (ev, xhr, settings) {
                    if (settings && settings.url && settings.url.indexOf('CreateJson_Task') >= 0) {
                        $(document).off(ajaxNs);
                        obs.disconnect();
                        if (!refreshed) { refreshed = true; loadTasks(currentOrderId); }
                    }
                });
            });

            // Tasks — checkbox toggle (mark done / reopen)
            $root.on('click', '[data-action="toggleTask"]', function (e) {
                e.stopPropagation();
                var $chk   = $(this);
                var taskId = parseInt($chk.data('taskId'), 10);
                if (!taskId || taskId <= 0) return;

                var tasks = state.tasks || [];
                var wasClosed = false;
                for (var i = 0; i < tasks.length; i++) {
                    var tid = tasks[i].r_Request_ID || tasks[i].R_Request_ID || 0;
                    if (String(tid) === String(taskId)) { wasClosed = !!tasks[i]._closed; break; }
                }

                $chk.prop('disabled', true);
                var endpoint = wasClosed ? 'ReopenTask' : 'CompleteTask';
                postJSON(endpoint, { taskId: taskId }, function (err, res) {
                    $chk.prop('disabled', false);
                    if (!err && res && res.success) {
                        showToast(wasClosed ? msg('VAS_123_TaskReopened') : msg('VAS_123_TaskCompleted'), wasClosed ? 'VAS_123_TaskReopened' : 'VAS_123_TaskCompleted');
                        loadTasks(currentOrderId);
                    } else {
                        showToast(msg('Error'), 'Error');
                    }
                });
            });

            // Tasks — priority chip picker inside task modal
            $root.on('click', '[data-action="pickPriority"]', function () {
                var $modal = $(document.getElementById('vas_123_mbody_' + widgetID));
                $modal.find('[data-action="pickPriority"]').removeClass('vas_123_qrp-pick--on');
                $(this).addClass('vas_123_qrp-pick--on');
            });

            // Tasks — assignee add from suggestion dropdown
            $root.on('click', '[data-action="addAssg"]', function () {
                var uId   = $(this).data('userId');
                var uName = $(this).data('userName');
                if (uId && uName && !_taskAssg.some(function (a) { return String(a.id) === String(uId); })) {
                    _taskAssg.push({ id: uId, name: uName });
                }
                var inputEl  = document.getElementById('vas_123_assgInput_'   + widgetID);
                var suggestEl= document.getElementById('vas_123_assgSuggest_' + widgetID);
                if (inputEl)   { inputEl.value = ''; }
                if (suggestEl) { suggestEl.classList.remove('vas_123_qrp-suggest--open'); suggestEl.innerHTML = ''; }
                renderAssgChips();
            });

            // Tasks — assignee chip remove
            $root.on('click', '[data-action="removeAssg"]', function (e) {
                var uId = String($(this).data('userId'));
                _taskAssg = _taskAssg.filter(function (a) { return String(a.id) !== uId; });
                renderAssgChips();
                e.stopPropagation();
            });

            // Tasks — save task (PostNote-style; a full task save would go to a dedicated endpoint)
            // saveTask is called from the internal task form (openTaskForm) — reserved for future
            // server-side create/update. New tasks are created via VIS.AppointmentsForm (newTask handler).
            $root.on('click', '[data-action="saveTask"]', function () {
                var titleEl  = document.getElementById('vas_123_taskTitle_' + widgetID);
                var titleVal = titleEl ? titleEl.value.trim() : '';
                if (!titleVal) { showToast(msg('VAS_123_TaskTitleRequired'), 'VAS_123_TaskTitleRequired'); return; }
                closeModal();
                loadTasks(currentOrderId);
            });

            // Tasks — close or reopen task from within the task modal
            $root.on('click', '[data-action="closeReopenTask"]', function () {
                var $btn   = $(this).prop('disabled', true);
                var taskId = parseInt($btn.data('taskId'), 10);
                var reopen = ($btn.data('reopen') === 'Y');
                if (!taskId || taskId <= 0) { $btn.prop('disabled', false); return; }

                var endpoint = reopen ? 'ReopenTask' : 'CompleteTask';
                postJSON(endpoint, { taskId: taskId }, function (err, res) {
                    $btn.prop('disabled', false);
                    closeModal();
                    if (!err && res && res.success) {
                        showToast(reopen ? msg('VAS_123_TaskReopened') : msg('VAS_123_TaskCompleted'), reopen ? 'VAS_123_TaskReopened' : 'VAS_123_TaskCompleted');
                        loadTasks(currentOrderId);
                    } else {
                        showToast(msg('Error'), 'Error');
                    }
                });
            });

            // Engagement — WhatsApp stat card opens latest chat
            $root.on('click', '[data-action="openChat"]', function (e) {
                e.stopPropagation(); e.stopImmediatePropagation();
                openWhatsAppModal();
            });

            // Engagement pagination — previous page
            $root.on('click', '[data-action="engPagePrev"]', function (e) {
                e.stopPropagation();
                if (state.engagementPage > 0) { state.engagementPage--; renderEngagement(); }
            });

            // Engagement pagination — next page
            $root.on('click', '[data-action="engPageNext"]', function (e) {
                e.stopPropagation();
                var total   = (state.engagement && Array.isArray(state.engagement.items)) ? state.engagement.items.length : 0;
                var maxPage = Math.ceil(total / 10) - 1;
                if (state.engagementPage < maxPage) { state.engagementPage++; renderEngagement(); }
            });

            // Engagement — WhatsApp timeline card opens specific topic
            $root.on('click', '[data-chat-topic-id]', function (e) {
                e.stopPropagation(); e.stopImmediatePropagation();
                var tid = parseInt($(this).data('chat-topic-id'), 10);
                if (tid > 0) openWhatsAppModal(tid);
            });

            // Engagement — Meeting card opens meeting detail modal
            $root.on('click', '[data-meeting-id]', function (e) {
                e.stopPropagation(); e.stopImmediatePropagation();
                var mid = parseInt($(this).data('meeting-id'), 10);
                if (mid > 0) openMeetingDetailModal(mid);
            });

            // Engagement — Note card opens note detail modal
            $root.on('click', '[data-note-id]', function (e) {
                e.stopPropagation(); e.stopImmediatePropagation();
                var nid = parseInt($(this).data('note-id'), 10);
                if (nid > 0) openNoteDetailModal(nid);
            });

            // Engagement — Email card opens email detail modal
            $root.on('click', '[data-email-id]', function (e) {
                e.stopPropagation(); e.stopImmediatePropagation();
                var eid = parseInt($(this).data('email-id'), 10);
                if (eid > 0) openEmailDetailModal(eid);
            });

            // Engagement — post note from composer
            $root.on('click', '[data-action="postNote"]', function () {
                var noteEl = document.getElementById('vas_123_noteBox_' + widgetID);
                var text   = noteEl ? noteEl.value.trim() : '';
                if (!text) { showToast(msg('VAS_123_NoteRequired'), 'VAS_123_NoteRequired'); return; }

                var $btn = $(this);
                $btn.prop('disabled', true);

                postJSON('PostNote', { C_Order_ID: currentOrderId, NoteText: text }, function (err, data) {
                    $btn.prop('disabled', false);
                    if (err || !data || !data.success) {
                        showToast(msg('VAS_123_UnableToExecuteAction'), 'VAS_123_UnableToExecuteAction');
                    } else {
                        if (noteEl) { noteEl.value = ''; }
                        state.engagementPage    = 0;
                        state.engagementChannel = 'all';
                        showToast(msg('VAS_123_NotePosted'), 'VAS_123_NotePosted');
                        loadEngagement(currentOrderId);
                    }
                });
            });

            // Keyboard: Escape key closes any open modal
            $(document).on('keydown.vas123_' + widgetID, function (e) {
                if (e.key === 'Escape') { closeModal(); }
            });
        };

        this.getRoot = function () { return $root; };

        // ── Prototype: refreshPanelData ───────────────────────────────────────
        VAS.VAS_123_QuotationRightPanel.prototype.refreshPanelData = function (recordID, selectedRow) {
            if (!recordID || recordID <= 0) {
                this.clear();
                return;
            }
            currentOrderId    = recordID;
            $self.record_ID   = recordID;
            $self.selectedRow = selectedRow;
            loadHeader(recordID);
        };

        // ── Prototype: clear ──────────────────────────────────────────────────
        VAS.VAS_123_QuotationRightPanel.prototype.clear = function () {
            // Reset all state to initial values
            currentOrderId       = 0;
            state.header         = null;
            state.nextMeeting    = null;
            state.headerLoading  = false;
            state.meetingLoading = false;
            state.headerLoaded   = false;
            state.headerError    = null;

            // Reset Part 2 state
            state.generatedOrders        = null;
            state.generatedOrdersLoading = false;
            state.ordersPage             = 0;
            state.opportunity            = null;
            state.opportunityLoading     = false;
            state.lines                  = null;
            state.linesLoading           = false;
            state.deletedLines           = [];
            state.showDeletedLines       = false;
            state.addresses              = null;
            state.addressesLoading       = false;
            state.terms                  = null;
            state.termsLoading           = false;

            // Reset Part 3 state
            state.tasks               = null;
            state.tasksLoading        = false;
            state.taskTab             = 'up';
            state.engagement          = null;
            state.engagementLoading   = false;
            state.engagementPage      = 0;
            state.engagementChannel   = 'all';
            _taskAssg                 = [];

            // Abort any in-flight requests
            for (var action in pendingXhr) {
                if (pendingXhr[action] && pendingXhr[action].readyState !== 4) {
                    try { pendingXhr[action].abort(); } catch (e) {}
                }
                pendingXhr[action] = null;
            }

            // Show "no record selected" placeholder — icon + context message from AD_Message
            var bodyEl  = document.getElementById('vas_123_body_'  + widgetID);
            var panelEl = document.getElementById('vas_123_panel_' + widgetID);
            // Hide the outer box border while no record is selected
            if (panelEl) panelEl.classList.add('vas_123_qrp-panel--nosel');
            if (bodyEl) bodyEl.innerHTML =
                '<div class="vas_123_qrp-nosel">' +
                    '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
                        ' stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" style="opacity:0.3">' +
                        '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>' +
                        '<polyline points="14 2 14 8 20 8"/>' +
                        '<line x1="16" y1="13" x2="8" y2="13"/>' +
                        '<line x1="16" y1="17" x2="8" y2="17"/>' +
                        '<polyline points="10 9 9 9 8 9"/>' +
                    '</svg>' +
                    '<span data-msgkey="VAS_123_SelectQuotation">' + esc(msg('VAS_123_SelectQuotation')) + '</span>' +
                '</div>';
        };

    }; // end VAS.VAS_123_QuotationRightPanel constructor

    // ── VIS Tab-Panel interface ────────────────────────────────────────────────
    // Called by the VIS framework when the tab panel host attaches this panel.
    VAS.VAS_123_QuotationRightPanel.prototype.startPanel = function (windowNo, curTab) {
        this.windowNo = windowNo;
        this.curTab   = curTab;
        this.table_ID = curTab ? curTab.getAD_Table_ID() : 0;
        this.Initialize();
    };

    VAS.VAS_123_QuotationRightPanel.prototype.sizeChanged      = function (width) { this.panelWidth = width; };
    VAS.VAS_123_QuotationRightPanel.prototype.widgetSizeChange = function (width) { this.panelWidth = width; };
    VAS.VAS_123_QuotationRightPanel.prototype.refreshWidget    = function () {};

    VAS.VAS_123_QuotationRightPanel.prototype.init = function (windowNo, frame) {
        this.frame      = frame;
        this.widgetInfo = frame ? frame.widgetInfo : null;
        this.windowNo   = windowNo;
        this.Initialize();
        if (this.frame && typeof this.frame.getContentGrid === 'function') {
            this.frame.getContentGrid().append(this.getRoot());
        }
    };

    VAS.VAS_123_QuotationRightPanel.prototype.widgetFirevalueChanged = function (value) {
        if (this.listener) { this.listener.widgetFirevalueChanged(value); }
    };

    VAS.VAS_123_QuotationRightPanel.prototype.addChangeListener = function (listener) {
        this.listener = listener;
    };

    VAS.VAS_123_QuotationRightPanel.prototype.dispose = function () {
        $(document).off('keydown.vas123_' + this.windowNo);
        this.record_ID = this.table_ID = 0;
        this.curTab = this.frame = this.windowNo = null;
    };

}(VAS, jQuery));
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
