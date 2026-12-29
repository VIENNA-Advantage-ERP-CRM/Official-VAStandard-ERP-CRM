// VAS_218_CreateOppLines.js
// Module  : VAS_218 – Create Opp Lines Bottom Panel
// Purpose : Bottom-panel tab for managing opportunity lines on the CRM Opportunity window.
//           Adapted from VAS_107_CreateOrderBottomPanel.js
// Author  : NT
// Date    : 21-Aug-2026
// Chronological development:
//   NT   21-Aug-2026  Created (adapted from VAS_107)
//        04-Nov-2026  Product/charge dropdown now follows its input on scroll/resize instead of staying put
//        04-Nov-2026  Qty / Planned Price inputs: field-length cap (16 fallback) and instant clamp to the max value
//        04-Nov-2026  Row Undo icon moved into its own last grid column, plain amber icon (matches VAS_107)
//        04-Nov-2026  Refresh / page change only warn about unsaved lines that have a Product or Charge selected
//        04-Nov-2026  Saved line with no attribute shows "---" instead of "Set attribute…" (matches VAS_107)
//        04-Nov-2026  Choosing an attribute re-prices the line (attribute price from the price list) instead of zeroing it
//        04-Nov-2026  Save is ignored while a save is in flight (repeated clicks inserted duplicate lines)
//        04-Nov-2026  Delete refreshes the header record (was save only); own refresh echo no longer reloads the grid
//        10-Nov-2026  Texts via VIS.Msg.translate (loadMessages); amounts, quantities and counts formatted in the browser culture
//        19-Nov-2026  Qty / Planned Price inputs: shown, typed and parsed with the browser culture's decimal mark (parseInputNum)
//        20-Nov-2026  Lines can be edited while the opportunity header has unsaved changes (the "save the tab first"
//                     block is gone, as VAS_074 / VAS_304): line Save / Delete save the header first (Commit Warning
//                     confirm, saveHeaderThen), the reload keeps the panel's unsaved work (mergeReloadedLines /
//                     carryUserEdits) and, after a price list VERSION change, re-prices the unsaved lines
//                     (repriceUnsavedLines). Toasts stay 5-12 s, stack, pause on hover, close on click.
//                     New AD_Message keys: VAS_218_PriceKeptNotOnList, VAS_218_PriceZeroNotOnList,
//                     VAS_218_HeaderNotSaved, VAS_218_HeaderNotConfirmed, VAS_218_LinesChangedOnServer,
//                     VAS_218_LinesChangedOnServerKept
//   VAI052 08-Dec-2026  Description: two-line text with "..." at rest and a two-line textarea editor (as VAS_074);
//                       column headings wrap to two lines before they are cut off
//   VAI052 16-Dec-2026  data-msgkey added on elements that show AD_Message text

