/************************************************************
 * Module Name    : CRM Extension VAS_247
 * Purpose        : Material Transfer Bottom Panel — client logic. The stock
 *                  movement counterpart of VAS_240_RequisitionBottomPanel: the
 *                  same inline line grid, catalog picker, attribute picker, scan
 *                  dialog and dictionary-driven Additional Info modal, over
 *                  M_Movement / M_MovementLine.
 *
 *                  A movement line has no money on it at all — M_MovementLine has
 *                  no PriceActual, no C_Tax_ID, no discount and no C_Charge_ID —
 *                  so there is no Unit Price column, no Line Amount column and no
 *                  amount in the totals: the summary is a line count and a total
 *                  quantity. What it has instead, uniquely among these panels, is
 *                  TWO locators per line: stock leaves a source bin and arrives in
 *                  a destination bin, so both are first-class grid columns rather
 *                  than something buried in the modal.
 * Employee Code  : VAI154
 * Date           : 09-Sep-2026
 *
 * Chronological development:
 *   VAI163   2026-09-17  One panel per window (ported from VAS_249): a second
 *                        instance started for the same windowNo parks itself
 *                        (hidden, no shortcuts, no fetch) and takes over only if
 *                        the first is disposed; a repeat startPanel on one
 *                        instance rebuilds in place; shortcuts are registered
 *                        from init, never twice. This is what stopped the
 *                        "Nothing to undo" / "Select a row to delete" toasts
 *                        after a shortcut that had in fact worked - the second,
 *                        idle instance was answering too. (The shared shortcut
 *                        util also swallows auto-repeated keydown now.)
 *   VAI163   2026-09-17  Material-transfer round of corrections:
 *                        - New Record: a white panel with a "save the header" hint -
 *                          never the host's blue, no line details until the header
 *                          is saved (the tab's data-status is watched for the insert).
 *                        - Heading fixed as "Material Transfer Lines & Summary"; no
 *                          document type / number under it.
 *                        - Locator messages: "Select the locator from which the stock
 *                          is transferred" / "Select the locator where the stock will
 *                          be transferred"; no blank row in either dropdown; the
 *                          resting cell always names the locator, never its id.
 *                        - UOM shown by its full name ("Each"), before and after save.
 *                        - Additional Info: Attribute Set Instance To, Target /
 *                          Scrapped / Confirmed Quantity gone; Requisition Line, Asset
 *                          and Business Partner under References; the "..." stays live
 *                          and opens read-only on a completed / closed movement, and is
 *                          blue only while the line carries additional-info values.
 *                        - No product code under the name; catalog rows carry a
 *                          Product badge (as the order panels do), not the unit.
 *                        - No totals block; 20 lines per page; newest line first.
 *                        - Add / Save / Delete (and every cell) lock the moment the
 *                          movement is completed / closed from the header.
 *                        - Attribute picker opens with "Show All" ticked.
 *                        - Quantity is held to the requisition line's quantity where
 *                          the line has one (client check as typed + server check).
 *   VAI163   2026-09-25  Material-transfer round of corrections (most ported from
 *                        VAS_249 the same day):
 *                        - lbl() also refuses a message that is only its key or is
 *                          wrapped in brackets, so no "[VAS_247_...]" reaches the
 *                          heading or a validation message.
 *                        - Locator dropdowns: the "Select ... locator" prompt is hidden
 *                          from the open list (it read as a blank value).
 *                        - Locators shown by NAME (model side), never by code.
 *                        - Ctrl+Alt+Z: uncommitted editor text counts as an undo, the
 *                          removed editor cannot re-commit its stale value, and a second
 *                          answer to one press stays silent.
 *                        - New Record: plain white panel, no message.
 *                        - Product list: fixed-size list on <body>, below the field or
 *                          above it without room - same size either way. resetCatalog
 *                          now tears the old list down first: a re-render while the
 *                          first page was loading left `loading` set, so the next list
 *                          sat on "Loading..." for good - the "frozen" product field
 *                          after a save failed on insufficient stock.
 *                        - Additional Info read-only unless Drafted; on a locked
 *                          movement the "..." says so and opens for reading.
 *                        - Refresh with unsaved lines is refused with a message.
 *                        - Attribute picker opens on the New Attribute form (as PO).
 *                        - "..." is light blue when it holds values, no border (CSS,
 *                          as VAS_074); no grey fields in the modal (CSS).
 *   VAI163   2026-09-27  As VAS_107:
 *                        - Refresh with unsaved lines asks Save / Discard / Cancel.
 *                        - Additional Info past Drafted shows a "View only" note in
 *                          the modal instead of a toast.
 *                        - Product stays selectable on a new line / Drafted movement
 *                          whatever the dictionary ReadOnlyLogic says, so a save refused
 *                          for insufficient stock no longer freezes the Product field.
 *   VAI163   2026-10-08  White by default, as VAS_248: the root starts as
 *                        vas-mtl-root--new and keeps it until a saved movement is loaded;
 *                        the CSS keeps the panel's white height and paints the framework
 *                        title strip white, so no blue on Add Record.
 *   VAS163   2026-12-24  A line whose From Locator holds no stock of the product
 *                        (attribute instance) warns that material is being moved with
 *                        no quantity - a toast and a note on the row; saving is not
 *                        blocked here. Message: VAS_247_NoStockInLocator.
 ************************************************************/
