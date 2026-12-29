/************************************************************
 * Module Name    : VAS
 * Purpose        : Attribute picker of a GRN line, shared by the receive pop-ups of
 *                  Pending GRN (VAS_093) and Expected GRN (VAS_097). Same behaviour as
 *                  "Receive Against PO" (VAS_090): a product whose attribute set yields
 *                  an instance gets a button that opens the framework's own dialog
 *                  (VIS.PAttributesForm), which creates or selects the instance.
 * Styles         : VAS_097_ExpectedGRNWidget.css (vas-egrn-attr-*)
 * chronological  : Development
 *   VAS163   2026-12-28  Created.
 *   VAS163   2026-12-29  OK pressed in the dialog without a change returns the id but no name: the PO line's
 *                        own attribute text stays on the button. A failing dialog constructor no longer
 *                        throws out of the click handler (same guard as VAS_090).
 *
 * line   = row of VAS_097_ExpectedGRNWidget/GetPurchaseOrderLines
 * picked = { id, name } chosen in the pop-up, or undefined when nothing was chosen yet
 *
 * Labels / Message Keys (existing keys of VAS_090)
 *   Select attribute                                   | VAS_090_SelectAttribute
 *   Attribute set                                      | VAS_090_AttributeSet
 *   This product requires an attribute before it ...   | VAS_090_AttributeRequired
 *   Select an attribute for                            | VAS_090_AttributeRequiredFor
 *   Attribute dialog is not available.                 | VAS_090_AttributeDialogUnavailable
 ************************************************************/
; VAS = window.VAS || {};

; (function (VAS, $) {

    /* M_InOutLine.M_AttributeSetInstance_ID - the receipt line's column, not C_OrderLine's (8767):
       the instance is set on the GRN being created. Same constant as VAS_090. */
    var INOUTLINE_ASI_COLUMN_ID = 8772;
    /* z-index of the receive pop-up (.vas-egrn-dialog). */
    var MODAL_Z = 10000;

    function lbl(key, fallback) {
        var text = VIS.Msg.getMsg(key);
        return (text == null || text === '' || text === key || text === '[' + key + ']') ? fallback : text;
    }

    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    /* Empty instances carry dash-only descriptions ("-", "---"): those are no attribute. */
    function cleanText(name) {
        var text = String(name == null ? '' : name).trim();
        return /^-+$/.test(text) ? '' : text;
    }

    /* The instance the GRN line will get: the picked one, else the PO line's. */
    function chosenId(line, picked) {
        return Number(picked ? picked.id : line.attributeSetInstanceId) || 0;
    }

    function isMissing(line, picked) {
        return !!line.attributeMandatory && chosenId(line, picked) <= 0;
    }

    /* The Attribute column is needed when a line has an attribute or can be given one. */
    function needsColumn(lines) {
        for (var i = 0; i < lines.length; i++) {
            if (lines[i].hasAttributeSet || cleanText(lines[i].attributeName)) { return true; }
        }
        return false;
    }

    /* Text of the instance on the button: the picked name; when the dialog was closed with OK and no change it
       returns the id but no name, so the PO line's own text stays; a different instance without a name shows none. */
    function shownName(line, picked) {
        if (picked && picked.name) { return cleanText(picked.name); }
        return chosenId(line, picked) === (Number(line.attributeSetInstanceId) || 0) ? cleanText(line.attributeName) : '';
    }

    function cellHtml(line, picked) {
        var text = shownName(line, picked);
        if (!line.hasAttributeSet) {
            return '<div class="vas-egrn-rcv-attr" title="' + esc(text) + '">' + esc(text || '-') + '</div>';
        }

        var id = chosenId(line, picked);
        var missing = isMissing(line, picked);
        var key = text ? '' : (id > 0 ? 'VAS_090_AttributeSet' : 'VAS_090_SelectAttribute');
        var label = text || (id > 0 ? lbl(key, 'Attribute set') : lbl(key, 'Select attribute'));
        var title = missing
            ? lbl('VAS_090_AttributeRequired', 'This product requires an attribute before it can be received.')
            : label;

        return '<div class="vas-egrn-rcv-attrcell">' +
            '<button type="button" class="vas-egrn-attr-btn' + (missing ? ' vas-egrn-attr-missing' : '') + (id > 0 ? ' vas-egrn-attr-set' : '') + '"' +
            ' data-attr-lineid="' + esc(line.poLineId) + '" title="' + esc(title) + '"' +
            (missing ? ' data-msgkey="VAS_090_AttributeRequired"' : '') + '>' +
            (missing ? '<span class="vas-egrn-attr-flag" aria-hidden="true">!</span>' : '') +
            '<span class="vas-egrn-attr-text"' + (key ? ' data-msgkey="' + key + '"' : '') + '>' + esc(label) + '</span>' +
            '</button></div>';
    }

    function missingMessage(line) {
        return lbl('VAS_090_AttributeRequiredFor', 'Select an attribute for') + ' "' + (line.itemName || '') + '".';
    }

    /* PAttributesForm is a jQuery UI dialog (z-index about 100) and would open behind the receive
       pop-up. The framework does not hand the element back, so the most recent dialog and overlay
       are raised - only for this dialog, as in VAS_090. */
    function raiseDialog() {
        $('.ui-dialog').last().css('z-index', MODAL_Z + 20);
        $('.ui-widget-overlay').last().css('z-index', MODAL_Z + 10);
    }

    /* Opens the attribute dialog of a line; onPicked({ id, name }) runs when it is closed with OK. */
    function open(line, picked, onPicked) {
        if (!line || !line.hasAttributeSet || !(Number(line.productId) > 0)) { return; }

        if (typeof VIS.PAttributesForm !== 'function') {
            VIS.ADialog.error('', false, lbl('VAS_090_AttributeDialogUnavailable', 'Attribute dialog is not available.'), '');
            return;
        }

        var dialog = null;
        try {
            dialog = new VIS.PAttributesForm(
                chosenId(line, picked),              // 0 starts a new instance
                Number(line.productId),
                0,                                   // locator: the server uses the warehouse default
                Number(line.bpartnerId || 0),
                false,                               // transaction-line mode
                INOUTLINE_ASI_COLUMN_ID,
                -1                                   // no parent window / tab
            );
        } catch (e) {
            if (window.console && console.error) { console.error('VAS_GRNLineAttribute: failed to open the attribute dialog', e); }
            return;
        }
        // false when the dialog could not load; it shows its own message then.
        if (!dialog || !dialog.hasAttribute) { return; }

        dialog.onClose = function (id, name) {
            onPicked({ id: Number(id || 0), name: name ? String(name) : '' });
        };
        dialog.showDialog();
        raiseDialog();
        window.setTimeout(raiseDialog, 0);   // in case the dialog is built after this tick
    }

    VAS.GRNLineAttribute = {
        chosenId: chosenId,
        isMissing: isMissing,
        needsColumn: needsColumn,
        cellHtml: cellHtml,
        missingMessage: missingMessage,
        open: open
    };

})(VAS, jQuery);
