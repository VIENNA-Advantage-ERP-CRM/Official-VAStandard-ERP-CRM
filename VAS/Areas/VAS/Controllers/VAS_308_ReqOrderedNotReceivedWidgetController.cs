/************************************************************
 * Module Name    : VAS
 * Purpose        : VAS_308 - Ordered, Not Received KPI (2x1) on the Requisition screen.
 *                  Requisition lines on a purchase order without GRN for the full quantity,
 *                  or on a Material Transfer that is not completed yet. Count of lines +
 *                  amount still to receive; popup list per requisition from the same call.
 * Author         : VAS
 * Date           : 05 November 2026
 ***********************************************************/

using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Web.Mvc;
using VAdvantage.Logging;
using VAdvantage.Utility;
using VIS.Filters;

namespace VIS.Controllers
{
    public class VAS_308_ReqOrderedNotReceivedWidgetController : Controller
    {
        /// <summary>KPI figures and the requisitions behind them.</summary>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetData()
        {
            Ctx ctx = Session["ctx"] as Ctx;
            if (ctx == null)
            {
                return VAS_ReqWidgetData.Error(Env.GetCtx(), "SessionExpired", "Session expired.");
            }
            try
            {
                DateTime today = DateTime.Now.Date;
                VAS_ReqCurrency cur = VAS_ReqWidgetData.GetSchemaCurrency(ctx);
                // VAS163 2026-12-07: all lines kept for the row status (the requisition's overall status, not only the
                // lines still in progress - 900119 showed "Ordered" with every line received or invoiced)
                List<VAS_ReqLine> allLines = VAS_ReqWidgetData.LoadLines(ctx, cur, "r.DocStatus = 'CO'", null);
                // VAS163 2026-12-07: a fully fulfilled line is not listed - a charge / non-item line counts as fulfilled by
                // its invoiced quantity (it is not received through a GRN), so a line on a PO that is fully invoiced
                // (e.g. 900119 Travel Charge / services) no longer shows as ordered, not received. Pending quantity =
                // in progress, capped at what is still open (for Item lines this is the in-progress quantity as before).
                Func<VAS_ReqLine, decimal> pending = l => Math.Min(l.InProgressQty, l.OpenQty);
                List<VAS_ReqLine> lines = allLines.Where(l => pending(l) > 0).ToList();
                var data = new
                {
                    count = lines.Count,
                    amount = lines.Sum(l => l.Amount(pending(l))),
                    pastNeedBy = lines.Count(l => l.NeedBy.HasValue && l.NeedBy.Value.Date < today),
                    onPurchaseOrder = lines.Count(l => l.PoQty > l.PoRcvQty),
                    onTransfer = lines.Count(l => l.TrfOpenQty > 0),
                    currency = cur,
                    // VAS163 2026-11-17: Sr 27 - rows also carry the value in the requisition's price-list currency
                    records = VAS_ReqWidgetData.RequisitionRows(ctx, lines, l => l.Amount(pending(l)), l => l.DocAmount(pending(l)), allLines)
                };
                return Json(JsonConvert.SerializeObject(data), JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                VAS_ReqWidgetData.Log.Log(Level.SEVERE, "VAS_308_ReqOrderedNotReceivedWidget.GetData", ex);
                return VAS_ReqWidgetData.Error(ctx, "VAS_305_LoadError", "Could not load the data.");
            }
        }
    }
}
