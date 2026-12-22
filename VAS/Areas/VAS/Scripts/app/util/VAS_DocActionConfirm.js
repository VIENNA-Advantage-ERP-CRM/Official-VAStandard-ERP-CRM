/***********************************************************
 * Module Name : VAS
 * Purpose     : Confirmation before a Sales Quotation is completed after its Valid Till date.
 *               The platform's Document Action dialog (VIS.VDocAction) offers no module hook,
 *               so this file wraps it the same way VAMFG_KitReleaseWindow.js does for the
 *               Production Order, but ONLY for table C_Order when the user picks Complete (CO).
 *               Every other window and action runs the standard dialog untouched.
 *               OK completes the quotation, Cancel leaves it as it was. If the check cannot
 *               run, the standard flow goes on.
 * AD_Message  : VAS_QuotationExpiredConfirm ({0} = Valid Till date)
 ***********************************************************/
; (function (VIS, $) {
    if (!VIS || !$ || typeof VIS.VDocAction !== 'function' || VIS.VDocAction.__vasConfirmWrapped) { return; }

    var TABLE = 'C_Order';
    var ACTION_COMPLETE = 'CO';
    var Orig = VIS.VDocAction;

    function Wrapped(windowNo, gridTab, recordId) {
        var inst = new Orig(windowNo, gridTab, recordId);
        try { hook(inst, windowNo, gridTab, recordId); } catch (e) { console.log(e); /* standard dialog unchanged */ }
        return inst;
    }
    Wrapped.prototype = Orig.prototype;
    Wrapped.__vasConfirmWrapped = true;
    VIS.VDocAction = Wrapped;

    // The window sets inst.onClose after construction and, when OK was pressed (isStartProcess),
    // runs the document process inside it. onClose is turned into an accessor so the question can
    // be asked first; the answer decides whether the window's onClose runs with OK or as Cancel.
    function hook(inst, windowNo, gridTab, recordId) {
        if (!gridTab || typeof gridTab.getTableName !== 'function' || gridTab.getTableName() !== TABLE) { return; }

        var callerClose = null;

        function guarded() {
            var self = this, args = arguments;

            function callWindow() {
                if (callerClose) { callerClose.apply(self, args); }
            }

            if (!inst.isOKPressed || String(gridTab.getValue('DocAction') || '') !== ACTION_COMPLETE
                || !VIS.Env.getCtx().isSOTrx(windowNo)) {
                callWindow();
                return;
            }

            // The dialog disposes itself right after OK, before the question is answered:
            // keep the option count the window reads and make a second dispose harmless.
            var optionCount = inst.getNumberOfOptions();
            var dispose = inst.dispose;
            inst.getNumberOfOptions = function () { return optionCount; };
            inst.dispose = function () {
                try { dispose.apply(inst, arguments); } catch (e) { /* already disposed */ }
            };

            getExpiredDate(recordId, function (validTill) {
                if (!validTill) {
                    callWindow();
                    return;
                }
                // closing the message with X or Esc gives no answer and counts as Cancel
                VIS.ADialog.confirm('', true, getExpiredText(validTill), 'Confirm', function (result) {
                    if (result !== true) {
                        inst.isOKPressed = false;       // the window then only disposes the dialog
                        gridTab.dataIgnore();           // drop the Complete action the dialog has set
                    }
                    callWindow();
                });
            });
        }

        Object.defineProperty(inst, 'onClose', {
            configurable: true, enumerable: true,
            get: function () { return callerClose ? guarded : null; },
            set: function (fn) { callerClose = fn; }
        });
    }

    // Valid Till date (yyyy-MM-dd) of a sales quotation that is no longer valid, else empty.
    // Only a reminder: when the check cannot run, completing goes on as before.
    function getExpiredDate(recordId, callback) {
        $.ajax({
            url: VIS.Application.contextUrl + 'MOrder/GetExpiredQuotationDate',
            type: 'GET', dataType: 'json', cache: false,
            data: { fields: recordId },
            success: function (response) {
                var validTill = '';
                try { validTill = response ? JSON.parse(response) : ''; } catch (e) { console.log(e); }
                callback(validTill);
            },
            error: function (xhr) {
                console.log('MOrder/GetExpiredQuotationDate failed: ' + xhr.status);
                callback('');
            }
        });
    }

    // yyyy-MM-dd shown in the date format of the browser; built from its parts so the day never shifts
    function formatDate(isoDate) {
        var parts = isoDate.split('-');
        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).toLocaleDateString(navigator.language);
    }

    // Message with a built-in English text for systems where the AD_Message is not there yet
    function getExpiredText(isoDate) {
        var key = 'VAS_QuotationExpiredConfirm';
        var text = VIS.Msg.getMsg(key);
        if (!text || text === key || text === '[' + key + ']') {
            text = 'This quotation was valid till {0}. Do you still want to complete it?';
        }
        return text.replace('{0}', formatDate(isoDate));
    }

})(window.VIS, window.jQuery);
