/************************************************************
 * Module Name    : CRM Extension VAS_304
 * Purpose        : Sales Order Bottom Panel — client logic
 * Employee Code  : VAI154
 * Date           : 09-Jul-2026
 *
 * Chronological development:
 *   VAI163   2026-09-16  Purchase-order round of fixes. PURCHASE-ONLY SCOPE: every
 *                        item below applies when the header is a purchase order
 *                        (C_Order.IsSOTrx = 'N', so never a quotation) - gated on
 *                        docIsPurchase() in the code and on the .vas-so304-doc-purchase
 *                        root class in the CSS. Sales orders and quotations keep the
 *                        behaviour they had before this date.
 *                        - Attribute picker opens with "Show All (include zero and
 *                          (-ve) qty)" ticked on a purchase order.
 *                        - "Required: ..." validation names the FIELD ("Tax"), not the
 *                          column ("C_Tax_ID"); Save on a product-less new line flags
 *                          the line instead of doing nothing.
 *                        - Tax dropdown: no blank option, list left-aligned.
 *                        - An attribute caption shows only for a real instance (> 0);
 *                          the dash instance 0 carries on some tenants no longer shows.
 *                        - Product / Charge list is fixed to the viewport (same size
 *                          below or above the input, never clipped by the panel).
 *                        - Additional Info: Project Phase out, Activity in its place
 *                          under Dimension (dictionary DisplayLogic decides); Plan Run
 *                          and Original PO Line out of References.
 *                        - Add / Save / Delete (and every cell) lock the moment the
 *                          order is completed / closed from the header - the tab's
 *                          data-status is watched (liveDocLocked, onTabDataStatus).
 *                        - Newest line first (model orders Line DESC).
 *                        - No column is dropped at any width / zoom (CSS).
 *                        - Release purchase order: product is read-only and comes from
 *                          the Blanket Order Line picked in Additional Info, which is
 *                          mandatory and fills product / qty / UOM / price / tax / org
 *                          (applyBlanketLine + GetBlanketLine).
 *                        - Taxable Amount on a tax-inclusive price list is net of tax.
 *   VAI163   2026-09-17  Sales-order round: every item of the purchase-only round
 *                        above now applies to a real SALES ORDER as well (IsSOTrx =
 *                        'Y' and not a quotation) - gated on docIsRealOrder() /
 *                        docIsReleaseOrder(); a quotation keeps the earlier behaviour.
 *                        On top of that:
 *                        - Billing Code sits under "Dimensions" (renamed) on every
 *                          document and follows its own dictionary DisplayLogic on an
 *                          order (the always-show override is a quotation's only).
 *                        - Blanket Order Line on a sales order shows where the header
 *                          names a blanket (@C_Order_Blanket@>0); on a release order of
 *                          either side it is offered and mandatory, and fills the line.
 *                        - Drop Shipment under References on any drop-ship order;
 *                          Quotation Line gone from References.
 *                        - Ticking Contract reveals the contract fields in the same
 *                          modal instead of opening the framework's contract dialog.
 *                        - Taxable Amount is restated from the line's own price on every
 *                          real order, and a saved price-list change re-fetches the
 *                          panel, so a Prices-Include-Tax switch never leaves the old
 *                          calculation on screen.
 *                        - The "..." button is white with nothing inside and blue once
 *                          the line carries Additional Info values (CSS).
 *   VAI163   2026-09-18  Sales-order and quotation corrections.
 *                        - Sub Total is restated from LineNetAmt against the price
 *                          list's CURRENT Prices-Include-Tax flag (model), never from
 *                          the stored TaxableAmt a line kept from the previous list.
 *                        - The "..." button counts only the fields the pop-up SHOWS: a
 *                          DisplayLogic-hidden value no longer turns it blue.
 *                        - Additional Info on a sales order: References = Project,
 *                          Project Phase, Billing Code, Blanket Order Line, Org Unit;
 *                          sections are tagged per field (grp), not anchor ranges.
 *                        - Billing Code follows its dictionary DisplayLogic on a
 *                          quotation too (the always-show override is gone).
 *                        - Quotation: no column is dropped at any width, newest line
 *                          first, tax list left-aligned, product list viewport-fixed.
 *   VAI163   2026-09-24  Split out of VAS_107_CreateOrderBottomPanel, which keeps the
 *                        Sales Quotation screen. This copy serves the Sales Order screen
 *                        only; Purchase Order (VAS_303_PurchaseOrderBottom) has its own. Every global
 *                        name (class, routes, CSS classes, DOM ids, event namespaces)
 *                        is this panel's own; AD_Message keys stay VAS_107_* (read-only).
 *   VAI163   2026-09-25  Sales-order round (most items were already in place from the
 *                        23 / 24-Sep rounds - see the change notes above):
 *                        - A SAVED change of Target Document Type, Blanket Order or
 *                          Drop Shipment on the header re-fetches the panel, as a price
 *                          list change already did (headerChangedOnTab), so the release /
 *                          blanket rules and the Drop Shipment field never run on a stale
 *                          snapshot. The model now sends C_DocTypeTarget_ID.
 *                        - Ctrl+Alt+Z: the editor removed by an undo can no longer
 *                          re-commit its typed value on blur, and a second answer to one
 *                          press stays silent instead of "Nothing to undo".
 *                        - "..." on an order past Drafted says so (toast) as it opens the
 *                          view-only modal; a modal left open editable across Prepare is
 *                          closed; setDyn / clearDynValue refuse writes from a view-only
 *                          modal.
 *                        - CSS: "..." white (explicit fill) when empty, light blue with
 *                          values; no grey field wrappers; captions black in the
 *                          view-only modal.
 *   VAI163   2026-10-08  Picking a different product / charge clears the line's UOM
 *                        (commitCatalogItem) so the callout applies the new item's own
 *                        default unit (Sales UOM, else primary) instead of keeping the
 *                        previous product's.
 *   VAI163   2026-10-09  Price is locked on a saved product line of a release against a
 *                        price-controlled blanket order (IsBlanketPriceFixed), which the
 *                        framework would refuse to save ("PriceCantChange").
 *            2026-11-19  Price list change from the header (ported from VAS_074):
 *                        - lines may be edited while the header is unsaved; panel Save /
 *                          Delete save the header first (saveHeaderThen: Commit Warning
 *                          confirm, busy overlay, GridTab.dataSave, reload);
 *                        - callout / logic / lookup context reads the tab's current header
 *                          values while it is dirty (hdr / hdrBool);
 *                        - a reload of the same order keeps unsaved lines
 *                          (mergeReloadedLines / carryUserEdits) and re-prices them when the
 *                          price list or Prices Include Tax changed (repriceUnsavedLines);
 *                        - toasts stay 5-12 s, pause on hover, close on click, stack.
 *                        New AD_Message keys: VAS_304_PriceKeptNotOnList,
 *                        VAS_304_PriceZeroNotOnList, VAS_304_HeaderNotSaved,
 *                        VAS_304_HeaderNotConfirmed, VAS_304_LinesChangedOnServer,
 *                        VAS_304_LinesChangedOnServerKept.
 *            2026-12-31  Picking a product fills the line's Description from the product
 *                        (setItemDescription). data-msgkey added on elements that show
 *                        AD_Message text, as in VAS_107.
 *   VAS163   2026-12-07  Additional Info: the Blanket Order Line caption floats above the
 *                        picked value (it lay over it), and the field has the same text size,
 *                        inset and underline as the other fields.
 *   VAS163   2026-12-08  Save row button enabled (pointer cursor, normal colour) while rows
 *                        are unsaved - its state was never applied, so it stayed greyed out.
 *   VAS163   2026-12-08  Additional Info: the Blanket Order Line lookup is a plain input in the
 *                        field (no wrapper), so a picked value no longer lies over the caption.
 *   VAS163   2026-12-15  Line-number column removed from the lines grid (Sales Order and Sales
 *                        Quotation). A voided document shows Sub Total, Tax and Grand Total as 0
 *                        (its C_OrderTax rows keep the old tax after the void).
 *   VAS163   2026-12-29  Contract lines: Billing Frequency and Start Date are mandatory while
 *                        Contract is ticked, as on the Lines tab. The Contract box can be ticked
 *                        on a service product before the line is saved, whatever the site's
 *                        ReadOnlyLogic reads. Changing the product to a non-service one clears
 *                        the contract values.
 ************************************************************/
; VAS = window.VAS || {};
; (function (VAS, $) {

    /* Live panel per windowNo, so a second instance the host starts for the same window
       does not paint a second copy of the grid, and does not answer every shortcut a
       second time (the "undo worked, then 'Nothing to undo'" pair). Ported from VAS_249
       on 23-Sep-2026 - see startPanel / dispose. */
    var LIVE_BY_WINDOW = {};

    /* When an undo last SUCCEEDED, per windowNo (Date.now()). A press that has already
       been answered by a revert must not also be answered "Nothing to undo" - whoever
       answers second (a twin instance, a repeat dispatch of the same key) reads this and
       stays silent. Shared across instances on purpose. See onUndo. */
    var LAST_UNDO_BY_WINDOW = {};
    var UNDO_ECHO_MS = 500;

    VAS.VAS_304_SalesOrderBottom = function () {
        this.record_ID = 0;
        this.table_ID = 0;
        this.windowNo = 0;
        this.AD_Window_ID = 0;
        this.curTab = null;
        this.selectedRow = null;
        this.panelWidth = null;

        var $self = this;
        var $root, $busy, $body, $emptyState, $linesBody, $totalsRow, $pager;
        /* VAI154: deleted lines of the order (line history), shown for viewing only when the history icon is open */
        var $deletedBtn, $deletedBody, deletedLines = [], showDeleted = false, deletedOrderId = 0;
        var $addBtn, $saveBtn, $deleteBtn, $refreshBtn, $selectAll;

        /* parent order context returned by GetPanelData */
        var parent = null;
        /* server-side line paging (20/page): current 0-based page, total saved lines, size */
        var linePage = 0, linesTotal = 0, linePageSize = 20;
        /* saved totals of every line NOT on the current page (order grand total minus this
           page). renderTotals adds the live current-page sum so the totals row reflects the
           WHOLE order, not just the loaded page, while still updating during edits. */
        var otherSub = 0, otherTax = 0, otherTcs = 0;
        /* Cached server tax breakdown for the current order (from GetTaxBreakdown /
           C_OrderTax). Non-null only when at least one line is saved. Falls back to the
           otherSub/otherTax live-sum path while lines are unsaved or the load is pending.
           Refreshed on panel load, save and delete (refreshSummary). */
        var taxSummary = null;
        /* dropdown catalogs */
        var uomList = [], taxList = [], taxRateById = {};
        /* AD_Column metadata cache (callout code + validation), keyed by column */
        var columnMeta = {};
        /* lower-cased ColumnName -> canonical (dictionary-cased) ColumnName. Used to
           canonicalise a DB-cased line.values key (PostgreSQL lowercases, Oracle uppercases)
           back to the dictionary case when priming the window context - so we never emit two
           case-variant keys for the same column (the server merges window context into a
           case-INSENSITIVE dictionary, and two variants throw "same key already added"). */
        var columnNameByLc = {};
        /* Column-name prefixes that belong to core AD/ERP modules and are always present.
           Mirrors the C# _systemPrefixes set in VAS_304_SalesOrderBottomModel. */
        var SYSTEM_PREFIXES = {
            "AD_": 1, "C_": 1, "M_": 1, "A_": 1, "G_": 1, "K_": 1, "R_": 1, "I_": 1,
            "B_": 1, "T_": 1, "S_": 1, "W_": 1, "U_": 1,
            "VAS_": 1, "VIS_": 1, "VA_": 1, "VB_": 1,
            // Core columns whose prefix names a ROLE, not a module: Ref_OrderLine_ID
            // ("Original PO Line") yields "Ref_", which was read as an uninstalled
            // module and silently dropped the column. Link_ is the same shape.
            "REF_": 1, "LINK_": 1
        };
        /* Non-system column prefixes (e.g. "VA106_") whose columns are present in columnMeta,
           meaning the corresponding module is installed. Populated from the server column list. */
        var installedModulePrefixes = {};
        /* Monotonic counter used to discard stale GetPanelData responses when the user
           navigates to a new record before the previous AJAX call returns. Each fetchData
           increments fetchSeq and stores its own token in mySeq; the success callback
           returns immediately when mySeq !== fetchSeq (a newer load has already started).
           clear() also bumps it so a response arriving after the panel is cleared is
           silently discarded. */
        var fetchSeq = 0;
        /* Save-serialization guard: prevents a second concurrent SaveLines POST from
           racing against a still-in-flight one on the same DB transaction. When saveInFlight
           is true, the row IDs queued by the second call land in pendingSaveIds; once the
           in-flight POST completes, flushPendingSave() replays those rows automatically. */
        var saveInFlight = false, pendingSaveIds = {};
        /* Callout-completion gate: both async callout paths (setTimeout + server AJAX) increment
           calloutPending before going async and call calloutSettled() when done. afterCallouts()
           defers Save until the count reaches zero so a qty/price typed and Saved without
           tabbing out is persisted with the callout's recomputed price / tax / amounts. */
        var calloutPending = 0, calloutWaiters = [];
        var CALLOUT_WAIT_MS = 8000;
        /* client-side line rows + reactive UI state */
        var lines = [];
        var rowCounter = 0;
        var editing = null;            // { rowId, field }
        var morePopoverFor = null;     // rowId
        var moreOpenEditable = false;  // the open "..." modal was built editable (Drafted)
        /* catalog popover working state (for the row currently editing a primary) */
        var catalog = { results: [], highlight: 0, seq: 0, offset: 0, hasMore: true, loading: false, term: "", debounce: null };
        /* attribute picker + scan working state */
        var attrState = null, scanState = null;

        var CATALOG_PAGE_SIZE = 50;
        var SEARCH_DEBOUNCE = 260;
        var TAB_ORDER = ["primary", "description", "quantity", "uom", "price", "tax", "more"];

        /* ---------- locale-aware amount helpers (per ERP number format) ---------- */
        var dotDecimal = (VIS.Env && typeof VIS.Env.isDecimalPoint === "function") ? VIS.Env.isDecimalPoint() : true;
        var decSep = dotDecimal ? "." : ",";
        var grpSep = dotDecimal ? "," : ".";

        function parseNum(s) {
            // VAI154: a real number is already culture-neutral (callouts / server values) - never re-read it through the
            // browser's separators ("9.58" would become 958 where "." is the thousands mark).
            if (typeof s === "number") return isFinite(s) ? s : 0;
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

        /* Maximum numeric magnitude accepted for any amount field — Int32.MaxValue.
           Values beyond this are clamped to prevent server-side overflow on save. */
        var AMOUNT_MAX_VALUE = 2147483647;

        /* Strip non-numeric characters from a raw amount string, honour the locale decimal
           separator, cap to `prec` decimal places, clamp the magnitude to AMOUNT_MAX_VALUE,
           and optionally allow a leading minus sign for negative amounts (e.g. discount). */
        function sanitizeAmount(raw, prec, allowNeg) {
            raw = String(raw == null ? "" : raw);
            var neg = !!allowNeg && raw.charAt(0) === "-";
            var out = "", seenDec = false;
            for (var i = 0; i < raw.length; i++) {
                var c = raw.charAt(i);
                if (c >= "0" && c <= "9") out += c;
                else if (c === decSep && !seenDec) { out += decSep; seenDec = true; }
            }
            var p = prec >= 0 ? prec : precision();
            var sepIdx = out.indexOf(decSep);
            if (sepIdx >= 0) out = (p > 0) ? out.slice(0, sepIdx + 1 + p) : out.slice(0, sepIdx);
            // Clamp magnitude to Int32.MaxValue so the server never receives an overflow value.
            if (out !== "" && out !== decSep && Math.abs(parseNum(out)) > AMOUNT_MAX_VALUE) out = fmtAmtInput(AMOUNT_MAX_VALUE, p);
            return (neg ? "-" : "") + out;
        }

        /* Attach locale-aware amount input guards to $inp: keypress blocks invalid chars;
           input sanitizes the full value (with caret preservation) so paste / auto-fill are
           also cleaned. prec and allowNeg mirror sanitizeAmount's parameters. */
        function bindAmountInput($inp, prec, allowNeg) {
            $inp.attr({ inputmode: "decimal", autocomplete: "off" });
            $inp.on("keypress", function (e) {
                if (e.ctrlKey || e.metaKey || e.which === 0 || e.which === 8) return;
                var ch = String.fromCharCode(e.which);
                if (ch === decSep) { if (this.value.indexOf(decSep) !== -1) e.preventDefault(); return; }
                if (ch === grpSep) return;
                if (!allowNeg && ch === "-") { e.preventDefault(); return; }
                if (ch === "-") { if (this.selectionStart !== 0 || this.value.indexOf("-") !== -1) e.preventDefault(); return; }
                if (!/[0-9]/.test(ch)) e.preventDefault();
            });
            $inp.on("input", function () {
                var before = this.value, caret = this.selectionStart;
                var after = sanitizeAmount(before, prec, allowNeg);
                if (after !== before) {
                    this.value = after;
                    var diff = after.length - before.length;
                    try { this.setSelectionRange(Math.max(0, caret + diff), Math.max(0, caret + diff)); } catch (ex) { }
                }
            });
        }

        /* ---------- short helpers ---------- */
        /* A message the dictionary does not hold comes back from the framework either as
           "[Key]" or as the bare key itself (e.g. "GuaranteeDate") - both are a miss, and
           neither may reach the screen (23-Sep-2026: only the bracketed form was caught).
           A miss tries the element (AD_Element) translation of the same name, then the
           English fallback. */
        function isMsgMiss(t, key) {
            if (!t) return true;
            t = String(t);
            return t.charAt(0) === "[" || t === key;
        }
        /* Element captions resolved once per panel (the framework may go to the server
           for one). Panel keys (VAS_107_*) are messages, never elements, so only a
           dictionary name such as "GuaranteeDate" or "Tax" is ever looked up here. */
        var elementCache = {};
        function elementCaption(key) {
            if (/^VAS_\d+_/.test(key)) return "";
            if (elementCache.hasOwnProperty(key)) return elementCache[key];
            var el = "";
            try {
                if (VIS.Msg && typeof VIS.Msg.getElement === "function")
                    el = VIS.Msg.getElement(VIS.Env.getCtx(), key);
            } catch (e) { el = ""; }
            return (elementCache[key] = isMsgMiss(el, key) ? "" : String(el));
        }
        function lbl(key, fallback) {
            var t = "";
            try { t = VIS.Msg.getMsg(key); } catch (e) { t = ""; }
            if (!isMsgMiss(t, key)) return t;
            var el = elementCaption(key);
            if (el) return el;
            return key;   // VAI154: text only from AD_Message / AD_Element, no text of our own
        }

        /* The message key(s) an element shows, comma-separated and without duplicates; null when
           there is none (jQuery .attr("data-msgkey", null) removes the attribute). */
        function msgKeys() {
            var keys = [];
            for (var i = 0; i < arguments.length; i++) {
                if (!arguments[i]) continue;
                var parts = String(arguments[i]).split(", ");
                for (var j = 0; j < parts.length; j++) if (keys.indexOf(parts[j]) < 0) keys.push(parts[j]);
            }
            return keys.length ? keys.join(", ") : null;
        }
        /* data-msgkey attribute for the message key(s) an element shows (comma-separated). */
        function msgKeyAttr() {
            var keys = msgKeys.apply(null, arguments);
            return keys ? ' data-msgkey="' + keys + '"' : '';
        }

        function precision() { return (parent && parent.StdPrecision >= 0) ? parent.StdPrecision : 2; }

        function fmtMoney(n) {
            var p = precision();
            return (+n || 0).toLocaleString(window.navigator.language, { minimumFractionDigits: p, maximumFractionDigits: p });
        }

        function esc(s) {
            return String(s == null ? "" : s)
                .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
        }

        // Inline SVG for icons that must render as vector (inherits CSS color).
        // Other icons fall back to the span/emoji approach.
        var ICON_SVG = {};

        function icon(name, glyph) {
            var paths = ICON_SVG[name];
            if (paths) {
                return '<svg class="vas-so304-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"' +
                       ' fill="none" stroke="currentColor" stroke-width="2"' +
                       ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                       paths + '</svg>';
            }
            return '<span class="vas-so304-icon" data-icon="' + name + '">' + (glyph || "") + "</span>";
        }

        /* ---------- per-line calculation (mirrors the prototype formulas) ---------- */
        function taxRate(id) { return taxRateById[id] || 0; }
        /* Entered line amount (qty x price less discount). On a tax-inclusive order this
           is the GROSS (price already contains tax); otherwise it is the net. */
        function lineGross(line) {
            var v = line.values;
            // No Discount factor (06-Oct-2026): C_OrderLine.Discount is the percentage the
            // price sits BELOW the list price - PriceEntered already carries it, and the
            // framework's LineNetAmt is plain qty x price. A sales order line holds a real
            // Discount (the purchase order's is normally 0, which is why VAS_303 read
            // right), so an edited line's Taxable Amount came out discounted twice until
            // it was saved and the stored amount took over.
            return (+v.QtyEntered || 0) * (+v.PriceEntered || 0);
        }
        /* Line tax. Tax-inclusive: EXTRACT it from the gross (gross*r/(100+r)) - mirrors
           the framework MTax.CalculateTax(amount, taxIncluded=true). Tax-exclusive: add
           it on top of the net (net*r/100). */
        function lineTaxAmount(line) {
            var rate = taxRate(line.values.C_Tax_ID);
            var gross = lineGross(line);
            if (parent && parent.IsTaxIncluded) return rate ? gross * rate / (100 + rate) : 0;
            return gross * rate / 100;
        }
        /* Surcharge amount (SurchargeAmt) - an extra tax the framework computes for a tax that
           has a Surcharge_Tax_ID (MOrderLine.SetTaxAmt / CalloutTax). It's a stored value
           (the client can't derive it from a rate), read case-insensitively. */
        function lineSurcharge(line) { return +lineVal(line, "SurchargeAmt") || 0; }
        /* Total line tax = base tax + surcharge (per request: totalTax = TaxAmt + SurchargeAmt). */
        function lineTaxTotal(line) { return lineTaxAmount(line) + lineSurcharge(line); }
        /* ---------- bottom-panel totals: use the SAVED line columns, not a live recompute ----------
           The order totals row reflects the actual stored C_OrderLine amounts:
             Subtotal = TaxBaseAmt, Tax = TaxAmt + SurchargeAmt, Total = TaxBaseAmt + TaxAmt + SurchargeAmt.
           These are the values the framework writes on save (tax already accounted for whether the
           price is tax-inclusive or exclusive), so the row updates after the record is saved and does
           NOT need recomputing on every amount edit. Read case-insensitively (PG lowercases keys);
           an unsaved/edited line contributes its last saved value (0 for a brand-new line). */
        /* Sub Total contribution per line: mirrors the LoadGrandTotals SQL formula so the
           client-side current-page sum matches the server's grand total arithmetic.
           Tax-inclusive: taxable base = LineNetAmt - TaxAmt - SurchargeAmt (tax extracted from price).
           Tax-exclusive: taxable base = LineNetAmt (tax added on top, not inside the price).
           For saved clean lines use the stored LineNetAmt/TaxAmt (authoritative); for unsaved /
           dirty lines fall back to the live qty×price computation (lineSubtotal). */
        function lineTaxBaseSaved(line) {
            if (line.status === "saved" && !line.dirty) {
                var net = +lineVal(line, "LineNetAmt") || 0;
                var tax = lineTaxTotalSaved(line);   // stored TaxAmt + SurchargeAmt
                return (parent && parent.IsTaxIncluded) ? net - tax : net;
            }
            return lineSubtotal(line);   // unsaved / dirty: live qty × price ± tax
        }
        function lineTaxSaved(line) { return +lineVal(line, "TaxAmt") || 0; }
        function lineTaxTotalSaved(line) { return lineTaxSaved(line) + lineSurcharge(line); }
        /* Net (tax-excluded) line amount = the Subtotal contribution. Tax-inclusive: gross
           minus the extracted tax (incl. surcharge); tax-exclusive: the gross IS the net. */
        function lineSubtotal(line) {
            var gross = lineGross(line);
            return (parent && parent.IsTaxIncluded) ? gross - lineTaxTotal(line) : gross;
        }
        /* Per-row "Taxable Amount" = C_OrderLine.TaxableAmt (the taxable base stored by
           the framework on save). A clean SAVED line reads TaxableAmt directly
           (authoritative). A new / edited line has no stored value yet, so it falls back
           to lineTaxBaseSaved() which mirrors the framework's taxable-base formula:
           tax-exclusive = QtyOrdered × PriceEntered × (1 − Discount);
           tax-inclusive = gross minus extracted tax. */
        function lineAmount(line) {
            // Tax-INCLUSIVE price list: the stored TaxableAmt is the entered (gross) line
            // amount, tax and all, so the column read as though nothing had been taken
            // out. The taxable amount is what is left after the tax is deducted -
            // LineNetAmt less TaxAmt and surcharge, the same base the Sub Total uses.
            // Real orders, purchase and sales (17-Sep-2026); a quotation keeps reading the
            // stored value.
            //
            // And the other way round: once the price list has been changed to Prices
            // Include Tax = N, the stored TaxableAmt of a line saved under the old
            // tax-INCLUSIVE list is the old gross-less-tax figure, not qty x price. The
            // column restates the base from the line's own price on every real order,
            // whichever way the flag is set now, so a price-list change never leaves the
            // previous calculation on screen (the panel re-fetches on the header change).
            // Every screen since 23-Sep-2026 - quotations too: the calculation is shared,
            // and the stored TaxableAmt is never read for this column any more.
            return lineTaxBaseSaved(line);
        }

        /* ---------- lifecycle ---------- */
        this.init = function () {
            $root = $('<div class="vas-so304-root"></div>');
            $body = $('<div class="vas-so304-body"></div>');
            $emptyState = $('<div class="vas-so304-empty" style="display:none;"></div>');
            $emptyState.text(lbl("VAS_107_NoOrder", "Select a record to add lines")).attr("data-msgkey", "VAS_107_NoOrder");
            $root.append($body).append($emptyState);
            createBusyIndicator();
            buildShell();
            registerShortcuts();
            $(document).on("mousedown.vasso304", onDocMouseDown);
            fitHostWidth();
            /* Browser zoom fires resize, so this is where a stale host width is re-released.
               Debounced through rAF - a zoom or a splitter drag emits a burst of events and
               the work is a DOM write. */
            $(window).on("resize.vasso304", function () {
                if (fitRaf) return;
                var run = function () { fitRaf = null; fitHostWidth(); };
                // Called through `window.` on purpose: a detached requestAnimationFrame
                // reference throws "Illegal invocation" in some browsers.
                fitRaf = window.requestAnimationFrame
                    ? window.requestAnimationFrame(run)
                    : window.setTimeout(run, 16);
            });
        };

        /* Pending rAF/timeout handle for the resize-driven re-fit. */
        var fitRaf = null;

        /* Exposed so the prototype's sizeChanged (a framework callback) can re-fit too. */
        this.fitHostWidth = function () { fitHostWidth(); };

        /* True when the browser understands :has(), i.e. when the stylesheet's own
           full-width rule for the tab-panel host is doing the job. */
        function supportsHas() {
            try { return !!(window.CSS && CSS.supports && CSS.supports("selector(:has(*))")); }
            catch (e) { return false; }
        }

        /* Fallback for browsers WITHOUT :has() - see the "Full-width host" block in
           VAS_304_SalesOrderBottom.css for the full explanation.

           Short version: the framework's stylesheet sizes the tab-panel host at 250px (the
           right-dock width) and framework JS stretches a bottom-docked panel to its real
           width with an INLINE pixel width, computed once at layout time. Browser zoom
           changes the CSS viewport but does not recompute that inline width, so after a zoom
           the host keeps its pre-zoom width and the panel renders short of the window's
           right edge, leaving the empty band beside the lines grid.

           The CSS rule handles this on its own where :has() is supported (an author
           !important beats an inline style), so this only runs where that rule cannot match.
           Writing width:auto INLINE is what beats the framework's own inline pixel width
           there. */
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

        this.fetchData = function (recordID, page, onLoaded) {
            // A parked duplicate (see startPanel) only remembers what it was asked for, so
            // it can pick up where the live panel left off if it ever takes over.
            if ($self._parked) { $self._parkedRecord = recordID; if (typeof onLoaded === "function") onLoaded(false); return; }
            // Framework calls fetchData(recordID) on record load -> reset to page 0; the
            // pager calls it with an explicit page. Server returns LinePageSize (20) rows.
            var reqPage = (typeof page === "number" && page >= 0) ? page : 0;
            // The panel's own reload after it saved the header (onLoaded) stays on the page
            // the user is on. onLoaded(ok) runs once a load of this order has been painted -
            // by this request or by a newer one that superseded it (e.g. the framework's own
            // reload after the same save). As VAS_074.
            if (typeof onLoaded === "function") {
                loadWaiters.push(onLoaded);
                if (typeof page !== "number") reqPage = linePage;
            }
            // Capture a monotonic token before the AJAX call so a stale response arriving
            // after the user navigated to a different record can be silently discarded in
            // the success callback (mySeq !== fetchSeq means a newer load has started).
            var mySeq = ++fetchSeq;
            var isPageChange = (typeof page === "number");
            // A reload of the SAME order (e.g. after the header was saved) while the panel
            // still holds unsaved lines: keep that work (merged in the success handler) and
            // reload the page the user is on, since page navigation is blocked while lines are
            // unsaved - so all of them are on the current page.
            var keepUnsaved = !isPageChange && !!parent && +parent.C_Order_ID === +recordID && hasPanelChanges();
            if (keepUnsaved) reqPage = linePage;
            // Tear down any open dialog FIRST. The framework calls fetchData to (re)load the
            // record - including after a save - and a still-open dialog's position:fixed
            // backdrop would otherwise be left orphaned over the page (morePopoverFor is
            // cleared below but the DOM node isn't), swallowing clicks/scroll ("scroll stops
            // working after save"). closeDialogs() removes #vasSo304More/#vasSo304Scan/#vasSo304Attr;
            // also reset the reusable AttributeControl's own state.
            closeDialogs();
            try { if (window.VIS && VIS.AttributeControl && VIS.AttributeControl.close) VIS.AttributeControl.close(); } catch (e) { }
            // NOTE: no showBusy() here. The framework already paints its own
            // vis-apanel-busy / vis_widgetloader over the tab while it loads a record;
            // adding ours (identical markup) stacked a SECOND spinner on line load. The
            // per-panel $busy is kept for our own dialog AJAX (lot/serno/attribute/delete)
            // that the framework does not cover.
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/GetPanelData",
                type: "GET", dataType: "json", data: { C_Order_ID: recordID, AD_Window_ID: $self.AD_Window_ID || 0, page: reqPage },
                success: function (raw) {
                    // Discard stale responses: a newer fetchData call has already started.
                    if (mySeq !== fetchSeq) { if (isPageChange) showBusy(false); return; }
                    var data = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    // The header snapshot the unsaved lines were priced against.
                    var prevParent = parent;
                    parent = data || null;
                    loadDeletedLines((parent && +parent.C_Order_ID) || 0);   // VAI154
                    linesTotal = (parent && parent.LinesTotal) || 0;
                    linePage = (parent && +parent.LinePage) || 0;
                    linePageSize = (parent && +parent.LinePageSize) || 20;
                    otherSub = (parent && +parent.OtherPagesSubtotal) || 0;
                    otherTax = (parent && +parent.OtherPagesTax) || 0;
                    otherTcs = (parent && +parent.OtherPagesTcs) || 0;
                    taxSummary = null;   // drop prior order's breakdown; refreshSummary below reloads it
                    uomList = (parent && parent.UomList) || [];
                    taxList = (parent && parent.TaxList) || [];
                    taxRateById = {};
                    for (var i = 0; i < taxList.length; i++) taxRateById[taxList[i].C_Tax_ID] = +taxList[i].Rate || 0;
                    // Cache the AD_Column meta (callout code + validation) once per load.
                    columnMeta = {};
                    columnNameByLc = {};
                    installedModulePrefixes = {};
                    var cols = (parent && parent.Columns) || [];
                    for (var c = 0; c < cols.length; c++) {
                        columnMeta[cols[c].ColumnName] = cols[c];
                        columnNameByLc[String(cols[c].ColumnName).toLowerCase()] = cols[c].ColumnName;
                        // Detect non-system module prefixes (e.g. "VA106_") from the column list.
                        // The server already filtered these via Env.IsModuleInstalled; recording
                        // which prefixes are present lets the JS skip module columns whose module
                        // is not installed, matching the server-side guard exactly.
                        var _pfxIdx = String(cols[c].ColumnName).indexOf("_");
                        if (_pfxIdx > 0) {
                            var _pfx = String(cols[c].ColumnName).substring(0, _pfxIdx + 1);
                            if (!SYSTEM_PREFIXES[_pfx.toUpperCase()]) installedModulePrefixes[_pfx] = true;
                        }
                    }
                    // A validated MLookup caches its list at first load; drop the cache on a
                    // new order so its val rule re-resolves against the new header context
                    // (e.g. a different C_BPartner_ID) instead of serving the prior order's list.
                    _mlookupCache = {};
                    // Same order reloaded after its header was saved with another price list (or
                    // Prices Include Tax setting): the saved lines were re-priced on the server and
                    // come back with this load; the lines still unsaved in the panel were priced
                    // against the old header.
                    var pricingChanged = !!prevParent && !!parent && +prevParent.C_Order_ID === +parent.C_Order_ID
                        && (+prevParent.M_PriceList_ID !== +parent.M_PriceList_ID || !!prevParent.IsTaxIncluded !== !!parent.IsTaxIncluded);
                    var currencyChanged = pricingChanged && +prevParent.C_Currency_ID !== +parent.C_Currency_ID;
                    var carriedLines = [];
                    if (keepUnsaved && parent && +parent.C_Order_ID === +recordID && hasPanelChanges()) {
                        // price list changed -> the price comes from the new list, not from the user's typed price
                        carriedLines = mergeReloadedLines(parent.Lines || [], pricingChanged);
                    } else {
                        lines = [];
                        if (parent && parent.Lines) for (var j = 0; j < parent.Lines.length; j++) lines.push(fromServerRow(parent.Lines[j]));
                    }
                    editing = null; morePopoverFor = null;
                    render();
                    if ($root && $root[0]) $root.scrollTop(0);
                    refreshSummary();
                    // Loaded while another user's document action holds the order: say why
                    // the lines are read-only (not again on a page change).
                    // VAS163 2026-12-03: same for an order waiting on an approver; skipped when
                    // render() has just announced the lock.
                    var sameOrderInApproval = !!prevParent && !!parent && +prevParent.C_Order_ID === +parent.C_Order_ID && !!prevParent.IsAwaitingApproval;
                    if (!isPageChange && !lockNoticeShown && parent
                        && (parent.IsProcessingByOther || (parent.IsAwaitingApproval && !sameOrderInApproval))) showLockNotice();
                    // re-price the unsaved panel lines against the new header
                    var finish = function () { flushLoadWaiters(true); };
                    if (pricingChanged && hasPanelChanges()) repriceUnsavedLines(currencyChanged, finish);
                    // server copy + the user's edits: recalculate the amounts at the server's price
                    else if (carriedLines.length) recalcLines(carriedLines, finish);
                    else finish();
                },
                error: function (err) {
                    console.log(err);
                    if (mySeq !== fetchSeq) return;   // a newer load answers the waiters
                    if (isPageChange) showBusy(false);
                    flushLoadWaiters(false);
                }
            });
        };

        /* Callbacks waiting for the next painted load (see fetchData's onLoaded). */
        var loadWaiters = [];
        function flushLoadWaiters(ok) {
            var w = loadWaiters; loadWaiters = [];
            for (var i = 0; i < w.length; i++) { try { w[i](ok); } catch (e) { if (window.console) console.log(e); } }
        }

        /* Recalculate amounts / tax of the given lines at their current price (PriceEntered
           callout keeps the price), one after the other; done() when all have settled. */
        function recalcLines(list, done) {
            function next(i) {
                if (i >= list.length) { if (done) done(); return; }
                var l = list[i];
                if (lines.indexOf(l) < 0) { next(i + 1); return; }
                runCallout(l, +l.values.M_Product_ID > 0 ? "PriceEntered" : "C_Tax_ID", function () { next(i + 1); });
            }
            next(0);
        }

        /* Re-price the panel's unsaved lines (new, or edited saved lines) after the header
           price list changed, through the same line callouts the grid uses, so the line
           context is the saved header (parent) again (as VAS_074):
             - product line: the UOM callout re-prices from the new price list - also when the
               user had typed a price (the price list wins after a price list change). When the
               product has no price on the new list:
                 same currency on both lists -> the line keeps its previous price;
                 other currency               -> the price stays 0;
               both reported with the lines concerned;
             - a release line priced from its blanket order line keeps that price (only its
               amounts are recalculated) - the blanket line, not the price list, prices it;
             - charge line: price kept, amounts / tax recalculated.
           done() runs when every line has settled. */
        function repriceUnsavedLines(currencyChanged, done) {
            var todo = lines.filter(function (l) {
                return (l.status === "new" || l.dirty) && (+l.values.M_Product_ID > 0 || +l.values.C_Charge_ID > 0);
            });
            var kept = [], zero = [];
            function lineLabel(l) {
                var no = +l.values.Line || 0;
                return (no > 0 ? no + " " : "") + "(" + (l.display.productName || "") + ")";
            }
            function next(i) {
                if (i >= todo.length) {
                    if (zero.length) showToast(lbl("VAS_304_PriceZeroNotOnList", "No price on the selected price list (other currency) - price set to 0 for:") + " " + zero.join(", "), "VAS_304_PriceZeroNotOnList");
                    if (kept.length) showToast(lbl("VAS_304_PriceKeptNotOnList", "No price on the selected price list - previous price kept for:") + " " + kept.join(", "), "VAS_304_PriceKeptNotOnList");
                    if (done) done();
                    return;
                }
                var l = todo[i];
                if (lines.indexOf(l) < 0) { next(i + 1); return; }   // removed meanwhile
                if (!(+l.values.M_Product_ID > 0)) { runCallout(l, "C_Tax_ID", function () { next(i + 1); }); return; }
                if (l._priceOverride && docIsReleaseOrder() && +lineVal(l, BLANKET_LINE_COL) > 0) {
                    runCallout(l, "PriceEntered", function () { next(i + 1); });
                    return;
                }
                l._priceOverride = false;   // the new price list decides the price
                var old = { PriceEntered: l.values.PriceEntered, PriceActual: l.values.PriceActual, PriceList: l.values.PriceList, PriceLimit: l.values.PriceLimit };
                runCallout(l, "C_UOM_ID", function () {
                    var v = l.values;
                    if (!(+v.PriceList) && !(+v.PriceEntered) && +old.PriceEntered) {
                        if (currencyChanged) {
                            // other currency: the old price means nothing in it - leave 0
                            zero.push(lineLabel(l));
                            next(i + 1);
                            return;
                        }
                        // same currency: keep the previous price
                        v.PriceEntered = old.PriceEntered; v.PriceActual = old.PriceActual;
                        v.PriceList = old.PriceList; v.PriceLimit = old.PriceLimit;
                        kept.push(lineLabel(l));
                        runCallout(l, "PriceEntered", function () { next(i + 1); });
                        return;
                    }
                    next(i + 1);
                });
            }
            next(0);
        }

        this.clear = function (isNewRecord) {
            // Bump fetchSeq so any in-flight GetPanelData response is discarded — the panel
            // is being cleared (e.g. user navigated away) and rendering stale data would
            // overwrite the blank state that clear() just set.
            fetchSeq++;
            // Also tear down any open dialog so a fixed backdrop isn't orphaned over the page.
            closeDialogs();
            try { if (window.VIS && VIS.AttributeControl && VIS.AttributeControl.close) VIS.AttributeControl.close(); } catch (e) { }
            deletedLines = []; showDeleted = false; deletedOrderId = 0; renderDeleted();   // VAI154
            parent = null; lines = [];
            if (isNewRecord) {
                // New unsaved record — show a blank panel (no message).
                if ($body)       $body.hide();
                if ($emptyState) $emptyState.hide();
            } else {
                if ($emptyState) $emptyState.text(lbl("VAS_107_NoOrder", "Select a record to add lines")).attr("data-msgkey", "VAS_107_NoOrder");
                // parent is already null here, so this reverts the heading to the neutral
                // wording — the panel must not keep naming the document it has let go of.
                updateDocTypeLabels();
                render();
            }
            flushLoadWaiters(false);   // the order they waited for is gone
        };

        function fromServerRow(r) {
            // Start from the full column bag (every C_OrderLine column) so the
            // line VO carries all columns the callout may read / write.
            var vals = {};
            // Canonicalize each DB-cased key (PostgreSQL lowercases, Oracle uppercases) to the
            // dictionary ColumnName so the line bag holds exactly ONE key per column. Without
            // this, an edit / callout writes a proper-cased key (e.g. "QtyOrdered") ALONGSIDE
            // the loaded DB-cased one ("qtyordered"), and BOTH are sent on save.
            if (r.Values) for (var k in r.Values) if (r.Values.hasOwnProperty(k)) {
                var canon = columnNameByLc[String(k).toLowerCase()] || k;
                vals[canon] = r.Values[k];
            }
            vals.C_OrderLine_ID = r.C_OrderLine_ID;
            vals.Line = r.Line;
            vals.M_Product_ID = r.M_Product_ID || 0;
            vals.C_Charge_ID = r.C_Charge_ID || 0;
            vals.M_AttributeSetInstance_ID = r.M_AttributeSetInstance_ID || 0;
            vals.QtyOrdered = r.QtyOrdered || 0;
            vals.QtyEntered = r.QtyEntered || 0;
            vals.C_UOM_ID = r.C_UOM_ID || 0;
            vals.PriceEntered = r.PriceEntered || 0;
            vals.C_Tax_ID = r.C_Tax_ID || 0;
            vals.Description = r.Description || "";
            if (vals.Discount == null) vals.Discount = 0;
            if (vals.Notes == null) vals.Notes = "";
            // An attribute caption belongs to a REAL instance only. A line with no
            // attributes holds instance 0, and the description that row carries on some
            // tenants (a dash) is not an attribute of this line - it must read blank.
            // Every screen since 23-Sep-2026 (the quotation's "_" caption).
            // hasAttributeSet is the PRODUCT's own flag (06-Oct-2026): a line saved without
            // an instance for a product that has an attribute set shows a plain "---" under
            // the product (as VAS_074 does), and clicking it opens the attribute picker.
            var attrName = !(vals.M_AttributeSetInstance_ID > 0) ? "" : (r.AttrName || "");
            // A saved RELEASE line keeps the blanket line's price (30-Sep-2026): held as a
            // price override, so a later quantity / description edit never re-prices it
            // from the price list - the framework refuses any price change on a release
            // ("Price Can't Change"), and the user had not changed one.
            var heldPrice = !!(parent && parent.IsReleaseDoc) && (+vals["C_OrderLine_Blanket_ID"] > 0);
            var line = {
                rowId: "r" + (++rowCounter), status: "saved", dirty: false, _priceOverride: heldPrice,
                _productType: r.ProductType || "",
                values: vals,
                display: {
                    productName: r.ProductName || "", chargeName: r.ChargeName || "",
                    uomName: r.UOMName || "", taxName: r.TaxName || "",
                    attrName: attrName, hasAttributeSet: r.M_Product_ID > 0 && !!r.HasAttributeSet
                }
            };
            // Pristine snapshot of the just-loaded/just-saved state, so the row Undo can
            // revert any later edits back to this. Refreshed every time a row is rebuilt
            // from the server (initial load + mergeSavedLines after a save).
            line._saved = snapshotLine(line);
            return line;
        }

        /* Does the panel hold work not yet saved - a new line or an edited saved line? */
        function hasPanelChanges() {
            for (var i = 0; i < lines.length; i++) if (lines[i].status === "new" || lines[i].dirty) return true;
            return false;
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
            if (!bag) return undefined;
            if (bag.hasOwnProperty(col)) return bag[col];
            var lc = col.toLowerCase();
            for (var k in bag) if (bag.hasOwnProperty(k) && k.toLowerCase() === lc) return bag[k];
            return undefined;
        }

        /* Was the saved line changed on the server since the panel loaded it? The row's Updated
           stamp decides when both copies carry it; otherwise every column of the server's fresh
           copy is compared with the line's load-time snapshot (_saved). (Updated stamp as in
           VAS163, 12-Nov-2026.) */
        function serverRowChanged(line, fresh) {
            var base = line._saved && line._saved.values;
            if (!base) return true;
            var ua = bagVal(base, "Updated"), ub = bagVal(fresh.values, "Updated");
            if (ua != null && ub != null) return !sameServerVal(ua, ub);
            for (var k in fresh.values) if (fresh.values.hasOwnProperty(k)) {
                if (!sameServerVal(fresh.values[k], base[k])) return true;
            }
            return false;
        }

        /* Columns the user types on the grid row. Amounts (net, tax, totals, list/limit price)
           are NOT carried - the line callout recalculates them from these. QtyOrdered is the
           entered quantity in the base unit, so it travels with QtyEntered. */
        var USER_INPUT_COLS = ["QtyEntered", "QtyOrdered", "PriceEntered", "C_UOM_ID", "C_Tax_ID", "M_AttributeSetInstance_ID", "Description", "Discount", "Notes"];

        /* Put the user's own edits of a saved line onto the server's newer copy of it. Only the
           values the user changed since the line was loaded are carried: the row inputs above
           (the price only when the user typed it - otherwise it follows the server, e.g. a
           re-price after a price list change) and every "..." field the user edited
           (_dynTouched). After a price list change (priceFromList) a typed price is NOT carried:
           the server's price from the new list stays. Returns the merged line (still unsaved), or
           null when there was no user edit to carry (the server copy is then used as it is). */
        function carryUserEdits(mine, fresh, priceFromList) {
            var base = (mine._saved && mine._saved.values) || {};
            var cols = USER_INPUT_COLS.slice();
            if (mine._dynTouched) for (var t in mine._dynTouched) if (mine._dynTouched.hasOwnProperty(t) && cols.indexOf(t) < 0) cols.push(t);
            var carried = 0;
            for (var i = 0; i < cols.length; i++) {
                var c = cols[i];
                if (c === "PriceEntered" && (!mine._priceOverride || priceFromList)) continue;
                var mv = lineVal(mine, c), bv = (base[c] !== undefined) ? base[c] : base[String(c).toLowerCase()];
                if (sameServerVal(mv, bv)) continue;
                setLineVal(fresh, c, mv);
                carried++;
            }
            if (!carried) return null;
            if (!sameServerVal(mine.values.C_UOM_ID, base.C_UOM_ID)) fresh.display.uomName = mine.display.uomName;
            if (!sameServerVal(mine.values.C_Tax_ID, base.C_Tax_ID)) fresh.display.taxName = mine.display.taxName;
            if (!sameServerVal(mine.values.M_AttributeSetInstance_ID, base.M_AttributeSetInstance_ID)) fresh.display.attrName = mine.display.attrName;
            if (mine._dynDisp) fresh._dynDisp = $.extend({}, fresh._dynDisp || {}, mine._dynDisp);
            fresh._priceOverride = priceFromList ? false : mine._priceOverride;
            fresh._dynTouched = mine._dynTouched;
            fresh._sel = mine._sel;
            fresh.rowId = mine.rowId;   // same row for the editor, selection and a pending save
            fresh.dirty = true;
            return fresh;
        }

        /* Rebuild the lines from a reload of the SAME order without losing panel work:
             - new (never-saved) lines are kept as they are;
             - an edited saved line keeps the panel's edit when the server copy is unchanged;
               when the server changed it (e.g. re-priced it after a price list change), the
               server copy is taken and the user's own edits are put back on top of it
               (carryUserEdits) - the line stays unsaved and its amounts are recalculated;
             - an edited line the server no longer has (deleted elsewhere) is dropped.
           Clean saved lines are refreshed from the server rows. priceFromList: the price list
           changed, so prices come from it (a typed price is not carried). Returns the merged lines
           that need their amounts recalculated. As VAS_074. */
        function mergeReloadedLines(serverRows, priceFromList) {
            var dirtyById = {}, seen = {}, carriedLines = [], removed = 0;
            lines.forEach(function (l) {
                var id = +l.values.C_OrderLine_ID || 0;
                if (id > 0 && (l.dirty || l._saving)) dirtyById[id] = l;
            });
            var newKeep = lines.filter(function (l) { return (+l.values.C_OrderLine_ID || 0) <= 0; });
            var merged = (serverRows || []).map(function (r) {
                var fresh = fromServerRow(r);
                var mine = dirtyById[r.C_OrderLine_ID];
                if (!mine) return fresh;
                seen[r.C_OrderLine_ID] = true;
                // a line whose own save is in flight stays as it is - its save answer refreshes it
                if (mine._saving || !serverRowChanged(mine, fresh)) return mine;
                var both = carryUserEdits(mine, fresh, priceFromList);
                if (!both) return fresh;
                carriedLines.push(both);
                return both;
            });
            // An edited line missing from the reloaded rows: on a document that fits one page it was
            // deleted on the server (dropped); off a multi-page document it cannot be told from
            // "moved to another page", so it is kept (as VAS163, 12-Nov-2026).
            var onePage = linePage === 0 && (linesTotal || 0) <= (linePageSize || 0), strays = [];
            for (var id in dirtyById) if (dirtyById.hasOwnProperty(id) && !seen[id]) {
                if (onePage) removed++; else strays.push(dirtyById[id]);
            }
            lines = newKeep.concat(merged, strays);
            if (carriedLines.length) {
                showToast(lbl("VAS_304_LinesChangedOnServerKept",
                    "Some edited lines were changed on the server - your changes were applied to the server version"), "VAS_304_LinesChangedOnServerKept");
            }
            if (removed) {
                showToast(lbl("VAS_304_LinesChangedOnServer",
                    "Some edited lines were changed or removed on the server - the server version is shown for them"), "VAS_304_LinesChangedOnServer");
            }
            return carriedLines;
        }

        /* Deep-clone the revertible parts of a line for the Undo snapshot. */
        function snapshotLine(line) {
            return {
                values: $.extend(true, {}, line.values),
                display: $.extend(true, {}, line.display),
                _productType: line._productType,
                _priceOverride: line._priceOverride
            };
        }

        /* Revert a dirty saved row to its last pristine (loaded/saved) snapshot. New
           (never-saved) rows have no snapshot - they are removed via Delete instead. */
        function undoLine(line) {
            if (!line || !line._saved) return;
            if (editing && editing.rowId === line.rowId) { editing = null; detachActiveEditor(); }
            commitMorePopover(); morePopoverFor = null;
            line.values = $.extend(true, {}, line._saved.values);
            line.display = $.extend(true, {}, line._saved.display);
            line._productType = line._saved._productType;
            line._priceOverride = line._saved._priceOverride;
            line.dirty = false;
            render();
        }

        /* The open cell editor is about to be thrown away by an undo. Its blur handler
           commits whatever the editor holds - and the browser can fire that blur while the
           re-render removes it, which wrote the stale typed value straight back over the
           revert (the line came back dirty, and the next Ctrl+Alt+Z found "nothing").
           Unhook it first, so removal commits nothing (25-Sep-2026, as VAS_249). */
        function detachActiveEditor() {
            var ae = document.activeElement;
            if (ae && $linesBody && $linesBody[0] && $linesBody[0].contains(ae)) $(ae).off("blur");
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

        /* Seed every C_OrderLine column (from the cached columnMeta) on a new
           line so the VO carries all columns; explicit defaults already set are
           preserved. */
        function seedAllColumns(v) {
            for (var col in columnMeta) {
                if (!columnMeta.hasOwnProperty(col)) continue;
                if (v[col] === undefined) v[col] = null;
            }
            if (parent) v.C_Order_ID = parent.C_Order_ID;
        }

        /* ---------- document kind ----------
           One panel serves the Sales Order, Purchase Order, Quotation, Blanket and
           Return windows, so nothing it prints may name any ONE of them. Every
           document-flavoured string is built from the header's own transaction-type
           flags — C_Order.IsSOTrx, IsSalesQuotation, IsBlanketTrx, IsReturnTrx — which
           is exactly what the framework itself branches on. The heading used to be the
           literal "Quotation Lines & Summary" (and the section's aria-label the literal
           "Invoice Lines and Summary"), so a purchase order announced itself as a
           quotation to every reader and as an invoice to a screen reader.

           A QUOTATION names itself; every other kind reads simply as "Order". Sales and
           purchase orders are deliberately NOT distinguished in the heading: the window
           the user is already looking at says which one it is, so repeating it inside
           the panel adds nothing — both read "Order Lines & Summary". Blanket and
           return documents follow the same rule; the flags are still carried on the
           header (and exposed as logic tokens) so a field's DisplayLogic can branch on
           them even though the heading does not. */
        function docKind() {
            return docIsQuotation()
                ? { key: "VAS_107_DocQuotation", def: "Quotation" }
                : { key: "VAS_107_DocOrder",     def: "Order" };
        }

        /* The document's own name, for use inside a sentence. Falls back to the neutral
           "Order" until the header has loaded — buildShell runs before fetchData
           returns, and updateDocTypeLabels() rewrites everything once it has. */
        function docNoun() {
            if (!parent) return lbl("VAS_107_DocOrder", "Order");
            var k = docKind();
            return lbl(k.key, k.def);
        }

        /* Substitutes the document name into a message that carries a {0} placeholder.
           A site that has customised the AD_Message without the placeholder simply keeps
           its own wording — the replace is then a no-op rather than an error. */
        function docMsg(key, def) {
            return String(lbl(key, def)).replace(/\{0\}/g, docNoun());
        }

        /* The key(s) behind docMsg(key, def): the document name's own key joins when the text takes it. */
        function docMsgKeys(key, def) {
            var noun = String(lbl(key, def)).indexOf("{0}") >= 0 ? (parent ? docKind().key : "VAS_107_DocOrder") : null;
            return msgKeys(key, noun);
        }
        function docTitleKeys() {
            return docIsQuotation()
                ? docMsgKeys("VAS_107_QuotationLinesSummary", "Quotation Lines & Summary")
                : docMsgKeys("VAS_107_LinesSummaryFor", "{0} Lines & Summary");
        }

        /* The panel heading and the section's accessible name, e.g. "Purchase Order
           Lines & Summary". Both come from ONE message so a translation can put the
           document name wherever its language needs it.

           A QUOTATION reads from its OWN message key rather than from the generic
           "{0} Lines & Summary" wording, so a site can word the quotation heading
           independently of the order heading (several languages do not simply swap the
           noun). Both keys still run through docMsg, so a customised message that keeps
           the {0} placeholder continues to get the document noun substituted. */
        function docTitle() {
            return docIsQuotation()
                ? docMsg("VAS_107_QuotationLinesSummary", "Quotation Lines & Summary")
                : docMsg("VAS_107_LinesSummaryFor", "{0} Lines & Summary");
        }

        /* Re-label everything that names the document. buildShell() builds the header
           before the order data arrives (same reason updatePriceHeader exists), so
           render() calls this once parent is known, and clear() calls it to go back to
           the neutral wording. */
        function updateDocTypeLabels() {
            if (!$body) return;
            var title = docTitle();
            var keys = docTitleKeys();
            $body.find(".vas-so304-panel__title").text(title).attr("data-msgkey", keys);
            $body.find(".vas-so304-panel").attr({ "aria-label": title, "data-msgkey": keys });
            // The empty state is deliberately NOT document-flavoured: render() shows it
            // precisely when there is no record selected, so there is no kind to name.
        }

        /* ---------- shell ---------- */
        function buildShell() {
            $body.empty();
            var $panel = $('<section class="vas-so304-panel"' + msgKeyAttr(docTitleKeys()) + ' aria-label="' + esc(docTitle()) + '"></section>');

            var $header = $('<header class="vas-so304-panel__header"></header>');
            var $title = $('<div class="vas-so304-panel__titlewrap"><h2 class="vas-so304-panel__title"' + msgKeyAttr(docTitleKeys()) + '>' + esc(docTitle()) + '</h2></div>');
            // VAI154: history icon, only there when the order has deleted lines
            $deletedBtn = $('<button type="button" class="vas-so304-delbtn vas-so304-is-hidden" data-action="toggle-deleted">' +
                '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></svg></button>');
            $title.append($deletedBtn);
            $header.append($title);

            var $actions = $('<div class="vas-so304-panel__actions"></div>');
            // Scan hidden for now (handler/markup kept so it can be re-enabled by
            // dropping the vas-so304-is-hidden class).
            var $scanBtn = $('<button type="button" class="vas-so304-btn vas-so304-btn--outline vas-so304-is-hidden" data-action="open-scan" data-msgkey="VAS_107_Scan">' + icon("scan-line", "▭") +
                '<span data-msgkey="VAS_107_Scan">' + esc(lbl("VAS_107_Scan", "Scan")) + "</span></button>");
            $addBtn = $('<button type="button" class="vas-so304-btn vas-so304-btn--outline" data-action="add-line" data-msgkey="VAS_107_AddLine" title="' + esc(lbl("VAS_107_AddLine", "Add line")) + ' (Ctrl+Alt+N)">' + icon("plus", "+") +
                '<span data-msgkey="VAS_107_AddLine">' + esc(lbl("VAS_107_AddLine", "Add line")) + "</span></button>");
            $saveBtn = $('<button type="button" class="vas-so304-btn vas-so304-btn--primary vas-so304-is-disabled" data-action="save-rows" data-msgkey="VAS_107_SaveRow" title="' + esc(lbl("VAS_107_SaveRow", "Save row")) + ' (Ctrl+Alt+S)"></button>');
            $deleteBtn = $('<button type="button" class="vas-so304-btn vas-so304-btn--danger vas-so304-is-disabled" data-action="delete-selected" data-msgkey="VAS_107_DeleteRecord" title="' + esc(lbl("VAS_107_DeleteRecord", "Delete record")) + ' (Ctrl+Alt+D)" disabled>' +
                icon("trash", "🗑") + '<span data-msgkey="VAS_107_DeleteRecord">' + esc(lbl("VAS_107_DeleteRecord", "Delete record")) + ' <span class="vas-so304-sel-count"></span></span></button>');
            $refreshBtn = $('<button type="button" class="vas-so304-btn vas-so304-btn--outline" data-action="refresh" data-msgkey="VAS_107_Refresh" title="' + esc(lbl("VAS_107_Refresh", "Refresh")) + ' (Ctrl+Alt+Q)">' +
                icon("refresh-cw", "↺") + '<span data-msgkey="VAS_107_Refresh">' + esc(lbl("VAS_107_Refresh", "Refresh")) + "</span></button>");
            $actions.append($scanBtn, $addBtn, $saveBtn, $deleteBtn, $refreshBtn);
            $header.append($actions);
            $panel.append($header);

            var $table = $('<div class="vas-so304-table" role="table"></div>');
            $table.append(buildHeadRow());
            $deletedBody = $('<div class="vas-so304-tbody vas-so304-tbody--deleted"></div>');   // VAI154: above the lines
            $table.append($deletedBody);
            $linesBody = $('<div class="vas-so304-tbody"></div>');
            $table.append($linesBody);
            $totalsRow = $('<div class="vas-so304-totals-block"></div>');
            $table.append($totalsRow);
            $panel.append($table);
            // Server-side line pager (20/page): "X-Y of N" + prev/next.
            $pager = $('<div class="vas-so304-linepager" style="display:none;"></div>');
            $pager.on("click", "[data-act=lp-prev]", function () { gotoLinePage(linePage - 1); });
            $pager.on("click", "[data-act=lp-next]", function () { gotoLinePage(linePage + 1); });
            $panel.append($pager);
            $body.append($panel);

            $header.on("click", "[data-action=open-scan]", openScanDialog);
            $header.on("click", "[data-action=add-line]", function () { addLine(); });
            $header.on("click", "[data-action=toggle-deleted]", function () { showDeleted = !showDeleted; renderDeleted(); });   // VAI154
            $header.on("click", "[data-action=refresh]", function () { refreshPanel(); });
            // Save on mousedown (not click): mousedown fires BEFORE the focused cell
            // editor blurs, so we can flush that pending edit ourselves and the action
            // never gets lost to a blur/commit re-render happening between mousedown and
            // mouseup. preventDefault keeps focus from being stolen first.
            $saveBtn.on("mousedown", function (e) { e.preventDefault(); flushAndSave(); });
            // Keyboard activation (Enter / Space) fires click with detail 0 and no
            // mousedown - handle that here so the button stays accessible, without
            // double-firing on a real mouse click (detail >= 1, already handled above).
            $saveBtn.on("click", function (e) { if (e.detail === 0) { flushAndSave(); } });
            $deleteBtn.on("click", function () { deleteSelected(); });   // never pass the click event as headerReady
        }

        function buildHeadRow() {
            var $row = $('<div class="vas-so304-row vas-so304-row--head" role="row"></div>');
            $selectAll = $('<input type="checkbox" data-msgkey="VAS_107_SelectAll" aria-label="' + esc(lbl("VAS_107_SelectAll", "Select all lines")) + '" />');
            $row.append($('<div class="vas-so304-cell vas-so304-cell--check" role="columnheader"></div>').append($selectAll));
            $selectAll.on("change", function () {
                if (selectedCount() === lines.length) clearSelection();
                else for (var i = 0; i < lines.length; i++) lines[i]._sel = true;
                render();
            });
            // VAS163 2026-12-15: no line-number column (Sales Order and Sales Quotation).
            $row.append('<div class="vas-so304-cell" role="columnheader" data-cols="M_Product_ID,C_Charge_ID" data-msg="VAS_107_ProductCharge"' + msgKeyAttr(headKey("M_Product_ID,C_Charge_ID", "VAS_107_ProductCharge")) + '>' + esc(headName("M_Product_ID,C_Charge_ID", "VAS_107_ProductCharge")) + "</div>");
            $row.append('<div class="vas-so304-cell" role="columnheader" data-cols="Description" data-msg="VAS_107_Description"' + msgKeyAttr(headKey("Description", "VAS_107_Description")) + '>' + esc(headName("Description", "VAS_107_Description")) + "</div>");
            $row.append('<div class="vas-so304-cell vas-so304-cell--right" role="columnheader" data-cols="QtyEntered,C_UOM_ID" data-msg="VAS_107_QtyUom"' + msgKeyAttr(headKey("QtyEntered,C_UOM_ID", "VAS_107_QtyUom")) + '>' + esc(headName("QtyEntered,C_UOM_ID", "VAS_107_QtyUom")) + "</div>");
            $row.append('<div class="vas-so304-cell vas-so304-cell--right vas-so304-hdr-price" role="columnheader"' + msgKeyAttr(headKey("PriceEntered", "VAS_107_Price")) + '>' + priceHeaderHtml() + "</div>");
            // Tax is right-aligned like the three figure columns around it. Left-aligned, its
            // heading sat one 0.75em gap from the RIGHT edge of the right-aligned Price
            // heading, so "Price" and "Tax" collided into what read as a single "Price Tax"
            // label. Right-aligning it puts a whole (empty) track between the two words and
            // makes Quantity / Price / Tax / Taxable Amount one tidy right-hand cluster.
            $row.append('<div class="vas-so304-cell vas-so304-cell--right" role="columnheader" data-cols="C_Tax_ID" data-msg="VAS_107_Tax"' + msgKeyAttr(headKey("C_Tax_ID", "VAS_107_Tax")) + '>' + esc(headName("C_Tax_ID", "VAS_107_Tax")) + "</div>");
            $row.append('<div class="vas-so304-cell vas-so304-cell--right" role="columnheader" data-cols="TaxableAmt" data-msg="VAS_107_TaxableAmt"' + msgKeyAttr(headKey("TaxableAmt", "VAS_107_TaxableAmt")) + '>' + esc(headName("TaxableAmt", "VAS_107_TaxableAmt")) + "</div>");
            $row.append('<div class="vas-so304-cell vas-so304-cell--more" role="columnheader" data-msgkey="VAS_107_More" aria-label="' + esc(lbl("VAS_107_More", "More")) + '"></div>');
            return $row;
        }

        /* Price header markup: "Price" with a smaller "(Incl. Tax)" second line when the
           price list is tax-inclusive. Returns already-escaped (safe) HTML. */
        function priceHeaderHtml() {
            var main = esc(headName("PriceEntered", "VAS_107_Price"));
            if (parent && parent.IsTaxIncluded)
                main += '<span class="vas-so304-hdr-price-sub" data-msgkey="VAS_107_InclTax">' + esc(lbl("VAS_107_InclTax", "(Incl. Tax)")) + "</span>";
            return main;
        }

        /* Re-render the (once-built) Price header cell for the current parent tax mode.
           Called from render() so the header tracks the order/price-list data that loads
           AFTER buildHeadRow ran. */
        // VAI154: a column heading is the AD_Field name (user's language) of its columns; the message only until the metadata is loaded
        function headName(cols, key) {
            var names = [], list = cols.split(",");
            for (var i = 0; i < list.length; i++) { var m = columnMeta[list[i]]; if (m && m.Name) names.push(m.Name); }
            return names.length ? names.join(" / ") : (key ? lbl(key) : "");
        }

        /* The message key headName() falls back to, or null while the dictionary names the heading. */
        function headKey(cols, key) {
            var list = cols.split(",");
            for (var i = 0; i < list.length; i++) { var m = columnMeta[list[i]]; if (m && m.Name) return null; }
            return key || null;
        }

        function updatePriceHeader() {
            if ($body) $body.find("[data-cols]").each(function () { var h = $(this); h.text(headName(h.attr("data-cols"), h.attr("data-msg"))).attr("data-msgkey", headKey(h.attr("data-cols"), h.attr("data-msg"))); });
            if ($body) $body.find(".vas-so304-hdr-price").html(priceHeaderHtml()).attr("data-msgkey", headKey("PriceEntered", "VAS_107_Price"));
        }

        /* ---------- render ---------- */
        function render() {
            // The catalog dropdown lives on <body> (see positionCatalog); it must not
            // outlive the primary cell that opened it.
            if (!(editing && (editing.field === "product" || editing.field === "charge"))) closeCatalog();
            if (!parent || !parent.C_Order_ID) { lastLockState = null; $body.hide(); $emptyState.show(); return; }
            $emptyState.hide(); $body.show();
            // Read-only order (completed/void/reversed/closed): mark the panel so disabled controls (checkbox, "...")
            // show a not-allowed cursor via their (enabled) parent cell - a disabled
            // control ignores its own `cursor` in Chromium, so the cell shows it instead.
            var locked = !panelEditable();
            // VAS163 2026-12-03: the same order just went from editable to locked (Complete,
            // sent for approval, ...) - tell the user, whichever path repainted (tab status
            // event or a reload of the same order).
            var lockOrderId = +parent.C_Order_ID || 0;
            lockNoticeShown = locked && lastLockState === false && lastLockOrderId === lockOrderId;
            lastLockOrderId = lockOrderId;
            lastLockState = locked;   // what this paint reflects - see onTabDataStatus
            if (lockNoticeShown) showLockNotice();
            $body.toggleClass("vas-so304-locked", locked);
            // The keep-every-column layout is the stylesheet's only layout now (quotations
            // included since 18-Sep-2026 - opening the right panel narrowed the grid past
            // the step that dropped Description and Tax), so no root class is needed. Any
            // earlier paint's flag is cleared so the stylesheet never sees a stale one.
            $root.removeClass("vas-so304-doc-purchase");
            // The head row was built before the order data arrived, so refresh the Price
            // header now that parent.IsTaxIncluded (price-list tax mode) is known...
            updatePriceHeader();
            // ...and for the same reason the heading, which names the document kind and
            // could not know it at build time.
            updateDocTypeLabels();

            $linesBody.empty();
            if (!lines.length) {
                $linesBody.append('<div class="vas-so304-emptyrow" data-msgkey="VAS_107_NoLines">' + esc(lbl("VAS_107_NoLines", "No lines yet - use Add line")) + "</div>");
            } else {
                for (var i = 0; i < lines.length; i++) $linesBody.append(renderRow(lines[i]));
            }
            renderTotals();
            renderHeaderButtons();
            renderPager();
            renderDeleted();   // VAI154
        }

        /* VAI154: reads the deleted lines of the order (line history) and shows the history icon when there are any. */
        function loadDeletedLines(orderId) {
            if (orderId !== deletedOrderId) { deletedOrderId = orderId; deletedLines = []; showDeleted = false; renderDeleted(); }
            if (!orderId) return;
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/GetDeletedLines",
                type: "GET", dataType: "json", data: { C_Order_ID: orderId },
                success: function (raw) {
                    if (orderId !== deletedOrderId) return;   // another order is shown by now
                    var res = (typeof raw === "string" && raw) ? jQuery.parseJSON(raw) : raw;
                    deletedLines = $.isArray(res) ? res : [];
                    if (!deletedLines.length) showDeleted = false;
                    renderDeleted();
                },
                error: function (err) { console.log(err); }
            });
        }

        /* VAI154: the history icon and, when it is open, the deleted lines in the columns of the line table (view only). */
        function renderDeleted() {
            if (!$deletedBtn || !$deletedBody) return;
            var title = lbl("Deleted") + " (" + deletedLines.length + ")";
            $deletedBtn.toggleClass("vas-so304-is-hidden", !deletedLines.length).toggleClass("is-open", showDeleted)
                .attr({ title: title, "aria-label": title, "aria-pressed": showDeleted ? "true" : "false", "data-msgkey": "Deleted" });
            $deletedBody.empty();
            if (!showDeleted) return;
            var culture = window.navigator.language;
            function money(n) { return VAS.formatAmountByBrowser(+n || 0, (parent && parent.CurISO) || "", precision(), { symbol: (parent && parent.CurSymbol) || "" }); }
            function quantity(n, p) { return (+n || 0).toLocaleString(culture, { minimumFractionDigits: p, maximumFractionDigits: p }); }
            function changed(v) {
                var dt = new Date(String(v || "").replace(" ", "T"));
                return isNaN(dt.getTime()) ? "" : dt.toLocaleString(culture, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
            }
            function cell(html, right) { return '<div class="vas-so304-cell' + (right ? ' vas-so304-cell--right' : '') + '" role="cell">' + html + '</div>'; }
            function text(v) { return '<span class="vas-so304-deltext" title="' + esc(v) + '">' + esc(v) + '</span>'; }
            for (var i = 0; i < deletedLines.length; i++) {
                var d = deletedLines[i];
                var name = (d.ProductValue ? d.ProductValue + " · " : "") + (d.Name || "");
                $deletedBody.append('<div class="vas-so304-row vas-so304-row--deleted" role="row">' +
                    cell("") +
                    cell(text(name) + '<span class="vas-so304-deltag" data-msgkey="Deleted">' + esc(lbl("Deleted")) + '</span>' +
                        '<span class="vas-so304-deldate" data-msgkey="Updated">' + esc(lbl("Updated") + ": " + changed(d.ChangedOn)) + '</span>') +
                    cell(text(d.Description || "")) +
                    cell(text(quantity(d.QtyEntered, d.UOMPrecision) + " " + (d.UOMName || "")), true) +
                    cell(text(money(d.Price)), true) +
                    cell(text(d.TaxName || ""), true) +
                    cell(text(money(d.LineNetAmt)), true) +
                    cell("") +
                    '</div>');
            }
        }

        /* Server-side line pager: "Showing X-Y of N" on the left, "‹ P of Q ›" on the
           right. Shown whenever the order has saved lines (even a single page). */
        function renderPager() {
            if (!$pager) return;
            var total = linesTotal || 0, size = linePageSize || 20;
            if (!total) { $pager.hide().empty(); return; }
            var pageCount = Math.max(1, Math.ceil(total / size));
            var start = linePage * size + 1;
            var end = Math.min(total, (linePage + 1) * size);
            var showing = lbl("VAS_107_Showing", "Showing") + " " + start + "–" + end + " " + lbl("VAS_107_Of", "of") + " " + total;
            var pageInfo = (linePage + 1) + " " + lbl("VAS_107_Of", "of") + " " + pageCount;
            $pager.html(
                '<span class="vas-so304-linepager__showing" data-msgkey="VAS_107_Showing, VAS_107_Of">' + esc(showing) + "</span>" +
                '<div class="vas-so304-linepager__nav">' +
                '<button type="button" class="vas-so304-attr-pagebtn" data-act="lp-prev"' + (linePage <= 0 ? " disabled" : "") +
                ' data-msgkey="VAS_107_Prev" aria-label="' + esc(lbl("VAS_107_Prev", "Previous")) + '">' + icon("chevron-left", "‹") + "</button>" +
                '<span class="vas-so304-linepager__info" data-msgkey="VAS_107_Of">' + esc(pageInfo) + "</span>" +
                '<button type="button" class="vas-so304-attr-pagebtn" data-act="lp-next"' + (linePage >= pageCount - 1 ? " disabled" : "") +
                ' data-msgkey="VAS_107_Next" aria-label="' + esc(lbl("VAS_107_Next", "Next")) + '">' + icon("chevron-right", "›") + "</button>" +
                "</div>"
            ).show();
        }

        /* Sync the pager state from a save/delete response (which returns the refreshed page). */
        function applyLinePaging(res) {
            if (!res) return;
            if (typeof res.LinesTotal === "number") linesTotal = res.LinesTotal;
            if (typeof res.LinePage === "number") linePage = res.LinePage;
            if (res.LinePageSize) linePageSize = +res.LinePageSize || linePageSize;
            if (typeof res.OtherPagesSubtotal === "number") otherSub = res.OtherPagesSubtotal;
            if (typeof res.OtherPagesTax === "number") otherTax = res.OtherPagesTax;
            if (typeof res.OtherPagesTcs === "number") otherTcs = res.OtherPagesTcs;
        }

        /* Load another page of saved lines. Guards unsaved work so a page change never
           silently discards a new/edited row. */
        function gotoLinePage(p) {
            if (!parent || !parent.C_Order_ID) return;
            var pageCount = Math.max(1, Math.ceil((linesTotal || 0) / (linePageSize || 20)));
            if (p < 0) p = 0; if (p > pageCount - 1) p = pageCount - 1;
            if (p === linePage) return;
            if (unsavedLines().length) { showToast(lbl("VAS_107_SavePageFirst", "Save or discard your changes before changing page"), "VAS_107_SavePageFirst"); return; }
            $self.fetchData(parent.C_Order_ID, p);
        }

        function renderTotals() {
            $totalsRow.empty();
            // VAS163 2026-12-15: a voided order (or quotation) is worth nothing. Voiding zeroes the
            // line amounts and the header totals, but its C_OrderTax rows keep their TaxAmt, so
            // the breakdown below showed the old tax (and a Grand Total of that tax) on a voided
            // document. Sub Total, Tax and Grand Total are shown as 0 instead.
            if (docStatusNow() === "VO") {
                var fmtV = function (n) { return VAS.formatAmountByBrowser(+n || 0, (parent && parent.CurISO) || "", precision(), { symbol: (parent && parent.CurSymbol) || "" }); };
                $totalsRow.append(totalsRow(lbl("VAS_107_Subtotal", "Sub Total") + ":", fmtV(0), false, "VAS_107_Subtotal"));
                $totalsRow.append(totalsRow(lbl("VAS_107_Tax", "Tax") + ":", fmtV(0), false, "VAS_107_Tax"));
                $totalsRow.append(totalsRow(lbl("VAS_107_Total", "Grand Total") + ":", fmtV(0), true, "VAS_107_Total"));
                return;
            }
            // Primary path: server-computed breakdown from C_OrderTax covers ALL saved lines
            // across all pages. refreshSummary() populates taxSummary after each load/save/delete.
            if (taxSummary && taxSummary.length) {
                var h = taxSummary[0];
                var prec = (h.StdPrecision != null && h.StdPrecision >= 0) ? h.StdPrecision : precision();
                // VAI154: the shared VAS formatter places the sign as the browser culture does
                function fmtP(n) { return VAS.formatAmountByBrowser(+n || 0, h.CurISO || (parent && parent.CurISO) || "", prec, { symbol: h.CurSymbol || "" }); }
                $totalsRow.append(totalsRow(lbl("VAS_107_Subtotal", "Sub Total") + ":", fmtP(h.TotalLines), false, "VAS_107_Subtotal"));
                var taxTotal = 0;
                for (var i = 0; i < taxSummary.length; i++) {
                    taxTotal += +taxSummary[i].TaxAmt || 0;
                    if (!taxSummary[i].TaxName) continue;
                    // TaxAmt from C_OrderTax is the base tax only (surcharge is separate).
                    $totalsRow.append(totalsRow(esc(taxSummary[i].TaxName) + ":", fmtP(taxSummary[i].TaxAmt), false));
                }
                // VAS163 2026-11-12: no separate "Surcharge" row. A surcharge tax (C_Tax.Surcharge_Tax_ID)
                // already has its own C_OrderTax row listed above under its tax name (e.g. "Tax 2%"), so
                // h.TotalSurcharge (the same money summed off C_OrderLine.SurchargeAmt) showed it twice.
                // if (+h.TotalSurcharge) $totalsRow.append(totalsRow(lbl("VAS_107_Surcharge", "Surcharge") + ":", fmtP(h.TotalSurcharge), false));
                if (+h.TCSAmount) $totalsRow.append(totalsRow(lbl("VA106_TaxCollectedAtSource", "TCS") + ":", fmtP(h.TCSAmount), false, "VA106_TaxCollectedAtSource"));
                // Grand Total = the rows above it, NOT C_Order.GrandTotal (18-Sep-2026).
                // The framework's two halves read two different Prices-Include-Tax
                // flags: MOrderLine / MOrderTax judge the line amounts, TaxAmt and
                // C_OrderTax by M_PriceList.IsTaxIncluded, while MOrder.CalculateTaxTotal
                // decides whether GrandTotal is TotalLines or TotalLines + tax by
                // C_Order.IsTaxIncluded - a copy taken when the price list was
                // assigned. A price list whose flag was switched afterwards leaves that
                // copy stale, and the header then holds gross + extracted tax (2,630.33
                // on a 2,500.00 tax-inclusive line) under rows that add up to 2,500.00.
                // The panel's rows follow the price list, as the lines were written, so
                // the total is their sum: tax-inclusive net + tax = the gross entered,
                // tax-exclusive net + tax = net plus tax - the same figure the framework
                // stores whenever its two flags agree. The tax added is EVERY C_OrderTax
                // row (MOrder sums exactly those; a surcharge tax has its own row there,
                // so TotalSurcharge - the same money read off the lines - is not added
                // again).
                var grand = (+h.TotalLines || 0) + taxTotal + (+h.TCSAmount || 0);
                $totalsRow.append(totalsRow(lbl("VAS_107_Total", "Grand Total") + ":", fmtP(grand), true, "VAS_107_Total"));
                return;
            }
            // Fallback: C_OrderTax server breakdown not yet available (new/unsaved order, or
            // the async refreshSummary call is still in-flight). Use otherSub/otherTax (other
            // pages from the server) + live current-page sum so the totals row is always
            // populated during editing — matching the VAS_074 pattern.
            //
            // Per-name tax breakdown is intentionally NOT shown here: taxByName would only
            // cover the current page's lines, so CGST/SGST amounts would change as the user
            // navigates pages even though the order total is fixed. Instead, show a single
            // combined "Tax" row (correct cross-page total) and wait for the primary path
            // (taxSummary from C_OrderTax) which gives the correct per-name breakdown.
            var sub = otherSub, tax = otherTax, tcs = otherTcs;
            for (var i = 0; i < lines.length; i++) {
                sub += lineTaxBaseSaved(lines[i]);
                tax += lineTaxSaved(lines[i]) + lineSurcharge(lines[i]);
                tcs += lineTcs(lines[i]);
            }
            function fmt(n) { return VAS.formatAmountByBrowser(+n || 0, (parent && parent.CurISO) || "", precision(), { symbol: (parent && parent.CurSymbol) || "" }); }   // VAI154
            $totalsRow.append(totalsRow(lbl("VAS_107_Subtotal", "Sub Total") + ":", fmt(sub), false, "VAS_107_Subtotal"));
            $totalsRow.append(totalsRow(lbl("VAS_107_Tax", "Tax") + ":", fmt(tax), false, "VAS_107_Tax"));
            if (tcs) $totalsRow.append(totalsRow(lbl("VA106_TaxCollectedAtSource", "TCS") + ":", fmt(tcs), false, "VA106_TaxCollectedAtSource"));
            $totalsRow.append(totalsRow(lbl("VAS_107_Total", "Grand Total") + ":", fmt(sub + tax + tcs), true, "VAS_107_Total"));
        }
        /* Per-line TCS amount (VA106_TCSAmount) - 0 when the module isn't installed or
           the column isn't set; read case-insensitively (PG lowercases the key). */
        function lineTcs(line) { return +lineVal(line, "VA106_TCSAmount") || 0; }
        function totalsRow(label, value, grand, key) {
            return '<div class="vas-so304-totals-row' + (grand ? " vas-so304-totals-row--grand" : "") + '">' +
                '<span class="vas-so304-totals-row__label"' + msgKeyAttr(key) + '>' + label + '</span>' +
                '<span class="vas-so304-totals-row__value">' + esc(value) + '</span></div>';
        }
        /* Fetches the per-tax breakdown for the whole order from C_OrderTax (all pages,
           all saved lines). Stores the result in taxSummary and re-renders the totals row.
           Called on panel load, after save, and after delete — mirroring VAS_074's pattern. */
        function refreshSummary() {
            var id = parent && parent.C_Order_ID;
            if (!(id > 0)) { taxSummary = null; renderTotals(); return; }
            try {
                // Use $.ajax (not getJSONData) to match VAS_304's established double-JSON
                // parse pattern: the controller returns Json(JsonConvert.SerializeObject(list)),
                // so jQuery parses the outer wrapper to a string, then JSON.parse gives the array.
                $.ajax({
                    url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/GetTaxBreakdown",
                    type: "GET", dataType: "json",
                    data: { C_Order_ID: id },
                    success: function (raw) {
                        var parsed = (typeof raw === "string") ? JSON.parse(raw) : raw;
                        // C_OrderTax rows can survive line deletion with all-zero amounts (stale
                        // framework data). Treat the summary as empty when every row has a zero
                        // GrandTotal and zero TaxAmt so the clean fallback (Sub Total / Tax /
                        // Grand Total: 0.00) is shown instead of stale tax names at $0.000.
                        var hasAmounts = parsed && parsed.length &&
                            parsed.some(function (r) { return (r.GrandTotal || 0) > 0 || (r.TaxAmt || 0) > 0; });
                        taxSummary = hasAmounts ? parsed : null;
                        renderTotals();
                    },
                    error: function () { taxSummary = null; renderTotals(); }
                });
            } catch (e) { if (window.console) console.log(e); taxSummary = null; renderTotals(); }
        }

        /* Re-reads the C_Order header record from the DB so the VIS framework status bar
           (TotalLines / GrandTotal) reflects the amounts MOrderLine.Save() just wrote.
           curTab.dataRefresh() is the mTab-level wrapper: it resolves currentRow, calls
           gridTable.dataRefresh(rowIndex) to fetch the fresh row, then calls
           setCurrentRow(n, true) which fires fireDataStatusChanged and updates the status
           bar. Calling gridTable.dataRefresh() directly (without a row index) skips the
           status event entirely and leaves the bar stale. */
        function refreshHeaderRecord() {
            if ($self.curTab && typeof $self.curTab.dataRefresh === "function") {
                $self.curTab.dataRefresh();
            }
        }

        /* Doc statuses that end the order's editable life - the same set the server uses
           for IsEditable (DocStatus NOT IN (CO, CL, VO, RE)). */
        var LOCKED_DOC_STATUS = { CO: 1, CL: 1, VO: 1, RE: 1 };

        /* Whether the order the panel is showing is locked RIGHT NOW, read off the hosting
           GridTab: true / false, or null when the tab cannot say.

           parent.IsEditable is only a SNAPSHOT, taken when the panel last fetched.
           Completing (or closing / voiding / reversing) the order from the tab's own
           toolbar changes DocStatus WITHOUT the panel reloading, so the snapshot still
           said "editable" and Add line / Save row / Delete record stayed live on a
           completed order until the record was re-selected. The GridTab knows the new
           status immediately, so it is asked first - in BOTH directions, so a re-activated
           order unlocks just as promptly - and only when the tab is sitting on the very
           record the panel is showing. Mirrors VAS_074. */
        function liveDocLocked() {
            var t = $self.curTab;
            if (!t) return null;
            try {
                // Bail only on a DEFINITE mismatch - an id the tab can't supply (0 /
                // undefined) is not evidence that it is pointing somewhere else.
                var tabId = (typeof t.getRecord_ID === "function") ? (+t.getRecord_ID() || 0) : 0;
                var panelId = +(parent && parent.C_Order_ID) || 0;
                if (tabId > 0 && panelId > 0 && tabId !== panelId) return null;
                // Processed is conclusive on its own, whatever DocStatus reads.
                if (typeof t.getIsProcessed === "function" && t.getIsProcessed()) return true;
                if (typeof t.getValueAsString !== "function") return null;
                var st = $.trim(t.getValueAsString("DocStatus") || "");
                if (!st) return null;   // tab has no answer - fall back to the snapshot
                return !!LOCKED_DOC_STATUS[st.toUpperCase()];
            } catch (e) { if (window.console) console.log(e); return null; }
        }

        /* The panel is editable only while the order can still take line changes -
           server-computed IsEditable = !Processed && DocStatus NOT IN (CO, CL, VO, RE),
           overridden by the tab's live status when it has one (see liveDocLocked).
           When false the whole panel is read-only: no Add / Save / Delete and no cell edit. */
        function panelEditable() {
            if (!parent) return false;
            // Another user's document action holds the order (C_Order.Processing = 'Y',
            // 26-Oct-2026): read-only until it finishes, whatever DocStatus still reads.
            if (parent.IsProcessingByOther) return false;
            // VAS163 2026-12-03: sent for approval (the server's IsAwaitingApproval, refreshed
            // by checkProcessingLock) - read-only until the approver acts, whatever DocStatus reads.
            if (parent.IsAwaitingApproval) return false;
            var locked = liveDocLocked();
            if (locked !== null) return !locked;
            return !!parent.IsEditable;
        }

        /* VAS163 2026-12-04: sent for approval - the lines stay read-only EXCEPT their
           Description, which can still be changed and saved (the server's SaveLines then
           writes the Description of saved lines only). No add, delete or other cell edit. */
        function descriptionOnly() {
            // Not blocked by IsProcessingByOther: the approval workflow itself holds C_Order.Processing = 'Y'.
            if (!parent || !parent.IsAwaitingApproval || parent.Processed) return false;
            // IsAwaitingApproval is refreshed by checkProcessingLock, so the status is judged here
            // (live tab first, then the snapshot) rather than from a load-time flag; SaveLines re-checks.
            var locked = liveDocLocked();
            if (locked === null) locked = !!LOCKED_DOC_STATUS[$.trim(parent.DocStatus || "").toUpperCase()];
            return !locked;
        }
        /* A line cell may be edited: the whole panel is editable, or it is the Description
           while the order awaits approval. */
        function fieldEditable(field) {
            return panelEditable() || (field === "description" && descriptionOnly());
        }

        /* Additional Info is view-only as soon as the order is anything but Drafted or
           In Progress (A2, 23-Sep-2026; In Progress stays editable since 30-Sep-2026) -
           Completed, Closed, Voided, Invalid, ... - on every screen.
           Deliberately stricter than panelEditable(): the LINES keep their own rule
           (locked on CO / CL / VO / RE), only the modal's add / update / delete stops.
           DocStatus is read live off the tab first (a doc action does not reload the
           panel), then from the loaded snapshot. */
        function additionalInfoLocked() {
            if (!panelEditable()) return true;
            var st = docStatusNow();
            return !!st && st !== "DR" && st !== "IP";
        }

        /* The line's attribute set instance may not be changed on a RELEASE sales order
           (target document type IsReleaseDocument = 'Y', 30-Sep-2026): the attribute comes
           with the blanket order line the release is raised against. */
        function attributeLocked() {
            return docIsReleaseOrder();
        }

        /* The order's DocStatus (upper-case, "" when unknown): live off the hosting tab
           when it sits on this very order, else the loaded snapshot. */
        function docStatusNow() {
            var st = "";
            var t = $self.curTab;
            try {
                var tabId = (t && typeof t.getRecord_ID === "function") ? (+t.getRecord_ID() || 0) : 0;
                var panelId = +(parent && parent.C_Order_ID) || 0;
                if (t && typeof t.getValueAsString === "function" && !(tabId > 0 && panelId > 0 && tabId !== panelId))
                    st = $.trim(t.getValueAsString("DocStatus") || "");
            } catch (e) { st = ""; }
            if (!st) st = $.trim((parent && parent.DocStatus) || "");
            return st.toUpperCase();
        }

        /* The status as the user knows it, for the read-only message. */
        function docStatusName(st) {
            var names = {
                DR: "Drafted", IP: "In Progress", CO: "Completed", CL: "Closed", VO: "Voided",
                RE: "Reversed", IN: "Invalid", AP: "Approved", NA: "Not Approved",
                WC: "Waiting Confirmation", WP: "Waiting Payment"
            };
            return lbl("VAS_107_DocStatus_" + st, names[st] || st);
        }

        /* Drafted or In Progress (30-Sep-2026; Drafted only before that): the statuses in
           which the line's Product / Charge may always be changed (see isColumnReadOnly).
           Invalid / Not Approved / ... keep the dictionary's rule. */
        function docAllowsProductChange() {
            if (!panelEditable()) return false;
            var st = docStatusNow();
            return st === "DR" || st === "IP";
        }

        /* Lock state the panel was last PAINTED for (set by render), so a data-status
           event only repaints on a real transition. */
        var lastLockState = null;
        // VAS163 2026-12-03: order the last paint was for, and whether that paint showed the lock notice.
        var lastLockOrderId = 0, lockNoticeShown = false;

        /* The hosting tab's data status changed - a doc action (Complete / Close / Void /
           Reverse / Re-activate) is the case that matters here, because it flips the
           order's editable state under an already-loaded panel. Repaint only on a real
           transition: Add line / Save row / Delete record and every cell then follow
           panelEditable() into their disabled state. */
        function onTabDataStatus() {
            if (!parent) return;                     // nothing loaded - nothing to lock
            // The header's PRICE LIST was changed and saved (17-Sep-2026): the panel's
            // Prices-Include-Tax reading and every amount hang off it, so the panel
            // re-fetches - the server restates the header flag and the lines, and no
            // figure from the previous list survives. Only on a SAVED header (a pending
            // edit is not yet the order's price list) and only on a real change, so
            // ordinary field edits do not reload the grid.
            // Since 25-Sep-2026 the same holds for every other SAVED header value the panel's
            // rules hang off: the Target Document Type (IsReleaseDocument - the blanket
            // catalog and line match), the Blanket Order itself and Drop Shipment (which
            // decides whether the line's Drop Shipment box is offered). See
            // headerChangedOnTab.
            if (headerChangedOnTab()) {
                // Reloaded as a reload of the same order (onLoaded, page kept), not as a
                // page change, so unsaved panel lines are kept and re-priced (see fetchData).
                if (!isHeaderDirty()) { $self.fetchData(parent.C_Order_ID, undefined, function () { }); return; }
            }
            // Additional Info locks sooner than the lines (anything past Drafted). An
            // EDITABLE modal left open across that move - Prepare, say - is closed (its
            // edits stay on the line, as Done would leave them) and reopens view-only
            // (25-Sep-2026).
            if (morePopoverFor && moreOpenEditable && additionalInfoLocked()) {
                moreOpenEditable = false;
                closeDialogs(); render();
            }
            applyLockState();
            checkProcessingLock();
        }

        /* Repaints on a real lock transition. The "no longer editable" notice is shown by
           render() whenever the same order moves from editable to locked (VAS163 2026-12-03:
           the user's own Complete / Close / Void is announced too, as the tester asked). */
        function applyLockState() {
            var locked = !panelEditable();
            if (lastLockState === null || locked === lastLockState) return;
            // Any open dialog was built against the previous state (the "..." modal's
            // fields, the attribute picker), so it goes rather than being left half-valid.
            closeDialogs();
            try { if (window.VIS && VIS.AttributeControl && VIS.AttributeControl.close) VIS.AttributeControl.close(); } catch (e) { }
            editing = null;
            render();                                // rebuilds rows + toolbar + lock notice
        }
        // VAS163 2026-12-03: one notice for every lock reason - pending approval gets its own
        // wording, everything else (completed, closed, voided, another user's doc action) the
        // "no longer editable" one. Text lives in AD_Message; the fallbacks match it.
        function showLockNotice() {
            if (parent && parent.IsAwaitingApproval) {
                showToast(docMsg("VAS_107_DocAwaitingApproval",
                    "This {0} is awaiting approval - only the line Description can be changed until it is approved."),
                    docMsgKeys("VAS_107_DocAwaitingApproval", "This {0} is awaiting approval - only the line Description can be changed until it is approved."));
                return;
            }
            showToast(docMsg("VAS_107_DocLockedNow",
                "This {0} is no longer editable- the lines are now read only."),
                docMsgKeys("VAS_107_DocLockedNow", "This {0} is no longer editable- the lines are now read only."));
        }

        /* C_Order.Processing is not on the tab, so on a data-status event (refresh,
           navigation, save) the server is asked whether another user's processing now
           holds the order. Debounced, skipped while the header has unsaved edits, and a
           stale answer (newer check, other order) is dropped. */
        var lockCheckTimer = null, lockCheckSeq = 0;
        function checkProcessingLock() {
            if (!parent || !(parent.C_Order_ID > 0) || isHeaderDirty()) return;
            clearTimeout(lockCheckTimer);
            lockCheckTimer = setTimeout(function () {
                var id = parent && parent.C_Order_ID;
                if ($self._disposed || !(id > 0)) return;
                var mySeq = ++lockCheckSeq;
                $.ajax({
                    url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/GetProcessingLock",
                    type: "GET", dataType: "json", data: { C_Order_ID: id },
                    success: function (raw) {
                        if (mySeq !== lockCheckSeq || !parent || parent.C_Order_ID !== id) return;
                        var v = (typeof raw === "string") ? JSON.parse(raw) : raw;
                        // VAS163 2026-12-03: { Processing, Approval } (a bare bool from an older server).
                        var proc = (v === true) || !!(v && v.Processing === true);
                        var appr = !!(v && v.Approval === true);
                        if (!!parent.IsProcessingByOther === proc && !!parent.IsAwaitingApproval === appr) return;
                        parent.IsProcessingByOther = proc;
                        parent.IsAwaitingApproval = appr;
                        applyLockState();
                    },
                    error: function (err) { if (window.console) console.log(err); }
                });
            }, 300);
        }
        /* True when a header value the panel was loaded against now reads differently on
           the hosting tab - the tab sitting on the very record the panel shows:
             - M_PriceList_ID (Prices Include Tax, hence every amount on the panel),
             - C_DocTypeTarget_ID (IsReleaseDocument: blanket catalog + line match),
             - C_Order_Blanket (which blanket the catalog is restricted to),
             - IsDropShip (whether the line's Drop Shipment box is offered).
           A column the tab does not carry answers "unchanged", never "changed". */
        function headerChangedOnTab() {
            var t = $self.curTab;
            if (!t || !parent) return false;
            try {
                var tabId = (typeof t.getRecord_ID === "function") ? (+t.getRecord_ID() || 0) : 0;
                var panelId = +(parent && parent.C_Order_ID) || 0;
                if (tabId > 0 && panelId > 0 && tabId !== panelId) return false;
                var lg = parent.LogicContext || {};
                if (idChanged(t, "M_PriceList_ID", parent.M_PriceList_ID, false)) return true;
                if (idChanged(t, "C_DocTypeTarget_ID", parent.C_DocTypeTarget_ID, false)) return true;
                // A blanket may be set OR cleared, so 0 on either side is a real value here.
                if (idChanged(t, "C_Order_Blanket", +(parent.C_Order_Blanket || lg.C_Order_Blanket || 0), true)) return true;
                if (flagChanged(t, "IsDropShip", !!parent.IsDropShip)) return true;
                // VAI154: Prices-Include-Tax is the price list's flag; a change of the price list re-fetches.
                return false;
            } catch (e) { return false; }
        }
        /* The tab's raw value for a column, or undefined when the tab has no such field. */
        function tabRaw(t, col) {
            if (typeof t.getField === "function") {
                try { if (!t.getField(col)) return undefined; } catch (e) { return undefined; }
            }
            if (typeof t.getValue === "function") return t.getValue(col);
            if (typeof t.getValueAsString === "function") return t.getValueAsString(col);
            return undefined;
        }
        function idChanged(t, col, mine, zeroIsValue) {
            var raw = tabRaw(t, col);
            if (raw === undefined) return false;
            var now = parseInt(raw, 10) || 0;
            mine = +mine || 0;
            if (zeroIsValue) return now !== mine;
            return now > 0 && mine > 0 && now !== mine;
        }
        function flagChanged(t, col, mine) {
            var raw = tabRaw(t, col);
            if (raw === undefined || raw === null || raw === "") return false;
            var now = (raw === true || raw === "Y" || raw === "true");
            return now !== mine;
        }
        /* Registered on the GridTab by startPanel, released by dispose. */
        this.tabDataListener = { dataStatusChanged: function (e) { onTabDataStatus(e); } };

        /* Returns true when the parent header tab has unsaved changes — i.e. the user has
           edited a header field (pricelist, BPartner, etc.) without saving yet, or the header
           record itself is brand-new and has never been saved.
           gridTable.rowChanged holds the ROW INDEX of the dirty row (>= 0) when a header
           field has been modified, or -1 when there are no unsaved changes. Using >= 0 (not
           !! or truthy) is critical: -1 is truthy in JavaScript, so the naïve !!rowChanged
           would fire false positives on every operation even with a clean header.
           getIsInserting() covers the new-record case where no row index is assigned yet. */
        function isHeaderDirty() {
            var gt = $self.curTab && $self.curTab.gridTable;
            if (!gt) return false;
            return (gt.rowChanged >= 0) || (typeof gt.getIsInserting === "function" && !!gt.getIsInserting());
        }

        /* True when the hosting tab has an edit the user hasn't saved yet: the row-level
           check above, or the GridTab's own "is ANYTHING pending" form needSave(true, false)
           (as VAS_074). Guarded - a panel started without a tab has none. */
        function tabHasUnsavedChanges() {
            if (isHeaderDirty()) return true;
            try {
                return !!($self.curTab && typeof $self.curTab.needSave === "function" && $self.curTab.needSave(true, false));
            } catch (e) { if (window.console) console.log(e); return false; }
        }

        /* Lines may be edited while the header (hosting tab) has unsaved changes (the
           "save the header first" block is gone, 19-Nov-2026, as VAS_074). The server saves
           lines against the header as stored and recomputes tax / totals from it, so before
           lines are saved or deleted the header is saved first - the same way the toolbar
           Save does it: the tab's Commit Warning confirm ("SaveChanges?") only when the tab
           has one, then GridTab.dataSave(true). cb(true) when the header is saved (or had
           nothing to save), cb(false) when the user declined the commit warning or the save
           failed. */
        function saveHeaderThen(cb) {
            if (!tabHasUnsavedChanges()) { cb(true); return; }
            var tab = $self.curTab;
            function doSave() {
                // GridTab.dataSave is a SYNCHRONOUS request (and with a price list change the server
                // re-prices every line inside it), so the page cannot repaint while it runs. Show the
                // panel's busy overlay first and start the save on a later tick, so the overlay is on
                // screen for the whole freeze; it stays up until the panel has reloaded.
                showBusy(true);
                setTimeout(function () {
                    var ok = false;
                    try { ok = !!tab.dataSave(true); } catch (e) { if (window.console) console.log(e); }
                    if (!ok || tabHasUnsavedChanges()) {
                        showBusy(false);
                        // The framework shows the header's own save error on the tab.
                        showToast(lbl("VAS_304_HeaderNotSaved", "The header could not be saved - the lines were not saved"), "VAS_304_HeaderNotSaved");
                        cb(false);
                        return;
                    }
                    // The header is saved: reload the panel's header snapshot (price list, currency,
                    // tax included, tax list, editable state ...) so the lines are calculated and
                    // saved against the saved header - and take the lines the server re-priced when
                    // the price list changed. The unsaved panel lines are kept and re-priced (see
                    // fetchData / repriceUnsavedLines), then the caller continues.
                    $self.fetchData(parent ? parent.C_Order_ID : $self.record_ID, undefined, function (loaded) {
                        if (!loaded) { showBusy(false); cb(false); return; }
                        // keep the overlay on until the reload's callouts settled, then hide it before the line save:
                        // the line save is not blocked (rows show their own spinner, the user can keep adding lines)
                        afterCallouts(function () { showBusy(false); cb(true); });
                    });
                }, 50);
            }
            var warning = "";
            try { warning = (typeof tab.getCommitWarning === "function" && tab.getCommitWarning()) || ""; } catch (e) { }
            if (warning.length > 0) {
                VIS.ADialog.confirm("SaveChanges?", true, warning, "Confirm", function (result) {
                    if (!result) {
                        // Declined: nothing is saved - say so, the user clicked Save on the lines
                        showToast(lbl("VAS_304_HeaderNotConfirmed", "The header change was not confirmed - the lines were not saved"), "VAS_304_HeaderNotConfirmed");
                        cb(false);
                        return;
                    }
                    doSave();
                });
                return;
            }
            doSave();
        }

        /* A header value for line calculations: the hosting tab's CURRENT value while the
           header has unsaved changes (so callouts / lookups price against what is on
           screen), otherwise the snapshot the panel loaded. */
        function hdr(col) {
            try {
                if ($self.curTab && typeof $self.curTab.getValue === "function" && tabHasUnsavedChanges()) {
                    var v = $self.curTab.getValue(col);
                    if (v !== undefined && v !== null && v !== "") return v;
                }
            } catch (e) { }
            return parent ? parent[col] : null;
        }
        function hdrBool(col) { var v = hdr(col); return v === true || v === "Y" || v === "true"; }

        function renderHeaderButtons() {
            var n = unsavedLines().length;
            var locked = !panelEditable();
            $addBtn.removeClass("vas-so304-is-hidden");
            $saveBtn.removeClass("vas-so304-is-hidden");
            var plural   = n > 1 ? lbl("VAS_107_PluralS", "s") : "";
            var countTxt = n > 0 ? " (" + n + ")" : "";
            // Save glyph: the framework icon font (vis vis-save), the SAME mark the invoice
            // line panel (VAS_074) uses, so Save reads identically across the document
            // panels instead of this one carrying its own hard-drive SVG.
            var saveKeys = msgKeys("VAS_107_SaveRow", n > 1 ? "VAS_107_PluralS" : null);
            $saveBtn.html('<i class="vis vis-save vas-so304-icon" aria-hidden="true"></i><span' + msgKeyAttr(saveKeys) + '>' + esc(lbl("VAS_107_SaveRow", "Save row")) + plural + countTxt + "</span>")
                .attr("data-msgkey", saveKeys);
            var sc = selectedCount();
            $deleteBtn.find(".vas-so304-sel-count").text(sc > 0 ? "(" + sc + ")" : "");
            if ($selectAll) $selectAll.prop("checked", lines.length > 0 && sc === lines.length).prop("disabled", locked);
            // Save button: HTML-disable only when the document is locked (completed/void/etc)
            // so that mousedown still fires when n===0 (the user is editing a field that hasn't
            // been committed yet). Visual disabled state uses the CSS class only — matching
            // the VAS_074 pattern. Without this, clicking Save while a field is in edit mode
            // requires two clicks: the first click is swallowed by the disabled attribute.
            // VAS163 2026-12-04: awaiting approval - Save stays available for Description edits.
            var saveLocked = locked && !descriptionOnly();
            // VAS163 2026-12-08: the Save button's state was never applied here (lost line), so it kept its
            // initial disabled class - greyed out with the not-allowed cursor even with unsaved rows. Same as VAS_303.
            $saveBtn.prop("disabled", saveLocked).toggleClass("vas-so304-is-disabled", saveLocked || n === 0);

            VAS.PanelUtil.applyButtonState([
                { $el: $addBtn,     disabled: locked,              disabledCls: "vas-so304-is-disabled", hiddenCls: "vas-so304-is-hidden" },
                { $el: $deleteBtn,  disabled: sc === 0 || locked,  disabledCls: "vas-so304-is-disabled", hiddenCls: "vas-so304-is-hidden" },
                { $el: $refreshBtn, disabled: false,               disabledCls: "vas-so304-is-disabled", hiddenCls: "vas-so304-is-hidden" }
            ]);
        }

        function renderRow(line) {
            var v = line.values;
            var $row = $('<div class="vas-so304-row vas-so304-row--line" role="row" data-rowid="' + line.rowId + '"></div>');
            if (line._sel) $row.addClass("is-selected");
            if (line.status === "new" || line.dirty) $row.addClass("is-unsaved");

            // Read-only order (completed/void/reversed/closed): the row can't be
            // deleted, so its selection checkbox is disabled too.
            var cb = $('<input type="checkbox" />').prop("checked", !!line._sel).prop("disabled", !panelEditable());
            cb.on("change", function () { line._sel = this.checked; renderHeaderButtons(); $row.toggleClass("is-selected", this.checked); });
            $row.append($('<div class="vas-so304-cell vas-so304-cell--check" role="cell"></div>').append(cb));

            // Clicking anywhere on the row toggles its selection checkbox, so the whole
            // record is easy to pick (e.g. for delete). Clicks that land on an interactive
            // control - the editable field inputs, the UOM / Tax selects, the "..." / attr
            // buttons and links, or the checkbox itself - keep their own behaviour (enter
            // edit / open control) and must NOT also toggle selection.
            $row.on("click", function (e) {
                if (!panelEditable()) return;   // checkbox is disabled on a locked order
                if ($(e.target).closest("input, select, textarea, button, a, [role=button], .vas-so304-attr-link").length) return;
                line._sel = !line._sel;
                cb.prop("checked", line._sel);
                $row.toggleClass("is-selected", line._sel);
                renderHeaderButtons();
            });

            // VAS163 2026-12-15: the line-number cell is removed (the Line value is still kept and saved).
            $row.append(renderPrimaryCell(line));
            $row.append(renderEditableCell(line, "description", v.Description, lbl("VAS_107_AddDescription", "Add description…"), { maxLength: colFieldLength("Description"), msgKey: "VAS_107_AddDescription" }));
            $row.append(renderQtyUomCell(line));
            $row.append(renderEditableCell(line, "price", v.PriceEntered, "0" + decSep + "00", { align: "right", amount: true, maxLength: colFieldLength("PriceEntered") }));
            $row.append(renderTaxCell(line));

            var amt = lineAmount(line);
            // Show any non-zero amount (negative is valid on discount/credit lines); mirrors VAS_074.
            $row.append($('<div class="vas-so304-cell vas-so304-cell--right" role="cell"></div>')
                .append('<span class="vas-so304-amt">' + (amt ? esc(fmtMoney(amt)) : "") + "</span>"));

            $row.append(renderMoreCell(line));
            // Per-row inline validation error (set by validateUnsaved on Save) - shown as a
            // red label on the row itself instead of a global toast, so each failing record
            // in a multi-row save is flagged in place.
            if (line._error) {
                $row.addClass("is-invalid")
                    .append('<div class="vas-so304-row-error" role="alert"' + msgKeyAttr(line._errorKey) + '>' + esc(line._error) + "</div>");
            }
            // Re-apply the per-row spinner after a re-render so an in-flight save (or
            // callout) keeps its indicator even if render() rebuilds the rows (e.g. the
            // user added a new line while this row was still saving).
            if (line._busy || line._saving) $row.addClass("is-busy").append(rowSpinHtml(line._saving ? lbl("VAS_107_Saving", "Saving…") : lbl("VAS_107_Calculating", "Calculating…"),
                line._saving ? "VAS_107_Saving" : "VAS_107_Calculating"));
            return $row;
        }

        function primaryField(line) { return (line.values.C_Charge_ID > 0 && line.values.M_Product_ID <= 0) ? "charge" : "product"; }
        function primaryValue(line) { return line.values.M_Product_ID > 0 ? line.display.productName : line.display.chargeName; }

        /* Resting (non-editing) cell value. Rendered as a borderless, read-only
           <input> - identical styling to the edit control - so the cell never swaps
           <p> <-> <input> (no layout fluctuation) and shows no border until focused.
           Clicking it enters edit mode exactly like the old <p> did. */
        function dispInput(line, field, text, opts) {
            opts = opts || {};
            var editable = fieldEditable(field);   // live tab status first, then the snapshot (VAS163 2026-12-04: Description during approval)
            // draggable=false stops the browser starting a text-drag on the readonly
            // input (which flashes the "not-allowed" / no-drop cursor while dragging).
            var $i = $('<input type="text" readonly tabindex="-1" draggable="false" class="vas-so304-cell-edit__input vas-so304-cell-disp" />');
            $i.val(text || "");
            if (opts.placeholder) $i.attr("placeholder", opts.placeholder);
            if (opts.msgKey) $i.attr("data-msgkey", opts.msgKey);
            if (opts.align === "right") $i.css("text-align", "right");
            if (opts.cls) $i.addClass(opts.cls);
            $i.attr("title", text || "");
            if (editable && !opts.readOnly) $i.on("click", function () { startEdit(line, field); });
            else {
                $i.addClass("vas-so304-cell-disp--ro");
                // A COLUMN-level read-only field (e.g. C_UOM_ID ReadOnlyLogic true) is rendered
                // DISABLED, not just readonly: `readonly` has no effect on a <select> and a plain
                // readonly text cell still looks editable, so disable + grey it so it's clearly
                // locked and browser-enforced. (A whole-order lock keeps the lighter readonly
                // look; that path leaves opts.readOnly unset.)
                if (opts.readOnly) $i.prop("disabled", true);
            }
            return $i;
        }

        function renderPrimaryCell(line) {
            var editable = panelEditable();   // live tab status first, then the snapshot
            var pField = primaryField(line);
            var isEditing = editing && editing.rowId === line.rowId && (editing.field === "product" || editing.field === "charge");
            var cell = $('<div class="vas-so304-cell" role="cell"></div>');
            var wrap = $('<div class="vas-so304-cell-edit"></div>');
            if (isEditing) wrap.addClass("is-editing");
            cell.append(wrap);

            if (isEditing) {
                var inner = $('<div style="position:relative"></div>');
                wrap.append(inner);
                var $inp = $('<input type="text" class="vas-so304-cell-edit__input" />');
                $inp.val(editing.field === "product" ? line.display.productName : line.display.chargeName);
                $inp.attr("placeholder", editing.field === "product" ? lbl("VAS_107_SearchProduct", "Search product…") : lbl("VAS_107_SearchCharge", "Search charge…"));
                $inp.attr("data-msgkey", editing.field === "product" ? "VAS_107_SearchProduct" : "VAS_107_SearchCharge");
                $inp.on("input", function () { scheduleCatalog($(this).val(), inner, line, $inp); });
                $inp.on("blur", function (e) {
                    if (e.relatedTarget && $(e.relatedTarget).attr("data-catalog-item") === "true") return;
                    commitPrimary(line, editing && editing.field, $inp.val());
                });
                $inp.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "Tab") { e.preventDefault(); advanceField(line, editing.field, $inp.val(), e.shiftKey ? -1 : 1); return; }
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
                var pv = primaryValue(line);
                var primaryRO = fieldReadOnly(line, pField);   // dictionary ReadOnlyLogic only
                // On a LOCKED order (completed / closed / voided) the dictionary's
                // ReadOnlyLogic (@Processed@=Y) is true as well, which rendered the product
                // DISABLED and greyed its name. The whole-order lock keeps the plain
                // read-only look instead, so the product name stays in the normal text
                // colour (30-Sep-2026); the --primary class also pins the colour in CSS.
                var $pi = dispInput(line, pField, pv, {
                    placeholder: lbl("VAS_107_AddProductCharge", "Add product / charge…"),
                    msgKey: "VAS_107_AddProductCharge",
                    readOnly: editable && primaryRO,
                    cls: "vas-so304-cell-disp--primary"
                });
                wrap.append($pi);
                // For a product carrying (or able to carry) an attribute set, show the
                // attribute-set-instance description as a clickable sub-line under the
                // product. Clicking it opens the attribute control instead of editing
                // the product name (so the click must not bubble to the cell handler).
                if (line.values.M_Product_ID > 0 && (line.display.attrName || line.display.hasAttributeSet)) {
                    // No instance yet: "Set Attribute" while the line is unsaved (new or
                    // edited), a plain "---" once it is saved (07-Oct-2026); clicking either
                    // still opens the picker.
                    var hasAttr = !!line.display.attrName;
                    var attrTxt = hasAttr ? line.display.attrName
                        : ((line.status === "new" || line.dirty) ? lbl("VAS_107_SetAttributeLabel", "Set Attribute") : "---");
                    var $attr = $('<span class="vas-so304-attr-link"></span>').text(attrTxt)
                        .attr("title", hasAttr ? attrTxt : lbl("VAS_107_SetAttribute", "Set attribute…"));
                    var attrMsg = line.display.attrMsg;   // Lot / Serial No captions inside a panel-built description
                    $attr.attr("data-msgkey", hasAttr
                        ? msgKeys(attrMsg && attrMsg.text === attrTxt ? attrMsg.keys : null)
                        : msgKeys(line.status === "new" || line.dirty ? "VAS_107_SetAttributeLabel" : null, "VAS_107_SetAttribute"));
                    if (!hasAttr) $attr.addClass("vas-so304-attr-link--empty");
                    // Clickable only when the order is editable AND the product actually
                    // carries an attribute set (M_AttributeSet_ID > 0). On a read-only order,
                    // or on a saved line whose product has no attribute set defined (e.g. the
                    // set was removed after the line was created but the old ASI description
                    // still shows), the attribute is informational only - not a link (no click,
                    // no pointer cursor / hover underline).
                    // Nor on a release order, whose attribute is the blanket line's
                    // (see attributeLocked).
                    if (editable && !attributeLocked() && productHasAttributeSet(line)) {
                        // mousedown + preventDefault (as VAS_074): a plain click while a cell
                        // editor is focused blurs -> re-renders the row and eats the click.
                        $attr.on("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); openAttrDialog(line); });
                        $attr.on("click", function (e) { e.stopPropagation(); if (e.detail === 0) openAttrDialog(line); });
                    }
                    else $attr.addClass("vas-so304-attr-link--disabled");
                    wrap.append($attr);
                }
            }
            return cell;
        }

        /* Repaint ONE row's Taxable Amount from a value still being typed: the line is
           copied with the pending values over its own and priced as an edited line. */
        function previewLineAmount(line, pending) {
            var probe = { status: line.status, dirty: true, values: $.extend({}, line.values, pending) };
            var amt = lineAmount(probe);
            $linesBody.find('[data-rowid="' + line.rowId + '"] .vas-so304-amt').text(amt ? fmtMoney(amt) : "");
        }

        /* VAS163 2026-12-07: the resting Description is shown in a <div> rather than the readonly
           <input> dispInput builds, because an input cannot wrap: the text runs onto a second
           line and is cut with an ellipsis after it (full text in the tooltip); line breaks the
           user typed are kept (CSS pre-line). An empty cell shows its placeholder through CSS
           (:empty::before + data-placeholder). The click-to-edit / read-only state is taken from
           dispInput, so both stay in step. */
        function dispWrapText(line, field, text, placeholder) {
            var $i = dispInput(line, field, text, { placeholder: placeholder });
            var $d = $('<div class="vas-so304-cell-disp vas-so304-cell-disp--wrap"></div>')
                .attr({ title: text || "", "data-placeholder": placeholder || "", "data-msgkey": "VAS_107_AddDescription" });
            if (text) $d.text(text);
            if ($i.hasClass("vas-so304-cell-disp--ro")) $d.addClass("vas-so304-cell-disp--ro");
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
            var cell = $('<div class="vas-so304-cell' + (opts.align === "right" ? " vas-so304-cell--right" : "") + '" role="cell"></div>');
            var wrap = $('<div class="vas-so304-cell-edit"></div>');
            var isEditing = editing && editing.rowId === line.rowId && editing.field === field;
            if (isEditing) wrap.addClass("is-editing");
            cell.append(wrap);

            if (isEditing) {
                // VAS163 2026-12-07: the Description wraps onto the next line while it is typed (a textarea
                // that grows with its text; Enter commits, Shift+Enter adds a line break).
                var $inp = field === "description"
                    ? $('<textarea rows="1" class="vas-so304-cell-edit__input vas-so304-cell-edit__textarea"></textarea>')
                    : $('<input type="text" class="vas-so304-cell-edit__input" />');
                $inp.val(opts.amount ? fmtAmtInput(value, field === "quantity" ? qtyPrec(line) : precision()) : (value || ""));
                $inp.attr("placeholder", placeholder || "");
                if (opts.msgKey) $inp.attr("data-msgkey", opts.msgKey);
                if (opts.maxLength > 0) $inp.attr("maxlength", opts.maxLength);   // AD_Column.FieldLength cap
                if (opts.align === "right") $inp.css("text-align", "right");
                if (opts.amount) bindAmountInput($inp, field === "quantity" ? qtyPrec(line) : precision());
                // Taxable Amount follows the PRICE as it is typed (06-Oct-2026): it used to
                // change only once the cell was left, so a typed price showed beside the old
                // amount. The line itself is not touched until the commit on blur.
                if (field === "price") $inp.on("input", function () { previewLineAmount(line, { PriceEntered: parseNum($inp.val()) }); });
                $inp.on("blur", function () { commitField(line, field, opts.amount ? parseNum($inp.val()) : $inp.val()); editing = null; render(); });
                $inp.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "Tab") { e.preventDefault(); advanceField(line, field, opts.amount ? parseNum($inp.val()) : $inp.val(), e.shiftKey ? -1 : 1); return; }
                    if (e.key === "Enter" && !(e.shiftKey && field === "description")) { e.preventDefault(); $inp.blur(); }   // Shift+Enter: a line break in the Description
                    if (e.key === "Escape") { editing = null; render(); }
                });
                wrap.append($inp);
                if (field === "description") autoGrowText($inp);
                // An AMOUNT cell (Price) opens with its whole value selected, so typing
                // replaces the figure outright - the caret never has to be placed and the
                // old digits never have to be deleted first. Mirrors the opportunity-lines
                // panel (VAS_218). A text cell (Description) is left with the caret where
                // the click put it, because a description is usually amended, not replaced.
                setTimeout(function () { $inp.focus(); if (opts.amount) $inp.select(); }, 0);
            } else {
                var disp = opts.amount ? (value ? fmtMoney(value) : "") : (value || "");
                // Price fixed by the blanket order: shown locked, with the reason on hover.
                var priceLocked = field === "price" && blanketPriceFixed(line);
                // VAS163 2026-12-07: the resting Description wraps onto a second line (see dispWrapText).
                var $disp = field === "description" ? dispWrapText(line, field, disp, placeholder)
                    : dispInput(line, field, disp, { align: opts.align, placeholder: placeholder, readOnly: priceLocked });
                if (priceLocked) {
                    $disp.attr("title", lbl("VAS_107_BlanketPriceLocked", "Price is fixed by the blanket order")).attr("data-msgkey", "VAS_107_BlanketPriceLocked");
                    cell.attr("title", $disp.attr("title")).attr("data-msgkey", "VAS_107_BlanketPriceLocked");   // a disabled input shows no tooltip of its own
                }
                wrap.append($disp);
            }
            return cell;
        }

        function renderQtyUomCell(line) {
            var v = line.values;
            var editable = panelEditable();   // live tab status first, then the snapshot
            var cell = $('<div class="vas-so304-cell vas-so304-cell--right" role="cell"></div>');
            var wrap = $('<div class="vas-so304-cell-edit"></div>');
            var editQty = editing && editing.rowId === line.rowId && editing.field === "quantity";
            var uomRO = isColumnReadOnly(line, "C_UOM_ID");   // AD_Column.ReadOnlyLogic / IsReadOnly
            var editUom = editing && editing.rowId === line.rowId && editing.field === "uom" && !uomRO;
            if (editQty || editUom) wrap.addClass("is-editing");
            cell.append(wrap);

            // quantity (top)
            if (editQty) {
                var $q = $('<input type="text" class="vas-so304-cell-edit__input" inputmode="decimal" />').val(fmtAmtInput(v.QtyEntered, qtyPrec(line))).css("text-align", "right");
                var qLen = colFieldLength("QtyEntered"); if (qLen > 0) $q.attr("maxlength", qLen);   // AD_Column.FieldLength cap
                bindAmountInput($q, qtyPrec(line));
                $q.on("blur", function () { commitField(line, "quantity", parseNum($q.val())); editing = null; render(); });
                $q.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "Tab") { e.preventDefault(); advanceField(line, "quantity", parseNum($q.val()), e.shiftKey ? -1 : 1); return; }
                    if (e.key === "Enter") $q.blur();
                    if (e.key === "Escape") { editing = null; render(); }
                });
                wrap.append($q);
                // Quantity opens fully selected - see renderEditableCell.
                setTimeout(function () { $q.focus(); $q.select(); }, 0);
            } else {
                var hasQ = v.QtyEntered !== undefined && v.QtyEntered !== "" && +v.QtyEntered !== 0;
                wrap.append(dispInput(line, "quantity", hasQ ? fmtAmtInput(v.QtyEntered, qtyPrec(line)) : "",
                    { align: "right", placeholder: lbl("VAS_107_Qty", "Qty"), msgKey: "VAS_107_Qty", cls: "vas-so304-qtyval", readOnly: isColumnReadOnly(line, "QtyEntered") }));
            }

            // UOM (bottom) — real editable C_UOM dropdown, options filtered to this
            // line's context (C_UOM_ID AD_Val_Rule). Render with what is cached now,
            // then refine in place once the per-row list arrives.
            if (editUom) {
                var $sel = $('<select class="vas-so304-cell-edit__select"></select>');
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
                // (25-Sep-2026, as VAS_249 / 248 / 247 / 240): an input clips a unit
                // longer than its box, so a new line - where the unit is labelled before
                // anything is saved - showed a cut-off unit. The label is the unit's
                // full name (model side); clicking still opens the unit dropdown.
                var uomTxt = line.display.uomName || "";
                var $u = $('<div class="vas-so304-uomtext"></div>')
                    .text(uomTxt || lbl("VAS_107_Uom", "UOM"))
                    .toggleClass("vas-so304-uomtext--empty", !uomTxt)
                    .attr("title", uomTxt)
                    .attr("data-msgkey", uomTxt ? null : "VAS_107_Uom");
                if (panelEditable() && !uomRO) $u.on("click", function () { startEdit(line, "uom"); });
                else $u.addClass("vas-so304-uomtext--ro");
                wrap.append($u);
            }
            return cell;
        }

        function renderTaxCell(line) {
            var v = line.values;
            var editable = panelEditable();   // live tab status first, then the snapshot
            // Right-aligned to match its column header - see buildHeadRow.
            var cell = $('<div class="vas-so304-cell vas-so304-cell--right" role="cell"></div>');
            var wrap = $('<div class="vas-so304-cell-edit"></div>');
            var isEditing = editing && editing.rowId === line.rowId && editing.field === "tax";
            if (isEditing) wrap.addClass("is-editing");
            cell.append(wrap);

            if (isEditing) {
                // Tax options filtered to this line's context (C_Tax_ID AD_Val_Rule);
                // refined in place once the per-row list arrives. The list reads
                // LEFT-aligned like every other dropdown on every document (quotations
                // too since 18-Sep-2026 - right-aligned, the names opened against the
                // right edge and read as though the list were RTL); the column's right
                // alignment is for the resting figure-style cell, not for a list of names.
                var $sel = $('<select class="vas-so304-cell-edit__select vas-so304-tax-select"></select>');
                fillTaxOptions($sel, line);
                ensureRowLookups(line, function () {
                    if (editing && editing.rowId === line.rowId && editing.field === "tax" && $sel.closest("body").length)
                        fillTaxOptions($sel, line);
                });
                $sel.on("change", function () { setTax(line, parseInt($sel.val(), 10), $sel.find("option:selected").text()); });
                $sel.on("blur", function () { editing = null; render(); });
                $sel.on("keydown", function (e) {
                    e.stopPropagation();
                    if (e.key === "Tab") { e.preventDefault(); advanceField(line, "tax", parseInt($sel.val(), 10), e.shiftKey ? -1 : 1); return; }
                    if (e.key === "Enter") $sel.blur();
                    if (e.key === "Escape") { editing = null; render(); }
                });
                wrap.append($sel);
                setTimeout(function () { $sel.focus(); }, 0);
            } else {
                wrap.append(dispInput(line, "tax", line.display.taxName || "", { align: "right", placeholder: "—", cls: "vas-so304-taxval" }));
            }
            return cell;
        }

        function renderMoreCell(line) {
            var editable = panelEditable();   // live tab status first, then the snapshot
            var cell = $('<div class="vas-so304-cell vas-so304-cell--more" role="cell" style="position:relative"></div>');
            // Undo affordance (↺). On a SAVED row with unsaved edits it reverts the row to
            // its last pristine snapshot; on a NEW (never-saved) row it removes the row
            // entirely (client-only discard - a new line has no snapshot to revert to).
            var canUndoEdits = line.status === "saved" && line.dirty && line._saved;
            var canDiscardNew = line.status === "new";
            if (editable && !line._saving && (canUndoEdits || canDiscardNew)) {
                var undoTitle = (canDiscardNew ? lbl("VAS_107_UndoNewLine", "Undo (remove line)") : lbl("VAS_107_UndoChanges", "Undo changes")) + " (Ctrl+Alt+Z)";
                var $undo = $('<button type="button" class="vas-so304-undo-btn"' + msgKeyAttr(canDiscardNew ? "VAS_107_UndoNewLine" : "VAS_107_UndoChanges") + ' title="' + esc(undoTitle) + '">' + icon("rotate-ccw", "↺") + "</button>");
                var undoAct = canDiscardNew ? discardNewLine : undoLine;
                // Act on mousedown + preventDefault (like Save): a single click while a
                // cell editor is focused would otherwise blur->commit->re-render and
                // destroy this button before its click fired, needing a second click.
                // preventDefault keeps the focused input from blurring; Undo discards the
                // pending edit anyway (revert snapshot / remove the row).
                $undo.on("mousedown", function (e) { e.preventDefault(); e.stopPropagation(); undoAct(line); });
                // Keyboard activation (Enter/Space) fires click with detail 0, no mousedown.
                $undo.on("click", function (e) { if (e.detail === 0) { e.stopPropagation(); undoAct(line); } });
                cell.append($undo);
            }
            var _addlCols = additionalInfoColumns(line);
            var _hasVisible = hasVisibleAdditionalFields(line, _addlCols);
            var _btnTitle = _hasVisible
                ? esc(lbl("VAS_107_More", "More"))
                : esc(lbl("VAS_107_NoAdditionalInfo", "No additional info for this line"));
            var $btn = $('<button type="button" class="vas-so304-more-btn"' + msgKeyAttr(_hasVisible ? "VAS_107_More" : "VAS_107_NoAdditionalInfo") + ' title="' + _btnTitle + '">' + icon("more-horizontal", "⋯") + "</button>");
            if (morePopoverFor === line.rowId) $btn.addClass("is-open");
            if (hasAdditionalValues(line, _addlCols)) $btn.addClass("has-values");
            // Disable only when no additional-info field is visible for this line.
            // A completed/locked order still allows the modal to open in read-only mode
            // so the user can view dimension values without being able to edit them.
            $btn.prop("disabled", !_hasVisible);
            // Open the additional-fields MODAL.
            $btn.on("click", function (e) { e.stopPropagation(); openMoreDialog(line); });
            // Keyboard: Tab continues the row's tab chain (forward -> save,
            // Shift+Tab -> Tax). Enter / Space open the modal explicitly - relying on the
            // button's native click-on-Enter was unreliable inside the grid (the keypress
            // was swallowed before the synthetic click fired), so open it directly here.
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
            morePopoverFor = line.rowId;
            // When the order is anything but Drafted the modal opens view-only: every
            // field is built non-editable (no add / update / delete), and the footer holds
            // the same single Done button with a "View only" note above it (as the
            // invoice panel does) - never a second Close next to the header ✕.
            var isRO = additionalInfoLocked();
            moreOpenEditable = !isRO;   // see onTabDataStatus
            // No "Additional Info can be viewed but not changed" toast on opening any more
            // (06-Oct-2026): the modal's own "View only" note already says so, and the toast
            // repeated it every time the pop-up was opened.
            // Snapshot the line's editable state BEFORE any field is touched. Dynamic
            // fields commit live to line.values/display on change, so closing via the
            // cross (Cancel) must restore this snapshot to leave the record unchanged.
            // Done keeps the edits. Deep-copy so in-dialog edits can't mutate the snapshot.
            var moreSnapshot = {
                values:        $.extend(true, {}, line.values),
                display:       $.extend(true, {}, line.display),
                dirty:         line.dirty,
                _priceOverride: line._priceOverride,
                _error:        line._error,
                _errorKey:     line._errorKey
            };
            var primaryName = line.display.productName || line.display.chargeName ||
                (lbl("VAS_107_Line", "Line") + " " + line.values.Line);

            var $backdrop = $('<div class="vas-so304-dialog-backdrop" id="vasSo304More"></div>');
            var $dialog   = $('<div class="vas-so304-dialog"></div>');
            // X = Cancel (discard; a plain close when view-only), Done = commit (a plain
            // close when view-only). One footer button in both modes.
            var footerBtn = '<button type="button" class="vas-so304-btn vas-so304-btn--primary" data-act="close-more" data-msgkey="VAS_107_Done">' + esc(lbl("VAS_107_Done", "Done")) + "</button>";
            // The "View only" note at the bottom shows on a Completed / Closed order only (23-Oct-2026).
            var lockSt = docStatusNow();
            var lockNote = (isRO && (lockSt === "CO" || lockSt === "CL"))
                ? '<div class="vas-so304-more-note" role="status" data-msgkey="VAS_107_DocViewOnly">' + esc(lbl("VAS_107_DocViewOnly", "View only - this document is no longer editable")) + "</div>"
                : "";
            $dialog.html(
                '<header class="vas-so304-dialog__header"><div class="vas-so304-dialog__header-row">' +
                '<h3 class="vas-so304-dialog__title"' + msgKeyAttr(line.display.productName || line.display.chargeName ? null : "VAS_107_Line", "VAS_107_AdditionalInfo") + '>' + esc(primaryName) + " - " + esc(lbl("VAS_107_AdditionalInfo", "Additional Info")) + "</h3>" +
                '<button type="button" class="vas-so304-dialog__close" data-act="cancel-more" data-msgkey="VAS_107_Close" aria-label="' + esc(lbl("VAS_107_Close", "Close")) + '" title="' + esc(lbl("VAS_107_Close", "Close")) + '">' + icon("x", "✕") + "</button>" +
                "</div></header>" +
                '<div class="vas-so304-dialog__body vas-so304-more-body vas-so304-more-grid' + (isRO ? " vas-so304-more-body--ro" : "") + '" id="vasSo304MoreBody"></div>' +
                lockNote +
                '<footer class="vas-so304-dialog__footer vas-so304-dialog__footer--end">' + footerBtn + "</footer>"
            );
            $backdrop.append($dialog);
            $("body").append($backdrop);

            var $body = $dialog.find("#vasSo304MoreBody");

            // Close only via Done (commit) or the X cross (cancel/discard).
            // Never dismiss on backdrop click — an outside click (e.g. on a framework
            // lookup popup) must not close the modal and lose in-flight edits.
            // Both paths return focus to the row's "..." button so Tab continues.
            function done() {
                // Read-only mode: nothing to commit — just close.
                if (!isRO) commitMorePopover();
                closeDialogs(); render(); focusMoreBtn(line);
            }
            // X = Cancel: in editable mode discard changes and restore snapshot.
            // In read-only mode nothing was changed, so just close.
            function cancel() {
                if (!isRO) {
                    var l = lineById(line.rowId);
                    if (l) {
                        l.values        = moreSnapshot.values;
                        l.display       = moreSnapshot.display;
                        l.dirty         = moreSnapshot.dirty;
                        l._priceOverride = moreSnapshot._priceOverride;
                        l._error        = moreSnapshot._error;
                        l._errorKey     = moreSnapshot._errorKey;
                    }
                }
                closeDialogs(); render(); focusMoreBtn(line);
            }
            $dialog.on("click", "[data-act=close-more]",  done);
            $dialog.on("click", "[data-act=cancel-more]", cancel);
            // Enter / Space on Done must close even though the framework shell swallows
            // the native Enter event — wire it explicitly (mirrors VAS_074).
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
            // Field-group Show More/Less toggle (delegated so it survives body rebuild).
            $dialog.on("click", "[data-act=fldgrp-toggle]", function (e) {
                e.preventDefault(); e.stopPropagation();
                toggleFieldGroup($(this).closest(".vas-so304-fldgrp"));
            });

            // Building the curated fields is heavy (each FK builds a native VIS control
            // + lookup synchronously). Paint a spinner first, then build on the next
            // tick so the user sees a busy indicator rather than a frozen panel.
            $body.removeClass("vas-so304-more-grid").addClass("vas-so304-dialog__body--loading")
                .html('<div class="vas-so304-dialog-loading"><span class="vas-so304-dialog-spin" data-msgkey="VAS_107_Loading" aria-label="' +
                      esc(lbl("VAS_107_Loading", "Loading…")) + '"></span></div>');
            setTimeout(function () {
                if (morePopoverFor !== line.rowId || !$body.parent().length) return;
                $body.removeClass("vas-so304-dialog__body--loading").addClass("vas-so304-more-grid").empty();
                primeLineContext(line);
                appendDynFields(line, $body, isRO);
                applyFieldGroups($body);
                if (!$body.children("[data-col]:not(.vas-so304-dyn-hidden)").length)
                    $body.append('<p class="vas-so304-empty-message" data-msgkey="VAS_107_NoAdditionalInfo">' +
                                 esc(lbl("VAS_107_NoAdditionalInfo", "No additional info for this line")) + "</p>");
                // In read-only mode there is nothing to focus for editing.
                if (!isRO) $body.find("[data-col]:not(.vas-so304-dyn-hidden)").find("input,select,textarea").first().focus();
            }, 0);
        }

        /* ---------- edit / commit ---------- */
        function startEdit(line, field) {
            if (!fieldEditable(field)) return;        // completed/void/reversed/closed -> read-only (VAS163 2026-12-04: Description during approval)
            // An unsaved header edit no longer blocks: the header is saved before the lines (saveHeaderThen).
            if (line._saving) return;                 // row is being saved - locked until it returns
            if (fieldReadOnly(line, field)) return;   // AD_Column.ReadOnlyLogic / IsReadOnly
            commitMorePopover(); morePopoverFor = null;
            editing = { rowId: line.rowId, field: field };
            if (field === "product" || field === "charge") { catalog.term = ""; catalog.highlight = 0; }
            render();
        }

        function markDirty(line) { line.dirty = true; line._error = ""; line._errorKey = null; }   // editing the row clears its inline error

        /* Loose value compare so re-committing the same value (e.g. clicking into a
           cell and tabbing out without typing) does NOT flag the line dirty - the
           Save button must reflect a GENUINE new/changed line only. */
        function sameVal(a, b) {
            return (a == null ? "" : String(a)) === (b == null ? "" : String(b));
        }

        function commitField(line, field, value) {
            var v = line.values, changed = false;
            if (field === "description") { if (!sameVal(v.Description, value)) { v.Description = value; changed = true; } }
            else if (field === "quantity") { var nq = value > 0 ? value : 0; if (!sameVal(v.QtyEntered, nq)) { v.QtyEntered = nq; changed = true; } }
            else if (field === "price") { if (!sameVal(v.PriceEntered, value)) { v.PriceEntered = value; line._priceOverride = true; changed = true; } }
            if (changed) markDirty(line);
            // Release order (B1): the quantity decides WHICH blanket line is released -
            // re-match it (its fill re-prices the line, so no separate qty callout).
            if (changed && field === "quantity" && docIsReleaseOrder() && (v.M_Product_ID > 0 || v.C_Charge_ID > 0)) matchBlanketLine(line);
            // A quantity change re-runs the line callout (quantity price-breaks + amounts,
            // attribute-aware) - same as UOM.
            else if (changed && field === "quantity" && v.M_Product_ID > 0) runCallout(line, "QtyEntered");
            // A manual price change re-runs the line callout too (CalloutOrder.amt) so the
            // line net / tax amounts recompute from the entered price - same mechanism as a
            // product change. The PriceEntered branch of `amt` keeps the entered price
            // (PriceActual = PriceEntered) and only recomputes amounts, so the manual
            // override is preserved (line._priceOverride stays set).
            else if (changed && field === "price" && v.M_Product_ID > 0) runCallout(line, "PriceEntered");
        }

        function setUom(line, uomId, uomName) {
            if (sameVal(line.values.C_UOM_ID, uomId)) return;   // unchanged - no dirty / callout
            line.values.C_UOM_ID = uomId;
            line.display.uomName = uomName;
            markDirty(line);
            // Changing the UOM always re-runs the line callout (price/qty/amounts are
            // per-UOM), regardless of an earlier manual price edit.
            if (line.values.M_Product_ID > 0) runCallout(line, "C_UOM_ID");
        }

        function setTax(line, taxId, taxName) {
            if (sameVal(line.values.C_Tax_ID, taxId)) return;   // unchanged - no dirty / callout
            line.values.C_Tax_ID = taxId;
            line.display.taxName = taxId > 0 ? taxName : "";
            markDirty(line);
            // Re-run the line callout so tax amount / line total recompute server-side
            // (honours the chosen C_Tax_ID; a manual price override is preserved).
            runCallout(line, "C_Tax_ID");
        }

        /* ---------- per-row context-filtered lookups (AD_Val_Rule) ----------
         * The UOM / Tax (and catalog) controls load only values valid in the
         * current line's context: each column's AD_Val_Rule is resolved server-side
         * against the line's values + order header + session context. The filtered
         * UOM + tax lists are cached on the line, keyed by product / charge, so the
         * dropdown refines the moment the list arrives and is reused while context
         * is unchanged; it falls back to the panel-load lists until then. */

        /* Compact, val-rule-relevant subset of a line's values (scalar + set only,
           no free text) - small enough to ride a catalog GET query string. */
        function compactCtx(values) {
            var out = {};
            if (!values) return out;
            for (var k in values) {
                if (!values.hasOwnProperty(k)) continue;
                if (k === "Description" || k === "Notes") continue;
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
            return (v.M_Product_ID || 0) + ":" + (v.C_Charge_ID || 0) + ":" + (v.M_AttributeSetInstance_ID || 0);
        }
        function rowUomList(line) {
            return (line._lk && line._lk.sig === rowLookupSig(line) && line._lk.uom) ? line._lk.uom : uomList;
        }
        function rowTaxList(line) {
            return (line._lk && line._lk.sig === rowLookupSig(line) && line._lk.tax) ? line._lk.tax : taxList;
        }

        function fillUomOptions($sel, line) {
            var v = line.values, list = rowUomList(line), found = false;
            $sel.empty();
            for (var i = 0; i < list.length; i++) {
                var o = $("<option></option>").attr("value", list[i].C_UOM_ID).text(list[i].Name);
                if (list[i].C_UOM_ID === v.C_UOM_ID) { o.prop("selected", true); found = true; }
                $sel.append(o);
            }
            if (!found && v.C_UOM_ID > 0) $sel.prepend($("<option></option>").attr("value", v.C_UOM_ID).text(line.display.uomName || "").prop("selected", true));
        }
        function fillTaxOptions($sel, line) {
            var v = line.values, list = rowTaxList(line), found = false;
            // Every screen since 23-Sep-2026 (quotations lost their "—" / null row too);
            // the variable keeps its name so the comments below still read.
            var purchase = true;
            $sel.empty();
            for (var i = 0; i < list.length; i++) {
                // A tax with no name would render as an empty row; there is nothing to
                // pick there, so it is not offered (purchase order).
                if (purchase && (!list[i].Name || !String(list[i].Name).trim())) continue;
                var o = $("<option></option>").attr("value", list[i].C_Tax_ID).text(list[i].Name);
                if (list[i].C_Tax_ID === v.C_Tax_ID) { o.prop("selected", true); found = true; }
                $sel.append(o);
            }
            // Purchase order: no blank "none" row - tax is mandatory on the line, and the
            // empty option (whose caption some sites had translated to nothing) read as a
            // blank value in the list. A line that has no tax yet, or one whose tax is not
            // in this row's filtered list, opens on a disabled prompt so the first real tax
            // is never shown as though it were already chosen.
            if (purchase && !found) {
                $sel.prepend($("<option></option>").attr("value", v.C_Tax_ID > 0 ? v.C_Tax_ID : 0)
                    .text(v.C_Tax_ID > 0 ? (line.display.taxName || "") : lbl("VAS_107_SelectTax", "Select tax…"))
                    .attr("data-msgkey", v.C_Tax_ID > 0 ? null : "VAS_107_SelectTax")
                    .prop("disabled", !(v.C_Tax_ID > 0)).prop("selected", true));
            }
        }

        /* Fetch (once, then cache) the UOM + tax lists valid for THIS line's context.
           cb() runs when the cache is ready (immediately when already cached). */
        function ensureRowLookups(line, cb) {
            if (!parent || !parent.C_Order_ID) { if (cb) cb(); return; }
            var sig = rowLookupSig(line);
            if (line._lk && line._lk.sig === sig) {
                if (line._lk.loaded) { if (cb) cb(); return; }
                if (line._lk.loading) { if (cb) line._lk.cbs.push(cb); return; }
            }
            line._lk = { sig: sig, loading: true, loaded: false, uom: null, tax: null, cbs: cb ? [cb] : [] };
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/GetLookupData",
                type: "POST", dataType: "json",
                data: { payload: JSON.stringify({ C_Order_ID: parent.C_Order_ID, RowValues: compactCtx(line.values) }) },
                success: function (raw) {
                    var d = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (!line._lk || line._lk.sig !== sig) return;   // context moved on
                    line._lk.uom = (d && d.UomList) || null;
                    line._lk.tax = (d && d.TaxList) || null;
                    if (line._lk.tax) for (var i = 0; i < line._lk.tax.length; i++) taxRateById[line._lk.tax[i].C_Tax_ID] = +line._lk.tax[i].Rate || 0;
                    line._lk.loading = false; line._lk.loaded = true;
                    var cbs = line._lk.cbs || []; line._lk.cbs = [];
                    for (var j = 0; j < cbs.length; j++) cbs[j]();
                },
                error: function (err) { console.log(err); if (line._lk) line._lk.loading = false; }
            });
        }

        function silentSet(line, field, value) { line.values[field] = value; line.dirty = true; }

        function commitMorePopover() {
            if (!morePopoverFor) return;
            var line = lineById(morePopoverFor);
            if (!line) return;
            // Legacy Discount/Notes ids (only present if re-added to the curated list);
            // dynamic fields commit themselves on change, so don't force-dirty here.
            var $d = $("#vasSo304Disc-" + morePopoverFor), $n = $("#vasSo304Notes-" + morePopoverFor);
            if ($d.length) { line.values.Discount = parseNum($d.val()); line.dirty = true; }
            if ($n.length) { line.values.Notes = $n.val(); line.dirty = true; }
        }

        /* Tab order: primary -> description -> quantity -> uom -> price -> tax -> "..." -> new row */
        function advanceField(line, currentField, value, direction) {
            // Commit the current field's value (UOM / Tax / the "..." button do not carry one).
            if (currentField === "product" || currentField === "charge") commitPrimary(line, currentField, value, true);
            else if (currentField !== "uom" && currentField !== "tax" && currentField !== "more") commitField(line, currentField, value);
            // VAS163 2026-12-04: awaiting approval - Description is the only editable cell, so Tab just leaves it.
            if (!panelEditable()) { editing = null; render(); return; }

            var isPrimary = currentField === "product" || currentField === "charge";
            var idx = isPrimary ? 0 : TAB_ORDER.indexOf(currentField);
            var nextIdx = idx + direction;
            // Skip read-only fields (e.g. UOM with a true AD_Column.ReadOnlyLogic).
            while (nextIdx >= 0 && nextIdx < TAB_ORDER.length) {
                var nf = TAB_ORDER[nextIdx];
                if (nf === "more") break;
                if (!fieldReadOnly(line, nf === "primary" ? primaryField(line) : nf)) break;
                nextIdx += direction;
            }
            if (nextIdx < 0) { editing = null; render(); return; }
            if (nextIdx >= TAB_ORDER.length) { saveThenAddLine(); return; }
            var nextField = TAB_ORDER[nextIdx];
            if (nextField === "more") {
                // The "..." cell is a button, not an editable cell - leave edit mode and
                // move keyboard focus to it so Enter / Space opens the more dialog.
                editing = null;
                render();
                focusMoreBtn(line);
                return;
            }
            var resolved = nextField === "primary" ? primaryField(line) : nextField;
            editing = { rowId: line.rowId, field: resolved };
            render();
        }

        /* Move keyboard focus to a row's "..." (More) button after a render. */
        function focusMoreBtn(line) {
            setTimeout(function () {
                var $b = $linesBody.find('[data-rowid="' + line.rowId + '"] .vas-so304-more-btn');
                if ($b.length) $b.focus();
            }, 0);
        }

        /* ---------- line operations ---------- */
        function addLine() {
            if (!panelEditable()) { showToast(docMsg("VAS_107_OrderNotEditable", "This {0} cannot take new lines"), docMsgKeys("VAS_107_OrderNotEditable", "This {0} cannot take new lines")); return; }
            // An unsaved header edit no longer blocks: the header is saved before the lines (saveHeaderThen).
            var maxLine = 0;
            for (var i = 0; i < lines.length; i++) maxLine = Math.max(maxLine, lines[i].values.Line || 0);
            var line = {
                rowId: "r" + (++rowCounter), status: "new", dirty: true, _priceOverride: false,
                values: { C_OrderLine_ID: 0, Line: maxLine + 10, M_Product_ID: 0, C_Charge_ID: 0, M_AttributeSetInstance_ID: 0,
                    QtyOrdered: 0, QtyEntered: 0, C_UOM_ID: 0, PriceEntered: 0, C_Tax_ID: 0, Discount: 0, Notes: "", Description: "" },
                display: { productName: "", chargeName: "", uomName: "", taxName: "", attrName: "", hasAttributeSet: false }
            };
            seedAllColumns(line.values);
            lines.unshift(line);
            // Every screen opens the new line on Product / Charge; on a release order the
            // list offers only the blanket order's products / charges (server-side).
            editing = { rowId: line.rowId, field: "product" };
            catalog.term = ""; catalog.highlight = 0;
            render();
        }

        function lineById(id) { for (var i = 0; i < lines.length; i++) if (lines[i].rowId === id) return lines[i]; return null; }
        function selectedLines() { return lines.filter(function (l) { return l._sel; }); }
        function selectedCount() { return selectedLines().length; }
        function clearSelection() { for (var i = 0; i < lines.length; i++) lines[i]._sel = false; }
        function unsavedLines() { return lines.filter(function (l) { return !l._saving && (l.status === "new" || l.dirty) && (l.values.M_Product_ID > 0 || l.values.C_Charge_ID > 0); }); }

        /* ---------- catalog popover ---------- */
        function scheduleCatalog(term, inner, line, $inp) {
            catalog.term = term; catalog.highlight = 0;
            if (catalog.debounce) clearTimeout(catalog.debounce);
            catalog.debounce = setTimeout(function () { resetCatalog(term, inner, line, $inp); }, SEARCH_DEBOUNCE);
        }

        /* Build the popover container ONCE and bind handlers via delegation, so
           hover / arrow navigation only toggles a class and paging only appends
           new rows - the whole list is never rebuilt (that was the scroll jank). */
        function resetCatalog(term, inner, line, $inp) {
            catalog.term = term || ""; catalog.offset = 0; catalog.hasMore = true; catalog.results = []; catalog.seq++; catalog.highlight = 0;
            closeCatalog();
            catalog.$inp = $inp;   // kept so positionCatalog() can re-measure as rows load
            // Mounted on <body>, positioned fixed (see positionCatalog) - NOT inside the
            // row, whose root scroll box (and, since 18-Sep-2026, every cell's own
            // overflow clip) would cut it off. Every document: purchase orders since
            // 16-Sep-2026, sales orders since 17-Sep, quotations since 18-Sep, when the
            // keep-every-column grid (cells clip) reached them. The in-row branch below is
            // kept for the flag's sake only.
            catalog.fixed = true;
            catalog.$pop = $('<div class="vas-so304-catalog-popover' + (catalog.fixed ? " vas-so304-catalog-popover--fixed" : "") + '"></div>');
            catalog.$pop.on("scroll", function () {
                var el = this;
                if (catalog.hasMore && !catalog.loading && el.scrollTop + el.clientHeight >= el.scrollHeight - 40) loadCatalogPage(inner, line, $inp, false);
            });
            catalog.$pop.on("mousedown", ".vas-so304-catalog-popover__item", function (e) {
                e.preventDefault();
                commitCatalogItem(line, catalog.results[+$(this).attr("data-idx")]);
            });
            catalog.$pop.on("mouseenter", ".vas-so304-catalog-popover__item", function () { setHighlight(+$(this).attr("data-idx")); });
            if (catalog.fixed) {
                // Parked off-screen until it can be measured against the input (which is
                // not in the document yet while the row is being built - see
                // positionCatalog); the deferred call below places it.
                catalog.$pop.css({ position: "fixed", top: "-9999px", left: "-9999px" });
                $("body").append(catalog.$pop);
                // Fixed positioning is relative to the viewport, so the list must follow
                // the input when the panel scrolls or the window resizes / zooms.
                if ($root && $root.length) $root.on("scroll.vasso304cat", positionCatalog);
                $(window).on("resize.vasso304cat", positionCatalog);
                // The panel's root is not the only scroll box above the input: the window
                // form's own scroller (and any other ancestor) moves the cell too, and a
                // scroll event does not bubble - so the list stayed put while the product
                // column scrolled away from under it (30-Sep-2026). A capture-phase
                // listener on the document sees EVERY element's scroll and re-anchors.
                document.addEventListener("scroll", positionCatalog, true);
            } else {
                inner.append(catalog.$pop);
            }
            positionCatalog();
            setTimeout(positionCatalog, 0);   // once the row is in the grid
            // Fire the server search immediately, even for an empty term: the server uses
            // LIKE '%' which returns all products and charges so the user sees the full list
            // on first click without having to type anything.
            catalog.$pop.html('<div class="vas-so304-catalog__hint" data-msgkey="VAS_107_Loading">' + esc(lbl("VAS_107_Loading", "Loading…")) + "</div>");
            loadCatalogPage(inner, line, $inp, true);
        }

        /* Place the dropdown: BELOW the input by default, ABOVE it when there is not room
           for the whole list below. The list is the SAME SIZE on either side - it is never
           squeezed to the space left on the chosen side, which used to leave a stub of two
           rows under an input near the bottom of the panel.

           It can only keep its size because it lives on <body> with position:fixed: inside
           the row, the root's overflow-y:auto scroll box clipped whatever did not fit, and
           the earlier fix for that clamped the list's height to the room inside the root.
           Fixed to the viewport, the only limit is the window itself, and the list flips
           above the input whenever the viewport has less than a full list's height below
           it. Width follows the input (with the CSS min-width behind it), so it lines up
           with the cell it drops from. Re-run as rows load (the first page changes the
           height from the Loading hint to the list) and on scroll / resize. */
        var CATALOG_MAX_PX = 260;   // keep in sync with .vas-so304-catalog-popover max-height (16.25em)
        function positionCatalog() {
            if (!catalog.$pop || !catalog.$pop.length) return;
            var $inp = catalog.$inp;
            if (!$inp || !$inp.length || !$inp[0].getBoundingClientRect) return;
            // The row is built BEFORE it is appended to the grid (renderRow returns it),
            // so on the first call the input is not in the document yet and cannot be
            // measured. Leave the list where it is - it is measured again a tick later
            // (resetCatalog) and when the first page of rows lands (appendCatalogRows).
            // Never close it here: resetCatalog still has to paint the Loading hint into it.
            if (!$inp.closest("body").length) return;
            if (!catalog.fixed) { positionCatalogInRow($inp); return; }   // sales document: in-row list
            var r = $inp[0].getBoundingClientRect();
            var vh = window.innerHeight || document.documentElement.clientHeight;
            var GAP = 4;   // small breathing gap from the viewport edge
            var spaceBelow = vh - r.bottom - GAP;
            var spaceAbove = r.top - GAP;
            // What the list wants to be: its content, capped at the fixed maximum.
            var natural = Math.min((catalog.$pop[0].scrollHeight || CATALOG_MAX_PX) + 2, CATALOG_MAX_PX + 2);
            // Below when it fits below; above when it does not fit below but fits above;
            // otherwise whichever side has more room. The size is the same either way.
            var above;
            if (natural <= spaceBelow) above = false;
            else if (natural <= spaceAbove) above = true;
            else above = spaceAbove > spaceBelow;
            catalog.$pop.css({
                position: "fixed",
                left: Math.round(r.left) + "px",
                width: Math.round(r.width) + "px",
                maxHeight: CATALOG_MAX_PX + "px",
                top: above ? "auto" : (Math.round(r.bottom) + "px"),
                bottom: above ? (Math.round(vh - r.top) + "px") : "auto"
            });
            catalog.$pop.toggleClass("vas-so304-catalog-popover--above", above);
        }

        /* The in-row placement a SALES document keeps: never clipped by the panel root
           (overflow-y:auto, a hard clip box). Open below by default; flip ABOVE only when
           the list can't fit below AND there is more room above. Either way the popover's
           max-height is clamped to the space actually available on the chosen side WITHIN
           the root, so it stays fully visible and every row is reachable via internal
           scroll. The --above modifier attaches it flush over the input (see CSS). */
        function positionCatalogInRow($inp) {
            var r = $inp[0].getBoundingClientRect();
            var clipTop = 0, clipBottom = window.innerHeight;
            if ($root && $root.length && $root[0].getBoundingClientRect) {
                var rr = $root[0].getBoundingClientRect();
                clipTop = Math.max(clipTop, rr.top);
                clipBottom = Math.min(clipBottom, rr.bottom);
            }
            var GAP = 4;
            var spaceBelow = clipBottom - r.bottom - GAP;
            var spaceAbove = r.top - clipTop - GAP;
            var natural = (catalog.$pop[0].scrollHeight || CATALOG_MAX_PX) + 2;
            var above;
            if (natural <= spaceBelow) above = false;
            else if (natural <= spaceAbove) above = true;
            else above = spaceAbove > spaceBelow;
            var avail = above ? spaceAbove : spaceBelow;
            var maxH = Math.min(CATALOG_MAX_PX, Math.max(avail, 0));
            catalog.$pop.css("max-height", maxH > 0 ? (maxH + "px") : "");
            catalog.$pop.toggleClass("vas-so304-catalog-popover--above", above);
        }

        /* Remove the catalog dropdown immediately (used on commit, before the row's busy
           opacity would make a still-open popover translucent). */
        function closeCatalog() {
            if (catalog.debounce) { clearTimeout(catalog.debounce); catalog.debounce = null; }
            if (catalog.$pop) { catalog.$pop.remove(); catalog.$pop = null; }
            if ($root && $root.length) $root.off("scroll.vasso304cat");
            $(window).off("resize.vasso304cat");
            document.removeEventListener("scroll", positionCatalog, true);
            catalog.$inp = null;
            catalog.results = []; catalog.loading = false;
        }

        function loadCatalogPage(inner, line, $inp, isReset) {
            if (catalog.loading || (!catalog.hasMore && !isReset)) return;
            catalog.loading = true;
            var mySeq = catalog.seq;
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/SearchCatalog",
                type: "GET", dataType: "json",
                data: { C_Order_ID: parent.C_Order_ID, query: catalog.term, pageSize: CATALOG_PAGE_SIZE, offset: catalog.offset, rowContext: JSON.stringify(compactCtx(line.values)) },
                success: function (raw) {
                    if (mySeq !== catalog.seq || !catalog.$pop) { catalog.loading = false; return; }
                    var items = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw; items = items || [];
                    var start = catalog.results.length;
                    catalog.results = catalog.results.concat(items);
                    catalog.offset += items.length;
                    catalog.hasMore = items.length === CATALOG_PAGE_SIZE;
                    catalog.loading = false;
                    appendCatalogRows(items, start);
                    if (start === 0) setHighlight(0);
                },
                error: function (err) { console.log(err); catalog.loading = false; }
            });
        }

        function appendCatalogRows(items, startIdx) {
            if (!catalog.$pop) return;
            if (startIdx === 0 && !items.length) {
                // A release order with nothing to offer: say why (no blanket order on the
                // header, or none of its lines match) rather than a bare "No matches".
                var hint = (docIsReleaseOrder() && !catalog.term)
                    ? lbl("VAS_107_NoBlanketItems", "No products or charges on the blanket order of this release")
                    : lbl("VAS_107_NoMatches", "No matches");
                var hintKey = (docIsReleaseOrder() && !catalog.term) ? "VAS_107_NoBlanketItems" : "VAS_107_NoMatches";
                catalog.$pop.html('<div class="vas-so304-catalog__hint"' + msgKeyAttr(hintKey) + '>' + esc(hint) + "</div>");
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
            var badge = it.Kind === "C" ? "charge" : "product";
            var blabel = it.Kind === "C" ? lbl("VAS_107_Charge", "Charge") : lbl("VAS_107_Product", "Product");
            // Name + type only (the key/value line is intentionally omitted to keep
            // the dropdown rows compact). Full "name (key)" stays in the tooltip.
            return '<button type="button" class="vas-so304-catalog-popover__item" data-catalog-item="true" data-idx="' + idx +
                '" title="' + esc(it.DisplayName + (it.SearchKey ? " (" + it.SearchKey + ")" : "")) + '">' +
                '<span class="vas-so304-catalog-popover__name">' + esc(it.DisplayName) + "</span>" +
                '<span class="vas-so304-badge vas-so304-badge--' + badge + '"' + msgKeyAttr(it.Kind === "C" ? "VAS_107_Charge" : "VAS_107_Product") + '>' + esc(blabel) + "</span></button>";
        }

        /* Move the highlight by class only (no rebuild) and keep it in view. */
        function setHighlight(idx) {
            if (!catalog.$pop) return;
            var n = catalog.results.length; if (!n) return;
            idx = Math.max(0, Math.min(idx, n - 1));
            catalog.highlight = idx;
            var $items = catalog.$pop.children(".vas-so304-catalog-popover__item");
            $items.removeClass("is-highlighted");
            var $sel = $items.eq(idx).addClass("is-highlighted");
            if ($sel.length && $sel[0].scrollIntoView) $sel[0].scrollIntoView({ block: "nearest" });
        }

        function commitCatalogItem(line, item) {
            var v = line.values, d = line.display;
            line._oldProductId = v.M_Product_ID || 0;   // for the Description, see setItemDescription
            // A DIFFERENT product / charge brings its own default unit (08-Oct-2026): the
            // server callout keeps any C_UOM_ID it is sent, so switching a Litre product
            // for an Each one used to leave the line in Litre. Clear the unit (and the old
            // product's base quantity) so the callout picks the new item's Sales UOM, else
            // its primary unit. Re-picking the same item keeps a unit the user chose.
            var prevId = item.Kind === "C" ? v.C_Charge_ID : v.M_Product_ID;
            if (!sameVal(prevId, item.RecordId)) {
                v.C_UOM_ID = 0; d.uomName = "";
                v.QtyOrdered = v.QtyEntered;
            }
            if (item.Kind === "C") {
                v.C_Charge_ID = item.RecordId; v.M_Product_ID = 0; v.M_AttributeSetInstance_ID = 0;
                d.chargeName = item.DisplayName; d.productName = ""; d.hasAttributeSet = false; d.attrName = "";
            } else {
                v.M_Product_ID = item.RecordId; v.C_Charge_ID = 0;
                d.productName = item.DisplayName; d.chargeName = "";
                d.hasAttributeSet = !!item.HasAttributeSet; v.M_AttributeSetInstance_ID = 0; d.attrName = "";
            }
            line._productType = (item.Kind === "C") ? "" : (item.ProductType || "");
            if (!isServiceLine(line)) clearContractValues(line);
            line._priceOverride = false;
            markDirty(line);
            editing = null;
            // Remove the dropdown NOW - the callout below marks the row busy (opacity),
            // and a still-open popover (a child of that row) would turn translucent and
            // bleed the row content through until the post-callout render() rebuilds it.
            closeCatalog();
            // Release order (B1): the blanket order line decides price / UOM / tax, and its
            // own product callout runs inside applyBlanketData - so match first; only a
            // product with no blanket line falls back to the ordinary callout.
            if (docIsReleaseOrder()) {
                matchBlanketLine(line, function (matched) {
                    var after = function () {
                        ensureRowLookups(line);
                        if (d.hasAttributeSet && !(v.M_AttributeSetInstance_ID > 0) && !attributeLocked()) openAttrDialog(line);
                        else { editing = { rowId: line.rowId, field: "description" }; render(); }
                    };
                    if (matched) afterCallouts(after);
                    else runCallout(line, item.Kind === "C" ? "C_Charge_ID" : "M_Product_ID", after);
                });
                return;
            }
            runCallout(line, item.Kind === "C" ? "C_Charge_ID" : "M_Product_ID", function () {
                // Warm the per-row UOM / tax lists for the new product / charge context.
                ensureRowLookups(line);
                if (d.hasAttributeSet) openAttrDialog(line);
                else { editing = { rowId: line.rowId, field: "description" }; render(); }
            });
        }

        function commitPrimary(line, field, newValue, fromTab) {
            // Product / Charge is a LOOKUP: a valid value is set ONLY by picking a catalog
            // row (commitCatalogItem). Text that was typed into the search box but never
            // selected from the dropdown is NOT a product/charge, so leaving the cell
            // (Tab / blur) discards it and keeps the cell on the committed record (or empty
            // on a new line). Previously the free text was kept as the display name, leaving
            // a name that no M_Product_ID / C_Charge_ID matched.
            if (fromTab) { editing = null; return; }   // advanceField owns the next field + render
            // Blur: only act while still editing THIS row's primary. If a catalog pick has
            // already advanced focus (e.g. to Description), leave that state untouched.
            if (!(editing && editing.rowId === line.rowId &&
                  (editing.field === "product" || editing.field === "charge"))) return;
            editing = null;
            render();   // repaint the cell from the committed value (revert the typed text)
        }

        /* ---------- callout host (runs the REAL framework callout) ----------
         * On Product / Charge (and UOM / attribute) change we read the changed
         * column's AD_Column.Callout (cached once in columnMeta), resolve the real
         * VIS.Model.CalloutXxx instance and invoke its method with lightweight
         * mTab / mField / ctx shims backed by THIS line + the parent order
         * context - the same GridTab contract the framework callout expects.
         * Whatever the callout writes via mTab.setValue lands in line.values.
         * If the framework callout isn't on the page we fall back to the server
         * CalcLine/RunCallout endpoint. No MOrder is rebuilt and the callout
         * code is read from cache, not re-queried each change. */
        var ID_COLS = { M_Product_ID: 1, C_Charge_ID: 1, C_UOM_ID: 1, C_Tax_ID: 1, M_AttributeSetInstance_ID: 1, C_Currency_ID: 1 };
        var PANEL_COLS = {
            M_Product_ID: 1, C_Charge_ID: 1, M_AttributeSetInstance_ID: 1, QtyOrdered: 1, QtyEntered: 1,
            C_UOM_ID: 1, PriceEntered: 1, PriceActual: 1, PriceList: 1, PriceLimit: 1, C_Tax_ID: 1,
            C_Currency_ID: 1, Discount: 1, LineNetAmt: 1, Description: 1, PrintDescription: 1, C_Order_ID: 1
        };
        // FALLBACK ONLY. The Compiere callout configured in the dictionary
        // (AD_Column.Callout -> columnMeta[col].Callout) ALWAYS takes priority (see
        // runCallout); this map is used ONLY when a pricing / amount column has NO callout
        // configured, so Attribute / Qty / UOM / Tax still recompute the SAME way a Product
        // change does (the real client CalloutOrder). CalloutOrder.Qty branches on the
        // changed column (mField.getColumnName()) and re-fetches prices via MOrder/GetPrices
        // INCLUDING the M_AttributeSetInstance_ID, so attribute-level prices apply;
        // CalloutOrder.Amt recomputes the line/tax amounts for a chosen tax (Tax would
        // RE-DETERMINE C_Tax_ID and overwrite the user's pick, so use Amt). To override any
        // of these, just set AD_Column.Callout on the column - no code change needed.
        var DEFAULT_CALLOUTS = {
            M_AttributeSetInstance_ID: "ViennaAdvantage.Model.CalloutOrder.Qty",
            QtyEntered: "ViennaAdvantage.Model.CalloutOrder.Qty; ViennaAdvantage.Model.CalloutOrder.Amt",
            QtyOrdered: "ViennaAdvantage.Model.CalloutOrder.Qty; ViennaAdvantage.Model.CalloutOrder.Amt",
            C_UOM_ID: "VAdvantage.Model.CalloutOrder.qty; VAdvantage.Model.CalloutOrder.amt",
            C_Tax_ID: "VAdvantage.Model.CalloutOrder.amt;VAdvantage.Model.CalloutTax.SetTaxExemptReason",
            PriceEntered: "VAdvantage.Model.CalloutOrder.amt;"
        };
        /* The callout string to run for a column: the Compiere callout(s) configured in the
           dictionary (AD_Column.Callout -> columnMeta[col].Callout) ALWAYS win; only when a
           column has none do we fall back to DEFAULT_CALLOUTS. The value may be a single
           callout or a ';'-separated chain across one or more classes (e.g. CalloutOrder
           + CalloutTax); resolveCallouts parses + resolves each in order. Returns null when
           neither applies (runCallout then takes the server recompute path). */
        function columnCalloutStr(column) {
            var m = columnMeta[column];
            return (m && m.Callout) || DEFAULT_CALLOUTS[column] || null;
        }

        function runCallout(line, column, done) {
            if (!parent) { if (done) done(); return; }
            var v = line.values;
            if (v.M_Product_ID <= 0 && v.C_Charge_ID <= 0) { render(); if (done) done(); return; }
            // Default qty so pricing / discount-break logic has a quantity.
            if (!(v.QtyEntered > 0)) { v.QtyEntered = 1; }
            if (!(v.QtyOrdered > 0)) { v.QtyOrdered = v.QtyEntered; }

            // Product, charge and attribute-set-instance changes always use the server
            // RunColumnCallout path. BuildCalcLine builds a transient MOrderLine via MOrder
            // so price-list lookup, UOM default and tax determination all happen in one
            // reliable round-trip. For M_AttributeSetInstance_ID specifically, the client
            // CalloutOrder.Qty reads "QtyEntered" (not "QtyOrdered") and sets QtyOrdered = 0
            // when QtyEntered is absent — and it also re-determines tax, overwriting the tax
            // already set by the product callout. Using the server path avoids both issues:
            // the server receives the current QtyOrdered and C_Tax_ID in the request and
            // preserves them (BuildCalcLine keeps the existing tax when req.C_Tax_ID > 0).
            if (column === "M_Product_ID" || column === "C_Charge_ID" || column === "M_AttributeSetInstance_ID") {
                setRowBusy(line, true);
                calloutPending++;
                runCalloutServer(line, column, function () {
                    line._busy = false;
                    render();
                    try { if (done) done(); } finally { calloutSettled(); }
                });
                return;
            }

            // Resolve the callout(s) to run - dictionary AD_Column.Callout first, else the
            // DEFAULT_CALLOUTS fallback (see columnCalloutStr).
            var calloutStr = columnCalloutStr(column);
            var chain = calloutStr ? resolveCallouts(calloutStr) : null;
            if (chain && chain.length) {
                // The framework callout runs synchronously (blocking sync AJAX), so
                // paint the row busy indicator first, then run on the next tick so
                // the spinner is actually visible while the callout executes.
                // Counted BEFORE going async so a Save in this same tick already sees the
                // callout as pending and defers (see afterCallouts).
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

        function rowSpinHtml(label, key) { return '<span class="vas-so304-row-spin"' + msgKeyAttr(key) + ' aria-label="' + esc(label || "") + '"></span>'; }

        /* Toggle a per-row spinner immediately (no full re-render, so it paints before a
           synchronous callout blocks the thread). Used for both callouts and per-row save. */
        function setRowBusy(line, on, label, labelKey) {
            line._busy = on;
            var $r = $linesBody.find('[data-rowid="' + line.rowId + '"]');
            $r.toggleClass("is-busy", on);
            $r.find(".vas-so304-row-spin").remove();
            if (on) $r.append(rowSpinHtml(label || lbl("VAS_107_Calculating", "Calculating…"), label ? labelKey : "VAS_107_Calculating"));
        }

        /* Resolve a single namespace path + class name to a constructor.
           ViennaAdvantage.* and VAdvantage.* are aliased to VIS.* so the
           standard framework callouts resolve the same as in VAS_074. Any other
           namespace (VAS, VAFAM, …) is walked on window directly. */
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

        /* Parse "Ns.Class.Method;Ns2.Class2.Method2" into resolvable callout
           instances + methods. Method match is case-insensitive (AD_Column may
           store "product" while the class exports "Product"). */
        function resolveCallouts(calloutStr) {
            var out = [];
            var parts = String(calloutStr).split(";");
            for (var i = 0; i < parts.length; i++) {
                var token = parts[i].trim();
                if (!token) continue;
                var seg = token.split(".");
                if (seg.length < 2) continue;
                var method = seg.pop();
                var cls    = seg.pop();
                var ctor   = resolveCalloutCtor(seg, cls);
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
            var mTab    = makeMTab(line);
            var mField  = makeFieldShim(line, column);
            var ctxShim = makeCalloutCtx(line);
            VAS.PanelUtil.executeCalloutChain(chain, $self.windowNo || 0, mTab, mField, ctxShim, line.values[column]);
        }

        function makeMTab(line) {
            return VAS.PanelUtil.makeMTabShim({
                getVal:       function (col)      { return fieldGet(line, col); },
                setVal:       function (col, val) { line.values[col] = val; },
                findColumn:   function (col)      { return (columnMeta[col] || PANEL_COLS[col]) ? 0 : -1; },
                getField:     function (col) {
                    var fm = columnMeta[col];
                    return (fm && fm.IsTabField) ? makeFieldShim(line, col) : null;
                },
                keyColumnName: "C_OrderLine_ID"
            });
        }
        function makeMField(column, line) { return makeFieldShim(line, column); }

        function makeFieldShim(line, col) {
            return VAS.PanelUtil.makeFieldShim({
                getVal: function (c) { return fieldGet(line, c); },
                setVal: function (c, v) { line.values[c] = v; },
                col:    col,
                meta:   columnMeta[col]
            });
        }

        function fieldGet(line, col) {
            if (col === "C_Order_ID") return parent.C_Order_ID;
            if (col === "QtyEntered") {
                var qe = lineVal(line, "QtyEntered");
                return (qe == null || qe === "") ? 0 : qe;
            }
            if (col === "QtyOrdered") {
                var qo = lineVal(line, "QtyOrdered");
                return (qo == null || qo === "") ? 0 : qo;
            }
            // Case-insensitive read: a saved line's values are keyed in DB case
            // (PostgreSQL lowercases unquoted identifiers, Oracle uppercases), which can
            // differ from the dictionary ColumnName a callout asks for - e.g. the VA106
            // TCS callout reads getValue("LineTotalAmt") / getValue("VA106_TaxCollectedAtSource_ID").
            var v = lineVal(line, col);
            if (v === undefined) return null;
            // An unset FK reads as null (live GridTab semantics) - our line VO stores
            // unset ids as 0, but the framework callouts test `getValue(col) != null`
            // for exclusivity (e.g. Charge clears itself if M_Product_ID isn't null);
            // `0 != null` would wrongly wipe C_Charge_ID. Coerce only FK (*_ID) zeros,
            // never numeric amounts (Qty / Price 0 must stay 0).
            if (v === 0 && col.length > 3 && col.slice(-3) === "_ID") return null;
            return v;
        }

        /* ctx shim: resolves the header / line context keys the callout reads and
           captures setContext into a scratch bag. Handles single-arg (#GLOBAL)
           and (windowNo, key) forms. */
        function makeCalloutCtx(line) {
            var scratch = {};
            function resolve(key) {
                if (key == null) return "";
                key = String(key);
                if (key.charAt(0) === "#") key = key.substring(1);
                switch (key) {
                    case "C_Order_ID": return parent.C_Order_ID || 0;
                    case "M_Product_ID": return line.values.M_Product_ID || 0;
                    case "C_Charge_ID": return line.values.C_Charge_ID || 0;
                    case "C_UOM_ID": return line.values.C_UOM_ID || 0;
                    case "M_AttributeSetInstance_ID": return line.values.M_AttributeSetInstance_ID || 0;
                    // header values: the tab's current value while the header is unsaved (hdr)
                    case "M_PriceList_ID": return hdr("M_PriceList_ID") || 0;
                    case "C_BPartner_ID": return hdr("C_BPartner_ID") || 0;
                    case "C_BPartner_Location_ID": return hdr("C_BPartner_Location_ID") || 0;
                    case "AD_Org_ID": return hdr("AD_Org_ID") || 0;
                    case "AD_Client_ID": return parent.AD_Client_ID || 0;
                    case "M_Warehouse_ID": return hdr("M_Warehouse_ID") || 0;
                    case "DateOrdered": return dateStr(hdr("DateOrdered"));
                    case "IsSOTrx": return hdrBool("IsSOTrx") ? "Y" : "N";
                    case "IsSalesQuotation": return parent.IsSalesQuotation ? "Y" : "N";
                    case "IsBlanketTrx": return parent.IsBlanketTrx ? "Y" : "N";
                    case "IsReturnTrx": return parent.IsReturnTrx ? "Y" : "N";
                    default: return (scratch[key] != null) ? scratch[key] : "";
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

        // VAI154: a date as the browser's culture writes it; yyyy-mm-dd is read as a local date
        function fmtDateDisplay(d) {
            if (!d) return "";
            var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d));
            var dt = (d instanceof Date) ? d : (m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(d));
            if (isNaN(dt.getTime())) return String(d).slice(0, 10);
            return dt.toLocaleDateString(window.navigator.language, { day: "2-digit", month: "short", year: "numeric" });
        }

        function dateStr(d) {
            if (!d) return "";
            var dt = (d instanceof Date) ? d : new Date(d);
            if (isNaN(dt.getTime())) return String(d).slice(0, 10);
            var m = dt.getMonth() + 1, day = dt.getDate();
            return dt.getFullYear() + "-" + (m < 10 ? "0" + m : m) + "-" + (day < 10 ? "0" + day : day);
        }

        /* Coerce id / price fields the callout may have written as null / string. */
        function sanitizeLine(line) {
            var v = line.values;
            for (var col in ID_COLS) if (ID_COLS.hasOwnProperty(col)) v[col] = parseInt(v[col], 10) || 0;
            v.PriceEntered = parseNum(v.PriceEntered);
            if (v.QtyEntered != null && v.QtyEntered !== "") v.QtyEntered = parseNum(v.QtyEntered);
            // QtyOrdered is the base-UOM quantity after UOM conversion. Callouts may write it
            // as a converted value; keep it as a numeric scratch for callouts that read it back.
            // The display column is QtyEntered (user-entered UOM quantity), not QtyOrdered.
            if (v.QtyOrdered != null && v.QtyOrdered !== "") v.QtyOrdered = parseNum(v.QtyOrdered);
        }

        /* Refresh display labels + product/charge exclusivity after the callout. */
        function applyCalloutReadback(line) {
            var v = line.values, d = line.display;
            if (v.M_Product_ID > 0) d.chargeName = "";
            else if (v.C_Charge_ID > 0) d.productName = "";
            d.uomName = uomName(v.C_UOM_ID) || d.uomName;
            d.taxName = v.C_Tax_ID > 0 ? (taxName(v.C_Tax_ID) || d.taxName) : "";
            line.dirty = true;
        }
        // VAI154: decimals of a quantity = C_UOM.StdPrecision of the line's unit (2 only while the unit is not known)
        function qtyPrec(line) {
            var id = +line.values.C_UOM_ID, lists = [line._lk && line._lk.uom, uomList];
            for (var k = 0; k < lists.length; k++)
                for (var i = 0; lists[k] && i < lists[k].length; i++) {
                    var u = lists[k][i];
                    if (+u.C_UOM_ID === id && u.StdPrecision != null) return +u.StdPrecision;
                }
            return 2;
        }

        function uomName(id) { for (var i = 0; i < uomList.length; i++) if (uomList[i].C_UOM_ID === id) return uomList[i].Name; return ""; }
        function taxName(id) { for (var i = 0; i < taxList.length; i++) if (taxList[i].C_Tax_ID === id) return taxList[i].Name; return ""; }

        /* Server fallback: the original CalcLine/RunCallout path, used only when
           the framework callout isn't loaded on the page. */
        function runCalloutServer(line, trigger, done) {
            var v = line.values;
            // A new product / charge takes its OWN tax (06-Oct-2026): BuildCalcLine keeps any
            // C_Tax_ID it is sent, so changing the product of a saved line used to re-price
            // it but leave the previous product's tax. Send none so the server re-determines it.
            var newItem = trigger === "M_Product_ID" || trigger === "C_Charge_ID";
            var oldProductId = line._oldProductId || 0;
            // Picking the same product again keeps a Description the user has changed.
            var keepDescription = !!line._keepDescription ||
                (!!v.Description && v.M_Product_ID > 0 && sameVal(oldProductId, v.M_Product_ID));
            if (newItem) line._oldProductId = null;
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/RunCallout",
                type: "GET", dataType: "json",
                data: {
                    C_Order_ID: parent.C_Order_ID, TriggerColumn: trigger,
                    M_Product_ID: v.M_Product_ID || 0, C_Charge_ID: v.C_Charge_ID || 0,
                    M_AttributeSetInstance_ID: v.M_AttributeSetInstance_ID || 0,
                    QtyEntered: v.QtyEntered || 0, QtyOrdered: v.QtyOrdered || 0, C_UOM_ID: v.C_UOM_ID || 0,
                    PriceEntered: v.PriceEntered || 0, PriceOverride: !!line._priceOverride,
                    // Discount 0 (06-Oct-2026): the line's Discount is the list-price
                    // discount already inside the price (see lineGross); sending it made
                    // the server's ApplyDiscount take it off PriceActual a second time.
                    C_Tax_ID: newItem ? 0 : (v.C_Tax_ID || 0), Discount: 0,
                    OldProduct_ID: newItem ? oldProductId : 0
                },
                success: function (raw) {
                    var res = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (res && newItem) setItemDescription(line, res, keepDescription);
                    if (res) applyPatch(line, res);
                    render(); if (done) done();
                },
                error: function (err) { console.log(err); render(); if (done) done(); }
            });
        }

        /* 31-Dec-2026: a picked product brings its description into the line (sales quotation and
           sales order; the server sends it for sales lines only). A product without one keeps the
           text the user typed, but not the description of the product it replaces. */
        function setItemDescription(line, res, keep) {
            var vals = res.Values || {}, v = line.values;
            if (keep) { delete vals.Description; return; }
            if (vals.Description || !res.OldDescription) return;   // applyPatch writes the new one
            var plain = function (s) { return String(s || "").replace(/\r\n/g, "\n"); };   // the cell editor drops the \r
            if (plain(v.Description) === plain(res.OldDescription)) v.Description = "";
        }

        function applyPatch(line, res) {
            var v = line.values, d = line.display;
            var vals = res.Values || {}, disp = res.Display || {};
            for (var col in vals) {
                if (!vals.hasOwnProperty(col)) continue;
                if (col === "PriceEntered" && line._priceOverride) continue;
                // Tax category is determined by the product / BPartner, not by the entered
                // price. When the user manually overrides the price, preserve the existing
                // C_Tax_ID so that only amounts (LineNetAmt / TaxAmt / LineTotalAmt /
                // PriceActual) are updated by the callout result.
                if (col === "C_Tax_ID" && line._priceOverride) continue;
                // Case-insensitive write: a saved line keys columns in DB case (PG lowercases,
                // e.g. "pricelist") which won't match the dictionary-cased "PriceList" the
                // callout returns, so a direct v[col]= would silently drop PriceList etc.
                setLineVal(line, col, vals[col]);
            }
            if (disp.uomName != null) d.uomName = disp.uomName;
            // Don't let a price-override callout blank the tax display name — tax is set
            // by product selection, not by price entry.
            if (disp.taxName != null && !line._priceOverride) d.taxName = disp.taxName;
            markDirty(line);
        }

        /* ---------- AD_Column validation ----------
         * Driven by the cached columnMeta. A column flagged IsMandatory in
         * AD_Column must hold a value before the line can be saved. Returns the
         * first violation (column + message) or null. */
        function isMandatory(col) { var m = columnMeta[col]; return !!(m && m.IsMandatory); }
        /* AD_Column.FieldLength for a column (0 when unknown) - caps text input length. */
        function colFieldLength(col) { var m = columnMeta[col]; return (m && +m.FieldLength) || 0; }
        /* The dictionary's caption for a column (AD_Field / AD_Column Name), for messages.
           The "Required: ..." validation used to print the COLUMN NAME (e.g. "C_Tax_ID"),
           which the user never sees anywhere else on the screen. */
        function colLabel(col) {
            var m = columnMeta[col] || columnMeta[columnNameByLc[String(col).toLowerCase()]];
            return (m && m.Name) || col;
        }
        /* "Required: <field>" — one wording for every mandatory-field failure. Purchase
           orders name the field; a sales document keeps naming the column as before. */
        function requiredMsg(col) { return lbl("VAS_107_FieldRequired", "Required") + ": " + colLabel(col); }   // every screen: never a raw column name

        /* ---------- AD_Column read-only logic ----------
         * A field is read-only when AD_Field.IsReadOnly is set or the column's
         * AD_Column.ReadOnlyLogic evaluates true for the line. The logic grammar
         * mirrors the framework Evaluator: comparison tuples "@token@<op>value"
         * (op = =, !, ^, <, >) joined by & (AND) / | (OR); @tokens@ resolve from the
         * line values first, then the order header / document context. */
        /* Columns the panel always shows read-only, whatever the dictionary says: they are
           stamped by the process that produced the line (drop-shipment flag set by
           OrderPOCreate, MRP plan run stamped by the planning run), so editing them here
           would break the link back to the document that created the line. Project Phase
           (06-Oct-2026) is read-only as on the order's Lines tab. */
        var FORCED_READONLY_COLS = { IsDropShip: 1, VAMRP_PlanRun_ID: 1, C_ProjectPhase_ID: 1 };

        function isColumnReadOnly(line, col) {
            if (FORCED_READONLY_COLS[col]) return true;
            // (Release orders no longer lock Product / Charge - since 23-Sep-2026 it is
            // picked in the cell from the blanket order's own products; see B1.)
            // Drafted / In Progress order: Product / Charge stays selectable on new AND
            // saved lines, on every screen, whatever the dictionary's IsReadOnly /
            // ReadOnlyLogic says (23-Sep-2026; In Progress added 30-Sep-2026 - the
            // dictionary locked the product on an In Progress order). Any other status
            // keeps the dictionary's rule.
            if ((col === "M_Product_ID" || col === "C_Charge_ID") && docAllowsProductChange()) return false;
            // C_UOM_ID: always read-only for charge lines (default UOM is auto-assigned).
            // For product lines: editable until saved, then locked.
            if (col === "C_UOM_ID" && line && line.values) {
                if ((line.values.C_Charge_ID || 0) > 0) return true;
                return (line.values.C_OrderLine_ID || 0) > 0;
            }
            // QtyEntered/QtyOrdered must remain editable whenever the panel is editable;
            // the DB ReadOnlyLogic (e.g. @Processed@=Y) is guarded at the header level
            // by panelEditable() in startEdit, so we skip column-level locking here -
            // except on a Contract line (19-Oct-2026): its quantity follows the contract
            // (cycles x quantity per cycle), so it is read-only while Contract is ticked.
            if (col === "QtyEntered" || col === "QtyOrdered") return isContractLine(line);
            // A saved product line of a release against a price-controlled blanket order
            // (VAS_ControlType PRC / PAQ) keeps its price: MOrderLine.BeforeSave refuses the
            // update with "PriceCantChange" otherwise (09-Oct-2026).
            if (col === "PriceEntered" && blanketPriceFixed(line)) return true;
            var m = columnMeta[col];
            if (!m) return false;
            if (m.IsReadOnly) return true;
            // A NON-UPDATEABLE column (AD_Column.IsUpdateable = 'N') is filled on a new line
            // and locked once the line is saved - the framework's own rule on the Lines tab
            // (06-Oct-2026: the Order Line reference stayed editable here after save).
            if (m.IsUpdateable === false && line && line.values && (+line.values.C_OrderLine_ID || 0) > 0) return true;
            // VAS163 2026-12-29: the Contract box is open for a service product, saved or not. The
            // dictionary logic reads values an unsaved line does not have, which locked it until save.
            if (col === "IsContract" && isServiceLine(line)) return false;
            return !!(m.ReadOnlyLogic && evalLogic(line, m.ReadOnlyLogic));
        }
        /* The line's Contract box (IsContract) is ticked. A saved line's bag holds 'Y' /
           'N'; the modal's checkbox writes a boolean. */
        function isContractLine(line) {
            if (!line || !line.values) return false;
            var v = lineVal(line, "IsContract");
            return v === true || v === "Y" || v === "true";
        }
        /* The line holds a product of type Service (M_Product.ProductType = 'S'). */
        function isServiceLine(line) {
            return !!(line && line.values) && (+line.values.M_Product_ID || 0) > 0
                && $.trim(line._productType || "").toUpperCase() === "S";
        }
        /* VAS163 2026-12-29: mandatory while Contract is ticked, as on the Lines tab. */
        var CONTRACT_REQUIRED_COLS = ["C_Frequency_ID", "StartDate"];
        /* The product is no longer a service: only a service line can be a contract, and its box
           is locked from here on, so the contract values go with the old product (the Lines tab's
           product callout clears them too). */
        function clearContractValues(line) {
            if (!isContractLine(line)) return;
            if (!line._dynTouched) line._dynTouched = {};
            var cols = ["IsContract", "C_Frequency_ID", "NoofCycle", "QtyPerCycle", "StartDate", "EndDate"];
            for (var i = 0; i < cols.length; i++) {
                if (!columnMeta[cols[i]]) continue;
                setLineVal(line, cols[i], cols[i] === "IsContract" ? "N" : null);
                line._dynTouched[cols[i]] = true;
            }
        }
        var FIELD_COL = { product: "M_Product_ID", charge: "C_Charge_ID", uom: "C_UOM_ID", tax: "C_Tax_ID", quantity: "QtyEntered", price: "PriceEntered", description: "Description" };
        /* The server's IsBlanketPriceFixed (release document, blanket order PRC / PAQ),
           for a SAVED PRODUCT line - the framework forces a new line's price from the
           blanket itself and does not check charge lines. */
        function blanketPriceFixed(line) {
            return !!(parent && parent.IsBlanketPriceFixed) && !!(line && line.values)
                && (+line.values.C_OrderLine_ID || 0) > 0 && (+line.values.M_Product_ID || 0) > 0;
        }
        function fieldReadOnly(line, field) {
            var col = FIELD_COL[field];
            return col ? isColumnReadOnly(line, col) : false;
        }
        /* Dynamic mandatory evaluation for Additional-Info modal fields. Mirrors VAS_074.
           Conditional ones: the Blanket Order Line on a release, and Billing Frequency /
           Start Date on a contract line. */
        function dynMandatory(line, m) {
            if (!m) return false;
            // A release line MUST name the blanket order line it releases: the product,
            // quantity and price all come from it, and the framework validates the
            // release against it on save. Mandatory here whatever the dictionary says.
            if (docIsReleaseOrder() && isBlanketLineCol(m.ColumnName)) return true;
            if ($.inArray(m.ColumnName, CONTRACT_REQUIRED_COLS) >= 0 && docIsSalesOrder() && isContractLine(line)) return true;
            return !!m.IsMandatory;
        }
        /* The blanket-release link column, compared case-insensitively - a saved line's
           keys are DB-cased (PostgreSQL lowercases, Oracle uppercases). */
        var BLANKET_LINE_COL = "C_OrderLine_Blanket_ID";
        function isBlanketLineCol(col) { return String(col || "").toLowerCase() === BLANKET_LINE_COL.toLowerCase(); }
        /* Read a login/global token from the live framework context (VIS.Env / VIS.context).
           The 1-arg getContext(name) reads the GLOBAL bag where $/# tokens (e.g. the
           accounting-element flags $Element_*) live. Returns "" when absent / unavailable. */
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
           else from the current line then the order header. A not-found login token
           resolves to "" (empty) - matching the framework evaluator - so the comparison
           evaluates (a ='Y' gate fails -> field hidden) instead of defaulting to show. */
        function logicCtxVal(line, key) {
            key = String(key);
            if (key.charAt(0) === "$" || key.charAt(0) === "#") {
                // Accounting-element flags ($Element_OT/PJ/...) and other login/global tokens
                // are set into the LIVE framework context (VIS.Env) at window load - the same
                // source the framework's own display-logic evaluator reads - so resolve from
                // there FIRST. The server session ctx does not reliably carry these, so the
                // server-sent parent.LoginContext is only a fallback.
                var fv = frameworkGlobalCtxVal(key);
                if (fv !== null && fv !== undefined && fv !== "") return String(fv);
                var lc = (parent && parent.LoginContext) || {};
                if (lc.hasOwnProperty(key)) return String(lc[key]);
                var bare = key.replace(/^[#$]/, "");
                if (lc.hasOwnProperty(bare)) return String(lc[bare]);
                // Not found -> empty string (NOT null), matching the framework evaluator: an
                // unresolved login token evaluates as "" so e.g. @$Element_MC@='Y' becomes
                // "" = 'Y' -> false -> the field is HIDDEN (treated as "N"), rather than the
                // tuple defaulting to SHOW. Login/global gates fail CLOSED when absent.
                return "";
            }
            // @ProductType@ (e.g. the Contract box's ReadOnlyLogic) is the window's
            // product-callout value: the panel keeps it in line._productType, set on every
            // product pick. A line not saved yet has no ProductType in its bag, so the token
            // read "" and the Contract box stayed locked for a service product until the
            // line was saved (19-Oct-2026); a saved line's bag can also be stale after a
            // product change. _productType is right in both cases.
            if (key.toLowerCase() === "producttype" && line && line._productType !== undefined) return String(line._productType || "");
            var rv = lineVal(line, key);
            if (rv !== undefined && rv !== null && rv !== "") return String(rv);
            switch (key) {
                case "C_Order_ID": return String((parent && parent.C_Order_ID) || 0);
                case "M_PriceList_ID": return String(hdr("M_PriceList_ID") || 0);
                case "C_BPartner_ID": return String(hdr("C_BPartner_ID") || 0);
                case "C_BPartner_Location_ID": return String(hdr("C_BPartner_Location_ID") || 0);
                case "C_Currency_ID": return String(hdr("C_Currency_ID") || 0);
                case "AD_Org_ID": return String(hdr("AD_Org_ID") || 0);
                case "AD_Client_ID": return String((parent && parent.AD_Client_ID) || 0);
                case "IsSOTrx": return hdrBool("IsSOTrx") ? "Y" : "N";
                case "IsSalesQuotation": return (parent && parent.IsSalesQuotation) ? "Y" : "N";
                case "IsBlanketTrx": return (parent && parent.IsBlanketTrx) ? "Y" : "N";
                case "IsReturnTrx": return (parent && parent.IsReturnTrx) ? "Y" : "N";
                case "IsTaxIncluded": return hdrBool("IsTaxIncluded") ? "Y" : "N";
                case "Processed": return (parent && parent.Processed) ? "Y" : "N";
                case "DocStatus": return (parent && parent.DocStatus) || "";
                default: break;
            }
            // Header columns the order line's DisplayLogic names as tokens
            // (@C_Order_Blanket@, @BlanketOrderType@, @Ref_C_Order_ID@, @VAS_OrderType@).
            // The server omits a column that is NULL on the order, so an absent key
            // resolves to "" - which the evaluator reads as null for "@x@=null" and as
            // non-numeric (hence false) for "@x@>0". That is exactly the dictionary's
            // intent, and it is why these fields could never be judged visible while the
            // tokens were unresolvable.
            var lg = (parent && parent.LogicContext) || {};
            if (lg.hasOwnProperty(key)) return String(lg[key]);
            var lc = String(key).toLowerCase();
            for (var k in lg) if (lg.hasOwnProperty(k) && String(k).toLowerCase() === lc) return String(lg[k]);
            return "";
        }
        function evalLogic(line, logic, dflt) {
            return VAS.PanelUtil.evalLogic(
                function (key) { return logicCtxVal(line, key); },
                logic, dflt
            );
        }

        /* ---------- dynamic "more" fields (tab fields not on the panel grid) ----------
         * Renders the C_OrderLine tab fields that are NOT one of the fixed panel
         * columns as proper controls in the "..." popover, by AD_Reference_ID. Each
         * honours read-only logic (isColumnReadOnly), runs the column callout on change
         * when one is configured, enforces AD_Val_Rule (FK lookups, server-side) and is
         * covered by the mandatory check in validateLine. Values live in line.values and
         * persist through the existing generic column save. */
        /* Curated "Additional Info" columns shown in the "..." modal, in this order.
           To add a field, append its column name here with the section it belongs to
           (`grp`, a MORE_FIELD_GROUPS id) and an optional `when` condition. A column
           missing from the dictionary (e.g. a module's columns when the module isn't
           installed) is silently skipped.

           A column may be listed TWICE with complementary `when`s so it sits in a
           different section per document (additionalInfoColumns keeps the first entry
           that applies). The list must stay ordered section by section for any ONE
           document - the modal appends fields in this order and a section header owns
           the fields that follow it up to the next header (applyGroupCollapse). */
        var ADDITIONAL_INFO_FIELDS = [
            // --- Dimensions ---
            // One order on EVERY screen (23-Sep-2026): Organization Unit, Campaign,
            // Project, Project Phase, Billing Code - and only here, never under References
            // (the 18-Sep sales-order placement under References is withdrawn). Each still
            // follows its own dictionary DisplayLogic (Billing Code = Activity, typically
            // gated on the accounting schema's Activity element).
            { col: "AD_OrgTrx_ID",      grp: "dim" },
            { col: "C_Campaign_ID",     grp: "dim" },
            { col: "C_Project_ID",      grp: "dim" },
            { col: "C_ProjectPhase_ID", grp: "dim" },
            { col: "C_Activity_ID",     grp: "dim" },
            { col: "VAS_Opportunity_ID", grp: "dim" },
            // --- Contract (SALES ORDERS only: IsSOTrx = 'Y' and not a quotation).
            // Contract billing is raised against the customer document, so these never
            // belong on a purchase order or a quotation. Each field still carries its own
            // AD_Field DisplayLogic, which applyDynDisplay runs after the control is
            // built, so the dictionary can narrow this further. ---
            { col: "IsContract",     grp: "contract", when: "salesOrder" },
            { col: "C_Frequency_ID", grp: "contract", when: "salesOrder" },   // "Billing Frequency"
            { col: "NoofCycle",      grp: "contract", when: "salesOrder" },
            { col: "QtyPerCycle",    grp: "contract", when: "salesOrder" },
            { col: "StartDate",      grp: "contract", when: "salesOrder" },
            { col: "EndDate",        grp: "contract", when: "salesOrder" },
            // --- References ---
            // Blanket release link ("Order Line"). It records which BLANKET order line the
            // release came from, so it is meaningless on a quotation - a quotation is never
            // a release against a blanket. Real orders only (purchase and sales): shown
            // where the header names a blanket order (@C_Order_Blanket@>0, see
            // DISPLAY_LOGIC_OVERRIDES) or on a release order, and MANDATORY on a release
            // (dynMandatory).
            { col: "C_OrderLine_Blanket_ID", grp: "ref", when: "order" },
            // A_Asset_ID excluded per design.
            { col: "VA106_TaxCollectedAtSource_ID", grp: "ref", when: "va106_" },
            { col: "VA106_TCSAmount",               grp: "ref", when: "va106_" },
            // Drop Shipment, read-only: stamped by the process that raised the line, never
            // entered by hand (see FORCED_READONLY_COLS). SALES ORDER only (23-Sep-2026 -
            // no longer on a purchase order or a quotation), and only when the LINE's own
            // Drop Shipment box is ticked (06-Oct-2026; it used to follow the header flag).
            { col: "IsDropShip",       grp: "ref", when: "salesOrderDropShipLine" }
            // Plan Run (VAMRP_PlanRun_ID) and Original PO Line (Ref_C_Orderline_ID) were
            // dropped from References on 16-Sep-2026, and Quotation Line
            // (C_Quotation_Line_ID) on 17-Sep-2026: each is stamped by the process that
            // raises the line and read nowhere in this panel.
        ];

        /* ---------- screen context (23-Sep-2026) ----------
           THE one place that says which screen this panel is on. Every screen-specific
           rule goes through getPanelContext() - via the docIs* helpers below - and never
           through a window name or id. The decision itself is made once, on the server
           (VAS_304_SalesOrderBottomModel.ResolvePanelContext), from the order's
           IsSOTrx and its document type's DocBaseType + DocSubTypeSO (OB / ON = quotation),
           and arrives as parent.PanelContext. The fallback below only covers a response
           without it (an older server). */
        var PANEL_CTX = { SALES_ORDER: "SALES_ORDER", PURCHASE_ORDER: "PURCHASE_ORDER", SALES_QUOTATION: "SALES_QUOTATION" };
        function getPanelContext() {
            if (!parent) return null;
            if (parent.PanelContext && PANEL_CTX[parent.PanelContext]) return parent.PanelContext;
            if (!parent.IsSOTrx) return PANEL_CTX.PURCHASE_ORDER;
            return parent.IsSalesQuotation ? PANEL_CTX.SALES_QUOTATION : PANEL_CTX.SALES_ORDER;
        }

        /* Document-kind helpers for the Additional-Info `when` conditions - thin readers of
           getPanelContext(). The panel is bound to one order, so they depend on the header
           only, not on the line. */
        function docIsPurchase()   { return getPanelContext() === PANEL_CTX.PURCHASE_ORDER; }
        /* A sales quotation / proposal. */
        function docIsQuotation()  { return getPanelContext() === PANEL_CTX.SALES_QUOTATION; }
        /* A real sales ORDER. */
        function docIsSalesOrder() { return getPanelContext() === PANEL_CTX.SALES_ORDER; }
        /* Any real ORDER - sales OR purchase - but never a quotation. A purchase order
           cannot be flagged IsSalesQuotation, so this is simply "not a quotation". */
        function docIsOrder()      { return !docIsQuotation(); }
        /* The ORDER HEADER is flagged as a drop shipment (C_Order.IsDropShip = 'Y'). */
        function docIsDropShip()   { return !!(parent && parent.IsDropShip); }
        /* A RELEASE order of either side - purchase or SALES (17-Sep-2026): the sales-order
           round gave a release sales order the same blanket-line flow. Quotations never. */
        function docIsReleaseOrder() { return docIsOrder() && !!(parent && parent.IsReleaseDoc); }
        /* The corrections that were purchase-only on 16-Sep-2026 apply to a real SALES
           ORDER as well since 17-Sep-2026 (IsSOTrx = 'Y' and not a quotation): every
           gate that used docIsPurchase() for them now uses this. A quotation keeps the
           behaviour it had. */
        function docIsRealOrder()  { return docIsPurchase() || docIsSalesOrder(); }

        /* Whether a conditional group applies to this line. */
        function dynCondMet(line, when) {
            if (!when) return true;
            // (purchase / purchaseDropShip / releasePO - purchase-order only - were removed
            // in the 24-Sep-2026 split; nothing in this panel asks for them.)
            // Any real order (purchase or sales) whose header carries the drop-shipment flag.
            if (when === "orderDropShip") return docIsRealOrder() && docIsDropShip();
            // Sales order whose header carries the drop-shipment flag (D1).
            if (when === "salesOrderDropShip") return docIsSalesOrder() && docIsDropShip();
            // Sales order line whose own Drop Shipment box is ticked (06-Oct-2026). With no
            // line in hand (groupCols) the answer is "may apply"; the per-line pass in
            // additionalInfoColumns settles it.
            if (when === "salesOrderDropShipLine") {
                if (!docIsSalesOrder()) return false;
                if (!line || !line.values) return true;
                var ds = String(lineVal(line, "IsDropShip") == null ? "" : lineVal(line, "IsDropShip"));
                return ds === "Y" || ds === "true" || ds === "1";
            }
            // Release order of either side.
            if (when === "releaseOrder") return docIsReleaseOrder();
            // Sales order that is not a quotation (IsSOTrx = 'Y' AND IsSalesQuotation = 'N').
            if (when === "salesOrder") return docIsSalesOrder();
            // Its exact complement - a purchase order or a quotation - so a column listed
            // under both lands in exactly one section whatever the document is.
            if (when === "notSalesOrder") return !docIsSalesOrder();
            // Any SALES-side document (IsSOTrx = 'Y') - sales order OR quotation.
            if (when === "sales") return !!(parent && parent.IsSOTrx);
            // A quotation only (IsSOTrx = 'Y' AND IsSalesQuotation = 'Y'). The exact
            // complement of "order", so a column listed under both lands in exactly one
            // group whatever the document is.
            if (when === "quotation") return docIsQuotation();
            // Any real order, sales or purchase - excludes quotations only.
            if (when === "order") return docIsOrder();
            if (when === "svcExpenseOrCharge") {
                // groupCols asks about the DOCUMENT with no line in hand; a line-level
                // condition cannot be decided there, so answer "may apply" and let the
                // per-line pass in additionalInfoColumns settle it.
                if (!line || !line.values) return true;
                if (line.values.C_Charge_ID > 0) return true;          // charge line
                var pt = line._productType || "";
                return pt === "S" || pt === "E";                        // Service / Expense product
            }
            if (when === "vafam") return !!columnMeta["VAFAM_IsAssetRelated"];   // module installed
            // VA106 (Tax Collected at Source) - shown only when the module is installed
            // (the TCS column is present in the dictionary). The field's own
            // AD_Field.DisplayLogic (e.g. sales-only) is still applied separately.
            if (when === "va106_") return !!columnMeta["VA106_TaxCollectedAtSource_ID"];
            return true;
        }

        /* ---------- collapsible field groups (Additional Info modal) ----------
           Reusable full-row section headers injected before the first field of each
           section. A group owns the sibling fields between its header and the next
           header; the header's Show More/Less toggle collapses/expands them. Add an object
           here to add another group: `id` = the `grp` tag its fields carry in
           ADDITIONAL_INFO_FIELDS, `key`/`def` = AD_Message key + English fallback,
           `collapsed` = initial collapsed state.

           Membership is the field's own `grp` tag (18-Sep-2026), not a range between
           anchor columns: a column can then sit in one section on a sales order and in
           another on a purchase order or quotation (Org Unit, Project, Billing Code), which
           an anchor range - resolved from the column's FIRST listing - could not express. */
        var MORE_FIELD_GROUPS = [
            // "Dimensions" (plural, 17-Sep-2026) - its own key, so a site that seeded the
            // old singular wording is not left showing it.
            { id: "dim",      key: "VAS_107_GrpDimensions", def: "Dimensions", collapsed: false },
            { id: "contract", key: "VAS_107_GrpContract",   def: "Contract",   collapsed: false },
            { id: "ref",      key: "VAS_107_GrpReferences", def: "References", collapsed: false }
        ];
        // Per-group collapsed state; persists across modal re-opens in the same session.
        var moreGroupCollapsed = {};

        /* All ColumnNames owned by group gi, in modal order. Specs that do not apply to
           THIS document are skipped, so a group only ever claims fields the modal
           actually built: a column listed under two groups with complementary `when`
           conditions is claimed by the one it is rendered in, never by the other. */
        function groupCols(gi) {
            var id = MORE_FIELD_GROUPS[gi].id, out = [];
            for (var k = 0; k < ADDITIONAL_INFO_FIELDS.length; k++) {
                var spec = ADDITIONAL_INFO_FIELDS[k];
                if (spec.grp !== id) continue;
                if (!dynCondMet(null, spec.when)) continue;
                out.push(spec.col);
            }
            return out;
        }

        /* Idempotently (re)insert every group header before the first field it owns that is
           actually present in the DOM, then apply the collapse state. */
        function applyFieldGroups($body) {
            if (!$body || !$body.length) return;
            $body.children(".vas-so304-fldgrp").remove();
            for (var g = 0; g < MORE_FIELD_GROUPS.length; g++) {
                var grp = MORE_FIELD_GROUPS[g];
                var owned = groupCols(g), $anchor = null;
                for (var oc = 0; oc < owned.length; oc++) {
                    var $f = $body.children('[data-col="' + owned[oc] + '"]');
                    if ($f.length) { $anchor = $f; break; }
                }
                if (!$anchor) continue;
                var collapsed = (grp.id in moreGroupCollapsed) ? moreGroupCollapsed[grp.id] : !!grp.collapsed;
                $anchor.before(
                    '<div class="vas-so304-fldgrp" data-grp="' + grp.id + '"' + (collapsed ? ' data-collapsed="1"' : "") + '>' +
                    '<span class="vas-so304-fldgrp-name"' + msgKeyAttr(grp.key) + '>' + esc(lbl(grp.key, grp.def)) + "</span>" +
                    '<button type="button" class="vas-so304-fldgrp-toggle" data-act="fldgrp-toggle">' +
                    '<span class="vas-so304-fldgrp-txt"' + msgKeyAttr(collapsed ? "VAS_107_ShowMore" : "VAS_107_ShowLess") + '>' + esc(collapsed ? lbl("VAS_107_ShowMore", "Show More") : lbl("VAS_107_ShowLess", "Show Less")) + "</span>" +
                    '<svg class="vas-so304-fldgrp-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 15 12 9 18 15"/></svg>' +
                    "</button></div>");
            }
            applyGroupCollapse($body);
            syncGroupHeaders($body);
        }

        /* Hide/show each group's member fields per the header's collapsed state. */
        function applyGroupCollapse($body) {
            $body.children(".vas-so304-fldgrp").each(function () {
                var $hdr = $(this);
                $hdr.nextUntil(".vas-so304-fldgrp").toggleClass("vas-so304-grp-collapsed", $hdr.attr("data-collapsed") === "1");
            });
        }

        /* Hide a section header whose every owned field is hidden by DisplayLogic. */
        function syncGroupHeaders($body) {
            if (!$body || !$body.length) return;
            $body.children(".vas-so304-fldgrp").each(function () {
                var $hdr = $(this);
                var live = $hdr.nextUntil(".vas-so304-fldgrp", "[data-col]").not(".vas-so304-dyn-hidden").length;
                $hdr.toggleClass("vas-so304-fldgrp-empty", !live);
            });
        }

        /* Flip one group's collapsed state (triggered by its Show More/Less button). */
        function toggleFieldGroup($hdr) {
            if (!$hdr || !$hdr.length) return;
            var collapsed = $hdr.attr("data-collapsed") !== "1";
            $hdr.attr("data-collapsed", collapsed ? "1" : "0");
            moreGroupCollapsed[$hdr.attr("data-grp")] = collapsed;
            $hdr.find(".vas-so304-fldgrp-txt").text(collapsed ? lbl("VAS_107_ShowMore", "Show More") : lbl("VAS_107_ShowLess", "Show Less"))
                .attr("data-msgkey", collapsed ? "VAS_107_ShowMore" : "VAS_107_ShowLess");
            applyGroupCollapse($hdr.closest(".vas-so304-more-grid"));
        }

        /* Returns true when the module that owns columnName is installed.
           System-prefix columns (AD_, C_, M_, VAS_, VIS_, etc.) are always considered
           installed. Non-system prefixes (e.g. "VA106_") must appear in installedModulePrefixes,
           which is built from the server column list — columns whose module is not installed
           are stripped server-side by Env.IsModuleInstalled before reaching the client. */
        function isModuleInstalled(columnName) {
            if (!columnName) return true;
            var idx = columnName.indexOf("_");
            if (idx <= 0) return true;
            var prefix = columnName.substring(0, idx + 1);
            if (SYSTEM_PREFIXES[prefix.toUpperCase()]) return true;
            return !!installedModulePrefixes[prefix];
        }

        /* Curated CANDIDATE column metas for this line (skips missing columns, unmet
           `when` conditions, and columns whose module is not installed). NOTE:
           DisplayLogic is NOT applied here: the field is still BUILT, and its show/hide is
           decided AFTER buildDynField by applyDynDisplay (per the design - build the control
           first, then apply display logic), so a control keeps its state and just toggles
           visibility instead of being dropped/rebuilt. */
        /* Returns true when at least one additional-info column would be VISIBLE in the
           modal for this line after DisplayLogic is applied. Mirrors the exact check the
           modal does after building its fields. Used to decide whether the "..." button
           should be enabled — if no column is visible the modal would show "No additional
           info for this line", so the button is disabled.
           Pass a pre-computed cols array to avoid calling additionalInfoColumns twice. */
        function hasVisibleAdditionalFields(line, cols) {
            if (!cols) cols = additionalInfoColumns(line);
            for (var i = 0; i < cols.length; i++) {
                if (dynFieldVisible(line, cols[i])) return true;
            }
            return false;
        }

        /* Returns true when the line has at least one non-zero / non-empty value in any
           column that appears in the Additional Info modal (module-guarded + applicable).
           Used to visually highlight the "..." button so the user can see at a glance
           that the modal contains data without opening it.
           Uses dynFieldKind to classify each field — critical for YesNo columns whose
           value is "N" (No): +("N") === NaN, and NaN !== 0 is true, so the naive
           +val !== 0 check would wrongly highlight the button for an unset checkbox.
           Pass a pre-computed cols array to avoid calling additionalInfoColumns twice.

           Only a field the pop-up actually SHOWS counts (18-Sep-2026): a column the
           dictionary's DisplayLogic hides for this line (Billing Code where the Activity
           element is off, the contract fields while Contract is unticked, ...) can still
           carry a value - one the framework copied from the header or seeded from a column
           default - and it was turning the button blue on a line the user had put nothing
           into. The button is the pop-up's summary, so it reads what the pop-up reads. */
        function hasAdditionalValues(line, cols) {
            if (!cols) cols = additionalInfoColumns(line);
            for (var i = 0; i < cols.length; i++) {
                var m = cols[i];
                if (!dynFieldVisible(line, m)) continue;
                var v = lineVal(line, m.ColumnName);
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
            var out = [], seen = {};
            for (var i = 0; i < ADDITIONAL_INFO_FIELDS.length; i++) {
                var spec = ADDITIONAL_INFO_FIELDS[i];
                // A column may be listed twice so it can sit in a different GROUP per
                // document kind (C_Activity_ID: Dimension on a quotation, References on an
                // order). The two entries carry complementary `when`s, so only one survives
                // the filter below - but guard anyway: building the same ColumnName twice
                // would put two [data-col="X"] fields in the modal, and every lookup there
                // (applyDynDisplay, applyFieldGroups, the save reconcile) addresses fields
                // by that attribute and would silently act on the first one only.
                if (seen[spec.col]) continue;
                if (!isModuleInstalled(spec.col)) continue;
                // Exact dictionary case first, then a case-insensitive fallback - the curated
                // list above is hand-written and must not lose a field to a casing difference
                // (e.g. NoofCycle vs NoOfCycle) between deployments.
                var m = columnMeta[spec.col] || columnMeta[columnNameByLc[String(spec.col).toLowerCase()]];
                if (!m) continue;
                if (!dynCondMet(line, spec.when)) continue;
                seen[spec.col] = true;
                out.push(m);
            }
            return out;
        }

        /* Whether a built field is visible per its AD_Field.DisplayLogic. Default SHOW when
           the logic is empty or a token can't be resolved.

           The dictionary is the ONLY authority here - there is no per-column override.
           These fields looked permanently missing not because the logic was wrong for this
           panel but because the panel could not evaluate it: every token the logic named
           lived on the ORDER HEADER (@C_Order_Blanket@, @BlanketOrderType@,
           @Ref_C_Order_ID@, @VAS_OrderType@) and the panel never carried those, so each
           resolved to "" and the field was judged invisible on every document. The header
           now carries them (LogicContext, model side), and "@x@=null" is evaluated as an
           IS NULL test rather than a compare against the string "null" (PanelUtil), so the
           dictionary's own rules decide - which is what they were written to do. */
        /* ---------- narrow DisplayLogic overrides ----------
           The exception to the rule above, and deliberately a short list. Each of these
           References fields is required on a SALES ORDER, but its dictionary DisplayLogic
           is written for the document that raises the link (e.g. the blanket-release
           windows, or an accounting-element gate) and therefore hides it on an ordinary
           sales order. Purchase orders are untouched - the dictionary keeps deciding
           there - with ONE exception: a release purchase order must offer the Blanket
           Order Line, because that is where its product comes from (docIsReleasePO).
           `when` uses the same vocabulary as ADDITIONAL_INFO_FIELDS.

           Billing Code (C_Activity_ID) is NOT in this list any more (18-Sep-2026). It was
           forced on for a quotation, so the field sat in the pop-up while the accounting
           schema had the Activity element switched off and the Quotation line tab hid it.
           On every document it now follows its own dictionary DisplayLogic, exactly as the
           line tab shows it. */
        var DISPLAY_LOGIC_ALWAYS_SHOW = [
            // "Blanket Order Line" on a release order of either side: that is where the
            // product comes from, so it is offered whatever the dictionary says.
            { col: "C_OrderLine_Blanket_ID", when: "releaseOrder" },
            // Drop Shipment: under References whenever the LINE's own box is ticked
            // (06-Oct-2026) - the dictionary's own DisplayLogic must not hide it then. An
            // unticked line never builds the field (ADDITIONAL_INFO_FIELDS,
            // "salesOrderDropShipLine").
            { col: "IsDropShip", when: "salesOrderDropShipLine" }
        ];
        /* Fields whose DisplayLogic is REPLACED by a panel-side rule for the given
           document, evaluated with the same evaluator and header tokens as a dictionary
           rule. "Blanket Order Line" on a SALES ORDER (17-Sep-2026): shown only where the
           header names a blanket order - the rule the Lines tab applies. */
        var DISPLAY_LOGIC_OVERRIDES = [
            { col: "C_OrderLine_Blanket_ID", when: "salesOrder", logic: "@C_Order_Blanket@>0" }
        ];
        /* True when this column's DisplayLogic is overridden for the current document. */
        function dynDisplayForced(m) {
            if (!m || !m.ColumnName) return false;
            var name = String(m.ColumnName).toLowerCase();
            for (var i = 0; i < DISPLAY_LOGIC_ALWAYS_SHOW.length; i++) {
                var s = DISPLAY_LOGIC_ALWAYS_SHOW[i];
                if (s.col.toLowerCase() === name && dynCondMet(null, s.when)) return true;
            }
            return false;
        }
        /* The panel-side DisplayLogic that replaces the dictionary's for this column on
           the current document, or null when the dictionary keeps deciding. */
        function dynDisplayOverride(m) {
            if (!m || !m.ColumnName) return null;
            var name = String(m.ColumnName).toLowerCase();
            for (var i = 0; i < DISPLAY_LOGIC_OVERRIDES.length; i++) {
                var s = DISPLAY_LOGIC_OVERRIDES[i];
                if (s.col.toLowerCase() === name && dynCondMet(null, s.when)) return s.logic;
            }
            return null;
        }

        function dynFieldVisible(line, m) {
            if (dynDisplayForced(m)) return true;
            var override = dynDisplayOverride(m);
            if (override) return !!evalLogic(line, override, false);
            return !(m && m.DisplayLogic && !evalLogic(line, m.DisplayLogic, true));
        }

        /* Apply DisplayLogic to the ALREADY-BUILT modal fields: toggle each field's
           visibility (display:none via .vas-so304-dyn-hidden) instead of adding/removing DOM,
           so a control - and its native lookup - is preserved across toggles. Returns the
           number of currently-visible fields (so the caller can show the empty message). */
        function applyDynDisplay(line, $body) {
            var visible = 0;
            $body.children("[data-col]").each(function () {
                var m = columnMeta[$(this).attr("data-col")];
                var show = dynFieldVisible(line, m);
                $(this).toggleClass("vas-so304-dyn-hidden", !show);
                if (show) visible++;
            });
            syncGroupHeaders($body);   // hide empty group headers after toggling fields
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

        function appendDynFields(line, $body, forceReadOnly) {
            var cols = additionalInfoColumns(line);
            // Build every candidate field FIRST (control + lookup created), then apply
            // DisplayLogic to show/hide - so display logic runs AFTER buildDynField.
            for (var i = 0; i < cols.length; i++) $body.append(buildDynField(line, cols[i], forceReadOnly));
            applyDynDisplay(line, $body);
            applyFieldGroups($body);   // inject collapsible Dimension / References headers
            // No overflow clip on the body - an FK dropdown would be cut off.
        }

        function buildDynField(line, m, forceReadOnly) {
            // forceReadOnly: the order is past Drafted. A field REBUILT later (callout /
            // display-logic refresh) passes nothing, so it asks the same rule itself
            // rather than coming back editable in a view-only modal.
            if (forceReadOnly === undefined) forceReadOnly = additionalInfoLocked();
            var ro = forceReadOnly || isColumnReadOnly(line, m.ColumnName);
            var kind = dynFieldKind(m);
            // Caption only - the framework renders the mandatory red asterisk itself.
            var caption = m.Name || m.ColumnName;
            // Framework borderless field structure (createforecast.js).
            var $field = tryViennaControl(line, m, kind, ro, caption);
            if (!$field) {
                var $c = buildFallbackControl(line, m, kind, ro);
                // VAS163 2026-12-08: the panel's own lookup (Blanket Order Line) is a plain input; its
                // placeholder is the caption, so an empty field still names itself (the framework hides
                // the caption of an empty input) and the caption floats above a picked value.
                if ($c && $c.attr) $c.attr("placeholder", kind === "fk" ? caption : " ");
                $field = $('<div class="input-group vis-input-wrap"></div>')
                    .append($('<div class="vis-control-wrap"></div>').append($c).append($('<label></label>').text(caption)));
            }
            // Prepend the AD_Field image using the framework's NATIVE icon-prepend structure
            // (input-group-prepend > input-group-text > i/img) INSIDE the .vis-input-wrap,
            // before .vis-control-wrap - so it sits in the same bordered flex row as the
            // framework's own field icons and is styled by the global .input-group-text CSS.
            // FIRST priority is the AD_Image FontName (icon-font class, e.g. "vis vis-xxx");
            // only when no font is set do we fall back to the bitmap thumbnail (ImageUrl).
            // data-col stays on $field (the direct child) so the modal reconcile logic is
            // unaffected. A broken image removes just its prepend box.
            // Always render a leading icon for alignment: AD_Image FontName first, then the
            // bitmap thumbnail, else the default "fa fa-file-text". A bitmap that fails to
            // load falls back to the default icon (keeps every field's left edge aligned).
            // EXCEPTION: YesNo (checkbox) fields - they carry their own vis-ec-col-lblchkbox
            // label and have no input-group/underline, so an icon prepend doesn't fit.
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
            // Mirror VAS_074: mark mandatory fields so CSS can show the red asterisk indicator.
            var required = dynMandatory(line, m);
            $field.toggleClass("vas-so304-dyn-mandatory", required);
            // VAS163 2026-12-29: the framework does not add the asterisk to a control built outside its window.
            if (required && kind !== "yesno") $field.find(".vis-control-wrap > label").first().append(' <em class="vas-so304-req">*</em>');
            return $field.attr("data-col", m.ColumnName);
        }

        /* Leading icon per control kind (Lucide names + a unicode fallback glyph). */
        function dynIcon(kind) {
            switch (kind) {
                case "date": return icon("calendar", "🗓");
                case "int": case "number": return icon("hash", "#");
                case "yesno": return icon("check", "✔");
                case "list": return icon("list", "≣");
                case "fk": return icon("link", "🔗");
                case "memo": return icon("align-left", "¶");
                default: return icon("type", "T");
            }
        }

        /* ---------- native Vienna controls (VIS.Controls.* via MLookupFactory) ----------
         * Mirrors the framework's getControl() (see AiFunctionItemMap.js): builds the real
         * dictionary control for a column by AD_Reference_ID - native combo / search /
         * date / amount / checkbox with proper lookups + formatting. Used for the modal
         * fields; falls back to the lightweight controls when VIS.Controls isn't present
         * or a type isn't handled. Toggle off with VAS_VIENNA_CTRL = false. */
        var VAS_VIENNA_CTRL = true;

        function viennaAvailable() {
            return !!(VAS_VIENNA_CTRL && window.VIS && VIS.Controls && VIS.DisplayType && VIS.MLookupFactory);
        }

        function isChangeKind(dt) {
            var DT = VIS.DisplayType;
            return dt == DT.YesNo || DT.IsDate(dt) || DT.IsLookup(dt) || dt == DT.ID;
        }

        /* MLookup cache. Building a column's lookup (VIS.MLookupFactory.getMLookUp) is the
           bulk of the "..." modal's open cost, and the SAME Additional-Info columns are
           rebuilt every time ANY line's modal opens. Cache the lookup per column+type so it
           is created once and reused on every later open (instant after the first). One modal
           is open at a time and the lookup is a shared read data source, so reuse is safe;
           the cache lives for the panel session and is dropped when the panel is disposed. */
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
           order HEADER + the CURRENT line's column values, so a modal FK control's
           AD_Val_Rule resolves its @tokens@ against THIS line before the MLookup loads.
           Writes directly via ctx.setContext() so that VIS.MLookupFactory.getMLookUp()
           finds a properly initialised _vInfo map.

           Duplicate-key safety: line.values contains ALL C_OrderLine columns returned by
           GetLineProjectionColumns(). On PostgreSQL these arrive lowercase in the DataTable,
           and fromServerRow() only re-cases columns that are in columnNameByLc (Additional
           Info columns). All OTHER columns stay lowercase. If those lowercase names are
           written into VIS.context while the Sales Order window's framework context already
           holds the Pascal-cased version, VIS.context ends up with both "c_campaign_id" and
           "C_Campaign_ID" for the same column. JSON.stringify emits both; ASP.NET MVC's
           case-insensitive JsonValueProviderFactory throws "same key already added".

           Solution: the stage() helper preserves the canonical name already stored in the
           bag (from the Pascal-cased header write) so a later lowercase line-value write
           never changes the name already resolved. Additionally, the line-values loop only
           stages a column when its canonical name is known via columnNameByLc OR it was
           already placed in the bag by the header staging — skipping truly unknown columns
           that have no val-rule tokens and would only introduce casing conflicts. */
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
                // header write, (3) raw col as last resort — same priority as VAS_074.
                // Priority (2) ensures a Pascal-cased header write is never overridden by a
                // subsequent lowercase DB column name that would create a case-insensitive
                // duplicate in the serialised context sent to GetLookup.
                var name = columnNameByLc[lc] || (bag[lc] && bag[lc].name) || col;
                bag[lc] = { name: name, value: coerce(val) };
            }
            if (parent) {
                stage("C_Order_ID",             parent.C_Order_ID             || 0);
                // header values: the tab's current value while the header is unsaved (hdr)
                stage("C_BPartner_ID",          hdr("C_BPartner_ID")          || 0);
                stage("C_BPartner_Location_ID", hdr("C_BPartner_Location_ID") || 0);
                stage("M_PriceList_ID",         hdr("M_PriceList_ID")         || 0);
                stage("C_Currency_ID",          hdr("C_Currency_ID")          || 0);
                stage("AD_Org_ID",              hdr("AD_Org_ID")              || 0);
                stage("AD_Client_ID",           parent.AD_Client_ID           || 0);
                stage("M_Warehouse_ID",         hdr("M_Warehouse_ID")         || 0);
                stage("DateOrdered",            hdr("DateOrdered"));
                stage("IsSOTrx",                hdrBool("IsSOTrx"));
                stage("IsSalesQuotation",       !!parent.IsSalesQuotation);
                stage("IsBlanketTrx",           !!parent.IsBlanketTrx);
                stage("IsReturnTrx",            !!parent.IsReturnTrx);
                stage("IsTaxIncluded",          hdrBool("IsTaxIncluded"));
                stage("Processed",              !!parent.Processed);
                stage("DocStatus",              parent.DocStatus              || "");
                // The header columns the line's DisplayLogic / AD_Val_Rule read by token
                // (@C_Order_Blanket@ above all: the Blanket Order Line lookup lists the
                // lines of THAT order, and without it the list on a fresh window is empty).
                var lg = parent.LogicContext || {};
                for (var lk in lg) if (lg.hasOwnProperty(lk)) stage(lk, lg[lk]);
            }
            // Stage line columns ONLY when the canonical name is known (columnNameByLc covers
            // all Additional-Info columns whose val-rules need @token@ resolution) OR when the
            // header already placed a proper-cased entry in the bag. Unknown extra columns
            // returned by GetLineProjectionColumns() are skipped to avoid casing collisions
            // with the Sales Order window context the framework has already populated.
            var v = line.values || {};
            for (var k in v) {
                if (!v.hasOwnProperty(k)) continue;
                var klc = String(k).toLowerCase();
                if (columnNameByLc[klc] || bag[klc]) stage(k, v[k]);
            }
            // Re-assert order org so @AD_Org_ID@ always resolves to the order's org.
            if (parent && (hdr("AD_Org_ID") || 0) > 0) stage("AD_Org_ID", hdr("AD_Org_ID"));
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
            // The checkbox renders its OWN label (vis-ec-col-lblchkbox) with the caption
            // text inside it - so pass the caption in (no separate floating label).
            if (displayType == DT.YesNo) return new C.VCheckBox(columnName, mandatory, readOnly, upd, header || "", null, true);
            if (DT.IsDate(displayType)) { var vd = new C.VDate(columnName, mandatory, readOnly, upd, displayType, header); vd.setName(columnName); return vd; }
            if (DT.IsLookup(displayType) || DT.ID == displayType) {
                var vctx = VIS.context || (VIS.Env && VIS.Env.getCtx && VIS.Env.getCtx());
                // Cannot build a lookup control without a valid framework context.
                // Returning null causes tryViennaControl to fall back to buildFallbackControl.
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

        /* Returns the native control wrapped in the framework field structure
           (createforecast.js): .vis-control-wrap holds the control + <label>; a Search
           control adds .input-group-append for the lookup button. No custom classes.
           Returns null to fall back. */
        function tryViennaControl(line, m, kind, ro, caption) {
            if (!viennaAvailable() || kind === "ro") return null;
            var col = m.ColumnName, dt = m.AD_Reference_ID, ctrl;
            // VAS163 2026-12-04: Blanket Order Line uses the panel's own lookup (GetRefLookup,
            // buildFkControl). The framework's lookup for it nests C_Order's / M_Product's identifiers
            // into one display expression that some PostgreSQL databases reject, so the list came back
            // empty; the panel's lookup filters to the header's blanket and (VAS163 2026-12-08) lists each line as the
            // window does: "<blanket no> - <date ordered>_<product>_<line>".
            if (isBlanketLineCol(col)) return null;
            try {
                ctrl = makeViennaCtrl(dt, col, m.Name || col, m.AD_Reference_Value_ID, dynMandatory(line, m), ro, m.AD_Column_ID);
                ctrl.getControl().css("width", "100%");
            }
            catch (e) { if (window.console) console.log("VAS_304 vienna ctrl error " + col, e); return null; }
            if (!ctrl || typeof ctrl.getControl !== "function") return null;
            try {
                var iv = viennaSetVal(dt, lineVal(line, col));
                if (iv !== null)
                    ctrl.setValue(iv);
            } catch (e) { }
            ctrl.fireValueChanged = function (ev) {
                setDyn(line, col, viennaNewVal(dt, ev ? ev.newValue : null), isChangeKind(dt));
            };
            try {
                // YesNo: the VCheckBox supplies its own <label class="vis-ec-col-lblchkbox">
                // with the caption inside it - no floating label / vis-input-wrap, and no
                // separate caption <label> (that would duplicate the caption).
                if (dt == VIS.DisplayType.YesNo) {
                    var $cb = $(ctrl.getControl()).attr("placeholder", " ").attr("data-placeholder", "");
                    return $('<div class="vis-control-wrap"></div>').append($cb);
                }
                var $c = $(ctrl.getControl()).attr("placeholder", " ").attr("data-placeholder", "");
                var $cw = $('<div class="vis-control-wrap"></div>').append($c).append($('<label></label>').text(caption || ""));
                // Search reference (AD_Reference_ID == 30) renders a VTextBoxButton whose
                // getBtn(0) is the info/zoom button that opens the framework Info window
                // (the control wires the click internally, same as createforecast.js). Wrap
                // it in .input-group-append and flag the control data-hasbtn so vis-input-wrap
                // lays out the button. Only for Search - TableDir/Table use VComboBox's own
                // dropdown and don't need the extra button.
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
            } catch (e) { if (window.console) console.log("VAS_304 vienna wrap error " + col, e); return null; }
        }

        function lineVal(line, col) {
            return VAS.PanelUtil.lineVal(line.values, col);
        }
        function setLineVal(line, col, value) {
            VAS.PanelUtil.setLineVal(line.values, col, value);
        }

        /* True when the line's product actually carries an attribute set (M_AttributeSet_ID > 0).
           Reads the raw server flag VASCILDISP_HasAttrSet (= COALESCE(p.M_AttributeSet_ID, 0))
           off the line's value bag, case-insensitively via lineVal - a saved line's keys are
           DB-cased (PostgreSQL lowercases the alias to "vascildisp_hasattrset", Oracle uppercases
           it). This is authoritative: unlike line.display.hasAttributeSet it is NOT OR'd with an
           existing ASI description, so a line whose product no longer has an attribute set (but
           still carries an old ASI, so AttrName is set) correctly reports false. Falls back to the
           display flag when the raw column isn't on the line - e.g. a brand-new (unsaved) line,
           which has no server projection but carries the pure product flag in display. */
        function productHasAttributeSet(line) {
            var raw = lineVal(line, "VASOLDISP_HasAttrSet");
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
                $l.append($('<option value="" data-msgkey="VAS_107_SelectOption"></option>').text(lbl("VAS_107_SelectOption", "Select")));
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
           logic / read-only / values refresh). When the column carries an AD_Column.Callout,
           hand off to runCallout - which executes the real CLIENT callout when its class is
           loaded on the page and otherwise falls back to the server RunColumnCallout - so a
           modal field's callout fires even when its client class isn't present on the page. */
        function setDyn(line, col, value, refresh) {
            // A write coming FROM the Additional Info modal while it is view-only (past
            // Drafted) is refused outright (25-Sep-2026) - the controls are built
            // read-only, this is the backstop for one that still fires a change. Writes
            // the grid itself makes (the blanket-line match) are not the modal's.
            if (morePopoverFor === line.rowId && additionalInfoLocked()) return;
            var prev = lineVal(line, col);
            setLineVal(line, col, value);
            // Keep the window context current so a dependent FK's val rule (and any control
            // built by a following refreshMoreDialog) resolves against the new value.
            primeLineContext(line);
            if (!sameVal(prev, value)) {
                markDirty(line);
                // Track which modal fields the user intentionally changed (including intentional
                // clears to null/0) so ApplyExtraColumns on the server can distinguish a
                // deliberate null from a column the user never touched. Without this, a new line
                // created from a template loses un-touched columns that would have been kept.
                if (!line._dynTouched) line._dynTouched = {};
                line._dynTouched[col] = true;
            }
            var m = columnMeta[col];
            // Blanket Order Line: the panel fills the line from it itself (see
            // applyBlanketLine) rather than through the dictionary callout - that callout
            // writes the product into the GridTab and leaves the product callout chain to
            // price it, neither of which the line bag has.
            if (isBlanketLineCol(col) && !sameVal(prev, value)) {
                applyBlanketLine(line, value);
                return;
            }
            // Contract (IsContract): the dictionary callout on this column opens the
            // framework's own contract dialog - a second pop-up over the Additional Info
            // modal (17-Sep-2026). The modal already holds the contract fields (Billing
            // Frequency, cycles, quantity per cycle, start / end date), each gated by its
            // DisplayLogic on this very flag, so ticking the box simply re-evaluates them
            // in place: they appear under the checkbox, and disappear when it is cleared.
            if (String(col).toLowerCase() === "iscontract") {
                primeLineContext(line);
                // Built while the box had its old value: rebuilt so they turn mandatory / optional with it.
                for (var c = 0; c < CONTRACT_REQUIRED_COLS.length; c++) rebuildDynField(line, CONTRACT_REQUIRED_COLS[c]);
                refreshMoreDialog(line);
                render();   // the grid's Qty cell locks / unlocks with the box (isContractLine)
                return;
            }
            if (m && m.Callout) {
                // Snapshot the other modal fields so we can refresh just the ones the
                // callout changed (e.g. VA106_TCSAmount after picking the TCS type).
                var before = snapshotDynValues(line);
                runCallout(line, col, function () {
                    refreshIfAffectsLogic(line, col);
                    syncMoreDialogValues(line, before, col);
                    renderTotals();   // a callout (e.g. VA106 TCS) may change an amount in the grand total
                });
                return;
            }
            if (refresh) refreshIfAffectsLogic(line, col);
        }

        /* Clear an Additional Info FK field to null (e.g. user presses the × button on a
           lookup control). Mirrors setDyn but always writes null and removes the display name.
           Like setDyn, records the column in _dynTouched so the server knows the null was
           intentional and does not re-apply the column's default value on save. */
        function clearDynValue(line, col) {
            if (!columnMeta[col]) return;
            if (morePopoverFor === line.rowId && additionalInfoLocked()) return;   // view-only modal
            var prev = lineVal(line, col);
            setLineVal(line, col, null);
            if (line._dynDisp) delete line._dynDisp[col];
            if (!sameVal(prev, null)) {
                markDirty(line);
                if (!line._dynTouched) line._dynTouched = {};
                line._dynTouched[col] = true;
            }
        }

        /* The user picked (or cleared) the Blanket Order Line in Additional Info. On a
           release the line IS that blanket line's release, so everything it carries comes
           across: product / charge and their names, the quantity still open on the blanket
           line, its UOM, its price (held - a release keeps the blanket price, so the
           re-pricing below runs with the override set), discount, attribute instance, tax
           and transaction organisation, plus QtyBlanket, which the framework validates the
           release against on save. Then the ordinary product callout runs (server path)
           so the amounts and tax are recomputed the way any product change is.
           Mirrors the framework's CalloutOrder.BlanketOrderLine (item 12). */
        function applyBlanketLine(line, value) {
            var id = parseInt(value, 10) || 0;
            var v = line.values, d = line.display;
            if (id <= 0) {
                // Cleared: the product that came with the blanket line goes with it.
                v.M_Product_ID = 0; v.C_Charge_ID = 0; v.M_AttributeSetInstance_ID = 0;
                d.productName = ""; d.chargeName = ""; d.attrName = ""; d.hasAttributeSet = false;
                line._productType = ""; line._priceOverride = false;
                setLineVal(line, "QtyBlanket", null);
                markDirty(line);
                render();
                return;
            }
            setRowBusy(line, true);
            calloutPending++;
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/GetBlanketLine",
                type: "GET", dataType: "json", data: { C_OrderLine_ID: id },
                success: function (raw) {
                    var b = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (!b || !(b.C_OrderLine_ID > 0) || lineById(line.rowId) !== line) {
                        line._busy = false; render(); calloutSettled();
                        if (b && !(b.C_OrderLine_ID > 0)) showToast(lbl("VAS_107_BlanketLineNotFound", "The blanket order line could not be read"), "VAS_107_BlanketLineNotFound");
                        return;
                    }
                    applyBlanketData(line, b, false);
                    calloutSettled();
                },
                error: function (err) {
                    console.log(err);
                    line._busy = false; render(); calloutSettled();
                    showToast(lbl("VAS_107_BlanketLineNotFound", "The blanket order line could not be read"), "VAS_107_BlanketLineNotFound");
                }
            });
        }

        /* Fill a release line from a blanket order line (GetBlanketLine / FindBlanketLine
           data), then re-price through the product callout with the blanket price held.
           keepQty: the user already keyed the quantity (product-first flow, B1) - it stays;
           otherwise the line takes the quantity still open on the blanket line. */
        function applyBlanketData(line, b, keepQty) {
                    var v = line.values, d = line.display;
                    // Is the product new on the line (picked in the cell, or brought by this blanket
                    // line)? Then it brings its description. A changed quantity runs through here too
                    // and leaves the Description as it is.
                    if (line._oldProductId == null && !sameVal(v.M_Product_ID || 0, b.M_Product_ID || 0)) line._oldProductId = v.M_Product_ID || 0;
                    var newProduct = line._oldProductId != null && !sameVal(line._oldProductId, b.M_Product_ID || 0);
                    // The modal's other fields as they were, so the ones the blanket line
                    // changes (Trx Organization, ...) can be rebuilt afterwards.
                    var before = snapshotDynValues(line);
                    delete before[BLANKET_LINE_COL];
                    setLineVal(line, BLANKET_LINE_COL, b.C_OrderLine_ID);
                    if (!line._dynTouched) line._dynTouched = {};
                    line._dynTouched[BLANKET_LINE_COL] = true;
                    if (line._dynDisp) delete line._dynDisp[BLANKET_LINE_COL];   // re-resolved from the id
                    if (b.M_Product_ID > 0) {
                        v.M_Product_ID = b.M_Product_ID; v.C_Charge_ID = 0;
                        d.productName = b.ProductName || ""; d.chargeName = "";
                        d.hasAttributeSet = !!b.HasAttributeSet;
                        line._productType = b.ProductType || "";
                    } else {
                        v.C_Charge_ID = b.C_Charge_ID || 0; v.M_Product_ID = 0;
                        d.chargeName = b.ChargeName || ""; d.productName = "";
                        d.hasAttributeSet = false;
                        line._productType = "";
                    }
                    // A blanket line without an instance does not wipe one the user already
                    // chose on the release line (product-first flow).
                    if (!keepQty || b.M_AttributeSetInstance_ID > 0 || !(v.M_AttributeSetInstance_ID > 0)) {
                        v.M_AttributeSetInstance_ID = b.M_AttributeSetInstance_ID || 0;
                        d.attrName = (b.M_AttributeSetInstance_ID > 0) ? (b.AttrName || "") : "";
                    }
                    if (!(keepQty && v.QtyEntered > 0) && b.QtyEntered > 0) { v.QtyEntered = b.QtyEntered; v.QtyOrdered = b.QtyEntered; }
                    if (b.C_UOM_ID > 0) { v.C_UOM_ID = b.C_UOM_ID; d.uomName = b.UOMName || uomName(b.C_UOM_ID) || ""; }
                    v.PriceEntered = +b.PriceEntered || 0;
                    setLineVal(line, "PriceActual", +b.PriceActual || v.PriceEntered);
                    setLineVal(line, "PriceList", +b.PriceList || 0);
                    line._priceOverride = true;   // the blanket price is the release price
                    v.Discount = +b.Discount || 0;
                    if (b.C_Tax_ID > 0) { v.C_Tax_ID = b.C_Tax_ID; d.taxName = b.TaxName || taxName(b.C_Tax_ID) || ""; }
                    setLineVal(line, "QtyBlanket", +b.QtyBlanket || 0);
                    if (b.AD_OrgTrx_ID > 0) setLineVal(line, "AD_OrgTrx_ID", b.AD_OrgTrx_ID);
                    if (b.VAS_ContractLine_ID > 0 && columnMeta["VAS_ContractLine_ID"]) setLineVal(line, "VAS_ContractLine_ID", b.VAS_ContractLine_ID);
                    // The blanket line's own text comes before the description of the product.
                    if (b.Description && (newProduct || !v.Description)) v.Description = b.Description;
                    line._keepDescription = !newProduct || !!b.Description;
                    // These landed through the panel, not the modal's own controls: mark
                    // them touched so the save persists them exactly (ApplyExtraColumns).
                    if (!line._dynTouched) line._dynTouched = {};
                    line._dynTouched.QtyBlanket = true;
                    if (b.AD_OrgTrx_ID > 0) line._dynTouched.AD_OrgTrx_ID = true;
                    markDirty(line);
                    line._busy = false;
                    // Re-price through the product callout with the blanket price held, then
                    // bring the modal's other fields (Trx Org, ...) up to date.
                    runCallout(line, v.M_Product_ID > 0 ? "M_Product_ID" : "C_Charge_ID", function () {
                        ensureRowLookups(line);
                        primeLineContext(line);
                        syncMoreDialogValues(line, before, BLANKET_LINE_COL);
                        renderTotals();
                    });
                    line._keepDescription = false;   // read by runCalloutServer
        }

        /* B1 (23-Sep-2026) - a release SALES or PURCHASE order, never a quotation: the
           product / charge was picked in the cell (the list only offers the header blanket
           order's), so find the blanket order line it releases, for the quantity keyed,
           and fill the line and its Additional Info from it. One implementation for both
           sides - the server matches the blanket by the order's own IsSOTrx.
           done() runs once the line is settled either way. */
        function matchBlanketLine(line, done) {
            var v = line.values;
            if (!docIsReleaseOrder() || !parent || !(v.M_Product_ID > 0 || v.C_Charge_ID > 0)) { if (done) done(false); return; }
            setRowBusy(line, true);
            calloutPending++;
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/FindBlanketLine",
                type: "GET", dataType: "json",
                data: { C_Order_ID: parent.C_Order_ID, M_Product_ID: v.M_Product_ID || 0, C_Charge_ID: v.C_Charge_ID || 0, Qty: String(+v.QtyEntered || 0) },
                success: function (raw) {
                    var b = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (lineById(line.rowId) !== line) { calloutSettled(); return; }
                    if (!b || !(b.C_OrderLine_ID > 0)) {
                        line._busy = false; render(); calloutSettled();
                        showToast(lbl("VAS_107_NoOpenBlanketLine", "This product / charge has no line on the blanket order"), "VAS_107_NoOpenBlanketLine");
                        if (done) done(false);
                        return;
                    }
                    applyBlanketData(line, b, true);
                    calloutSettled();
                    if (done) done(true);
                },
                error: function (err) {
                    console.log(err);
                    line._busy = false; render(); calloutSettled();
                    if (done) done(false);
                }
            });
        }

        /* Rebuild a single Additional-Info modal field in-place without closing/reopening
           the modal. Mirrors VAS_074.rebuildDynField. Called after a callout updates a field
           value that may change the control's mandatory state or lookup filter. */
        function rebuildDynField(line, col) {
            var $b = $("#vasSo304MoreBody");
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
           whose line value the callout changed (the trigger field keeps its own DOM / focus).
           Only changed fields are rebuilt, so a number field like VA106_TCSAmount refreshes
           without re-creating every lookup in the modal. */
        function syncMoreDialogValues(line, before, triggerCol) {
            var $b = $("#vasSo304MoreBody");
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

        /* Rebuild the open modal's fields in place (after a value change) so display
           logic, read-only state and callout-updated values reflect immediately. */
        /* Reconcile the modal fields in place: keep existing field DOM (and its native
           controls / lookups), build only candidates not yet present, drop only `when`-
           excluded ones, then re-apply DisplayLogic via applyDynDisplay (show/hide toggle).
           So toggling a field (e.g. Asset Related) doesn't rebuild the whole modal /
           re-create every lookup - which was the slow part. */
        function refreshMoreDialog(line) {
            var $b = $("#vasSo304MoreBody");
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
            // Only `when`-excluded fields (module / product-type) are removed from the DOM;
            // DisplayLogic-hidden fields stay built and are toggled by applyDynDisplay so a
            // control (and its lookup) is preserved when it re-appears.
            $b.children("[data-col]").each(function () { if (!seen[$(this).attr("data-col")]) $(this).remove(); });
            var visible = applyDynDisplay(line, $b);
            // The re-chaining above moves fields past the section headers, so the headers
            // are re-seated in front of the first field each section now owns.
            applyFieldGroups($b);
            $b.children(".vas-so304-empty-message").remove();
            if (!visible)
                $b.append('<p class="vas-so304-empty-message" data-msgkey="VAS_107_NoAdditionalInfo">' + esc(lbl("VAS_107_NoAdditionalInfo", "No additional info for this line")) + "</p>");
        }

        /* Resolve and cache an FK value's display label (existing value caption). */
        function ensureRefLabel(line, m, $input) {
            var col = m.ColumnName, v = lineVal(line, col);
            if (!v || +v <= 0) return;
            if (line._dynDisp && line._dynDisp[col] != null) { $input.val(line._dynDisp[col]); return; }
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/GetRefLookup",
                type: "POST", dataType: "json",
                data: { payload: JSON.stringify({ C_Order_ID: parent.C_Order_ID, ColumnName: col, Id: +v }) },
                success: function (raw) {
                    var rows = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw; rows = rows || [];
                    if (rows.length) { setDynDisplay(line, col, rows[0].Name); if ($input && $input.closest("body").length) $input.val(rows[0].Name); }
                },
                error: function () {}
            });
        }

        /* VAS163 2026-12-08: the lookup is a plain <input> placed straight in the field's
           .vis-control-wrap (no wrapper div), like every framework input - so the framework's own
           rules give it the field's inset and float the caption above a picked value. The wrapper
           broke both, and the picked text lay over the caption. The dropdown opens in the
           .vis-control-wrap (position: relative), under the input. */
        function buildFkControl(line, m) {
            var $i = $('<input type="text" autocomplete="off" />').val(dynDisplay(line, m));
            ensureRefLabel(line, m, $i);
            var fk = { seq: 0, deb: null, $pop: null };
            $i.on("input", function () {
                var term = $i.val();
                if (fk.deb) clearTimeout(fk.deb);
                fk.deb = setTimeout(function () { fkSearch(line, m, $i.parent(), $i, term, fk); }, SEARCH_DEBOUNCE);
            });
            $i.on("focus", function () { if (!($i.val() || "").trim()) fkSearch(line, m, $i.parent(), $i, "", fk); });
            $i.on("blur", function (e) {
                if (e.relatedTarget && $(e.relatedTarget).attr("data-fk-item") === "true") return;
                setTimeout(function () { if (fk.$pop) { fk.$pop.remove(); fk.$pop = null; } }, 150);
            });
            return $i;
        }

        function fkSearch(line, m, $wrap, $i, term, fk) {
            fk.seq++; var mySeq = fk.seq;
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/GetRefLookup",
                type: "POST", dataType: "json",
                data: { payload: JSON.stringify({ C_Order_ID: parent.C_Order_ID, ColumnName: m.ColumnName, Query: term, PageSize: CATALOG_PAGE_SIZE, Offset: 0, RowValues: compactCtx(line.values) }) },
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
            fk.$pop = $('<div class="vas-so304-catalog-popover vas-so304-fk-popover"></div>');
            if (!rows.length) {
                fk.$pop.html('<div class="vas-so304-catalog__hint" data-msgkey="VAS_107_NoMatches">' + esc(lbl("VAS_107_NoMatches", "No matches")) + "</div>");
            } else {
                for (var i = 0; i < rows.length; i++) {
                    fk.$pop.append($('<button type="button" class="vas-so304-catalog-popover__item" data-fk-item="true"></button>')
                        .text(rows[i].Name).attr("data-id", rows[i].Id).attr("data-name", rows[i].Name));
                }
            }
            fk.$pop.on("mousedown", ".vas-so304-catalog-popover__item", function (e) {
                e.preventDefault();
                var id = parseInt($(this).attr("data-id"), 10) || 0, name = $(this).attr("data-name") || "";
                setDynDisplay(line, m.ColumnName, name);
                $i.val(name);
                if (fk.$pop) { fk.$pop.remove(); fk.$pop = null; }
                setDyn(line, m.ColumnName, id, true);
            });
            $wrap.append(fk.$pop);
        }

        /* The message for a line with no product / charge - one wording on every screen
           (23-Sep-2026). A release order picks its product in the cell too now (from the
           blanket order's products only), so it no longer sends the user to Additional
           Info; and a quotation can never see blanket wording at all. */
        function productRequiredMsg() {
            return lbl("VAS_107_AddProductChargeMsg", "Add product / charge");
        }

        function validateLine(line) {
            var v = line.values;
            if (v.M_Product_ID <= 0 && v.C_Charge_ID <= 0)
                return { col: "M_Product_ID", msg: productRequiredMsg(), key: "VAS_107_AddProductChargeMsg" };

            // Each message names the FIELD as the screen labels it ("Required: Tax"), not
            // the column ("Required: C_Tax_ID").
            var err = VAS.PanelUtil.validateFields(v, [
                { col: "QtyEntered",   msg: requiredMsg("QtyEntered"),   check: function (vv) { return isMandatory("QtyEntered")   && !(vv.QtyEntered > 0); } },
                { col: "C_UOM_ID",     msg: requiredMsg("C_UOM_ID"),     check: function (vv) { return isMandatory("C_UOM_ID")     && !(vv.C_UOM_ID > 0); } },
                { col: "PriceEntered", msg: requiredMsg("PriceEntered"), check: function (vv) { return isMandatory("PriceEntered") && (vv.PriceEntered == null || vv.PriceEntered === ""); } },
                { col: "C_Tax_ID",     msg: requiredMsg("C_Tax_ID"),     check: function (vv) { return isMandatory("C_Tax_ID")     && !(vv.C_Tax_ID > 0); } },
                { col: "Description",  msg: requiredMsg("Description"),  check: function (vv) { return isMandatory("Description")  && !(vv.Description && String(vv.Description).trim()); } }
            ]);
            if (err) { err.key = "VAS_107_FieldRequired"; return err; }

            if (!(v.QtyEntered > 0))
                return { col: "QtyEntered", msg: lbl("VAS_107_QtyRequired", "Quantity must be greater than zero"), key: "VAS_107_QtyRequired" };

            var dyn = additionalInfoColumns(line);
            var dynRules = [];
            for (var d = 0; d < dyn.length; d++) {
                (function (dm) {
                    // dynMandatory, not the raw flag: the Blanket Order Line is mandatory on
                    // a release whatever the dictionary says (see dynMandatory).
                    if (!dynMandatory(line, dm)) return;
                    dynRules.push({
                        col: dm.ColumnName,
                        msg: lbl("VAS_107_FieldRequired", "Required") + ": " + (dm.Name || dm.ColumnName),
                        check: function (vv) {
                            if (!dynFieldVisible(line, dm)) return false;
                            if (isColumnReadOnly(line, dm.ColumnName)) return false;
                            // Past Drafted the modal is view-only: a field the user cannot
                            // fill must not block the line's own save.
                            if (additionalInfoLocked()) return false;
                            var dv   = VAS.PanelUtil.lineVal(vv, dm.ColumnName);
                            var isFk = (dm.AD_Reference_ID === 18 || dm.AD_Reference_ID === 19 || dm.AD_Reference_ID === 30 || dm.AD_Reference_ID === 13);
                            return isFk ? !(+dv > 0) : (dv == null || String(dv).trim() === "");
                        }
                    });
                })(dyn[d]);
            }
            var dynErr = VAS.PanelUtil.validateFields(v, dynRules);
            if (dynErr) dynErr.key = "VAS_107_FieldRequired";
            return dynErr;
        }

        /* Validate the supplied batch (or all unsaved lines when batch is omitted) and record
           each error ON THE LINE (line._error) so the row renders its own red message instead
           of a single toast that only names the first failure. Repaints so every offending
           record in a multi-row save is flagged in place; returns false when any line is
           invalid. The batch parameter lets saveRows validate only the rows being submitted,
           leaving any other unsaved lines (added while a save was in flight) untouched. */
        function validateUnsaved(batch) {
            var dirty = batch || unsavedLines();
            var anyBad = false;
            for (var i = 0; i < dirty.length; i++) {
                var err = validateLine(dirty[i]);
                dirty[i]._error = err ? err.msg : "";   // clear on now-valid rows too
                dirty[i]._errorKey = err ? err.key : null;
                if (err) anyBad = true;
            }
            render();   // paint each row's inline error (and clear the ones that passed)
            if (anyBad) {
                // Bring the first failing row into view so it isn't missed off-screen.
                var $first = $linesBody.find(".vas-so304-row--line.is-invalid").first();
                if ($first.length && $first[0].scrollIntoView) $first[0].scrollIntoView({ block: "nearest" });
            }
            return !anyBad;
        }

        /* ---------- attribute picker dialog ---------- */
        // Attribute picker: now delegated to the shared, reusable VIS.AttributeControl
        // (Scripts/app/util/AttributeControl.js). We pass this panel's helpers so the look
        // and behaviour are unchanged, and apply the chosen instance to the line in onApply.
        // (The control handles the pre-select + unchanged-OK no-op internally.)
        function openAttrDialog(line) {
            if (!line.values.M_Product_ID) return;
            // An unsaved header edit no longer blocks: the header is saved before the lines (saveHeaderThen).
            // The product must actually carry an attribute set (M_AttributeSet_ID > 0) for
            // the attribute control to be meaningful. A saved line whose product has no
            // attribute set defined must not open the control even if it's clicked - guard
            // here as well as at the link's click binding so no caller can bypass it. Uses the
            // raw VASCILDISP_HasAttrSet flag off the line (case-insensitive), not the AttrName-
            // conflated display flag - see productHasAttributeSet.
            if (!productHasAttributeSet(line)) return;
            if (attributeLocked()) return;            // release order - blanket line's attribute
            closeDialogs();
            VIS.AttributeControl.open({
                M_Product_ID: line.values.M_Product_ID,
                M_AttributeSetInstance_ID: line.values.M_AttributeSetInstance_ID,
                productName: line.display.productName,
                // Sales order (IsSOTrx = true) -> show existing instance list first so
                // the picker can select from stock. Purchase order -> open the new-
                // attribute form directly (the instance is usually being created).
                IsSOTrx: !!(parent && parent.IsSOTrx),
                newAttribute: !(parent && parent.IsSOTrx),
                // Purchase order: "Show All (include zero and (-ve) qty)" starts TICKED —
                // the goods are being bought, so the instances in question mostly have no
                // stock yet and a stock-only list would be empty. Sales side keeps the
                // stock-on-hand list first; the user can toggle either way.
                showAll: docIsPurchase(),
                // "Code" column on every screen (23-Sep-2026): Lot No for a lot-controlled
                // set, Serial No for a serial-controlled one, else the instance id - and
                // translated captions, never a raw "Lot" / "GuaranteeDate" / "QtyOnHand".
                codeByControl: true,
                gridLabels: {
                    code: lbl("VAS_107_Code", "Code"),
                    guaranteeDate: lbl("VAS_107_GuaranteeDate", "Guarantee Date"),
                    qtyOnHand: lbl("VAS_107_QtyOnHand", "On Hand")
                },
                gridLabelKeys: { code: "VAS_107_Code", guaranteeDate: "VAS_107_GuaranteeDate", qtyOnHand: "VAS_107_QtyOnHand" },
                lbl: lbl, esc: esc, icon: icon,
                showBusy: showBusy, showToast: showToast,
                dateStr: dateStr, fmtMoney: fmtMoney, parseNum: parseNum,
                onApply: function (res) {
                    var asi = (res && res.M_AttributeSetInstance_ID) || 0;
                    line.values.M_AttributeSetInstance_ID = asi;
                    line.display.attrName = (res && res.description) || "";
                    markDirty(line);
                    editing = { rowId: line.rowId, field: "description" };
                    if (asi > 0) runCallout(line, "M_AttributeSetInstance_ID");
                    else render();
                },
                okDismisses: true,   // VAI154: OK without a selection restores the focus as Cancel does
                // Picker dismissed without selecting -> don't leave focus stranded;
                // land on the description field (same as a product with no attribute set).
                onClose: function () {
                    editing = { rowId: line.rowId, field: "description" };
                    render();
                }
            });
        }
        function blankAttr() { return { code: "", label: "", spec: "", priceDelta: "", availability: "", M_Attribute_ID: 0, M_AttributeValue_ID: 0 }; }
        function flattenAttrs(info) {
            var out = [];
            if (info && info.Attributes) {
                for (var a = 0; a < info.Attributes.length; a++) {
                    var attr = info.Attributes[a];
                    if (attr.Values) for (var i = 0; i < attr.Values.length; i++) {
                        var val = attr.Values[i];
                        out.push({ code: val.Code || val.Name, label: val.Name, spec: attr.Name, priceDelta: "—", availability: "—",
                            M_Attribute_ID: attr.M_Attribute_ID, M_AttributeValue_ID: val.M_AttributeValue_ID });
                    }
                }
            }
            return out;
        }

        // Stable selection identity for a list row - unique PER ROW (rowKey), so two
        // rows of the same ASI (different locators) don't select together.
        function optionKey(o) { return (o && (o.rowKey || o.key || o.code)) || ""; }

        // First row index whose instance matches the given M_AttributeSetInstance_ID
        // (one ASI may span several locator rows; the first is enough to highlight/page).
        function indexOfAsi(options, asi) {
            for (var i = 0; i < options.length; i++) {
                if ((parseInt(options[i].M_AttributeSetInstance_ID, 10) || 0) === asi) return i;
            }
            return -1;
        }

        /* Loads the product's existing M_AttributeSetInstance rows through the framework
           PAttributes/GetAttributeData endpoint - the SAME data the framework "Select
           Existing" grid (pattributeinstance.js) shows. IMPORTANT: that endpoint builds
           its own SELECT ... FROM (storage / locator / shelf-life joins) and appends
           `WHERE <the string we send>`, binding @M_Product_ID - so we must pass a WHERE
           clause (+ ORDER BY), NOT a full SELECT. The clause mirrors the framework's
           msqlWhere. Returns [] when the framework data context is unavailable. */
        function loadExistingInstances(line) {
            var pid = parseInt(line.values.M_Product_ID, 10) || 0;
            if (pid <= 0) return [];
            try {
                if (!(window.VIS && VIS.secureEngine && VIS.dataContext && typeof VIS.dataContext.getJSONData === "function")) return [];
                var where = "patr.M_Product_ID=@M_Product_ID AND patr.M_AttributeSetInstance_ID != 0 ORDER BY asi.GuaranteeDate, QtyOnHand DESC";
                var rows = VIS.dataContext.getJSONData(VIS.Application.contextUrl + "PAttributes/GetAttributeData",
                    { Sq1Atribute: VIS.secureEngine.encrypt(where), Product_ID: pid }, null);
                return flattenInstances(rows);
            } catch (e) { console.log(e); return []; }
        }
        function flattenInstances(rows) {
            var out = [];
            if (rows && rows.length) {
                for (var i = 0; i < rows.length; i++) {
                    var r = rows[i];
                    var qoh = +r.QtyOnHand || 0;
                    out.push({
                        // Per-ROW identity: GetAttributeData joins M_Storage, so one ASI can
                        // appear on several rows (one per locator) - keying selection by ASI
                        // would light up every row of that ASI. rowKey is unique per row.
                        rowKey: "r" + i,
                        key: "ASI:" + r.M_AttributeSetInstance_ID,
                        // Lot No: the lot, else the serial number - never the instance id.
                        code: r.Lot || r.SerNo || "",
                        label: r.Description || "",
                        spec: r.GuaranteeDate ? fmtDateDisplay(r.GuaranteeDate) : "",   // guarantee / expiration
                        locator: r.Value || "",                                  // l.Value (locator)
                        availability: fmtMoney(qoh),                             // QtyOnHand
                        qtyOnHand: qoh,
                        M_AttributeSetInstance_ID: r.M_AttributeSetInstance_ID,
                        M_Locator_ID: +r.M_Locator_ID || 0,
                        lot: r.Lot || "", serno: r.SerNo || "", guaranteeDate: r.GuaranteeDate ? dateStr(r.GuaranteeDate) : ""
                    });
                }
            }
            return out;
        }

        function buildAttrDialog() {
            var backdrop = $('<div class="vas-so304-dialog-backdrop" id="vasSo304Attr"></div>');
            var dialog = $('<div class="vas-so304-dialog vas-so304-dialog--wide"></div>');
            dialog.html(
                '<header class="vas-so304-dialog__header">' +
                '<div class="vas-so304-dialog__header-row"><h3 class="vas-so304-dialog__title" id="vasSo304AttrTitle" data-msgkey="VAS_107_SelectAttribute">' + esc(lbl("VAS_107_SelectAttribute", "Select attribute")) + "</h3>" +
                '<button type="button" class="vas-so304-btn vas-so304-btn--outline-pill vas-so304-is-hidden" data-act="attr-back" data-msgkey="VAS_107_Back">' + icon("arrow-left", "←") + '<span data-msgkey="VAS_107_Back">' + esc(lbl("VAS_107_Back", "Back")) + "</span></button>" +
                (attrState.info && attrState.info.IsCanCreate ?
                    '<button type="button" class="vas-so304-btn vas-so304-btn--outline-pill" data-act="attr-create" data-msgkey="VAS_107_NewAttribute">' + icon("plus", "+") + '<span data-msgkey="VAS_107_NewAttribute">' + esc(lbl("VAS_107_NewAttribute", "New attribute")) + "</span></button>" : "") + "</div>" +
                '<div class="vas-so304-dialog__type"><span class="vas-so304-badge vas-so304-badge--product" data-msgkey="VAS_107_Product">' + esc(lbl("VAS_107_Product", "Product")) + '</span><p class="vas-so304-dialog__primary-name">' + esc(attrState.product) + "</p></div>" +
                '<div class="vas-so304-search-input" id="vasSo304AttrSearchRow">' + icon("search", "🔍") + '<input type="text" id="vasSo304AttrSearch" data-msgkey="VAS_107_AttrSearch" placeholder="' + esc(lbl("VAS_107_AttrSearch", "Search attribute values")) + '" /></div>' +
                "</header>" +
                '<div class="vas-so304-dialog__body vas-so304-dialog__body--fixed">' +
                '<div id="vasSo304AttrList"' + (attrState.info && attrState.info.IsCanEdit ? ' class="vas-so304-attr-grid--editable"' : "") + '><div class="vas-so304-attr-grid__head"><div></div><div data-msgkey="Lot">' + esc(lbl("Lot", "Lot No")) + '</div><div data-msgkey="VAS_107_Description">' + esc(lbl("VAS_107_Description", "Description")) +
                '</div><div data-msgkey="GuaranteeDate">' + esc(lbl("GuaranteeDate", "Guarantee Date")) + '</div><div data-msgkey="M_Locator_ID">' + esc(lbl("M_Locator_ID", "Locator")) + '</div><div class="vas-so304-attr-h-right" data-msgkey="QtyOnHand">' + esc(lbl("QtyOnHand", "On Hand")) + "</div>" +
                (attrState.info && attrState.info.IsCanEdit ? '<div data-msgkey="VAS_107_Edit">' + esc(lbl("VAS_107_Edit", "Edit")) + "</div>" : "") +
                '</div><div class="vas-so304-attr-grid__body" id="vasSo304AttrRows"></div></div>' +
                '<div id="vasSo304AttrCreate" class="vas-so304-is-hidden">' + attrCreateForm() + "</div>" +
                "</div>" +
                '<footer class="vas-so304-dialog__footer vas-so304-dialog__footer--end">' +
                '<div id="vasSo304AttrListFoot">' +
                '<div class="vas-so304-attr-pager"><button type="button" class="vas-so304-attr-pagebtn" data-act="attr-prev" data-msgkey="VAS_107_Prev" aria-label="' + esc(lbl("VAS_107_Prev", "Previous")) + '">' + icon("chevron-left", "‹") + '</button>' +
                '<span class="vas-so304-attr-pageinfo" id="vasSo304AttrPageInfo"></span>' +
                '<button type="button" class="vas-so304-attr-pagebtn" data-act="attr-next" data-msgkey="VAS_107_Next" aria-label="' + esc(lbl("VAS_107_Next", "Next")) + '">' + icon("chevron-right", "›") + "</button></div>" +
                '<button type="button" class="vas-so304-btn vas-so304-btn--primary" data-act="attr-ok" data-msgkey="VAS_107_OK">' + esc(lbl("VAS_107_OK", "OK")) + "</button></div>" +
                '<div id="vasSo304AttrCreateFoot" class="vas-so304-is-hidden"><button type="button" class="vas-so304-btn vas-so304-btn--ghost" data-act="attr-cancel" data-msgkey="VAS_107_Cancel">' + esc(lbl("VAS_107_Cancel", "Cancel")) +
                '</button><button type="button" class="vas-so304-btn vas-so304-btn--primary" data-act="attr-submit" data-msgkey="VAS_107_AddAttribute" disabled>' + esc(lbl("VAS_107_AddAttribute", "Add attribute")) + "</button></div></footer>");
            backdrop.append(dialog);
            $("body").append(backdrop);

            // Do NOT close on outside/backdrop click - a stray click (incl. on a framework
            // lookup popup) must not dismiss the picker; it closes only via OK / Cancel.
            dialog.on("click", "[data-act=attr-create]", function () { openCreateForm(null); });
            dialog.on("click", "[data-act=attr-back],[data-act=attr-cancel]", function () { attrState.mode = "list"; attrState.editAsi = null; attrState.error = ""; renderAttr(); });
            dialog.on("click", "[data-act=attr-ok]", commitAttribute);
            dialog.on("click", "[data-act=attr-submit]", submitNewAttribute);
            dialog.on("click", "[data-act=attr-edit]", function (e) {
                e.stopPropagation();
                var key = $(this).attr("data-key");
                var o = attrState.options.filter(function (x) { return optionKey(x) === key; })[0];
                if (o) editExistingInstance(o);
            });
            dialog.on("click", "[data-act=attr-newlot]", createNewLot);
            dialog.on("click", "[data-act=attr-genserno]", generateSerNo);
            dialog.on("click", "[data-act=attr-prev]", function () { if (attrState.page > 0) { attrState.page--; renderAttrRows(); } });
            dialog.on("click", "[data-act=attr-next]", function () { attrState.page++; renderAttrRows(); });
            dialog.find("#vasSo304AttrSearch").on("input", function () { attrState.search = $(this).val(); attrState.page = 0; renderAttrRows(); });
            renderAttr();
            setTimeout(function () { dialog.find("#vasSo304AttrSearch").focus(); }, 0);
        }

        /* Dynamic create-mode form, generated from the product's M_AttributeSet
           (mirrors the framework PAttributesForm.LoadInit markup): one control per
           INSTANCE attribute - List -> <select>, Number -> numeric, Text -> text -
           plus Lot / Serial No / Guarantee Date when the set captures them. Every
           control is wrapped in the framework borderless field structure
           (`input-group vis-input-wrap` -> `vis-control-wrap` + floating <label>), so
           it matches both the PAttributesForm controls and design.md's Form Field spec
           (label above value, bottom-border-only, primary-blue utility actions). */
        function attrCreateForm() {
            var info = attrState.info || { Attributes: [] };
            var html = '<div class="vas-so304-attr-form vas-so304-more-grid">';
            var any = false;
            var attrs = (info.Attributes || []).filter(function (a) { return a.IsInstanceAttribute; });
            for (var i = 0; i < attrs.length; i++) {
                var a = attrs[i];
                any = true;
                var id = "vasSo304AttrF_" + a.M_Attribute_ID;
                var ctrl;
                if (a.ValueType === "L") {
                    ctrl = '<select id="' + id + '" placeholder=" " data-placeholder=""><option value=""> </option>';
                    for (var v = 0; v < (a.Values || []).length; v++) {
                        var val = a.Values[v];
                        ctrl += '<option value="' + val.M_AttributeValue_ID + '">' + esc((val.Code ? val.Code + " - " : "") + val.Name) + "</option>";
                    }
                    ctrl += "</select>";
                } else if (a.ValueType === "N") {
                    ctrl = '<input type="text" inputmode="decimal" id="' + id + '" placeholder=" " data-placeholder="" />';
                } else {
                    ctrl = '<input type="text" id="' + id + '" placeholder=" " data-placeholder="" />';
                }
                html += attrField(ctrl, a.Name, null, a.IsMandatory);
            }
            if (info.IsLot) { any = true; html += attrField(attrTextInput("vasSo304AttrLot", true), lbl("VAS_107_Lot", "Lot"), attrFieldBtn("attr-newlot", lbl("VAS_107_NewLot", "New"), "VAS_107_NewLot"), false, "VAS_107_Lot"); }
            if (info.IsSerNo) { any = true; html += attrField(attrTextInput("vasSo304AttrSerNo", true), lbl("VAS_107_SerialNo", "Serial No"), attrFieldBtn("attr-genserno", lbl("VAS_107_Generate", "Generate"), "VAS_107_Generate"), false, "VAS_107_SerialNo"); }
            if (info.IsGuaranteeDate) { any = true; html += attrField('<input type="date" id="vasSo304AttrGuarantee" placeholder=" " data-placeholder="" />', lbl("VAS_107_GuaranteeDate", "Guarantee Date"), null, false, "VAS_107_GuaranteeDate"); }
            html += "</div>";
            if (!any) html = '<p class="vas-so304-empty-message" data-msgkey="VAS_107_NoInstanceAttr">' + esc(lbl("VAS_107_NoInstanceAttr", "No instance attributes to capture")) + "</p>";
            return html + '<p class="vas-so304-form-error vas-so304-is-hidden" id="vasSo304AttrCreateError"></p>';
        }

        /* Wrap a control (HTML string) in the framework borderless floating-label field
           structure. `btnHtml` (optional) adds a trailing utility action via
           .input-group-append (the control then carries data-hasbtn so vis-input-wrap
           reserves room for it). The framework CSS renders the floating <label>; the
           mandatory asterisk is added manually for these non-dictionary controls. */
        function attrField(ctrlHtml, caption, btnHtml, mandatory, key) {
            var cap = esc(caption) + (mandatory ? ' <em class="vas-so304-req">*</em>' : "");
            var inner = '<div class="vis-control-wrap">' + ctrlHtml + "<label" + msgKeyAttr(key) + ">" + cap + "</label></div>";
            if (btnHtml) return '<div class="input-group vis-input-wrap">' + inner + '<div class="input-group-append">' + btnHtml + "</div></div>";
            return '<div class="input-group vis-input-wrap">' + inner + "</div>";
        }
        function attrTextInput(id, hasBtn) {
            return '<input type="text" id="' + id + '" placeholder=" " data-placeholder=""' + (hasBtn ? ' data-hasbtn=" "' : "") + " />";
        }
        // Trailing utility action button (Lot + New, Serial No + Generate) - primary-blue
        // text action per design.md's Right Utility Icons / action-link guidance.
        function attrFieldBtn(act, label, key) {
            return '<button type="button" class="vas-so304-attr-fieldbtn" data-act="' + act + '"' + msgKeyAttr(key) + '>' + esc(label) + "</button>";
        }

        /* Create a new lot for the product via the framework PAttributes/CreateLot
           endpoint and drop the generated lot number into the Lot field. */
        function createNewLot() {
            var line = attrState.line;
            var pid = parseInt(line.values.M_Product_ID, 10) || 0;
            var asi = parseInt(line.values.M_AttributeSetInstance_ID, 10) || 0;
            if (pid <= 0) return;
            showBusy(true);
            $.ajax({
                url: VIS.Application.contextUrl + "PAttributes/CreateLot",
                type: "GET", dataType: "json",
                data: { mAttributeSetInstanceId: asi, mProductId: pid },
                success: function (res) {
                    showBusy(false);
                    var r = (res && typeof res.result !== "undefined") ? res.result : res;
                    if (r && r.Name != null) { $("#vasSo304AttrLot").val(r.Name); attrState.newLotId = r.Key; }
                    else showToast(lbl("VAS_107_LotFailed", "Could not create lot"), "VAS_107_LotFailed");
                },
                error: function (e) { console.log(e); showBusy(false); showToast(lbl("VAS_107_LotFailed", "Could not create lot"), "VAS_107_LotFailed"); }
            });
        }
        /* Generate the next serial number for the product via the framework
           PAttributes/GetSerNo endpoint and drop it into the Serial No field. */
        function generateSerNo() {
            var line = attrState.line;
            var pid = parseInt(line.values.M_Product_ID, 10) || 0;
            var asi = parseInt(line.values.M_AttributeSetInstance_ID, 10) || 0;
            if (pid <= 0) return;
            showBusy(true);
            $.ajax({
                url: VIS.Application.contextUrl + "PAttributes/GetSerNo",
                type: "GET", dataType: "json",
                data: { mAttributeSetInstanceId: asi, mProductId: pid },
                success: function (res) {
                    showBusy(false);
                    var r = (res && typeof res.result !== "undefined") ? res.result : res;
                    if (r != null && String(r).length) $("#vasSo304AttrSerNo").val(r);
                    else showToast(lbl("VAS_107_SerNoFailed", "Could not generate serial number"), "VAS_107_SerNoFailed");
                },
                error: function (e) { console.log(e); showBusy(false); showToast(lbl("VAS_107_SerNoFailed", "Could not generate serial number"), "VAS_107_SerNoFailed"); }
            });
        }

        function renderAttr() {
            var d = $("#vasSo304Attr");
            var isCreate = attrState.mode === "create";
            d.find("#vasSo304AttrSearchRow").toggleClass("vas-so304-is-hidden", isCreate);
            d.find("#vasSo304AttrTitle").toggleClass("vas-so304-is-hidden", isCreate);
            d.find("[data-act=attr-back]").toggleClass("vas-so304-is-hidden", !isCreate);
            d.find("[data-act=attr-create]").toggleClass("vas-so304-is-hidden", isCreate);
            d.find("#vasSo304AttrList").toggleClass("vas-so304-is-hidden", isCreate);
            d.find("#vasSo304AttrCreate").toggleClass("vas-so304-is-hidden", !isCreate);
            d.find("#vasSo304AttrListFoot").toggleClass("vas-so304-is-hidden", isCreate);
            d.find("#vasSo304AttrCreateFoot").toggleClass("vas-so304-is-hidden", !isCreate);
            if (isCreate) {
                // Submit button reflects edit (update existing) vs add (new) mode.
                d.find("[data-act=attr-submit]").text(attrState.editAsi ? lbl("VAS_107_UpdateAttribute", "Update attribute") : lbl("VAS_107_AddAttribute", "Add attribute"))
                    .attr("data-msgkey", attrState.editAsi ? "VAS_107_UpdateAttribute" : "VAS_107_AddAttribute");
                updateAttrError(); updateAttrSubmit();
                setTimeout(function () { d.find("#vasSo304AttrCreate").find("input, select").first().focus(); }, 0);
            }
            else renderAttrRows();
        }

        var ATTR_PAGE_SIZE = 20;
        function renderAttrRows() {
            var body = $("#vasSo304AttrRows"); body.empty();
            var canEdit = !!(attrState.info && attrState.info.IsCanEdit);
            var q = (attrState.search || "").trim().toLowerCase();
            var matched = attrState.options.filter(function (o) {
                if (!q) return true;
                return (o.code + " " + o.label + " " + o.spec + " " + (o.locator || "")).toLowerCase().indexOf(q) !== -1;
            });
            // Clamp the page to the available range, then take this page's 20 rows.
            var pageCount = Math.max(1, Math.ceil(matched.length / ATTR_PAGE_SIZE));
            if (attrState.page > pageCount - 1) attrState.page = pageCount - 1;
            if (attrState.page < 0) attrState.page = 0;
            var start = attrState.page * ATTR_PAGE_SIZE;
            var visible = matched.slice(start, start + ATTR_PAGE_SIZE);
            renderAttrPager(matched.length, pageCount, start, visible.length);
            if (!matched.length) { body.append('<p class="vas-so304-empty-message" data-msgkey="VAS_107_NoMatches">' + esc(lbl("VAS_107_NoMatches", "No matches")) + "</p>"); return; }
            // Row is a div (not a <button>) so the per-row Edit button can nest legally.
            visible.forEach(function (o) {
                var $row = $('<div class="vas-so304-attr-grid__row" role="button" tabindex="0"></div>');
                var key = optionKey(o);
                if (key === attrState.selected) $row.addClass("is-selected");
                var editCell = (canEdit && o.M_AttributeSetInstance_ID > 0) ?
                    '<span class="vas-so304-attr-edit"><button type="button" class="vas-so304-attr-editbtn" data-act="attr-edit" data-key="' + esc(key) +
                    '" data-msgkey="VAS_107_Edit" title="' + esc(lbl("VAS_107_Edit", "Edit")) + '">' + icon("pencil", "✎") + "</button></span>" : (canEdit ? "<span></span>" : "");
                $row.html('<span class="vas-so304-attr-radio">' + (key === attrState.selected ? '<span class="vas-so304-attr-radio__dot"></span>' : "") + "</span>" +
                    '<span class="vas-so304-attr-code">' + esc(o.code) + '</span><span class="vas-so304-attr-label">' + esc(o.label) + "</span>" +
                    '<span class="vas-so304-attr-spec">' + esc(o.spec) + '</span><span class="vas-so304-attr-delta">' + esc(o.locator || "—") + "</span>" +
                    '<span class="vas-so304-attr-avail">' + esc(o.availability) + "</span>" + editCell);
                // Ignore clicks on the Edit button - the row's re-render would detach it
                // before the delegated attr-edit handler runs, so let that handler take it.
                $row.on("click", function (e) { if ($(e.target).closest("[data-act=attr-edit]").length) return; attrState.selected = key; renderAttrRows(); });
                $row.on("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); attrState.selected = key; renderAttrRows(); } });
                body.append($row);
            });
        }

        /* Update the list pager: "start-end of total" + prev/next enabled state. */
        function renderAttrPager(total, pageCount, start, shown) {
            var info = $("#vasSo304AttrPageInfo");
            if (!info.length) return;
            if (!total) { info.text(lbl("VAS_107_NoRecords", "No records")).attr("data-msgkey", "VAS_107_NoRecords"); }
            else { info.text((start + 1) + "-" + (start + shown) + " " + lbl("VAS_107_Of", "of") + " " + total).attr("data-msgkey", "VAS_107_Of"); }
            $("#vasSo304Attr [data-act=attr-prev]").prop("disabled", attrState.page <= 0);
            $("#vasSo304Attr [data-act=attr-next]").prop("disabled", attrState.page >= pageCount - 1);
        }

        /* Switch the dialog into create/edit mode. Rebuilds the create form fresh (so a
           prior edit's prefilled values don't linger) and, when an existing instance is
           passed, autofills it for editing. editAsi != null -> the submit UPDATES that
           M_AttributeSetInstance in place; null -> creates a new one. */
        function openCreateForm(editAsi) {
            attrState.editAsi = editAsi || null;
            attrState.mode = "create";
            attrState.error = "";
            $("#vasSo304AttrCreate").html(attrCreateForm());   // fresh, empty controls
            renderAttr();
            if (editAsi) prefillCreateForm(editAsi);
        }

        /* Edit an existing instance in the panel's OWN create form: open it, autofill the
           selected record's values (set-level lot/serno/guarantee from the row, plus the
           per-attribute values fetched from GetInstanceValues), and let the user update.
           Shown only when the role allows editing (info.IsCanEdit). */
        function editExistingInstance(o) {
            if (!o || o.M_AttributeSetInstance_ID <= 0) return;
            openCreateForm(o);
        }

        /* Autofill the (already-rendered) create form from an existing instance. */
        function prefillCreateForm(o) {
            if (o.lot) $("#vasSo304AttrLot").val(o.lot);
            if (o.serno) $("#vasSo304AttrSerNo").val(o.serno);
            if (o.guaranteeDate) $("#vasSo304AttrGuarantee").val(o.guaranteeDate);
            var asi = parseInt(o.M_AttributeSetInstance_ID, 10) || 0;
            if (asi <= 0) return;
            showBusy(true);
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/GetInstanceValues",
                type: "GET", dataType: "json", data: { M_AttributeSetInstance_ID: asi },
                success: function (raw) {
                    showBusy(false);
                    if (attrState.mode !== "create" || !attrState.editAsi || attrState.editAsi.M_AttributeSetInstance_ID !== asi) return;  // moved on
                    var vals = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (!vals || !vals.length) return;
                    for (var i = 0; i < vals.length; i++) {
                        var v = vals[i], $el = $("#vasSo304AttrF_" + v.M_Attribute_ID);
                        if (!$el.length) continue;
                        if (v.ValueType === "L") $el.val(v.M_AttributeValue_ID > 0 ? String(v.M_AttributeValue_ID) : "");
                        else if (v.ValueType === "N") $el.val(v.NumberValue != null ? String(v.NumberValue) : "");
                        else $el.val(v.StringValue || "");
                    }
                },
                error: function (e) { console.log(e); showBusy(false); }
            });
        }

        function updateAttrError() {
            var el = $("#vasSo304AttrCreateError");
            el.text(attrState.error).toggleClass("vas-so304-is-hidden", !attrState.error)
                .attr("data-msgkey", attrState.error ? msgKeys(attrState.errorKey) : null);
        }
        // The dynamic form validates on submit, so the button stays enabled.
        function updateAttrSubmit() { $("#vasSo304Attr [data-act=attr-submit]").prop("disabled", false); }
        function attrErr(name) { attrState.errorKey = "VAS_107_FieldRequired"; attrState.error = lbl("VAS_107_FieldRequired", "Required") + ": " + name; updateAttrError(); }

        function commitAttribute() {
            var sel = attrState.options.filter(function (o) { return optionKey(o) === attrState.selected; })[0];
            var line = attrState.line;
            if (!sel) { closeDialogs(); return; }
            // Unchanged selection: the dialog pre-selects the line's current instance, so
            // OK'ing without picking a different one must NOT re-dirty the line or re-run
            // the callout (that would reset the attribute / price). Just close.
            var curAsi = parseInt(line.values.M_AttributeSetInstance_ID, 10) || 0;
            if (curAsi > 0 && (parseInt(sel.M_AttributeSetInstance_ID, 10) || 0) === curAsi) {
                closeDialogs();
                return;
            }
            // Reuse an existing M_AttributeSetInstance loaded via GetAttributeData:
            // bind it straight to the line and re-run the callout - no save needed.
            if (sel.M_AttributeSetInstance_ID > 0) {
                line.values.M_AttributeSetInstance_ID = sel.M_AttributeSetInstance_ID;
                line.display.attrName = sel.label || sel.code; markDirty(line);
                closeDialogs(); editing = { rowId: line.rowId, field: "description" };
                runCallout(line, "M_AttributeSetInstance_ID");
                return;
            }
            // A client-created option has no real value id — store its code as the
            // display attribute but it cannot persist as an M_AttributeSetInstance.
            if (!sel.M_AttributeValue_ID) {
                line.display.attrName = sel.code; markDirty(line);
                closeDialogs(); editing = { rowId: line.rowId, field: "description" }; render();
                showToast(lbl("VAS_107_AttrNotPersisted", "New attribute is display-only until it exists in the product attribute set"), "VAS_107_AttrNotPersisted");
                return;
            }
            showBusy(true);
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/SaveAttribute",
                type: "POST", dataType: "json",
                data: { payload: JSON.stringify({ M_Product_ID: line.values.M_Product_ID, Lot: "", SerNo: "", GuaranteeDate: "",
                    Values: [{ M_Attribute_ID: sel.M_Attribute_ID, ValueType: "L", M_AttributeValue_ID: sel.M_AttributeValue_ID, DisplayValue: sel.label }] }) },
                success: function (raw) {
                    showBusy(false);
                    var res = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (res && res.M_AttributeSetInstance_ID > 0) {
                        line.values.M_AttributeSetInstance_ID = res.M_AttributeSetInstance_ID;
                        line.display.attrName = sel.code; markDirty(line);
                        closeDialogs(); editing = { rowId: line.rowId, field: "description" };
                        runCallout(line, "M_AttributeSetInstance_ID");
                    } else { showToast(lbl("VAS_107_AttrSaveFailed", "Could not save attribute"), "VAS_107_AttrSaveFailed"); }
                },
                error: function (err) { console.log(err); showBusy(false); showToast(lbl("VAS_107_AttrSaveFailed", "Could not save attribute"), "VAS_107_AttrSaveFailed"); }
            });
        }

        /* Collect the dynamic controls, build a real M_AttributeSetInstance through
           SaveAttribute (lot / serial / guarantee + typed attribute values), then
           set it on the line and re-run the callout. */
        function submitNewAttribute() {
            var info = attrState.info || { Attributes: [] };
            var line = attrState.line;
            attrState.error = "";
            var values = [], labelParts = [];
            var attrs = (info.Attributes || []).filter(function (a) { return a.IsInstanceAttribute; });
            for (var i = 0; i < attrs.length; i++) {
                var a = attrs[i];
                var $el = $("#vasSo304AttrF_" + a.M_Attribute_ID);
                var raw = $el.val();
                var empty = (raw == null || String(raw).trim() === "");
                if (a.ValueType === "L") {
                    var vid = parseInt(raw, 10) || 0;
                    if (!vid) { if (a.IsMandatory) { attrErr(a.Name); return; } continue; }
                    var txt = $el.find("option:selected").text();
                    values.push({ M_Attribute_ID: a.M_Attribute_ID, ValueType: "L", M_AttributeValue_ID: vid, DisplayValue: txt });
                    labelParts.push(txt);
                } else if (a.ValueType === "N") {
                    if (empty) { if (a.IsMandatory) { attrErr(a.Name); return; } continue; }
                    var num = parseNum(raw);
                    values.push({ M_Attribute_ID: a.M_Attribute_ID, ValueType: "N", NumberValue: num, DisplayValue: String(num) });
                    labelParts.push(a.Name + ": " + num);
                } else {
                    if (empty) { if (a.IsMandatory) { attrErr(a.Name); return; } continue; }
                    values.push({ M_Attribute_ID: a.M_Attribute_ID, ValueType: "S", StringValue: String(raw), DisplayValue: String(raw) });
                    labelParts.push(String(raw));
                }
            }
            var lot = info.IsLot ? ($("#vasSo304AttrLot").val() || "") : "";
            var serno = info.IsSerNo ? ($("#vasSo304AttrSerNo").val() || "") : "";
            var guarantee = info.IsGuaranteeDate ? ($("#vasSo304AttrGuarantee").val() || "") : "";
            if (lot) labelParts.push(lbl("VAS_107_Lot", "Lot") + ": " + lot);
            if (serno) labelParts.push(lbl("VAS_107_SerialNo", "Serial No") + ": " + serno);
            if (!values.length && !lot && !serno && !guarantee) {
                attrState.errorKey = "VAS_107_NothingEntered";
                attrState.error = lbl("VAS_107_NothingEntered", "Enter at least one attribute value"); updateAttrError(); return;
            }

            showBusy(true);
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/SaveAttribute",
                type: "POST", dataType: "json",
                // editAsi set -> UPDATE that instance in place; else create a new one.
                data: { payload: JSON.stringify({ M_Product_ID: line.values.M_Product_ID,
                    M_AttributeSetInstance_ID: (attrState.editAsi && attrState.editAsi.M_AttributeSetInstance_ID) || 0,
                    Lot: lot, SerNo: serno, GuaranteeDate: guarantee, Values: values }) },
                success: function (raw) {
                    showBusy(false);
                    var res = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (res && res.M_AttributeSetInstance_ID > 0) {
                        line.values.M_AttributeSetInstance_ID = res.M_AttributeSetInstance_ID;
                        line.display.attrName = res.Description || labelParts.join(", "); markDirty(line);
                        line.display.attrMsg = res.Description ? null
                            : { text: line.display.attrName, keys: msgKeys(lot ? "VAS_107_Lot" : null, serno ? "VAS_107_SerialNo" : null) };
                        closeDialogs(); editing = { rowId: line.rowId, field: "description" };
                        runCallout(line, "M_AttributeSetInstance_ID");
                    } else { showToast(lbl("VAS_107_AttrSaveFailed", "Could not save attribute"), "VAS_107_AttrSaveFailed"); }
                },
                error: function (err) { console.log(err); showBusy(false); showToast(lbl("VAS_107_AttrSaveFailed", "Could not save attribute"), "VAS_107_AttrSaveFailed"); }
            });
        }

        /* ---------- scan dialog ---------- */
        function openScanDialog() {
            // An unsaved header edit no longer blocks: the header is saved before the lines (saveHeaderThen).
            closeDialogs();
            scanState = { rows: [], input: "", error: "" };
            var backdrop = $('<div class="vas-so304-dialog-backdrop" id="vasSo304Scan"></div>');
            var dialog = $('<div class="vas-so304-dialog vas-so304-dialog--wide"></div>');
            dialog.html(
                '<header class="vas-so304-dialog__header">' +
                '<div class="vas-so304-dialog__header-row"><div class="vas-so304-dialog__title-block">' + icon("scan-line", "▭") + '<h3 class="vas-so304-dialog__title" data-msgkey="VAS_107_QuickAddBarcode">' + esc(lbl("VAS_107_QuickAddBarcode", "Quick add by barcode")) + "</h3></div>" +
                '<p class="vas-so304-dialog__hint" data-msgkey="VAS_107_ScanToReviewSubmit">' + esc(lbl("VAS_107_ScanToReviewSubmit", "Scan to add · review · submit")) + "</p></div>" +
                '<p class="vas-so304-dialog__sub" data-msgkey="VAS_107_ScanHint">' + esc(lbl("VAS_107_ScanHint", "Scan a product barcode; items collect below. Duplicate scans increase quantity.")) + "</p>" +
                '<div class="vas-so304-scan-input"><button type="button" class="vas-so304-scan-input__icon" data-act="sim-scan" data-msgkey="VAS_107_SimulateScan" title="' + esc(lbl("VAS_107_SimulateScan", "Simulate scan")) + '">' + icon("scan-line", "▭") + "</button>" +
                '<input type="text" id="vasSo304ScanInput" data-msgkey="VAS_107_ListeningScans" placeholder="' + esc(lbl("VAS_107_ListeningScans", "Listening for scans… (type a code + Enter)")) + '" autocomplete="off" /></div>' +
                '<p class="vas-so304-dialog__error vas-so304-is-hidden" id="vasSo304ScanError"></p></header>' +
                '<div class="vas-so304-dialog__body vas-so304-dialog__body--fixed">' +
                '<div class="vas-so304-scan-empty" id="vasSo304ScanEmpty"><div class="vas-so304-scan-empty__badge">' + icon("scan-line", "▭") + "</div>" +
                '<p class="vas-so304-scan-empty__title" data-msgkey="VAS_107_ScanToBegin">' + esc(lbl("VAS_107_ScanToBegin", "Scan a barcode to begin")) + '</p><p class="vas-so304-scan-empty__hint">e.g. PRD-BLW-001 · CHG-INS-001</p></div>' +
                '<div class="vas-so304-scan-grid vas-so304-is-hidden" id="vasSo304ScanGrid"><div class="vas-so304-scan-grid__head"><div data-msgkey="VAS_107_Code">' + esc(lbl("VAS_107_Code", "Code")) + '</div><div data-msgkey="VAS_107_ProductCharge">' + esc(lbl("VAS_107_ProductCharge", "Product / Charge")) +
                '</div><div data-msgkey="VAS_107_Status">' + esc(lbl("VAS_107_Status", "Status")) + '</div><div data-msgkey="VAS_107_Qty">' + esc(lbl("VAS_107_Qty", "Qty")) + '</div><div></div></div><div class="vas-so304-scan-grid__body" id="vasSo304ScanRows"></div></div></div>' +
                '<footer class="vas-so304-dialog__footer"><p class="vas-so304-dialog__summary" id="vasSo304ScanSummary" data-msgkey="VAS_107_NoScans">' + esc(lbl("VAS_107_NoScans", "No scans yet")) + "</p>" +
                '<div class="vas-so304-dialog__actions"><button type="button" class="vas-so304-btn vas-so304-btn--ghost" data-act="close-scan" data-msgkey="VAS_107_Cancel">' + esc(lbl("VAS_107_Cancel", "Cancel")) +
                '</button><button type="button" class="vas-so304-btn vas-so304-btn--primary" data-act="submit-scan" data-msgkey="VAS_107_AddLines" disabled>' + esc(lbl("VAS_107_AddLines", "Add lines")) + "</button></div></footer>");
            backdrop.append(dialog);
            $("body").append(backdrop);

            backdrop.on("mousedown", function (e) { if (e.target === backdrop[0]) closeDialogs(); });
            var $field = dialog.find("#vasSo304ScanInput");
            $field.on("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); handleScan($field.val()); $field.val(""); } });
            dialog.on("click", "[data-act=sim-scan]", function () { $field.focus(); });
            dialog.on("click", "[data-act=close-scan]", closeDialogs);
            dialog.on("click", "[data-act=submit-scan]", submitScan);
            dialog.on("click", ".vas-so304-scan-del", function () { var id = $(this).attr("data-id"); scanState.rows = scanState.rows.filter(function (r) { return r.id !== id; }); renderScanRows(); });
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
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/ScanLookup",
                type: "GET", dataType: "json", data: { C_Order_ID: parent.C_Order_ID, code: code },
                success: function (raw) {
                    var it = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    scanState.rows.push({ id: "s" + (++rowCounter), code: code, item: (it && it.RecordId > 0) ? it : null, qty: "1" });
                    scanState.errorKey = "VAS_107_NoMatchFor";
                    scanState.error = (it && it.RecordId > 0) ? "" : lbl("VAS_107_NoMatchFor", "No catalog match for") + ' "' + code + '"';
                    renderScanRows();
                },
                error: function (err) { console.log(err); }
            });
        }

        function renderScanRows() {
            var d = $("#vasSo304Scan"); if (!d.length) return;
            var err = d.find("#vasSo304ScanError");
            err.toggleClass("vas-so304-is-hidden", !scanState.error).text(scanState.error)
                .attr("data-msgkey", scanState.error ? msgKeys(scanState.errorKey) : null);
            var empty = d.find("#vasSo304ScanEmpty"), grid = d.find("#vasSo304ScanGrid");
            if (!scanState.rows.length) { empty.removeClass("vas-so304-is-hidden"); grid.addClass("vas-so304-is-hidden"); }
            else {
                empty.addClass("vas-so304-is-hidden"); grid.removeClass("vas-so304-is-hidden");
                var body = d.find("#vasSo304ScanRows"); body.empty();
                scanState.rows.forEach(function (r) {
                    var matched = !!r.item;
                    var badge = matched ? (r.item.Kind === "C" ? "charge" : "product") : "danger";
                    var blabel = matched ? (r.item.Kind === "C" ? lbl("VAS_107_Charge", "Charge") : lbl("VAS_107_Product", "Product")) : lbl("VAS_107_Unknown", "Unknown");
                    var row = $('<div class="vas-so304-scan-grid__row' + (matched ? "" : " is-unknown") + '"></div>');
                    row.html('<span class="vas-so304-scan-grid__code">' + esc(r.code) + '</span><span class="vas-so304-scan-grid__name">' + esc(matched ? r.item.DisplayName : "—") +
                        '</span><span class="vas-so304-badge vas-so304-badge--' + badge + '"' + msgKeyAttr(matched ? (r.item.Kind === "C" ? "VAS_107_Charge" : "VAS_107_Product") : "VAS_107_Unknown") + '>' + esc(blabel) + "</span>" +
                        '<div class="vas-so304-qty-stepper"><button type="button" data-qminus="' + r.id + '" ' + (!matched || parseInt(r.qty, 10) <= 1 ? "disabled" : "") + ">−</button>" +
                        '<input type="text" inputmode="numeric" data-qinput="' + r.id + '" value="' + esc(r.qty) + '" ' + (matched ? "" : "disabled") + ' />' +
                        '<button type="button" data-qplus="' + r.id + '" ' + (matched ? "" : "disabled") + ">+</button></div>" +
                        '<button type="button" class="vas-so304-icon-btn--danger vas-so304-scan-del" data-id="' + r.id + '">' + icon("trash", "🗑") + "</button>");
                    body.append(row);
                });
            }
            var matched = scanState.rows.filter(function (r) { return !!r.item; });
            var units = matched.reduce(function (a, r) { return a + (parseInt(r.qty || "0", 10) || 0); }, 0);
            var unknown = scanState.rows.length - matched.length;
            d.find("#vasSo304ScanSummary").text(!scanState.rows.length ? lbl("VAS_107_NoScans", "No scans yet")
                : matched.length + " " + lbl("VAS_107_Matched", "matched") + " · " + units + " " + lbl("VAS_107_Units", "unit(s)") + (unknown > 0 ? " · " + unknown + " " + lbl("VAS_107_Unknown", "unknown") : ""))
                .attr("data-msgkey", !scanState.rows.length ? "VAS_107_NoScans" : msgKeys("VAS_107_Matched", "VAS_107_Units", unknown > 0 ? "VAS_107_Unknown" : null));
            d.find("[data-act=submit-scan]").prop("disabled", matched.length === 0).text(lbl("VAS_107_AddLines", "Add lines") + (matched.length ? " (" + matched.length + ")" : ""));
        }

        function submitScan() {
            var added = [];
            var maxLine = 0;
            for (var i = 0; i < lines.length; i++) maxLine = Math.max(maxLine, lines[i].values.Line || 0);
            scanState.rows.forEach(function (r) {
                if (!r.item) return;
                maxLine += 10;
                var line = {
                    rowId: "r" + (++rowCounter), status: "new", dirty: true, _priceOverride: false,
                    _productType: r.item.Kind === "C" ? "" : (r.item.ProductType || ""),
                    values: { C_OrderLine_ID: 0, Line: maxLine, M_Product_ID: r.item.Kind === "C" ? 0 : r.item.RecordId, C_Charge_ID: r.item.Kind === "C" ? r.item.RecordId : 0,
                        M_AttributeSetInstance_ID: 0, QtyOrdered: parseInt(r.qty || "1", 10) || 1, QtyEntered: parseInt(r.qty || "1", 10) || 1, C_UOM_ID: 0, PriceEntered: 0, C_Tax_ID: 0, Discount: 0, Notes: "", Description: "" },
                    display: { productName: r.item.Kind === "C" ? "" : r.item.DisplayName, chargeName: r.item.Kind === "C" ? r.item.DisplayName : "", uomName: "", taxName: "", attrName: "", hasAttributeSet: !!r.item.HasAttributeSet }
                };
                seedAllColumns(line.values);
                lines.unshift(line); added.push(line);
            });
            closeDialogs(); render();
            added.forEach(function (l) { runCallout(l, l.values.C_Charge_ID > 0 ? "C_Charge_ID" : "M_Product_ID"); });
        }

        /* Tab off the last cell ("...") saves the pending row(s). A new line is NOT
           auto-created - the user adds the next line manually via the Add button. A
           blank/invalid row blocks with the same message the Save button shows. */
        function saveThenAddLine() {
            if (!panelEditable()) { showToast(docMsg("VAS_107_OrderNotEditable", "This {0} cannot take new lines"), docMsgKeys("VAS_107_OrderNotEditable", "This {0} cannot take new lines")); return; }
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
            // Core fields drive the business setters; Values carries the full column
            // bag so every callout-set column is persisted server-side.
            return { C_OrderLine_ID: v.C_OrderLine_ID || 0, RowKey: l.rowId, Line: v.Line || 0, M_Product_ID: v.M_Product_ID || 0, C_Charge_ID: v.C_Charge_ID || 0,
                M_AttributeSetInstance_ID: v.M_AttributeSetInstance_ID || 0, QtyEntered: v.QtyEntered || 0, QtyOrdered: v.QtyOrdered || 0, C_UOM_ID: v.C_UOM_ID || 0,
                PriceEntered: v.PriceEntered || 0, C_Tax_ID: v.C_Tax_ID || 0, Discount: v.Discount || 0, Description: v.Description || "",
                Values: v,
                // Columns the user intentionally changed in the Additional Info modal.
                // ApplyExtraColumns uses this list to distinguish a deliberate null (should be
                // persisted) from a column the user never touched (should keep the DB value).
                TouchedCols: l._dynTouched ? Object.keys(l._dynTouched) : [] };
        }

        /* Replay any rows queued while a save was in flight. Called from the success / error
           handlers of saveRows so rows the user edited or added during the previous POST are
           picked up automatically without requiring another explicit Save click. */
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

        /* Run fn once every in-flight callout has applied its values — immediately when none
           is pending. Used by Save so a qty/price typed and Saved without tabbing out is
           persisted with the callout's recomputed price / tax / amounts. */
        function afterCallouts(fn) {
            if (!calloutPending) { fn(); return; }
            var ran = false;
            var once = function () { if (ran) return; ran = true; fn(); };
            calloutWaiters.push(once);
            // Backstop: never let a wedged callout block Save forever.
            setTimeout(once, CALLOUT_WAIT_MS);
        }

        /* The single Save entry point for every user gesture (Save button, keyboard shortcut).
           Commits the focused cell then waits for any in-flight callout to finish before
           posting — so the line saves with the recomputed price / tax / amounts. */
        function flushAndSave() {
            // An unsaved header edit no longer blocks: the header is saved before the lines (saveHeaderThen).
            flushActiveEdit();
            afterCallouts(function () { saveRows(); });
        }

        /* Save the currently-unsaved lines as a non-blocking batch. Each saved row shows
           its OWN per-row spinner (like a callout) instead of a panel-wide overlay, and
           is locked from editing until the save returns - so the user can keep working
           (Add line, edit other rows) while the save is in flight.
           restrictIds (optional): map of rowId -> true. When supplied only those rows are
           saved; used by flushPendingSave to replay a queued partial batch.
           headerReady: the header was just saved by saveHeaderThen (do not save it again). */
        function saveRows(done, restrictIds, headerReady) {
            commitMorePopover();
            // read-only when doc completed/void/reversed/closed (VAS163 2026-12-04: Description saves during approval)
            if (!panelEditable() && !descriptionOnly()) { if (done) done(false); return; }
            var batch = unsavedLines();
            if (restrictIds) batch = batch.filter(function (l) { return restrictIds[l.rowId]; });
            if (!batch.length && !restrictIds) {   // every screen since 23-Sep-2026
                // Nothing saveable, but a new line with NO product / charge is on the
                // page: it is not in the batch (unsavedLines needs a product), so Save
                // used to do nothing at all. Flag it in place instead, with the same
                // wording the full validation gives - on a release that is the request to
                // pick the blanket order line.
                var blank = lines.filter(function (l) { return !l._saving && l.status === "new" && !(l.values.M_Product_ID > 0 || l.values.C_Charge_ID > 0); });
                if (blank.length) { validateUnsaved(blank); if (done) done(false); return; }
            }
            if (!batch.length || !parent) { if (done) done(false); return; }
            if (!validateUnsaved(batch)) { if (done) done(false); return; }   // AD_Column mandatory validation
            // Header changed on the tab: save it first (confirm), then these lines. The header
            // save reloads the panel and may re-price the lines, so the batch is rebuilt then.
            if (!headerReady && tabHasUnsavedChanges()) {
                saveHeaderThen(function (ok) { if (ok) saveRows(done, restrictIds, true); else if (done) done(false); });
                return;
            }
            // Prevent a concurrent POST from racing on the same DB transaction.
            // Queue the row IDs instead; flushPendingSave replays them once this POST returns.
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
            batch.forEach(function (l) { l._saving = true; setRowBusy(l, true, lbl("VAS_107_Saving", "Saving…"), "VAS_107_Saving"); });
            renderHeaderButtons();   // the batch no longer counts as "unsaved" -> Save mutes
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/SaveLines",
                type: "POST", dataType: "json", data: { payload: JSON.stringify({ C_Order_ID: parent.C_Order_ID, AD_Window_ID: $self.AD_Window_ID || 0, Page: linePage, Lines: rows }) },
                success: function (raw) {
                    batch.forEach(function (l) { l._saving = false; });
                    var res = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    saveInFlight = false;
                    if (res && res.Success) { applyLinePaging(res); mergeSavedLines(batch, res.Lines); showToast(lbl("VAS_107_LinesSaved", "Lines saved"), "VAS_107_LinesSaved"); refreshSummary(); refreshHeaderRecord(); if (done) done(true); }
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
           Falls back to the first row (then a toast) for a batch-level error with no per-line
           mapping. */
        /* A save error the server sends as a message KEY (FriendlySaveError's
           VAS_304_PriceCantbeChanged) is shown through VIS.Msg; any other text is as it came. */
        function saveErrorText(msg) {
            if (!msg) return lbl("VAS_107_SaveFailed", "Save failed");
            if (msg === "VAS_304_PriceCantbeChanged") return lbl(msg, "Price Can't be Changed.");
            return msg;
        }
        function showServerSaveErrors(batch, res) {
            var errs = (res && res.LineErrors) || [];
            var mapped = 0;
            for (var i = 0; i < errs.length; i++) {
                var l = findBatchLine(batch, errs[i]);
                if (l) {
                    l._error = saveErrorText(errs[i].Message);
                    l._errorKey = !errs[i].Message ? "VAS_107_SaveFailed" : (errs[i].Message === "VAS_304_PriceCantbeChanged" ? errs[i].Message : null);
                    mapped++;
                }
            }
            if (!mapped) {
                // No per-line info (e.g. a batch-level exception) - still show it in place on
                // the first row, and toast as a safety net.
                var detail = (res && res.ErrorDetail) ? res.ErrorDetail : "";
                // VAS163 2026-12-03: docMsg - server keys such as VAS_107_DocAwaitingApproval carry {0}.
                var msg = docMsg((res && res.ErrorKey) || "VAS_107_SaveFailed", "Save failed") + (detail ? " - " + detail : "");
                var msgKey = (res && res.ErrorKey) || "VAS_107_SaveFailed";
                if (batch.length) { batch[0]._error = msg; batch[0]._errorKey = msgKey; } else showToast(msg, msgKey);
            }
            render();
            var $first = $linesBody.find(".vas-so304-row--line.is-invalid").first();
            if ($first.length && $first[0].scrollIntoView) $first[0].scrollIntoView({ block: "nearest" });
        }

        /* Match a server LineSaveError back to its client line: by RowKey (the client rowId),
           then by C_OrderLine_ID (existing lines), then by Line number. */
        function findBatchLine(batch, e) {
            var i;
            if (e && e.RowKey) { for (i = 0; i < batch.length; i++) if (batch[i].rowId === e.RowKey) return batch[i]; }
            if (e && e.C_OrderLine_ID > 0) { for (i = 0; i < batch.length; i++) if ((batch[i].values.C_OrderLine_ID || 0) === e.C_OrderLine_ID) return batch[i]; }
            if (e && e.Line > 0) { for (i = 0; i < batch.length; i++) if ((batch[i].values.Line || 0) === e.Line) return batch[i]; }
            return null;
        }

        /* Replace just the saved lines with the server's fresh copies, while PRESERVING
           any client line the save did not cover: brand-new lines the user started while
           the save was in flight, and saved lines they are mid-editing (still dirty, not
           in this batch). Without this, the server's full line list would clobber that
           in-progress work. */
        function mergeSavedLines(batch, serverRows) {
            var inBatch = function (l) { return batch.indexOf(l) >= 0; };
            // Saved lines edited after the batch started - keep the client (dirty) copy.
            var dirtyById = {};
            lines.forEach(function (l) {
                var id = l.values.C_OrderLine_ID || 0;
                if (id > 0 && !inBatch(l) && l.dirty) dirtyById[id] = l;
            });
            // Brand-new client lines not part of this batch (added during the save).
            var newKeep = lines.filter(function (l) { return (l.values.C_OrderLine_ID || 0) <= 0 && !inBatch(l); });
            var merged = (serverRows || []).map(function (r) {
                var kept = dirtyById[r.C_OrderLine_ID];
                if (kept) delete dirtyById[r.C_OrderLine_ID];
                return kept || fromServerRow(r);
            });
            // An edited line the returned page does not carry (it moved off the page while the
            // save was in flight) is kept rather than dropped with its edit.
            var strayDirty = Object.keys(dirtyById).map(function (k) { return dirtyById[k]; });
            lines = newKeep.concat(merged, strayDirty);
            if (editing && !lineById(editing.rowId)) editing = null;
            render();
        }

        function reloadLines(serverRows) {
            lines = []; editing = null; morePopoverFor = null;
            if (serverRows) for (var i = 0; i < serverRows.length; i++) lines.push(fromServerRow(serverRows[i]));
            render();
        }

        /* Rebuild from the server rows after a DELETE while PRESERVING unsaved client work,
           so deleting one existing record doesn't discard other rows the user is still
           creating / editing. Brand-new client lines (id<=0) and dirty edits on existing
           lines (id>0) are kept as-is; clean saved lines are refreshed from the server rows.
           A deleted line is simply absent from serverRows (and any selected client-only new
           line was already spliced out by the caller), so it drops out naturally. Because
           page navigation is blocked while unsaved lines exist (gotoLinePage), all unsaved /
           dirty rows are on the current page, so the returned page rows cover them. Mirrors
           mergeSavedLines (the save path) - the delete is the only other full server reload. */
        function reloadLinesKeepingUnsaved(serverRows) {
            var dirtyById = {};
            lines.forEach(function (l) {
                var id = l.values.C_OrderLine_ID || 0;
                if (id > 0 && l.dirty) dirtyById[id] = l;   // edited-but-unsaved existing line
            });
            var newKeep = lines.filter(function (l) { return (l.values.C_OrderLine_ID || 0) <= 0; });
            var merged = (serverRows || []).map(function (r) {
                return dirtyById[r.C_OrderLine_ID] || fromServerRow(r);
            });
            lines = newKeep.concat(merged);
            morePopoverFor = null;
            if (editing && !lineById(editing.rowId)) editing = null;   // clear edit target if it was deleted
            render();
        }

        function deleteSelected(headerReady) {
            if (!panelEditable()) return;             // read-only when doc completed/void/reversed/closed
            var sel = selectedLines(); if (!sel.length) return;
            // Deleting saved lines refreshes the header row from the server, which would drop
            // unsaved header changes - so save the header first (confirm). Removing only new,
            // never-saved lines is client-side and needs no header save. As VAS_074.
            var hasSaved = sel.some(function (l) { return l.values.C_OrderLine_ID > 0; });
            if (hasSaved && headerReady !== true && tabHasUnsavedChanges()) {
                // The header save reloads the lines, so remember the selection and restore it.
                var selIds = {}, selRows = {};
                sel.forEach(function (l) { if (l.values.C_OrderLine_ID > 0) selIds[l.values.C_OrderLine_ID] = true; selRows[l.rowId] = true; });
                saveHeaderThen(function (ok) {
                    if (!ok) return;
                    lines.forEach(function (l) { if (selIds[l.values.C_OrderLine_ID] || selRows[l.rowId]) l._sel = true; });
                    deleteSelected(true);
                });
                return;
            }
            var ids = [], localOnly = [];
            sel.forEach(function (l) { if (l.values.C_OrderLine_ID > 0) ids.push(l.values.C_OrderLine_ID); else localOnly.push(l); });
            localOnly.forEach(function (l) { var i = lines.indexOf(l); if (i >= 0) lines.splice(i, 1); });
            if (!ids.length) { render(); return; }
            showBusy(true);
            $.ajax({
                url: VIS.Application.contextUrl + "VAS_304_SalesOrderBottom/DeleteLines",
                type: "POST", dataType: "json", data: { payload: JSON.stringify({ C_Order_ID: parent.C_Order_ID, AD_Window_ID: $self.AD_Window_ID || 0, Page: linePage, LineIds: ids }) },
                success: function (raw) {
                    showBusy(false);
                    var res = (typeof raw === "string") ? jQuery.parseJSON(raw) : raw;
                    if (res && res.Success) { applyLinePaging(res); reloadLinesKeepingUnsaved(res.Lines); showToast(lbl("VAS_107_LinesDeleted", "Lines deleted"), "VAS_107_LinesDeleted"); if (linesTotal === 0) { taxSummary = null; renderTotals(); } refreshSummary(); refreshHeaderRecord(); }
                    else showToast(docMsg((res && res.ErrorKey) || "VAS_107_DeleteFailed", "Delete failed"), docMsgKeys((res && res.ErrorKey) || "VAS_107_DeleteFailed", "Delete failed"));   // VAS163 2026-12-03: {0} in server keys
                },
                error: function (err) { console.log(err); showBusy(false); showToast(lbl("VAS_107_DeleteFailed", "Delete failed"), "VAS_107_DeleteFailed"); }
            });
        }

        /* ---------- misc ---------- */
        /* Own copy of VAS.PanelUtil.showToast: the shared helper's fallback toast carries
           the VAS_107 class, which only VAS_107's stylesheet styles. */
        /* Toasts on screen, oldest first - stacked upwards so two at once (e.g. "price kept" +
           "lines saved") don't cover each other. As VAS_074. */
        var activeToasts = [];
        function layoutToasts() {
            var offset = 0;   // px above the CSS bottom
            for (var i = activeToasts.length - 1; i >= 0; i--) {
                activeToasts[i][0].style.marginBottom = offset + "px";
                offset += (activeToasts[i].outerHeight() || 40) + 8;
            }
        }

        /* Show a message long enough to read: 5 s, plus 60 ms per character over ~20, at most
           12 s. The timer pauses while the pointer is on the toast; a click closes it. */
        function showToast(msg, keys) {
            if (window.VIS && VIS.ADD && typeof VIS.ADD.Notification === "function") {
                VIS.ADD.Notification(msg);
                return;
            }
            var text = String(msg == null ? "" : msg);
            var duration = Math.min(12000, Math.max(5000, 3800 + text.length * 60));
            var $t = $('<div class="vas-so304-toast" role="status" aria-live="polite"></div>').text(text).attr("data-msgkey", msgKeys(keys));
            $t[0].style.cursor = "pointer";
            $("body").append($t);
            activeToasts.push($t);
            layoutToasts();
            setTimeout(function () { $t.addClass("vas-so304-toast--show"); }, 10);

            var timer = null, left = duration, started = 0, closed = false;
            function close() {
                if (closed) return;
                closed = true;
                if (timer) clearTimeout(timer);
                $t.removeClass("vas-so304-toast--show");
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

        function closeDialogs() { $("#vasSo304Attr, #vasSo304Scan, #vasSo304More, #vasSo304Confirm").remove(); attrState = null; scanState = null; morePopoverFor = null; }

        function onDocMouseDown(e) {
            // The additional-fields modal manages its own outside-click (backdrop); no
            // inline popover to dismiss here anymore.
        }

        // Escape closes the top-most open dialog / popover.
        $(document).on("keydown.vasso304", function (e) {
            if (e.key !== "Escape") return;
            if (scanState) { closeDialogs(); return; }
            if (attrState) { closeDialogs(); return; }
            // The Additional-Info modal closes ONLY via its Done button (Escape ignored).
        });

        /* The value typed into the cell that is being edited right now, not yet committed
           (the field has not lost focus). True when it differs from the line - Undo and
           Refresh both treat it as a pending change (A7 / A8, 23-Sep-2026). Only the
           free-typed cells can hold one: UOM / Tax commit on change, and text typed in
           the Product search box is a search, not a value. */
        function activeEditPending(line) {
            if (!line || !editing || editing.rowId !== line.rowId) return false;
            var f = editing.field;
            if (f !== "description" && f !== "quantity" && f !== "price") return false;
            var $inp = $linesBody.find('[data-rowid="' + line.rowId + '"] .vas-so304-cell-edit.is-editing input').first();
            if (!$inp.length) return false;
            var raw = $inp.val(), v = line.values;
            if (f === "description") return !sameVal(v.Description, raw);
            var n = parseNum(raw);
            return f === "quantity" ? (+v.QtyEntered || 0) !== n : (+v.PriceEntered || 0) !== n;
        }

        /* Refresh (button and Ctrl+Alt+Q). A reload throws away every line the user has not
           saved, so with unsaved line work on the page - a picked product, an edited line,
           or a value still in the focused cell - the refresh is BLOCKED with a message, the
           way VAS_074 does it (30-Sep-2026): the user saves or discards first, then
           refreshes. The earlier Save / Discard / Cancel question (A7) is gone. */
        function refreshPanel() {
            if (!parent || !parent.C_Order_ID) return;
            var cur = editing ? lineById(editing.rowId) : null;
            if (unsavedLines().length || activeEditPending(cur)) { showToast(lbl("VAS_107_SaveBeforeRefresh", "Save or discard your changes before refreshing"), "VAS_107_SaveBeforeRefresh"); return; }
            $self.fetchData(parent.C_Order_ID, linePage);
        }

        // Alt+Ctrl+N/S/D/Z/Q keyboard shortcuts via the shared utility (VAI154 12-Aug-2026).
        // Registered from init (23-Sep-2026, as in VAS_249), not the constructor: a parked
        // duplicate never listens and a rebuilt panel never listens twice - a second
        // listener answered an undo that had already worked with "Nothing to undo".
        function registerShortcuts() {
            if ($self._shortcuts) { $self._shortcuts.dispose(); $self._shortcuts = null; }
            if ($self._parked) return;
            $self._shortcuts = VAS.PanelShortcuts.register(shortcutHandlers());
        }
        function shortcutHandlers() { return {
            /**
             * Panel is active when it is visible in the DOM and an order is loaded.
             * Both conditions must hold; the shortcut is silently ignored otherwise.
             */
            isActive: function () {
                return !!(parent && $root && $root.is(":visible"));
            },
            /**
             * Suppress shortcuts while any attribute/scan dialog or the more-popover
             * is open — the user must finish or dismiss it before acting via keyboard.
             */
            hasBlockingDialog: function () {
                return !!(attrState || scanState || morePopoverFor ||
                          document.getElementById("vasSo304Attr") ||
                          document.getElementById("vasSo304Scan") ||
                          document.getElementById("vasSo304Confirm"));
            },
            /** Alt+Ctrl+N — add a new line, same as the Add button. */
            onNew: function () { addLine(); },
            /** Alt+Ctrl+S — save all unsaved lines, same as the Save button. */
            onSave: function () { flushAndSave(); },
            /**
             * Alt+Ctrl+D — delete the selected line(s).
             * Shows a toast when nothing is selected; read-only guard is
             * handled inside deleteSelected (panelEditable check).
             */
            onDelete: function () {
                if (!selectedCount()) {
                    showToast(lbl("VAS_107_SelectRowToDelete", "Select a row to delete"), "VAS_107_SelectRowToDelete");
                    return;
                }
                deleteSelected();
            },
            /**
             * Alt+Ctrl+Z — undo the "active" line using the same priority chain as VAS_074:
             *   1. The row currently in edit mode (field has focus).
             *   2. The first selected unsaved row.
             *   3. The first unsaved row on the page (no selection required).
             *   4. Toast "Nothing to undo" when there is nothing to revert.
             * A saved+dirty line reverts to its pristine snapshot (undoLine).
             * A never-saved line is discarded entirely (discardNewLine).
             */
            onUndo: function () {
                if (!panelEditable() && !descriptionOnly()) return;   // VAS163 2026-12-04: a Description edit during approval can be undone
                var target = (editing && lineById(editing.rowId)) || null;
                // The row being edited, with a value typed but not yet committed (focus
                // still in the Qty / Price / Description cell): that IS something to undo
                // (A8, 23-Sep-2026). The uncommitted text is dropped, and a row with
                // earlier edits reverts to its saved state as well.
                var wKey = String($self.windowNo || 0);
                if (target && !target._saving && activeEditPending(target)) {
                    // Unhook the editor BEFORE the re-render removes it: its blur would
                    // otherwise commit the typed value straight back over the revert
                    // (25-Sep-2026).
                    detachActiveEditor();
                    editing = null;
                    if (target.status === "new") discardNewLine(target);
                    else if (target.dirty) undoLine(target);
                    else render();
                    LAST_UNDO_BY_WINDOW[wKey] = Date.now();
                    return;
                }
                if (!target || !(target.status === "new" || target.dirty)) {
                    target = selectedLines().filter(function (l) { return !l._saving && (l.status === "new" || l.dirty); })[0] || null;
                }
                if (!target) {
                    for (var i = 0; i < lines.length; i++) {
                        if (!lines[i]._saving && (lines[i].status === "new" || lines[i].dirty)) { target = lines[i]; break; }
                    }
                }
                if (!target) {
                    // Only a press nobody has answered is "nothing to undo". An echo of a
                    // press that has just reverted something stays silent (25-Sep-2026).
                    if (Date.now() - (LAST_UNDO_BY_WINDOW[wKey] || 0) < UNDO_ECHO_MS) return;
                    showToast(lbl("VAS_107_NothingToUndo", "Nothing to undo"), "VAS_107_NothingToUndo");
                    return;
                }
                if (target.status === "new") { discardNewLine(target); } else { undoLine(target); }
                LAST_UNDO_BY_WINDOW[wKey] = Date.now();
            },
            /**
             * Alt+Ctrl+Q — refresh the current page for the loaded order, same
             * as the Refresh button (re-fetches from the server, discards any
             * unsaved client-side edits on this page).
             */
            onRefresh: function () { refreshPanel(); }
        }; }

        this.getRoot = function () { return $root; };

        /* A parked duplicate takes over from the panel that was live for its window (that
           one has been disposed): shown, listening, and loaded with whatever record it was
           last asked for. */
        this.unpark = function () {
            if (!$self._parked) return;
            $self._parked = false;
            if ($root) $root.removeClass("vas-so304-is-hidden");
            registerShortcuts();
            var rec = $self._parkedRecord;
            $self._parkedRecord = null;
            if (rec > 0) $self.fetchData(rec); else $self.clear(rec === 0);
        };
    };

    VAS.VAS_304_SalesOrderBottom.prototype.startPanel = function (windowNo, curTab) {
        this.windowNo = windowNo;
        this.curTab = curTab;
        if (curTab && typeof curTab.getAD_Table_ID === "function") this.table_ID = curTab.getAD_Table_ID();
        if (curTab && typeof curTab.getAD_Window_ID === "function") this.AD_Window_ID = curTab.getAD_Window_ID();
        // ONE live panel per window (ported from VAS_249, 23-Sep-2026). When the host
        // starts a second instance for a window that already has one, this one parks:
        // hidden, no shortcuts, no fetch - so the window never shows two grids and a
        // shortcut is never answered twice. It takes over if the live one is disposed
        // (dispose / unpark). A repeat startPanel on the SAME instance rebuilds in place.
        var key = String(windowNo || 0);
        var live = LIVE_BY_WINDOW[key];
        if (live === this || (live && live._disposed)) live = null;
        if (live) {
            // Stale only when the live panel was SHOWN (refreshPanelData) and its root has
            // since left the document; the host builds every instance before appending
            // any root, so "not attached yet" is not stale.
            var attached = false;
            try { attached = !!(live.getRoot && live.getRoot() && live.getRoot().closest("body").length); } catch (e) { attached = false; }
            if (live._everRefreshed && !attached) live = null;
        }
        this._parked = !!(live && live !== this);
        this._disposed = false;
        this.init();
        if (this._parked) {
            this.getRoot().addClass("vas-so304-is-hidden");
            if (!live._parkedTwins) live._parkedTwins = [];
            live._parkedTwins.push(this);
        } else {
            LIVE_BY_WINDOW[key] = this;
        }
        // Watch the tab's data status so a doc action (Complete / Close / ...) run from
        // the header locks the panel at once - see onTabDataStatus.
        if (curTab && typeof curTab.addDataStatusListener === "function") {
            try { curTab.addDataStatusListener(this.tabDataListener); } catch (e) { }
        }
    };

    VAS.VAS_304_SalesOrderBottom.prototype.refreshPanelData = function (recordID, selectedRow) {
        this._everRefreshed = true;   // the host has shown this panel (see startPanel's stale test)
        if (this._parked) {
            // Remember only, for a take-over: > 0 a record, 0 a new unsaved row, -1 none.
            this._parkedRecord = (recordID > 0) ? recordID : (selectedRow !== undefined ? 0 : -1);
            return;
        }
        if (selectedRow == undefined || recordID <= 0) {
            // Pass true when a row exists in the grid but the order has no DB ID yet
            // (new unsaved record), so the panel can show a more helpful message.
            this.clear(selectedRow !== undefined && recordID <= 0);
            return;
        }
        this.record_ID = recordID;
        this.selectedRow = selectedRow;
        this.fetchData(recordID);
    };

    /* The framework calls sizeChanged(HEIGHT, WIDTH) - in that order. The old single-arg
       `function (width)` signature therefore stored the HEIGHT in panelWidth (harmless only
       because nothing read it). The width argument cannot be trusted either: on a window
       resize the framework calls viewManager.sizeChanged(h, window.innerwidth) - lower-case
       "w", so the value is undefined. Both are recorded for completeness, but the actual
       re-fit re-measures from the DOM instead of believing either number. */
    VAS.VAS_304_SalesOrderBottom.prototype.sizeChanged = function (height, width) {
        this.panelHeight = height;
        this.panelWidth = width;
        if (typeof this.fitHostWidth === "function") this.fitHostWidth();
    };

    VAS.VAS_304_SalesOrderBottom.prototype.dispose = function () {
        var wasParked = !!this._parked;
        this._disposed = true;
        // Remove the capture-phase shortcut listener registered during init (VAI154 12-Aug-2026).
        if (this._shortcuts) { this._shortcuts.dispose(); this._shortcuts = null; }
        if (this.curTab && typeof this.curTab.removeDataStatusListener === "function") {
            try { this.curTab.removeDataStatusListener(this.tabDataListener); } catch (e) { }
        }
        this.tabDataListener = null;
        // Hand the window to a parked twin, if one is waiting; otherwise the entry goes.
        var key = String(this.windowNo || 0);
        var next = null;
        if (LIVE_BY_WINDOW[key] === this) {
            delete LIVE_BY_WINDOW[key];
            var twins = this._parkedTwins || [];
            for (var i = 0; i < twins.length; i++) if (twins[i] && !twins[i]._disposed) { next = twins[i]; break; }
            if (next) {
                LIVE_BY_WINDOW[key] = next;
                next._parkedTwins = twins.filter(function (t) { return t !== next && t && !t._disposed; });
            }
        }
        this._parkedTwins = null;
        // A parked twin owns none of the shared document / dialog state - leave the live
        // panel's handlers and dialogs alone.
        if (!wasParked) {
            $(document).off("mousedown.vasso304").off("keydown.vasso304");
            $(window).off("resize.vasso304").off("resize.vasso304cat");
            $("#vasSo304Attr, #vasSo304Scan, #vasSo304More, #vasSo304Confirm, .vas-so304-toast, .vas-so304-catalog-popover--fixed").remove();
        }
        if (next) { try { next.unpark(); } catch (e) { if (window.console) console.log(e); } }
        this.record_ID = 0; this.table_ID = 0; this.windowNo = 0;
        this.curTab = null; this.selectedRow = null; this.panelWidth = null;
    };

})(VAS, jQuery);
