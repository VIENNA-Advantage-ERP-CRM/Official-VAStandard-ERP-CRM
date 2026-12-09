/************************************************************
 * Module Name    : VAS
 * Purpose        : Starts the process bound to a C_Contract button (RenewContract /
 *                  GenerateInvoice) from the Service Contract widgets through the
 *                  framework's own process flow (VIS.ProcessCtl): the platform shows
 *                  the process's parameter dialog when it has parameters, saves the
 *                  values and runs the process. No parameter is fixed here.
 * Employee Code  : VAI052
 * Date           : 07-Dec-2026
 *
 * Usage:
 *   VAS.ContractProcessRunner.run({
 *       buttonColumn: 'GenerateInvoice',        // C_Contract button column
 *       contractId:   1000010,
 *       windowNo:     $self.windowNo,
 *       failedText:   'The action failed.',     // when the server gives no message
 *       confirm:      function (proceed) { },   // asked only if the process has no parameters
 *       setBusy:      function (busy) { },
 *       onDone:       function (success, message) { }
 *   });
 ***********************************************************/
; VAS = window.VAS || {};
; (function (VAS, $) {

    var LOOKUP_URL = 'VAS_241_ContractSearchWidget/GetContractProcess';
    var DIALOG_CLASS = 'vas-contract-process-open';   // see VAS_ContractProcessRunner.css

    // True while the lookup or the process itself is on its way - a second click is ignored.
    var running = false;

    function releaseDialogLayer() {
        $('body').removeClass(DIALOG_CLASS);
        $(document).off('dialogclose.vasContractProcess');
    }

    function start(opts, info) {
        var submitted = false;
        var ctl = null;

        var pi = new VIS.ProcessInfo('', info.ProcessId, info.TableId, opts.contractId);
        pi.setAD_User_ID(VIS.context.getAD_User_ID());
        pi.setAD_Client_ID(VIS.context.getAD_Client_ID());

        function finish(success, message) {
            running = false;
            releaseDialogLayer();
            opts.onDone(success, message);
        }

        // What the window normally is to ProcessCtl: told when the process starts and ends.
        var host = {
            splitUI: false,
            getFileType: function () { return null; },
            isBackground: function () { return false; },
            setBusy: function () { },
            lockUI: function () { running = true; opts.setBusy(true); },
            unlockUI: function (result) {
                running = false;
                opts.setBusy(false);
                var summary = result.getSummary() || '';
                // The first unlock only means the parameter dialog is now open.
                if (!submitted && ctl.jObjectFromServer && ctl.jObjectFromServer.ShowParameter) {
                    if (summary) { finish(false, summary); }
                    return;
                }
                finish(!result.getIsError(), summary);
            }
        };

        ctl = new VIS.ProcessCtl(host, pi, null);

        var onDialogClosed = ctl.onProcessDialogClosed;
        ctl.onProcessDialogClosed = function (isOk, parameterList) {
            if (isOk) {
                submitted = true;
                // Drop the "show parameters" reply, so a failed run keeps its own message and error flag.
                this.jObjectFromServer = null;
            }
            return onDialogClosed.call(this, isOk, parameterList);
        };

        $('body').addClass(DIALOG_CLASS);
        $(document).on('dialogclose.vasContractProcess', '.vis-pro-para-root', releaseDialogLayer);
        ctl.process(opts.windowNo > 0 ? opts.windowNo : 0);
    }

    VAS.ContractProcessRunner = {
        run: function (opts) {
            if (running) { return; }
            running = true;
            opts.setBusy(true);

            function fail(message) {
                running = false;
                opts.setBusy(false);
                opts.onDone(false, message || opts.failedText);
            }

            $.ajax({
                url: VIS.Application.contextUrl + LOOKUP_URL,
                type: 'GET', dataType: 'json', cache: false,
                data: { id: opts.contractId, buttonColumn: opts.buttonColumn },
                success: function (response) {
                    var info = typeof response === 'string' && response.length ? JSON.parse(response) : response;
                    if (!info || !info.Success) { fail(info && info.Message); return; }
                    if (VIS.MRole && typeof VIS.MRole.getProcessAccess === 'function' && !VIS.MRole.getProcessAccess(info.ProcessId)) {
                        fail(VIS.Msg.getMsg('AccessTableNoView'));
                        return;
                    }
                    running = false;
                    opts.setBusy(false);
                    // The parameter dialog is its own confirmation; without one, ask first.
                    if (info.HasParameters) { start(opts, info); }
                    else { opts.confirm(function () { start(opts, info); }); }
                },
                error: function () { fail(); }
            });
        }
    };

})(VAS, jQuery);
