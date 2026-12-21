/**
 * VAS_307_OpenRequisitionsKPIWidget - 2x1 KPI on the Requisition screen (and its Home copy).
 * Completed requisitions with quantity still to come: count | open amount; click = list popup,
 * list row = requisition popup.
 * Backend: VAS_307_OpenRequisitionsKPIWidget/GetData
 *
 * VAS163 2026-12-01: data-msgkey on every element showing a message (keys passed to U.buildKpi).
 *
 * Labels / Message Keys
 *  VAS_307_OpenRequisitions  Open Requisitions
 *  VAS_307_Reqs              reqs
 *  VAS_307_LinesStillOpen    lines still to come
 *  VAS_307_ListSub           requisitions with quantity still to come
 */
; (function (VAS, $) {
    "use strict";
    var U = VAS.RequisitionWidgetUtil;
    VAS.VAS_307_OpenRequisitionsKPIWidget = U.buildKpi({
        url: 'VAS_307_OpenRequisitionsKPIWidget/GetData',
        title: function () { return U.lbl('VAS_307_OpenRequisitions', 'Open Requisitions'); },
        tone: '',
        unit: function (d) { return U.unit(d.count, 'VAS_307_Reqs', 'reqs'); },
        meta: function (d) {
            return U.num(d.lineCount) + ' ' + U.phrase(d.lineCount, 'VAS_307_LinesStillOpen', 'lines still to come',
                function () { return U.lbl('VAS_305_Line1', 'line') + ' · ' + U.lbl('VAS_305_StillOpen', 'Still to come'); });
        },
        listTitle: function () { return U.lbl('VAS_307_OpenRequisitions', 'Open Requisitions'); },
        listSub: function (d) {
            return U.num(d.count) + ' ' + U.phrase(d.count, 'VAS_307_ListSub', 'requisitions with quantity still to come',
                function () { return U.lbl('VAS_305_Requisition1', 'requisition') + ' · ' + U.lbl('VAS_305_StillOpen', 'Still to come'); }) +
                ' · ' + U.docMoney(d.amount, d.currency, false); // VAS163 2026-11-17: Sr 33 - full amount, not L / Cr
        },
        // VAS163 2026-12-01: message keys of the texts above (data-msgkey on the elements that show them)
        titleKey: 'VAS_307_OpenRequisitions',
        unitKey: function (d) { return U.unitKey(d.count, 'VAS_307_Reqs', 'reqs'); },
        metaKey: function (d) { return Number(d.lineCount) === 1 ? 'VAS_305_Line1, VAS_305_StillOpen' : 'VAS_307_LinesStillOpen'; },
        listTitleKey: 'VAS_307_OpenRequisitions',
        listSubKey: function (d) { return Number(d.count) === 1 ? 'VAS_305_Requisition1, VAS_305_StillOpen' : 'VAS_307_ListSub'; }
    });
})(VAS, jQuery);