;VAS = window.VAS || {};
(function (VAS, $) {
    "use strict";

    // ─────────────────────────────────────────────────────────────────────────
    // Constants
    // ─────────────────────────────────────────────────────────────────────────
    var LINE_PAGE_SIZE = 20;

    /** Columns that live in the panel model (used for payload filtering). */
    var PANEL_COLS = {
        M_Product_ID: 1, C_Charge_ID: 1, M_AttributeSetInstance_ID: 1,
        PlannedQty: 1, C_UOM_ID: 1, PlannedPrice: 1, PlannedAmt: 1,
        Description: 1, VAS_Opportunity_ID: 1
    };

    /** Columns whose values are surrogate IDs (need separate display text). */
    var ID_COLS = {
        M_Product_ID: 1, C_Charge_ID: 1, C_UOM_ID: 1,
        M_AttributeSetInstance_ID: 1, C_Currency_ID: 1
    };

    /** Maps logical field roles to actual DB column names. */
    var FIELD_COL = {
        uom: "C_UOM_ID",
        quantity: "PlannedQty",
        price: "PlannedPrice",
        description: "Description"
    };

    /** Tab-key order among editable cells in each row. */
    var TAB_ORDER = ["primary", "description", "quantity", "uom", "price", "more"];

    /** Maps TAB_ORDER role names to editing.field values. */
    var ROLE_TO_FIELD = {
        primary:     "product",
        description: "description",
        quantity:    "quantity",
        uom:         "uom",
        price:       "price"
    };

    /** Additional Info modal field list (no tax-related fields). */
    var ADDITIONAL_INFO_FIELDS = [
        { col: "AD_OrgTrx_ID" },
        { col: "C_Project_ID" },
        { col: "C_Campaign_ID" },
        { col: "C_Activity_ID" }
    ];

    /** Groups shown in the More popover (no Discount / Notes). */
    var MORE_FIELD_GROUPS = [
        { anchor: "AD_OrgTrx_ID", key: "VAS_218_GrpDimension", def: "Dimension", collapsed: false }
    ];

    /** Callout map – VAS_218 has no default callouts. */
    var DEFAULT_CALLOUTS = {};

    // ─────────────────────────────────────────────────────────────────────────
    // Constructor
    // ─────────────────────────────────────────────────────────────────────────
    /**
     * @constructor
     * @param {object} params - Initialisation parameters passed by the tab panel framework.
     */
    VAS.VAS_218_CreateOppLines = function (params) {
        params = params || {};
        this._params        = params;
        this._adWindowId    = params.adWindowId    || 0;
        this._adTabId       = params.adTabId       || 0;
        this._adTableId     = params.adTableId     || 0;
        this._ctx           = params.ctx           || null;
        this._isInitialized = false;
        this._isBusy        = false;
        this._container     = null;
    };

    // ─────────────────────────────────────────────────────────────────────────
    // Prototype
    // ─────────────────────────────────────────────────────────────────────────
    VAS.VAS_218_CreateOppLines.prototype = (function () {

        // ── Shared closed-over state ─────────────────────────────────────────
        var self;               // reference to the current instance
        var $self;              // jQuery wrapper of the root DOM element
        var parent = null;      // header record context (opportunity)
        var lines  = [];        // array of line objects for the current page
        var adWindowId = 0;
        var adTabId    = 0;
        var curTab     = null;  // hosting GridTab — used by tabHasUnsavedChanges()

        var linePage        = 1;
        var totalLineCount  = 0;
        var otherAmt        = 0;  // planned amount from other pages

        var columnMeta      = null; // AD_Column metadata array
        var colMetaByName   = {};   // column metadata indexed by ColumnName

        // Maximum numeric value the server-side Int32/Decimal columns can hold (mirrors VAS_107)
        var AMOUNT_MAX_VALUE = 2147483647;

        // Lookup caches
        var uomCache        = {};   // C_UOM_ID → name
        // VAI154: Standard Precision of the units (C_UOM.StdPrecision) - the general list of the panel data, and the
        // precision of the units seen on the loaded lines / callout results (id -> precision)
        var uomList         = [];
        var uomPrecCache    = {};

        // Edit state
        var activeCell      = null; // { lineIdx, role }
        var editing         = null; // { rowId: string, field: string } — which cell is in edit mode
        // Set true by refreshPanelData when header is in edit mode (selectedRow == null,
        // recordID > 0). Used as a fallback when curTab is unavailable.
        var _headerEditMode = false;
        // Catalog search state — matches VAS_107 shape for paged scroll-loading
        var catalog         = { results: [], highlight: 0, seq: 0, offset: 0, hasMore: true, loading: false, term: "", debounce: null, $pop: null, $inp: null };
        var attrState       = null; // attribute dialog state
        var scanState       = null; // barcode scan dialog state
        var morePopoverFor  = null; // line index that has the More popover open

        // DOM references
        var $grid           = null;
        var $linesBody      = null;
        var $totalsRow      = null;
        var $pager          = null;
        var $saveBtn        = null;
        var $addBtn         = null;
        var $deleteBtn      = null;
        var $refreshBtn     = null;
        var $selectAll      = null;
        var $busy           = null;   // full-panel busy overlay (vis-apanel-busy)

        // ── Full-panel busy overlay (same pattern as VAS_107) ───────────────

        /**
         * Creates the full-panel busy overlay and appends it to the document body.
         * Using position:fixed on body ensures the overlay covers the entire panel
         * regardless of scroll position or overflow clipping on ancestor elements.
         * Must be called after $self is assigned in init().
         */
        function createBusyIndicator() {
            $busy = $('<div class="vas-ol-busy-overlay" style="display:none;"></div>');
        }

        /**
         * Shows or hides the full-panel busy overlay.
         * Appends to / removes from body so it is never clipped by panel overflow.
         * @param {boolean} show
         */
        function showBusy(show) {
            if (!$busy) return;
            if (show) {
                if (!$busy.parent().length) $("body").append($busy);
                $busy.show();
            } else {
                $busy.hide();
            }
        }

        // ── Utility helpers ──────────────────────────────────────────────────

        // Browser culture used for every number / currency format in this panel
        var lang = (window.navigator && window.navigator.language) ? window.navigator.language : undefined;

        // All message keys used by this panel, translated once via VIS.Msg.translate
        var translatedTexts = null;

        /**
         * Loads every message key used by the panel with a single VIS.Msg.translate call.
         * The result is an object keyed by message key; on failure it is an empty object so
         * the English fallback texts are shown.
         */
        function loadMessages() {
            var elements = [
                "GrandTotal",
                "VAS_218_Add", "VAS_218_AddDescription", "VAS_218_AdditionalInfo", "VAS_218_AddProductCharge",
                "VAS_218_Calculating", "VAS_218_Cancel", "VAS_218_Charge", "VAS_218_Code",
                "VAS_218_ConfirmDelete", "VAS_218_Delete", "VAS_218_DeleteError", "VAS_218_Desc",
                "VAS_218_GrpDimension", "VAS_218_GuaranteeDate", "VAS_218_LoadError", "VAS_218_Loading",
                "VAS_218_More", "VAS_218_NoLines", "VAS_218_NoMatches", "VAS_218_NoOpportunity",
                "VAS_218_NothingToUndo", "VAS_218_Of", "VAS_218_Ok", "VAS_218_OppLinesSummary",
                "VAS_218_PlannedAmt", "VAS_218_PlannedPrice", "VAS_218_PlannedQtyUOM", "VAS_218_PluralS", "VAS_218_SaveRows",
                "VAS_218_Product", "VAS_218_ProductRequired", "VAS_218_Qty", "VAS_218_QtyOnHand",
                "VAS_218_QtyRequired", "VAS_218_Refresh", "VAS_218_RefreshWithUnsaved", "VAS_218_Save",
                "VAS_218_SaveError", "VAS_218_SaveSuccess", "VAS_218_Saving",
                "VAS_218_PriceKeptNotOnList", "VAS_218_PriceZeroNotOnList", "VAS_218_HeaderNotSaved",
                "VAS_218_HeaderNotConfirmed", "VAS_218_LinesChangedOnServer", "VAS_218_LinesChangedOnServerKept",
                "VAS_218_SearchProduct", "VAS_218_SelectAll", "VAS_218_SelectLine", "VAS_218_SelectRowToDelete",
                "VAS_218_SetAttribute", "VAS_218_Showing", "VAS_218_UndoChanges", "VAS_218_UndoNewLine",
                "VAS_218_UnsavedChanges", "VAS_218_UOM"
            ];
            try {
                translatedTexts = VIS.Msg.translate(VIS.Env.getCtx(), elements, true) || {};
            } catch (e) {
                translatedTexts = {};
            }
        }

        /**
         * Returns the translated text for a key, or "" when it is missing
         * (empty, equal to the key itself, or in the "[Key]" form).
         * A key that was not part of loadMessages() (e.g. an error key sent by the server)
         * is looked up with a single VIS.Msg.translate call.
         * @param {string} key
         * @returns {string}
         */
        function translated(key) {
            if (translatedTexts === null) loadMessages();
            var t = translatedTexts ? translatedTexts[key] : undefined;
            if (t === undefined && key) {
                try {
                    t = VIS.Msg.translate(VIS.Env.getCtx(), key);
                } catch (e) {
                    t = "";
                }
                if (translatedTexts) translatedTexts[key] = t || "";
            }
            if (!t || t === key || String(t).charAt(0) === "[") return "";
            return String(t);
        }

        /**
         * Translates a message key; falls back to def (when given) or the key itself.
         * @param {string} key - Message key (e.g. "VAS_218_NoLines").
         * @param {string} [def] - Optional English fallback text.
         * @returns {string} Translated text.
         */
        function msg(key, def) {
            return translated(key) || key;   // VAI154: text only from AD_Message
        }

        /**
         * Translates a label key; returns def when the key has no translation.
         * @param {string} key - Message key.
         * @param {string} def - Default/fallback text.
         * @returns {string}
         */
        function lbl(key, def) {
            return translated(key) || key;   // VAI154: text only from AD_Message
        }

        /* data-msgkey attribute for the message key(s) an element shows (comma-separated). */
        function msgKeyAttr() {
            var keys = [];
            for (var i = 0; i < arguments.length; i++) {
                if (arguments[i] && keys.indexOf(arguments[i]) < 0) { keys.push(arguments[i]); }
            }
            return keys.length ? ' data-msgkey="' + keys.join(', ') + '"' : '';
        }

        /**
         * Formats a whole number (counts, page numbers) in the browser culture.
         * @param {number} n
         * @returns {string}
         */
        function fmtInt(n) {
            var v = +n || 0;
            try { return v.toLocaleString(lang); } catch (e) { return String(v); }
        }

        /**
         * HTML-escapes a value to prevent XSS when building HTML strings.
         * @param {*} v - Raw value.
         * @returns {string} Escaped string safe for HTML attribute and text contexts.
         */
        function esc(v) {
            if (v == null) return "";
            return String(v)
                .replace(/&/g, "&amp;")
                .replace(/</g, "&lt;")
                .replace(/>/g, "&gt;")
                .replace(/"/g, "&quot;")
                .replace(/'/g, "&#39;");
        }

        /**
         * Parses a string or number to a float; returns 0 for invalid input.
         * @param {*} v
         * @returns {number}
         */
        function parseNum(v) {
            var n = parseFloat(String(v).replace(/,/g, ""));
            return isNaN(n) ? 0 : n;
        }

        // 2026-11-19: decimal / thousands marks of the BROWSER culture (QueryRules "Date, Time and
        // Amount Format - Browser Culture"). Used only for what the user types into Qty / Price.
        var numberMarks = (function () {
            var marks = { dec: ".", grp: "," };
            try {
                var parts = new Intl.NumberFormat(lang).formatToParts(11111.1);
                for (var i = 0; i < parts.length; i++) {
                    if (parts[i].type === "decimal") marks.dec = parts[i].value;
                    else if (parts[i].type === "group") marks.grp = parts[i].value;
                }
            } catch (e) { /* keep "." / "," */ }
            return marks;
        })();

        /**
         * Reads a number the user TYPED in the browser culture ("1.234,50" in de-DE, "1,234.50" in
         * en-US) into a plain JS number. Server / callout values keep using parseNum.
         * @param {*} v
         * @returns {number}
         */
        function parseInputNum(v) {
            if (typeof v === "number") return isFinite(v) ? v : 0;
            var s = String(v == null ? "" : v).split(numberMarks.grp).join("").replace(/[\s  ]/g, "");
            if (numberMarks.dec !== ".") s = s.split(numberMarks.dec).join(".");
            var n = parseFloat(s.replace(/[^0-9.\-]/g, ""));
            return isNaN(n) ? 0 : n;
        }

        // Number text for an editable input: browser decimal mark, no thousands mark.
        function fmtEditNumber(v, minFrac, maxFrac) {
            try {
                return v.toLocaleString(lang, { minimumFractionDigits: minFrac, maximumFractionDigits: maxFrac, useGrouping: false });
            } catch (e) {
                var s = v.toFixed(maxFrac);
                return numberMarks.dec !== "." ? s.replace(".", numberMarks.dec) : s;
            }
        }

        /**
         * Prevents non-numeric key presses on Qty and Price inputs.
         * Allows digits, decimal point, navigation keys, and Ctrl/Meta shortcuts.
         * Call at the start of a keydown handler before other key checks.
         * @param {KeyboardEvent} e
         */
        function blockNonNumeric(e) {
            // Let browser/OS shortcuts through (Ctrl+A, Ctrl+C, Ctrl+V, Ctrl+Z, etc.)
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            var k = e.key;
            // Allow navigation, editing, and the keys the existing handler already processes
            if (k === 'Tab' || k === 'Enter' || k === 'Escape' ||
                k === 'Backspace' || k === 'Delete' ||
                k === 'ArrowLeft' || k === 'ArrowRight' ||
                k === 'ArrowUp' || k === 'ArrowDown' ||
                k === 'Home' || k === 'End') return;
            // Allow digits and the browser culture's decimal mark (2026-11-19)
            if (/^[0-9]$/.test(k) || k === numberMarks.dec) return;
            // Block all other characters (letters, symbols, etc.)
            e.preventDefault();
        }

        /**
         * Limits a numeric text input (Qty / Planned Price) while the user types or pastes:
         *  - at most the column's field length (AD_Column.FieldLength; 16 when the metadata is
         *    missing, which is the length on the tab) — the maxlength attribute alone is not
         *    enough, it is skipped when the metadata is not loaded and a paste can bypass it;
         *  - only digits, one decimal point (and thousands commas);
         *  - a value above the largest storable number (AMOUNT_MAX_VALUE) turns into that number
         *    at once — e.g. typing the 11th digit gives 2147483647 — so the stored value always
         *    equals what the grid displays.
         * @param {jQuery} $inp
         * @param {string} col - ColumnName used to look up the field length.
         * @param {number} [maxDec] - VAI154: most decimals the box accepts (0 = whole numbers only); omitted = no limit.
         */
        function limitNumericInput($inp, col, maxDec) {
            var maxLen = colFieldLength(col) || 16;
            $inp.attr("maxlength", maxLen);
            $inp.on("input", function () {
                var s = this.value;
                var t = s.replace(/[^0-9.,]/g, "");
                var dot = t.indexOf(".");
                if (dot >= 0) t = t.slice(0, dot + 1) + t.slice(dot + 1).replace(/\./g, "");
                // VAI154: a quantity takes at most the decimals of its unit (0 = integer only)
                if (maxDec != null && !isNaN(maxDec)) {
                    dot = t.indexOf(".");
                    if (dot >= 0) t = (maxDec > 0) ? t.slice(0, dot + 1 + maxDec) : t.slice(0, dot);
                }
                if (t.length > maxLen) t = t.slice(0, maxLen);
                if (parseInputNum(t) > AMOUNT_MAX_VALUE) t = fmtEditNumber(AMOUNT_MAX_VALUE, 0, 0);
                if (t !== s) this.value = t;
            });
        }

        /**
         * Formats a number as a money string with two decimal places, in the browser culture
         * (grouping / decimal separators follow the locale). Display only - the editable
         * Price input uses fmtMoneyEdit so parseNum can read it back.
         * @param {number} n
         * @returns {string}
         */
        // VAI154: decimals of the opportunity's currency
        function amountPrecision() { return (parent && parent.StdPrecision >= 0) ? parent.StdPrecision : 2; }

        function fmtMoney(n) {
            var v = (n == null || isNaN(n)) ? 0 : parseFloat(n);
            if (Math.abs(v) > AMOUNT_MAX_VALUE) v = AMOUNT_MAX_VALUE;
            return VAS.formatAmountByBrowser(v, "", amountPrecision());   // VAI154
        }

        /**
         * Plain "1234.50" / "1234,50" text for the editable Price input (browser decimal mark,
         * no grouping). The input only accepts digits and that decimal mark and is read back with
         * parseInputNum.
         * @param {number} n
         * @returns {string}
         */
        function fmtMoneyEdit(n) {
            var v = (n == null || isNaN(n)) ? 0 : parseFloat(n);
            if (Math.abs(v) > AMOUNT_MAX_VALUE) v = AMOUNT_MAX_VALUE;
            return fmtEditNumber(v, amountPrecision(), amountPrecision());   // VAI154
        }

        /**
         * Formats an amount with the opportunity's currency in the browser culture
         * (symbol position follows the locale). Falls back to the server-supplied symbol
         * in front of the number when no ISO code is available.
         * @param {number} n
         * @returns {string}
         */
        function fmtCurrency(n) {
            var v = (n == null || isNaN(n)) ? 0 : parseFloat(n);
            if (Math.abs(v) > AMOUNT_MAX_VALUE) v = AMOUNT_MAX_VALUE;
            // VAI154: the shared VAS formatter (browser culture, currency of the opportunity)
            return VAS.formatAmountByBrowser(v, (parent && parent.CurISO) || "", amountPrecision(),
                { symbol: (parent && parent.CurSymbol) || "" });
        }

        /**
         * Formats a quantity value in the browser culture. VAI154: it shows exactly the Standard Precision
         * of its unit of measure (0 = no decimals, 3 = three); when the precision is not known the number
         * keeps its own digits (up to 6). Display only - the editable Qty input uses the generic fmtEditNumber (as SIT01_008).
         * @param {number} n
         * @param {number} [prec] - StdPrecision of the unit (undefined / null = not known)
         * @returns {string}
         */
        function fmtQty(n, prec) {
            var v = (n == null || isNaN(n)) ? 0 : parseFloat(n);
            if (Math.abs(v) > AMOUNT_MAX_VALUE) v = AMOUNT_MAX_VALUE;
            var known = (prec != null && prec !== "" && !isNaN(prec) && +prec >= 0);
            var p = known ? Math.min(+prec, 20) : 0;
            try {
                return v.toLocaleString(lang, { minimumFractionDigits: p, maximumFractionDigits: known ? p : 6 });
            } catch (e) {
                return known ? v.toFixed(p) : String(v);
            }
        }

        /**
         * Returns AD_Column.FieldLength for the named column, or 0 if not found.
         * Used to set maxlength on numeric/text inputs (mirrors VAS_107's colFieldLength).
         * @param {string} col - ColumnName (Pascal case).
         * @returns {number}
         */
        function colFieldLength(col) {
            var m = colMetaByName[col];
            return (m && +m.FieldLength) || 0;
        }

        /**
         * Returns the value of a column in a line object, normalising casing.
         * @param {object} line
         * @param {string} col - Column name (Pascal case).
         * @returns {*}
         */
        function lineVal(line, col) {
            if (!line || !line.values) return null;
            var v = line.values;
            if (v.hasOwnProperty(col)) return v[col];
            // Try lowercase lookup (PostgreSQL returns lowercase column names)
            var lc = col.toLowerCase();
            if (v.hasOwnProperty(lc)) return v[lc];
            return null;
        }

        // ── Amount / totals helpers ──────────────────────────────────────────

        /**
         * Returns the PlannedAmt for a single line.
         * @param {object} line
         * @returns {number}
         */
        function lineAmount(line) {
            return +lineVal(line, "PlannedAmt") || 0;
        }

        /**
         * VAI154: Standard Precision (C_UOM.StdPrecision) of the unit of a line, used for its quantity. The unit is looked
         * up by the line's C_UOM_ID in the unit list of the row first, then in the general list of the panel, then in the
         * precisions seen on the loaded lines / callout results. Returns null when the unit or its precision is not known.
         * @param {object} line
         * @returns {number|null}
         */
        function qtyPrec(line) {
            var id = (line && line.values) ? (parseInt(line.values.C_UOM_ID, 10) || 0) : 0;
            if (!id) return null;
            var lists = [(line._lk && line._lk.uom) || [], uomList || []];
            for (var k = 0; k < lists.length; k++) {
                for (var i = 0; i < lists[k].length; i++) {
                    if ((parseInt(lists[k][i].C_UOM_ID, 10) || 0) === id) {
                        var sp = lists[k][i].StdPrecision;
                        if (sp != null && sp !== "" && !isNaN(sp)) return Math.max(0, parseInt(sp, 10));
                    }
                }
            }
            var cp = uomPrecCache[id];
            return (cp != null && !isNaN(cp)) ? Math.max(0, cp) : null;
        }

        // ── Column metadata helpers ──────────────────────────────────────────

        /**
         * Builds colMetaByName from the columnMeta array returned by the server.
         */
        function indexColumnMeta() {
            colMetaByName = {};
            if (!columnMeta) return;
            for (var i = 0; i < columnMeta.length; i++) {
                var c = columnMeta[i];
                if (c && c.ColumnName) colMetaByName[c.ColumnName] = c;
            }
        }

        /**
         * Returns the AD_Column metadata object for the given column name.
         * @param {string} col
         * @returns {object|null}
         */
        function colMeta(col) {
            return colMetaByName[col] || null;
        }

        /**
         * Returns the callout string for a column (from metadata or DEFAULT_CALLOUTS).
         * @param {string} col
         * @returns {string}
         */
        function columnCalloutStr(col) {
            var m = colMeta(col);
            if (m && m.Callout) return m.Callout;
            return DEFAULT_CALLOUTS[col] || "";
        }

        // ── Callout infrastructure ───────────────────────────────────────────

        /**
         * Builds a minimal Ctx shim for running framework callout classes client-side.
         * @param {object} line - The line object being edited.
         * @returns {object} Ctx shim.
         */
        function makeCalloutCtx(line) {
            var v = line.values || {};
            return {
                VAS_Opportunity_ID:          parent ? parent.VAS_Opportunity_ID          : 0,
                // header values: the tab's current value while the header is unsaved (hdr)
                M_PriceList_Version_ID:      hdr("M_PriceList_Version_ID") || 0,
                C_BPartner_ID:               hdr("C_BPartner_ID")          || 0,
                C_EnquiryRdate:              hdr("C_EnquiryRdate")         || null,
                AD_Client_ID:                hdr("AD_Client_ID")           || 0,
                AD_Org_ID:                   hdr("AD_Org_ID")              || 0,
                M_Product_ID:                v.M_Product_ID    || 0,
                C_Charge_ID:                 v.C_Charge_ID     || 0,
                C_UOM_ID:                    v.C_UOM_ID        || 0,
                PlannedQty:                  v.PlannedQty      || 0,
                PlannedPrice:                v.PlannedPrice    || 0,
                PlannedAmt:                  v.PlannedAmt      || 0
            };
        }

        /**
         * Builds a minimal MTab shim for running framework callout classes client-side.
         * @param {object} line
         * @returns {object}
         */
        function makeMTab(line) {
            var v = line.values || {};
            return {
                keyColumnName: "VAS_OppLines_ID",
                getKeyNo: function () { return v.VAS_OppLines_ID || 0; },
                getValue: function (col) { return fieldGet(line, col); },
                setValue: function (col, val) { fieldSet(line, col, val); }
            };
        }

        /**
         * Gets a field value from a line, supporting special header-sourced fields.
         * @param {object} line
         * @param {string} col
         * @returns {*}
         */
        function fieldGet(line, col) {
            var v = line.values || {};
            switch (col) {
                case "VAS_Opportunity_ID":   return parent ? parent.VAS_Opportunity_ID        : 0;
                case "PlannedQty":           return v.PlannedQty  || 0;
                case "PlannedPrice":         return v.PlannedPrice || 0;
                case "PlannedAmt":           return v.PlannedAmt  || 0;
                case "M_Product_ID":         return v.M_Product_ID || 0;
                case "C_Charge_ID":          return v.C_Charge_ID  || 0;
                case "C_UOM_ID":             return v.C_UOM_ID     || 0;
                case "Description":          return v.Description  || "";
                default:                     return v[col] !== undefined ? v[col] : null;
            }
        }

        /**
         * Returns true when two field values are semantically equal so that
         * fieldSet can skip the dirty-mark when the user leaves a cell unchanged.
         * Numeric fields: null/undefined treated as 0; floating-point safe.
         * String fields: null/undefined treated as empty string.
         * @param {*} a
         * @param {*} b
         * @returns {boolean}
         */
        function sameVal(a, b) {
            if (a === b) return true;
            var na = (a == null) ? 0 : +a;
            var nb = (b == null) ? 0 : +b;
            if (!isNaN(na) && !isNaN(nb)) return na === nb;
            return String(a == null ? "" : a) === String(b == null ? "" : b);
        }

        /**
         * Sets a field value on a line, marking the column as touched and the
         * line as dirty. No-ops when the new value is identical to the current
         * value so that clicking a cell without editing does not dirty the line.
         * @param {object} line
         * @param {string} col
         * @param {*} val
         */
        function fieldSet(line, col, val) {
            if (!line.values) line.values = {};
            if (sameVal(line.values[col], val)) return;
            line.values[col] = val;
            if (!line.touchedCols) line.touchedCols = {};
            line.touchedCols[col] = true;
            line._dirty = true;
        }

        /**
         * Resolves callout class names from a callout string (semicolon-separated).
         * @param {string} calloutStr
         * @returns {Array} Array of callout instances.
         */
        function resolveCallouts(calloutStr) {
            if (!calloutStr) return [];
            var results = [];
            var parts = calloutStr.split(";");
            for (var i = 0; i < parts.length; i++) {
                var p = parts[i].trim();
                if (!p) continue;
                try {
                    // Attempt to resolve the class from the VIS callout registry
                    if (VIS && VIS.CalloutEngine && VIS.CalloutEngine.getCallout) {
                        var co = VIS.CalloutEngine.getCallout(p);
                        if (co) results.push(co);
                    }
                } catch (e) {
                    // Callout class not available client-side — will fall back to server
                }
            }
            return results;
        }

        /**
         * Marks a line as dirty (unsaved changes), making it eligible for Save.
         * @param {object} line
         */
        function markDirty(line) {
            line._dirty = true;
        }

        /**
         * Builds the spinning indicator HTML appended to a row while a callout
         * or save is in flight. Matches the VAS_107 pattern.
         * @param {string} label - Accessible aria-label text (e.g. "Saving…").
         * @param {string} [labelKey] - Message key of the label.
         * @returns {string} HTML string.
         */
        function rowSpinHtml(label, labelKey) {
            return '<span class="vas-ol-row-spin"' + msgKeyAttr(labelKey) + ' aria-label="' + esc(label || "") + '"></span>';
        }

        /**
         * Toggles the busy-spinner on the row DOM element without a full re-render,
         * so the spinner paints while a callout or save is in flight.
         * @param {object}  line  - Line to toggle.
         * @param {boolean} on    - true = show spinner, false = hide.
         * @param {string}  label - Optional aria-label shown on the spinner.
         * @param {string}  [labelKey] - Message key of the label.
         */
        function setRowBusy(line, on, label, labelKey) {
            line._busy = on;
            if (!$linesBody) return;
            var $r = $linesBody.find('[data-rowid="' + line.rowId + '"]');
            $r.toggleClass("is-busy", on);
            $r.find(".vas-ol-row-spin").remove();
            if (on) $r.append(rowSpinHtml(label || msg("VAS_218_Calculating"), label ? labelKey : "VAS_218_Calculating"));
        }

        /**
         * Runs the callout for the changed column, then calls done() when finished.
         *
         * M_Product_ID / C_Charge_ID / M_AttributeSetInstance_ID always go to the
         * server so price-list lookup, UOM default and amount calculation happen in
         * one authoritative round-trip — matching the VAS_107 pattern.
         *
         * @param {object}   line - Line being edited.
         * @param {string}   col  - ColumnName that changed.
         * @param {function} done - Optional callback invoked after the callout completes.
         */
        function runCallout(line, col, done) {
            if (!parent) { if (done) done(); return; }
            var v = line.values || {};
            if (!v.M_Product_ID && !v.C_Charge_ID) {
                renderRow(lines.indexOf(line));
                if (done) done();
                return;
            }
            // Ensure a default quantity so price-list and discount-break logic has a value.
            if (!(v.PlannedQty > 0)) v.PlannedQty = 1;

            // Product / charge / ASI: always use the server path for a full round-trip.
            if (col === "M_Product_ID" || col === "C_Charge_ID" || col === "M_AttributeSetInstance_ID") {
                setRowBusy(line, true);
                runServerCallout(line, col, function () {
                    setRowBusy(line, false);
                    renderRow(lines.indexOf(line));
                    if (done) done();
                });
                return;
            }

            // Other columns: try the AD_Column.Callout chain client-side first.
            var calloutStr = columnCalloutStr(col);
            var chain = calloutStr ? resolveCallouts(calloutStr) : null;
            if (chain && chain.length) {
                setRowBusy(line, true);
                // Run on next tick so the busy indicator paints before the
                // synchronous callout blocks the thread.
                setTimeout(function () {
                    try {
                        var ctx    = makeCalloutCtx(line);
                        var mTab   = makeMTab(line);
                        var mField = { ColumnName: col, getValue: function () { return fieldGet(line, col); } };
                        for (var i = 0; i < chain.length; i++) {
                            try { chain[i].start(ctx, null, mTab, mField, null); } catch (e) {
                                if (VIS && VIS.log) VIS.log.severe("VAS_218 callout error: " + e);
                            }
                        }
                        sanitizeLine(line);
                        applyCalloutReadback(line);
                    } finally {
                        setRowBusy(line, false);
                        renderRow(lines.indexOf(line));
                        if (done) done();
                    }
                }, 0);
                return;
            }

            // Server fallback for all other columns.
            setRowBusy(line, true);
            runServerCallout(line, col, function () {
                setRowBusy(line, false);
                renderRow(lines.indexOf(line));
                if (done) done();
            });
        }

        /**
         * Issues a GET to the RunCallout controller action with individual line-value params,
         * matching the controller's method signature exactly.
         * @param {object}   line - Line being edited.
         * @param {string}   col  - TriggerColumn for the server callout.
         * @param {function} done - Called after the response is applied (done(true)) or on error (done(false)).
         */
        function runServerCallout(line, col, done) {
            var v = line.values || {};
            $.ajax({
                url:      VIS.Application.contextUrl + "VAS_218_CreateOppLines/RunCallout",
                type:     "GET",
                dataType: "json",
                data: {
                    VAS_Opportunity_ID:        parent ? parent.VAS_Opportunity_ID : 0,
                    TriggerColumn:             col,
                    M_Product_ID:              v.M_Product_ID              || 0,
                    C_Charge_ID:               v.C_Charge_ID               || 0,
                    M_AttributeSetInstance_ID: v.M_AttributeSetInstance_ID || 0,
                    PlannedQty:                v.PlannedQty                || 1,
                    C_UOM_ID:                  v.C_UOM_ID                  || 0,
                    PlannedPrice:              v.PlannedPrice               || 0,
                    PriceOverride:             !!line._priceOverride
                },
                success: function (raw) {
                    try {
                        var res = (typeof raw === "string") ? JSON.parse(raw) : raw;
                        if (res) { applyPatch(line, res); sanitizeLine(line); applyCalloutReadback(line); }
                    } catch (e) {
                        if (VIS && VIS.log) VIS.log.severe("VAS_218 server callout parse error: " + e);
                        if (done) done(false);
                        return;
                    }
                    if (done) done(true);
                },
                error: function () { if (done) done(false); }
            });
        }

        /**
         * Applies a patch object returned by the server callout to a line's values.
         * @param {object} line
         * @param {object} patch - { Values: {}, Display: {} }
         */
        function applyPatch(line, patch) {
            if (!patch) return;
            var vals = patch.Values || {};
            for (var k in vals) {
                if (vals.hasOwnProperty(k)) {
                    // Don't let the server callout overwrite a price the user manually typed.
                    if (k === "PlannedPrice" && line._priceOverride) continue;
                    fieldSet(line, k, vals[k]);
                }
            }
            var disp = patch.Display || {};
            if (!line.display) line.display = {};
            // VAI154: the callout may choose a new unit - keep its Standard Precision for the quantity
            if (disp.uomPrecision != null && disp.uomPrecision !== "" && !isNaN(disp.uomPrecision) && parseInt(vals.C_UOM_ID, 10) > 0)
                uomPrecCache[parseInt(vals.C_UOM_ID, 10)] = parseInt(disp.uomPrecision, 10);
            for (var dk in disp) {
                if (disp.hasOwnProperty(dk)) {
                    line.display[dk] = disp[dk];
                }
            }
        }

        /**
         * Normalises numeric fields on a line after a callout runs.
         * @param {object} line
         */
        function sanitizeLine(line) {
            if (!line || !line.values) return;
            var v = line.values;
            v.PlannedQty   = parseNum(v.PlannedQty);
            v.PlannedPrice = parseNum(v.PlannedPrice);
            v.PlannedAmt   = parseNum(v.PlannedAmt);
        }

        /**
         * Reads back callout-updated display labels from the line values.
         * @param {object} line
         */
        function applyCalloutReadback(line) {
            if (!line || !line.values) return;
            var v = line.values;
            if (!line.display) line.display = {};
            // Sync UOM name from cache if available
            if (v.C_UOM_ID && uomCache[v.C_UOM_ID]) {
                line.display.uomName = uomCache[v.C_UOM_ID];
            }
        }

        // ── Data fetching ────────────────────────────────────────────────────

        /* Load counter: a response that arrives after a newer load started (another record, a
           page change, the framework's own reload after a header save) is dropped. */
        var fetchSeq = 0;

        /* Callbacks waiting for the next painted load of the record (see fetchData's onLoaded). */
        var loadWaiters = [];
        function flushLoadWaiters(ok) {
            var w = loadWaiters; loadWaiters = [];
            for (var i = 0; i < w.length; i++) { try { w[i](ok); } catch (e) { if (window.console) console.log(e); } }
        }

        /**
         * Fetches line data for the given opportunity from the server.
         *  - page (1-based) given: that page is loaded as the server has it (pager / Refresh);
         *    unsaved panel lines are discarded (those callers confirm that first).
         *  - page not given: a (re)load of the record. A reload of the SAME opportunity while the
         *    panel holds unsaved lines (e.g. after the header was saved) stays on the current
         *    page and keeps that work (mergeReloadedLines); when the header's price list VERSION
         *    changed, the unsaved lines are re-priced from the new version (repriceUnsavedLines).
         *  - onLoaded(ok): runs once a load of this opportunity has been painted (and the unsaved
         *    lines re-priced) - by this request or by a newer one that superseded it - and with
         *    false on an error or clear(). With onLoaded and no page, a reload of the same
         *    opportunity stays on the current page. As VAS_074 / VAS_304.
         * @param {number}   oppId      - VAS_Opportunity_ID
         * @param {number}   [page]     - 1-based page number
         * @param {function} [onLoaded] - called with true / false
         */
        function fetchData(oppId, page, onLoaded) {
            var hasWaiter = typeof onLoaded === "function";
            if (!oppId) { if (hasWaiter) onLoaded(false); return; }
            var isPageChange = (typeof page === "number" && page >= 1);
            var sameOpp = !!parent && +parent.VAS_Opportunity_ID === +oppId;
            var wantPage = isPageChange ? page : 1;
            if (hasWaiter) {
                loadWaiters.push(onLoaded);
                if (!isPageChange && sameOpp) wantPage = linePage;
            }
            // Same opportunity reloaded while the panel holds unsaved lines: keep them (merged in
            // the success handler) and reload the page the user is on - page changes ask to
            // discard unsaved lines first, so all of them are on the current page.
            var keepUnsaved = !isPageChange && sameOpp && hasDirtyLines();
            if (keepUnsaved) wantPage = linePage;
            var mySeq = ++fetchSeq;
            setGridBusy(true);
            // Server uses 0-based page; wantPage is 1-based.
            var reqPage = Math.max(0, (+wantPage || 1) - 1);
            $.ajax({
                url:      VIS.Application.contextUrl + "VAS_218_CreateOppLines/GetPanelData",
                type:     "GET",
                dataType: "json",
                data:     { VAS_Opportunity_ID: oppId, AD_Window_ID: adWindowId, page: reqPage },
                success: function (raw) {
                    if (mySeq !== fetchSeq) return;   // a newer load paints and answers the waiters
                    setGridBusy(false);
                    var carriedLines = [], pricingChanged = false, currencyChanged = false;
                    try {
                        // Controller double-serialises: jQuery parses outer JSON, we parse inner.
                        var res = (typeof raw === "string") ? JSON.parse(raw) : raw;
                        // The header snapshot the unsaved lines were priced against.
                        var prevParent = parent;
                        parent         = res || null;
                        var cols       = (parent && parent.Columns) || [];
                        columnMeta     = [];
                        for (var c = 0; c < cols.length; c++) columnMeta.push(cols[c]);
                        indexColumnMeta();
                        uomList        = (parent && parent.UomList) || [];   // VAI154: general unit list (with StdPrecision)
                        totalLineCount = (parent && parent.LinesTotal) || 0;
                        linePage       = parent ? (+parent.LinePage + 1) : 1;
                        otherAmt       = (parent && +parent.OtherPagesPlannedAmt) || 0;
                        // Same opportunity reloaded after its header was saved with another price
                        // list version: the saved lines were re-priced on the server and come back
                        // with this load; the lines still unsaved in the panel were priced against
                        // the old version. The opportunity has no tax, so only the version (and
                        // its currency) matter.
                        pricingChanged = !!prevParent && !!parent
                            && +prevParent.VAS_Opportunity_ID === +parent.VAS_Opportunity_ID
                            && +(prevParent.M_PriceList_Version_ID || 0) !== +(parent.M_PriceList_Version_ID || 0);
                        currencyChanged = pricingChanged && +(prevParent.C_Currency_ID || 0) !== +(parent.C_Currency_ID || 0);
                        var rows = (parent && parent.Lines) || [];
                        if (keepUnsaved && parent && +parent.VAS_Opportunity_ID === +oppId) {
                            // version changed -> the price comes from the new version, not from a typed price
                            carriedLines = mergeReloadedLines(rows, pricingChanged);
                        } else {
                            lines = [];
                            for (var i = 0; i < rows.length; i++) lines.push(fromServerRow(rows[i]));
                        }
                        renderAll();
                    } catch (e) {
                        if (VIS && VIS.log) VIS.log.severe("VAS_218 fetchData parse error: " + e);
                        showToast(msg("VAS_218_LoadError"), true, "VAS_218_LoadError");
                        flushLoadWaiters(false);
                        return;
                    }
                    var finish = function () { flushLoadWaiters(true); };
                    // re-price the unsaved panel lines against the new price list version
                    if (pricingChanged && hasDirtyLines()) repriceUnsavedLines(currencyChanged, finish);
                    // server copy + the user's edits: recalculate the amounts at the server's price
                    else if (carriedLines.length) recalcLines(carriedLines, finish);
                    else finish();
                },
                error: function () {
                    if (mySeq !== fetchSeq) return;   // a newer load answers the waiters
                    setGridBusy(false);
                    showToast(msg("VAS_218_LoadError"), true, "VAS_218_LoadError");
                    flushLoadWaiters(false);
                }
            });
        }

        /** PlannedAmt = PlannedQty x PlannedPrice (the opportunity line has no tax). */
        function recalcAmount(l) {
            var v = l.values;
            v.PlannedAmt = parseFloat((parseNum(v.PlannedQty) * parseNum(v.PlannedPrice)).toFixed(10));
        }

        /**
         * Recalculates the amounts of the given lines at their current price (the price is
         * kept), then repaints and calls done().
         * @param {Array}    list
         * @param {function} done
         */
        function recalcLines(list, done) {
            for (var i = 0; i < list.length; i++) {
                if (lines.indexOf(list[i]) < 0) continue;   // removed meanwhile
                recalcAmount(list[i]);
            }
            renderAll();
            if (done) done();
        }

        /** "<Line> (<product>)" - only "(<product>)" for a line without a number. */
        function lineLabel(l) {
            var no = +l.values.Line || 0;
            return (no > 0 ? no + " " : "") + "(" + ((l.display && l.display.productName) || "") + ")";
        }

        /** Puts saved price values back on a line (a value that was absent is removed again). */
        function restorePrices(v, old) {
            for (var k in old) {
                if (!old.hasOwnProperty(k)) continue;
                if (old[k] === undefined) delete v[k]; else v[k] = old[k];
            }
        }

        /**
         * Re-prices the panel's unsaved lines (new, or edited saved lines) after the header's
         * price list VERSION changed (as VAS_074 / VAS_304). Runs after the header was saved, so
         * the server line callout (RunCallout, which prices from the opportunity's saved version)
         * already sees the new version:
         *  - product line: the price comes from the new version - also when the user had typed a
         *    price (_priceOverride is cleared: the version decides). The prices are cleared before
         *    the call, so a product without a price on the new version comes back with
         *    PriceList 0 and PlannedPrice 0. Then, when its old PlannedPrice was not 0:
         *      same currency  -> the line keeps its previous prices;
         *      other currency -> the prices stay 0;
         *    both reported with the lines concerned;
         *  - charge line: price kept, amount recalculated.
         * done() runs when every line has settled.
         * @param {boolean}  currencyChanged
         * @param {function} done
         */
        function repriceUnsavedLines(currencyChanged, done) {
            var todo = lines.filter(function (l) {
                return !l._saving && (l._isNew || l._dirty) &&
                       (+l.values.M_Product_ID > 0 || +l.values.C_Charge_ID > 0);
            });
            var kept = [], zero = [];
            function next(i) {
                if (i >= todo.length) {
                    renderAll();
                    if (zero.length) showToast(lbl("VAS_218_PriceZeroNotOnList", "No price on the selected price list (other currency) - price set to 0 for:") + " " + zero.join(", "), false, "VAS_218_PriceZeroNotOnList");
                    if (kept.length) showToast(lbl("VAS_218_PriceKeptNotOnList", "No price on the selected price list - previous price kept for:") + " " + kept.join(", "), false, "VAS_218_PriceKeptNotOnList");
                    if (done) done();
                    return;
                }
                var l = todo[i];
                if (lines.indexOf(l) < 0) { next(i + 1); return; }   // removed meanwhile
                if (!(+l.values.M_Product_ID > 0)) { recalcAmount(l); next(i + 1); return; }
                l._priceOverride = false;   // the new version decides the price
                var v0  = l.values;
                var old = { PlannedPrice: v0.PlannedPrice, PriceList: v0.PriceList, PriceLimit: v0.PriceLimit, MarginPrice: v0.MarginPrice };
                // Cleared, so "not on the new version" comes back as 0 (the server keeps the price
                // it is sent when the product has no price there).
                v0.PlannedPrice = 0; v0.PriceList = 0; v0.PriceLimit = 0; v0.MarginPrice = 0;
                setRowBusy(l, true);
                runServerCallout(l, "C_UOM_ID", function (ok) {
                    setRowBusy(l, false);
                    var v = l.values;
                    if (!ok) {
                        // no answer: leave the line as it was
                        restorePrices(v, old);
                        recalcAmount(l);
                    } else if (!(+v.PriceList) && !(+v.PlannedPrice) && +old.PlannedPrice) {
                        if (currencyChanged) {
                            // other currency: the old price means nothing in it - leave 0
                            recalcAmount(l);
                            zero.push(lineLabel(l));
                        } else {
                            // same currency: keep the previous price
                            restorePrices(v, old);
                            recalcAmount(l);
                            kept.push(lineLabel(l));
                        }
                    }
                    next(i + 1);
                });
            }
            next(0);
        }

        /* Same value for server-change detection: empty / null alike, numbers compared as
           numbers (the server may send 10 where the snapshot holds "10.00"). */
        function sameServerVal(a, b) {
            a = (a == null) ? "" : a; b = (b == null) ? "" : b;
            if (a === b) return true;
            var sa = String(a), sb = String(b);
            if (sa !== "" && sb !== "" && !isNaN(sa) && !isNaN(sb)) return +sa === +sb;
            return sa === sb;
        }

        /* Case-insensitive read of a server column bag (PostgreSQL lowercases keys). */
        function bagVal(bag, col) {
            if (!bag || typeof bag !== "object") return undefined;
            if (bag.hasOwnProperty(col)) return bag[col];
            var lc = col.toLowerCase();
            for (var k in bag) if (bag.hasOwnProperty(k) && k.toLowerCase() === lc) return bag[k];
            return undefined;
        }

        /* The row's Updated stamp: fromServerRow keeps the server's full column bag under
           values.Values, so look there too. */
        function rowStamp(values) {
            var u = bagVal(values, "Updated");
            if (u == null && values) u = bagVal(values.Values, "Updated");
            return u;
        }

        /* Was the saved line changed on the server since the panel loaded it? The row's Updated
           stamp decides when both copies carry it; otherwise every plain column of the server's
           fresh copy is compared with the line's load-time snapshot (_saved). As VAS_304. */
        function serverRowChanged(line, fresh) {
            var base = line._saved && line._saved.values;
            if (!base) return true;
            var ua = rowStamp(base), ub = rowStamp(fresh.values);
            if (ua != null && ub != null) return !sameServerVal(ua, ub);
            var fv = fresh.values;
            for (var k in fv) {
                if (!fv.hasOwnProperty(k)) continue;
                if (fv[k] !== null && typeof fv[k] === "object") continue;   // nested column bag
                if (!sameServerVal(fv[k], base[k])) return true;
            }
            return false;
        }

        /* Columns the user types on the grid row. The amount (and list / limit price) is NOT
           carried - it is recalculated from these. UOM is read-only on saved lines but listed
           for completeness. The panel has no editable "..." fields (no _dynTouched). */
        var USER_INPUT_COLS = ["PlannedQty", "PlannedPrice", "C_UOM_ID", "M_AttributeSetInstance_ID", "Description"];

        /* Put the user's own edits of a saved line onto the server's newer copy of it. Only the
           values the user changed since the line was loaded are carried; the price only when
           the user typed it (_priceOverride) and the price list version did not change
           (priceFromList) - after a version change the server's price stays. Returns the merged
           line (still unsaved), or null when there was no user edit to carry. As VAS_304. */
        function carryUserEdits(mine, fresh, priceFromList) {
            var base = (mine._saved && mine._saved.values) || {};
            var carried = 0;
            if (!fresh.touchedCols) fresh.touchedCols = {};
            for (var i = 0; i < USER_INPUT_COLS.length; i++) {
                var c = USER_INPUT_COLS[i];
                if (c === "PlannedPrice" && (!mine._priceOverride || priceFromList)) continue;
                var mv = mine.values[c];
                if (sameServerVal(mv, base[c])) continue;
                fresh.values[c] = mv;
                fresh.touchedCols[c] = true;
                carried++;
            }
            if (!carried) return null;
            if (!fresh.display) fresh.display = {};
            if (!sameServerVal(mine.values.C_UOM_ID, base.C_UOM_ID)) fresh.display.uomName = (mine.display || {}).uomName;
            if (!sameServerVal(mine.values.M_AttributeSetInstance_ID, base.M_AttributeSetInstance_ID)) fresh.display.attrName = (mine.display || {}).attrName;
            fresh._priceOverride = priceFromList ? false : !!mine._priceOverride;
            fresh._sel   = mine._sel;
            fresh._lk    = mine._lk || fresh._lk;
            fresh.rowId  = mine.rowId;   // same row for the editor, selection and a pending save
            fresh._dirty = true;
            return fresh;
        }

        /**
         * Rebuilds the lines from a reload of the SAME opportunity without losing panel work:
         *  - new (never-saved) lines are kept as they are;
         *  - an edited saved line keeps the panel's edit when the server copy is unchanged, and
         *    a line whose own save is in flight stays as it is (its save answer refreshes it);
         *    when the server changed it (e.g. re-priced it after a version change), the server
         *    copy is taken and the user's own edits are put back on top (carryUserEdits) - the
         *    line stays unsaved and its amount is recalculated;
         *  - an edited line missing from the reloaded rows: on an opportunity that fits one page
         *    it was deleted on the server (dropped); on a multi-page one it cannot be told from
         *    "moved to another page", so it is kept.
         * Clean saved lines are refreshed from the server rows. As VAS_304.
         * @param {Array}   serverRows     - raw rows of the reload
         * @param {boolean} priceFromList  - the price list version changed
         * @returns {Array} the merged lines that need their amount recalculated
         */
        function mergeReloadedLines(serverRows, priceFromList) {
            var dirtyById = {}, seen = {}, carriedLines = [], removed = 0, newKeep = [];
            for (var i = 0; i < lines.length; i++) {
                var l  = lines[i];
                var id = +l.values.VAS_OppLines_ID || 0;
                if (id <= 0) newKeep.push(l);
                else if (l._dirty || l._saving) dirtyById[id] = l;
            }
            var merged = [];
            serverRows = serverRows || [];
            for (var j = 0; j < serverRows.length; j++) {
                var fresh = fromServerRow(serverRows[j]);
                var fid   = +fresh.values.VAS_OppLines_ID || 0;
                var mine  = dirtyById[fid];
                if (!mine) { merged.push(fresh); continue; }
                seen[fid] = true;
                if (mine._saving || !serverRowChanged(mine, fresh)) { merged.push(mine); continue; }
                var both = carryUserEdits(mine, fresh, priceFromList);
                if (!both) { merged.push(fresh); continue; }
                carriedLines.push(both);
                merged.push(both);
            }
            var onePage = linePage === 1 && (totalLineCount || 0) <= LINE_PAGE_SIZE, strays = [];
            for (var k in dirtyById) {
                if (!dirtyById.hasOwnProperty(k) || seen[k]) continue;
                if (onePage) removed++; else strays.push(dirtyById[k]);
            }
            lines = newKeep.concat(merged, strays);
            if (carriedLines.length) {
                showToast(lbl("VAS_218_LinesChangedOnServerKept",
                    "Some edited lines were changed on the server - your changes were applied to the server version"), false, "VAS_218_LinesChangedOnServerKept");
            }
            if (removed) {
                showToast(lbl("VAS_218_LinesChangedOnServer",
                    "Some edited lines were changed or removed on the server - the server version is shown for them"), false, "VAS_218_LinesChangedOnServer");
            }
            return carriedLines;
        }

        /**
         * Maps a server-returned row object to the internal line format,
         * normalising column-name casing (PostgreSQL returns lowercase).
         * @param {object} row - Raw row from the server.
         * @returns {object} Normalised line object.
         */
        function fromServerRow(row) {
            // Build a case-normalised values map
            var vals = {};

            // Helper: read from row with case-insensitive fallback
            function pick(name) {
                if (row.hasOwnProperty(name)) return row[name];
                var lc = name.toLowerCase();
                if (row.hasOwnProperty(lc)) return row[lc];
                return null;
            }

            // Use parseInt/parseFloat directly — Util is a C# server-side helper,
            // not a JS global.
            vals.VAS_OppLines_ID            = parseInt(pick("VAS_OppLines_ID"),  10) || 0;
            vals.Line                        = parseInt(pick("Line"),              10) || 0;
            vals.M_Product_ID               = parseInt(pick("M_Product_ID"),      10) || 0;
            vals.C_Charge_ID                = parseInt(pick("C_Charge_ID"),       10) || 0;
            vals.M_AttributeSetInstance_ID  = parseInt(pick("M_AttributeSetInstance_ID"), 10) || 0;
            vals.PlannedQty                 = parseNum(pick("PlannedQty"));
            vals.C_UOM_ID                   = parseInt(pick("C_UOM_ID"),          10) || 0;
            vals.PlannedPrice               = parseNum(pick("PlannedPrice"));
            vals.PlannedAmt                 = parseNum(pick("PlannedAmt"));
            vals.Description                = pick("Description") == null ? "" : String(pick("Description"));
            // Additional info fields
            vals.AD_OrgTrx_ID               = parseInt(pick("AD_OrgTrx_ID"),     10) || 0;
            vals.C_Project_ID               = parseInt(pick("C_Project_ID"),      10) || 0;
            vals.C_Campaign_ID              = parseInt(pick("C_Campaign_ID"),     10) || 0;
            vals.C_Activity_ID              = parseInt(pick("C_Activity_ID"),     10) || 0;

            // Carry through any extra columns returned by the server
            for (var k in row) {
                if (row.hasOwnProperty(k) && !vals.hasOwnProperty(k) && !vals.hasOwnProperty(k.toLowerCase())) {
                    vals[k] = row[k];
                }
            }

            // Display labels — use plain string coercion, no C# Util dependency
            var disp = {
                productName:      pick("ProductName") || pick("productname") || "",
                chargeName:       pick("ChargeName")  || pick("chargename")  || "",
                uomName:          pick("UOMName")     || pick("UomName")     || pick("uomname") || "",
                attrName:         pick("AttrName")    || pick("attrname")    || "",
                hasAttributeSet:  (pick("HasAttributeSet") || pick("hasattributeset")) === true ||
                                  (pick("HasAttributeSet") || pick("hasattributeset")) === "Y"
            };

            // Seed UOM cache
            if (vals.C_UOM_ID && disp.uomName) uomCache[vals.C_UOM_ID] = disp.uomName;
            // VAI154: Standard Precision of the unit of the line (null when the unit is not known)
            var rowPrec = pick("UOMPrecision");
            if (vals.C_UOM_ID && rowPrec != null && rowPrec !== "" && !isNaN(rowPrec)) uomPrecCache[vals.C_UOM_ID] = parseInt(rowPrec, 10);

            var line = {
                rowId:       "r" + (vals.VAS_OppLines_ID || Math.random()),
                values:      vals,
                display:     disp,
                touchedCols: {},
                _dirty:      false,
                _isNew:      false,
                _lk:         {}   // lookup sub-objects per column (e.g. UOM dropdown list)
            };
            line._saved = snapshotLine(line); // baseline for Undo after user edits
            return line;
        }

        /**
         * Deep-clones the revertible parts of a line for the Undo snapshot.
         * @param {object} line
         * @returns {object}
         */
        function snapshotLine(line) {
            return {
                values:         $.extend(true, {}, line.values),
                display:        $.extend(true, {}, line.display),
                _productType:   line._productType   || null,
                _priceOverride: line._priceOverride || false
            };
        }

        /**
         * Reverts a saved+dirty line to its last pristine snapshot (Undo Changes).
         * New lines have no snapshot — use discardNewLine to remove them instead.
         * @param {object} line
         */
        function undoLine(line) {
            if (!line || !line._saved) return;
            if (editing && editing.rowId === line.rowId) editing = null;
            closeCatalog();
            line.values         = $.extend(true, {}, line._saved.values);
            line.display        = $.extend(true, {}, line._saved.display);
            line._productType   = line._saved._productType;
            line._priceOverride = line._saved._priceOverride;
            line._dirty         = false;
            line.touchedCols    = {};
            renderAll();
            renderTotals();
        }

        /**
         * Discards a new (never-saved) line — removes it from the array without a server call.
         * Mirrors Delete for new lines: there is no snapshot to revert to.
         * @param {object} line
         */
        function discardNewLine(line) {
            if (!line) return;
            if (editing && editing.rowId === line.rowId) editing = null;
            closeCatalog();
            var i = lines.indexOf(line);
            if (i >= 0) { lines.splice(i, 1); totalLineCount = Math.max(0, totalLineCount - 1); }
            renderAll();
            renderTotals();
        }

        // ── Column seeding ───────────────────────────────────────────────────

        /**
         * Ensures all expected columns exist on a line's values map (adds zero/empty defaults).
         * Called after fromServerRow to prevent undefined-column errors in the grid.
         * @param {object} line
         */
        function seedAllColumns(line) {
            var v  = line.values;
            var defaults = {
                VAS_OppLines_ID: 0, Line: 0,
                M_Product_ID: 0, C_Charge_ID: 0, M_AttributeSetInstance_ID: 0,
                PlannedQty: 0, C_UOM_ID: 0, PlannedPrice: 0, PlannedAmt: 0,
                Description: "",
                AD_OrgTrx_ID: 0, C_Project_ID: 0, C_Campaign_ID: 0, C_Activity_ID: 0
            };
            for (var k in defaults) {
                if (defaults.hasOwnProperty(k) && v[k] === undefined) v[k] = defaults[k];
            }
        }

        // ── Grid header ──────────────────────────────────────────────────────

        /**
         * Builds the header row HTML for the line grid.
         * Columns: #, Product/Charge, Description, Planned Qty, UOM, Planned Price, Planned Amt, (actions)
         * @returns {string} HTML string.
         */
        /* VAI154: name of a field as the window shows it: AD_Field.Name in the language of the user (the server resolves
           AD_Field_Trl). The AD_Message text is the fallback while the dictionary metadata is not loaded. */
        function fieldName(col, key, fallback, keys) {
            var m = colMeta(col);
            if (m && m.Name) return m.Name;
            if (keys) keys.push(key);   // AD_Message text is shown
            return lbl(key, fallback);
        }

        /* Text of a grid column head: a single field uses its field name; a head that shows two fields joins their names. */
        function headerText(id, keys) {
            var both = function (a, b, key, fb) {
                var ma = colMeta(a), mb = colMeta(b);
                if (ma && ma.Name && mb && mb.Name) return ma.Name + " / " + mb.Name;
                if (keys) keys.push(key);
                return lbl(key, fb);
            };
            switch (id) {
                case "productcharge": return both("M_Product_ID", "C_Charge_ID", "VAS_218_Product", "Product / Charge");
                case "description":   return fieldName("Description", "VAS_218_Desc", "Description", keys);
                case "qtyuom":        return both("PlannedQty", "C_UOM_ID", "VAS_218_PlannedQtyUOM", "Qty / UOM");
                case "price":         return fieldName("PlannedPrice", "VAS_218_PlannedPrice", "Planned Price", keys);
                case "amt":           return fieldName("PlannedAmt", "VAS_218_PlannedAmt", "Planned Amt", keys);
            }
            return "";
        }

        /* One column head cell; carries data-msgkey when its text comes from AD_Message. */
        function headCell(id, cls) {
            var keys = [];
            var text = headerText(id, keys);
            return '<div class="' + cls + '" role="columnheader"' + msgKeyAttr.apply(null, keys) + '>' + esc(text) + '</div>';
        }

        function buildHeadRow() {
            var $row = $('<div class="vas-ol-row vas-ol-row--head" role="row"></div>');
            $selectAll = $('<input type="checkbox" data-msgkey="VAS_218_SelectAll" aria-label="' + esc(lbl("VAS_218_SelectAll", "Select all")) + '">');
            $row.append($('<div class="vas-ol-cell vas-ol-cell--check" role="columnheader"></div>').append($selectAll));
            $selectAll.on("change", function () {
                var checked = this.checked;
                // selection lives on the line (_sel) so it survives a re-render / reload
                for (var s = 0; s < lines.length; s++) lines[s]._sel = checked;
                if ($linesBody) {
                    $linesBody.find('.vas-ol-row--line input[type="checkbox"]').prop("checked", checked);
                    $linesBody.find('.vas-ol-row--line').toggleClass("is-selected", checked);
                }
                updateToolbarState();
            });
            $row.append(headCell("productcharge", "vas-ol-cell"));
            $row.append(headCell("description", "vas-ol-cell"));
            $row.append(headCell("qtyuom", "vas-ol-cell vas-ol-cell--right"));
            $row.append(headCell("price", "vas-ol-cell vas-ol-cell--right"));
            $row.append(headCell("amt", "vas-ol-cell vas-ol-cell--right"));
            // Last (blank) header cell: the row Undo icon has its own grid column, as in the
            // Create Order panel. Opportunity lines have no Additional Info modal, so no "..." here.
            $row.append('<div class="vas-ol-cell vas-ol-cell--more" role="columnheader"></div>');
            // Full heading on hover, for the ones cut off with "..."
            $row.children('[role="columnheader"]').each(function () {
                var text = $(this).text();
                if (text) this.title = text;
            });
            return $row;
        }

        // ── Totals row ───────────────────────────────────────────────────────

        /**
         * Builds and renders the totals row beneath the grid.
         * Sums PlannedAmt across all lines on the current page plus otherAmt from other pages.
         */
        function renderTotals() {
            $totalsRow.empty();
            var amt = otherAmt;
            for (var i = 0; i < lines.length; i++) amt += +lineVal(lines[i], "PlannedAmt") || 0;
            $totalsRow.append(totalsRow(lbl("GrandTotal", "Planned Amount") + ":", fmtCurrency(amt), true, "GrandTotal"));
        }

        /**
         * Creates a single totals-row entry element.
         * @param {string} label
         * @param {string} value
         * @param {boolean} isLast - Adds a separator class if true.
         * @param {string} [labelKey] - Message key of the label.
         * @returns {jQuery}
         */
        function totalsRow(label, value, isLast, labelKey) {
            return '<div class="vas-ol-totals-row' + (isLast ? ' vas-ol-totals-row--grand' : '') + '">' +
                   '<span class="vas-ol-totals-row__label"' + msgKeyAttr(labelKey) + '>' + esc(label) + '</span>' +
                   '<span class="vas-ol-totals-row__value">' + esc(value) + '</span>' +
                   '</div>';
        }

        // ── Pager ────────────────────────────────────────────────────────────

        /**
         * Renders the pager control for multi-page line lists.
         */
        function renderPager() {
            if (!$pager) return;
            $pager.empty().hide();
            if (totalLineCount <= LINE_PAGE_SIZE) return;

            var totalPages = Math.ceil(totalLineCount / LINE_PAGE_SIZE);
            var from       = (linePage - 1) * LINE_PAGE_SIZE + 1;
            var to         = Math.min(linePage * LINE_PAGE_SIZE, totalLineCount);
            var showing    = lbl("VAS_218_Showing", "Showing") + " " + fmtInt(from) + "–" + fmtInt(to) + " " + lbl("VAS_218_Of", "of") + " " + fmtInt(totalLineCount);
            var pageInfo   = fmtInt(linePage) + " / " + fmtInt(totalPages);

            $pager.html(
                '<span class="vas-ol-linepager__showing" data-msgkey="VAS_218_Showing, VAS_218_Of">' + esc(showing) + '</span>' +
                '<div class="vas-ol-linepager__nav">' +
                    '<button type="button" class="vas-ol-attr-pagebtn" data-act="lp-prev"' + (linePage <= 1 ? ' disabled' : '') + '>&#8249;</button>' +
                    '<span class="vas-ol-linepager__info">' + esc(pageInfo) + '</span>' +
                    '<button type="button" class="vas-ol-attr-pagebtn" data-act="lp-next"' + (linePage >= totalPages ? ' disabled' : '') + '>&#8250;</button>' +
                '</div>'
            ).show();

            $pager.find("[data-act='lp-prev']").on("click", function () {
                if (linePage <= 1) return;
                if (hasUnsavedLineWithItem()) {
                    showConfirmDialog(msg("VAS_218_UnsavedChanges"), function () {
                        fetchData(parent && parent.VAS_Opportunity_ID, linePage - 1);
                    }, null, false, "VAS_218_UnsavedChanges");
                    return;
                }
                fetchData(parent && parent.VAS_Opportunity_ID, linePage - 1);
            });
            $pager.find("[data-act='lp-next']").on("click", function () {
                if (linePage >= totalPages) return;
                if (hasUnsavedLineWithItem()) {
                    showConfirmDialog(msg("VAS_218_UnsavedChanges"), function () {
                        fetchData(parent && parent.VAS_Opportunity_ID, linePage + 1);
                    }, null, false, "VAS_218_UnsavedChanges");
                    return;
                }
                fetchData(parent && parent.VAS_Opportunity_ID, linePage + 1);
            });
        }

        // ── Toast notifications ──────────────────────────────────────────────

        /* Toasts on screen, oldest first - stacked upwards so two at once (e.g. "price kept" +
           "lines saved") don't cover each other. As VAS_074 / VAS_304. */
        var activeToasts = [];
        function layoutToasts() {
            var offset = 0;   // px above the CSS bottom
            for (var i = activeToasts.length - 1; i >= 0; i--) {
                activeToasts[i][0].style.marginBottom = offset + "px";
                offset += (activeToasts[i].outerHeight() || 40) + 8;
            }
        }

        /**
         * Shows a toast notification long enough to read: 5 s, plus 60 ms per character over
         * ~20, at most 12 s. The timer pauses while the pointer is on the toast; a click closes
         * it; several toasts stack. The framework notification (VIS.ADD.Notification) is used
         * when it is there (as VAS_074 / VAS_304 / VAS.PanelUtil).
         * @param {string} message - Message text.
         * @param {boolean} isError - Renders in error styling when true (own toast only).
         * @param {string} [msgKey] - Message key of the text (own toast only).
         */
        function showToast(message, isError, msgKey) {
            if (window.VIS && VIS.ADD && typeof VIS.ADD.Notification === "function") {
                VIS.ADD.Notification(message);
                return;
            }
            var text = String(message == null ? "" : message);
            var duration = Math.min(12000, Math.max(5000, 3800 + text.length * 60));
            var cls = "vas-ol-toast" + (isError ? " vas-ol-toast-error" : "");
            var $t = $('<div class="' + cls + '" role="status" aria-live="polite"></div>').text(text);
            if (msgKey) $t.attr("data-msgkey", msgKey);
            $t[0].style.cursor = "pointer";
            $("body").append($t);
            activeToasts.push($t);
            layoutToasts();
            setTimeout(function () { $t.addClass("vas-ol-toast--show"); }, 10);

            var timer = null, left = duration, started = 0, closed = false;
            function close() {
                if (closed) return;
                closed = true;
                if (timer) clearTimeout(timer);
                $t.removeClass("vas-ol-toast--show");
                setTimeout(function () {
                    $t.remove();
                    var i = activeToasts.indexOf($t);
                    if (i >= 0) activeToasts.splice(i, 1);
                    layoutToasts();
                }, 300);
            }
            function start() { started = Date.now(); timer = setTimeout(close, left); }
            $t.on("mouseenter", function () { if (timer) { clearTimeout(timer); timer = null; left = Math.max(1500, left - (Date.now() - started)); } });
            $t.on("mouseleave", function () { if (!closed && !timer) start(); });
            $t.on("click", close);
            start();
        }

        // ── Confirm dialog ───────────────────────────────────────────────────

        /**
         * Shows a centered custom confirm dialog instead of the browser's native confirm().
         * The dialog is appended to <body> and uses the panel's existing .vas-ol-dialog-backdrop
         * and .vas-ol-dialog CSS so it appears centered on screen without any browser chrome link.
         * @param {string}   message    - Message text to display.
         * @param {Function} onConfirm  - Callback executed when the user clicks the OK button.
         * @param {string}   [okLabel]  - Label for the OK button (defaults to "OK").
         * @param {boolean}  [isDanger] - When true the OK button uses danger (red) styling.
         * @param {string}   [messageKey] - Message key of the message text.
         * @param {string}   [okLabelKey] - Message key of okLabel.
         */
        function showConfirmDialog(message, onConfirm, okLabel, isDanger, messageKey, okLabelKey) {
            // Dismiss any previous confirm dialog
            $("#vasOlConfirm").remove();
            $(document).off("keydown.vasol-confirm");

            var btnClass = isDanger ? "vas-ol-btn vas-ol-btn--danger" : "vas-ol-btn vas-ol-btn--primary";
            var okText   = okLabel || msg("VAS_218_Ok", "OK");
            var okKey    = okLabel ? okLabelKey : "VAS_218_Ok";

            var $dlg = $(
                '<div class="vas-ol-dialog-backdrop" id="vasOlConfirm">' +
                    '<div class="vas-ol-dialog vas-ol-confirm-dialog">' +
                        '<div class="vas-ol-confirm-body">' +
                            '<p class="vas-ol-confirm-msg"' + msgKeyAttr(messageKey) + '>' + esc(message) + '</p>' +
                        '</div>' +
                        '<div class="vas-ol-dialog__footer vas-ol-dialog__footer--end">' +
                            '<button type="button" class="vas-ol-btn vas-ol-btn--outline" id="vasOlConfirmCancel" data-msgkey="VAS_218_Cancel">' + esc(msg("VAS_218_Cancel", "Cancel")) + '</button>' +
                            '<button type="button" class="' + btnClass + '" id="vasOlConfirmOk"' + msgKeyAttr(okKey) + '>' + esc(okText) + '</button>' +
                        '</div>' +
                    '</div>' +
                '</div>'
            );

            $("body").append($dlg);

            function close() {
                $("#vasOlConfirm").remove();
                $(document).off("keydown.vasol-confirm");
            }

            $dlg.find("#vasOlConfirmOk").on("click", function () {
                close();
                if (typeof onConfirm === "function") onConfirm();
            });
            $dlg.find("#vasOlConfirmCancel").on("click", close);

            // Escape key cancels the dialog
            $(document).on("keydown.vasol-confirm", function (e) {
                if (e.keyCode === 27) close();
            });
        }

        // ── Grid busy state ──────────────────────────────────────────────────

        /**
         * Toggles the grid loading overlay.
         * @param {boolean} busy
         */
        function setGridBusy(busy) {
            if (!$grid) return;
            if (busy) {
                $grid.addClass("vas-ol-busy");
            } else {
                $grid.removeClass("vas-ol-busy");
            }
        }

        // NOTE (20-Nov-2026): a second showBusy(show) { setGridBusy(show); } used to be defined here.
        // Being declared later, it replaced the full-panel overlay showBusy above for every caller
        // (header save, line save, delete, attribute dialog) - and .vas-ol-busy has no CSS, so no
        // busy indicator was ever visible. Removed: showBusy is the overlay (vas-ol-busy-overlay).

        /**
         * Renders an icon span compatible with the VIS icon font.
         * Required by VIS.AttributeControl.open for its toolbar icons.
         * @param {string} name  - Icon token / data-icon value.
         * @param {string} glyph - Optional fallback glyph character.
         * @returns {string} HTML string.
         */
        // Lucide SVG paths for each toolbar icon.
        // stroke="currentColor" means the icon inherits the button's CSS color (#fff on primary).
        var ICON_SVG = {
            "plus":       '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
            "trash":      '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
            "refresh-cw": '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>'
        };

        function icon(name, glyph) {
            var paths = ICON_SVG[name];
            if (paths) {
                return '<svg class="vas-ol-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"' +
                       ' fill="none" stroke="currentColor" stroke-width="2"' +
                       ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                       paths + '</svg>';
            }
            return '<span class="vas-ol-icon" data-icon="' + esc(name) + '">' + (glyph || "") + "</span>";
        }

        /**
         * Formats a Date (or date-like string) to the ISO YYYY-MM-DD format.
         * Required by VIS.AttributeControl.open for guarantee-date columns.
         * @param {Date|string|null} d
         * @returns {string}
         */
        function dateStr(d) {
            if (!d) return "";
            var dt = (d instanceof Date) ? d : new Date(d);
            if (isNaN(dt.getTime())) return String(d).slice(0, 10);
            var m   = dt.getMonth() + 1;
            var day = dt.getDate();
            return dt.getFullYear() + "-" + (m   < 10 ? "0" + m   : m)
                                   + "-" + (day < 10 ? "0" + day : day);
        }

        // ── Dirty-state helpers ──────────────────────────────────────────────

        /**
         * Returns true when any line has unsaved changes.
         * @returns {boolean}
         */
        function hasDirtyLines() {
            for (var i = 0; i < lines.length; i++) {
                if (lines[i]._dirty || lines[i]._isNew) return true;
            }
            return false;
        }

        /**
         * Returns true when an unsaved line holds real work, i.e. a Product or Charge is selected.
         * A blank new row (no product / charge yet) has nothing to save, so Refresh and page
         * changes just discard it instead of warning "save or discard your changes".
         * @returns {boolean}
         */
        function hasUnsavedLineWithItem() {
            for (var i = 0; i < lines.length; i++) {
                var l = lines[i];
                if (!(l._dirty || l._isNew)) continue;
                var v = l.values || {};
                if ((parseInt(v.M_Product_ID, 10) || 0) > 0 || (parseInt(v.C_Charge_ID, 10) || 0) > 0) return true;
            }
            return false;
        }

        // ── Tab visibility ───────────────────────────────────────────────────

        /**
         * Shows or hides the entire panel tab (root element + framework title bar).
         * Uses a CSS class with !important so the framework's own .show()/.hide()
         * cannot override it and flash an empty panel on new/unsaved records.
         * @param {boolean} show
         */
        function applyTabVisibility(show, blankNew) {
            if (!$self || !$self.length) return;
            $self.toggleClass("vas-ol-tab-hidden", !show);
            // New unsaved record (mirrors VAS_107): panel stays visible but blank,
            // with the line actions hidden until the record is saved.
            $self.find(".vas-ol-panel__actions").toggle(!blankNew);
            // Hide the framework title bar (immediate previous sibling) permanently —
            // the panel has its own "Opportunity Lines" header.
            var $head = $self.prev(".vis-ad-w-p-ap-tp-body-head");
            if (!$head.length) {
                var $host = $self.closest(".vis-ad-w-p-ap-tp-outerwrap");
                if ($host.length) $head = $host.find(".vis-ad-w-p-ap-tp-o-b-head");
            }
            $head.addClass("vas-ol-tab-hidden");
        }

        // ── Host-width fix (mirrors VAS_074 pattern) ────────────────────────

        /** Returns true when the browser supports the CSS :has() pseudo-class. */
        function supportsHas() {
            try { return CSS && CSS.supports("selector(:has(a))"); } catch (e) { return false; }
        }

        /**
         * Overrides the framework's inline 250 px width on the outer panel host so the
         * bottom-docked panel fills the full tab-content area.  The CSS rule in
         * VAS_218_CreateOppLines.css handles this automatically where :has() is supported;
         * this function is the fallback for older browsers (mirrors VAS_074.fitHostWidth).
         */
        function fitHostWidth() {
            if (supportsHas()) return;
            try {
                if (!$self || !$self.length) return;
                var host = $self.closest(".vis-ad-w-p-ap-tp-outerwrap");
                if (!host.length) return;
                host[0].style.width    = "auto";
                host[0].style.maxWidth = "100%";
            } catch (e) { if (window.console) console.log(e); }
        }

        // ── Full render ──────────────────────────────────────────────────────

        /**
         * Renders the complete panel contents (header, all rows, totals, pager).
         */
        function renderAll() {
            if (!$grid) return;
            applyTabVisibility(true);   // reveal panel once a real record is loaded
            $grid.empty();
            $grid.append(buildHeadRow());
            $linesBody = $('<div class="vas-ol-tbody"></div>');
            $grid.append($linesBody);

            if (!lines.length) {
                $linesBody.append('<div class="vas-ol-emptyrow" data-msgkey="VAS_218_NoLines">' + esc(msg("VAS_218_NoLines")) + '</div>');
            } else {
                for (var i = 0; i < lines.length; i++) {
                    seedAllColumns(lines[i]);
                    $linesBody.append(buildRow(i));
                }
            }

            renderTotals();
            renderPager();
            updateToolbarState();
        }

        /**
         * Re-renders a single row in place without rebuilding the entire grid.
         * @param {number} idx - Zero-based index into the lines array.
         */
        function renderRow(idx) {
            if (!$linesBody || idx < 0 || idx >= lines.length) return;
            var $existing = $linesBody.find('.vas-ol-row--line[data-idx="' + idx + '"]');
            var $newRow   = buildRow(idx);
            if ($existing.length) {
                $existing.replaceWith($newRow);
            } else {
                $linesBody.append($newRow);
            }
            renderTotals();
            updateToolbarState();
        }

        // ── dispInput helper ─────────────────────────────────────────────────

        /**
         * Creates a readonly display input that activates editing when clicked.
         * Matches the VAS_107 pattern so the CSS for .vas-ol-cell-edit__input applies.
         * @param {object} line  - Line object owning this field.
         * @param {string} field - Logical field name ("product", "description", etc.).
         * @param {string} text  - Current display text.
         * @param {object} opts  - { placeholder, placeholderKey, align, cls, readOnly }
         * @returns {jQuery}
         */
        function dispInput(line, field, text, opts) {
            opts = opts || {};
            var $i = $('<input type="text" readonly tabindex="-1" draggable="false" class="vas-ol-cell-edit__input vas-ol-cell-disp" />');
            $i.val(text || "");
            if (opts.placeholder) $i.attr("placeholder", opts.placeholder);
            if (opts.placeholderKey) $i.attr("data-msgkey", opts.placeholderKey);
            if (opts.align === "right") $i.css("text-align", "right");
            if (opts.cls) $i.addClass(opts.cls);
            $i.attr("title", text || "");
            if (!opts.readOnly) {
                $i.on("click", function () { startEdit(line, field); });
            } else {
                $i.addClass("vas-ol-cell-disp--ro").prop("disabled", true);
            }
            return $i;
        }

        /**
         * Resting cell for free text that may be long (Description): a <div> instead of the
         * single-line readonly <input>, so the text wraps to at most two lines and ends in "…"
         * (CSS .vas-ol-cell-disp--clamp). Full text on hover; a click opens the editor.
         * @param {object} line
         * @param {string} field       - Logical field name.
         * @param {string} text        - Value to show.
         * @param {string} placeholder - Shown while the value is empty.
         * @param {string} [placeholderKey] - Message key of the placeholder.
         * @returns {jQuery}
         */
        function dispText(line, field, text, placeholder, placeholderKey) {
            var $d = $('<div class="vas-ol-cell-disp vas-ol-cell-disp--clamp"></div>');
            $d.text(text).attr({ title: text, "data-placeholder": placeholder });
            if (placeholderKey) $d.attr("data-msgkey", placeholderKey);
            $d.on("click", function () { startEdit(line, field); });
            return $d;
        }

        /**
         * Sets the editing state to the given line+field and re-renders that row.
         * @param {object} line  - Line object.
         * @param {string} field - Field being edited.
         */
        function startEdit(line, field) {
            // An unsaved header edit no longer blocks: the header is saved before the lines (saveHeaderThen).
            // Row is locked during an in-flight save or delete — reject the edit attempt.
            if (line._saving || line._busy) return;
            editing = { rowId: line.rowId, field: field };
            var idx = lines.indexOf(line);
            if (idx >= 0) renderRow(idx);
        }

        /**
         * Commits any active inline editor by triggering blur on its input/select.
         */
        function commitEditing() {
            if (!editing) return;
            if ($linesBody) {
                $linesBody.find(".vas-ol-cell-edit.is-editing input, .vas-ol-cell-edit.is-editing textarea, .vas-ol-cell-edit.is-editing select").first().trigger("blur");
            }
        }

        /**
         * Returns false when tabbing into the given role would land on a read-only cell,
         * so moveFocus can skip non-interactive stops in TAB_ORDER.
         * Currently only UOM can be read-only (saved lines and charge lines).
         * Mirrors the uomRO calculation in renderQtyUomCell.
         * @param {object} line - Line being evaluated.
         * @param {string} role - TAB_ORDER role name.
         * @returns {boolean} true when the role is interactable.
         */
        function isRoleEditable(line, role) {
            if (role === "uom") {
                var v = line.values;
                // UOM is read-only on saved lines and on charge lines (mirrors renderQtyUomCell)
                return !!(line._isNew && !(parseInt(v.C_Charge_ID, 10) > 0));
            }
            return true;
        }

        /**
         * Advances editing focus to the next (or previous) editable cell in TAB_ORDER.
         * The caller must inline-commit the current field's value BEFORE calling this,
         * so the data is saved even though we bypass the blur handler.
         *
         * After this function sets the new `editing` state and calls renderRow, the old
         * input is removed from the DOM which fires a stale blur. Each cell's blur handler
         * guards against this by checking whether `editing` still points at itself before
         * resetting it.
         *
         * Read-only roles (e.g. UOM on saved/charge lines) are skipped so Tab never lands
         * on a non-interactive cell and gets stuck.
         *
         * Crossing a row boundary moves to the first/last cell of the adjacent row.
         * When there is no adjacent row the editor simply closes.
         *
         * @param {object}  line     - Line currently being edited.
         * @param {string}  fromRole - TAB_ORDER role of the active cell.
         * @param {boolean} reverse  - true = Shift+Tab (move backwards).
         */
        /**
         * Traps focus inside the panel when Tab reaches the first/last boundary.
         * Must be called BEFORE renderRow() so focus is moved while the active
         * input still exists in the DOM — once renderRow() removes it the browser
         * picks the next focusable element outside the panel on its own.
         * Setting editing=null first makes every blur guard (if (!editing) return)
         * exit early, so the blur event fired by .focus() does not re-render.
         */
        function trapFocusInPanel() {
            editing = null;
            // Move focus synchronously before the active input is destroyed.
            if ($addBtn && $addBtn.length) {
                $addBtn.focus();
            } else if ($self && $self.length) {
                if (!$self.attr("tabindex")) $self.attr("tabindex", "-1");
                $self.focus();
            }
        }

        function moveFocus(line, fromRole, reverse) {
            var order   = TAB_ORDER.filter(function (r) { return r !== "more"; });
            var cur     = order.indexOf(fromRole);
            if (cur < 0) {
                trapFocusInPanel();
                renderRow(lines.indexOf(line));
                return;
            }
            var lineIdx = lines.indexOf(line);
            var nextPos = reverse ? cur - 1 : cur + 1;

            // Skip read-only fields in the direction of travel
            while (nextPos >= 0 && nextPos < order.length && !isRoleEditable(line, order[nextPos])) {
                nextPos = reverse ? nextPos - 1 : nextPos + 1;
            }

            if (nextPos >= 0 && nextPos < order.length) {
                // Stay on same row, move to next/prev field
                editing = { rowId: line.rowId, field: ROLE_TO_FIELD[order[nextPos]] || order[nextPos] };
                renderRow(lineIdx);
            } else {
                // Cross to the adjacent row's first (forward) or last (backward) field
                var targetIdx = reverse ? lineIdx - 1 : lineIdx + 1;
                if (targetIdx >= 0 && targetIdx < lines.length) {
                    var targetLine = lines[targetIdx];
                    var targetPos  = reverse ? order.length - 1 : 0;
                    // Skip read-only roles on the target row as well
                    while (targetPos >= 0 && targetPos < order.length && !isRoleEditable(targetLine, order[targetPos])) {
                        targetPos = reverse ? targetPos - 1 : targetPos + 1;
                    }
                    if (targetPos >= 0 && targetPos < order.length) {
                        editing = { rowId: targetLine.rowId, field: ROLE_TO_FIELD[order[targetPos]] || order[targetPos] };
                    } else {
                        editing = null;
                    }
                    renderRow(lineIdx);
                    renderRow(targetIdx);
                } else {
                    // Tab/Shift+Tab has gone past the last/first row — keep focus inside
                    // the panel by moving it to $addBtn BEFORE renderRow() destroys the
                    // active input.  (Moving focus after removal is too late — the browser
                    // has already shifted focus outside the panel by then.)
                    trapFocusInPanel();
                    renderRow(lineIdx);
                }
            }
        }

        /**
         * Fills a UOM <select> element with options from the line's cached lookup list.
         * Falls back to the panel-level uomCache when the per-row list is not yet loaded.
         * @param {jQuery} $sel - The select element to populate.
         * @param {object} line - Line whose C_UOM_ID is the selected value.
         */
        function fillUomOptions($sel, line) {
            var currId = line.values.C_UOM_ID || 0;
            var opts   = (line._lk && line._lk.uom) || [];
            $sel.empty();
            if (opts.length) {
                for (var i = 0; i < opts.length; i++) {
                    var o   = opts[i];
                    var oId = o.C_UOM_ID || o.id || 0;
                    var oNm = o.UOMName  || o.Name || o.name || "";
                    $sel.append($('<option></option>').val(oId).text(oNm).prop("selected", oId === currId));
                }
            } else {
                // Fallback: current UOM from cache so the select is not empty while loading
                if (currId && uomCache[currId]) {
                    $sel.append($('<option></option>').val(currId).text(uomCache[currId]).prop("selected", true));
                }
            }
        }

        // ── Catalog (product / charge inline search) — VAS_107 pattern ─────────

        var SEARCH_DEBOUNCE  = 250;   // ms between keystrokes before firing the server call
        var CATALOG_PAGE_SIZE = 50;   // rows per page (matches controller default)
        var CATALOG_MAX_PX   = 260;   // keep in sync with .vas-ol-catalog-popover max-height in CSS

        /**
         * Debounces catalog search — clears a previous timer before scheduling the next call.
         * @param {string} term  - Current input value.
         * @param {jQuery} inner - position:relative container for the popover.
         * @param {object} line  - Line being edited.
         * @param {jQuery} $inp  - The text input.
         */
        function scheduleCatalog(term, inner, line, $inp) {
            catalog.term = term; catalog.highlight = 0;
            if (catalog.debounce) clearTimeout(catalog.debounce);
            catalog.debounce = setTimeout(function () { resetCatalog(term, inner, line, $inp); }, SEARCH_DEBOUNCE);
        }

        /**
         * Resets catalog state, creates the popover skeleton, and fires the first page load.
         * Fires immediately even for an empty term so the user sees all results on first focus.
         * @param {string} term
         * @param {jQuery} inner
         * @param {object} line
         * @param {jQuery} $inp
         */
        function resetCatalog(term, inner, line, $inp) {
            catalog.term = term || ""; catalog.offset = 0; catalog.hasMore = true;
            catalog.results = []; catalog.seq++; catalog.highlight = 0;
            catalog.$inp = $inp;
            // Remove any previously opened popup from the body (fixed-position, appended to body
            // so it escapes the panel's overflow:auto clip boundary).
            $("body").find(".vas-ol-catalog-popover[data-vasol]").remove();
            catalog.$pop = $('<div class="vas-ol-catalog-popover" data-vasol="218"></div>');
            // Scroll-paging: load next page when the user scrolls near the bottom
            catalog.$pop.on("scroll", function () {
                var el = this;
                if (catalog.hasMore && !catalog.loading && el.scrollTop + el.clientHeight >= el.scrollHeight - 40) {
                    loadCatalogPage(inner, line, $inp, false);
                }
            });
            // Use mousedown delegation so the input's blur fires first and we can
            // check relatedTarget before closing; preventDefault prevents focus leaving $inp
            catalog.$pop.on("mousedown", ".vas-ol-catalog-popover__item", function (e) {
                e.preventDefault();
                commitCatalogItem(line, catalog.results[+$(this).attr("data-idx")]);
            });
            catalog.$pop.on("mouseenter", ".vas-ol-catalog-popover__item", function () {
                setHighlight(+$(this).attr("data-idx"));
            });
            // Append to body so the popup is never clipped by the panel's overflow:auto.
            // position:fixed (CSS) lets positionCatalog() place it relative to the viewport.
            $("body").append(catalog.$pop);
            // Keep the popover glued to its input while the grid / window scrolls or resizes.
            followCatalog();
            // Defer positioning: the row may not be in the DOM yet (buildRow is called as
            // part of renderAll before $linesBody.append). setTimeout(0) fires after the
            // synchronous DOM operations complete so getBoundingClientRect() returns real
            // viewport coordinates. The guard in positionCatalog() handles early close.
            setTimeout(positionCatalog, 0);
            catalog.$pop.html('<div class="vas-ol-catalog__hint" data-msgkey="VAS_218_Loading">' + esc(msg("VAS_218_Loading")) + "</div>");
            loadCatalogPage(inner, line, $inp, true);
        }

        /**
         * Positions the popover below (or above when there is more room) the input,
         * clamped to the scroll-box boundary. Called on first load and whenever rows append.
         */
        function positionCatalog() {
            if (!catalog.$pop || !catalog.$pop.length) return;
            var $inp = catalog.$inp;
            if (!$inp || !$inp.length || !$inp[0].getBoundingClientRect) return;
            var r = $inp[0].getBoundingClientRect();
            // Guard: element not rendered (still detached from the DOM).
            if (r.width === 0 && r.height === 0) return;
            // The popup is fixed-position on <body>, so clip boundaries are the full viewport.
            var vh  = window.innerHeight;
            var GAP = 4;
            var spaceBelow = vh - r.bottom - GAP;
            var spaceAbove = r.top - GAP;
            var natural    = (catalog.$pop[0].scrollHeight || CATALOG_MAX_PX) + 2;
            var above;
            if      (natural <= spaceBelow) above = false;
            else if (natural <= spaceAbove) above = true;
            else                            above = spaceAbove > spaceBelow;
            var avail = above ? spaceAbove : spaceBelow;
            var maxH  = Math.min(CATALOG_MAX_PX, Math.max(avail, 0));
            catalog.$pop.css({
                "max-height": maxH > 0 ? (maxH + "px") : "",
                "left":       Math.round(r.left) + "px",
                "top":        above ? "auto" : (Math.round(r.bottom) + "px"),
                "bottom":     above ? (Math.round(vh - r.top) + "px") : "auto"
            });
            catalog.$pop.toggleClass("vas-ol-catalog-popover--above", above);
        }

        /**
         * The popover is position:fixed on <body>, so it does not move when the grid, the panel or
         * the window scrolls. While it is open, re-place it on every scroll (capture phase, so the
         * scrolling of ANY ancestor is seen) and on resize. When the input has been scrolled out of
         * its scroll container the popover is hidden rather than left floating over other content.
         */
        var _catalogFollow = null;

        function followCatalog() {
            unfollowCatalog();
            var onMove = function (e) {
                if (!catalog.$pop || !catalog.$inp || !catalog.$inp.length) return;
                // Scrolling the popover's own list (paging through results) must not re-place it.
                if (e && e.target && catalog.$pop[0] && (e.target === catalog.$pop[0] || catalog.$pop[0].contains(e.target))) return;
                var inp = catalog.$inp[0];
                var r   = inp.getBoundingClientRect();
                // Clip rectangle = the input's nearest scrollable ancestor (falls back to the viewport).
                var top = 0, bottom = window.innerHeight;
                for (var el = inp.parentElement; el && el !== document.body; el = el.parentElement) {
                    var cs = window.getComputedStyle(el);
                    if (/(auto|scroll|hidden)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight) {
                        var cr = el.getBoundingClientRect();
                        top = Math.max(top, cr.top); bottom = Math.min(bottom, cr.bottom);
                        break;
                    }
                }
                var visible = r.bottom > top && r.top < bottom;
                catalog.$pop.css("visibility", visible ? "" : "hidden");
                if (visible) positionCatalog();
            };
            window.addEventListener("scroll", onMove, true);
            window.addEventListener("resize", onMove);
            _catalogFollow = onMove;
        }

        function unfollowCatalog() {
            if (!_catalogFollow) return;
            window.removeEventListener("scroll", _catalogFollow, true);
            window.removeEventListener("resize", _catalogFollow);
            _catalogFollow = null;
        }

        /**
         * Removes the popover and resets loading state immediately.
         * Called before committing a selection so the row's busy-opacity doesn't bleed through.
         */
        function closeCatalog() {
            unfollowCatalog();
            if (catalog.debounce) { clearTimeout(catalog.debounce); catalog.debounce = null; }
            if (catalog.$pop) { catalog.$pop.remove(); catalog.$pop = null; }
            catalog.$inp = null;
            catalog.results = []; catalog.loading = false;
        }

        /**
         * Issues a paginated GET to SearchCatalog and appends the returned rows.
         * A sequence number guards against stale responses arriving out of order.
         * @param {jQuery} inner
         * @param {object} line
         * @param {jQuery} $inp
         * @param {boolean} isReset - true = first page, clears existing rows
         */
        function loadCatalogPage(inner, line, $inp, isReset) {
            if (catalog.loading || (!catalog.hasMore && !isReset)) return;
            catalog.loading = true;
            var mySeq = catalog.seq;
            var oppId = parent ? parent.VAS_Opportunity_ID : 0;
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_218_CreateOppLines/SearchCatalog",
                type: "GET", dataType: "json",
                data: {
                    VAS_Opportunity_ID: oppId,
                    query:    catalog.term,
                    pageSize: CATALOG_PAGE_SIZE,
                    offset:   catalog.offset,
                    rowContext: ""
                },
                success: function (raw) {
                    if (mySeq !== catalog.seq || !catalog.$pop) { catalog.loading = false; return; }
                    var items = (typeof raw === "string") ? JSON.parse(raw) : raw;
                    items = items || [];
                    var start = catalog.results.length;
                    catalog.results  = catalog.results.concat(items);
                    catalog.offset  += items.length;
                    catalog.hasMore  = items.length === CATALOG_PAGE_SIZE;
                    catalog.loading  = false;
                    appendCatalogRows(items, start);
                    if (start === 0) setHighlight(0);
                },
                error: function () { catalog.loading = false; }
            });
        }

        /**
         * Appends rendered catalog rows to the open popover.
         * Only re-measures position on the first page (avoids scroll-jump on paging).
         * @param {Array}  items    - New rows to append.
         * @param {number} startIdx - Index of the first item in catalog.results.
         */
        function appendCatalogRows(items, startIdx) {
            if (!catalog.$pop) return;
            if (startIdx === 0 && !items.length) {
                catalog.$pop.html('<div class="vas-ol-catalog__hint" data-msgkey="VAS_218_NoMatches">' + esc(msg("VAS_218_NoMatches")) + "</div>");
                positionCatalog();
                return;
            }
            if (startIdx === 0) catalog.$pop.empty();
            var html = "";
            for (var i = 0; i < items.length; i++) html += catalogRowHtml(items[i], startIdx + i);
            catalog.$pop.append(html);
            if (startIdx === 0) positionCatalog();
        }

        /**
         * Builds the HTML string for a single catalog row button.
         * Server fields: Kind ("P"|"C"), DisplayName, SearchKey, RecordId.
         * @param {object} it  - Catalog item from the server.
         * @param {number} idx - Index in catalog.results.
         * @returns {string} HTML string.
         */
        function catalogRowHtml(it, idx) {
            var isCharge = it.Kind === "C";
            var badge    = isCharge ? "charge" : "product";
            var blabel   = isCharge ? msg("VAS_218_Charge") : msg("VAS_218_Product");
            var tooltip  = esc(it.DisplayName + (it.SearchKey ? " (" + it.SearchKey + ")" : ""));
            return '<button type="button" class="vas-ol-catalog-popover__item" data-catalog-item="true" data-idx="' + idx + '" title="' + tooltip + '">' +
                '<span class="vas-ol-catalog-popover__name">' + esc(it.DisplayName) + "</span>" +
                '<span class="vas-ol-badge vas-ol-badge--' + badge + '"' + msgKeyAttr(isCharge ? "VAS_218_Charge" : "VAS_218_Product") + '>' + esc(blabel) + "</span></button>";
        }

        /**
         * Moves the keyboard highlight to the given index (clamped to list length).
         * Scrolls the highlighted row into view without rebuilding the list.
         * @param {number} idx - Target index.
         */
        function setHighlight(idx) {
            if (!catalog.$pop) return;
            var n = catalog.results.length; if (!n) return;
            idx = Math.max(0, Math.min(idx, n - 1));
            catalog.highlight = idx;
            var $items = catalog.$pop.children(".vas-ol-catalog-popover__item");
            $items.removeClass("is-highlighted");
            var $sel = $items.eq(idx).addClass("is-highlighted");
            if ($sel.length && $sel[0].scrollIntoView) $sel[0].scrollIntoView({ block: "nearest" });
        }

        /**
         * Applies the chosen catalog item to the line, closes the popover, fires the callout.
         * Server item fields: Kind ("P"|"C"), RecordId, DisplayName, HasAttributeSet.
         * @param {object} line - Line to update.
         * @param {object} item - Selected catalog row.
         */
        function commitCatalogItem(line, item) {
            var v = line.values;
            if (!line.display) line.display = {};
            var d = line.display;

            if (item.Kind === "C") {
                v.C_Charge_ID  = item.RecordId; v.M_Product_ID = 0; v.M_AttributeSetInstance_ID = 0;
                d.chargeName   = item.DisplayName; d.productName = ""; d.hasAttributeSet = false; d.attrName = "";
            } else {
                v.M_Product_ID = item.RecordId; v.C_Charge_ID = 0;
                d.productName  = item.DisplayName; d.chargeName = "";
                d.hasAttributeSet = !!item.HasAttributeSet; v.M_AttributeSetInstance_ID = 0; d.attrName = "";
            }
            line._productType  = (item.Kind === "C") ? "" : (item.ProductType || "");
            line._priceOverride = false;
            markDirty(line);
            editing = null;
            // Remove the dropdown NOW — before runCallout marks the row busy (opacity),
            // otherwise a still-open popover child would turn translucent until render().
            closeCatalog();
            runCallout(line, item.Kind === "C" ? "C_Charge_ID" : "M_Product_ID", function () {
                // Warm the per-row UOM list for the newly selected product / charge.
                ensureRowLookups(line);
                // Auto-open the attribute control when the product carries an attribute set,
                // matching VAS_107 behaviour (user picks product → attr dialog opens immediately).
                if (d.hasAttributeSet) {
                    openAttrDialog(line);
                } else {
                    editing = { rowId: line.rowId, field: "description" };
                    renderAll();
                }
                renderTotals();
            });
        }

        // ── Cell renderers ───────────────────────────────────────────────────

        /**
         * Builds the Product / Charge cell (with inline catalog search in edit mode).
         * @param {object} line - Line object.
         * @param {number} idx  - Row index.
         * @returns {jQuery}
         */
        function renderPrimaryCell(line, idx) {
            var disp  = line.display || {};
            var pName = disp.productName || disp.chargeName || "";
            var isEditingThis = editing && editing.rowId === line.rowId &&
                                (editing.field === "product" || editing.field === "charge");
            var cell = $('<div class="vas-ol-cell" role="cell"></div>');
            var wrap = $('<div class="vas-ol-cell-edit"></div>');
            if (isEditingThis) wrap.addClass("is-editing");
            cell.append(wrap);

            if (isEditingThis) {
                var inner = $('<div style="position:relative"></div>');
                var $inp  = $('<input type="text" class="vas-ol-cell-edit__input" />');
                $inp.val(pName);
                $inp.attr("placeholder", msg("VAS_218_SearchProduct")).attr("data-msgkey", "VAS_218_SearchProduct");
                $inp.on("input", function () { scheduleCatalog($(this).val(), inner, line, $inp); });
                $inp.on("blur", function (e) {
                    // Focus moved to a catalog item — let its mousedown pick it
                    if (e.relatedTarget && $(e.relatedTarget).attr("data-catalog-item") === "true") return;
                    closeCatalog();
                    // Guard: Tab navigation already moved editing forward — don't reset it
                    if (!editing || editing.rowId !== line.rowId ||
                        (editing.field !== "product" && editing.field !== "charge")) return;
                    editing = null;
                    renderRow(idx);
                });
                $inp.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "ArrowDown") { e.preventDefault(); setHighlight(catalog.highlight + 1); return; }
                    if (e.key === "ArrowUp")   { e.preventDefault(); setHighlight(catalog.highlight - 1); return; }
                    if (e.key === "Enter") {
                        if (catalog.results.length > 0) {
                            e.preventDefault();
                            commitCatalogItem(line, catalog.results[Math.min(catalog.highlight, catalog.results.length - 1)]);
                        } else {
                            $inp.trigger("blur");
                        }
                        return;
                    }
                    if (e.key === "Tab") {
                        e.preventDefault();
                        closeCatalog();
                        moveFocus(line, "primary", e.shiftKey);
                        return;
                    }
                    if (e.key === "Escape") { closeCatalog(); editing = null; renderRow(idx); }
                });
                inner.append($inp);
                wrap.append(inner);
                // Fire immediately (empty term = all results), like VAS_107
                resetCatalog(pName, inner, line, $inp);
                setTimeout(function () { $inp.focus(); $inp.select(); }, 0);
            } else {
                wrap.append(dispInput(line, "product", pName,
                    { placeholder: msg("VAS_218_AddProductCharge"), placeholderKey: "VAS_218_AddProductCharge" }));
                // Attribute link sub-line for products that carry an attribute set
                if (line.values.M_Product_ID > 0 && (disp.attrName || disp.hasAttributeSet)) {
                    // No attribute yet: "Set attribute…" while the line is unsaved (new or edited),
                    // a plain "---" once it is saved (same as the Create Order panel). Clicking
                    // either still opens the picker; the tooltip keeps the "Set attribute…" hint.
                    var attrTxt = disp.attrName
                        || ((line._isNew || line._dirty) ? msg("VAS_218_SetAttribute") : "---");
                    var $attr   = $('<span class="vas-ol-attr-link"></span>').text(attrTxt)
                                    .attr("title", disp.attrName || msg("VAS_218_SetAttribute"));
                    // text / tooltip show the message only while there is no attribute name
                    if (!disp.attrName) $attr.addClass("vas-ol-attr-link--empty").attr("data-msgkey", "VAS_218_SetAttribute");
                    $attr.on("click", (function (ln) { return function (e) { e.stopPropagation(); openAttrDialog(ln); }; })(line));
                    wrap.append($attr);
                }
            }
            return cell;
        }

        /**
         * Builds the Description cell.
         * @param {object} line
         * @param {number} idx
         * @returns {jQuery}
         */
        function renderDescCell(line, idx) {
            var isEditingThis = editing && editing.rowId === line.rowId && editing.field === "description";
            var cell = $('<div class="vas-ol-cell" role="cell"></div>');
            var wrap = $('<div class="vas-ol-cell-edit"></div>');
            if (isEditingThis) wrap.addClass("is-editing");
            cell.append(wrap);

            if (isEditingThis) {
                // Two-line <textarea> so long text wraps while typing, as in the AP Invoice panel (VAS_074)
                var $inp = $('<textarea rows="2" class="vas-ol-cell-edit__input vas-ol-cell-edit__text"></textarea>')
                    .val(line.values.Description || "")
                    .attr("placeholder", lbl("VAS_218_AddDescription", "Add description…"))
                    .attr("data-msgkey", "VAS_218_AddDescription");
                var dLen = colFieldLength("Description");
                if (dLen > 0) $inp.attr("maxlength", dLen);
                // Height follows the text: one line, at most two (CSS max-height), then it scrolls
                var fitText = function () {
                    var el = $inp[0];
                    el.style.height = "auto";
                    el.style.height = (el.scrollHeight + (el.offsetHeight - el.clientHeight)) + "px";
                };
                $inp.on("input", fitText);
                $inp.on("blur", function () {
                    fieldSet(line, "Description", $inp.val());
                    // Guard: Tab navigation already moved editing forward — don't reset it
                    if (!editing || editing.rowId !== line.rowId || editing.field !== "description") return;
                    editing = null;
                    renderRow(idx);
                });
                $inp.on("keydown", function (e) {
                    e.stopPropagation();
                    // Enter commits; Shift+Enter adds a line break
                    if (e.key === "Enter") {
                        if (e.shiftKey) { setTimeout(fitText, 0); return; }
                        e.preventDefault();
                        $inp.trigger("blur");
                    }
                    if (e.key === "Tab") {
                        e.preventDefault();
                        fieldSet(line, "Description", $inp.val());
                        moveFocus(line, "description", e.shiftKey);
                        return;
                    }
                    if (e.key === "Escape") { editing = null; renderRow(idx); }
                });
                wrap.append($inp);
                // caret at the end, so an existing description is edited rather than replaced
                setTimeout(function () {
                    fitText();
                    $inp.focus();
                    var len = $inp.val().length;
                    $inp[0].setSelectionRange(len, len);
                    $inp[0].scrollTop = $inp[0].scrollHeight;
                }, 0);
            } else {
                wrap.append(dispText(line, "description", line.values.Description || "",
                    lbl("VAS_218_AddDescription", "Add description…"), "VAS_218_AddDescription"));
            }
            return cell;
        }

        /**
         * Builds the Qty / UOM cell — two stacked editable fields.
         * Quantity: numeric input; UOM: <select> populated from the cached UOM list.
         * @param {object} line
         * @param {number} idx
         * @returns {jQuery}
         */
        function renderQtyUomCell(line, idx) {
            var v         = line.values;
            var isEditQty = editing && editing.rowId === line.rowId && editing.field === "quantity";
            var uomRO     = !line._isNew || (parseInt(v.C_Charge_ID, 10) > 0);   // UOM is read-only on saved lines and charge lines
            var isEditUom = editing && editing.rowId === line.rowId && editing.field === "uom" && !uomRO;
            var cell = $('<div class="vas-ol-cell vas-ol-cell--right" role="cell"></div>');
            var wrap = $('<div class="vas-ol-cell-edit"></div>');
            if (isEditQty || isEditUom) wrap.addClass("is-editing");
            cell.append(wrap);

            // ── Quantity ──
            if (isEditQty) {
                var $q = $('<input type="text" class="vas-ol-cell-edit__input vas-ol-qtyval" inputmode="decimal" />');
                // VAI154: the box holds, and accepts, the decimals of the unit (0 = integer only)
                var qPrec = qtyPrec(line);
                // Same approach as SIT01_008: generic amount-input text (browser decimal mark,
                // no grouping) with the unit's decimals (2 when the unit precision is unknown).
                var qEditP = (qPrec != null) ? Math.min(qPrec, 20) : 2;
                $q.val(v.PlannedQty ? fmtEditNumber(Math.max(-AMOUNT_MAX_VALUE, Math.min(AMOUNT_MAX_VALUE, parseNum(v.PlannedQty))), qEditP, qEditP) : "").css("text-align", "right");
                limitNumericInput($q, "PlannedQty", qPrec);
                $q.on("blur", function () {
                    var n = parseInputNum($q.val());
                    fieldSet(line, "PlannedQty", n);
                    // Recalculate amount
                    fieldSet(line, "PlannedAmt", parseFloat((n * parseNum(line.values.PlannedPrice)).toFixed(10)));
                    // Guard: Tab navigation already moved editing forward — don't reset it
                    if (!editing || editing.rowId !== line.rowId || editing.field !== "quantity") return;
                    editing = null;
                    renderRow(idx);
                    renderTotals();
                });
                $q.on("keydown", function (e) {
                    e.stopPropagation();
                    blockNonNumeric(e);   // restrict to digits and decimal point
                    if (e.key === "Enter") { $q.trigger("blur"); }
                    if (e.key === "Tab") {
                        e.preventDefault();
                        var n = parseInputNum($q.val());
                        fieldSet(line, "PlannedQty", n);
                        fieldSet(line, "PlannedAmt", parseFloat((n * parseNum(line.values.PlannedPrice)).toFixed(10)));
                        moveFocus(line, "quantity", e.shiftKey);
                        renderTotals();
                        return;
                    }
                    if (e.key === "Escape") { editing = null; renderRow(idx); }
                });
                wrap.append($q);
                setTimeout(function () { $q.focus(); $q.select(); }, 0);
            } else {
                var hasQ = v.PlannedQty !== undefined && +v.PlannedQty !== 0;
                wrap.append(dispInput(line, "quantity",
                    hasQ ? fmtQty(v.PlannedQty, qtyPrec(line)) : "",   // VAI154: shown with the precision of the unit
                    { align: "right", placeholder: lbl("VAS_218_Qty", "Qty"), placeholderKey: "VAS_218_Qty", cls: "vas-ol-qtyval" }));
            }

            // ── UOM ──
            if (isEditUom) {
                var $sel = $('<select class="vas-ol-cell-edit__select"></select>');
                fillUomOptions($sel, line);
                // Refine options once the per-row list arrives from the server
                ensureRowLookups(line, function () {
                    if (editing && editing.rowId === line.rowId && editing.field === "uom" &&
                        $sel.closest("body").length) {
                        fillUomOptions($sel, line);
                    }
                });
                $sel.on("change", function () {
                    var selId   = parseInt($sel.val(), 10) || 0;
                    var selName = $sel.find("option:selected").text();
                    fieldSet(line, "C_UOM_ID", selId);
                    if (!line.display) line.display = {};
                    line.display.uomName = selName;
                    if (selId) uomCache[selId] = selName;
                    // Keep PlannedAmt in sync when UOM changes (qty and price stay the same).
                    var qty   = parseNum(line.values.PlannedQty);
                    var price = parseNum(line.values.PlannedPrice);
                    fieldSet(line, "PlannedAmt", parseFloat((qty * price).toFixed(10)));
                });
                $sel.on("blur", function () {
                    // Guard: Tab navigation already moved editing forward — don't reset it
                    if (!editing || editing.rowId !== line.rowId || editing.field !== "uom") return;
                    editing = null;
                    renderRow(idx);
                });
                $sel.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "Enter") { $sel.trigger("blur"); }
                    if (e.key === "Tab") {
                        e.preventDefault();
                        // UOM value already committed by the "change" event — just move focus
                        moveFocus(line, "uom", e.shiftKey);
                        return;
                    }
                    if (e.key === "Escape") { editing = null; renderRow(idx); }
                });
                wrap.append($sel);
                setTimeout(function () { $sel.focus(); }, 0);
            } else {
                wrap.append(dispInput(line, "uom",
                    (line.display && line.display.uomName) || "",
                    { align: "right", placeholder: lbl("VAS_218_UOM", "UOM"), placeholderKey: "VAS_218_UOM", cls: "vas-ol-uomsub vas-ol-cell-disp--sub", readOnly: uomRO }));
            }
            return cell;
        }

        /**
         * Builds the Planned Price cell.
         * @param {object} line
         * @param {number} idx
         * @returns {jQuery}
         */
        function renderPriceCell(line, idx) {
            var isEditingThis = editing && editing.rowId === line.rowId && editing.field === "price";
            var cell = $('<div class="vas-ol-cell vas-ol-cell--right" role="cell"></div>');
            var wrap = $('<div class="vas-ol-cell-edit"></div>');
            if (isEditingThis) wrap.addClass("is-editing");
            cell.append(wrap);

            if (isEditingThis) {
                var $inp = $('<input type="text" class="vas-ol-cell-edit__input" inputmode="decimal" />');
                $inp.val(fmtMoneyEdit(line.values.PlannedPrice || 0)).css("text-align", "right");
                limitNumericInput($inp, "PlannedPrice");
                $inp.on("blur", function () {
                    var n = parseInputNum($inp.val());
                    // Mark price as manually set so server callouts don't overwrite it.
                    line._priceOverride = true;
                    fieldSet(line, "PlannedPrice", n);
                    fieldSet(line, "PlannedAmt", parseFloat((parseNum(line.values.PlannedQty) * n).toFixed(10)));
                    // Guard: Tab navigation already moved editing forward — don't reset it
                    if (!editing || editing.rowId !== line.rowId || editing.field !== "price") return;
                    editing = null;
                    renderRow(idx);
                    renderTotals();
                });
                $inp.on("keydown", function (e) {
                    e.stopPropagation();
                    blockNonNumeric(e);   // restrict to digits and decimal point
                    if (e.key === "Enter") { $inp.trigger("blur"); }
                    if (e.key === "Tab") {
                        e.preventDefault();
                        var n = parseInputNum($inp.val());
                        fieldSet(line, "PlannedPrice", n);
                        fieldSet(line, "PlannedAmt", parseFloat((parseNum(line.values.PlannedQty) * n).toFixed(10)));
                        moveFocus(line, "price", e.shiftKey);
                        renderTotals();
                        return;
                    }
                    if (e.key === "Escape") { editing = null; renderRow(idx); }
                });
                wrap.append($inp);
                setTimeout(function () { $inp.focus(); $inp.select(); }, 0);
            } else {
                var hasP = line.values.PlannedPrice !== undefined && +line.values.PlannedPrice !== 0;
                wrap.append(dispInput(line, "price",
                    hasP ? fmtMoney(line.values.PlannedPrice) : "",
                    { align: "right", placeholder: fmtMoney(0) }));
            }
            return cell;
        }

        // ── Row builder ──────────────────────────────────────────────────────

        /**
         * Builds a complete grid row element for the line at the given index.
         * Follows VAS_107 pattern: uses dispInput readonly inputs for display and
         * state-based rendering for editing (via the `editing` variable).
         * @param {number} idx - Zero-based line index.
         * @returns {jQuery}
         */
        function buildRow(idx) {
            var line    = lines[idx];
            var v       = line.values;
            var isDirty = line._dirty || line._isNew;

            var $row = $('<div role="row" data-idx="' + idx + '" data-rowid="' + esc(line.rowId) + '"></div>');
            $row.addClass("vas-ol-row vas-ol-row--line");
            if (isDirty) $row.addClass("is-unsaved");
            if (line._sel) $row.addClass("is-selected");

            // Col 1 – Checkbox (selection is kept on the line: _sel)
            var $cb = $('<input type="checkbox" data-msgkey="VAS_218_SelectLine" aria-label="' + esc(lbl("VAS_218_SelectLine", "Select line")) + '">');
            $cb.prop("checked", !!line._sel);
            $row.append($('<div class="vas-ol-cell vas-ol-cell--check" role="cell"></div>').append($cb));
            $cb.on("change", function () {
                line._sel = this.checked;
                $row.toggleClass("is-selected", this.checked);
                if ($selectAll && $linesBody) {
                    var total   = $linesBody.find('.vas-ol-row--line input[type="checkbox"]').length;
                    var checked = $linesBody.find('.vas-ol-row--line input[type="checkbox"]:checked').length;
                    $selectAll.prop("indeterminate", checked > 0 && checked < total);
                    $selectAll.prop("checked", total > 0 && checked === total);
                }
                updateToolbarState();
            });

            // Clicking anywhere on the row toggles selection — mirrors VAS_107 pattern.
            // Clicks on interactive controls (inputs, selects, buttons, links, attr-link)
            // keep their own behaviour and must NOT also toggle selection.
            $row.on("click", function (e) {
                if ($(e.target).closest("input, select, textarea, button, a, [role=button], .vas-ol-attr-link, .vas-ol-cell-disp--clamp").length) return;
                var nowChecked = !$cb.prop("checked");
                line._sel = nowChecked;
                $cb.prop("checked", nowChecked);
                $row.toggleClass("is-selected", nowChecked);
                if ($selectAll && $linesBody) {
                    var total   = $linesBody.find('.vas-ol-row--line input[type="checkbox"]').length;
                    var checked = $linesBody.find('.vas-ol-row--line input[type="checkbox"]:checked').length;
                    $selectAll.prop("indeterminate", checked > 0 && checked < total);
                    $selectAll.prop("checked", total > 0 && checked === total);
                }
                updateToolbarState();
            });

            // Col 2 – Product / Charge
            $row.append(renderPrimaryCell(line, idx));

            // Col 3 – Description
            $row.append(renderDescCell(line, idx));

            // Col 4 – Qty / UOM
            $row.append(renderQtyUomCell(line, idx));

            // Col 5 – Planned Price
            $row.append(renderPriceCell(line, idx));

            // Col 6 – Planned Amount (read-only)
            var $amtCell = $('<div class="vas-ol-cell vas-ol-cell--right vas-ol-cell--amt" role="cell"></div>');
            $amtCell.append('<span class="vas-ol-amt">' + esc(fmtMoney(v.PlannedAmt)) + '</span>');
            $row.append($amtCell);

            // Undo action — the row's last grid column (same layout as the Create Order panel).
            var $moreCell = $('<div class="vas-ol-cell vas-ol-cell--more" role="cell"></div>');

            // Re-apply per-row spinner after a re-render so an in-flight save or callout
            // keeps its indicator even if renderRow() rebuilds the row DOM.
            if (line._saving || line._busy) {
                var spinLabel = line._saving ? msg("VAS_218_Saving") : msg("VAS_218_Calculating");
                var spinKey   = line._saving ? "VAS_218_Saving" : "VAS_218_Calculating";
                $row.addClass("is-busy").append(rowSpinHtml(spinLabel, spinKey));
            }

            // Undo button: reverts saved+dirty row to last snapshot, or discards a new row.
            var canUndoEdits  = !line._isNew && line._dirty && line._saved;
            var canDiscardNew = !!line._isNew;
            var editable      = !!(parent && parent.IsEditable);
            // Block undo while a save is in flight for this row.
            if (editable && !line._busy && !line._saving && (canUndoEdits || canDiscardNew)) {
                var undoTitle = (canDiscardNew
                    ? msg("VAS_218_UndoNewLine")
                    : msg("VAS_218_UndoChanges")) + " (Ctrl+Alt+Z)";
                var undoKey = canDiscardNew ? "VAS_218_UndoNewLine" : "VAS_218_UndoChanges";
                var $undo = $('<button type="button" class="vas-ol-undo-btn"' + msgKeyAttr(undoKey) + ' title="' + esc(undoTitle) + '">↺</button>');
                var undoAct = canDiscardNew ? discardNewLine : undoLine;
                // mousedown + preventDefault: keeps the focused cell from blurring+committing
                // before Undo fires (same pattern as the Save button).
                $undo.on("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); undoAct(line); });
                // Keyboard activation (Enter/Space) emits click with detail 0 — no mousedown.
                $undo.on("click", function (e) { if (e.detail === 0) { e.stopPropagation(); undoAct(line); } });
                $moreCell.append($undo);
            }

            $row.append($moreCell);

            return $row;
        }

        // ── Ensure row lookups ───────────────────────────────────────────────

        /**
         * Ensures the UOM list lookup for the given line is loaded before opening a dropdown.
         * Only fetches UomList (no TaxList in VAS_218).
         * @param {object} line
         * @param {function} cb - Callback when done.
         */
        function ensureRowLookups(line, cb) {
            cb = cb || function () {};
            if (line._lk && line._lk.uom) {
                cb();
                return;
            }

            var productId = line.values.M_Product_ID || 0;
            $.post(
                VIS.Application.contextUrl + "VAS_218_CreateOppLines/GetUomList",
                { M_Product_ID: productId, AD_Window_ID: adWindowId },
                function (raw) {
                    try {
                        var res = (typeof raw === "string") ? JSON.parse(raw) : raw;
                        if (!line._lk) line._lk = {};
                        line._lk.uom = res || [];
                    } catch (e) {
                        if (!line._lk) line._lk = {};
                        line._lk.uom = [];
                    }
                    cb();
                }
            ).fail(function () {
                if (!line._lk) line._lk = {};
                line._lk.uom = [];
                cb();
            });
        }

        // ── More popover ─────────────────────────────────────────────────────

        /**
         * Opens the More popover for the given line, showing Dimension fields.
         * VAS_218 has no Discount or Notes fields.
         * @param {number} idx
         */
        function openMorePopover(idx) {
            closeDialogs();
            morePopoverFor = idx;

            var line = lines[idx];
            if (!line) { morePopoverFor = null; return; }

            primeLineContext(line);

            var $row = $grid.find('.vas-ol-row[data-idx="' + idx + '"]');
            var $btn = $row.find(".vas-ol-btn-more");

            var html = '<div id="vasOlMore" class="vas-ol-more-popover">' +
                       '<div class="vas-ol-more-header">' +
                           '<span data-msgkey="VAS_218_More">' + esc(lbl("VAS_218_More", "More")) + '</span>' +
                           '<button class="vas-ol-more-close" id="vasOlMoreClose">&#x2715;</button>' +
                       '</div>' +
                       '<div class="vas-ol-more-body">';

            // Render each group
            for (var g = 0; g < MORE_FIELD_GROUPS.length; g++) {
                var grp = MORE_FIELD_GROUPS[g];
                html += '<div class="vas-ol-more-group">' +
                        '<div class="vas-ol-more-group-title"' + msgKeyAttr(grp.key) + '>' + esc(lbl(grp.key, grp.def)) + '</div>';

                // Render fields from ADDITIONAL_INFO_FIELDS that belong to this group
                var anchor   = grp.anchor;
                var inGroup  = false;
                for (var f = 0; f < ADDITIONAL_INFO_FIELDS.length; f++) {
                    var fld = ADDITIONAL_INFO_FIELDS[f];
                    if (fld.col === anchor) inGroup = true;
                    if (inGroup) {
                        var fldVal  = lineVal(line, fld.col) || 0;
                        var fldMeta = colMeta(fld.col);
                        var fldLbl  = (fldMeta && fldMeta.Name) ? fldMeta.Name : fld.col;
                        html += '<div class="vas-ol-more-field">' +
                                '<label class="vas-ol-more-label">' + esc(fldLbl) + '</label>' +
                                '<div class="vas-ol-more-ctrl" data-col="' + esc(fld.col) + '" data-val="' + esc(fldVal) + '">' +
                                    '<span class="vas-ol-more-fk-text">' + esc(fldVal || "") + '</span>' +
                                '</div></div>';
                    }
                    // Stop at next group anchor
                    if (inGroup && f > 0 && fld.col !== anchor && g < MORE_FIELD_GROUPS.length - 1 &&
                        fld.col === MORE_FIELD_GROUPS[g + 1].anchor) {
                        break;
                    }
                }

                html += '</div>'; // close group
            }

            html += '</div></div>'; // close body and popover

            var $pop = $(html);
            $("body").append($pop);

            // Position near the More button
            var btnOff  = $btn.offset();
            var btnH    = $btn.outerHeight() || 0;
            $pop.css({
                top:  (btnOff.top + btnH) + "px",
                left: Math.max(0, btnOff.left - $pop.outerWidth() + $btn.outerWidth()) + "px"
            });

            // Render FK lookups for each field inside the popover
            renderMorePopooverFKFields($pop, line, idx);

            // Close button
            $pop.find("#vasOlMoreClose").on("click", function () {
                commitMorePopover();
                closeDialogs();
            });

            // Close on outside click
            $(document).on("mousedown.vasol-more", function (e) {
                if (!$(e.target).closest("#vasOlMore").length) {
                    commitMorePopover();
                    closeDialogs();
                }
            });
        }

        /**
         * Renders FK lookup controls inside the More popover for all ADDITIONAL_INFO_FIELDS.
         * @param {jQuery} $pop    - The popover element.
         * @param {object} line    - Current line.
         * @param {number} idx     - Line index.
         */
        function renderMorePopooverFKFields($pop, line, idx) {
            $pop.find(".vas-ol-more-ctrl").each(function () {
                var $ctrl = $(this);
                var col   = $ctrl.data("col");
                var fldMeta = colMeta(col);
                if (!fldMeta) return;

                var currId  = lineVal(line, col) || 0;
                var currTxt = ""; // Will be loaded by the FK widget

                if (VIS && VIS.FKLookup) {
                    $ctrl.empty();
                    var lookup = new VIS.FKLookup($ctrl[0], {
                        adWindowId:  adWindowId,
                        adTabId:     adTabId,
                        columnName:  col,
                        value:       currId,
                        displayText: currTxt,
                        onSelect: function (result) {
                            fieldSet(line, col, result ? result.id : 0);
                        }
                    });
                    lookup.render();
                }
            });
        }

        /**
         * Commits any pending changes from the More popover back to the line.
         * VAS_218 has no Discount or Notes fields — only FK field values are committed
         * via their own onSelect callbacks, so this is a no-op.
         */
        function commitMorePopover() {
            if (!morePopoverFor) return;
            // No Discount or Notes fields in VAS_218.
            // FK fields in the popover commit immediately via their onSelect callbacks.
        }

        // ── Attribute Set dialog ─────────────────────────────────────────────

        /**
         * Opens the attribute set instance dialog for the given line.
         * @param {number} idx
         */
        /**
         * After an attribute instance is chosen (or cleared) re-prices the line on the server:
         * the price-list price defined for that attribute — and the price reference fields,
         * UOM and amount that go with it — fill in automatically; with no price for the attribute
         * on the price list every price field becomes 0 (VAI154). _priceOverride is cleared first so a price typed earlier
         * does not block the lookup (the server skips PlannedPrice while it is set).
         * @param {object} line
         */
        function applyAttributePricing(line) {
            line._priceOverride = false;
            runCallout(line, "M_AttributeSetInstance_ID", function () {
                renderAll();
            });
        }

        /**
         * Opens the attribute-set picker for the given line's product.
         * Accepts a line object directly (matching the VAS_107 pattern).
         * Auto-opens when called from commitCatalogItem if the product has an attribute set.
         * @param {object} line - Line whose product's attribute set is being configured.
         */
        function openAttrDialog(line) {
            if (!line) return;
            var idx   = lines.indexOf(line);
            var v     = line.values;
            var d     = line.display || (line.display = {});
            var prodId = v.M_Product_ID || 0;
            if (!prodId) return;
            // Guard: only open when we know the product carries an attribute set.
            // d.hasAttributeSet is set by commitCatalogItem from the server's HasAttributeSet flag.
            // For lines opened via the attr-link click we re-check via productHasAttributeSet.
            if (!d.hasAttributeSet) return;

            closeDialogs();
            attrState = { lineIdx: idx };

            if (VIS && VIS.AttributeControl && typeof VIS.AttributeControl.open === "function") {
                // Full VAS_107-style control (preferred when available)
                VIS.AttributeControl.open({
                    M_Product_ID: prodId,
                    M_AttributeSetInstance_ID: v.M_AttributeSetInstance_ID || 0,
                    productName: d.productName || "",
                    // Opportunities are always sales-side -> show the existing instance
                    // list first so the picker can select from stock, with the
                    // "Show All (include zero and (-ve) qty)" box ticked (VAI154).
                    IsSOTrx: true,
                    newAttribute: false,
                    showAll: false,   // VAI154: "Show All (include zero and (-ve) qty)" starts unticked
                    // "Code" column: Lot No for a lot-controlled set, Serial No for a
                    // serial-controlled one, else the instance id - and translated captions.
                    codeByControl: true,
                    gridLabels: {
                        code: lbl("VAS_218_Code", "Code"),
                        guaranteeDate: lbl("VAS_218_GuaranteeDate", "Guarantee Date"),
                        qtyOnHand: lbl("VAS_218_QtyOnHand", "On Hand")
                    },
                    gridLabelKeys: { code: "VAS_218_Code", guaranteeDate: "VAS_218_GuaranteeDate", qtyOnHand: "VAS_218_QtyOnHand" },
                    lbl: lbl, esc: esc, icon: icon,
                    showBusy: showBusy,
                    // showToast is (message, isError, msgKey); the control passes (message, msgKey).
                    showToast: function (message, msgKey) { showToast(message, false, msgKey); },
                    dateStr: dateStr, fmtMoney: fmtMoney, parseNum: parseNum,
                    onApply: function (res) {
                        var asi = (res && res.M_AttributeSetInstance_ID) || 0;
                        fieldSet(line, "M_AttributeSetInstance_ID", asi);
                        d.attrName        = (res && res.description) || "";
                        d.hasAttributeSet = true;
                        markDirty(line);
                        attrState = null;
                        editing = { rowId: line.rowId, field: "description" };
                        applyAttributePricing(line);
                    },
                    okDismisses: true,   // VAI154: OK without a selection restores the focus as Cancel does
                    onClose: function () {
                        attrState = null;
                        editing = { rowId: line.rowId, field: "description" };
                        renderAll();
                    }
                });
            } else if (VIS && VIS.AttrDialog && typeof VIS.AttrDialog.show === "function") {
                // Fallback: older AttrDialog API
                VIS.AttrDialog.show({
                    M_Product_ID:              prodId,
                    M_AttributeSetInstance_ID: v.M_AttributeSetInstance_ID || 0,
                    IsSOTrx:                   false,
                    newAttribute:              true,
                    onOk: function (result) {
                        var asi = (result && result.M_AttributeSetInstance_ID) || 0;
                        fieldSet(line, "M_AttributeSetInstance_ID", asi);
                        d.attrName        = (result && result.Description) || "";
                        d.hasAttributeSet = true;
                        markDirty(line);
                        attrState = null;
                        editing = { rowId: line.rowId, field: "description" };
                        applyAttributePricing(line);
                    },
                    onCancel: function () {
                        attrState = null;
                        editing = { rowId: line.rowId, field: "description" };
                        renderAll();
                    }
                });
            } else {
                attrState = null;
            }
        }

        /**
         * Checks whether a product has an attribute set defined, using a cached server call.
         * @param {number} prodId
         * @param {function} cb - Callback with boolean result.
         */
        function productHasAttributeSet(prodId, cb) {
            var cacheKey = "VAS218DISP_HasAttrSet_" + prodId;
            if (sessionStorage) {
                var cached = sessionStorage.getItem(cacheKey);
                if (cached !== null) { cb(cached === "1"); return; }
            }

            $.post(
                VIS.Application.contextUrl + "VAS_218_CreateOppLines/HasAttributeSet",
                { M_Product_ID: prodId },
                function (raw) {
                    try {
                        var res  = (typeof raw === "string") ? JSON.parse(raw) : raw;
                        var has  = !!(res && res.HasAttributeSet);
                        if (sessionStorage) sessionStorage.setItem(cacheKey, has ? "1" : "0");
                        cb(has);
                    } catch (e) {
                        cb(false);
                    }
                }
            ).fail(function () { cb(false); });
        }

        // ── Barcode scan dialog ──────────────────────────────────────────────

        /**
         * Opens the barcode scan dialog.
         * @param {number} idx - Line index to receive the scanned product.
         */
        function openScanDialog(idx) {
            var line = lines[idx];
            if (!line) return;

            closeDialogs();
            scanState = { lineIdx: idx };

            if (VIS && VIS.BarcodeScanner) {
                VIS.BarcodeScanner.show({
                    containerId: "vasOlScan",
                    onOk: function (result) {
                        if (result && result.M_Product_ID) {
                            setProduct(idx, {
                                columnName: "M_Product_ID",
                                id:   result.M_Product_ID,
                                name: result.ProductName || ""
                            });
                        }
                        scanState = null;
                    },
                    onCancel: function () {
                        scanState = null;
                    }
                });
            } else {
                scanState = null;
            }
        }

        // ── Blocking dialog detection ────────────────────────────────────────

        /**
         * Returns true when a modal dialog is open that should prevent other interactions.
         * @returns {boolean}
         */
        function hasBlockingDialog() {
            return !!(attrState || scanState || morePopoverFor ||
                      document.getElementById("vasOlAttr") ||
                      document.getElementById("vasOlScan"));
        }

        // ── Close all dialogs ────────────────────────────────────────────────

        /**
         * Closes all open dialogs and popovers.
         */
        function closeDialogs() {
            $("#vasOlAttr, #vasOlScan, #vasOlMore, #vasOlConfirm").remove();
            $(document).off("mousedown.vasol-more").off("keydown.vasol-confirm");
            if (morePopoverFor !== null) {
                commitMorePopover();
                morePopoverFor = null;
            }
        }

        // ── Context priming ──────────────────────────────────────────────────

        /**
         * Writes the opportunity header values and line column values into VIS.context
         * so that AD_Val_Rule predicates resolve correctly when FK lookups are opened.
         * @param {object} line - The line being edited.
         */
        function primeLineContext(line) {
            if (!VIS || !VIS.context) return;
            var ctx = VIS.context;

            // Header context (hdr: the tab's current value while the header is unsaved)
            if (parent) {
                ctx.setContext(String(adWindowId), "VAS_Opportunity_ID", String(parent.VAS_Opportunity_ID || 0));
                ctx.setContext(String(adWindowId), "M_PriceList_Version_ID", String(hdr("M_PriceList_Version_ID") || 0));
                ctx.setContext(String(adWindowId), "C_EnquiryRdate",        String(hdr("C_EnquiryRdate") || ""));
                ctx.setContext(String(adWindowId), "C_BPartner_ID",         String(hdr("C_BPartner_ID")  || 0));
                ctx.setContext(String(adWindowId), "AD_Client_ID",          String(hdr("AD_Client_ID")   || 0));
                ctx.setContext(String(adWindowId), "AD_Org_ID",             String(hdr("AD_Org_ID")      || 0));
            }

            // Line values
            if (line && line.values) {
                var v = line.values;
                ctx.setContext(String(adWindowId), "M_Product_ID",              String(v.M_Product_ID              || 0));
                ctx.setContext(String(adWindowId), "C_Charge_ID",               String(v.C_Charge_ID               || 0));
                ctx.setContext(String(adWindowId), "M_AttributeSetInstance_ID", String(v.M_AttributeSetInstance_ID || 0));
                ctx.setContext(String(adWindowId), "PlannedQty",                String(v.PlannedQty                || 0));
                ctx.setContext(String(adWindowId), "C_UOM_ID",                  String(v.C_UOM_ID                  || 0));
                ctx.setContext(String(adWindowId), "PlannedPrice",              String(v.PlannedPrice              || 0));
                ctx.setContext(String(adWindowId), "PlannedAmt",                String(v.PlannedAmt                || 0));
                ctx.setContext(String(adWindowId), "Description",               String(v.Description               || ""));
            }

            // Login tokens
            if (parent && parent.loginCtx) {
                var lc = parent.loginCtx;
                for (var k in lc) {
                    if (lc.hasOwnProperty(k)) {
                        ctx.setContext("#global", k, String(lc[k]));
                    }
                }
            }
        }

        // ── Logic context resolver ───────────────────────────────────────────

        /**
         * Resolves a @TOKEN@ value for DisplayLogic / ReadOnlyLogic evaluation.
         * @param {string} token - Token name (without @ delimiters).
         * @returns {string}
         */
        function logicCtxVal(token) {
            if (!parent) return "";
            switch (token) {
                case "VAS_Opportunity_ID":      return String(parent.VAS_Opportunity_ID      || 0);
                case "M_PriceList_Version_ID":  return String(hdr("M_PriceList_Version_ID")  || 0);
                case "C_BPartner_ID":           return String(hdr("C_BPartner_ID")           || 0);
                case "AD_Client_ID":            return String(hdr("AD_Client_ID")            || 0);
                case "AD_Org_ID":               return String(hdr("AD_Org_ID")               || 0);
                default:
                    if (parent.loginCtx && parent.loginCtx[token] !== undefined) {
                        return String(parent.loginCtx[token]);
                    }
                    return "";
            }
        }

        // ── Row payload builder ──────────────────────────────────────────────

        /**
         * Builds the save payload for a single line.
         * @param {object} l - Line object.
         * @returns {object}
         */
        function buildRowPayload(l) {
            var v = l.values || {};
            return {
                VAS_OppLines_ID:            v.VAS_OppLines_ID            || 0,
                RowKey:                     l.rowId,
                Line:                       v.Line                        || 0,
                M_Product_ID:               v.M_Product_ID               || 0,
                C_Charge_ID:                v.C_Charge_ID                || 0,
                M_AttributeSetInstance_ID:  v.M_AttributeSetInstance_ID  || 0,
                PlannedQty:                 v.PlannedQty                 || 0,
                C_UOM_ID:                   v.C_UOM_ID                   || 0,
                PlannedPrice:               v.PlannedPrice               || 0,
                PlannedAmt:                 v.PlannedAmt                 || 0,
                Description:                v.Description                || "",
                Values:                     v,
                // TouchedCols must be an array of column names (List<string> on server)
                TouchedCols:                l.touchedCols ? Object.keys(l.touchedCols) : []
            };
        }

        // ── Validate line ────────────────────────────────────────────────────

        /**
         * Validates a line before saving; returns null if valid or the error message key.
         * @param {object} line
         * @returns {string|null}
         */
        function validateLine(line) {
            var v = line.values || {};
            if (!v.M_Product_ID && !v.C_Charge_ID) {
                return "VAS_218_ProductRequired";
            }
            if (!(parseNum(v.PlannedQty) > 0)) {
                return "VAS_218_QtyRequired";
            }
            return null;
        }

        // ── Add line ─────────────────────────────────────────────────────────

        /**
         * Appends a new blank line to the grid.
         */
        function addLine() {
            var maxLine = 0;
            for (var i = 0; i < lines.length; i++) {
                var ln = lineVal(lines[i], "Line") || 0;
                if (ln > maxLine) maxLine = ln;
            }

            var newLine = {
                rowId:       "new_" + Date.now(),
                values: {
                    VAS_OppLines_ID:           0,
                    Line:                      maxLine + 10,
                    M_Product_ID:              0,
                    C_Charge_ID:               0,
                    M_AttributeSetInstance_ID: 0,
                    PlannedQty:                0,
                    C_UOM_ID:                  0,
                    PlannedPrice:              0,
                    PlannedAmt:                0,
                    Description:               ""
                },
                display: {
                    productName:      "",
                    chargeName:       "",
                    uomName:          "",
                    attrName:         "",
                    hasAttributeSet:  false
                },
                touchedCols: {},
                _dirty:  true,
                _isNew:  true,
                _lk:     {}
            };

            lines.unshift(newLine);   // prepend so the new row appears at the top (mirrors VAS_107)
            totalLineCount++;
            // Set editing before the single render so the product cell opens immediately,
            // matching VAS_107's single-render pattern (no double-rebuild overhead).
            editing = { rowId: newLine.rowId, field: "product" };
            renderAll();
        }

        // ── Delete selected lines ────────────────────────────────────────────

        /**
         * Deletes all selected lines (line._sel). New (unsaved) lines are removed immediately;
         * saved lines are deleted via a server call. Deleting saved lines refreshes the header
         * record afterwards, which would drop unsaved header changes - so the header is saved
         * first (saveHeaderThen, with the tab's Commit Warning confirm). That save reloads the
         * lines, so the selection is remembered by line id / rowId and restored. Removing only
         * new lines is client-side and needs no header save. As VAS_074 / VAS_304.
         * @param {boolean} [headerReady] - true (exactly) when the header was just saved
         */
        function deleteSelected(headerReady) {
            var sel = lines.filter(function (l) { return !!l._sel; });
            if (!sel.length) { renderAll(); return; }
            var hasSaved = sel.some(function (l) { return +l.values.VAS_OppLines_ID > 0; });
            if (hasSaved && headerReady !== true && tabHasUnsavedChanges()) {
                var selIds = {}, selRows = {};
                sel.forEach(function (l) {
                    if (+l.values.VAS_OppLines_ID > 0) selIds[+l.values.VAS_OppLines_ID] = true;
                    selRows[l.rowId] = true;
                });
                saveHeaderThen(function (ok) {
                    if (!ok) return;
                    lines.forEach(function (l) { l._sel = !!(selIds[+l.values.VAS_OppLines_ID] || selRows[l.rowId]); });
                    deleteSelected(true);
                });
                return;
            }

            var toDelete = [];   // line objects with a saved DB ID
            sel.forEach(function (l) {
                if (+l.values.VAS_OppLines_ID > 0) { toDelete.push(l); return; }
                // New lines have no DB record — remove them immediately without a server call
                var i = lines.indexOf(l);
                if (i >= 0) { lines.splice(i, 1); totalLineCount = Math.max(0, totalLineCount - 1); }
            });

            if (!toDelete.length) {
                renderAll();
                return;
            }

            var toDeleteIds = [], deletedById = {};
            for (var k = 0; k < toDelete.length; k++) {
                toDeleteIds.push(toDelete[k].values.VAS_OppLines_ID);
                deletedById[+toDelete[k].values.VAS_OppLines_ID] = true;
            }

            // Show the busy indicator while the server delete is in flight
            showBusy(true);

            $.post(
                VIS.Application.contextUrl + "VAS_218_CreateOppLines/DeleteLines",
                {
                    payload: JSON.stringify({
                        VAS_Opportunity_ID: parent ? parent.VAS_Opportunity_ID : 0,
                        AD_Window_ID:       adWindowId,
                        LineIds:            toDeleteIds,
                        Page:               linePage - 1
                    })
                },
                function (raw) {
                    showBusy(false);
                    try {
                        var res = (typeof raw === "string") ? JSON.parse(raw) : raw;
                        if (res && res.ErrorKey) {
                            showToast(res.ErrorDetail || msg(res.ErrorKey) || msg("VAS_218_DeleteError"), true, res.ErrorDetail ? null : res.ErrorKey);
                            renderAll();
                        } else if (res && res.Success) {
                            // The server only returns persisted rows. Keep the panel's unsaved work:
                            // new (never-saved) lines, and edited saved lines that were not deleted
                            // (an edited line off the returned page is kept too).
                            var newKeep = [], dirtyById = {};
                            for (var p = 0; p < lines.length; p++) {
                                var pl  = lines[p];
                                var pid = +pl.values.VAS_OppLines_ID || 0;
                                if (pid <= 0) newKeep.push(pl);
                                else if (pl._dirty && !deletedById[pid]) dirtyById[pid] = pl;
                            }
                            totalLineCount = res.LinesTotal || 0;
                            linePage       = (+res.LinePage + 1) || 1;
                            otherAmt       = parseNum(res.OtherPagesPlannedAmt);
                            var merged = [];
                            var rows = res.Lines || [];
                            for (var m = 0; m < rows.length; m++) {
                                var fresh = fromServerRow(rows[m]);
                                var fid   = +fresh.values.VAS_OppLines_ID || 0;
                                if (dirtyById[fid]) { merged.push(dirtyById[fid]); delete dirtyById[fid]; }
                                else merged.push(fresh);
                            }
                            var strays = [];
                            for (var sid in dirtyById) if (dirtyById.hasOwnProperty(sid)) strays.push(dirtyById[sid]);
                            lines = newKeep.concat(merged, strays);
                            if (editing && !lineById(editing.rowId)) editing = null;
                            renderAll();
                            // The delete changed the opportunity's Planned Amount — refresh the header
                            // record so the header, the form and the right panel show it at once.
                            refreshHeaderRecord();
                        } else {
                            showToast(msg("VAS_218_DeleteError"), true, "VAS_218_DeleteError");
                            renderAll();
                        }
                    } catch (e) {
                        showToast(msg("VAS_218_DeleteError"), true, "VAS_218_DeleteError");
                        renderAll();
                    }
                }
            ).fail(function () {
                showBusy(false);
                showToast(msg("VAS_218_DeleteError"), true, "VAS_218_DeleteError");
                renderAll();
            });
        }

        // ── Toolbar state ────────────────────────────────────────────────────

        /**
         * Returns true when the hosting GridTab has a pending header edit that has not been saved:
         * gridTable.rowChanged >= 0 (VAS_107's isHeaderDirty - rowChanged is -1 when nothing is
         * changed, and -1 is truthy, so the >= 0 comparison is required), getIsInserting() for a
         * new record, or the GridTab's own "is ANYTHING pending" form needSave(true, false)
         * (as VAS_074 / VAS_304).
         */
        function tabHasUnsavedChanges() {
            // curTab from the closure first, then from the instance (VAS_107 $self.curTab pattern)
            var tab = curTab || (self && self.curTab);
            try {
                var gt = tab && tab.gridTable;
                if (gt && ((gt.rowChanged >= 0) || (typeof gt.getIsInserting === "function" && !!gt.getIsInserting()))) return true;
                if (tab && typeof tab.needSave === "function" && tab.needSave(true, false)) return true;
                if (gt) return false;
            } catch (e) { if (window.console) console.log(e); }
            // Fallback: framework sets _headerEditMode=true via refreshPanelData when selectedRow is null
            return _headerEditMode;
        }

        /**
         * Lines may be edited while the header (hosting tab) has unsaved changes (the "save the
         * header first" block is gone, 20-Nov-2026, as VAS_074 / VAS_304). The server saves the
         * lines against the opportunity as stored (and re-prices saved lines when the price list
         * version changed), so before lines are saved or deleted the header is saved first - the
         * same way the toolbar Save does it: the tab's Commit Warning confirm ("SaveChanges?")
         * only when the tab has one, then GridTab.dataSave(true). After the save the panel is
         * reloaded (header snapshot, re-priced saved lines; unsaved panel lines kept and
         * re-priced - see fetchData). cb(true) when the header is saved (or had nothing to save),
         * cb(false) when the user declined the commit warning or the save failed.
         * @param {function} cb
         */
        function saveHeaderThen(cb) {
            if (!tabHasUnsavedChanges()) { cb(true); return; }
            var tab = curTab || (self && self.curTab);
            function notSaved() {
                showToast(lbl("VAS_218_HeaderNotSaved", "The header could not be saved - the lines were not saved"), false, "VAS_218_HeaderNotSaved");
                cb(false);
            }
            if (!tab || typeof tab.dataSave !== "function") { notSaved(); return; }
            function doSave() {
                // GridTab.dataSave is a SYNCHRONOUS request (and with a price list version change
                // the server re-prices every saved line inside it), so the page cannot repaint
                // while it runs. Show the busy indicator first and start the save on a later tick.
                showBusy(true);
                setTimeout(function () {
                    var ok = false;
                    try { ok = !!tab.dataSave(true); } catch (e) { if (window.console) console.log(e); }
                    if (!ok || tabHasUnsavedChanges()) {
                        showBusy(false);
                        // The framework shows the header's own save error on the tab.
                        notSaved();
                        return;
                    }
                    fetchData(parent ? parent.VAS_Opportunity_ID : (self && self.record_ID), undefined, function (loaded) {
                        showBusy(false);
                        cb(!!loaded);
                    });
                }, 50);
            }
            var warning = "";
            try { warning = (typeof tab.getCommitWarning === "function" && tab.getCommitWarning()) || ""; } catch (e) { }
            if (warning.length > 0) {
                VIS.ADialog.confirm("SaveChanges?", true, warning, "Confirm", function (result) {
                    if (!result) {
                        // Declined: nothing is saved - say so, the user clicked Save / Delete on the lines
                        showToast(lbl("VAS_218_HeaderNotConfirmed", "The header change was not confirmed - the lines were not saved"), false, "VAS_218_HeaderNotConfirmed");
                        cb(false);
                        return;
                    }
                    doSave();
                });
                return;
            }
            doSave();
        }

        /**
         * A header value for line calculations / lookups: the hosting tab's CURRENT value while
         * the header has unsaved changes (so context and validations follow what is on screen),
         * otherwise the snapshot the panel loaded (parent).
         * @param {string} col
         * @returns {*}
         */
        function hdr(col) {
            try {
                var tab = curTab || (self && self.curTab);
                if (tab && typeof tab.getValue === "function" && tabHasUnsavedChanges()) {
                    var v = tab.getValue(col);
                    if (v !== undefined && v !== null && v !== "") return v;
                }
            } catch (e) { }
            return parent ? parent[col] : null;
        }

        /**
         * Updates toolbar button states and labels after any data or selection change.
         * Mirrors VAS_107's renderHeaderButtons pattern:
         *  - Save uses a CSS disabled class (not HTML disabled) so mousedown still fires
         *    when a field is being edited — avoiding the "two clicks needed" UX issue.
         *  - Save label shows the dirty-line count: "Save (2)".
         *  - Delete label shows the selected-row count: "Delete (1)".
         *  - Refresh is always enabled.
         */
        function updateToolbarState() {
            if (!$deleteBtn || !$saveBtn) return;

            var locked     = !(parent && parent.IsEditable);
            var dirtyCount = 0;
            for (var i = 0; i < lines.length; i++) {
                if (lines[i]._dirty || lines[i]._isNew) dirtyCount++;
            }
            var selCount = $grid ? $grid.find(".vas-ol-row--line.is-selected").length : 0;

            // Save button: update only the label text — icon was built once at creation.
            // Visual-disabled via CSS class only so mousedown still fires while a cell
            // editor is active (HTML disabled swallows the event). Mirrors VAS_074 pattern.
            // VAI154: singular and plural are whole messages - an appended "s" cannot be translated
            var saveLbl = lbl(dirtyCount > 1 ? "VAS_218_SaveRows" : "VAS_218_Save");
            if (dirtyCount > 0) saveLbl += " (" + fmtInt(dirtyCount) + ")";
            $saveBtn.find(".vas-ol-save-lbl").text(saveLbl)
                .attr("data-msgkey", dirtyCount > 1 ? "VAS_218_Save, VAS_218_PluralS" : "VAS_218_Save");
            $saveBtn.attr("data-msgkey", dirtyCount > 1 ? "VAS_218_Save, VAS_218_PluralS" : "VAS_218_Save");
            $saveBtn.prop("disabled", locked)
                    .toggleClass("vas-ol-is-disabled", locked || dirtyCount === 0);

            // Add button
            $addBtn.prop("disabled", locked)
                   .toggleClass("vas-ol-is-disabled", locked);

            // Delete button: selection count badge
            $deleteBtn.find(".vas-ol-sel-count").text(selCount > 0 ? "(" + fmtInt(selCount) + ")" : "");
            $deleteBtn.prop("disabled", selCount === 0 || locked)
                      .toggleClass("vas-ol-is-disabled", selCount === 0 || locked);

            // Select-all checkbox
            if ($selectAll) {
                var totalRows = lines.length;
                $selectAll.prop("disabled", locked || totalRows === 0);
                if (totalRows > 0) {
                    $selectAll.prop("indeterminate", selCount > 0 && selCount < totalRows);
                    $selectAll.prop("checked", selCount === totalRows);
                }
            }
        }

        // ── Save rows ────────────────────────────────────────────────────────

        /**
         * Re-reads the parent opportunity header from the DB via the hosting GridTab so
         * the VIS framework status bar (PlannedAmt and other header aggregates) reflects
         * the values written by the line save.  Mirrors VAS_107's refreshHeaderRecord().
         */
        function refreshHeaderRecord() {
            var tab = curTab || (self && self.curTab);
            if (tab && typeof tab.dataRefresh === "function") {
                // dataRefresh() re-reads the header row, which makes the framework tell every panel
                // (this one included) to refresh. The grid already holds the server's result, so
                // that echo must not reload it — it would jump back to page 1 and drop draft rows.
                ownRefreshUntil = Date.now() + 5000;
                tab.dataRefresh();
            }
        }

        /**
         * Triggers blur on the currently focused cell editor (input/textarea/select) inside
         * the panel so its value is committed to line.values before the save runs.
         * Without this, e.preventDefault() on the Save mousedown keeps focus on the input
         * and blur never fires, leaving line._dirty = false and the value uncommitted.
         */
        function commitActiveEditor() {
            var $a = $(document.activeElement);
            if ($a.is("input, textarea, select") && $a.closest($self).length) {
                $a.trigger("blur");
            }
        }

        var saveInFlight = false;   // true from the moment a save starts until its response (or failure) arrives
        var ownRefreshUntil = 0;    // while Date.now() < this, a framework refresh of the current record is our own echo

        /**
         * Saves the dirty lines to the server.
         * When the header (hosting tab) has unsaved changes it is saved first (saveHeaderThen:
         * Commit Warning confirm, header save, panel reload that keeps and re-prices the unsaved
         * lines), then the batch is collected again and saved (as VAS_074 / VAS_304).
         * @param {function} [done]        - done(true) after a successful save, done(false) otherwise
         * @param {object}   [restrictIds] - map rowId -> true: save only those rows
         * @param {boolean}  [headerReady] - the header was just saved by saveHeaderThen
         */
        function saveRows(done, restrictIds, headerReady) {
            if (typeof done !== "function") done = null;
            // A save is already running: a second click / Ctrl+Alt+S would collect the SAME new
            // rows again and insert them a second time.
            if (saveInFlight) { if (done) done(false); return; }
            if (!parent || !parent.VAS_Opportunity_ID) {
                showToast(msg("VAS_218_NoOpportunity"), true, "VAS_218_NoOpportunity");
                if (done) done(false);
                return;
            }

            commitEditing(); // commit any active editor

            // Collect dirty lines
            var dirtyLines = [];
            for (var i = 0; i < lines.length; i++) {
                if (lines[i]._saving) continue;           // already on its way to the server
                if (restrictIds && !restrictIds[lines[i].rowId]) continue;
                if (lines[i]._dirty || lines[i]._isNew) {
                    var errKey = validateLine(lines[i]);
                    if (errKey) {
                        showToast(msg(errKey), true, errKey);
                        if (done) done(false);
                        return;
                    }
                    dirtyLines.push(lines[i]);
                }
            }

            if (!dirtyLines.length) { if (done) done(false); return; }

            // Header changed on the tab: save it first (confirm), then these lines. The header
            // save reloads the panel and may re-price the lines, so the batch is rebuilt then.
            if (headerReady !== true && tabHasUnsavedChanges()) {
                saveHeaderThen(function (ok) {
                    if (ok) saveRows(done, restrictIds, true);
                    else if (done) done(false);
                });
                return;
            }

            var batch = [];
            for (var j = 0; j < dirtyLines.length; j++) {
                batch.push(buildRowPayload(dirtyLines[j]));
            }

            // Lock each dirty row with a "Saving…" spinner before the round-trip starts,
            // matching the VAS_107 pattern so the user sees per-row feedback immediately.
            saveInFlight = true;
            var savingLabel = msg("VAS_218_Saving");
            for (var k = 0; k < dirtyLines.length; k++) {
                dirtyLines[k]._saving = true;
                setRowBusy(dirtyLines[k], true, savingLabel, "VAS_218_Saving");
            }
            // No panel overlay for the line save: each saving row shows its own spinner and the user
            // can keep adding / editing other lines meanwhile. (The overlay is for the header save.)

            // Controller expects a single "payload" JSON string (OppSaveLinesRequest)
            $.post(
                VIS.Application.contextUrl + "VAS_218_CreateOppLines/SaveLines",
                {
                    payload: JSON.stringify({
                        VAS_Opportunity_ID: parent.VAS_Opportunity_ID,
                        AD_Window_ID:       adWindowId,
                        Lines:              batch,
                        Page:               linePage - 1
                    })
                },
                function (raw) {
                    saveInFlight = false;
                    // Clear the per-row saving flags before any render.
                    for (var k = 0; k < dirtyLines.length; k++) {
                        dirtyLines[k]._saving = false;
                        dirtyLines[k]._busy   = false;
                    }
                    try {
                        var res = (typeof raw === "string") ? JSON.parse(raw) : raw;
                        if (res && res.ErrorKey) {
                            renderAll();
                            showToast(res.ErrorDetail || msg(res.ErrorKey) || msg("VAS_218_SaveError"), true, res.ErrorDetail ? null : res.ErrorKey);
                            if (done) done(false);
                        } else if (res && res.Success) {
                            // Replace the saved lines with the server-confirmed page — this clears
                            // their dirty / _isNew flags because fromServerRow() creates clean line
                            // objects. Lines the save did not cover (added or edited while it was in
                            // flight) are kept. Also updates paging and other-page totals.
                            var newKeep = [], dirtyById = {};
                            for (var q = 0; q < lines.length; q++) {
                                var ql = lines[q];
                                if (dirtyLines.indexOf(ql) >= 0) continue;
                                var qid = +ql.values.VAS_OppLines_ID || 0;
                                if (qid <= 0) newKeep.push(ql);
                                else if (ql._dirty) dirtyById[qid] = ql;
                            }
                            totalLineCount = res.LinesTotal || 0;
                            linePage       = (+res.LinePage + 1) || 1;
                            otherAmt       = parseNum(res.OtherPagesPlannedAmt);
                            var merged = [];
                            var rows = res.Lines || [];
                            for (var i = 0; i < rows.length; i++) {
                                var fresh = fromServerRow(rows[i]);
                                var fid   = +fresh.values.VAS_OppLines_ID || 0;
                                if (dirtyById[fid]) { merged.push(dirtyById[fid]); delete dirtyById[fid]; }
                                else merged.push(fresh);
                            }
                            var strays = [];
                            for (var sid in dirtyById) if (dirtyById.hasOwnProperty(sid)) strays.push(dirtyById[sid]);
                            lines = newKeep.concat(merged, strays);
                            if (editing && !lineById(editing.rowId)) editing = null;
                            renderAll();
                            showToast(msg("VAS_218_SaveSuccess"), false, "VAS_218_SaveSuccess");
                            // Refresh the parent opportunity header so aggregated fields
                            // (PlannedAmt etc.) update in the status bar and right panel.
                            refreshHeaderRecord();
                            if (done) done(true);
                        } else {
                            renderAll();
                            showToast(msg("VAS_218_SaveError"), true, "VAS_218_SaveError");
                            if (done) done(false);
                        }
                    } catch (e) {
                        renderAll();
                        showToast(msg("VAS_218_SaveError"), true, "VAS_218_SaveError");
                        if (done) done(false);
                    }
                }
            ).fail(function () {
                saveInFlight = false;
                for (var k = 0; k < dirtyLines.length; k++) {
                    dirtyLines[k]._saving = false;
                    dirtyLines[k]._busy   = false;
                }
                showToast(msg("VAS_218_SaveError"), true, "VAS_218_SaveError");
                renderAll();
                if (done) done(false);
            });
        }


        // ── Merge saved lines ────────────────────────────────────────────────

        /**
         * Merges server-returned saved-line data back into the local lines array.
         * Matches by RowKey (rowId) first, then falls back to VAS_OppLines_ID.
         * @param {object} res - Server response containing SavedLines array.
         */
        function mergeSavedLines(res) {
            if (!res || !res.SavedLines) return;
            var saved = res.SavedLines;

            for (var s = 0; s < saved.length; s++) {
                var sr   = saved[s];
                var line = findBatchLine(sr.RowKey, sr.VAS_OppLines_ID);
                if (!line) continue;

                // Overwrite with server-confirmed values
                var v = line.values;
                v.VAS_OppLines_ID = parseInt(sr.VAS_OppLines_ID, 10) || 0;
                v.Line             = parseInt(sr.Line, 10) || 0;
                v.PlannedQty       = parseNum(sr.PlannedQty);
                v.PlannedPrice     = parseNum(sr.PlannedPrice);
                v.PlannedAmt       = parseNum(sr.PlannedAmt);

                // Copy any other returned fields
                for (var k in sr) {
                    if (sr.hasOwnProperty(k) &&
                        k !== "RowKey" && k !== "VAS_OppLines_ID") {
                        v[k] = sr[k];
                    }
                }

                // Clear dirty flags; take a fresh snapshot so Undo can revert
                // any subsequent edits back to this server-confirmed state.
                line._dirty      = false;
                line._isNew      = false;
                line.rowId       = "r" + v.VAS_OppLines_ID;
                line.touchedCols = {};
                line._saved      = snapshotLine(line);
            }
        }

        /**
         * Finds a line in the local lines array by RowKey or VAS_OppLines_ID.
         * @param {string} rowKey
         * @param {number} lineId
         * @returns {object|null}
         */
        /**
         * Returns the line object whose rowId matches, or null.
         * @param {string} rowId
         * @returns {object|null}
         */
        function lineById(rowId) {
            for (var i = 0; i < lines.length; i++) {
                if (lines[i].rowId === rowId) return lines[i];
            }
            return null;
        }

        function findBatchLine(rowKey, lineId) {
            for (var i = 0; i < lines.length; i++) {
                if (lines[i].rowId === rowKey) return lines[i];
            }
            if (lineId) {
                for (var j = 0; j < lines.length; j++) {
                    if (lines[j].values.VAS_OppLines_ID === lineId) return lines[j];
                }
            }
            return null;
        }

        // ── Apply paging data ────────────────────────────────────────────────

        /**
         * Applies server-returned paging summary values (totals from other pages, count).
         * @param {object} res - Server response.
         */
        function applyLinePaging(res) {
            if (!res) return;
            // OppSaveResult uses LinesTotal / LinePage to match GetPanelData's OppPanelData shape.
            if (res.LinesTotal  !== undefined) totalLineCount = res.LinesTotal;
            if (res.LinePage    !== undefined) linePage       = res.LinePage + 1;

            // Other-pages planned amount (no tax fields in VAS_218)
            otherAmt = parseNum(res.OtherPagesPlannedAmt);
        }

        // ── Additional Info modal ────────────────────────────────────────────

        /**
         * Opens the Additional Info modal for the given line, showing dimension fields.
         * @param {number} idx
         */
        function openAdditionalInfo(idx) {
            var line = lines[idx];
            if (!line) return;

            primeLineContext(line);
            closeDialogs();

            var html = '<div class="vas-ol-modal-overlay" id="vasOlAI">' +
                       '<div class="vas-ol-modal">' +
                       '<div class="vas-ol-modal-header">' +
                           '<span data-msgkey="VAS_218_AdditionalInfo">' + esc(lbl("VAS_218_AdditionalInfo", "Additional Info")) + '</span>' +
                           '<button class="vas-ol-modal-close" id="vasOlAIClose">&#x2715;</button>' +
                       '</div>' +
                       '<div class="vas-ol-modal-body" id="vasOlAIBody">';

            for (var f = 0; f < ADDITIONAL_INFO_FIELDS.length; f++) {
                var fld     = ADDITIONAL_INFO_FIELDS[f];
                var fldMeta = colMeta(fld.col);
                var fldLbl  = (fldMeta && fldMeta.Name) ? fldMeta.Name : fld.col;
                var fldVal  = lineVal(line, fld.col) || 0;

                html += '<div class="vas-ol-ai-field">' +
                        '<label class="vas-ol-ai-label">' + esc(fldLbl) + '</label>' +
                        '<div class="vas-ol-ai-ctrl" data-col="' + esc(fld.col) + '" data-val="' + esc(fldVal) + '">' +
                        '</div></div>';
            }

            html += '</div>' + // modal-body
                    '<div class="vas-ol-modal-footer">' +
                        '<button class="vas-ol-btn-ok" id="vasOlAIOk" data-msgkey="VAS_218_Ok">'     + esc(lbl("VAS_218_Ok",     "OK"))     + '</button>' +
                        '<button class="vas-ol-btn-cancel" id="vasOlAICancel" data-msgkey="VAS_218_Cancel">' + esc(lbl("VAS_218_Cancel", "Cancel")) + '</button>' +
                    '</div>' +
                    '</div></div>'; // modal, overlay

            var $modal = $(html);
            $("body").append($modal);

            // Render FK lookups
            $modal.find(".vas-ol-ai-ctrl").each(function () {
                var $ctrl  = $(this);
                var col    = $ctrl.data("col");
                var currId = lineVal(line, col) || 0;

                if (VIS && VIS.FKLookup) {
                    var lookup = new VIS.FKLookup($ctrl[0], {
                        adWindowId: adWindowId,
                        adTabId:    adTabId,
                        columnName: col,
                        value:      currId,
                        onSelect:   function (result) {
                            // Captured by closure per field
                            fieldSet(line, col, result ? result.id : 0);
                        }
                    });
                    lookup.render();
                }
            });

            $modal.find("#vasOlAIOk").on("click", function () {
                // Values are committed by onSelect handlers
                renderRow(idx);
                $modal.remove();
            });

            $modal.find("#vasOlAIClose, #vasOlAICancel").on("click", function () {
                $modal.remove();
            });
        }

        // ── Keyboard navigation ──────────────────────────────────────────────

        /**
         * Binds keyboard event handlers for the grid.
         * Escape cancels the current editor.
         */
        function bindKeyboard() {
            $(document).on("keydown.vasol", function (e) {
                if (e.keyCode === 27) { // Escape — cancel active editor
                    if (editing) {
                        editing = null;
                        renderAll();
                    }
                }
            });

            // Alt+Ctrl+N/S/D/Z/Q shortcuts — registered on the capture phase so they
            // fire even when a cell editor has focus and has called stopPropagation.
            self._shortcuts = VAS.PanelShortcuts.register({
                /** Panel is active when it is visible and an opportunity is loaded. */
                isActive: function () {
                    return !!(parent && parent.VAS_Opportunity_ID && $self && $self.is(":visible"));
                },
                /** Suppress shortcuts while the attribute picker or scan dialog is open. */
                hasBlockingDialog: function () {
                    return !!(attrState || scanState ||
                              document.getElementById("vasOlAttr") ||
                              document.getElementById("vasOlScan"));
                },
                /** Alt+Ctrl+N — add a new line (same as the Add button). */
                onNew: function () { addLine(); },
                /** Alt+Ctrl+S — save all unsaved lines (same as the Save button). */
                onSave: function () { saveRows(); },
                /**
                 * Alt+Ctrl+D — delete selected lines.
                 * Shows a toast when nothing is selected.
                 */
                onDelete: function () {
                    if (!$grid || !$grid.find(".is-selected").length) {
                        showToast(msg("VAS_218_SelectRowToDelete"), false, "VAS_218_SelectRowToDelete");
                        return;
                    }
                    showConfirmDialog(msg("VAS_218_ConfirmDelete"), function () { deleteSelected(); }, msg("VAS_218_Delete", "Delete"), true, "VAS_218_ConfirmDelete", "VAS_218_Delete");
                },
                /**
                 * Alt+Ctrl+Z — discard the focused or first new/dirty line.
                 * Since saved rows have no undo snapshot, only new (unsaved) lines
                 * can be reverted; shows a toast when there is nothing to revert.
                 */
                onUndo: function () {
                    if (!parent || !parent.IsEditable) return;
                    // Flush any in-progress text edit into line.values so _dirty is set
                    // before we check it — without this, typing in a field and pressing
                    // Ctrl+Alt+Z before clicking away reports "nothing to undo".
                    commitActiveEditor();
                    // Priority 1: the row currently being edited
                    var target = (editing && lineById(editing.rowId)) || null;
                    if (target && !target._isNew && !target._dirty) target = null;
                    // Priority 2: first selected new/dirty row
                    if (!target) {
                        var sel = $grid ? $grid.find(".vas-ol-row--line.is-selected") : $();
                        sel.each(function () {
                            var rid = $(this).data("rowid");
                            var l   = lineById(rid);
                            if (l && !l._saving && (l._isNew || l._dirty)) { target = l; return false; }
                        });
                    }
                    // Priority 3: first new/dirty line on the page
                    if (!target) {
                        for (var i = 0; i < lines.length; i++) {
                            if (!lines[i]._saving && (lines[i]._isNew || lines[i]._dirty)) { target = lines[i]; break; }
                        }
                    }
                    if (!target) { showToast(msg("VAS_218_NothingToUndo"), false, "VAS_218_NothingToUndo"); return; }
                    if (target._isNew) { discardNewLine(target); } else { undoLine(target); }
                },
                /** Alt+Ctrl+Q — refresh the current page (same as the Refresh button). */
                onRefresh: function () {
                    if (!parent || !parent.VAS_Opportunity_ID) return;
                    if (hasUnsavedLineWithItem()) {
                        showToast(msg("VAS_218_RefreshWithUnsaved"), true, "VAS_218_RefreshWithUnsaved");
                        return;
                    }
                    fetchData(parent.VAS_Opportunity_ID, linePage);
                }
            });
        }

        /**
         * Closes the catalog popover when the user clicks outside the editing row.
         * Editors commit themselves on blur; this only cleans up the popover.
         */
        function bindOutsideClick() {
            $(document).on("mousedown.vasol", function (e) {
                if (!$(e.target).closest(".vas-ol-catalog-popover, .vas-ol-cell-edit.is-editing").length) {
                    $(".vas-ol-catalog-popover").remove();
                }
            });
        }

        // ── Public render method (initialises the panel UI) ──────────────────

        /**
         * Entry point called by the tab-panel framework to initialise the panel.
         * Builds the toolbar, grid container, totals row, and pager, then fetches data.
         * @param {object} parentRecord - The opportunity header record.
         * @param {jQuery} $container   - The DOM element to render into.
         * @param {object} opts         - Additional options from the framework.
         */
        function render(parentRecord, $container, opts) {
            opts     = opts || {};
            loadMessages();
            parent   = parentRecord || null;
            $self    = $container;
            self     = opts.instance || self;
            adWindowId = opts.adWindowId || adWindowId;
            adTabId    = opts.adTabId    || adTabId;

            if (!parent || !parent.VAS_Opportunity_ID) {
                $container.empty();
                return;
            }

            // Build panel skeleton
            var $panel   = $('<div class="vas-ol-panel"></div>');
            var $header  = $('<header class="vas-ol-panel__header"></header>');
            var $title   = $('<div><h2 class="vas-ol-panel__title" data-msgkey="VAS_218_OppLinesSummary">' + esc(lbl("VAS_218_OppLinesSummary", "Opportunity Lines")) + '</h2></div>');
            var $actions = $('<div class="vas-ol-panel__actions"></div>');
            $addBtn    = $('<button type="button" class="vas-ol-btn vas-ol-btn--outline" data-msgkey="VAS_218_Add" title="' + esc(lbl("VAS_218_Add", "Add line")) + ' (Ctrl+Alt+N)">' + icon("plus", "+") + '<span data-msgkey="VAS_218_Add">' + esc(lbl("VAS_218_Add", "Add line")) + '</span></button>');
            $saveBtn   = $('<button type="button" class="vas-ol-btn vas-ol-btn--primary vas-ol-is-disabled" data-action="save-rows" data-msgkey="VAS_218_Save" title="' + esc(lbl("VAS_218_Save", "Save row")) + ' (Ctrl+Alt+S)"><i class="vis vis-save"></i><span class="vas-ol-save-lbl"></span></button>');
            $deleteBtn = $('<button type="button" class="vas-ol-btn vas-ol-btn--danger vas-ol-is-disabled" data-msgkey="VAS_218_Delete" title="' + esc(lbl("VAS_218_Delete", "Delete record")) + ' (Ctrl+Alt+D)" disabled>' + icon("trash", "🗑") + '<span data-msgkey="VAS_218_Delete">' + esc(lbl("VAS_218_Delete", "Delete record")) + ' <span class="vas-ol-sel-count"></span></span></button>');
            $refreshBtn = $('<button type="button" class="vas-ol-btn vas-ol-btn--outline" data-msgkey="VAS_218_Refresh" title="' + esc(lbl("VAS_218_Refresh", "Refresh")) + ' (Ctrl+Alt+Q)">' + icon("refresh-cw", "↺") + '<span data-msgkey="VAS_218_Refresh">' + esc(lbl("VAS_218_Refresh", "Refresh")) + '</span></button>');
            $actions.append($addBtn, $saveBtn, $deleteBtn, $refreshBtn);
            $header.append($title, $actions);

            var $table = $('<div class="vas-ol-table"></div>');
            $table.append(buildHeadRow());
            $linesBody = $('<div class="vas-ol-tbody"></div>');
            $table.append($linesBody);
            $grid      = $table;
            $totalsRow = $('<div class="vas-ol-totals-block"></div>');
            $pager     = $('<div class="vas-ol-linepager" style="display:none;"></div>');
            $panel.append($header, $table, $totalsRow, $pager);
            $container.empty().append($panel);
            createBusyIndicator();
            fitHostWidth();   // override framework's 250 px outer-wrapper width (see CSS comment)

            // Toolbar events
            $addBtn.on("click", function () { addLine(); });

            // e.preventDefault() keeps focus on the active cell editor so blur does NOT fire
            // automatically. commitActiveEditor() triggers blur explicitly so the value is
            // written to line.values and _dirty is set BEFORE the disabled-state check below.
            $saveBtn.on("mousedown", function (e) {
                e.preventDefault();
                commitActiveEditor();
                if ($saveBtn.hasClass("vas-ol-is-disabled")) return;
                saveRows();
            });
            // Keyboard activation (Enter / Space) — detail 0 means keyboard, not mouse
            $saveBtn.on("click", function (e) {
                if (e.detail === 0) {
                    commitActiveEditor();
                    if ($saveBtn.hasClass("vas-ol-is-disabled")) return;
                    saveRows();
                }
            });

            $deleteBtn.on("click", function () {
                if (!$grid.find(".is-selected").length) return;
                showConfirmDialog(msg("VAS_218_ConfirmDelete"), function () { deleteSelected(); }, msg("VAS_218_Delete", "Delete"), true, "VAS_218_ConfirmDelete", "VAS_218_Delete");
            });

            $refreshBtn.on("click", function () {
                if (!parent || !parent.VAS_Opportunity_ID) return;
                if (hasUnsavedLineWithItem()) {
                    showToast(msg("VAS_218_RefreshWithUnsaved"), true, "VAS_218_RefreshWithUnsaved");
                    return;
                }
                fetchData(parent.VAS_Opportunity_ID, linePage);
            });

            // Keyboard and outside-click bindings
            bindKeyboard();
            bindOutsideClick();

            // Initial data load
            fetchData(parent.VAS_Opportunity_ID, 1);
        }

        // ── onRefresh (called by framework when the parent record changes) ───

        /**
         * Called by the tab-panel framework when the parent opportunity record changes
         * or the panel is refreshed. Reloads data for the new record.
         * @param {object} newParent - Updated opportunity header record.
         */
        function onRefresh(newParent) {
            parent = newParent || null;
            lines  = [];
            linePage       = 1;
            totalLineCount = 0;
            otherAmt       = 0;
            activeCell     = null;
            editing        = null;
            closeCatalog();
            closeDialogs();

            if (parent && parent.VAS_Opportunity_ID) {
                self.fetchData(parent.VAS_Opportunity_ID, linePage);
            } else {
                applyTabVisibility(false);
                if ($grid)      $grid.empty();
                if ($totalsRow) $totalsRow.empty();
                if ($pager)     $pager.empty();
            }
        }

        // ════════════════════════════════════════════════════════════════════
        // Return the prototype object
        // ════════════════════════════════════════════════════════════════════
        return {

            // ── Public: initialise / render ──────────────────────────────────

            /**
             * Renders the panel for the given parent opportunity record.
             * @param {object} parentRecord - Opportunity header data.
             * @param {jQuery} $container   - Target container element.
             * @param {object} opts         - Options from the framework.
             */
            render: function (parentRecord, $container, opts) {
                self = this;
                render(parentRecord, $container, opts);
            },

            // ── Public: fetch data (also called internally) ──────────────────

            /**
             * Fetches opportunity line data from the server for the given ID and page.
             * @param {number} oppId - VAS_Opportunity_ID.
             * @param {number} page  - 1-based page number.
             * @param {function} [onLoaded] - called with true / false once the load is painted.
             */
            fetchData: function (oppId, page, onLoaded) {
                fetchData(oppId, page, onLoaded);
            },

            // ── Public: onRefresh ────────────────────────────────────────────

            /**
             * Called by the framework when the parent record changes.
             * @param {object} newParent
             */
            onRefresh: function (newParent) {
                self = this;
                onRefresh(newParent);
            },

            // ── Public: onParentSave ─────────────────────────────────────────

            /**
             * Called by the framework after the parent (opportunity header) record is saved.
             * Refreshes lines to reflect any header-level changes, keeping (and, after a price list
             * version change, re-pricing) the unsaved panel lines - see fetchData. The panel's
             * own header snapshot is reloaded from the server (not taken from savedParent), so
             * the version change is detected against the snapshot the lines were priced with.
             * @param {object} savedParent
             */
            onParentSave: function (savedParent) {
                var id = (parent && parent.VAS_Opportunity_ID) || (savedParent && savedParent.VAS_Opportunity_ID) || 0;
                if (id) fetchData(id, undefined, function () { });
            },

            // ── Public: getIsDirty ───────────────────────────────────────────

            /**
             * Returns true when there are unsaved changes in the panel.
             * Used by the framework to prompt before navigating away.
             * @returns {boolean}
             */
            getIsDirty: function () {
                return hasDirtyLines();
            },

            // ── Public: save ─────────────────────────────────────────────────

            /**
             * Programmatic save trigger (called by parent form Save button if required).
             */
            save: function () {
                saveRows();
            },

            // ── Public: dispose ──────────────────────────────────────────────

            /**
             * Cleans up event bindings, dialogs, and DOM elements created by this panel.
             * Called by the framework when the tab is closed or the component is destroyed.
             */
            dispose: function () {
                // Remove capture-phase shortcut listener registered during init
                if (self._shortcuts) { self._shortcuts.dispose(); self._shortcuts = null; }

                // Remove capture-phase Tab trap registered during init
                if (self._tabTrap) {
                    if ($self && $self[0]) { $self[0].removeEventListener('keydown', self._tabTrap, true); }
                    self._tabTrap = null;
                }

                // Remove keyboard and outside-click handlers (including confirm dialog ESC binding)
                $(document).off("mousedown.vasol").off("keydown.vasol").off("keydown.vasol-confirm");

                // Remove any open dialogs and the busy overlay
                if ($busy) { $busy.remove(); $busy = null; }
                $("#vasOlAttr, #vasOlScan, .vas-ol-toast").remove();
                closeDialogs();

                // Clear state
                lines          = [];
                parent         = null;
                activeCell     = null;
                editing        = null;
                closeCatalog();
                attrState      = null;
                scanState      = null;
                morePopoverFor = null;
                columnMeta     = null;
                colMetaByName  = {};
                uomCache       = {};
                uomPrecCache   = {};   // VAI154
                uomList        = [];   // VAI154

                // Clear DOM references
                if ($self) { $self.empty(); $self = null; }
                $grid      = null;
                $linesBody = null;
                $selectAll = null;
                $totalsRow = null;
                $pager     = null;
                $addBtn     = null;
                $saveBtn    = null;
                $deleteBtn  = null;
                $refreshBtn = null;
                $busy       = null;
            },

            // ── Framework-required prototype methods ─────────────────────────

            /**
             * Builds the panel DOM shell without loading data.
             * Called by startPanel; safe to call multiple times (rebuilds shell).
             */
            init: function () {
                loadMessages();
                self  = this;
                $self = $('<div class="vas-ol-root"></div>');

                var $panel   = $('<div class="vas-ol-panel"></div>');
                var $header  = $('<header class="vas-ol-panel__header"></header>');
                var $title   = $('<div><h2 class="vas-ol-panel__title" data-msgkey="VAS_218_OppLinesSummary">' + esc(lbl("VAS_218_OppLinesSummary", "Opportunity Lines")) + '</h2></div>');
                var $actions = $('<div class="vas-ol-panel__actions"></div>');
                $addBtn    = $('<button type="button" class="vas-ol-btn vas-ol-btn--outline" data-msgkey="VAS_218_Add" title="' + esc(lbl("VAS_218_Add", "Add line")) + ' (Ctrl+Alt+N)">' + icon("plus", "+") + '<span data-msgkey="VAS_218_Add">' + esc(lbl("VAS_218_Add", "Add line")) + '</span></button>');
                $saveBtn   = $('<button type="button" class="vas-ol-btn vas-ol-btn--primary vas-ol-is-disabled" data-action="save-rows" data-msgkey="VAS_218_Save" title="' + esc(lbl("VAS_218_Save", "Save row")) + ' (Ctrl+Alt+S)"><i class="vis vis-save"></i><span class="vas-ol-save-lbl"></span></button>');
                $deleteBtn = $('<button type="button" class="vas-ol-btn vas-ol-btn--danger vas-ol-is-disabled" data-msgkey="VAS_218_Delete" title="' + esc(lbl("VAS_218_Delete", "Delete record")) + ' (Ctrl+Alt+D)" disabled>' + icon("trash", "🗑") + '<span data-msgkey="VAS_218_Delete">' + esc(lbl("VAS_218_Delete", "Delete record")) + ' <span class="vas-ol-sel-count"></span></span></button>');
                $refreshBtn = $('<button type="button" class="vas-ol-btn vas-ol-btn--outline" data-msgkey="VAS_218_Refresh" title="' + esc(lbl("VAS_218_Refresh", "Refresh")) + ' (Ctrl+Alt+Q)">' + icon("refresh-cw", "↺") + '<span data-msgkey="VAS_218_Refresh">' + esc(lbl("VAS_218_Refresh", "Refresh")) + '</span></button>');
                $actions.append($addBtn, $saveBtn, $deleteBtn, $refreshBtn);
                $header.append($title, $actions);

                var $table = $('<div class="vas-ol-table"></div>');
                $table.append(buildHeadRow());
                $linesBody = $('<div class="vas-ol-tbody"></div>');
                $table.append($linesBody);
                $grid      = $table;
                $totalsRow = $('<div class="vas-ol-totals-block"></div>');
                $pager     = $('<div class="vas-ol-linepager" style="display:none;"></div>');

                $panel.append($header, $table, $totalsRow, $pager);
                $self.append($panel);
                createBusyIndicator();

                $addBtn.on("click", function () { addLine(); });
                $saveBtn.on("mousedown", function (e) {
                    e.preventDefault();
                    commitActiveEditor();
                    if ($saveBtn.hasClass("vas-ol-is-disabled")) return;
                    saveRows();
                });
                $saveBtn.on("click", function (e) {
                    if (e.detail === 0) {
                        commitActiveEditor();
                        if ($saveBtn.hasClass("vas-ol-is-disabled")) return;
                        saveRows();
                    }
                });
                $deleteBtn.on("click", function () {
                    if (!$grid.find(".is-selected").length) return;
                    showConfirmDialog(msg("VAS_218_ConfirmDelete"), function () { deleteSelected(); }, msg("VAS_218_Delete", "Delete"), true, "VAS_218_ConfirmDelete", "VAS_218_Delete");
                });
                $refreshBtn.on("click", function () {
                    if (!parent || !parent.VAS_Opportunity_ID) return;
                    if (hasUnsavedLineWithItem()) {
                        showToast(msg("VAS_218_RefreshWithUnsaved"), true, "VAS_218_RefreshWithUnsaved");
                        return;
                    }
                    fetchData(parent.VAS_Opportunity_ID, linePage);
                });
                bindKeyboard();
                bindOutsideClick();
                // Start hidden: panel only appears once refreshPanelData loads a saved opportunity.
                // A new/unsaved parent never flashes the empty grid.
                applyTabVisibility(false);
                // Override framework's 250 px outer-wrapper width so the bottom-docked
                // panel fills the full tab-content area (fallback for browsers without :has()).
                fitHostWidth();

                // Capture-phase Tab trap: prevent Tab from ever escaping the panel.
                // Fires BEFORE bubble-phase handlers and BEFORE any framework capture listener,
                // so e.preventDefault() here guarantees the browser never moves focus via Tab
                // while an element inside the panel is active.  Per-field keydown handlers in
                // the bubble phase still run normally and drive moveFocus() for cell navigation.
                self._tabTrap = function (e) {
                    if (e.key !== 'Tab') return;
                    var focused = document.activeElement;
                    if (focused && $self && $self[0] && $.contains($self[0], focused)) {
                        e.preventDefault();
                    }
                };
                $self[0].addEventListener('keydown', self._tabTrap, true);
            },

            /** Returns the root jQuery element; the framework appends it to the tab container. */
            getRoot: function () { return $self; },

            /**
             * Called by the VIS framework when the tab panel is first attached to a window.
             * Stores the window context then builds the panel DOM shell.
             */
            startPanel: function (windowNo, tab) {
                self = this;
                curTab = tab || null;
                this.curTab = curTab;   // also on the instance — mirrors VAS_107 / VAS_074 pattern
                if (tab && typeof tab.getAD_Window_ID === "function")
                    adWindowId = tab.getAD_Window_ID();
                this.init();
            },

            /**
             * Called by the VIS framework each time the selected parent record changes.
             * Triggers a server round-trip to load lines for the new record.
             */
            refreshPanelData: function (recordID, selectedRow) {
                // When selectedRow is null/undefined the framework signals either header edit
                // mode or no record selected.  Use loose equality to handle both null and
                // undefined (VAS_074 / VAS_107 pattern).
                if (selectedRow == undefined || recordID <= 0) {
                    // Keep the panel (and its unsaved lines) as it is when an existing record is
                    // already loaded: the header is being edited. Lines stay editable - the
                    // header is saved before the lines (saveHeaderThen).
                    if (recordID > 0 && parent) {
                        _headerEditMode = true;
                        return;
                    }
                    // Pass true when a row exists but the record has no DB ID yet (new
                    // unsaved record) so the bottom panel still shows, blank (VAS_107).
                    this.clear(selectedRow !== undefined && selectedRow !== null && recordID <= 0);
                    return;
                }
                // Normal record navigation — clear the edit-mode flag before loading fresh data
                _headerEditMode = false;
                self = this;
                this.record_ID = recordID;
                // Echo of our own header refresh after a save / delete on this very record: the
                // grid is already up to date, so keep it (and its page / draft rows) as it is.
                if (Date.now() < ownRefreshUntil && parent && (+recordID === +parent.VAS_Opportunity_ID)) {
                    ownRefreshUntil = 0;
                    return;
                }
                // No explicit page: another record loads page 1; a reload of the same record (e.g.
                // after its header was saved) stays on the current page and keeps / re-prices the
                // unsaved panel lines (an explicit page would drop them). As the order panels.
                fetchData(recordID, undefined, function () { });
            },

            /** Called by the framework when the panel container is resized. */
            sizeChanged: function () { fitHostWidth(); },

            /** Public alias so the framework host can call fitHostWidth() directly. */
            fitHostWidth: function () { fitHostWidth(); },

            /**
             * Clears all line state and hides the panel.  Mirrors VAS_074's clear() —
             * always hides; the early return in refreshPanelData handles the case where
             * an existing record's header is in edit mode (panel stays visible).
             */
            clear: function (isNewRecord) {
                lines = []; parent = null; activeCell = null; editing = null;
                _headerEditMode = false;
                closeCatalog();
                attrState = null; scanState = null; morePopoverFor = null;
                columnMeta = []; colMetaByName = {};
                if ($grid)      $grid.empty();
                if ($totalsRow) $totalsRow.empty();
                if ($pager)     $pager.empty().hide();
                $linesBody = null;
                $selectAll = null;
                applyTabVisibility(!!isNewRecord, !!isNewRecord);
                // An in-flight GetPanelData answer is for a record that is gone: drop it, and
                // tell whoever waited for that load.
                fetchSeq++;
                setGridBusy(false);
                flushLoadWaiters(false);
            }

        }; // end return (prototype)

    }()); // end IIFE


}(VAS, jQuery));
// End of VAS_218_CreateOppLines.js