; VAS = window.VAS || {};
; (function (VAS, $) {

    /* Live panel per windowNo, so a second instance the host starts for the same window
       does not paint a second copy of the grid (and answer every shortcut a second time).
       See startPanel / dispose. */
    var LIVE_BY_WINDOW = {};

    /* When an undo last SUCCEEDED, per windowNo (Date.now()). A press that has already
       been answered by a revert must not also be answered "Nothing to undo" - whoever
       answers second (a twin instance, a repeat dispatch of the same key) reads this and
       stays silent. Shared across instances on purpose. See onUndo. */
    var LAST_UNDO_BY_WINDOW = {};
    var UNDO_ECHO_MS = 500;

    VAS.VAS_247_MaterialTransferBottomPanel = function () {
        this.record_ID = 0;
        this.table_ID = 0;
        this.windowNo = 0;
        this.AD_Window_ID = 0;
        this.curTab = null;
        this.selectedRow = null;
        this.panelWidth = null;
        this.panelHeight = null;

        var $self = this;
        var $root, $busy, $body, $emptyState, $linesBody, $totalsRow, $pager;
        var $addBtn, $saveBtn, $deleteBtn, $refreshBtn, $selectAll;

        /* parent movement context returned by GetPanelData */
        var parent = null;
        /* server-side line paging (20/page): current 0-based page, total saved lines, size */
        var linePage = 0, linesTotal = 0, linePageSize = 20;
        /* summed MovementQty across EVERY saved line, from the server. The totals strip
           states this rather than the loaded page, so the figure describes the whole
           movement; it is refreshed on every load / save / delete. */
        var totalQty = 0;
        /* Dropdown catalogs. The two locator lists are SEPARATE because the source and
           destination columns carry their own AD_Val_Rule - sharing one list would filter
           the destination bin by the source column's rule. */
        var uomList = [], locatorList = [], locatorToList = [];
        /* VAS163 2026-12-24: on-hand answers per "locator_product_instance": true = no
           stock, false = stock, null = asked and not answered. Dropped on every load. */
        var noStock = {};
        /* AD_Column metadata cache (callout code + validation), keyed by column */
        var columnMeta = {};
        /* lower-cased ColumnName -> canonical (dictionary-cased) ColumnName. Used to
           canonicalise a DB-cased line.values key (PostgreSQL lowercases, Oracle uppercases)
           back to the dictionary case when priming the window context - so we never emit two
           case-variant keys for the same column (the server merges window context into a
           case-INSENSITIVE dictionary, and two variants throw "same key already added"). */
        var columnNameByLc = {};
        /* Column-name prefixes that belong to core AD/ERP modules and are always present.
           Mirrors the C# _systemPrefixes set in VAS_247_MaterialTransferBottomPanelModel. */
        var SYSTEM_PREFIXES = {
            "AD_": 1, "C_": 1, "M_": 1, "A_": 1, "G_": 1, "K_": 1, "R_": 1, "I_": 1,
            "B_": 1, "T_": 1, "S_": 1, "W_": 1, "U_": 1,
            "VAS_": 1, "VIS_": 1, "VA_": 1, "VB_": 1,
            // Core columns whose prefix names a ROLE, not a module (Ref_MovementLine_ID
            // yields "Ref_", which would otherwise read as an uninstalled module and
            // silently drop the column). Link_ is the same shape.
            "REF_": 1, "LINK_": 1
        };
        /* Non-system column prefixes (e.g. "VAMFG_") whose columns are present in columnMeta,
           meaning the corresponding module is installed. Populated from the server column list. */
        var installedModulePrefixes = {};
        /* Monotonic counter used to discard stale GetPanelData responses when the user
           navigates to a new record before the previous AJAX call returns. */
        var fetchSeq = 0;
        /* Save-serialization guard: prevents a second concurrent SaveLines POST from
           racing against a still-in-flight one on the same DB transaction. */
        var saveInFlight = false, pendingSaveIds = {};
        /* Callout-completion gate: both async callout paths (setTimeout + server AJAX)
           increment calloutPending before going async and call calloutSettled() when done,
           so afterCallouts() can defer Save until the line holds the recomputed values. */
        var calloutPending = 0, calloutWaiters = [];
        var CALLOUT_WAIT_MS = 8000;
        /* client-side line rows + reactive UI state */
        var lines = [];
        var rowCounter = 0;
        var editing = null;            // { rowId, field }
        var morePopoverFor = null;     // rowId
        /* catalog popover working state (for the row currently editing its product) */
        var catalog = { results: [], highlight: 0, seq: 0, offset: 0, hasMore: true, loading: false, term: "", debounce: null };
        /* attribute picker + scan working state */
        var attrState = null, scanState = null;
        /* rAF token for the host-width re-fit (a zoom or splitter drag emits a burst) */
        var fitRaf = null;
        /* True while the tab sits on a new, unsaved header: the panel is plain white and
           says nothing (clear(true)); a load or a plain clear ends it. */
        var newRecordMode = false;

        var CATALOG_PAGE_SIZE = 50;
        var SEARCH_DEBOUNCE = 260;
        /* A movement line's editable cells, in tab order. There is no price cell. */
        var TAB_ORDER = ["primary", "description", "locator", "locatorTo", "quantity", "uom", "more"];

        /* ---------- locale-aware quantity helpers (per ERP number format) ---------- */
        var dotDecimal = (VIS.Env && typeof VIS.Env.isDecimalPoint === "function") ? VIS.Env.isDecimalPoint() : true;
        var decSep = dotDecimal ? "." : ",";
        var grpSep = dotDecimal ? "," : ".";

        function parseNum(s) {
            s = String(s == null ? "" : s).split(grpSep).join("");
            if (decSep !== ".") s = s.split(decSep).join(".");
            var n = parseFloat(s.replace(/[^0-9.\-]/g, ""));
            return isNaN(n) ? 0 : n;
        }

        function fmtAmtInput(v, prec) {
            var p = prec >= 0 ? prec : 0;
            var f = Math.pow(10, p);
            var s = (Math.round((+v || 0) * f) / f).toFixed(p);
            return (decSep !== ".") ? s.replace(".", decSep) : s;
        }

        /* Maximum numeric magnitude accepted for a quantity — Int32.MaxValue. Values
           beyond this are clamped to prevent server-side overflow on save. */
        var AMOUNT_MAX_VALUE = 2147483647;

        /* Strip non-numeric characters from a raw quantity string, honour the locale
           decimal separator, cap to `prec` decimal places and clamp the magnitude.
           A movement quantity is never negative, so no sign is accepted. */
        function sanitizeAmount(raw, prec) {
            raw = String(raw == null ? "" : raw);
            var out = "", seenDec = false;
            for (var i = 0; i < raw.length; i++) {
                var c = raw.charAt(i);
                if (c >= "0" && c <= "9") out += c;
                else if (c === decSep && !seenDec) { out += decSep; seenDec = true; }
            }
            var p = prec >= 0 ? prec : QTY_PRECISION;
            var sepIdx = out.indexOf(decSep);
            if (sepIdx >= 0) out = (p > 0) ? out.slice(0, sepIdx + 1 + p) : out.slice(0, sepIdx);
            if (out !== "" && out !== decSep && Math.abs(parseNum(out)) > AMOUNT_MAX_VALUE) out = fmtAmtInput(AMOUNT_MAX_VALUE, p);
            return out;
        }

        /* Attach locale-aware quantity guards to $inp: keypress blocks invalid characters
           and input sanitizes the whole value (with caret preservation) so paste and
           auto-fill are cleaned too. */
        function bindAmountInput($inp, prec) {
            $inp.attr({ inputmode: "decimal", autocomplete: "off" });
            $inp.on("keypress", function (e) {
                if (e.ctrlKey || e.metaKey || e.which === 0 || e.which === 8) return;
                var ch = String.fromCharCode(e.which);
                if (ch === decSep) { if (this.value.indexOf(decSep) !== -1) e.preventDefault(); return; }
                if (ch === grpSep) return;
                if (!/[0-9]/.test(ch)) e.preventDefault();
            });
            $inp.on("input", function () {
                var before = this.value, caret = this.selectionStart;
                var after = sanitizeAmount(before, prec);
                if (after !== before) {
                    this.value = after;
                    var diff = after.length - before.length;
                    try { this.setSelectionRange(Math.max(0, caret + diff), Math.max(0, caret + diff)); } catch (ex) { }
                }
            });
        }

        /* ---------- short helpers ---------- */

        /* Resolves an AD_Message, falling back to English. VIS.Msg.getMsg returns
           "[key]" for a missing row, which must never reach the screen - nor may a row
           seeded with the key itself as its text, or one wrapped in brackets (25-Sep-2026:
           the heading showed a bracketed message). The fallback is used instead. */
        function lbl(key, fallback) {
            var t;
            try { t = VIS.Msg.getMsg(key); } catch (e) { t = null; }
            var s = (t == null) ? "" : $.trim(String(t));
            if (s && s !== key && s.charAt(0) !== "[" && s.charAt(s.length - 1) !== "]") return t;
            return (fallback !== undefined) ? fallback : t;
        }

        /* Quantities are stated to two decimals, as the framework's own movement grid
           does. There is no document currency to take a precision from. */
        var QTY_PRECISION = 2;

        function fmtQty(n) {
            return (+n || 0).toLocaleString(window.navigator.language,
                { minimumFractionDigits: QTY_PRECISION, maximumFractionDigits: QTY_PRECISION });
        }

        function esc(s) {
            return String(s == null ? "" : s)
                .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
        }

        function icon(name, glyph) { return '<span class="vas-mtl-icon" data-icon="' + name + '">' + (glyph || "") + "</span>"; }

        /* ---------- lifecycle ---------- */
        this.init = function () {
            // A repeat startPanel on this same instance rebuilds IN PLACE: the root the
            // host already holds is taken out of the document first, so the window never
            // shows the old grid beside the new one.
            if ($root && $root.length) {
                closeCatalog(); closeDialogs();
                $(document).off("mousedown.vasmtl");
                $(window).off("resize.vasmtl");
                $root.remove();
            }
            // Starts as --new (as VAS_248) so the first paint, before any data, is white.
            $root = $('<div class="vas-mtl-root vas-mtl-root--new"></div>');
            $body = $('<div class="vas-mtl-body"></div>');
            $emptyState = $('<div class="vas-mtl-empty" style="display:none;"></div>');
            $emptyState.text(lbl("VAS_247_NoMovement", "Select a record to add lines"));
            $root.append($body).append($emptyState);
            createBusyIndicator();
            buildShell();
            $(document).on("mousedown.vasmtl", onDocMouseDown);
            registerShortcuts();
            fitHostWidth();
            /* Browser zoom fires resize, which is where a stale host width is released.
               Debounced through rAF - a zoom or a splitter drag emits a burst of events
               and the work is a DOM write. */
            $(window).on("resize.vasmtl", function () {
                if (fitRaf) return;
                var run = function () { fitRaf = null; fitHostWidth(); };
                fitRaf = window.requestAnimationFrame ? window.requestAnimationFrame(run) : window.setTimeout(run, 16);
            });
        };

        /** Exposed so the prototype's sizeChanged (a framework callback) can re-fit. */
        this.fitHostWidth = function () { fitHostWidth(); };

        /* True when the browser understands :has(), i.e. the stylesheet's own
           full-width host rule is already doing the job. */
        function supportsHas() {
            try { return !!(window.CSS && CSS.supports && CSS.supports("selector(:has(*))")); }
            catch (e) { return false; }
        }

        /* Fallback for browsers WITHOUT :has() - see the "Full-width host" block in
           VAS_247_MaterialTransferBottomPanel.css. The framework sizes the tab-panel host
           at the 250px right-dock width and stretches a bottom-docked panel with an INLINE
           pixel width computed once; browser zoom never recomputes it, so the panel ends up
           short of the window's right edge. */
        function fitHostWidth() {
            if (supportsHas()) return;
            try {
                if (!$root || !$root.length) return;
                var host = $root.closest(".vis-ad-w-p-ap-tp-outerwrap");
                if (!host.length) return;
                host[0].style.width = "auto";
                host[0].style.maxWidth = "100%";
            } catch (e) { if (window.console) console.log(e); }
        }

        function createBusyIndicator() {
            $busy = $('<div class="vis-apanel-busy"><div class="vis-busyindicatorinnerwrap"><i class="vis_widgetloader"></i></div></div>');
            $busy.css({ position: "absolute", width: "100%", height: "100%", "text-align": "center", "z-index": "999" });
            $busy[0].style.visibility = "hidden";
            $root.append($busy);
        }
        function showBusy(show) { if ($busy && $busy[0]) $busy[0].style.visibility = show ? "visible" : "hidden"; }

        this.fetchData = function (recordID, page) {
            // A parked duplicate (see startPanel) only remembers what it was asked for, so
            // it can pick up where the live panel left off if it ever takes over.
            if ($self._parked) { $self._parkedRecord = recordID; return; }
            // Framework calls fetchData(recordID) on record load -> reset to page 0; the
            // pager calls it with an explicit page. Server returns LinePageSize (10) rows.
            var reqPage = (typeof page === "number" && page >= 0) ? page : 0;
            // VAS163 2026-11-12: keep panel lines on header-save reload - a framework reload
            // (no page) of the header already on the panel, with unsaved lines on it, re-reads
            // the page the panel is on, so the edited lines it keeps are on the page returned.
            if (typeof page !== "number" && takeKeptLines(recordID, linePage).length) reqPage = linePage;
            // Capture a monotonic token before the AJAX call so a stale response arriving
            // after the user navigated to a different record can be silently discarded.
            var mySeq = ++fetchSeq;
            var isPageChange = (typeof page === "number");
            // Tear down any open dialog FIRST. The framework calls fetchData to (re)load
            // the record - including after a save - and a still-open dialog's
            // position:fixed backdrop would otherwise be left orphaned over the page,
            // swallowing clicks and scroll.
            closeDialogs();
            try { if (window.VIS && VIS.AttributeControl && VIS.AttributeControl.close) VIS.AttributeControl.close(); } catch (e) { }
            // NOTE: no showBusy() on a record load. The framework already paints its own
            // vis-apanel-busy over the tab; adding ours would stack a second spinner. The
            // per-panel $busy is kept for our own dialog AJAX, which it does not cover.
            if (isPageChange) showBusy(true);
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_247_MaterialTransferBottomPanel/GetPanelData",
                type: "GET", dataType: "json",
                data: { M_Movement_ID: recordID, AD_Window_ID: $self.AD_Window_ID || 0, page: reqPage },
                success: function (raw) {
                    if (isPageChange) showBusy(false);
                    // Discard stale responses: a newer fetchData call has already started.
                    if (mySeq !== fetchSeq) return;
                    // VAS163 2026-11-12: keep panel lines on header-save reload - the unsaved
                    // lines of this same header / page, taken before parent is replaced.
                    var keptLines = takeKeptLines(recordID, reqPage);
                    var data = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    parent = data || null;
                    newRecordMode = false;
                    linesTotal = (parent && parent.LinesTotal) || 0;
                    linePage = (parent && +parent.LinePage) || 0;
                    linePageSize = (parent && +parent.LinePageSize) || 20;
                    totalQty = (parent && +parent.TotalQty) || 0;
                    uomList = (parent && parent.UomList) || [];
                    locatorList = (parent && parent.LocatorList) || [];
                    locatorToList = (parent && parent.LocatorToList) || [];
                    // Cache the AD_Column meta (callout code + validation) once per load.
                    columnMeta = {};
                    columnNameByLc = {};
                    installedModulePrefixes = {};
                    var cols = (parent && parent.Columns) || [];
                    for (var c = 0; c < cols.length; c++) {
                        // VAS163 2026-12-24: the panel paints its own no-stock warning, so
                        // the window's NoStock callout is not run here (it would pop up too).
                        if (cols[c].Callout) cols[c].Callout = String(cols[c].Callout).split(";").filter(function (t) {
                            return !/CalloutMovement\.NoStock\s*$/i.test(t);
                        }).join(";");
                        columnMeta[cols[c].ColumnName] = cols[c];
                        columnNameByLc[String(cols[c].ColumnName).toLowerCase()] = cols[c].ColumnName;
                        // Detect non-system module prefixes from the column list. The server
                        // already filtered these via Env.IsModuleInstalled; recording which
                        // prefixes are present lets the JS skip module columns whose module is
                        // not installed, matching the server-side guard exactly.
                        var _pfxIdx = String(cols[c].ColumnName).indexOf("_");
                        if (_pfxIdx > 0) {
                            var _pfx = String(cols[c].ColumnName).substring(0, _pfxIdx + 1);
                            if (!SYSTEM_PREFIXES[_pfx.toUpperCase()]) installedModulePrefixes[_pfx] = true;
                        }
                    }
                    // A validated MLookup caches its list at first load; drop the cache on a
                    // new movement so its val rule re-resolves against the new header context
                    // instead of serving the prior document's list.
                    _mlookupCache = {};
                    noStock = {};   // VAS163 2026-12-24: stock is re-read with the record
                    lines = [];
                    // VAS163 2026-11-12: keep panel lines on header-save reload
                    if (parent && parent.Lines) for (var j = 0; j < parent.Lines.length; j++) lines.push(fromServerRow(parent.Lines[j]));
                    lines = mergeKeptLines(lines, keptLines);
                    editing = null; morePopoverFor = null;
                    lastLockState = null;   // the first data-status event after a load re-baselines
                    render();
                    if ($root && $root[0]) $root.scrollTop(0);
                },
                error: function (err) {
                    console.log(err);
                    if (isPageChange && mySeq === fetchSeq) showBusy(false);
                }
            });
        };

        /* ---------- VAS163 2026-11-12: keep panel lines on header-save reload ----------
           The framework re-loads the panel (refreshPanelData -> fetchData) whenever the
           header is saved: from the window toolbar, after the "save the header first"
           prompt, and through refreshHeaderRecord after a line save. That reload used to
           repaint from the server and throw away every line not yet saved on the panel.
           A reload of the SAME header, on the page the panel shows, now folds the unsaved
           work back into the fresh server rows (mergeKeptLines):
             - new lines (no line id) stay as entered, still new, in their order, where
               the panel keeps new lines (on top, as mergeSavedLines does);
             - a saved line edited on the panel keeps the edit only while its server row
               is unchanged since the panel loaded / saved it (line._saved snapshot): the
               row's Updated stamp when both copies carry it (the line bag holds every
               column), otherwise every column both copies carry. Server changed -> the
               server row wins (the edit is dropped, the snapshot is the fresh one);
               a row that is gone from a document that fits one page was deleted -> dropped;
               off a multi-page document it cannot be told from "moved", so it is kept;
             - every other line takes the server values.
           Another record, New Record, a page change and clear() start from scratch, as
           before - nothing is merged across records. */
        var KEEP_HDR_KEY = "M_Movement_ID", KEEP_LINE_KEY = "M_MovementLine_ID";

        /* The panel's unsaved lines when a reload of recordID / reqPage is the header and
           the page the panel already shows; [] otherwise. A line whose own save is in
           flight is kept too (its save answer refreshes it). */
        function takeKeptLines(recordID, reqPage) {
            var curId = +(parent && parent[KEEP_HDR_KEY]) || 0;
            if (!(curId > 0) || curId !== (+recordID || 0) || reqPage !== linePage) return [];
            return lines.filter(function (l) { return l.status === "new" || l.dirty || l._saving; });
        }

        /* Case-insensitive read of a server column bag (PostgreSQL lowercases keys). */
        function keepBagVal(bag, col) {
            if (!bag) return undefined;
            if (bag.hasOwnProperty(col)) return bag[col];
            var lc = col.toLowerCase();
            for (var k in bag) if (bag.hasOwnProperty(k) && k.toLowerCase() === lc) return bag[k];
            return undefined;
        }
        function keepSameVal(a, b) {
            var ea = (a == null || a === ""), eb = (b == null || b === "");
            if (ea || eb) return ea && eb;
            if (typeof a === "number" || typeof b === "number") return +a === +b;
            if (typeof a === "object" || typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
            return String(a) === String(b);
        }

        /* True when the fresh server row differs from the snapshot the kept line was
           loaded / saved with - i.e. someone (a header save's line update, another user)
           changed the line on the server since. */
        function serverRowChanged(kept, fresh) {
            var a = kept._saved && kept._saved.values, b = fresh._saved && fresh._saved.values;
            if (!a || !b) return true;
            var ua = keepBagVal(a, "Updated"), ub = keepBagVal(b, "Updated");
            if (ua != null && ub != null) return !keepSameVal(ua, ub);
            for (var k in b) if (b.hasOwnProperty(k) && a.hasOwnProperty(k) && !keepSameVal(a[k], b[k])) return true;
            return false;
        }

        /* fresh: lines just built from the server page; kept: takeKeptLines' answer. */
        function mergeKeptLines(fresh, kept) {
            if (!kept || !kept.length) return fresh;
            var byId = {}, newOnes = [];
            kept.forEach(function (l) {
                var id = +l.values[KEEP_LINE_KEY] || 0;
                if (id > 0) byId[id] = l; else newOnes.push(l);
            });
            var merged = fresh.map(function (f) {
                var id = +f.values[KEEP_LINE_KEY] || 0, k = byId[id];
                if (!k) return f;
                delete byId[id];
                return (k._saving || !serverRowChanged(k, f)) ? k : f;
            });
            var onePage = linePage === 0 && (linesTotal || 0) <= (linePageSize || 0);
            var strays = onePage ? [] : Object.keys(byId).map(function (id) { return byId[id]; });
            return newOnes.concat(merged, strays);
        }
        this.clear = function (isNewRecord) {
            // Bump fetchSeq so any in-flight GetPanelData response is discarded — the panel
            // is being cleared and rendering stale data would overwrite the blank state.
            fetchSeq++;
            closeDialogs();
            try { if (window.VIS && VIS.AttributeControl && VIS.AttributeControl.close) VIS.AttributeControl.close(); } catch (e) { }
            parent = null; lines = []; lastLockState = null; lastAddlLockState = null;
            // Whoever calls, a tab that is inserting IS a new record: the framework can
            // report New Record as "no row" (refreshPanelData without a row) before its
            // insert flag is up, which painted "Select a record..." under a new header.
            if (!isNewRecord && isTabInserting()) isNewRecord = true;
            newRecordMode = !!isNewRecord;
            if (isNewRecord) {
                // New, unsaved header: no line details until it has been saved - a line
                // cannot attach to a record that does not exist yet. The root keeps its
                // own white surface (CSS) so the host's blue never shows through, and
                // since 25-Sep-2026 it says nothing at all: no highlighted hint.
                if ($body) $body.hide();
                if ($emptyState) $emptyState.hide();
                markNewRecordHost();
            } else {
                if ($emptyState) $emptyState.text(lbl("VAS_247_NoMovement", "Select a record to add lines"));
                // parent is already null here, so this reverts the heading to the neutral
                // wording — the panel must not keep naming the document it has let go of.
                updateDocTypeLabels();
                render();
            }
        };

        /* With a new, unsaved header the grid and the message are both hidden, so the root
           collapses to nothing and the bottom panel shrinks to its tab strip: the window
           canvas (.vis-ad-w-p-center, painted the theme's blue) then fills the place the
           panel stands in (08-Oct-2026). This class gives the root its normal white height
           (CSS) until the header has been saved and real data renders. */
        function markNewRecordHost() {
            // White by DEFAULT, as VAS_248: whenever no saved header is loaded - a New
            // Record, or no record yet - not only while newRecordMode is flagged.
            if ($root) $root.toggleClass("vas-mtl-root--new", !(parent && parent.M_Movement_ID));
        }

        function fromServerRow(r) {
            // Start from the full column bag (every M_MovementLine column) so the line VO
            // carries all columns a callout or the modal may read / write.
            var vals = {};
            // Canonicalize each DB-cased key (PostgreSQL lowercases, Oracle uppercases) to
            // the dictionary ColumnName so the bag holds exactly ONE key per column.
            // Without this, an edit writes a proper-cased key alongside the loaded DB-cased
            // one and BOTH are sent on save.
            if (r.Values) for (var k in r.Values) if (r.Values.hasOwnProperty(k)) {
                var canon = columnNameByLc[String(k).toLowerCase()] || k;
                vals[canon] = r.Values[k];
            }
            vals.M_MovementLine_ID = r.M_MovementLine_ID;
            vals.Line = r.Line;
            vals.M_Product_ID = r.M_Product_ID || 0;
            vals.M_AttributeSetInstance_ID = r.M_AttributeSetInstance_ID || 0;
            vals.M_AttributeSetInstanceTo_ID = r.M_AttributeSetInstanceTo_ID || 0;
            vals.M_Locator_ID = r.M_Locator_ID || 0;
            vals.M_LocatorTo_ID = r.M_LocatorTo_ID || 0;
            vals.C_UOM_ID = r.C_UOM_ID || 0;
            vals.QtyEntered = r.QtyEntered || 0;
            vals.MovementQty = r.MovementQty || 0;
            vals.Description = r.Description || "";
            var line = {
                rowId: "r" + (++rowCounter), status: "saved", dirty: false,
                _productType: r.ProductType || "",
                values: vals,
                display: {
                    productValue: r.ProductValue || "", productName: r.ProductName || "",
                    uomName: r.UOMName || "",
                    locatorName: r.LocatorName || "", locatorToName: r.LocatorToName || "",
                    // A caption belongs to a REAL instance only: instance 0's description (a
                    // dash on some tenants) is not an attribute of this line.
                    attrName: (vals.M_AttributeSetInstance_ID > 0) ? (r.AttrName || "") : "",
                    // The PRODUCT's own flag (06-Oct-2026): a line saved without an instance
                    // for a product that has an attribute set shows a plain "---" under the
                    // product (as VAS_074 does), and clicking it opens the attribute picker.
                    hasAttributeSet: r.M_Product_ID > 0 && !!r.HasAttributeSet
                }
            };
            // Pristine snapshot of the just-loaded/just-saved state, so the row Undo can
            // revert any later edits back to this. Refreshed every time a row is rebuilt
            // from the server (initial load + mergeSavedLines after a save).
            line._saved = snapshotLine(line);
            return line;
        }

        /* Deep-clone the revertible parts of a line for the Undo snapshot. */
        function snapshotLine(line) {
            return {
                values: $.extend(true, {}, line.values),
                display: $.extend(true, {}, line.display),
                _productType: line._productType
            };
        }

        /* Revert a dirty saved row to its last pristine (loaded/saved) snapshot. New
           (never-saved) rows have no snapshot - they are removed instead. */
        function undoLine(line) {
            if (!line || !line._saved) return;
            if (editing && editing.rowId === line.rowId) { editing = null; detachActiveEditor(); }
            commitMorePopover(); morePopoverFor = null;
            line.values = $.extend(true, {}, line._saved.values);
            line.display = $.extend(true, {}, line._saved.display);
            line._productType = line._saved._productType;
            line.dirty = false;
            render();
        }

        /* The open cell editor is about to be thrown away by an undo. Its blur handler
           commits whatever the editor holds - and the browser can fire that blur while the
           re-render removes it, which wrote the stale typed value straight back over the
           revert (the line came back dirty, and the next Ctrl+Alt+Z found "nothing").
           Unhook it first, so removal commits nothing. */
        function detachActiveEditor() {
            var ae = document.activeElement;
            if (ae && $linesBody && $linesBody[0] && $linesBody[0].contains(ae)) $(ae).off("blur");
        }

        /* True when the focused cell editor holds text the user typed but has not
           committed yet (it differs from what the editor opened with). */
        function activeEditorHasPendingText() {
            var ae = document.activeElement;
            if (!ae || !$linesBody || !$linesBody[0] || !$linesBody[0].contains(ae)) return false;
            var orig = $(ae).data("vasOrig");
            return orig !== undefined && String($(ae).val()) !== String(orig);
        }

        /* Undo for a NEW (never-saved) line = remove it entirely. It was never persisted,
           so this is a client-only discard (no DeleteLines call) and there is no pristine
           snapshot to revert to - mirrors deleteSelected's localOnly splice. */
        function discardNewLine(line) {
            if (!line) return;
            if (editing && editing.rowId === line.rowId) { editing = null; detachActiveEditor(); }
            if (morePopoverFor === line.rowId) { morePopoverFor = null; closeDialogs(); }
            var i = lines.indexOf(line);
            if (i >= 0) lines.splice(i, 1);
            render();
        }

        /* Seed every M_MovementLine column (from the cached columnMeta) on a new line so
           the VO carries all columns; explicit defaults already set are preserved. */
        function seedAllColumns(v) {
            for (var col in columnMeta) {
                if (!columnMeta.hasOwnProperty(col)) continue;
                if (v[col] === undefined) v[col] = null;
            }
            if (parent) v.M_Movement_ID = parent.M_Movement_ID;
        }

        /* ---------- document kind ----------
           This panel serves ONE kind of document, so it simply says "Material Transfer".
           The functions are kept so every document-flavoured string still goes through
           one place: a site that translates VAS_247_DocMovement changes the whole panel
           at once. */
        function docNoun() {
            return lbl("VAS_247_DocMovement", "Material Transfer");
        }

        /* Substitutes the document name into a message carrying a {0} placeholder. A site
           that has customised the AD_Message without the placeholder simply keeps its own
           wording — the replace is then a no-op rather than an error. */
        function docMsg(key, def) {
            return String(lbl(key, def)).replace(/\{0\}/g, docNoun());
        }

        /* The panel heading and the section's accessible name, e.g. "Material Transfer
           Lines & Summary". Both come from ONE message so a translation can put the
           document name wherever its language needs it. */
        function docTitle() {
            // Its own key (17-Sep-2026): the heading must read "Material Transfer Lines &
            // Summary" whatever a site seeded for the document noun, so it no longer
            // goes through the {0} substitution.
            return lbl("VAS_247_LinesSummaryTitle", "Material Transfer Lines & Summary");
        }

        /* Re-label everything that names the document, and restate the subtitle from the
           loaded header. buildShell() builds the header before the movement data arrives,
           so render() calls this once parent is known, and clear() calls it to go back to
           the neutral wording. */
        function updateDocTypeLabels() {
            if (!$body) return;
            var title = docTitle();
            $body.find(".vas-mtl-panel__title").text(title);
            $body.find(".vas-mtl-panel").attr("aria-label", title);
            // No document type / number under the heading any more (17-Sep-2026): the
            // record above already states both.
        }

        /* ---------- shell ---------- */
        function buildShell() {
            $body.empty();
            var $panel = $('<section class="vas-mtl-panel" aria-label="' + esc(docTitle()) + '"></section>');

            var $header = $('<header class="vas-mtl-panel__header"></header>');
            $header.append('<div><h2 class="vas-mtl-panel__title">' + esc(docTitle()) + '</h2></div>');

            var $actions = $('<div class="vas-mtl-panel__actions"></div>');
            // Scan hidden for now (handler/markup kept so it can be re-enabled by
            // dropping the vas-mtl-is-hidden class).
            var $scanBtn = $('<button type="button" class="vas-mtl-btn vas-mtl-btn--outline vas-mtl-is-hidden" data-action="open-scan">' + icon("scan-line", "▭") +
                "<span>" + esc(lbl("VAS_247_Scan", "Scan")) + "</span></button>");
            $addBtn = $('<button type="button" class="vas-mtl-btn vas-mtl-btn--outline" data-action="add-line" title="' + esc(lbl("VAS_247_AddLine", "Add line")) + ' (Ctrl+Alt+N)">' + icon("plus", "+") +
                "<span>" + esc(lbl("VAS_247_AddLine", "Add line")) + "</span></button>");
            $saveBtn = $('<button type="button" class="vas-mtl-btn vas-mtl-btn--save vas-mtl-is-disabled" data-action="save-rows" title="' + esc(lbl("VAS_247_SaveRow", "Save row")) + ' (Ctrl+Alt+S)"></button>');
            $deleteBtn = $('<button type="button" class="vas-mtl-btn vas-mtl-btn--danger vas-mtl-is-disabled" data-action="delete-selected" title="' + esc(lbl("VAS_247_DeleteRecord", "Delete record")) + ' (Ctrl+Alt+D)" disabled>' +
                icon("trash", "🗑") + "<span>" + esc(lbl("VAS_247_DeleteRecord", "Delete record")) + ' <span class="vas-mtl-sel-count"></span></span></button>');
            $refreshBtn = $('<button type="button" class="vas-mtl-btn vas-mtl-btn--outline" data-action="refresh" title="' + esc(lbl("VAS_247_Refresh", "Refresh")) + ' (Ctrl+Alt+Q)">' +
                icon("refresh-cw", "↺") + "<span>" + esc(lbl("VAS_247_Refresh", "Refresh")) + "</span></button>");
            $actions.append($scanBtn, $addBtn, $saveBtn, $deleteBtn, $refreshBtn);
            $header.append($actions);
            $panel.append($header);

            var $table = $('<div class="vas-mtl-table" role="table"></div>');
            $table.append(buildHeadRow());
            $linesBody = $('<div class="vas-mtl-tbody"></div>');
            $table.append($linesBody);
            // No totals block (17-Sep-2026): the line count and total quantity are not
            // asked for on a movement, and the strip took the space of a line.
            $panel.append($table);
            // Server-side line pager (20/page): "X-Y of N" + prev/next.
            $pager = $('<div class="vas-mtl-linepager" style="display:none;"></div>');
            $pager.on("click", "[data-act=lp-prev]", function () { gotoLinePage(linePage - 1); });
            $pager.on("click", "[data-act=lp-next]", function () { gotoLinePage(linePage + 1); });
            $panel.append($pager);
            $body.append($panel);

            $header.on("click", "[data-action=open-scan]", openScanDialog);
            $header.on("click", "[data-action=add-line]", function () { addLine(); });
            $header.on("click", "[data-action=refresh]", function () { refreshLines(); });
            // Save on mousedown (not click): mousedown fires BEFORE the focused cell editor
            // blurs, so we can flush that pending edit ourselves and the action never gets
            // lost to a blur/commit re-render between mousedown and mouseup.
            $saveBtn.on("mousedown", function (e) { e.preventDefault(); flushAndSave(); });
            // Keyboard activation (Enter / Space) fires click with detail 0 and no
            // mousedown - handle that here so the button stays accessible, without
            // double-firing on a real mouse click (detail >= 1, already handled above).
            $saveBtn.on("click", function (e) { if (e.detail === 0) { flushAndSave(); } });
            $deleteBtn.on("click", deleteSelected);
        }

        function buildHeadRow() {
            var $row = $('<div class="vas-mtl-row vas-mtl-row--head" role="row"></div>');
            $selectAll = $('<input type="checkbox" aria-label="' + esc(lbl("VAS_247_SelectAll", "Select all lines")) + '" />');
            $row.append($('<div class="vas-mtl-cell vas-mtl-cell--check" role="columnheader"></div>').append($selectAll));
            $selectAll.on("change", function () {
                if (selectedCount() === lines.length) clearSelection();
                else for (var i = 0; i < lines.length; i++) lines[i]._sel = true;
                render();
            });
            $row.append('<div class="vas-mtl-cell" role="columnheader">' + esc(lbl("VAS_247_Product", "Product")) + "</div>");
            $row.append('<div class="vas-mtl-cell" role="columnheader">' + esc(lbl("VAS_247_Description", "Description")) + "</div>");
            $row.append('<div class="vas-mtl-cell" role="columnheader">' + esc(lbl("VAS_247_LocatorFrom", "From Locator")) + "</div>");
            $row.append('<div class="vas-mtl-cell" role="columnheader">' + esc(lbl("VAS_247_LocatorTo", "To Locator")) + "</div>");
            $row.append('<div class="vas-mtl-cell vas-mtl-cell--right" role="columnheader">' + esc(lbl("VAS_247_QtyUom", "Quantity / UOM")) + "</div>");
            $row.append('<div class="vas-mtl-cell vas-mtl-cell--more" role="columnheader" aria-label="' + esc(lbl("VAS_247_More", "More")) + '"></div>');
            return $row;
        }

        /* ---------- render ---------- */
        function render() {
            // The catalog dropdown must not outlive the primary cell that opened it.
            if (!(editing && editing.field === "product")) closeCatalog();
            markNewRecordHost();
            if (!parent || !parent.M_Movement_ID) {
                lastLockState = null; $body.hide();
                // A new, unsaved header shows a plain white panel - no message (clear).
                $emptyState.toggle(!newRecordMode);
                return;
            }
            $emptyState.hide(); $body.show();
            // Read-only movement (completed/void/closed): mark the panel so disabled
            // controls (checkbox, "...") show a not-allowed cursor via their (enabled)
            // parent cell - a disabled control ignores its own `cursor` in Chromium.
            var locked = !panelEditable();
            lastLockState = locked;   // what this paint reflects - see onTabDataStatus
            lastAddlLockState = !additionalInfoEditable();
            $body.toggleClass("vas-mtl-locked", locked);
            // The heading is built before the movement data arrives, so it is written
            // once the header is known.
            updateDocTypeLabels();

            $linesBody.empty();
            if (!lines.length) {
                $linesBody.append('<div class="vas-mtl-emptyrow">' + esc(lbl("VAS_247_NoLines", "No lines yet - use Add line")) + "</div>");
            } else {
                for (var i = 0; i < lines.length; i++) $linesBody.append(renderRow(lines[i]));
            }
            renderHeaderButtons();
            renderPager();
            checkStock();
        }

        /* ---------- VAS163 2026-12-24: "moving material with no quantity" warning ----------
           A warning only: the save stays with the server, which refuses it itself where the
           warehouse disallows negative inventory. */
        function stockKey(line) {
            var loc = +line.values.M_Locator_ID || 0, prd = +line.values.M_Product_ID || 0;
            if (!(loc > 0 && prd > 0)) return "";
            return loc + "_" + prd + "_" + (+line.values.M_AttributeSetInstance_ID || 0);
        }

        /* Ask, in one call, for every combination on the grid that has no answer yet, then
           paint what is known. Called by render(), so every route that puts a product or a
           From Locator on a line is covered. */
        function checkStock() {
            if (!parent || !parent.M_Movement_ID || !panelEditable()) return;
            var cache = noStock, items = [], keys = [];
            lines.forEach(function (l) {
                var key = stockKey(l);
                if (!key || cache[key] !== undefined) return;
                cache[key] = null;
                keys.push(key);
                items.push({
                    M_Locator_ID: +l.values.M_Locator_ID, M_Product_ID: +l.values.M_Product_ID,
                    M_AttributeSetInstance_ID: +l.values.M_AttributeSetInstance_ID || 0
                });
            });
            paintStockWarnings();
            if (!items.length) return;
            // A failed or empty answer is forgotten, so the next paint asks again.
            var forget = function () { keys.forEach(function (k) { if (cache[k] === null) delete cache[k]; }); };
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_247_MaterialTransferBottomPanel/GetStockOnHand",
                type: "POST", dataType: "json",
                data: { payload: JSON.stringify({ M_Movement_ID: parent.M_Movement_ID, Items: items }) },
                success: function (raw) {
                    if (cache !== noStock) return;   // another load since the call
                    var rows = (typeof raw === "string" && raw) ? jQuery.parseJSON(raw) : raw;
                    (rows || []).forEach(function (r) {
                        cache[r.M_Locator_ID + "_" + r.M_Product_ID + "_" + r.M_AttributeSetInstance_ID] = !(+r.QtyOnHand > 0);
                    });
                    forget();
                    // Painted into the rows as they stand: a re-render here would throw away
                    // the cell editor the user has moved on to.
                    paintStockWarnings();
                },
                error: function (err) { console.log(err); forget(); }
            });
        }

        /* "No stock available for <product> in Locator <From Locator>". Filled by split/join,
           so a "$" in a product or locator name is shown as typed. */
        function noStockText(line) {
            return String(lbl("VAS_247_NoStockInLocator", "No stock available for {0} in Locator {1}"))
                .split("{0}").join(line.display.productName || "")
                .split("{1}").join(locatorLabel(line, "M_Locator_ID", "locatorName"));
        }

        /* The note under each affected row, and a toast the first time an unsaved line
           lands on a locator without stock. */
        function paintStockWarnings() {
            if (!$linesBody || !panelEditable()) return;
            var toasts = [];
            lines.forEach(function (l) {
                var key = stockKey(l);
                var $row = $linesBody.find('[data-rowid="' + l.rowId + '"]');
                $row.find(".vas-mtl-row-warning").remove();
                if (!key || noStock[key] !== true) { if (!key || noStock[key] === false) l._stockWarned = ""; return; }
                var text = noStockText(l);
                $row.append($('<div class="vas-mtl-row-warning" role="alert" data-msgkey="VAS_247_NoStockInLocator"></div>').text(text));
                if ((l.status === "new" || l.dirty) && l._stockWarned !== key) {
                    l._stockWarned = key;
                    if (toasts.indexOf(text) < 0) toasts.push(text);
                }
            });
            toasts.forEach(showToast);
        }

        /* Server-side line pager: "Showing X-Y of N" on the left, "‹ P of Q ›" on the
           right. Shown whenever the movement has saved lines (even a single page). */
        function renderPager() {
            if (!$pager) return;
            var total = linesTotal || 0, size = linePageSize || 20;
            if (!total) { $pager.hide().empty(); return; }
            var pageCount = Math.max(1, Math.ceil(total / size));
            var start = linePage * size + 1;
            var end = Math.min(total, (linePage + 1) * size);
            var showing = lbl("VAS_247_Showing", "Showing") + " " + start + "–" + end + " " + lbl("VAS_247_Of", "of") + " " + total;
            var pageInfo = (linePage + 1) + " " + lbl("VAS_247_Of", "of") + " " + pageCount;
            $pager.html(
                '<span class="vas-mtl-linepager__showing">' + esc(showing) + "</span>" +
                '<div class="vas-mtl-linepager__nav">' +
                '<button type="button" class="vas-mtl-attr-pagebtn" data-act="lp-prev"' + (linePage <= 0 ? " disabled" : "") +
                ' aria-label="' + esc(lbl("VAS_247_Prev", "Previous")) + '">' + icon("chevron-left", "‹") + "</button>" +
                '<span class="vas-mtl-linepager__info">' + esc(pageInfo) + "</span>" +
                '<button type="button" class="vas-mtl-attr-pagebtn" data-act="lp-next"' + (linePage >= pageCount - 1 ? " disabled" : "") +
                ' aria-label="' + esc(lbl("VAS_247_Next", "Next")) + '">' + icon("chevron-right", "›") + "</button>" +
                "</div>"
            ).show();
        }

        /* Sync the pager + totals state from a save/delete response (which returns the
           refreshed page). */
        function applyLinePaging(res) {
            if (!res) return;
            if (typeof res.LinesTotal === "number") linesTotal = res.LinesTotal;
            if (typeof res.LinePage === "number") linePage = res.LinePage;
            if (res.LinePageSize) linePageSize = +res.LinePageSize || linePageSize;
            if (typeof res.TotalQty === "number") totalQty = res.TotalQty;
        }

        /* Refresh button / Ctrl+Alt+Q: re-read the current page from the server. A reload
           throws away every line the user has not saved, so with unsaved work on the page
           (a picked product, an edited line) the refresh is BLOCKED with a message, the way
           VAS_074 does it (30-Sep-2026): the user saves or discards first, then refreshes.
           A value typed into a cell that is still open counts too, so it is committed
           before the check. The earlier Save / Discard / Cancel question is gone. */
        function refreshLines() {
            if (!parent || !parent.M_Movement_ID) return;
            flushActiveEdit();
            if (unsavedLines().length) { showToast(lbl("VAS_247_SaveBeforeRefresh", "Save or discard your changes before refreshing")); return; }
            $self.fetchData(parent.M_Movement_ID, linePage);
        }

        /* Load another page of saved lines. Guards unsaved work so a page change never
           silently discards a new/edited row. */
        function gotoLinePage(p) {
            if (!parent || !parent.M_Movement_ID) return;
            var pageCount = Math.max(1, Math.ceil((linesTotal || 0) / (linePageSize || 20)));
            if (p < 0) p = 0; if (p > pageCount - 1) p = pageCount - 1;
            if (p === linePage) return;
            if (unsavedLines().length) { showToast(lbl("VAS_247_SavePageFirst", "Save or discard your changes before changing page")); return; }
            $self.fetchData(parent.M_Movement_ID, p);
        }

        /* The totals block is gone (17-Sep-2026). renderTotals / refreshSummary stay as
           no-op entry points so the load / save / delete / callout paths that call them
           need no change; the server still sends TotalQty, which nothing reads now. */
        function renderTotals() { }
        function refreshSummary() { }

        /* The base-unit quantity a line currently stands for. A callout writes MovementQty
           whenever it runs; until then (a quantity typed but not yet tabbed out) the
           entered figure is the best available statement of it. */
        function liveBaseQty(line) {
            var mq = +lineVal(line, "MovementQty");
            if (mq) return mq;
            return +line.values.QtyEntered || 0;
        }

        /* Re-reads the M_Movement header record from the DB so the VIS framework status
           bar reflects anything MMovementLine.Save() rolled up. curTab.dataRefresh() is the
           mTab-level wrapper: it resolves currentRow, calls gridTable.dataRefresh(rowIndex)
           to fetch the fresh row, then setCurrentRow(n, true), which fires
           fireDataStatusChanged and updates the status bar. Calling
           gridTable.dataRefresh() directly skips the status event and leaves the bar stale. */
        function refreshHeaderRecord() {
            if ($self.curTab && typeof $self.curTab.dataRefresh === "function") {
                $self.curTab.dataRefresh();
            }
        }

        /* The panel is editable only while the movement can still take line changes -
           server-computed IsEditable = !Processed && DocStatus NOT IN (CO, CL, VO, RE).
           When false the whole panel is read-only: no Add / Save / Delete and no cell edit. */
        /* Doc statuses that end the movement's editable life - the same set the server uses
           for IsEditable (DocStatus NOT IN (CO, CL, VO, RE)). */
        var LOCKED_DOC_STATUS = { CO: 1, CL: 1, VO: 1, RE: 1 };

        /* Whether the movement the panel is showing is locked RIGHT NOW, read off the
           hosting GridTab: true / false, or null when the tab cannot say. parent.IsEditable
           is only a SNAPSHOT taken when the panel last fetched; completing / closing the
           movement from the tab's own toolbar changes DocStatus without the panel
           reloading. Mirrors VAS_074 / VAS_249. */
        function liveDocLocked() {
            var t = $self.curTab;
            if (!t) return null;
            try {
                var tabId = (typeof t.getRecord_ID === "function") ? (+t.getRecord_ID() || 0) : 0;
                var panelId = +(parent && parent.M_Movement_ID) || 0;
                if (tabId > 0 && panelId > 0 && tabId !== panelId) return null;
                if (typeof t.getIsProcessed === "function" && t.getIsProcessed()) return true;
                if (typeof t.getValueAsString !== "function") return null;
                var st = $.trim(t.getValueAsString("DocStatus") || "");
                if (!st) return null;
                return !!LOCKED_DOC_STATUS[st.toUpperCase()];
            } catch (e) { if (window.console) console.log(e); return null; }
        }

        /* The panel is editable only while the movement can still take line changes -
           server-computed IsEditable, overridden by the tab's live status when it has one.
           When false the whole panel is read-only: no Add / Save / Delete and no cell edit. */
        function panelEditable() {
            if (!parent) return false;
            var locked = liveDocLocked();
            if (locked !== null) return !locked;
            return !!parent.IsEditable;
        }

        /* The movement's DocStatus RIGHT NOW: the hosting tab's value when it is sitting
           on the record the panel shows, else the snapshot from the last load. "" when
           neither can say. */
        function liveDocStatus() {
            var t = $self.curTab;
            try {
                var tabId = (t && typeof t.getRecord_ID === "function") ? (+t.getRecord_ID() || 0) : 0;
                var panelId = +(parent && parent.M_Movement_ID) || 0;
                if (t && typeof t.getValueAsString === "function" && !(tabId > 0 && panelId > 0 && tabId !== panelId)) {
                    var st = $.trim(t.getValueAsString("DocStatus") || "");
                    if (st) return st.toUpperCase();
                }
            } catch (e) { if (window.console) console.log(e); }
            return String((parent && parent.DocStatus) || "").toUpperCase();
        }

        /* Additional Info can be changed while the movement is DRAFTED or IN PROGRESS
           (25-Sep-2026; In Progress added 30-Sep-2026). Completed, Closed, Voided,
           Reversed, Invalid, Approved - any other status - the modal opens for reading: no
           field can be set, changed or cleared. A status nobody can state is not taken as
           a lock. */
        function additionalInfoEditable() {
            if (!panelEditable()) return false;
            var st = liveDocStatus();
            return !st || st === "DR" || st === "IP";
        }

        /* Lock state the panel was last PAINTED for (set by render). lastAddlLockState is
           the same for the Additional Info rule (additionalInfoEditable). */
        var lastLockState = null, lastAddlLockState = null;

        function isTabInserting() {
            var t = $self.curTab, gt = t && t.gridTable;
            try { return !!(gt && typeof gt.getIsInserting === "function" && gt.getIsInserting()); }
            catch (e) { return false; }
        }

        /* The hosting tab's data status changed: New Record clears the panel (the framework
           never tells a tab panel about it); a doc action run from the header flips the lock
           and the panel repaints on that transition only. */
        function onTabDataStatus() {
            if (isTabInserting()) {
                if (parent || ($body && $body.is(":visible"))) $self.clear(true);
                return;
            }
            if (!parent) return;
            // Additional Info locks sooner than the grid (anything past Drafted). A status
            // move that crosses only THAT line - Prepare, say - leaves the grid alone but
            // must not leave an editable modal open, so an open one is closed (its edits
            // stay on the line, as Done would leave them) and reopens read-only.
            var addlLocked = !additionalInfoEditable();
            if (lastAddlLockState !== null && addlLocked !== lastAddlLockState) {
                lastAddlLockState = addlLocked;
                if (morePopoverFor) { closeDialogs(); render(); }
            }
            var locked = !panelEditable();
            if (lastLockState === null || locked === lastLockState) return;
            closeDialogs();
            try { if (window.VIS && VIS.AttributeControl && VIS.AttributeControl.close) VIS.AttributeControl.close(); } catch (e) { }
            editing = null;
            render();
            if (locked) {
                showToast(docMsg("VAS_247_DocLockedNow",
                    "This {0} is no longer editable - the lines are now read-only"));
            }
        }
        /* Registered on the GridTab by startPanel, released by dispose. */
        this.tabDataListener = { dataStatusChanged: function (e) { onTabDataStatus(e); } };

        /* Returns true when the parent header tab has unsaved changes — the user has
           edited a header field without saving, or the header record is brand-new.
           gridTable.rowChanged holds the ROW INDEX of the dirty row (>= 0), or -1 when
           there are none. Using >= 0 (not a truthiness test) is critical: -1 is truthy in
           JavaScript, so !!rowChanged would fire false positives on every operation even
           with a clean header. getIsInserting() covers the new-record case. */
        function isHeaderDirty() {
            var gt = $self.curTab && $self.curTab.gridTable;
            if (!gt) return false;
            return (gt.rowChanged >= 0) || (typeof gt.getIsInserting === "function" && !!gt.getIsInserting());
        }

        function renderHeaderButtons() {
            var n = unsavedLines().length;
            var locked = !panelEditable();
            $addBtn.removeClass("vas-mtl-is-hidden");
            $saveBtn.removeClass("vas-mtl-is-hidden");
            var plural = n > 1 ? lbl("VAS_247_PluralS", "s") : "";
            var countTxt = n > 0 ? " (" + n + ")" : "";
            $saveBtn.html(icon("hard-drive", "💾") + "<span>" + esc(lbl("VAS_247_SaveRow", "Save row")) + plural + countTxt + "</span>");
            var sc = selectedCount();
            $deleteBtn.find(".vas-mtl-sel-count").text(sc > 0 ? "(" + sc + ")" : "");
            if ($selectAll) $selectAll.prop("checked", lines.length > 0 && sc === lines.length).prop("disabled", locked);
            // Save button: HTML-disable only when the document is locked, so that mousedown
            // still fires when n === 0 (the user is editing a field that hasn't been
            // committed yet). The muted look uses the CSS class only. Without this, clicking
            // Save while a field is in edit mode takes two clicks: the first is swallowed by
            // the disabled attribute.
            $saveBtn.prop("disabled", locked).toggleClass("vas-mtl-is-disabled", locked || n === 0);
            VAS.PanelUtil.applyButtonState([
                { $el: $addBtn, disabled: locked, disabledCls: "vas-mtl-is-disabled" },
                { $el: $deleteBtn, disabled: sc === 0 || locked, disabledCls: "vas-mtl-is-disabled" },
                { $el: $refreshBtn, disabled: false, disabledCls: "vas-mtl-is-disabled" }
            ]);
        }

        function renderRow(line) {
            var v = line.values;
            var $row = $('<div class="vas-mtl-row vas-mtl-row--line" role="row" data-rowid="' + line.rowId + '"></div>');
            if (line._sel) $row.addClass("is-selected");
            if (line.status === "new" || line.dirty) $row.addClass("is-unsaved");

            // Read-only movement (completed/void/closed): the row can't be deleted, so its
            // selection checkbox is disabled too.
            var cb = $('<input type="checkbox" />').prop("checked", !!line._sel).prop("disabled", !panelEditable());
            cb.on("change", function () { line._sel = this.checked; renderHeaderButtons(); $row.toggleClass("is-selected", this.checked); });
            $row.append($('<div class="vas-mtl-cell vas-mtl-cell--check" role="cell"></div>').append(cb));

            // Clicking anywhere on the row toggles its selection checkbox, so the whole
            // record is easy to pick (e.g. for delete). Clicks that land on an interactive
            // control - the editable field inputs, the locator / UOM selects, the "..." and
            // attribute buttons, or the checkbox itself - keep their own behaviour and must
            // NOT also toggle selection.
            $row.on("click", function (e) {
                if (!panelEditable()) return;   // checkbox is disabled on a locked movement
                if ($(e.target).closest("input, select, textarea, button, a, [role=button], .vas-mtl-attr-link").length) return;
                line._sel = !line._sel;
                cb.prop("checked", line._sel);
                $row.toggleClass("is-selected", line._sel);
                renderHeaderButtons();
            });

            $row.append(renderPrimaryCell(line));
            $row.append(renderEditableCell(line, "description", v.Description, lbl("VAS_247_AddDescription", "Add description…"), { maxLength: colFieldLength("Description") }));
            $row.append(renderLocatorCell(line, "locator", "M_Locator_ID", "locatorName"));
            $row.append(renderLocatorCell(line, "locatorTo", "M_LocatorTo_ID", "locatorToName"));
            $row.append(renderQtyUomCell(line));
            $row.append(renderMoreCell(line));

            // Per-row inline validation error (set by validateUnsaved on Save) - shown as a
            // red label on the row itself instead of a global toast, so each failing record
            // in a multi-row save is flagged in place.
            if (line._error) {
                $row.addClass("is-invalid")
                    .append('<div class="vas-mtl-row-error" role="alert">' + esc(line._error) + "</div>");
            }
            // Re-apply the per-row spinner after a re-render so an in-flight save (or
            // callout) keeps its indicator even if render() rebuilds the rows.
            if (line._busy || line._saving) $row.addClass("is-busy").append(rowSpinHtml(line._saving ? lbl("VAS_247_Saving", "Saving…") : lbl("VAS_247_Calculating", "Calculating…")));
            return $row;
        }

        /* A movement line has one kind of primary value: a product. M_MovementLine has no
           C_Charge_ID, so unlike VAS_240 there is no product/charge alternation - the
           function is kept as the single place the primary field is named. */
        function primaryField(line) { return "product"; }
        function primaryValue(line) { return line.display.productName || ""; }

        /* Resting (non-editing) cell value. Rendered as a borderless, read-only <input> -
           identical styling to the edit control - so the cell never swaps <p> <-> <input>
           (no layout fluctuation) and shows no border until focused. Clicking it enters
           edit mode exactly like the old <p> did. */
        function dispInput(line, field, text, opts) {
            opts = opts || {};
            var editable = panelEditable();   // live tab status first, then the snapshot
            // draggable=false stops the browser starting a text-drag on the readonly input
            // (which flashes the "not-allowed" / no-drop cursor while dragging).
            var $i = $('<input type="text" readonly tabindex="-1" draggable="false" class="vas-mtl-cell-edit__input vas-mtl-cell-disp" />');
            $i.val(text || "");
            if (opts.placeholder) $i.attr("placeholder", opts.placeholder);
            if (opts.align === "right") $i.css("text-align", "right");
            if (opts.cls) $i.addClass(opts.cls);
            $i.attr("title", text || "");
            if (editable && !opts.readOnly) $i.on("click", function () { startEdit(line, field); });
            else {
                $i.addClass("vas-mtl-cell-disp--ro");
                // A COLUMN-level read-only field is rendered DISABLED, not just readonly:
                // `readonly` has no effect on a <select> and a plain readonly text cell still
                // looks editable, so disable + grey it so it is clearly locked and
                // browser-enforced. (A whole-document lock keeps the lighter readonly look;
                // that path leaves opts.readOnly unset.)
                if (opts.readOnly) $i.prop("disabled", true);
            }
            return $i;
        }

        function renderPrimaryCell(line) {
            var editable = panelEditable();   // live tab status first, then the snapshot
            var isEditing = editing && editing.rowId === line.rowId && editing.field === "product";
            var cell = $('<div class="vas-mtl-cell vas-mtl-cell--product" role="cell"></div>');
            var wrap = $('<div class="vas-mtl-cell-edit"></div>');
            if (isEditing) wrap.addClass("is-editing");
            cell.append(wrap);

            if (isEditing) {
                var inner = $('<div style="position:relative"></div>');
                wrap.append(inner);
                var $inp = $('<input type="text" class="vas-mtl-cell-edit__input" />');
                $inp.val(line.display.productName);
                $inp.data("vasOrig", $inp.val());   // what Ctrl+Alt+Z reverts typed text to
                $inp.attr("placeholder", lbl("VAS_247_SearchProduct", "Search product…"));
                $inp.on("input", function () { scheduleCatalog($(this).val(), inner, line, $inp); });
                $inp.on("blur", function (e) {
                    if (e.relatedTarget && $(e.relatedTarget).attr("data-catalog-item") === "true") return;
                    commitPrimary(line, "product", $inp.val());
                });
                $inp.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "Tab") { e.preventDefault(); advanceField(line, "product", $inp.val(), e.shiftKey ? -1 : 1); return; }
                    if (e.key === "ArrowDown") { e.preventDefault(); setHighlight(catalog.highlight + 1); return; }
                    if (e.key === "ArrowUp") { e.preventDefault(); setHighlight(catalog.highlight - 1); return; }
                    if (e.key === "Enter") {
                        if (catalog.results.length > 0) { e.preventDefault(); commitCatalogItem(line, catalog.results[Math.min(catalog.highlight, catalog.results.length - 1)]); return; }
                        $inp.blur(); return;
                    }
                    if (e.key === "Escape") { editing = null; render(); }
                });
                inner.append($inp);
                resetCatalog($inp.val(), inner, line, $inp);
                setTimeout(function () { $inp.focus(); }, 0);
            } else {
                wrap.append(dispInput(line, "product", primaryValue(line), { placeholder: lbl("VAS_247_AddProduct", "Add product…") }));
                // No product code under the name (17-Sep-2026): the full "name (key)"
                // stays in the catalog row's tooltip for telling look-alikes apart.
                // For a product carrying (or able to carry) an attribute set, show the
                // attribute-set-instance description as a clickable sub-line. Clicking it
                // opens the attribute control instead of editing the product name, so the
                // click must not bubble to the cell handler.
                if (line.values.M_Product_ID > 0 && (line.display.attrName || line.display.hasAttributeSet)) {
                    // No instance yet: "Set Attribute" while the line is unsaved (new or
                    // edited), a plain "---" once it is saved (07-Oct-2026); clicking either
                    // still opens the picker.
                    var hasAttr = !!line.display.attrName;
                    var attrTxt = hasAttr ? line.display.attrName
                        : ((line.status === "new" || line.dirty) ? lbl("VAS_247_SetAttributeLabel", "Set Attribute") : "---");
                    var $attr = $('<span class="vas-mtl-attr-link"></span>').text(attrTxt)
                        .attr("title", hasAttr ? attrTxt : lbl("VAS_247_SetAttribute", "Set attribute…"));
                    if (!hasAttr) $attr.addClass("vas-mtl-attr-link--empty");
                    // Clickable only when the movement is editable AND the product actually
                    // carries an attribute set. On a read-only movement, or on a saved line
                    // whose product no longer has a set defined (but still carries an old
                    // instance, so AttrName is set), the attribute is informational only.
                    if (editable && productHasAttributeSet(line)) {
                        // mousedown + preventDefault (as VAS_074): a plain click while a cell
                        // editor is focused blurs -> re-renders the row and eats the click.
                        $attr.on("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); openAttrDialog(line); });
                        $attr.on("click", function (e) { e.stopPropagation(); if (e.detail === 0) openAttrDialog(line); });
                    }
                    else $attr.addClass("vas-mtl-attr-link--disabled");
                    wrap.append($attr);
                }
            }
            return cell;
        }

        /* VAS163 2026-12-07: the resting Description is shown in a <div> rather than the readonly
           <input> dispInput builds, because an input cannot wrap: the text runs onto a second
           line and is cut with an ellipsis after it (full text in the tooltip); line breaks the
           user typed are kept (CSS pre-line). An empty cell shows its placeholder through CSS
           (:empty::before + data-placeholder). The click-to-edit / read-only state is taken from
           dispInput, so both stay in step. */
        function dispWrapText(line, field, text, placeholder) {
            var $i = dispInput(line, field, text, { placeholder: placeholder });
            var $d = $('<div class="vas-mtl-cell-disp vas-mtl-cell-disp--wrap"></div>')
                .attr({ title: text || "", "data-placeholder": placeholder || "", "data-msgkey": "VAS_247_AddDescription" });
            if (text) $d.text(text);
            if ($i.hasClass("vas-mtl-cell-disp--ro")) $d.addClass("vas-mtl-cell-disp--ro");
            else $d.on("click", function () { startEdit(line, field); });
            return $d;
        }

        /* VAS163 2026-12-07: the Description editor (a textarea) follows its text: one line,
           growing to two, then it scrolls (CSS max-height). Shift+Enter adds a line break
           (renderEditableCell); the caret opens at the end of the text - a focused textarea
           would start at position 0, unlike an input. */
        function autoGrowText($t) {
            var fit = function () {
                var el = $t[0];
                el.style.height = "auto";
                el.style.height = (el.scrollHeight + (el.offsetHeight - el.clientHeight)) + "px";
            };
            $t.on("input", fit);
            $t.one("focus", function () { var n = $t.val().length; this.setSelectionRange(n, n); });
            setTimeout(fit, 0);
        }

        function renderEditableCell(line, field, value, placeholder, opts) {
            opts = opts || {};
            var editable = panelEditable();   // live tab status first, then the snapshot
            var cell = $('<div class="vas-mtl-cell' + (opts.align === "right" ? " vas-mtl-cell--right" : "") + '" role="cell"></div>');
            var wrap = $('<div class="vas-mtl-cell-edit"></div>');
            var isEditing = editing && editing.rowId === line.rowId && editing.field === field;
            if (isEditing) wrap.addClass("is-editing");
            cell.append(wrap);

            if (isEditing) {
                // VAS163 2026-12-07: the Description wraps onto the next line while it is typed (a textarea
                // that grows with its text; Enter commits, Shift+Enter adds a line break).
                var $inp = field === "description"
                    ? $('<textarea rows="1" class="vas-mtl-cell-edit__input vas-mtl-cell-edit__textarea"></textarea>')
                    : $('<input type="text" class="vas-mtl-cell-edit__input" />');
                $inp.val(opts.amount ? fmtAmtInput(value, QTY_PRECISION) : (value || ""));
                $inp.data("vasOrig", $inp.val());   // what Ctrl+Alt+Z reverts typed text to
                $inp.attr("placeholder", placeholder || "");
                if (opts.maxLength > 0) $inp.attr("maxlength", opts.maxLength);   // AD_Column.FieldLength cap
                if (opts.align === "right") $inp.css("text-align", "right");
                if (opts.amount) bindAmountInput($inp, QTY_PRECISION);
                $inp.on("blur", function () { commitField(line, field, opts.amount ? parseNum($inp.val()) : $inp.val()); editing = null; render(); });
                $inp.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "Tab") { e.preventDefault(); advanceField(line, field, opts.amount ? parseNum($inp.val()) : $inp.val(), e.shiftKey ? -1 : 1); return; }
                    if (e.key === "Enter" && !(e.shiftKey && field === "description")) { e.preventDefault(); $inp.blur(); }   // Shift+Enter: a line break in the Description
                    if (e.key === "Escape") { editing = null; render(); }
                });
                wrap.append($inp);
                if (field === "description") autoGrowText($inp);
                setTimeout(function () { $inp.focus(); }, 0);
            } else {
                var disp = opts.amount ? (value ? fmtQty(value) : "") : (value || "");
                // VAS163 2026-12-07: the resting Description wraps onto a second line (see dispWrapText).
                wrap.append(field === "description" ? dispWrapText(line, field, disp, placeholder)
                    : dispInput(line, field, disp, { align: opts.align, placeholder: placeholder }));
            }
            return cell;
        }

        /* A locator cell: a real M_Locator dropdown, options filtered to this line's
           context (the M_Locator_ID AD_Val_Rule). Renders with what is cached now, then
           refines in place once the per-row list arrives.
           The list is deliberately NOT scoped to a single warehouse: a movement crosses
           warehouses, and the destination bin usually belongs to a different one - which
           is why each option is labelled "WAREHOUSE - NAME" by the server. */
        function renderLocatorCell(line, field, valueKey, displayKey) {
            var editable = panelEditable();   // live tab status first, then the snapshot
            var ro = isColumnReadOnly(line, valueKey);
            var cell = $('<div class="vas-mtl-cell" role="cell"></div>');
            var wrap = $('<div class="vas-mtl-cell-edit"></div>');
            var isEditing = editing && editing.rowId === line.rowId && editing.field === field && !ro;
            if (isEditing) wrap.addClass("is-editing");
            cell.append(wrap);

            if (isEditing) {
                var $sel = $('<select class="vas-mtl-cell-edit__select"></select>');
                fillLocatorOptions($sel, line, valueKey, displayKey);
                ensureRowLookups(line, function () {
                    if (editing && editing.rowId === line.rowId && editing.field === field && $sel.closest("body").length)
                        fillLocatorOptions($sel, line, valueKey, displayKey);
                });
                $sel.on("change", function () {
                    var id = parseInt($sel.val(), 10) || 0;
                    // The cell names the locator by its NAME (as a loaded line does), not by
                    // the option's warehouse-prefixed label.
                    var list = rowLocatorList(line, valueKey), nm = "";
                    for (var i = 0; i < list.length; i++) if (list[i].M_Locator_ID === id) { nm = list[i].LocatorName || list[i].Value || list[i].Name; break; }
                    setLocator(line, valueKey, displayKey, id, nm || $sel.find("option:selected").text());
                });
                $sel.on("blur", function () { editing = null; render(); });
                $sel.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "Tab") { e.preventDefault(); advanceField(line, field, parseInt($sel.val(), 10), e.shiftKey ? -1 : 1); return; }
                    if (e.key === "Enter") $sel.blur();
                    if (e.key === "Escape") { editing = null; render(); }
                });
                wrap.append($sel);
                setTimeout(function () { $sel.focus(); }, 0);
            } else {
                wrap.append(dispInput(line, field, locatorLabel(line, valueKey, displayKey),
                    { placeholder: lbl("VAS_247_PickLocator", "Locator…"), readOnly: ro }));
            }
            return cell;
        }

        /* What a resting locator cell says: the locator's NAME, never its id. The display
           name is what was loaded or picked; a locator that reached the line by another
           route (a callout, the Additional Info modal, a patch) is named from the row's
           own filtered list, then the panel list. One the lists cannot name reads blank
           rather than as a number. */
        function locatorLabel(line, valueKey, displayKey) {
            var name = line.display[displayKey];
            if (name && !/^\d+$/.test(String(name).trim())) return name;
            var id = +line.values[valueKey] || 0;
            if (!(id > 0)) return "";
            var list = rowLocatorList(line, valueKey);
            for (var i = 0; i < list.length; i++) if (list[i].M_Locator_ID === id) return list[i].LocatorName || list[i].Value || list[i].Name || "";
            return locatorName(id) || "";
        }

        function renderQtyUomCell(line) {
            var v = line.values;
            var editable = panelEditable();   // live tab status first, then the snapshot
            var cell = $('<div class="vas-mtl-cell vas-mtl-cell--right" role="cell"></div>');
            var wrap = $('<div class="vas-mtl-cell-edit"></div>');
            var editQty = editing && editing.rowId === line.rowId && editing.field === "quantity";
            var uomRO = isColumnReadOnly(line, "C_UOM_ID");   // AD_Column.ReadOnlyLogic / IsReadOnly
            var editUom = editing && editing.rowId === line.rowId && editing.field === "uom" && !uomRO;
            if (editQty || editUom) wrap.addClass("is-editing");
            cell.append(wrap);

            // quantity (top)
            if (editQty) {
                var $q = $('<input type="text" class="vas-mtl-cell-edit__input" inputmode="decimal" />').val(fmtAmtInput(v.QtyEntered, QTY_PRECISION)).css("text-align", "right");
                $q.data("vasOrig", $q.val());   // what Ctrl+Alt+Z reverts typed text to
                var qLen = colFieldLength("QtyEntered"); if (qLen > 0) $q.attr("maxlength", qLen);   // AD_Column.FieldLength cap
                bindAmountInput($q, QTY_PRECISION);
                $q.on("blur", function () { commitField(line, "quantity", parseNum($q.val())); editing = null; render(); });
                $q.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "Tab") { e.preventDefault(); advanceField(line, "quantity", parseNum($q.val()), e.shiftKey ? -1 : 1); return; }
                    if (e.key === "Enter") $q.blur();
                    if (e.key === "Escape") { editing = null; render(); }
                });
                wrap.append($q);
                // Opens fully selected so typing replaces the figure outright.
                setTimeout(function () { $q.focus(); $q.select(); }, 0);
            } else {
                var hasQ = v.QtyEntered !== undefined && v.QtyEntered !== "" && +v.QtyEntered !== 0;
                wrap.append(dispInput(line, "quantity", hasQ ? fmtAmtInput(v.QtyEntered, QTY_PRECISION) : "",
                    { align: "right", placeholder: lbl("VAS_247_Qty", "Qty"), cls: "vas-mtl-qtyval", readOnly: isColumnReadOnly(line, "QtyEntered") }));
            }

            // UOM (bottom) — real editable C_UOM dropdown, options filtered to this line's
            // context (C_UOM_ID AD_Val_Rule). Render with what is cached now, then refine
            // in place once the per-row list arrives.
            if (editUom) {
                var $sel = $('<select class="vas-mtl-cell-edit__select"></select>');
                fillUomOptions($sel, line);
                ensureRowLookups(line, function () {
                    if (editing && editing.rowId === line.rowId && editing.field === "uom" && $sel.closest("body").length)
                        fillUomOptions($sel, line);
                });
                $sel.on("change", function () { setUom(line, parseInt($sel.val(), 10), $sel.find("option:selected").text()); });
                $sel.on("blur", function () { editing = null; render(); });
                $sel.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "Tab") { e.preventDefault(); advanceField(line, "uom", parseInt($sel.val(), 10), e.shiftKey ? -1 : 1); return; }
                    if (e.key === "Enter") $sel.blur();
                    if (e.key === "Escape") { editing = null; render(); }
                });
                wrap.append($sel);
                setTimeout(function () { $sel.focus(); }, 0);
            } else {
                // The resting unit is TEXT that wraps, not a one-line <input>
                // (25-Sep-2026, as VAS_249 / VAS_248): an input clips a unit longer than
                // its box, so a new line - where the unit is labelled before anything is
                // saved - showed a cut-off unit. The label is the unit's full name (model
                // side, 17-Sep-2026); clicking still opens the unit dropdown.
                var uomTxt = line.display.uomName || "";
                var $u = $('<div class="vas-mtl-uomtext"></div>')
                    .text(uomTxt || lbl("VAS_247_Uom", "UOM"))
                    .toggleClass("vas-mtl-uomtext--empty", !uomTxt)
                    .attr("title", uomTxt);
                if (editable && !uomRO) $u.on("click", function () { startEdit(line, "uom"); });
                else $u.addClass("vas-mtl-uomtext--ro");
                wrap.append($u);
            }
            return cell;
        }

        function renderMoreCell(line) {
            var editable = panelEditable();   // live tab status first, then the snapshot
            var cell = $('<div class="vas-mtl-cell vas-mtl-cell--more" role="cell" style="position:relative"></div>');
            // Undo affordance (↺). On a SAVED row with unsaved edits it reverts the row to
            // its last pristine snapshot; on a NEW (never-saved) row it removes the row
            // entirely (client-only discard - a new line has no snapshot to revert to).
            var canUndoEdits = line.status === "saved" && line.dirty && line._saved;
            var canDiscardNew = line.status === "new";
            if (editable && !line._saving && (canUndoEdits || canDiscardNew)) {
                var undoTitle = (canDiscardNew ? lbl("VAS_247_UndoNewLine", "Undo (remove line)") : lbl("VAS_247_UndoChanges", "Undo changes")) + " (Ctrl+Alt+Z)";
                var $undo = $('<button type="button" class="vas-mtl-undo-btn" title="' + esc(undoTitle) + '">' + icon("rotate-ccw", "↺") + "</button>");
                var undoAct = canDiscardNew ? discardNewLine : undoLine;
                // Act on mousedown + preventDefault (like Save): a single click while a cell
                // editor is focused would otherwise blur -> commit -> re-render and destroy
                // this button before its click fired, needing a second click. preventDefault
                // keeps the focused input from blurring; Undo discards the pending edit anyway.
                $undo.on("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); undoAct(line); });
                // Keyboard activation (Enter/Space) fires click with detail 0, no mousedown.
                $undo.on("click", function (e) { if (e.detail === 0) { e.stopPropagation(); undoAct(line); } });
                cell.append($undo);
            }
            var _addlCols = additionalInfoColumns(line);
            var _hasVisible = hasVisibleAdditionalFields(line, _addlCols);
            var _btnTitle = _hasVisible
                ? esc(lbl("VAS_247_More", "More"))
                : esc(lbl("VAS_247_NoAdditionalInfo", "No additional info for this line"));
            var $btn = $('<button type="button" class="vas-mtl-more-btn" title="' + _btnTitle + '">' + icon("more-horizontal", "⋯") + "</button>");
            if (morePopoverFor === line.rowId) $btn.addClass("is-open");
            // Blue while the line carries a value in any Additional Info field, white
            // otherwise (has-values, see CSS) - re-evaluated on every render, so it
            // follows what the modal holds.
            if (hasAdditionalValues(line, _addlCols)) $btn.addClass("has-values");
            // Disabled only when no additional-info field is visible for this line (the
            // same DisplayLogic check the modal runs). On a completed / closed movement
            // the button stays live (17-Sep-2026): the modal opens for READING, every
            // field read-only (buildDynField).
            $btn.prop("disabled", !_hasVisible);
            $btn.on("click", function (e) { e.stopPropagation(); openMoreDialog(line); });
            // Keyboard: Tab continues the row's tab chain. Enter / Space open the modal
            // explicitly - relying on the button's native click-on-Enter was unreliable
            // inside the grid (the keypress was swallowed before the synthetic click fired).
            $btn.on("keydown", function (e) {
                if (e.key === "Tab") { e.preventDefault(); advanceField(line, "more", null, e.shiftKey ? -1 : 1); return; }
                if (e.key === "Enter" || e.key === " " || e.key === "Spacebar" || e.keyCode === 13 || e.keyCode === 32) {
                    e.preventDefault(); e.stopPropagation(); openMoreDialog(line); return;
                }
            });
            cell.append($btn);
            return cell;
        }

        function openMoreDialog(line) {
            closeDialogs();
            // Past Drafted the modal opens for READING (additionalInfoEditable): every
            // field is built non-editable, and the footer holds the same single Done
            // button with a "View only" note above it (27-Sep-2026, as VAS_107).
            var isRO = !additionalInfoEditable();
            morePopoverFor = line.rowId;
            // Snapshot the line's editable state BEFORE any field is touched. Dynamic fields
            // commit live to line.values/display on change, so closing via the cross (Cancel)
            // must restore this snapshot to leave the record unchanged. Done keeps the edits.
            // Deep-copy so in-dialog edits can't mutate the snapshot.
            var moreSnapshot = {
                values: $.extend(true, {}, line.values),
                display: $.extend(true, {}, line.display),
                dirty: line.dirty,
                _error: line._error
            };
            var primaryName = line.display.productName || (lbl("VAS_247_Line", "Line") + " " + line.values.Line);

            var $backdrop = $('<div class="vas-mtl-dialog-backdrop" id="vasMtlMore"></div>');
            var $dialog = $('<div class="vas-mtl-dialog"></div>');
            $dialog.html(
                '<header class="vas-mtl-dialog__header"><div class="vas-mtl-dialog__header-row">' +
                '<h3 class="vas-mtl-dialog__title">' + esc(primaryName) + " - " + esc(lbl("VAS_247_AdditionalInfo", "Additional Info")) + "</h3>" +
                '<button type="button" class="vas-mtl-dialog__close" data-act="cancel-more" aria-label="' + esc(lbl("VAS_247_Close", "Close")) + '" title="' + esc(lbl("VAS_247_Close", "Close")) + '">' + icon("x", "✕") + "</button>" +
                "</div></header>" +
                '<div class="vas-mtl-dialog__body vas-mtl-more-body vas-mtl-more-grid" id="vasMtlMoreBody"></div>' +
                // The "View only" note at the bottom shows on a Completed / Closed movement only (23-Oct-2026).
                (isRO && (liveDocStatus() === "CO" || liveDocStatus() === "CL")
                    ? '<div class="vas-mtl-more-note" role="status">' + esc(lbl("VAS_247_DocViewOnly", "View only - this document is no longer editable")) + "</div>" : "") +
                '<footer class="vas-mtl-dialog__footer vas-mtl-dialog__footer--end">' +
                '<button type="button" class="vas-mtl-btn vas-mtl-btn--primary" data-act="close-more">' + esc(lbl("VAS_247_Done", "Done")) + "</button></footer>"
            );
            $backdrop.append($dialog);
            $("body").append($backdrop);

            var $mbody = $dialog.find("#vasMtlMoreBody");

            // Close only via Done (commit) or the X cross (cancel/discard). Never dismiss on
            // backdrop click — an outside click (e.g. on a framework lookup popup) must not
            // close the modal and lose in-flight edits. Both paths return focus to the row's
            // "..." button so Tab continues.
            function done() {
                // Read-only mode: nothing to commit - just close.
                if (!isRO) commitMorePopover();
                closeDialogs(); render(); focusMoreBtn(line);
            }
            // X = Cancel: discard everything changed in the modal and restore the line to
            // its pre-open snapshot. No mandatory validation — edits are thrown away.
            // In read-only mode nothing was changed, so just close.
            function cancel() {
                var l = isRO ? null : lineById(line.rowId);
                if (l) {
                    l.values = moreSnapshot.values;
                    l.display = moreSnapshot.display;
                    l.dirty = moreSnapshot.dirty;
                    l._error = moreSnapshot._error;
                }
                closeDialogs(); render(); focusMoreBtn(line);
            }
            $dialog.on("click", "[data-act=close-more]", done);
            $dialog.on("click", "[data-act=cancel-more]", cancel);
            // Enter / Space on Done must close even though the framework shell swallows the
            // native Enter event — wire it explicitly.
            $dialog.on("keydown", "[data-act=close-more]", function (e) {
                if (e.key === "Enter" || e.key === " " || e.key === "Spacebar" || e.keyCode === 13 || e.keyCode === 32) {
                    e.preventDefault(); e.stopPropagation(); done();
                }
            });
            $dialog.on("keydown", "[data-act=cancel-more]", function (e) {
                if (e.key === "Enter" || e.key === " " || e.key === "Spacebar" || e.keyCode === 13 || e.keyCode === 32) {
                    e.preventDefault(); e.stopPropagation(); cancel();
                }
            });
            // Field-group Show More/Less toggle (delegated so it survives a body rebuild).
            $dialog.on("click", "[data-act=fldgrp-toggle]", function (e) {
                e.preventDefault(); e.stopPropagation();
                toggleFieldGroup($(this).closest(".vas-mtl-fldgrp"));
            });

            // Building the curated fields is heavy (each FK builds a native VIS control +
            // lookup synchronously). Paint a spinner first, then build on the next tick so
            // the user sees a busy indicator rather than a frozen panel.
            $mbody.removeClass("vas-mtl-more-grid").addClass("vas-mtl-dialog__body--loading")
                .html('<div class="vas-mtl-dialog-loading"><span class="vas-mtl-dialog-spin" aria-label="' +
                    esc(lbl("VAS_247_Loading", "Loading…")) + '"></span></div>');
            setTimeout(function () {
                if (morePopoverFor !== line.rowId || !$mbody.parent().length) return;
                $mbody.removeClass("vas-mtl-dialog__body--loading").addClass("vas-mtl-more-grid").empty();
                primeLineContext(line);
                appendDynFields(line, $mbody);
                applyFieldGroups($mbody);
                if (!$mbody.children("[data-col]:not(.vas-mtl-dyn-hidden)").length)
                    $mbody.append('<p class="vas-mtl-empty-message">' +
                        esc(lbl("VAS_247_NoAdditionalInfo", "No additional info for this line")) + "</p>");
                $mbody.find("[data-col]:not(.vas-mtl-dyn-hidden)").find("input,select,textarea").first().focus();
            }, 0);
        }

        /* ---------- edit / commit ---------- */
        function startEdit(line, field) {
            if (!panelEditable()) return;             // completed/void/reversed/closed -> read-only
            if (line._saving) return;                 // row is being saved - locked until it returns
            if (fieldReadOnly(line, field)) return;   // AD_Column.ReadOnlyLogic / IsReadOnly
            if (blockedByDirtyHeader()) return;
            commitMorePopover(); morePopoverFor = null;
            editing = { rowId: line.rowId, field: field };
            if (field === "product") { catalog.term = ""; catalog.highlight = 0; }
            render();
        }

        function markDirty(line) { line.dirty = true; line._error = ""; }   // editing the row clears its inline error

        /* Loose value compare so re-committing the same value (e.g. clicking into a cell
           and tabbing out without typing) does NOT flag the line dirty - the Save button
           must reflect a GENUINE new/changed line only. */
        function sameVal(a, b) {
            return (a == null ? "" : String(a)) === (b == null ? "" : String(b));
        }

        /* The requisition line's quantity this movement line was raised against (0 where it
           has none). Read off the loaded row (VASMTLDISP_ReqQty, model side); a requisition
           line picked in the Additional Info modal is checked by the server on save. */
        function requisitionQty(line) {
            if (!(+lineVal(line, "M_RequisitionLine_ID") > 0)) return 0;
            return +lineVal(line, "VASMTLDISP_ReqQty") || 0;
        }
        function qtyExceedsMsg() {
            return lbl("VAS_247_QtyExceedsRequisition", "Movement quantity should be less than or equal to requisition quantity.");
        }

        function commitField(line, field, value) {
            var v = line.values, changed = false;
            if (field === "description") { if (!sameVal(v.Description, value)) { v.Description = value; changed = true; } }
            else if (field === "quantity") {
                var nq = value > 0 ? value : 0;
                // Held to the requisition line's quantity (17-Sep-2026): a larger figure is
                // refused on the spot, the line keeps the quantity it had, and the user is
                // told why. (Compared in the entered unit; the server compares base units.)
                var cap = requisitionQty(line);
                if (cap > 0 && nq > cap) { showToast(qtyExceedsMsg()); line._error = qtyExceedsMsg(); return; }
                if (!sameVal(v.QtyEntered, nq)) { v.QtyEntered = nq; changed = true; }
            }
            if (changed) markDirty(line);
            // A quantity change re-runs the line callout: MovementQty is the entered figure
            // converted into the product's base unit, so it is stale the moment the
            // quantity changes.
            if (changed && field === "quantity" && v.M_Product_ID > 0) runCallout(line, "QtyEntered");
        }

        function setUom(line, uomId, uomName) {
            if (sameVal(line.values.C_UOM_ID, uomId)) return;   // unchanged - no dirty / callout
            line.values.C_UOM_ID = uomId;
            line.display.uomName = uomName;
            markDirty(line);
            // Changing the unit changes what the entered quantity means, so the base-unit
            // MovementQty has to be recomputed.
            if (line.values.M_Product_ID > 0) runCallout(line, "C_UOM_ID");
        }

        /* Set one of the two locator columns. There is nothing to recompute - a locator
           does not affect quantity or unit - so no callout runs unless the dictionary
           configures one on the column (setDyn's path handles that case for the modal). */
        function setLocator(line, valueKey, displayKey, locatorId, locatorName) {
            if (sameVal(line.values[valueKey], locatorId)) return;
            line.values[valueKey] = locatorId;
            line.display[displayKey] = locatorId > 0 ? locatorName : "";
            markDirty(line);
            var m = columnMeta[valueKey];
            if (m && m.Callout) runCallout(line, valueKey);
            else render();
        }

        /* ---------- per-row context-filtered lookups (AD_Val_Rule) ----------
         * The UOM, locator and catalog controls load only values valid in the current
         * line's context: the column's AD_Val_Rule is resolved server-side against the
         * line's values + movement header + session context. The filtered lists are
         * cached on the line, keyed by product / attribute instance, so a dropdown
         * refines the moment the list arrives and is reused while context is unchanged;
         * it falls back to the panel-load lists until then. */

        /* Compact, val-rule-relevant subset of a line's values (scalar + set only, no free
           text) - small enough to ride a catalog GET query string. */
        function compactCtx(values) {
            var out = {};
            if (!values) return out;
            for (var k in values) {
                if (!values.hasOwnProperty(k)) continue;
                if (k === "Description") continue;
                var val = values[k];
                if (val === null || val === undefined || val === "") continue;
                if (typeof val === "object") continue;
                if (typeof val === "number" && val === 0) continue;
                out[k] = val;
            }
            return out;
        }

        function rowLookupSig(line) {
            var v = line.values;
            return (v.M_Product_ID || 0) + ":" + (v.M_AttributeSetInstance_ID || 0) + ":" + (v.M_Locator_ID || 0);
        }
        function rowUomList(line) {
            return (line._lk && line._lk.sig === rowLookupSig(line) && line._lk.uom) ? line._lk.uom : uomList;
        }
        /* The option list for ONE of the two locator columns: the per-row (val-rule
           filtered) copy when it has arrived, else the panel-load list. */
        function rowLocatorList(line, valueKey) {
            var isTo = valueKey === "M_LocatorTo_ID";
            var cached = line._lk && line._lk.sig === rowLookupSig(line)
                ? (isTo ? line._lk.locatorTo : line._lk.locator) : null;
            return cached || (isTo ? locatorToList : locatorList);
        }
        function fillUomOptions($sel, line) {
            var v = line.values, list = rowUomList(line), found = false;
            $sel.empty();
            for (var i = 0; i < list.length; i++) {
                // Full name ("Each"), not the symbol ("Ea") - 17-Sep-2026.
                var o = $("<option></option>").attr("value", list[i].C_UOM_ID).text(list[i].Name || list[i].Symbol);
                if (list[i].C_UOM_ID === v.C_UOM_ID) { o.prop("selected", true); found = true; }
                $sel.append(o);
            }
            // A unit already on the line that the val rule no longer returns is still shown,
            // so the cell states what is actually stored rather than silently re-pointing it.
            if (!found && v.C_UOM_ID > 0) $sel.prepend($("<option></option>").attr("value", v.C_UOM_ID).text(line.display.uomName || "").prop("selected", true));
        }
        function fillLocatorOptions($sel, line, valueKey, displayKey) {
            var v = line.values, list = rowLocatorList(line, valueKey), found = false;
            $sel.empty();
            for (var i = 0; i < list.length; i++) {
                // A locator with no label would render as an empty row; nothing to pick.
                if (!list[i].Name || !String(list[i].Name).trim()) continue;
                var o = $("<option></option>").attr("value", list[i].M_Locator_ID).text(list[i].Name);
                if (list[i].M_Locator_ID === v[valueKey]) { o.prop("selected", true); found = true; }
                $sel.append(o);
            }
            // No blank row (17-Sep-2026): both locators are mandatory on a line, and an
            // empty option read as a blank value in the list. A line that has no locator
            // yet opens on a disabled prompt so the first real bin is never shown as
            // though it were already chosen; a locator already on the line that the val
            // rule no longer returns is still shown, so the cell states what is stored.
            if (!found) {
                var has = v[valueKey] > 0;
                var prompt = valueKey === "M_LocatorTo_ID"
                    ? lbl("VAS_247_SelectLocatorToPrompt", "Select to locator…")
                    : lbl("VAS_247_SelectLocatorFromPrompt", "Select from locator…");
                // Hidden as well as disabled (25-Sep-2026): the prompt still captions the
                // closed control, but the open list offers real locators only - a disabled
                // prompt row in the list still read as a blank value.
                var cap = has ? locatorLabel(line, valueKey, displayKey) : "";
                if (!cap) cap = prompt;
                $sel.prepend($("<option></option>").attr("value", has ? v[valueKey] : 0)
                    .text(cap).prop("disabled", !has).prop("hidden", !has).prop("selected", true));
            }
        }

        /* Fetch (once, then cache) the UOM + locator lists valid for THIS line's context.
           cb() runs when the cache is ready (immediately when already cached). */
        function ensureRowLookups(line, cb) {
            if (!parent || !parent.M_Movement_ID) { if (cb) cb(); return; }
            var sig = rowLookupSig(line);
            if (line._lk && line._lk.sig === sig) {
                if (line._lk.loaded) { if (cb) cb(); return; }
                if (line._lk.loading) { if (cb) line._lk.cbs.push(cb); return; }
            }
            line._lk = { sig: sig, loading: true, loaded: false, uom: null, locator: null, locatorTo: null, cbs: cb ? [cb] : [] };
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_247_MaterialTransferBottomPanel/GetLookupData",
                type: "POST", dataType: "json",
                data: { payload: JSON.stringify({ M_Movement_ID: parent.M_Movement_ID, RowValues: compactCtx(line.values) }) },
                success: function (raw) {
                    var d = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (!line._lk || line._lk.sig !== sig) return;   // context moved on
                    line._lk.uom = (d && d.UomList) || null;
                    line._lk.locator = (d && d.LocatorList) || null;
                    line._lk.locatorTo = (d && d.LocatorToList) || null;
                    line._lk.loading = false; line._lk.loaded = true;
                    var cbs = line._lk.cbs || []; line._lk.cbs = [];
                    for (var j = 0; j < cbs.length; j++) cbs[j]();
                },
                error: function (err) { console.log(err); if (line._lk) line._lk.loading = false; }
            });
        }

        function commitMorePopover() {
            if (!morePopoverFor) return;
            // Dynamic fields commit themselves on change (see setDyn), so there is nothing
            // to scrape out of the DOM here. The function is kept as the single "the modal
            // is closing, settle its state" hook that startEdit / undo / save all call.
            var line = lineById(morePopoverFor);
            if (!line) return;
        }

        /* Tab order: product -> description -> from locator -> to locator -> quantity ->
           uom -> "..." -> save the row. */
        function advanceField(line, currentField, value, direction) {
            // Commit the current field's value (the selects and the "..." button carry none).
            if (currentField === "product") commitPrimary(line, currentField, value, true);
            else if (currentField === "description" || currentField === "quantity") commitField(line, currentField, value);

            var isPrimary = currentField === "product";
            var idx = isPrimary ? 0 : TAB_ORDER.indexOf(currentField);
            var nextIdx = idx + direction;
            // Skip read-only fields (e.g. a locator with a true AD_Column.ReadOnlyLogic).
            while (nextIdx >= 0 && nextIdx < TAB_ORDER.length) {
                var nf = TAB_ORDER[nextIdx];
                if (nf === "more") break;
                if (!fieldReadOnly(line, nf === "primary" ? "product" : nf)) break;
                nextIdx += direction;
            }
            if (nextIdx < 0) { editing = null; render(); return; }
            if (nextIdx >= TAB_ORDER.length) { saveThenAddLine(); return; }
            var nextField = TAB_ORDER[nextIdx];
            if (nextField === "more") {
                // The "..." cell is a button, not an editable cell - leave edit mode and move
                // keyboard focus to it so Enter / Space opens the more dialog.
                editing = null;
                render();
                focusMoreBtn(line);
                return;
            }
            var resolved = nextField === "primary" ? "product" : nextField;
            editing = { rowId: line.rowId, field: resolved };
            render();
        }

        /* Move keyboard focus to a row's "..." (More) button after a render. */
        function focusMoreBtn(line) {
            setTimeout(function () {
                var $b = $linesBody.find('[data-rowid="' + line.rowId + '"] .vas-mtl-more-btn');
                if ($b.length) $b.focus();
            }, 0);
        }

        /* ---------- line operations ---------- */
        function addLine() {
            if (!panelEditable()) { showToast(docMsg("VAS_247_NotEditable", "This {0} cannot take new lines")); return; }
            if (blockedByDirtyHeader()) return;
            var maxLine = 0;
            for (var i = 0; i < lines.length; i++) maxLine = Math.max(maxLine, lines[i].values.Line || 0);
            var line = {
                rowId: "r" + (++rowCounter), status: "new", dirty: true,
                _productType: "",
                values: {
                    M_MovementLine_ID: 0, Line: maxLine + 10, M_Product_ID: 0,
                    M_AttributeSetInstance_ID: 0, M_AttributeSetInstanceTo_ID: 0,
                    M_Locator_ID: 0, M_LocatorTo_ID: 0,
                    C_UOM_ID: 0, QtyEntered: 0, MovementQty: 0, Description: ""
                },
                display: {
                    productValue: "", productName: "", uomName: "",
                    locatorName: "", locatorToName: "", attrName: "", hasAttributeSet: false
                }
            };
            seedAllColumns(line.values);
            seedHeaderDateRequired(line);
            lines.unshift(line);
            editing = { rowId: line.rowId, field: "product" };
            catalog.term = ""; catalog.highlight = 0;
            render();
        }

        /* The line's Date Required from the header (17-Sep-2026, as VAS_240): the header's
           own date arrives as an ISO date (parent.DateRequired, model side) and is seeded
           under both names a line table may carry - DTD001_DateRequired (the DTD001
           module's) and a plain DateRequired. A name the table does not carry is dropped
           by the server; SaveLines applies the same default for a line that reaches it
           without one. Marked touched so the value is persisted exactly. */
        function seedHeaderDateRequired(line) {
            var iso = parent && parent.DateRequired;
            if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(String(iso))) return;
            var hdrDate = String(iso).slice(0, 10);
            var dateCols = ["DTD001_DateRequired", "DateRequired"];
            for (var dc = 0; dc < dateCols.length; dc++) {
                var dcol = dateCols[dc];
                if (line.values[dcol] != null && line.values[dcol] !== "") continue;
                line.values[dcol] = hdrDate;
                if (!line._dynTouched) line._dynTouched = {};
                line._dynTouched[dcol] = true;
            }
        }

        function lineById(id) { for (var i = 0; i < lines.length; i++) if (lines[i].rowId === id) return lines[i]; return null; }
        function selectedLines() { return lines.filter(function (l) { return l._sel; }); }
        function selectedCount() { return selectedLines().length; }
        function clearSelection() { for (var i = 0; i < lines.length; i++) lines[i]._sel = false; }
        /* A row counts as unsaved only once it names a product - a blank row the user
           added and abandoned must not keep the Save button lit. */
        function unsavedLines() { return lines.filter(function (l) { return !l._saving && (l.status === "new" || l.dirty) && l.values.M_Product_ID > 0; }); }

        /* Adding a line against an unsaved header would attach it to a record that does
           not exist yet, so every mutation is gated on this. */
        function blockedByDirtyHeader() {
            if (!isHeaderDirty()) return false;
            showToast(lbl("VAS_247_SaveHeaderFirst", "Please save the header record before adding lines."));
            return true;
        }

        /* ---------- catalog popover ---------- */
        function scheduleCatalog(term, inner, line, $inp) {
            catalog.term = term; catalog.highlight = 0;
            if (catalog.debounce) clearTimeout(catalog.debounce);
            catalog.debounce = setTimeout(function () { resetCatalog(term, inner, line, $inp); }, SEARCH_DEBOUNCE);
        }

        /* Build the popover container ONCE and bind handlers via delegation, so hover /
           arrow navigation only toggles a class and paging only appends new rows - the
           whole list is never rebuilt (that was the scroll jank). */
        function resetCatalog(term, inner, line, $inp) {
            catalog.term = term || ""; catalog.offset = 0; catalog.hasMore = true; catalog.results = []; catalog.seq++; catalog.highlight = 0;
            // Tear the previous list down FIRST - including its `loading` flag (ported from
            // VAS_249, 25-Sep-2026). A list re-rendered while its first page was still in
            // flight left `loading` true, and loadCatalogPage below then refused to fetch:
            // the new list sat on "Loading..." and no product could be picked - the
            // "frozen" product field after a save failed on insufficient stock.
            closeCatalog();
            catalog.$inp = $inp;   // kept so positionCatalog() can re-measure as rows load
            inner.find(".vas-mtl-catalog-popover").remove();
            // Mounted on <body> as a FIXED layer, not inside the cell: the root is a scroll
            // box and a container (layout containment), so a list inside it was clipped to
            // whatever height the bottom panel had left, and was a different size above
            // than below.
            catalog.$pop = $('<div class="vas-mtl-catalog-popover vas-mtl-catalog-popover--floating"></div>');
            catalog.side = null;   // below / above - chosen once per list, see positionCatalog
            // Keep focus in the search box on ANY press inside the list (a scrollbar drag
            // included), so the box's blur never tears the list down mid-gesture.
            catalog.$pop.on("mousedown", function (e) { e.preventDefault(); });
            catalog.$pop.on("scroll", function () {
                var el = this;
                if (catalog.hasMore && !catalog.loading && el.scrollTop + el.clientHeight >= el.scrollHeight - 40) loadCatalogPage(inner, line, $inp, false);
            });
            catalog.$pop.on("mousedown", ".vas-mtl-catalog-popover__item", function (e) {
                e.preventDefault();
                commitCatalogItem(line, catalog.results[+$(this).attr("data-idx")]);
            });
            catalog.$pop.on("mouseenter", ".vas-mtl-catalog-popover__item", function () { setHighlight(+$(this).attr("data-idx")); });
            $("body").append(catalog.$pop);
            // Follow the field while anything scrolls (the panel, the window) or resizes.
            $(window).on("resize.vasmtlcat", positionCatalog);
            document.addEventListener("scroll", onCatalogScroll, true);
            positionCatalog();
            setTimeout(positionCatalog, 0);   // the row is appended after this cell is built
            // Fire the server search immediately, even for an empty term: the server uses
            // LIKE '%' which returns all products, so the user sees the full list on first
            // click without having to type anything.
            catalog.$pop.html('<div class="vas-mtl-catalog__hint">' + esc(lbl("VAS_247_Loading", "Loading…")) + "</div>");
            loadCatalogPage(inner, line, $inp, true);
        }

        /* Place the (fixed, body-mounted) list against the product field. It opens BELOW
           the field; only when the viewport has no room for the full list there does it
           open ABOVE. Its size never depends on the side: the same width and the same
           maximum height (16.25em - the CSS figure, at the panel's own font size) either
           way. Only when NEITHER side can hold the full list is the height cut to the
           roomier side, so every row is still reachable by scrolling. The side is chosen
           once per list, so rows arriving (or a scroll) never flip it mid-use. */
        var CATALOG_MAX_EM = 16.25;   // keep in sync with .vas-mtl-catalog-popover max-height
        var CATALOG_MIN_W_EM = 22.5;  // readable width when the product column is narrow
        function positionCatalog() {
            if (!catalog.$pop || !catalog.$pop.length) return;
            var $inp = catalog.$inp;
            if (!$inp || !$inp.length || !$inp[0].getBoundingClientRect) return;
            // Not in the page: either still being built (render appends the row after the
            // cell - resetCatalog re-measures on the next tick) or already replaced (the
            // re-render that replaced it closes or rebuilds the list). Just stay unseen.
            if (!$inp.closest("body").length) { catalog.$pop.css("visibility", "hidden"); return; }
            var r = $inp[0].getBoundingClientRect();
            // Size in the PANEL's font (the grid is em-sized off a width-driven anchor),
            // so the list reads the same size as the row it drops from.
            var fs = 13;
            try {
                var anchor = ($root && $root.find(".vas-mtl-panel")[0]) || ($root && $root[0]);
                if (anchor) fs = parseFloat(window.getComputedStyle(anchor).fontSize) || fs;
            } catch (e) { }
            var vw = window.innerWidth || document.documentElement.clientWidth;
            var vh = window.innerHeight || document.documentElement.clientHeight;
            var GAP = 4, EDGE = 8;
            var fullH = Math.round(CATALOG_MAX_EM * fs);
            var width = Math.min(Math.max(r.width, Math.round(CATALOG_MIN_W_EM * fs)), vw - 2 * EDGE);
            var left = Math.min(Math.max(EDGE, r.left), vw - width - EDGE);
            var spaceBelow = vh - r.bottom - GAP;
            var spaceAbove = r.top - GAP;
            if (!catalog.side) {
                if (spaceBelow >= fullH) catalog.side = "below";
                else if (spaceAbove >= fullH) catalog.side = "above";
                else catalog.side = spaceAbove > spaceBelow ? "above" : "below";
            }
            var above = catalog.side === "above";
            var maxH = Math.max(0, Math.min(fullH, above ? spaceAbove : spaceBelow));
            // Scrolled out of the panel's visible area: hide rather than float over the
            // header or the form above.
            var visible = true;
            if ($root && $root.length && $root[0].getBoundingClientRect) {
                var rr = $root[0].getBoundingClientRect();
                visible = r.bottom > rr.top && r.top < rr.bottom;
            }
            catalog.$pop.css({
                "font-size": fs + "px",
                left: left + "px",
                width: width + "px",
                top: above ? "auto" : (r.bottom + "px"),
                bottom: above ? ((vh - r.top) + "px") : "auto",
                "max-height": maxH + "px",
                visibility: visible ? "" : "hidden"
            });
            catalog.$pop.toggleClass("vas-mtl-catalog-popover--above", above);
        }

        /* Capture-phase scroll listener (any scroller: the panel root, the window, a
           framework pane) - keeps the fixed list on its field. The list's own scroll is
           its paging, not a move. */
        function onCatalogScroll(e) {
            if (catalog.$pop && e && e.target === catalog.$pop[0]) return;
            positionCatalog();
        }

        /* Remove the catalog dropdown immediately (used on commit, before the row's busy
           opacity would make a still-open popover translucent). */
        function closeCatalog() {
            if (catalog.debounce) { clearTimeout(catalog.debounce); catalog.debounce = null; }
            if (catalog.$pop) { catalog.$pop.remove(); catalog.$pop = null; }
            $(window).off("resize.vasmtlcat");
            document.removeEventListener("scroll", onCatalogScroll, true);
            catalog.$inp = null; catalog.side = null;
            catalog.results = []; catalog.loading = false;
        }

        function loadCatalogPage(inner, line, $inp, isReset) {
            if (catalog.loading || (!catalog.hasMore && !isReset)) return;
            catalog.loading = true;
            var mySeq = catalog.seq;
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_247_MaterialTransferBottomPanel/SearchCatalog",
                type: "GET", dataType: "json",
                data: {
                    M_Movement_ID: parent.M_Movement_ID, query: catalog.term,
                    pageSize: CATALOG_PAGE_SIZE, offset: catalog.offset,
                    rowContext: JSON.stringify(compactCtx(line.values))
                },
                success: function (raw) {
                    // A reply for a list that has since been replaced leaves the newer list's
                    // loading flag alone (closeCatalog already reset it for a torn-down one).
                    if (mySeq !== catalog.seq) return;
                    if (!catalog.$pop) { catalog.loading = false; return; }
                    var items = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw; items = items || [];
                    var start = catalog.results.length;
                    catalog.results = catalog.results.concat(items);
                    catalog.offset += items.length;
                    catalog.hasMore = items.length === CATALOG_PAGE_SIZE;
                    catalog.loading = false;
                    appendCatalogRows(items, start);
                    if (start === 0) setHighlight(0);
                },
                error: function (err) { console.log(err); if (mySeq === catalog.seq) catalog.loading = false; }
            });
        }

        function appendCatalogRows(items, startIdx) {
            if (!catalog.$pop) return;
            if (startIdx === 0 && !items.length) {
                catalog.$pop.html('<div class="vas-mtl-catalog__hint">' + esc(lbl("VAS_247_NoMatches", "No matches")) + "</div>");
                positionCatalog();
                return;
            }
            if (startIdx === 0) catalog.$pop.empty();
            var html = "";
            for (var i = 0; i < items.length; i++) html += catalogRowHtml(items[i], startIdx + i);
            catalog.$pop.append(html);
            // Re-measure only on the first page (height jumps from the Loading hint to the
            // list); later scroll-paged appends must NOT re-flip mid-scroll.
            if (startIdx === 0) positionCatalog();
        }

        function catalogRowHtml(it, idx) {
            // Name + a "Product" kind badge, as the order panels draw their rows (the key
            // line is intentionally omitted to keep the dropdown rows compact; the full
            // "name (key)" stays in the tooltip). The row used to print the unit ("Ea")
            // where the badge sits on every other panel - 17-Sep-2026.
            return '<button type="button" class="vas-mtl-catalog-popover__item" data-catalog-item="true" data-idx="' + idx +
                '" title="' + esc(it.DisplayName + (it.SearchKey ? " (" + it.SearchKey + ")" : "")) + '">' +
                '<span class="vas-mtl-catalog-popover__name">' + esc(it.DisplayName) + "</span>" +
                '<span class="vas-mtl-badge vas-mtl-badge--product">' + esc(lbl("VAS_247_Product", "Product")) + "</span></button>";
        }

        /* Move the highlight by class only (no rebuild) and keep it in view. */
        function setHighlight(idx) {
            if (!catalog.$pop) return;
            var n = catalog.results.length; if (!n) return;
            idx = Math.max(0, Math.min(idx, n - 1));
            catalog.highlight = idx;
            var $items = catalog.$pop.children(".vas-mtl-catalog-popover__item");
            $items.removeClass("is-highlighted");
            var $sel = $items.eq(idx).addClass("is-highlighted");
            if ($sel.length && $sel[0].scrollIntoView) $sel[0].scrollIntoView({ block: "nearest" });
        }

        function commitCatalogItem(line, item) {
            if (!item) return;
            var v = line.values, d = line.display;
            v.M_Product_ID = item.RecordId;
            d.productName = item.DisplayName;
            d.productValue = item.SearchKey || "";
            // A new product means any instance chosen for the previous one is meaningless.
            d.hasAttributeSet = !!item.HasAttributeSet;
            v.M_AttributeSetInstance_ID = 0; d.attrName = "";
            // Default the unit from the product, but never overwrite a unit the user has
            // already chosen on this line.
            // The product's own unit goes on the line the moment the product is picked. A
            // NEW product means a new unit: the one the previous product left on the line
            // is not kept (the user can still change it after) - 17-Sep-2026.
            if (item.C_UOM_ID > 0) {
                v.C_UOM_ID = item.C_UOM_ID;
                d.uomName = item.UomName || uomName(item.C_UOM_ID) || "";
            }
            if (!(+v.QtyEntered > 0)) v.QtyEntered = 1;
            line._productType = item.ProductType || "";
            markDirty(line);
            editing = null;
            // Remove the dropdown NOW - the callout below marks the row busy (opacity), and
            // a still-open popover (a child of that row) would turn translucent and bleed
            // the row content through until the post-callout render() rebuilds it.
            closeCatalog();
            runCallout(line, "M_Product_ID", function () {
                // Warm the per-row UOM / locator lists for the new product context.
                ensureRowLookups(line);
                if (d.hasAttributeSet) openAttrDialog(line);
                else { editing = { rowId: line.rowId, field: "description" }; render(); }
            });
        }

        function commitPrimary(line, field, newValue, fromTab) {
            // Product is a LOOKUP: a valid value is set ONLY by picking a catalog row
            // (commitCatalogItem). Text typed into the search box but never selected from
            // the dropdown is not a product, so leaving the cell (Tab / blur) discards it
            // and keeps the cell on the committed record (or empty on a new line).
            if (fromTab) { editing = null; return; }   // advanceField owns the next field + render
            // Blur: only act while still editing THIS row's primary. If a catalog pick has
            // already advanced focus (e.g. to Description), leave that state untouched.
            if (!(editing && editing.rowId === line.rowId && editing.field === "product")) return;
            editing = null;
            render();   // repaint the cell from the committed value (revert the typed text)
        }

        /* ---------- callout host (runs the REAL framework callout) ----------
         * On product / unit / quantity change we read the changed column's
         * AD_Column.Callout (cached once in columnMeta), resolve the real
         * VIS.Model.CalloutXxx instance and invoke its method with lightweight
         * mTab / mField / ctx shims backed by THIS line + the parent movement context -
         * the same GridTab contract the framework callout expects. Whatever the callout
         * writes via mTab.setValue lands in line.values. If the framework callout isn't
         * on the page we fall back to the server RunCallout endpoint, which states the
         * unit and the base-unit MovementQty the way MMovementLine.BeforeSave will. */
        var ID_COLS = { M_Product_ID: 1, C_UOM_ID: 1, M_AttributeSetInstance_ID: 1, M_AttributeSetInstanceTo_ID: 1, M_Locator_ID: 1, M_LocatorTo_ID: 1 };
        var PANEL_COLS = {
            M_Product_ID: 1, M_AttributeSetInstance_ID: 1, M_AttributeSetInstanceTo_ID: 1,
            M_Locator_ID: 1, M_LocatorTo_ID: 1, QtyEntered: 1, MovementQty: 1,
            C_UOM_ID: 1, Description: 1, M_Movement_ID: 1
        };
        /* The callout string to run for a column: whatever the dictionary configures on
           AD_Column.Callout. Unlike VAS_240 there is no DEFAULT_CALLOUTS fallback map,
           because there is nothing to fall back TO: the standard movement callouts are the
           quantity conversion, which the server path performs directly against
           MUOMConversion. Returns null when the column has no callout, and runCallout then
           takes the server path. */
        function columnCalloutStr(column) {
            var m = columnMeta[column];
            return (m && m.Callout) || null;
        }

        function runCallout(line, column, done) {
            if (!parent) { if (done) done(); return; }
            var v = line.values;
            if (v.M_Product_ID <= 0) { render(); if (done) done(); return; }
            // Default the quantity so the conversion has something to convert.
            if (!(v.QtyEntered > 0)) { v.QtyEntered = 1; }

            // A product change always uses the server path: it resolves the product's own
            // stocking unit and the entered->base conversion in one reliable round trip
            // against the same code the movement window itself saves through.
            if (column === "M_Product_ID" || column === "M_AttributeSetInstance_ID") {
                setRowBusy(line, true);
                calloutPending++;
                runCalloutServer(line, column, function () {
                    line._busy = false;
                    render();
                    try { if (done) done(); } finally { calloutSettled(); }
                });
                return;
            }

            // Resolve the callout(s) the dictionary configures for this column.
            var calloutStr = columnCalloutStr(column);
            var chain = calloutStr ? resolveCallouts(calloutStr) : null;
            if (chain && chain.length) {
                // The framework callout runs synchronously (blocking sync AJAX), so paint the
                // row busy indicator first, then run on the next tick so the spinner is
                // actually visible while the callout executes. Counted BEFORE going async so
                // a Save in this same tick already sees the callout as pending and defers.
                setRowBusy(line, true);
                calloutPending++;
                setTimeout(function () {
                    try {
                        runRealCallout(line, column, chain);
                        sanitizeLine(line);
                        applyCalloutReadback(line);
                    } finally {
                        line._busy = false;
                        render();
                        // done() may chain another callout, so settle AFTER it has had the
                        // chance to increment — otherwise the count could dip to zero and
                        // release Save between two links of the chain.
                        try { if (done) done(); } finally { calloutSettled(); }
                    }
                }, 0);
                return;
            }
            // Async server fallback - show the busy indicator until it returns.
            setRowBusy(line, true);
            calloutPending++;
            runCalloutServer(line, column, function () {
                line._busy = false;
                render();
                try { if (done) done(); } finally { calloutSettled(); }
            });
        }

        function rowSpinHtml(label) { return '<span class="vas-mtl-row-spin" aria-label="' + esc(label || "") + '"></span>'; }

        /* Toggle a per-row spinner immediately (no full re-render, so it paints before a
           synchronous callout blocks the thread). Used for both callouts and per-row save. */
        function setRowBusy(line, on, label) {
            line._busy = on;
            var $r = $linesBody.find('[data-rowid="' + line.rowId + '"]');
            $r.toggleClass("is-busy", on);
            $r.find(".vas-mtl-row-spin").remove();
            if (on) $r.append(rowSpinHtml(label || lbl("VAS_247_Calculating", "Calculating…")));
        }

        /* Resolve a single namespace path + class name to a constructor.
           ViennaAdvantage.* and VAdvantage.* are aliased to VIS.* so the standard
           framework callouts resolve; any other namespace (VAS, VAFAM, …) is walked on
           window directly. */
        function resolveCalloutCtor(ns, cls) {
            if (!ns || ns.length === 0) {
                return (window.VIS && VIS.Model && typeof VIS.Model[cls] === "function") ? VIS.Model[cls] : null;
            }
            var path = ns.slice();
            if (path[0] === "VAdvantage" || path[0] === "ViennaAdvantage") path[0] = "VIS";
            var scope = (typeof window !== "undefined") ? window : null;
            for (var j = 0; j < path.length && scope; j++) scope = scope[path[j]];
            return (scope && typeof scope[cls] === "function") ? scope[cls] : null;
        }

        /* Parse "Ns.Class.Method;Ns2.Class2.Method2" into resolvable callout instances +
           methods. Method match is case-insensitive (AD_Column may store "product" while
           the class exports "Product"). */
        function resolveCallouts(calloutStr) {
            var out = [];
            var parts = String(calloutStr).split(";");
            for (var i = 0; i < parts.length; i++) {
                var token = parts[i].trim();
                if (!token) continue;
                var seg = token.split(".");
                if (seg.length < 2) continue;
                var method = seg.pop();
                var cls = seg.pop();
                var ctor = resolveCalloutCtor(seg, cls);
                if (typeof ctor !== "function") continue;
                var inst;
                try { inst = new ctor(); } catch (e) { continue; }
                var fn = inst[method];
                if (typeof fn !== "function") {
                    for (var k in inst) {
                        if (typeof inst[k] === "function" && k.toLowerCase() === method.toLowerCase()) { fn = inst[k]; break; }
                    }
                }
                if (typeof fn === "function") out.push({ inst: inst, fn: fn });
            }
            return out;
        }

        function runRealCallout(line, column, chain) {
            var mTab = makeMTab(line);
            var mField = makeFieldShim(line, column);
            var ctxShim = makeCalloutCtx(line);
            VAS.PanelUtil.executeCalloutChain(chain, $self.windowNo || 0, mTab, mField, ctxShim, line.values[column]);
        }

        function makeMTab(line) {
            return VAS.PanelUtil.makeMTabShim({
                getVal: function (col) { return fieldGet(line, col); },
                setVal: function (col, val) { line.values[col] = val; },
                findColumn: function (col) { return (columnMeta[col] || PANEL_COLS[col]) ? 0 : -1; },
                getField: function (col) {
                    var fm = columnMeta[col];
                    return (fm && fm.IsTabField) ? makeFieldShim(line, col) : null;
                },
                keyColumnName: "M_MovementLine_ID"
            });
        }

        function makeFieldShim(line, col) {
            return VAS.PanelUtil.makeFieldShim({
                getVal: function (c) { return fieldGet(line, c); },
                setVal: function (c, v) { line.values[c] = v; },
                col: col,
                meta: columnMeta[col]
            });
        }

        function fieldGet(line, col) {
            if (col === "M_Movement_ID") return parent.M_Movement_ID;
            if (col === "QtyEntered") {
                var qe = lineVal(line, "QtyEntered");
                return (qe == null || qe === "") ? 0 : qe;
            }
            if (col === "MovementQty") {
                var qo = lineVal(line, "MovementQty");
                return (qo == null || qo === "") ? 0 : qo;
            }
            // Case-insensitive read: a saved line's values are keyed in DB case (PostgreSQL
            // lowercases unquoted identifiers, Oracle uppercases), which can differ from the
            // dictionary ColumnName a callout asks for.
            var v = lineVal(line, col);
            if (v === undefined) return null;
            // An unset FK reads as null (live GridTab semantics) - our line VO stores unset
            // ids as 0, but framework callouts test `getValue(col) != null` for exclusivity,
            // and `0 != null` would wrongly satisfy that. Coerce only FK (*_ID) zeros, never
            // numeric quantities (a quantity of 0 must stay 0).
            if (v === 0 && col.length > 3 && col.slice(-3) === "_ID") return null;
            return v;
        }

        /* ctx shim: resolves the header / line context keys the callout reads and captures
           setContext into a scratch bag. Handles single-arg (#GLOBAL) and (windowNo, key)
           forms. */
        function makeCalloutCtx(line) {
            var scratch = {};
            function resolve(key) {
                if (key == null) return "";
                key = String(key);
                if (key.charAt(0) === "#") key = key.substring(1);
                switch (key) {
                    case "M_Movement_ID": return parent.M_Movement_ID || 0;
                    case "M_Product_ID": return line.values.M_Product_ID || 0;
                    case "C_UOM_ID": return line.values.C_UOM_ID || 0;
                    case "M_AttributeSetInstance_ID": return line.values.M_AttributeSetInstance_ID || 0;
                    case "M_Locator_ID": return line.values.M_Locator_ID || 0;
                    case "M_LocatorTo_ID": return line.values.M_LocatorTo_ID || 0;
                    case "C_BPartner_ID": return parent.C_BPartner_ID || 0;
                    case "AD_Org_ID": return parent.AD_Org_ID || 0;
                    case "AD_Client_ID": return parent.AD_Client_ID || 0;
                    case "M_Warehouse_ID": return parent.M_Warehouse_ID || 0;
                    case "MovementDate": return dateStr(parent.MovementDate);
                    // A stock movement is not a sales transaction: a callout that branches on
                    // this token must read it as 'N' rather than as an unresolved token.
                    case "IsSOTrx": return "N";
                    default:
                        if (scratch[key] != null) return scratch[key];
                        // Any other header column the callout asks for - the server sends these
                        // in LogicContext, keyed by ColumnName.
                        var lg = (parent && parent.LogicContext) || {};
                        return lg.hasOwnProperty(key) ? lg[key] : "";
                }
            }
            return {
                getContext: function (a, b) { return String(resolve(b === undefined ? a : b)); },
                getContextAsInt: function (a, b) { return parseInt(resolve(b === undefined ? a : b), 10) || 0; },
                getWindowContext: function (wn, key) { return String(resolve(key)); },
                setContext: function (wn, key, val) { scratch[key] = val; },
                getAD_Client_ID: function () { return parent.AD_Client_ID || 0; }
            };
        }

        function dateStr(d) {
            if (!d) return "";
            var dt = (d instanceof Date) ? d : new Date(d);
            if (isNaN(dt.getTime())) return String(d).slice(0, 10);
            var m = dt.getMonth() + 1, day = dt.getDate();
            return dt.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
        }

        /* Coerce id / quantity fields the callout may have written as null / string. */
        function sanitizeLine(line) {
            var v = line.values;
            for (var col in ID_COLS) if (ID_COLS.hasOwnProperty(col)) v[col] = parseInt(v[col], 10) || 0;
            if (v.QtyEntered != null && v.QtyEntered !== "") v.QtyEntered = parseNum(v.QtyEntered);
            // MovementQty is the base-unit quantity after conversion. Callouts may write it
            // as a string; keep it numeric for the totals strip and for callouts that read
            // it back. The DISPLAY column is QtyEntered, not MovementQty.
            if (v.MovementQty != null && v.MovementQty !== "") v.MovementQty = parseNum(v.MovementQty);
        }

        /* Refresh display labels after the callout. */
        function applyCalloutReadback(line) {
            var v = line.values, d = line.display;
            d.uomName = uomName(v.C_UOM_ID) || d.uomName;
            d.locatorName = locatorName(v.M_Locator_ID) || d.locatorName;
            d.locatorToName = locatorName(v.M_LocatorTo_ID) || d.locatorToName;
            line.dirty = true;
        }
        /* The unit's full NAME ("Each"), never its symbol ("Ea") - 17-Sep-2026. */
        function uomName(id) {
            if (!(id > 0)) return "";
            for (var i = 0; i < uomList.length; i++) if (uomList[i].C_UOM_ID === id) return uomList[i].Name || uomList[i].Symbol;
            return "";
        }
        /* The locator's NAME (what the resting cell shows), by id. Both lists are
           searched: the same bin can be the source on one line and the destination on
           another, and the two lists may not overlap once their val rules have been
           applied. The dropdown labels its options "WAREHOUSE - NAME"; the cell states
           the locator's name alone, as a loaded line does. */
        function locatorName(id) {
            if (!(id > 0)) return "";
            var i, l;
            for (i = 0; i < locatorList.length; i++) if (locatorList[i].M_Locator_ID === id) { l = locatorList[i]; return l.LocatorName || l.Value || l.Name; }
            for (i = 0; i < locatorToList.length; i++) if (locatorToList[i].M_Locator_ID === id) { l = locatorToList[i]; return l.LocatorName || l.Value || l.Name; }
            return "";
        }

        /* Server path: states the line's unit and the base-unit MovementQty exactly as
           MMovementLine.BeforeSave will, so the grid never shows a quantity the save would
           then change. Used on product change and whenever no client callout is loaded. */
        function runCalloutServer(line, trigger, done) {
            var v = line.values;
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_247_MaterialTransferBottomPanel/RunCallout",
                type: "GET", dataType: "json",
                data: {
                    M_Movement_ID: parent.M_Movement_ID, TriggerColumn: trigger,
                    M_Product_ID: v.M_Product_ID || 0,
                    M_AttributeSetInstance_ID: v.M_AttributeSetInstance_ID || 0,
                    QtyEntered: v.QtyEntered || 0, C_UOM_ID: v.C_UOM_ID || 0,
                    M_Locator_ID: v.M_Locator_ID || 0, M_LocatorTo_ID: v.M_LocatorTo_ID || 0
                },
                success: function (raw) {
                    var res = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (res) applyPatch(line, res);
                    render(); if (done) done();
                },
                error: function (err) { console.log(err); render(); if (done) done(); }
            });
        }

        function applyPatch(line, res) {
            var v = line.values, d = line.display;
            var vals = res.Values || {}, disp = res.Display || {};
            for (var col in vals) {
                if (!vals.hasOwnProperty(col)) continue;
                // A unit the server could not state (0) never clears the one the line
                // already holds - the product's own, put there as it was picked.
                if (col === "C_UOM_ID" && !(+vals[col] > 0) && (+v.C_UOM_ID > 0)) continue;
                // Case-insensitive write: a saved line keys columns in DB case, which won't
                // match the dictionary-cased name the callout returns, so a direct v[col]=
                // would silently write a second key.
                setLineVal(line, col, vals[col]);
            }
            if (disp.uomName != null && disp.uomName !== "") d.uomName = disp.uomName;
            else if (!d.uomName && +v.C_UOM_ID > 0) d.uomName = uomName(+v.C_UOM_ID) || d.uomName;
            markDirty(line);
        }

        /* ---------- AD_Column validation ----------
         * Driven by the cached columnMeta. A column flagged IsMandatory in AD_Column must
         * hold a value before the line can be saved. */
        function isMandatory(col) { var m = columnMeta[col]; return !!(m && m.IsMandatory); }
        /* AD_Column.FieldLength for a column (0 when unknown) - caps text input length. */
        function colFieldLength(col) { var m = columnMeta[col]; return (m && +m.FieldLength) || 0; }

        /* ---------- AD_Column read-only logic ----------
         * A field is read-only when AD_Field.IsReadOnly is set or the column's
         * AD_Column.ReadOnlyLogic evaluates true for the line. The logic grammar mirrors
         * the framework Evaluator: comparison tuples "@token@<op>value" (op = =, !, ^, <,
         * >) joined by & (AND) / | (OR); @tokens@ resolve from the line values first, then
         * the movement header / document context. */
        /* Columns the panel always shows read-only, whatever the dictionary says: each is
           stamped by the process that consumed or produced the line — the confirmation that
           counted the stock, the reversal that undid the movement — so editing them here
           would falsify a stock figure or break the link back to that document. */
        var FORCED_READONLY_COLS = {
            ConfirmedQty: 1, ScrappedQty: 1, TargetQty: 1,
            ReversalLine_ID: 1, ProcessedOn: 1, Processed: 1
        };

        function isColumnReadOnly(line, col) {
            if (FORCED_READONLY_COLS[col]) return true;
            // Product stays SELECTABLE (27-Sep-2026, VAS_107 / VAS_249 rule): on a Drafted
            // movement, and on any line not saved yet, whatever the dictionary's IsReadOnly /
            // ReadOnlyLogic says. After a save refused for insufficient stock the line is
            // still new, and a ReadOnlyLogic that is true on such a line refused the click
            // in startEdit - the user could not pick a different product. The cell kept
            // looking clickable because the resting display does not ask this test.
            // In Progress counts as well since 30-Sep-2026: the dictionary locked the
            // product on an In Progress movement.
            if (col === "M_Product_ID"
                && ((line && line.status === "new")
                    || (panelEditable() && (liveDocStatus() === "DR" || liveDocStatus() === "IP")))) return false;
            // C_UOM_ID: editable until the line is saved, then locked. Changing the unit of
            // a stored movement line would restate a quantity the warehouse has already
            // acted on, so it is a delete-and-re-enter, not an edit.
            if (col === "C_UOM_ID" && line && line.values) {
                return (line.values.M_MovementLine_ID || 0) > 0;
            }
            // QtyEntered / MovementQty must remain editable whenever the panel is editable;
            // the DB ReadOnlyLogic (e.g. @Processed@=Y) is guarded at the header level by
            // panelEditable() in startEdit, so we skip column-level locking here.
            if (col === "QtyEntered" || col === "MovementQty") return false;
            var m = columnMeta[col];
            if (!m) return false;
            if (m.IsReadOnly) return true;
            return !!(m.ReadOnlyLogic && evalLogic(line, m.ReadOnlyLogic));
        }
        var FIELD_COL = {
            uom: "C_UOM_ID", quantity: "QtyEntered", description: "Description",
            locator: "M_Locator_ID", locatorTo: "M_LocatorTo_ID", product: "M_Product_ID"
        };
        function fieldReadOnly(line, field) {
            var col = FIELD_COL[field];
            return col ? isColumnReadOnly(line, col) : false;
        }
        /* Dynamic mandatory evaluation for Additional-Info modal fields. M_MovementLine has
           no conditional-mandatory columns today; extend this function if any are added. */
        function dynMandatory(line, m) {
            return !!m.IsMandatory;
        }
        /* Read a login/global token from the live framework context (VIS.Env / VIS.context).
           The 1-arg getContext(name) reads the GLOBAL bag where $/# tokens (e.g. the
           accounting-element flags $Element_*) live. Returns "" when absent. */
        function frameworkGlobalCtxVal(key) {
            try {
                if (!window.VIS) return "";
                var ctx = VIS.context || (VIS.Env && VIS.Env.getCtx && VIS.Env.getCtx());
                if (ctx && typeof ctx.getContext === "function") return ctx.getContext(String(key));
            } catch (e) { }
            return "";
        }
        /* Resolve a logic token. Login/session tokens (@$Element_OT@, @#Global@) come from
           the live framework context first, then the server-sent login context; everything
           else from the current line then the movement header. A not-found login token
           resolves to "" - matching the framework evaluator - so the comparison evaluates
           (a ='Y' gate fails -> field hidden) instead of defaulting to show. */
        function logicCtxVal(line, key) {
            key = String(key);
            if (key.charAt(0) === "$" || key.charAt(0) === "#") {
                // Accounting-element flags and other login/global tokens are set into the LIVE
                // framework context at window load - the same source the framework's own
                // display-logic evaluator reads - so resolve from there FIRST. The server
                // session ctx does not reliably carry these, so parent.LoginContext is only a
                // fallback.
                var fv = frameworkGlobalCtxVal(key);
                if (fv !== null && fv !== undefined && fv !== "") return String(fv);
                var lc = (parent && parent.LoginContext) || {};
                if (lc.hasOwnProperty(key)) return String(lc[key]);
                var bare = key.replace(/^[#$]/, "");
                if (lc.hasOwnProperty(bare)) return String(lc[bare]);
                // Not found -> empty string (NOT null), matching the framework evaluator: an
                // unresolved login token evaluates as "" so e.g. @$Element_MC@='Y' becomes
                // "" = 'Y' -> false -> the field is HIDDEN. Login/global gates fail CLOSED.
                return "";
            }
            var rv = lineVal(line, key);
            if (rv !== undefined && rv !== null && rv !== "") return String(rv);
            switch (key) {
                case "M_Movement_ID": return String((parent && parent.M_Movement_ID) || 0);
                case "C_BPartner_ID": return String((parent && parent.C_BPartner_ID) || 0);
                case "M_Warehouse_ID": return String((parent && parent.M_Warehouse_ID) || 0);
                case "AD_Org_ID": return String((parent && parent.AD_Org_ID) || 0);
                case "AD_Client_ID": return String((parent && parent.AD_Client_ID) || 0);
                // A stock movement is neither bought nor sold - a field whose logic gates on
                // the sales flag must read it as 'N' rather than as an unresolved token.
                case "IsSOTrx": return "N";
                case "Processed": return (parent && parent.Processed) ? "Y" : "N";
                case "DocStatus": return (parent && parent.DocStatus) || "";
                default: break;
            }
            // Header columns the movement line's DisplayLogic names as tokens. The server
            // omits a column that is NULL on the movement, so an absent key resolves to "" -
            // which the evaluator reads as null for "@x@=null" and as non-numeric (hence
            // false) for "@x@>0", exactly as the dictionary intends.
            var lg = (parent && parent.LogicContext) || {};
            if (lg.hasOwnProperty(key)) return String(lg[key]);
            var lc2 = String(key).toLowerCase();
            for (var k in lg) if (lg.hasOwnProperty(k) && String(k).toLowerCase() === lc2) return String(lg[k]);
            return "";
        }
        function evalLogic(line, logic, dflt) {
            return VAS.PanelUtil.evalLogic(
                function (key) { return logicCtxVal(line, key); },
                logic, dflt
            );
        }

        /* ---------- dynamic "more" fields (tab fields not on the panel grid) ----------
         * Renders the M_MovementLine tab fields that are NOT one of the fixed panel
         * columns as proper controls in the "..." modal, by AD_Reference_ID. Each honours
         * read-only logic (isColumnReadOnly), runs the column callout on change when one is
         * configured, enforces AD_Val_Rule (FK lookups, server-side) and is covered by the
         * mandatory check in validateLine. Values live in line.values and persist through
         * the existing generic column save. */
        /* Curated "Additional Info" columns shown in the "..." modal, in this order. To add
           a field, append its column name here (with an optional `when` condition). A
           column missing from the dictionary (e.g. a module's columns when the module is
           not installed) is silently skipped, so listing a superset is safe. */
        var ADDITIONAL_INFO_FIELDS = [
            // --- Dimension group ---
            { col: "AD_OrgTrx_ID" },
            { col: "C_Project_ID" },
            // Project Phase / Project Line belong with Project (each is scoped by the
            // chosen project). Both are skipped silently where the dictionary has neither.
            { col: "C_ProjectPhase_ID" },
            { col: "C_ProjectLine_ID" },
            { col: "C_Campaign_ID" },
            { col: "C_Activity_ID" },
            // --- References group ---
            // (The Movement group - Attribute Set Instance To - and the Target / Confirmed /
            // Scrapped quantities were dropped on 17-Sep-2026.)
            // The requisition line the movement was raised for, the asset and the business
            // partner it concerns (each as the dictionary offers it), the reversal that
            // undid the line (read-only: stamped by the process that produced it, see
            // FORCED_READONLY_COLS), and the work-order component (VAMFG module; skipped
            // silently wherever that module is not installed).
            { col: "M_RequisitionLine_ID" },
            { col: "A_Asset_ID" },
            { col: "C_BPartner_ID" },
            { col: "ReversalLine_ID" },
            { col: "VAMFG_M_WorkOrderComponent_ID", when: "vamfg_" }
        ];

        /* Whether a conditional group applies to this line. */
        function dynCondMet(line, when) {
            if (!when) return true;
            // Optional-module gates: the module is installed when its column reached
            // columnMeta (the server already filtered on Env.IsModuleInstalled).
            if (when === "vamfg_") return !!columnMeta["VAMFG_M_WorkOrderComponent_ID"];
            if (when === "dtd001_") return !!columnMeta["DTD001_ReservedQty"];
            return true;
        }

        /* ---------- collapsible field groups (Additional Info modal) ----------
           Reusable full-row section headers injected before an anchor field. A group owns
           the sibling fields between its header and the next header; the header's Show
           More/Less toggle collapses/expands them. Add an object here to add another group:
           `anchor` = ColumnName of the group's first field, `key`/`def` = AD_Message key +
           English fallback, `collapsed` = initial collapsed state. */
        var MORE_FIELD_GROUPS = [
            { anchor: "AD_OrgTrx_ID", key: "VAS_247_GrpDimension", def: "Dimension", collapsed: false },
            { anchor: "M_RequisitionLine_ID", key: "VAS_247_GrpReferences", def: "References", collapsed: false }
        ];
        // Per-anchor collapsed state; persists across modal re-opens in the same session.
        var moreGroupCollapsed = {};

        /* Position of a curated column in ADDITIONAL_INFO_FIELDS (-1 when absent). */
        function dynSpecIndex(col) {
            for (var i = 0; i < ADDITIONAL_INFO_FIELDS.length; i++)
                if (ADDITIONAL_INFO_FIELDS[i].col === col) return i;
            return -1;
        }

        /* All ColumnNames owned by group gi (from its anchor to the next group's anchor).
           Specs that do not apply to THIS document are skipped, so a group only ever claims
           fields the modal actually built. */
        function groupCols(gi) {
            var start = dynSpecIndex(MORE_FIELD_GROUPS[gi].anchor);
            if (start < 0) return [];
            var end = ADDITIONAL_INFO_FIELDS.length;
            for (var g = gi + 1; g < MORE_FIELD_GROUPS.length; g++) {
                var idx = dynSpecIndex(MORE_FIELD_GROUPS[g].anchor);
                if (idx > start && idx < end) end = idx;
            }
            var out = [];
            for (var k = start; k < end; k++) {
                if (!dynCondMet(null, ADDITIONAL_INFO_FIELDS[k].when)) continue;
                out.push(ADDITIONAL_INFO_FIELDS[k].col);
            }
            return out;
        }

        /* Idempotently (re)insert every group header before the first field it owns that is
           actually present in the DOM, then apply the collapse state. */
        function applyFieldGroups($mbody) {
            if (!$mbody || !$mbody.length) return;
            $mbody.children(".vas-mtl-fldgrp").remove();
            for (var g = 0; g < MORE_FIELD_GROUPS.length; g++) {
                var grp = MORE_FIELD_GROUPS[g];
                var owned = groupCols(g), $anchor = null;
                for (var oc = 0; oc < owned.length; oc++) {
                    var $f = $mbody.children('[data-col="' + owned[oc] + '"]');
                    if ($f.length) { $anchor = $f; break; }
                }
                if (!$anchor) continue;
                var collapsed = (grp.anchor in moreGroupCollapsed) ? moreGroupCollapsed[grp.anchor] : !!grp.collapsed;
                $anchor.before(
                    '<div class="vas-mtl-fldgrp" data-grp="' + grp.anchor + '"' + (collapsed ? ' data-collapsed="1"' : "") + '>' +
                    '<span class="vas-mtl-fldgrp-name">' + esc(lbl(grp.key, grp.def)) + "</span>" +
                    '<button type="button" class="vas-mtl-fldgrp-toggle" data-act="fldgrp-toggle">' +
                    '<span class="vas-mtl-fldgrp-txt">' + esc(collapsed ? lbl("VAS_247_ShowMore", "Show More") : lbl("VAS_247_ShowLess", "Show Less")) + "</span>" +
                    '<svg class="vas-mtl-fldgrp-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 15 12 9 18 15"/></svg>' +
                    "</button></div>");
            }
            applyGroupCollapse($mbody);
            syncGroupHeaders($mbody);
        }

        /* Hide/show each group's member fields per the header's collapsed state. */
        function applyGroupCollapse($mbody) {
            $mbody.children(".vas-mtl-fldgrp").each(function () {
                var $hdr = $(this);
                $hdr.nextUntil(".vas-mtl-fldgrp").toggleClass("vas-mtl-grp-collapsed", $hdr.attr("data-collapsed") === "1");
            });
        }

        /* Hide a section header whose every owned field is hidden by DisplayLogic. */
        function syncGroupHeaders($mbody) {
            if (!$mbody || !$mbody.length) return;
            $mbody.children(".vas-mtl-fldgrp").each(function () {
                var $hdr = $(this);
                var live = $hdr.nextUntil(".vas-mtl-fldgrp", "[data-col]").not(".vas-mtl-dyn-hidden").length;
                $hdr.toggleClass("vas-mtl-fldgrp-empty", !live);
            });
        }

        /* Flip one group's collapsed state (triggered by its Show More/Less button). */
        function toggleFieldGroup($hdr) {
            if (!$hdr || !$hdr.length) return;
            var collapsed = $hdr.attr("data-collapsed") !== "1";
            $hdr.attr("data-collapsed", collapsed ? "1" : "0");
            moreGroupCollapsed[$hdr.attr("data-grp")] = collapsed;
            $hdr.find(".vas-mtl-fldgrp-txt").text(collapsed ? lbl("VAS_247_ShowMore", "Show More") : lbl("VAS_247_ShowLess", "Show Less"));
            applyGroupCollapse($hdr.closest(".vas-mtl-more-grid"));
        }

        /* Returns true when the module that owns columnName is installed. System-prefix
           columns are always considered installed. Non-system prefixes must appear in
           installedModulePrefixes, which is built from the server column list — columns
           whose module is not installed are stripped server-side before reaching us. */
        function isModuleInstalled(columnName) {
            if (!columnName) return true;
            var idx = columnName.indexOf("_");
            if (idx <= 0) return true;
            var prefix = columnName.substring(0, idx + 1);
            if (SYSTEM_PREFIXES[prefix.toUpperCase()]) return true;
            return !!installedModulePrefixes[prefix];
        }

        /* Returns true when at least one additional-info column would be VISIBLE in the
           modal for this line after DisplayLogic is applied. Mirrors the exact check the
           modal does after building its fields, so the "..." button is disabled rather than
           opening a modal that would only say "No additional info". */
        function hasVisibleAdditionalFields(line, cols) {
            if (!cols) cols = additionalInfoColumns(line);
            for (var i = 0; i < cols.length; i++) {
                if (dynFieldVisible(line, cols[i])) return true;
            }
            return false;
        }

        /* Returns true when the line has at least one non-zero / non-empty value in any
           column that appears in the Additional Info modal, so the "..." button can be
           highlighted and the user sees at a glance that the modal holds data.
           Uses dynFieldKind to classify each field — critical for YesNo columns whose value
           is "N": +("N") is NaN and NaN !== 0 is true, so a naive check would wrongly
           highlight the button for an unset checkbox. */
        function hasAdditionalValues(line, cols) {
            if (!cols) cols = additionalInfoColumns(line);
            for (var i = 0; i < cols.length; i++) {
                var m = cols[i], v = lineVal(line, m.ColumnName);
                if (v == null) continue;
                var s = String(v).trim();
                if (!s) continue;
                switch (dynFieldKind(m)) {
                    case "fk": case "int": if (parseInt(s, 10) > 0) return true; break;
                    case "number": if (parseFloat(s) !== 0) return true; break;
                    case "yesno": if (s === "Y" || s === "true" || s === "1") return true; break;
                    default: return true;   // string / memo / date / list with any text
                }
            }
            return false;
        }

        function additionalInfoColumns(line) {
            var out = [];
            for (var i = 0; i < ADDITIONAL_INFO_FIELDS.length; i++) {
                var spec = ADDITIONAL_INFO_FIELDS[i];
                if (!isModuleInstalled(spec.col)) continue;
                // Exact dictionary case first, then a case-insensitive fallback - the curated
                // list above is hand-written and must not lose a field to a casing difference
                // between deployments.
                var m = columnMeta[spec.col] || columnMeta[columnNameByLc[String(spec.col).toLowerCase()]];
                if (!m) continue;
                if (!dynCondMet(line, spec.when)) continue;
                out.push(m);
            }
            return out;
        }

        /* Whether a built field is visible per its AD_Field.DisplayLogic. Default SHOW when
           the logic is empty or a token can't be resolved. The dictionary is the ONLY
           authority here - there is no per-column override. */
        function dynFieldVisible(line, m) {
            return !(m && m.DisplayLogic && !evalLogic(line, m.DisplayLogic, true));
        }

        /* Apply DisplayLogic to the ALREADY-BUILT modal fields: toggle each field's
           visibility (display:none via .vas-mtl-dyn-hidden) instead of adding/removing DOM,
           so a control - and its native lookup - is preserved across toggles. Returns the
           number of currently-visible fields. */
        function applyDynDisplay(line, $mbody) {
            var visible = 0;
            $mbody.children("[data-col]").each(function () {
                var m = columnMeta[$(this).attr("data-col")];
                var show = dynFieldVisible(line, m);
                $(this).toggleClass("vas-mtl-dyn-hidden", !show);
                if (show) visible++;
            });
            syncGroupHeaders($mbody);   // hide empty group headers after toggling fields
            return visible;
        }

        /* AD_Reference_ID -> control kind. */
        function dynFieldKind(m) {
            switch (m.AD_Reference_ID) {
                case 10: return "string";
                case 14: case 36: return "memo";
                case 11: return "int";
                case 12: case 22: case 29: case 37: return "number";
                case 15: case 16: return "date";
                case 20: return "yesno";
                case 17: return (m.RefListValues && m.RefListValues.length) ? "list" : "string";
                case 18: case 19: case 30: return "fk";
                default: return "ro";   // unsupported reference -> read-only display
            }
        }

        function appendDynFields(line, $mbody) {
            var cols = additionalInfoColumns(line);
            // Build every candidate field FIRST (control + lookup created), then apply
            // DisplayLogic to show/hide - so display logic runs AFTER buildDynField.
            for (var i = 0; i < cols.length; i++) $mbody.append(buildDynField(line, cols[i]));
            applyDynDisplay(line, $mbody);
            applyFieldGroups($mbody);   // inject the collapsible section headers
            // No overflow clip on the body - an FK dropdown would be cut off.
        }

        function buildDynField(line, m) {
            // Read-only when the column says so, or when the movement is past Drafted (the
            // modal opens for reading - see additionalInfoEditable).
            var ro = isColumnReadOnly(line, m.ColumnName) || !additionalInfoEditable();
            var kind = dynFieldKind(m);
            // Caption only - the framework renders the mandatory red asterisk itself.
            var caption = m.Name || m.ColumnName;
            // Framework borderless field structure.
            var $field = tryViennaControl(line, m, kind, ro, caption);
            if (!$field) {
                var $c = buildFallbackControl(line, m, kind, ro);
                if ($c && $c.attr) $c.attr("placeholder", " ");
                $field = $('<div class="input-group vis-input-wrap"></div>')
                    .append($('<div class="vis-control-wrap"></div>').append($c).append($('<label></label>').text(caption)));
            }
            // Prepend the AD_Field image using the framework's NATIVE icon-prepend structure
            // (input-group-prepend > input-group-text > i/img) INSIDE the .vis-input-wrap,
            // before .vis-control-wrap - so it sits in the same bordered flex row as the
            // framework's own field icons. AD_Image FontName first, then the bitmap
            // thumbnail, else a default icon so every field's left edge stays aligned.
            // EXCEPTION: YesNo (checkbox) fields carry their own label and have no
            // input-group/underline, so an icon prepend doesn't fit.
            if (kind !== "yesno") {
                var $prep = $('<div class="input-group-prepend"><span class="input-group-text"></span></div>');
                var $cell = $prep.find(".input-group-text");
                if (m.IconFont) {
                    $cell.append($('<i aria-hidden="true"></i>').attr("class", m.IconFont));
                } else if (m.ImageUrl) {
                    var base = (window.VIS && VIS.Application && VIS.Application.contextUrl) || "";
                    $cell.append($('<img alt="" />').attr("src", base + m.ImageUrl)
                        .on("error", function () { $cell.empty().append('<i aria-hidden="true" class="fa fa-file-text"></i>'); }));
                } else {
                    $cell.append('<i aria-hidden="true" class="fa fa-file-text"></i>');
                }
                $field.prepend($prep);
            }
            // Mark mandatory fields so CSS can show the red asterisk indicator.
            $field.toggleClass("vas-mtl-dyn-mandatory", dynMandatory(line, m));
            return $field.attr("data-col", m.ColumnName);
        }

        /* ---------- native Vienna controls (VIS.Controls.* via MLookupFactory) ----------
         * Mirrors the framework's getControl(): builds the real dictionary control for a
         * column by AD_Reference_ID - native combo / search / date / amount / checkbox with
         * proper lookups + formatting. Used for the modal fields; falls back to the
         * lightweight controls when VIS.Controls isn't present or a type isn't handled.
         * Toggle off with VAS_VIENNA_CTRL = false. */
        var VAS_VIENNA_CTRL = true;

        function viennaAvailable() {
            return !!(VAS_VIENNA_CTRL && window.VIS && VIS.Controls && VIS.DisplayType && VIS.MLookupFactory);
        }

        function isChangeKind(dt) {
            var DT = VIS.DisplayType;
            return dt == DT.YesNo || DT.IsDate(dt) || DT.IsLookup(dt) || dt == DT.ID;
        }

        /* MLookup cache. Building a column's lookup is the bulk of the "..." modal's open
           cost, and the SAME Additional-Info columns are rebuilt every time ANY line's modal
           opens. Cache the lookup per column+type so it is created once and reused on every
           later open. One modal is open at a time and the lookup is a shared read data
           source, so reuse is safe; the cache lives for the panel session. */
        var _mlookupCache = {};
        var _LOOKUP_FAILED = {}; // sentinel: marks a column whose getMLookUp threw, so we never retry
        function getCachedMLookUp(vctx, windowNo, adColumnId, displayType) {
            var key = (adColumnId || 0) + "_" + displayType;
            if (_mlookupCache[key] === _LOOKUP_FAILED) return null; // previous attempt failed - don't retry
            if (!_mlookupCache[key]) {
                try {
                    _mlookupCache[key] = VIS.MLookupFactory.getMLookUp(vctx, windowNo, adColumnId, displayType);
                } catch (e) {
                    _mlookupCache[key] = _LOOKUP_FAILED; // prevent duplicate server calls on retry
                    throw e; // re-throw so tryViennaControl's catch logs it and returns null
                }
            }
            return _mlookupCache[key];
        }

        /* Prime the framework window context (VIS.context @ this panel's windowNo) with the
           movement HEADER + the CURRENT line's column values, so a modal FK control's
           AD_Val_Rule resolves its @tokens@ against THIS line before the MLookup loads.
           Writes directly via ctx.setContext() so VIS.MLookupFactory.getMLookUp() finds a
           properly initialised _vInfo map.

           Duplicate-key safety: line.values contains ALL M_MovementLine columns. On
           PostgreSQL these arrive lowercase, and fromServerRow() only re-cases columns
           present in columnNameByLc. If those lowercase names are written into VIS.context
           while the Movement window's framework context already holds the Pascal-cased
           version, the bag ends up with both, JSON.stringify emits both, and ASP.NET MVC's
           case-insensitive value provider throws "same key already added". The stage()
           helper therefore preserves the canonical name already in the bag, and the
           line-values loop only stages a column whose canonical name is known. */
        function primeLineContext(line) {
            if (!window.VIS) return;
            var ctx = VIS.context || (VIS.Env && VIS.Env.getCtx && VIS.Env.getCtx());
            if (!ctx || typeof ctx.setContext !== "function") return;
            var wn = $self.windowNo || 0;
            var bag = {};
            function coerce(val) {
                if (val === true || val === false) return val ? "Y" : "N";
                if (val instanceof Date) return dateStr(val);
                if (val == null) return "";
                return String(val);
            }
            function stage(col, val) {
                if (col == null) return;
                var lc = String(col).toLowerCase();
                // (1) metadata canonical name, (2) already-staged canonical name from the
                // header write, (3) raw col as last resort. Priority (2) ensures a
                // Pascal-cased header write is never overridden by a later lowercase DB
                // column name that would create a case-insensitive duplicate.
                var name = columnNameByLc[lc] || (bag[lc] && bag[lc].name) || col;
                bag[lc] = { name: name, value: coerce(val) };
            }
            if (parent) {
                stage("M_Movement_ID", parent.M_Movement_ID || 0);
                stage("C_BPartner_ID", parent.C_BPartner_ID || 0);
                stage("AD_Org_ID", parent.AD_Org_ID || 0);
                stage("AD_Client_ID", parent.AD_Client_ID || 0);
                stage("M_Warehouse_ID", parent.M_Warehouse_ID || 0);
                stage("MovementDate", parent.MovementDate);
                // A stock movement is not a sales transaction; a val rule gating on the sales
                // flag must see 'N' rather than an unset token.
                stage("IsSOTrx", false);
                stage("Processed", !!parent.Processed);
                stage("DocStatus", parent.DocStatus || "");
                // Every other header column the model sends as a logic token.
                var lg = parent.LogicContext || {};
                for (var lk in lg) if (lg.hasOwnProperty(lk)) stage(lk, lg[lk]);
            }
            // Stage line columns ONLY when the canonical name is known (columnNameByLc covers
            // every Additional-Info column whose val rules need @token@ resolution) OR when
            // the header already placed a proper-cased entry in the bag. Unknown extra
            // columns are skipped to avoid casing collisions with the Movement window
            // context the framework has already populated.
            var v = line.values || {};
            for (var k in v) {
                if (!v.hasOwnProperty(k)) continue;
                var klc = String(k).toLowerCase();
                if (columnNameByLc[klc] || bag[klc]) stage(k, v[k]);
            }
            // Re-assert the header org so @AD_Org_ID@ always resolves to the movement's org.
            if (parent && (parent.AD_Org_ID || 0) > 0) stage("AD_Org_ID", parent.AD_Org_ID);
            // Write each column exactly once.
            for (var key in bag) {
                if (!bag.hasOwnProperty(key)) continue;
                try { ctx.setContext(wn, bag[key].name, bag[key].value); } catch (e) { }
            }
            // Login / accounting-element tokens (@#Global@ / @$Element_*@) as #global context.
            if (parent) {
                var glc = parent.LoginContext || {};
                for (var gk in glc) {
                    if (!glc.hasOwnProperty(gk)) continue;
                    try { ctx.setContext(String(gk), String(glc[gk])); } catch (e) { }
                }
            }
        }

        /* Build the framework control for a column (or null when unsupported). */
        function makeViennaCtrl(displayType, columnName, header, refValueId, mandatory, readOnly, adColumnId) {
            var DT = VIS.DisplayType, C = VIS.Controls, upd = !readOnly;
            // The checkbox renders its OWN label with the caption text inside it - so pass
            // the caption in (no separate floating label).
            if (displayType == DT.YesNo) return new C.VCheckBox(columnName, mandatory, readOnly, upd, header || "", null, true);
            if (DT.IsDate(displayType)) { var vd = new C.VDate(columnName, mandatory, readOnly, upd, displayType, header); vd.setName(columnName); return vd; }
            if (DT.IsLookup(displayType) || DT.ID == displayType) {
                var vctx = VIS.context || (VIS.Env && VIS.Env.getCtx && VIS.Env.getCtx());
                // Cannot build a lookup control without a valid framework context. Returning
                // null makes tryViennaControl fall back to buildFallbackControl.
                if (!vctx) return null;
                var lookup = getCachedMLookUp(vctx, ($self.windowNo || 0), (adColumnId || 0), displayType);
                if (displayType != DT.Search && displayType != DT.MultiKey) {
                    return new C.VComboBox(columnName, mandatory, readOnly, upd, lookup, 50);
                }
                return new C.VTextBoxButton(columnName, mandatory, readOnly, upd, DT.Search, lookup);   // button appended by caller
            }
            if (DT.Text == displayType || DT.TextLong == displayType) return new C.VTextArea(columnName, mandatory, readOnly, upd, 50, 100, displayType);
            if (DT.IsNumeric(displayType)) {
                if (DT.Integer == displayType) return new C.VNumTextBox(columnName, mandatory, readOnly, upd, 50, 100, "FixedHeader");
                return new C.VAmountTextBox(columnName, mandatory, readOnly, upd, 50, 100, displayType, "FixedHeader");
            }
            if (displayType == DT.String) return new C.VTextBox(columnName, mandatory, readOnly, upd, 50, 100, null, null, false);
            return null;   // unsupported -> caller falls back
        }

        /* Coerce a stored line value -> what the control's setValue expects. */
        function viennaSetVal(dt, v) {
            var DT = VIS.DisplayType;
            if (v === undefined || v === null || v === "") return null;
            if (dt == DT.YesNo) return (v === true || v === "Y" || v === "true" || v === 1 || v === "1");
            if (DT.IsLookup(dt) || dt == DT.ID || DT.IsNumeric(dt)) { var n = +v; return isNaN(n) ? v : n; }
            return v;
        }
        /* Coerce a control's newValue -> what we store in line.values / save. */
        function viennaNewVal(dt, nv) {
            var DT = VIS.DisplayType;
            if (dt == DT.YesNo) return (nv === true || nv === "Y" || nv === "true") ? "Y" : "N";
            if (DT.IsDate(dt)) return nv ? dateStr(nv) : "";
            return nv;
        }

        /* Returns the native control wrapped in the framework field structure:
           .vis-control-wrap holds the control + <label>; a Search control adds
           .input-group-append for the lookup button. No custom classes. Returns null to
           fall back. */
        function tryViennaControl(line, m, kind, ro, caption) {
            if (!viennaAvailable() || kind === "ro") return null;
            var col = m.ColumnName, dt = m.AD_Reference_ID, ctrl;
            try {
                ctrl = makeViennaCtrl(dt, col, m.Name || col, m.AD_Reference_Value_ID, dynMandatory(line, m), ro, m.AD_Column_ID);
                ctrl.getControl().css("width", "100%");
            }
            catch (e) { if (window.console) console.log("VAS_247 vienna ctrl error " + col, e); return null; }
            if (!ctrl || typeof ctrl.getControl !== "function") return null;
            try {
                var iv = viennaSetVal(dt, lineVal(line, col));
                if (iv !== null) ctrl.setValue(iv);
            } catch (e) { }
            ctrl.fireValueChanged = function (ev) {
                setDyn(line, col, viennaNewVal(dt, ev ? ev.newValue : null), isChangeKind(dt));
            };
            try {
                // YesNo: the VCheckBox supplies its own label with the caption inside it - no
                // floating label / vis-input-wrap, and no separate caption <label> (that would
                // duplicate the caption).
                if (dt == VIS.DisplayType.YesNo) {
                    var $cb = $(ctrl.getControl()).attr("placeholder", " ").attr("data-placeholder", "");
                    return $('<div class="vis-control-wrap"></div>').append($cb);
                }
                var $c = $(ctrl.getControl()).attr("placeholder", " ").attr("data-placeholder", "");
                var $cw = $('<div class="vis-control-wrap"></div>').append($c).append($('<label></label>').text(caption || ""));
                // Search reference (AD_Reference_ID == 30) renders a VTextBoxButton whose
                // getBtn(0) is the info/zoom button that opens the framework Info window (the
                // control wires the click internally). Wrap it in .input-group-append and flag
                // the control data-hasbtn so vis-input-wrap lays out the button. Only for
                // Search - TableDir/Table use VComboBox's own dropdown.
                if (dt == VIS.DisplayType.Search && typeof ctrl.getBtn === "function") {
                    var btn0 = null;
                    try { btn0 = ctrl.getBtn(0); } catch (eb) { btn0 = null; }
                    var $bw = btn0 ? $('<div class="input-group-append"></div>').append(btn0) : null;
                    if ($bw && $bw.children().length) {
                        $c.attr("data-hasbtn", " ");
                        return $('<div class="input-group vis-input-wrap"></div>').append($cw).append($bw);
                    }
                }
                // Non-lookup control: same framework container so vis-input-wrap styles it.
                return $('<div class="input-group vis-input-wrap"></div>').append($cw);
            } catch (e) { if (window.console) console.log("VAS_247 vienna wrap error " + col, e); return null; }
        }

        function lineVal(line, col) {
            return VAS.PanelUtil.lineVal(line.values, col);
        }
        function setLineVal(line, col, value) {
            VAS.PanelUtil.setLineVal(line.values, col, value);
        }

        /* True when the line's product actually carries an attribute set
           (M_AttributeSet_ID > 0). Reads the raw server flag VASMTLDISP_HasAttrSet off the
           line's value bag, case-insensitively via lineVal - a saved line's keys are
           DB-cased. This is authoritative: unlike line.display.hasAttributeSet it is NOT
           OR'd with an existing instance description, so a line whose product no longer has
           an attribute set (but still carries an old instance, so AttrName is set) correctly
           reports false. Falls back to the display flag when the raw column isn't on the
           line - e.g. a brand-new line, which has no server projection but carries the pure
           product flag in display. */
        function productHasAttributeSet(line) {
            var raw = lineVal(line, "VASMTLDISP_HasAttrSet");
            if (raw === undefined || raw === null || raw === "") return !!(line.display && line.display.hasAttributeSet);
            return (parseInt(raw, 10) || 0) > 0;
        }

        /* Lightweight fallback control (plain element, no custom class - the framework
           .vis-control-wrap styles it) for when the native Vienna control is unavailable. */
        function buildFallbackControl(line, m, kind, ro) {
            var col = m.ColumnName, v = lineVal(line, col);
            if (ro || kind === "ro") {
                var disp = (kind === "fk") ? "" : dynDisplay(line, m, v);
                var $d = $('<input type="text" readonly tabindex="-1" />').val(disp);
                if (kind === "fk") ensureRefLabel(line, m, $d);
                return $d;
            }
            if (kind === "memo") {
                var $t = $('<textarea rows="2"></textarea>').val(v == null ? "" : String(v));
                $t.on("blur", function () { setDyn(line, col, $t.val()); });
                return $t;
            }
            if (kind === "string") {
                var $s = $('<input type="text" />').val(v == null ? "" : String(v));
                if (m.FieldLength > 0) $s.attr("maxlength", m.FieldLength);
                $s.on("blur", function () { setDyn(line, col, $s.val()); });
                return $s;
            }
            if (kind === "int" || kind === "number") {
                var $n = $('<input type="text" inputmode="decimal" />').val(v == null || v === "" ? "" : String(v));
                $n.on("blur", function () { setDyn(line, col, kind === "int" ? (parseInt($n.val(), 10) || 0) : parseNum($n.val())); });
                return $n;
            }
            if (kind === "date") {
                var $dt = $('<input type="date" />').val(dateStr(v));
                $dt.on("change", function () { setDyn(line, col, $dt.val(), true); });
                return $dt;
            }
            if (kind === "yesno") {
                var on = (v === true || v === "Y" || v === "true" || v === 1 || v === "1");
                var $c = $('<input type="checkbox" />').prop("checked", on);
                $c.on("change", function () { setDyn(line, col, $c.prop("checked") ? "Y" : "N", true); });
                return $c;
            }
            if (kind === "list") {
                var $l = $('<select></select>');
                $l.append($('<option value=""></option>').text(lbl("VAS_247_SelectOption", "Select")));
                for (var i = 0; i < m.RefListValues.length; i++) {
                    var rv = m.RefListValues[i];
                    var $o = $("<option></option>").attr("value", rv.Value).text(rv.Name || rv.Value);
                    if (String(v) === String(rv.Value)) $o.prop("selected", true);
                    $l.append($o);
                }
                $l.on("change", function () { setDyn(line, col, $l.val(), true); });
                return $l;
            }
            // fk (Table / TableDir / Search) - searchable dropdown via GetRefLookup.
            return buildFkControl(line, m);
        }

        /* Stored-value display for a non-FK field (List resolves from its values). */
        function dynDisplay(line, m, v) {
            if (v === undefined) v = lineVal(line, m.ColumnName);
            if (v == null || v === "") return "";
            if (m.AD_Reference_ID === 17) {
                for (var i = 0; i < (m.RefListValues || []).length; i++)
                    if (String(m.RefListValues[i].Value) === String(v)) return m.RefListValues[i].Name || m.RefListValues[i].Value;
            }
            if (line._dynDisp && line._dynDisp[m.ColumnName] != null) return line._dynDisp[m.ColumnName];
            return String(v);
        }
        function setDynDisplay(line, col, name) { if (!line._dynDisp) line._dynDisp = {}; line._dynDisp[col] = name; }

        /* Set a dynamic field value + mark dirty, then re-evaluate the modal (display
           logic / read-only / values refresh). When the column carries an
           AD_Column.Callout, hand off to runCallout - which executes the real CLIENT
           callout when its class is loaded and otherwise falls back to the server path - so
           a modal field's callout fires even when its client class isn't on the page. */
        function setDyn(line, col, value, refresh) {
            if (!additionalInfoEditable()) return;   // the modal is read-only past Drafted
            var prev = lineVal(line, col);
            setLineVal(line, col, value);
            // Keep the window context current so a dependent FK's val rule (and any control
            // built by a following refreshMoreDialog) resolves against the new value.
            primeLineContext(line);
            if (!sameVal(prev, value)) {
                markDirty(line);
                // Track which modal fields the user intentionally changed (including
                // intentional clears to null/0) so ApplyExtraColumns on the server can
                // distinguish a deliberate null from a column the user never touched.
                if (!line._dynTouched) line._dynTouched = {};
                line._dynTouched[col] = true;
                // The destination locator and instance are grid / modal twins of columns the
                // row also shows, so keep the row's display labels in step with a modal edit.
                if (col === "M_LocatorTo_ID") line.display.locatorToName = locatorName(+value) || line.display.locatorToName;
                if (col === "M_Locator_ID") line.display.locatorName = locatorName(+value) || line.display.locatorName;
            }
            var m = columnMeta[col];
            if (m && m.Callout) {
                // Snapshot the other modal fields so we can refresh just the ones the callout
                // changed.
                var before = snapshotDynValues(line);
                runCallout(line, col, function () {
                    refreshIfAffectsLogic(line, col);
                    syncMoreDialogValues(line, before, col);
                    renderTotals();   // a callout may restate the line's quantity
                });
                return;
            }
            if (refresh) refreshIfAffectsLogic(line, col);
        }

        /* Clear an Additional Info FK field to null (e.g. the user presses the × button on
           a lookup control). Mirrors setDyn but always writes null and removes the display
           name. Like setDyn, records the column in _dynTouched so the server knows the null
           was intentional and does not re-apply the column's default value on save. */
        function clearDynValue(line, col) {
            if (!columnMeta[col] || !additionalInfoEditable()) return;
            var prev = lineVal(line, col);
            setLineVal(line, col, null);
            if (line._dynDisp) delete line._dynDisp[col];
            if (!sameVal(prev, null)) {
                markDirty(line);
                if (!line._dynTouched) line._dynTouched = {};
                line._dynTouched[col] = true;
            }
        }

        /* Rebuild a single Additional-Info modal field in place without closing/reopening
           the modal. Called after a callout updates a field value that may change the
           control's mandatory state or lookup filter. */
        function rebuildDynField(line, col) {
            var $b = $("#vasMtlMoreBody");
            if (!$b.length || morePopoverFor !== line.rowId) return;
            var m = columnMeta[col];
            if (!m) return;
            var $old = $b.children('[data-col="' + col + '"]');
            if (!$old.length) return;
            $old.replaceWith(buildDynField(line, m));
            applyDynDisplay(line, $b);
        }

        /* Snapshot the current value of every curated modal field (case-insensitive). */
        function snapshotDynValues(line) {
            var snap = {}, cols = additionalInfoColumns(line);
            for (var i = 0; i < cols.length; i++) snap[cols[i].ColumnName] = lineVal(line, cols[i].ColumnName);
            return snap;
        }

        /* After a callout, rebuild the displayed control of any OTHER curated modal field
           whose line value the callout changed (the trigger field keeps its own DOM /
           focus). Only changed fields are rebuilt, so one field refreshes without
           re-creating every lookup in the modal. */
        function syncMoreDialogValues(line, before, triggerCol) {
            var $b = $("#vasMtlMoreBody");
            if (!$b.length || morePopoverFor !== line.rowId) return;
            var cols = additionalInfoColumns(line);
            for (var i = 0; i < cols.length; i++) {
                var c = cols[i].ColumnName;
                if (c === triggerCol) continue;
                var was = before.hasOwnProperty(c) ? before[c] : undefined, now = lineVal(line, c);
                if (String(was == null ? "" : was) === String(now == null ? "" : now)) continue;
                var $old = $b.children('[data-col="' + c + '"]');
                if ($old.length) $old.replaceWith(buildDynField(line, cols[i]));
            }
            // A rebuilt field starts without the hidden class - re-apply DisplayLogic.
            applyDynDisplay(line, $b);
        }

        /* Rebuild the modal only when ANOTHER curated field's DisplayLogic / ReadOnlyLogic
           references the column that just changed - otherwise leave the controls (and the
           one in focus) untouched, so selecting a value doesn't rebuild every field. */
        function refreshIfAffectsLogic(line, col) {
            var tok = "@" + col + "@";
            for (var i = 0; i < ADDITIONAL_INFO_FIELDS.length; i++) {
                var mm = columnMeta[ADDITIONAL_INFO_FIELDS[i].col];
                if (!mm || mm.ColumnName === col) continue;
                if ((mm.DisplayLogic && mm.DisplayLogic.indexOf(tok) >= 0) ||
                    (mm.ReadOnlyLogic && mm.ReadOnlyLogic.indexOf(tok) >= 0)) {
                    refreshMoreDialog(line);
                    return;
                }
            }
        }

        /* Reconcile the modal fields in place: keep existing field DOM (and its native
           controls / lookups), build only candidates not yet present, drop only `when`-
           excluded ones, then re-apply DisplayLogic via applyDynDisplay (show/hide toggle).
           So toggling a field doesn't rebuild the whole modal / re-create every lookup -
           which was the slow part. */
        function refreshMoreDialog(line) {
            var $b = $("#vasMtlMoreBody");
            if (!$b.length || morePopoverFor !== line.rowId) return;
            primeLineContext(line);   // newly-visible FK controls validate against this line
            var cols = additionalInfoColumns(line);
            var existing = {};
            $b.children("[data-col]").each(function () { existing[$(this).attr("data-col")] = this; });
            var seen = {}, prev = null;
            for (var i = 0; i < cols.length; i++) {
                var c = cols[i].ColumnName; seen[c] = true;
                var node = existing[c] || buildDynField(line, cols[i]).get(0);
                if (prev) $(node).insertAfter(prev); else $b.prepend(node);
                prev = node;
            }
            // Only `when`-excluded fields (module gates) are removed from the DOM;
            // DisplayLogic-hidden fields stay built and are toggled by applyDynDisplay so a
            // control (and its lookup) is preserved when it re-appears.
            $b.children("[data-col]").each(function () { if (!seen[$(this).attr("data-col")]) $(this).remove(); });
            var visible = applyDynDisplay(line, $b);
            $b.children(".vas-mtl-empty-message").remove();
            if (!visible)
                $b.append('<p class="vas-mtl-empty-message">' + esc(lbl("VAS_247_NoAdditionalInfo", "No additional info for this line")) + "</p>");
        }

        /* Resolve and cache an FK value's display label (existing value caption). */
        function ensureRefLabel(line, m, $input) {
            var col = m.ColumnName, v = lineVal(line, col);
            if (!v || +v <= 0) return;
            if (line._dynDisp && line._dynDisp[col] != null) { $input.val(line._dynDisp[col]); return; }
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_247_MaterialTransferBottomPanel/GetRefLookup",
                type: "POST", dataType: "json",
                data: { payload: JSON.stringify({ M_Movement_ID: parent.M_Movement_ID, ColumnName: col, Id: +v }) },
                success: function (raw) {
                    var rows = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw; rows = rows || [];
                    if (rows.length) { setDynDisplay(line, col, rows[0].Name); if ($input && $input.closest("body").length) $input.val(rows[0].Name); }
                },
                error: function () { }
            });
        }

        function buildFkControl(line, m) {
            var col = m.ColumnName;
            var $wrap = $('<div class="vas-mtl-fk" style="position:relative"></div>');
            var $i = $('<input type="text" class="vas-mtl-field__input" autocomplete="off" />').val(dynDisplay(line, m));
            $wrap.append($i);
            ensureRefLabel(line, m, $i);
            var fk = { seq: 0, deb: null, $pop: null };
            $i.on("input", function () {
                var term = $i.val();
                if (fk.deb) clearTimeout(fk.deb);
                fk.deb = setTimeout(function () { fkSearch(line, m, $wrap, $i, term, fk); }, SEARCH_DEBOUNCE);
                // Clearing the box clears the value: an FK the user emptied is an
                // intentional null, not a stale id with a blank caption.
                if (!String(term || "").trim()) clearDynValue(line, col);
            });
            $i.on("focus", function () { if (!($i.val() || "").trim()) fkSearch(line, m, $wrap, $i, "", fk); });
            $i.on("blur", function (e) {
                if (e.relatedTarget && $(e.relatedTarget).attr("data-fk-item") === "true") return;
                setTimeout(function () { if (fk.$pop) { fk.$pop.remove(); fk.$pop = null; } }, 150);
            });
            return $wrap;
        }

        function fkSearch(line, m, $wrap, $i, term, fk) {
            fk.seq++; var mySeq = fk.seq;
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_247_MaterialTransferBottomPanel/GetRefLookup",
                type: "POST", dataType: "json",
                data: { payload: JSON.stringify({ M_Movement_ID: parent.M_Movement_ID, ColumnName: m.ColumnName, Query: term, PageSize: CATALOG_PAGE_SIZE, Offset: 0, RowValues: compactCtx(line.values) }) },
                success: function (raw) {
                    if (mySeq !== fk.seq) return;
                    var rows = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw; rows = rows || [];
                    showFkPopover($wrap, $i, line, m, rows, fk);
                },
                error: function (err) { console.log(err); }
            });
        }

        function showFkPopover($wrap, $i, line, m, rows, fk) {
            if (fk.$pop) fk.$pop.remove();
            fk.$pop = $('<div class="vas-mtl-catalog-popover vas-mtl-fk-popover"></div>');
            if (!rows.length) {
                fk.$pop.html('<div class="vas-mtl-catalog__hint">' + esc(lbl("VAS_247_NoMatches", "No matches")) + "</div>");
            } else {
                for (var i = 0; i < rows.length; i++) {
                    fk.$pop.append($('<button type="button" class="vas-mtl-catalog-popover__item" data-fk-item="true"></button>')
                        .text(rows[i].Name).attr("data-id", rows[i].Id).attr("data-name", rows[i].Name));
                }
            }
            fk.$pop.on("mousedown", ".vas-mtl-catalog-popover__item", function (e) {
                e.preventDefault();
                var id = parseInt($(this).attr("data-id"), 10) || 0, name = $(this).attr("data-name") || "";
                setDynDisplay(line, m.ColumnName, name);
                $i.val(name);
                if (fk.$pop) { fk.$pop.remove(); fk.$pop = null; }
                setDyn(line, m.ColumnName, id, true);
            });
            $wrap.append(fk.$pop);
        }

        /* ---------- validation ---------- */
        function validateLine(line) {
            var v = line.values;
            if (!(v.M_Product_ID > 0))
                return { col: "M_Product_ID", msg: lbl("VAS_247_ProductRequired", "Select a product") };

            var err = VAS.PanelUtil.validateFields(v, [
                { col: "QtyEntered", msg: lbl("VAS_247_FieldRequired", "Required") + ": QtyEntered", check: function (vv) { return isMandatory("QtyEntered") && !(vv.QtyEntered > 0); } },
                { col: "C_UOM_ID", msg: lbl("VAS_247_FieldRequired", "Required") + ": C_UOM_ID", check: function (vv) { return isMandatory("C_UOM_ID") && !(vv.C_UOM_ID > 0); } },
                { col: "Description", msg: lbl("VAS_247_FieldRequired", "Required") + ": Description", check: function (vv) { var dsc = VAS.PanelUtil.lineVal(vv, "Description"); return isMandatory("Description") && !(dsc && String(dsc).trim()); } }
            ]);
            if (err) return err;

            if (!(v.QtyEntered > 0))
                return { col: "QtyEntered", msg: lbl("VAS_247_QtyRequired", "Quantity must be greater than zero") };

            // Both locators are structural, not optional: a movement that does not say where
            // the stock leaves from and arrives at cannot be completed, and
            // MMovementLine.BeforeSave would reject it anyway. Checking here means the user
            // is told on the row instead of by a framework error after the round trip.
            if (!(v.M_Locator_ID > 0))
                // Own keys (17-Sep-2026), so a site that seeded the earlier wording is not
                // left showing it.
                return { col: "M_Locator_ID", msg: lbl("VAS_247_SelectLocatorFrom", "Select the locator from which the stock is transferred.") };
            if (!(v.M_LocatorTo_ID > 0))
                return { col: "M_LocatorTo_ID", msg: lbl("VAS_247_SelectLocatorTo", "Select the locator where the stock will be transferred.") };
            // A line raised against a requisition line may not move more than it asked
            // for (17-Sep-2026); the server re-checks with the same wording.
            var reqQty = requisitionQty(line);
            if (reqQty > 0 && liveBaseQty(line) > reqQty)
                return { col: "QtyEntered", msg: qtyExceedsMsg() };
            // Moving stock from a bin to itself is a no-op the warehouse cannot act on.
            if (v.M_Locator_ID === v.M_LocatorTo_ID)
                return { col: "M_LocatorTo_ID", msg: lbl("VAS_247_LocatorSame", "The source and destination locators must differ") };

            var dyn = additionalInfoColumns(line);
            var dynRules = [];
            for (var d = 0; d < dyn.length; d++) {
                (function (dm) {
                    if (!dm.IsMandatory) return;
                    dynRules.push({
                        col: dm.ColumnName,
                        msg: lbl("VAS_247_FieldRequired", "Required") + ": " + (dm.Name || dm.ColumnName),
                        check: function (vv) {
                            if (!dynFieldVisible(line, dm)) return false;
                            if (isColumnReadOnly(line, dm.ColumnName)) return false;
                            // A YesNo column can never be "missing": an unticked box is the
                            // answer "N", not an unanswered question. Testing it for a blank
                            // makes a mandatory checkbox unsatisfiable - the field shows as
                            // Required on every line the user has not toggled twice - so a
                            // mandatory flag is treated as met and the stored value ("N"
                            // where nothing was set) is what saves.
                            if (dynFieldKind(dm) === "yesno") return false;
                            var dv = VAS.PanelUtil.lineVal(vv, dm.ColumnName);
                            var isFk = (dm.AD_Reference_ID === 18 || dm.AD_Reference_ID === 19 || dm.AD_Reference_ID === 30 || dm.AD_Reference_ID === 13);
                            return isFk ? !(+dv > 0) : (dv == null || String(dv).trim() === "");
                        }
                    });
                })(dyn[d]);
            }
            return VAS.PanelUtil.validateFields(v, dynRules);
        }

        /* Validate the supplied batch (or all unsaved lines when batch is omitted) and
           record each error ON THE LINE (line._error) so the row renders its own red
           message instead of a single toast that only names the first failure. Repaints so
           every offending record in a multi-row save is flagged in place; returns false when
           any line is invalid. The batch parameter lets saveRows validate only the rows
           being submitted, leaving any other unsaved lines untouched. */
        function validateUnsaved(batch) {
            var dirty = batch || unsavedLines();
            var anyBad = false;
            for (var i = 0; i < dirty.length; i++) {
                var err = validateLine(dirty[i]);
                dirty[i]._error = err ? err.msg : "";   // clear on now-valid rows too
                if (err) anyBad = true;
            }
            render();   // paint each row's inline error (and clear the ones that passed)
            if (anyBad) {
                // Bring the first failing row into view so it isn't missed off-screen.
                var $first = $linesBody.find(".vas-mtl-row--line.is-invalid").first();
                if ($first.length && $first[0].scrollIntoView) $first[0].scrollIntoView({ block: "nearest" });
            }
            return !anyBad;
        }

        /* ---------- attribute picker dialog ----------
         * Delegated to the shared, reusable VIS.AttributeControl
         * (Scripts/app/util/AttributeControl.js). We pass this panel's helpers so the look
         * and behaviour match the rest of the panel, and apply the chosen instance to the
         * line in onApply. (The control handles the pre-select + unchanged-OK no-op
         * internally.) */
        function openAttrDialog(line) {
            if (!line.values.M_Product_ID) return;
            // The product must actually carry an attribute set for the control to be
            // meaningful. A saved line whose product has no attribute set must not open it
            // even if the link is clicked - guard here as well as at the link's binding so
            // no caller can bypass it. Uses the raw VASMTLDISP_HasAttrSet flag, not the
            // AttrName-conflated display flag - see productHasAttributeSet.
            if (!productHasAttributeSet(line)) return;
            closeDialogs();
            VIS.AttributeControl.open({
                M_Product_ID: line.values.M_Product_ID,
                M_AttributeSetInstance_ID: line.values.M_AttributeSetInstance_ID,
                productName: line.display.productName,
                // A movement takes goods OUT of a bin, so the instance is normally one
                // already in stock (IsSOTrx: no lot creation). The picker nevertheless
                // OPENS on the New Attribute form (25-Sep-2026, as the purchase order
                // panel does); the existing-instance list, with its on-hand quantity per
                // locator, is one click away from there.
                IsSOTrx: true,
                newAttribute: true,
                // Default to hiding zero / negative qty instances; the user can toggle via
                // the control's own checkbox. Moving stock that is not there is the one
                // mistake this list should not invite.
                // "Show All (include zero and (-ve) qty)" starts TICKED (17-Sep-2026); the
                // user can untick it to see stock-on-hand instances only.
                showAll: true,
                // The same picker as the order panel (VAS_107), 25-Sep-2026: a "Code"
                // column that states the Lot No for a lot-controlled set, the Serial No
                // for a serial-controlled one, else the instance id - and translated
                // captions, never a raw "Lot" / "GuaranteeDate" / "QtyOnHand".
                codeByControl: true,
                gridLabels: {
                    code: lbl("VAS_247_Code", "Code"),
                    guaranteeDate: lbl("VAS_247_GuaranteeDate", "Guarantee Date"),
                    qtyOnHand: lbl("VAS_247_QtyOnHand", "On Hand")
                },
                lbl: lbl, esc: esc, icon: icon,
                showBusy: showBusy, showToast: showToast,
                dateStr: dateStr, fmtMoney: fmtQty, parseNum: parseNum,
                onApply: function (res) {
                    var asi = (res && res.M_AttributeSetInstance_ID) || 0;
                    line.values.M_AttributeSetInstance_ID = asi;
                    line.display.attrName = (res && res.description) || "";
                    // The picker rows are per LOCATOR, so a chosen instance also states the bin
                    // the stock is actually in. Adopt it as the source locator when the user has
                    // not already picked one - it is the bin that holds the stock they chose.
                    var loc = (res && (res.M_Locator_ID || (res.option && res.option.M_Locator_ID))) || 0;
                    if (loc > 0 && !(line.values.M_Locator_ID > 0)) {
                        line.values.M_Locator_ID = loc;
                        line.display.locatorName = locatorName(loc) || line.display.locatorName;
                    }
                    markDirty(line);
                    editing = { rowId: line.rowId, field: "description" };
                    if (asi > 0) runCallout(line, "M_AttributeSetInstance_ID");
                    else render();
                },
                // Picker dismissed without selecting -> don't leave focus stranded; land on
                // the description field (same as a product with no attribute set).
                onClose: function () {
                    editing = { rowId: line.rowId, field: "description" };
                    render();
                }
            });
        }

        /* ---------- scan dialog ---------- */
        function openScanDialog() {
            closeDialogs();
            scanState = { rows: [], input: "", error: "" };
            var backdrop = $('<div class="vas-mtl-dialog-backdrop" id="vasMtlScan"></div>');
            var dialog = $('<div class="vas-mtl-dialog vas-mtl-dialog--wide"></div>');
            dialog.html(
                '<header class="vas-mtl-dialog__header">' +
                '<div class="vas-mtl-dialog__header-row"><div class="vas-mtl-dialog__title-block">' + icon("scan-line", "▭") + '<h3 class="vas-mtl-dialog__title">' + esc(lbl("VAS_247_QuickAddBarcode", "Quick add by barcode")) + "</h3></div>" +
                '<p class="vas-mtl-dialog__hint">' + esc(lbl("VAS_247_ScanToReviewSubmit", "Scan to add · review · submit")) + "</p></div>" +
                '<p class="vas-mtl-dialog__sub">' + esc(lbl("VAS_247_ScanHint", "Scan a product barcode; items collect below. Duplicate scans increase quantity.")) + "</p>" +
                '<div class="vas-mtl-scan-input"><button type="button" class="vas-mtl-scan-input__icon" data-act="sim-scan" title="' + esc(lbl("VAS_247_SimulateScan", "Simulate scan")) + '">' + icon("scan-line", "▭") + "</button>" +
                '<input type="text" id="vasMtlScanInput" placeholder="' + esc(lbl("VAS_247_ListeningScans", "Listening for scans… (type a code + Enter)")) + '" autocomplete="off" /></div>' +
                '<p class="vas-mtl-dialog__error vas-mtl-is-hidden" id="vasMtlScanError"></p></header>' +
                '<div class="vas-mtl-dialog__body vas-mtl-dialog__body--fixed">' +
                '<div class="vas-mtl-scan-empty" id="vasMtlScanEmpty"><div class="vas-mtl-scan-empty__badge">' + icon("scan-line", "▭") + "</div>" +
                '<p class="vas-mtl-scan-empty__title">' + esc(lbl("VAS_247_ScanToBegin", "Scan a barcode to begin")) + '</p><p class="vas-mtl-scan-empty__hint">' + esc(lbl("VAS_247_ScanExampleCode", "e.g. PRD-BLW-001")) + '</p></div>' +
                '<div class="vas-mtl-scan-grid vas-mtl-is-hidden" id="vasMtlScanGrid"><div class="vas-mtl-scan-grid__head"><div>' + esc(lbl("VAS_247_Code", "Code")) + "</div><div>" + esc(lbl("VAS_247_Product", "Product")) +
                "</div><div>" + esc(lbl("VAS_247_Status", "Status")) + "</div><div>" + esc(lbl("VAS_247_Qty", "Qty")) + '</div><div></div></div><div class="vas-mtl-scan-grid__body" id="vasMtlScanRows"></div></div></div>' +
                '<footer class="vas-mtl-dialog__footer"><p class="vas-mtl-dialog__summary" id="vasMtlScanSummary">' + esc(lbl("VAS_247_NoScans", "No scans yet")) + "</p>" +
                '<div class="vas-mtl-dialog__actions"><button type="button" class="vas-mtl-btn vas-mtl-btn--ghost" data-act="close-scan">' + esc(lbl("VAS_247_Cancel", "Cancel")) +
                '</button><button type="button" class="vas-mtl-btn vas-mtl-btn--primary" data-act="submit-scan" disabled>' + esc(lbl("VAS_247_AddLines", "Add lines")) + "</button></div></footer>");
            backdrop.append(dialog);
            $("body").append(backdrop);

            backdrop.on("mousedown", function (e) { if (e.target === backdrop[0]) closeDialogs(); });
            var $field = dialog.find("#vasMtlScanInput");
            $field.on("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); handleScan($field.val()); $field.val(""); } });
            dialog.on("click", "[data-act=sim-scan]", function () { $field.focus(); });
            dialog.on("click", "[data-act=close-scan]", closeDialogs);
            dialog.on("click", "[data-act=submit-scan]", submitScan);
            dialog.on("click", ".vas-mtl-scan-del", function () { var id = $(this).attr("data-id"); scanState.rows = scanState.rows.filter(function (r) { return r.id !== id; }); renderScanRows(); });
            dialog.on("click", "[data-qminus]", function () { stepScan($(this).attr("data-qminus"), -1); });
            dialog.on("click", "[data-qplus]", function () { stepScan($(this).attr("data-qplus"), 1); });
            dialog.on("input", "[data-qinput]", function () { var r = scanRow($(this).attr("data-qinput")); if (r) r.qty = ($(this).val().replace(/[^0-9]/g, "") || "1"); });
            setTimeout(function () { $field.focus(); }, 0);
        }
        function scanRow(id) { return scanState.rows.filter(function (r) { return r.id === id; })[0]; }
        function stepScan(id, dir) { var r = scanRow(id); if (!r) return; r.qty = String(Math.max(1, (parseInt(r.qty || "1", 10) || 1) + dir)); renderScanRows(); }

        function handleScan(code) {
            code = (code || "").trim(); if (!code) return;
            var existing = scanState.rows.filter(function (r) { return r.code.toLowerCase() === code.toLowerCase(); })[0];
            if (existing) { existing.qty = String((parseInt(existing.qty || "1", 10) || 1) + 1); renderScanRows(); return; }
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_247_MaterialTransferBottomPanel/ScanLookup",
                type: "GET", dataType: "json", data: { M_Movement_ID: parent.M_Movement_ID, code: code },
                success: function (raw) {
                    var it = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    scanState.rows.push({ id: "s" + (++rowCounter), code: code, item: (it && it.RecordId > 0) ? it : null, qty: "1" });
                    scanState.error = (it && it.RecordId > 0) ? "" : lbl("VAS_247_NoMatchFor", "No catalog match for") + ' "' + code + '"';
                    renderScanRows();
                },
                error: function (err) { console.log(err); }
            });
        }

        function renderScanRows() {
            var d = $("#vasMtlScan"); if (!d.length) return;
            var err = d.find("#vasMtlScanError");
            err.toggleClass("vas-mtl-is-hidden", !scanState.error).text(scanState.error);
            var empty = d.find("#vasMtlScanEmpty"), grid = d.find("#vasMtlScanGrid");
            if (!scanState.rows.length) { empty.removeClass("vas-mtl-is-hidden"); grid.addClass("vas-mtl-is-hidden"); }
            else {
                empty.addClass("vas-mtl-is-hidden"); grid.removeClass("vas-mtl-is-hidden");
                var body = d.find("#vasMtlScanRows"); body.empty();
                scanState.rows.forEach(function (r) {
                    var matched = !!r.item;
                    var badge = matched ? "product" : "danger";
                    var blabel = matched ? lbl("VAS_247_Product", "Product") : lbl("VAS_247_Unknown", "Unknown");
                    var row = $('<div class="vas-mtl-scan-grid__row' + (matched ? "" : " is-unknown") + '"></div>');
                    row.html('<span class="vas-mtl-scan-grid__code">' + esc(r.code) + '</span><span class="vas-mtl-scan-grid__name">' + esc(matched ? r.item.DisplayName : "—") +
                        '</span><span class="vas-mtl-badge vas-mtl-badge--' + badge + '">' + esc(blabel) + "</span>" +
                        '<div class="vas-mtl-qty-stepper"><button type="button" data-qminus="' + r.id + '" ' + (!matched || parseInt(r.qty, 10) <= 1 ? "disabled" : "") + ">−</button>" +
                        '<input type="text" inputmode="numeric" data-qinput="' + r.id + '" value="' + esc(r.qty) + '" ' + (matched ? "" : "disabled") + ' />' +
                        '<button type="button" data-qplus="' + r.id + '" ' + (matched ? "" : "disabled") + ">+</button></div>" +
                        '<button type="button" class="vas-mtl-icon-btn--danger vas-mtl-scan-del" data-id="' + r.id + '">' + icon("trash", "🗑") + "</button>");
                    body.append(row);
                });
            }
            var matched = scanState.rows.filter(function (r) { return !!r.item; });
            var units = matched.reduce(function (a, r) { return a + (parseInt(r.qty || "0", 10) || 0); }, 0);
            var unknown = scanState.rows.length - matched.length;
            d.find("#vasMtlScanSummary").text(!scanState.rows.length ? lbl("VAS_247_NoScans", "No scans yet")
                : matched.length + " " + lbl("VAS_247_Matched", "matched") + " · " + units + " " + lbl("VAS_247_Units", "unit(s)") + (unknown > 0 ? " · " + unknown + " " + lbl("VAS_247_Unknown", "unknown") : ""));
            d.find("[data-act=submit-scan]").prop("disabled", matched.length === 0).text(lbl("VAS_247_AddLines", "Add lines") + (matched.length ? " (" + matched.length + ")" : ""));
        }

        function submitScan() {
            var added = [];
            var maxLine = 0;
            for (var i = 0; i < lines.length; i++) maxLine = Math.max(maxLine, lines[i].values.Line || 0);
            scanState.rows.forEach(function (r) {
                if (!r.item) return;
                maxLine += 10;
                var qty = parseInt(r.qty || "1", 10) || 1;
                var line = {
                    rowId: "r" + (++rowCounter), status: "new", dirty: true,
                    _productType: r.item.ProductType || "",
                    values: {
                        M_MovementLine_ID: 0, Line: maxLine, M_Product_ID: r.item.RecordId,
                        M_AttributeSetInstance_ID: 0, M_AttributeSetInstanceTo_ID: 0,
                        M_Locator_ID: 0, M_LocatorTo_ID: 0,
                        C_UOM_ID: r.item.C_UOM_ID || 0, QtyEntered: qty, MovementQty: 0, Description: ""
                    },
                    display: {
                        productValue: r.item.SearchKey || "", productName: r.item.DisplayName,
                        uomName: r.item.UomName || "", locatorName: "", locatorToName: "",
                        attrName: "", hasAttributeSet: !!r.item.HasAttributeSet
                    }
                };
                seedAllColumns(line.values);
                lines.unshift(line); added.push(line);
            });
            closeDialogs(); render();
            // Each scanned line still needs its locators, so they come in flagged invalid on
            // the first Save rather than being silently unsaveable.
            added.forEach(function (l) { runCallout(l, "M_Product_ID"); });
        }

        /* Tab off the last cell ("...") saves the pending row(s). A new line is NOT
           auto-created - the user adds the next line manually via the Add button. A
           blank/invalid row blocks with the same message the Save button shows. */
        function saveThenAddLine() {
            if (!panelEditable()) { showToast(docMsg("VAS_247_NotEditable", "This {0} cannot take new lines")); return; }
            if (unsavedLines().length) afterCallouts(function () { saveRows(); });   // wait for in-flight callout first
            editing = null; render();
        }

        /* ---------- save / delete ---------- */
        /* Commit whatever inline cell editor is focused right now (its blur handler does
           the value commit + re-render). Called before a toolbar Save so a value the user
           just typed but hasn't blurred yet is included in the save. */
        function flushActiveEdit() {
            var el = document.activeElement;
            if (!el || !$root || !$root[0] || !$root[0].contains(el)) return;
            var tag = el.tagName;
            if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") $(el).triggerHandler("blur");
        }

        function buildRowPayload(l) {
            var v = l.values;
            // Core fields drive the business setters; Values carries the full column bag so
            // every callout- and modal-set column is persisted server-side.
            return {
                M_MovementLine_ID: v.M_MovementLine_ID || 0, RowKey: l.rowId, Line: v.Line || 0,
                M_Product_ID: v.M_Product_ID || 0,
                M_AttributeSetInstance_ID: v.M_AttributeSetInstance_ID || 0,
                M_AttributeSetInstanceTo_ID: v.M_AttributeSetInstanceTo_ID || 0,
                M_Locator_ID: v.M_Locator_ID || 0, M_LocatorTo_ID: v.M_LocatorTo_ID || 0,
                C_UOM_ID: v.C_UOM_ID || 0,
                QtyEntered: v.QtyEntered || 0, MovementQty: v.MovementQty || 0,
                Description: v.Description || "",
                Values: v,
                // Columns the user intentionally changed in the Additional Info modal.
                // ApplyExtraColumns uses this list to distinguish a deliberate null (should
                // be persisted) from a column the user never touched (keep the DB value).
                TouchedCols: l._dynTouched ? Object.keys(l._dynTouched) : []
            };
        }

        /* Replay any rows queued while a save was in flight. Called from the success /
           error handlers of saveRows so rows the user edited or added during the previous
           POST are picked up automatically without another explicit Save click. */
        function flushPendingSave() {
            var ids = pendingSaveIds; pendingSaveIds = {};
            for (var k in ids) { if (ids.hasOwnProperty(k)) { saveRows(null, ids); return; } }
        }

        /* One async callout finished. Drains the waiter queue once nothing is outstanding. */
        function calloutSettled() {
            if (calloutPending > 0) calloutPending--;
            if (calloutPending > 0 || !calloutWaiters.length) return;
            var waiters = calloutWaiters;
            calloutWaiters = [];
            for (var i = 0; i < waiters.length; i++) {
                try { waiters[i](); } catch (ex) { if (window.console) console.log(ex); }
            }
        }

        /* Run fn once every in-flight callout has applied its values — immediately when
           none is pending. Used by Save so a quantity typed and Saved without tabbing out
           is persisted with the callout's recomputed base-unit MovementQty. */
        function afterCallouts(fn) {
            if (!calloutPending) { fn(); return; }
            var ran = false;
            var once = function () { if (ran) return; ran = true; fn(); };
            calloutWaiters.push(once);
            // Backstop: never let a wedged callout block Save forever.
            setTimeout(once, CALLOUT_WAIT_MS);
        }

        /* The single Save entry point for every user gesture (Save button, keyboard
           shortcut). Commits the focused cell then waits for any in-flight callout to
           finish before posting. */
        function flushAndSave() {
            flushActiveEdit();
            afterCallouts(function () { saveRows(); });
        }

        /* Save the currently-unsaved lines as a non-blocking batch. Each saved row shows
           its OWN per-row spinner (like a callout) instead of a panel-wide overlay, and is
           locked from editing until the save returns - so the user can keep working (Add
           line, edit other rows) while the save is in flight.
           restrictIds (optional): map of rowId -> true. When supplied only those rows are
           saved; used by flushPendingSave to replay a queued partial batch. */
        function saveRows(done, restrictIds) {
            commitMorePopover();
            if (!panelEditable()) { if (done) done(false); return; }   // read-only when doc completed/void/closed
            if (isHeaderDirty()) { showToast(lbl("VAS_247_SaveHeaderFirst", "Please save the header record before adding lines.")); if (done) done(false); return; }
            var batch = unsavedLines();
            if (restrictIds) batch = batch.filter(function (l) { return restrictIds[l.rowId]; });
            if (!batch.length || !parent) { if (done) done(false); return; }
            if (!validateUnsaved(batch)) { if (done) done(false); return; }   // AD_Column mandatory + locator validation
            // Prevent a concurrent POST from racing on the same DB transaction. Queue the
            // row IDs instead; flushPendingSave replays them once this POST returns.
            if (saveInFlight) {
                batch.forEach(function (l) { pendingSaveIds[l.rowId] = true; });
                if (done) done(false);
                return;
            }
            saveInFlight = true;
            var rows = batch.map(buildRowPayload);
            // A save stays on the page it was made from: the server numbers new lines above
            // every existing one, so from a later page they move to the FIRST page and leave
            // this one (07-Oct-2026).
            // Lock + show a per-row spinner on each saving row.
            batch.forEach(function (l) { l._saving = true; setRowBusy(l, true, lbl("VAS_247_Saving", "Saving…")); });
            renderHeaderButtons();   // the batch no longer counts as "unsaved" -> Save mutes
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_247_MaterialTransferBottomPanel/SaveLines",
                type: "POST", dataType: "json",
                data: { payload: JSON.stringify({ M_Movement_ID: parent.M_Movement_ID, AD_Window_ID: $self.AD_Window_ID || 0, Page: linePage, Lines: rows }) },
                success: function (raw) {
                    batch.forEach(function (l) { l._saving = false; });
                    var res = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    saveInFlight = false;
                    if (res && res.Success) {
                        applyLinePaging(res); mergeSavedLines(batch, res.Lines);
                        showToast(lbl("VAS_247_LinesSaved", "Lines saved"));
                        refreshSummary(); refreshHeaderRecord();
                        if (done) done(true);
                    }
                    else { batch.forEach(function (l) { setRowBusy(l, false); }); showServerSaveErrors(batch, res); if (done) done(false); }
                    flushPendingSave();
                },
                error: function (err) {
                    console.log(err);
                    batch.forEach(function (l) { l._saving = false; setRowBusy(l, false); });
                    saveInFlight = false;
                    showServerSaveErrors(batch, null);
                    if (done) done(false);
                    flushPendingSave();
                }
            });
        }

        /* Paint server-side save failures on their record rows (line._error) instead of a
           single toast - so every failing record in a multi-row save is flagged in place.
           Falls back to the first row (then a toast) for a batch-level error with no
           per-line mapping. */
        function showServerSaveErrors(batch, res) {
            var errs = (res && res.LineErrors) || [];
            var mapped = 0;
            for (var i = 0; i < errs.length; i++) {
                var l = findBatchLine(batch, errs[i]);
                if (l) { l._error = errs[i].Message || lbl("VAS_247_SaveFailed", "Save failed"); mapped++; }
            }
            if (!mapped) {
                // No per-line info (e.g. a batch-level exception) - still show it in place on
                // the first row, and toast as a safety net.
                var detail = (res && res.ErrorDetail) ? res.ErrorDetail : "";
                var msg = lbl((res && res.ErrorKey) || "VAS_247_SaveFailed", "Save failed") + (detail ? " - " + detail : "");
                if (batch.length) batch[0]._error = msg; else showToast(msg);
            }
            render();
            var $first = $linesBody.find(".vas-mtl-row--line.is-invalid").first();
            if ($first.length && $first[0].scrollIntoView) $first[0].scrollIntoView({ block: "nearest" });
        }

        /* Match a server LineSaveError back to its client line: by RowKey (the client
           rowId), then by M_MovementLine_ID (existing lines), then by Line number. */
        function findBatchLine(batch, e) {
            var i;
            if (e && e.RowKey) { for (i = 0; i < batch.length; i++) if (batch[i].rowId === e.RowKey) return batch[i]; }
            if (e && e.M_MovementLine_ID > 0) { for (i = 0; i < batch.length; i++) if ((batch[i].values.M_MovementLine_ID || 0) === e.M_MovementLine_ID) return batch[i]; }
            if (e && e.Line > 0) { for (i = 0; i < batch.length; i++) if ((batch[i].values.Line || 0) === e.Line) return batch[i]; }
            return null;
        }

        /* Replace just the saved lines with the server's fresh copies, while PRESERVING any
           client line the save did not cover: brand-new lines the user started while the
           save was in flight, and saved lines they are mid-editing (still dirty, not in
           this batch). Without this, the server's full line list would clobber that
           in-progress work. */
        function mergeSavedLines(batch, serverRows) {
            var inBatch = function (l) { return batch.indexOf(l) >= 0; };
            // Saved lines edited after the batch started - keep the client (dirty) copy.
            var dirtyById = {};
            lines.forEach(function (l) {
                var id = l.values.M_MovementLine_ID || 0;
                if (id > 0 && !inBatch(l) && l.dirty) dirtyById[id] = l;
            });
            // Brand-new client lines not part of this batch (added during the save).
            var newKeep = lines.filter(function (l) { return (l.values.M_MovementLine_ID || 0) <= 0 && !inBatch(l); });
            var merged = (serverRows || []).map(function (r) {
                var kept = dirtyById[r.M_MovementLine_ID];
                if (kept) delete dirtyById[r.M_MovementLine_ID];
                return kept || fromServerRow(r);
            });
            // An edited line the returned page does not carry (it moved off the page while the
            // save was in flight) is kept rather than dropped with its edit.
            var strayDirty = Object.keys(dirtyById).map(function (k) { return dirtyById[k]; });
            lines = newKeep.concat(merged, strayDirty);
            if (editing && !lineById(editing.rowId)) editing = null;
            render();
        }

        /* Rebuild from the server rows after a DELETE while PRESERVING unsaved client work,
           so deleting one existing record doesn't discard other rows the user is still
           creating / editing. Brand-new client lines (id<=0) and dirty edits on existing
           lines (id>0) are kept as-is; clean saved lines are refreshed from the server
           rows. A deleted line is simply absent from serverRows (and any selected
           client-only new line was already spliced out by the caller), so it drops out
           naturally. Because page navigation is blocked while unsaved lines exist, all
           unsaved / dirty rows are on the current page, so the returned page rows cover
           them. Mirrors mergeSavedLines - the delete is the only other full server reload. */
        function reloadLinesKeepingUnsaved(serverRows) {
            var dirtyById = {};
            lines.forEach(function (l) {
                var id = l.values.M_MovementLine_ID || 0;
                if (id > 0 && l.dirty) dirtyById[id] = l;   // edited-but-unsaved existing line
            });
            var newKeep = lines.filter(function (l) { return (l.values.M_MovementLine_ID || 0) <= 0; });
            var merged = (serverRows || []).map(function (r) {
                return dirtyById[r.M_MovementLine_ID] || fromServerRow(r);
            });
            lines = newKeep.concat(merged);
            morePopoverFor = null;
            if (editing && !lineById(editing.rowId)) editing = null;   // clear edit target if it was deleted
            render();
        }

        function deleteSelected() {
            if (!panelEditable()) return;             // read-only when doc completed/void/closed
            var sel = selectedLines(); if (!sel.length) return;
            var ids = [], localOnly = [];
            sel.forEach(function (l) { if (l.values.M_MovementLine_ID > 0) ids.push(l.values.M_MovementLine_ID); else localOnly.push(l); });
            // Never-saved rows exist only on the client, so they are simply spliced out -
            // there is nothing on the server to delete.
            localOnly.forEach(function (l) { var i = lines.indexOf(l); if (i >= 0) lines.splice(i, 1); });
            if (!ids.length) { render(); return; }
            showBusy(true);
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_247_MaterialTransferBottomPanel/DeleteLines",
                type: "POST", dataType: "json",
                data: { payload: JSON.stringify({ M_Movement_ID: parent.M_Movement_ID, AD_Window_ID: $self.AD_Window_ID || 0, Page: linePage, LineIds: ids }) },
                success: function (raw) {
                    showBusy(false);
                    var res = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (res && res.Success) {
                        applyLinePaging(res); reloadLinesKeepingUnsaved(res.Lines);
                        showToast(lbl("VAS_247_LinesDeleted", "Lines deleted"));
                        refreshSummary(); refreshHeaderRecord();
                    }
                    else showToast(lbl((res && res.ErrorKey) || "VAS_247_DeleteFailed", "Delete failed"));
                },
                error: function (err) { console.log(err); showBusy(false); showToast(lbl("VAS_247_DeleteFailed", "Delete failed")); }
            });
        }

        /* ---------- misc ---------- */
        function showToast(msg) {
            VAS.PanelUtil.showToast(msg);
        }

        function closeDialogs() { $("#vasMtlAttr, #vasMtlScan, #vasMtlMore").remove(); attrState = null; scanState = null; morePopoverFor = null; }

        function onDocMouseDown(e) {
            // The additional-fields modal manages its own outside-click (backdrop). The
            // catalog popover is torn down by its input's blur, so there is nothing to
            // dismiss here - the hook is kept because init/dispose pair on it.
        }

        // Escape closes the top-most open dialog / popover.
        $(document).on("keydown.vasmtl", function (e) {
            if (e.key !== "Escape") return;
            if (scanState) { closeDialogs(); return; }
            if (attrState) { closeDialogs(); return; }
            // The Additional-Info modal closes ONLY via its Done button (Escape ignored).
        });

        // Alt+Ctrl+N/S/D/Z/Q keyboard shortcuts via the shared utility. Registered from
        // init (not the constructor), so a parked duplicate never listens and a rebuilt
        // panel never listens twice - a second listener was what answered a shortcut
        // that had already worked with "Nothing to undo" / "Select a row to delete".
        function registerShortcuts() {
            if ($self._shortcuts) { $self._shortcuts.dispose(); $self._shortcuts = null; }
            if ($self._parked) return;
            $self._shortcuts = VAS.PanelShortcuts.register(shortcutHandlers());
        }
        function shortcutHandlers() { return {
            /**
             * Panel is active when it is visible in the DOM and a movement is loaded.
             * Both conditions must hold; the shortcut is silently ignored otherwise.
             */
            isActive: function () {
                return !!(parent && $root && $root.is(":visible"));
            },
            /**
             * Suppress shortcuts while any attribute/scan dialog or the more-modal is
             * open — the user must finish or dismiss it before acting via keyboard.
             */
            hasBlockingDialog: function () {
                return !!(attrState || scanState || morePopoverFor ||
                    document.getElementById("vasMtlAttr") ||
                    document.getElementById("vasMtlScan"));
            },
            /** Alt+Ctrl+N — add a new line, same as the Add button. */
            onNew: function () { addLine(); },
            /** Alt+Ctrl+S — save all unsaved lines, same as the Save button. */
            onSave: function () { flushAndSave(); },
            /**
             * Alt+Ctrl+D — delete the selected line(s). Shows a toast when nothing is
             * selected; the read-only guard lives inside deleteSelected.
             */
            onDelete: function () {
                if (!selectedCount()) {
                    showToast(lbl("VAS_247_SelectRowToDelete", "Select a row to delete"));
                    return;
                }
                deleteSelected();
            },
            /**
             * Alt+Ctrl+Z — undo the "active" line using the same priority chain as the
             * other panels:
             *   1. The row currently in edit mode (a field has focus).
             *   2. The first selected unsaved row.
             *   3. The first unsaved row on the page (no selection required).
             *   4. Toast "Nothing to undo" when there is nothing to revert.
             * A saved+dirty line reverts to its pristine snapshot (undoLine); a
             * never-saved line is discarded entirely (discardNewLine).
             */
            onUndo: function () {
                if (!panelEditable()) return;
                var wKey = String($self.windowNo || 0);
                var editLine = (editing && lineById(editing.rowId)) || null;
                var target = editLine;
                if (!target || !(target.status === "new" || target.dirty)) {
                    target = selectedLines().filter(function (l) { return !l._saving && (l.status === "new" || l.dirty); })[0] || null;
                }
                if (!target) {
                    for (var i = 0; i < lines.length; i++) {
                        if (!lines[i]._saving && (lines[i].status === "new" || lines[i].dirty)) { target = lines[i]; break; }
                    }
                }
                if (!target) {
                    // Text typed into the open cell but not committed yet IS a change: the
                    // undo drops it and leaves the cell on its committed value. It used to
                    // count as nothing, because the line itself was still clean.
                    if (editLine && activeEditorHasPendingText()) {
                        editing = null; detachActiveEditor(); render();
                        LAST_UNDO_BY_WINDOW[wKey] = Date.now();
                        return;
                    }
                    // Only a press nobody has answered is "nothing to undo". An echo of a
                    // press that has just reverted something stays silent.
                    if (Date.now() - (LAST_UNDO_BY_WINDOW[wKey] || 0) < UNDO_ECHO_MS) return;
                    showToast(lbl("VAS_247_NothingToUndo", "Nothing to undo"));
                    return;
                }
                if (target.status === "new") { discardNewLine(target); } else { undoLine(target); }
                LAST_UNDO_BY_WINDOW[wKey] = Date.now();
            },
            /**
             * Alt+Ctrl+Q — refresh the current page for the loaded movement, same as the
             * Refresh button - refused while unsaved lines are on the page (refreshLines).
             */
            onRefresh: function () { refreshLines(); }
        }; }

        this.getRoot = function () { return $root; };

        /* A parked duplicate takes over from the panel that was live for its window (that
           one has been disposed): shown, listening, and loaded with whatever record it was
           last asked for. */
        this.unpark = function () {
            if (!$self._parked) return;
            $self._parked = false;
            if ($root) $root.removeClass("vas-mtl-is-hidden");
            registerShortcuts();
            var rec = $self._parkedRecord;
            $self._parkedRecord = null;
            if (rec > 0) $self.fetchData(rec); else $self.clear(rec === 0);
        };
        this.dispose_ = function () {
            if (fitRaf) {
                if (window.cancelAnimationFrame) window.cancelAnimationFrame(fitRaf);
                else window.clearTimeout(fitRaf);
                fitRaf = null;
            }
            $(document).off("mousedown.vasmtl").off("keydown.vasmtl");
            $(window).off("resize.vasmtl");
            closeCatalog();
            closeDialogs();
        };

    };

    VAS.VAS_247_MaterialTransferBottomPanel.prototype.startPanel = function (windowNo, curTab) {
        this.windowNo = windowNo;
        this.curTab = curTab;
        if (curTab && typeof curTab.getAD_Table_ID === "function") this.table_ID = curTab.getAD_Table_ID();
        if (curTab && typeof curTab.getAD_Window_ID === "function") this.AD_Window_ID = curTab.getAD_Window_ID();
        // ONE live panel per window. When the host starts a second instance for a window
        // that already has one, this one parks: hidden, no shortcuts, no fetch - so the
        // window never shows two copies of the grid, and a shortcut is never answered
        // twice. It takes over if the live one is disposed (see dispose / unpark). A
        // repeat startPanel on the SAME instance simply rebuilds in place (init).
        var key = String(windowNo || 0);
        var live = LIVE_BY_WINDOW[key];
        if (live === this || (live && live._disposed)) live = null;
        if (live) {
            // Is that entry STALE - a panel whose window was closed without dispose being
            // called? Only a panel that has been SHOWN (the host called refreshPanelData
            // on it) and whose root has since left the document counts as stale. A panel
            // that has merely not been appended yet is NOT stale: the host builds every
            // instance for a window before it appends any root.
            var attached = false;
            try { attached = !!(live.getRoot && live.getRoot() && live.getRoot().closest("body").length); } catch (e) { attached = false; }
            if (live._everRefreshed && !attached) live = null;
        }
        this._parked = !!live;
        this._disposed = false;
        this.init();
        if (this._parked) {
            this.getRoot().addClass("vas-mtl-is-hidden");
            if (!live._parkedTwins) live._parkedTwins = [];
            live._parkedTwins.push(this);
        } else {
            LIVE_BY_WINDOW[key] = this;
        }
        // Watch the tab's data status: New Record (which the framework never reports to
        // a tab panel) clears the panel, and a doc action (Complete / Close / ...) run
        // from the header locks it at once - see onTabDataStatus.
        if (curTab && typeof curTab.addDataStatusListener === "function") {
            try { curTab.addDataStatusListener(this.tabDataListener); } catch (e) { }
        }
    };

    VAS.VAS_247_MaterialTransferBottomPanel.prototype.refreshPanelData = function (recordID, selectedRow) {
        this._everRefreshed = true;   // the host has shown this panel (see startPanel's stale test)
        if (this._parked) {
            // Remember only, for a take-over: > 0 a record, 0 a new unsaved row, -1 none.
            this._parkedRecord = (recordID > 0) ? recordID : (selectedRow !== undefined ? 0 : -1);
            return;
        }
        if (selectedRow == undefined || recordID <= 0) {
            // Pass true when a row exists in the grid but the movement has no DB ID yet
            // (new unsaved record), so the panel shows a blank body rather than the
            // "select a record" message.
            this.clear(selectedRow !== undefined && recordID <= 0);
            return;
        }
        this.record_ID = recordID;
        this.selectedRow = selectedRow;
        this.fetchData(recordID);
    };

    /* The framework calls sizeChanged(HEIGHT, WIDTH) - in that order - and on a window
       resize passes window.innerwidth (lower-case "w"), i.e. undefined. Both are recorded,
       but the re-fit re-measures from the DOM rather than believing either number. */
    VAS.VAS_247_MaterialTransferBottomPanel.prototype.sizeChanged = function (height, width) {
        this.panelHeight = height;
        this.panelWidth = width;
        if (typeof this.fitHostWidth === "function") this.fitHostWidth();
    };

    VAS.VAS_247_MaterialTransferBottomPanel.prototype.dispose = function () {
        this._disposed = true;
        // Remove the capture-phase shortcut listener registered during init.
        if (this._shortcuts) { this._shortcuts.dispose(); this._shortcuts = null; }
        // Release the tab watcher before curTab is dropped, or the GridTab keeps a
        // reference to this disposed panel and goes on calling into it.
        if (this.curTab && typeof this.curTab.removeDataStatusListener === "function") {
            try { this.curTab.removeDataStatusListener(this.tabDataListener); } catch (e) { }
        }
        if (typeof this.dispose_ === "function") this.dispose_();
        // Hand the window to a parked twin, if one is waiting; otherwise the entry goes.
        var key = String(this.windowNo || 0);
        if (LIVE_BY_WINDOW[key] === this) {
            delete LIVE_BY_WINDOW[key];
            var twins = this._parkedTwins || [], next = null;
            for (var i = 0; i < twins.length; i++) if (twins[i] && !twins[i]._disposed) { next = twins[i]; break; }
            if (next) {
                LIVE_BY_WINDOW[key] = next;
                next._parkedTwins = twins.filter(function (t) { return t !== next && t && !t._disposed; });
                try { next.unpark(); } catch (e) { if (window.console) console.log(e); }
            }
        }
        this._parkedTwins = null;
        $("#vasMtlAttr, #vasMtlScan, #vasMtlMore, .vas-mtl-toast").remove();
        this.record_ID = 0; this.table_ID = 0; this.windowNo = 0;
        this.curTab = null; this.selectedRow = null;
        this.panelWidth = null; this.panelHeight = null;
    };

})(VAS, jQuery);
