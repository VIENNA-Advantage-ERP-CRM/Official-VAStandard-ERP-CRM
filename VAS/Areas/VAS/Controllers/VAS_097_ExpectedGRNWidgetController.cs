using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.Data;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;
using System.Web.Mvc;
using VAdvantage.Classes;
using VAdvantage.DataBase;
using VAdvantage.Logging;
using VAdvantage.Model;
using VAdvantage.Process;
using VAdvantage.Utility;
using VIS.Filters;

namespace VIS.Controllers
{
    /// <summary>
    /// Module Name : Expected GRN (Material Receipt / GRN dashboard)
    /// Purpose     : 3x2 glass document list of completed vendor purchase orders
    ///               whose promised (expected) date is today or in the future and
    ///               that still have open quantity to receive. Each row shows the
    ///               PO number, supplier, ship-to address, destination warehouse,
    ///               line count and PO value (formatted with the order currency's
    ///               own standard precision read from the system, never hard-coded).
    ///               A row click loads the PO's open lines and lets the user enter a
    ///               received quantity per line, then creates and completes a
    ///               Material Receipt (GRN) through the server-side M_InOut /
    ///               M_InOutLine model flow inside a single transaction.
    ///               MRole is applied to the primary fetched table (C_Order) on every
    ///               read query; all input is parameterized; queries run on both
    ///               Oracle (12c+) and PostgreSQL via OFFSET/FETCH and ANSI '||'.
    /// Chronological development:
    ///   VAI050   2024-09-20 Created (legacy ProductController-backed form widget)
    ///   VAI147   2026-06-29 Rebuilt on the Onfinity GRN-dashboard pattern with a
    ///                       dedicated controller, MRole, parameterized SQL and the
    ///                       shared GRN line-entry create flow.
    ///   VAI147   2026-07-18 Correction round: added the 'PG' (Pending GRN) list
    ///                       mode serving the VAS_093 widget (promised before
    ///                       today), and open quantity is now purely
    ///                       QtyOrdered - QtyDelivered so a purchase order stays
    ///                       listed until every line is fully received or the PO
    ///                       is closed (draft GRN quantities no longer hide it).
    ///   VAS163   2026-12-28 The attribute set instance of a line can be picked in the
    ///                       receive pop-up (Expected GRN and Pending GRN), as in
    ///                       Receive Against PO (VAS_090): GetPurchaseOrderLines returns
    ///                       what the picker needs, CreateGRN saves the picked instance.
    /// </summary>
    public class VAS_097_ExpectedGRNWidgetController : Controller
    {
        /// <summary>
        /// One page of completed vendor purchase orders that still have open
        /// (un-received) quantity, newest promise date first (review #26).
        /// type 'EG' (default) lists POs promised today or later (Expected GRN);
        /// type 'PG' lists overdue POs promised before today (Pending GRN).
        /// </summary>
        /// <param name="pageNo">1-based page number.</param>
        /// <param name="pageSize">Rows per page (default 5, max 50).</param>
        /// <param name="type">'EG' promised today/later, 'PG' promised before today.</param>
        /// <returns>JSON { rows[], pageNo, pageSize, totalRecords, totalPages }.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetExpectedPurchaseOrders(int pageNo = 1, int pageSize = 5, string type = "EG")
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;

            if (pageNo <= 0) { pageNo = 1; }
            if (pageSize <= 0) { pageSize = 5; }
            if (pageSize > 50) { pageSize = 50; }

            int offset = (pageNo - 1) * pageSize;

            // Review #26 (follow-up): same SQL semantics as the existing
            // VAS.VAS_ExpectedGRNWidget (Product/GetExpectedDelivery): completed
            // vendor POs, no returns / quotations / blanket orders, item
            // products only unless the tenant allows non-item lines, newest
            // promise date first. 'PG' flips the promise-date filter to overdue
            // POs for the Pending GRN widget.
            // Correction 2026-07-18: open quantity is QtyOrdered - QtyDelivered
            // only. Quantities sitting on draft / in-progress GRNs are NOT
            // netted off any more - a GRN saved with less quantity than the PO
            // used to hide the PO from this list even though nothing had been
            // received. The PO must stay until every line is fully delivered or
            // the PO itself is closed (DocStatus filter keeps only 'CO').
            bool allowNonItem = Util.GetValueOfString(ctx.GetContext("$AllowNonItem")).Equals("Y");
            bool pendingMode = "PG".Equals(type, StringComparison.OrdinalIgnoreCase);

            // QA sheet GRN #98 / #99: PO_Value is the order's own total (TotalLines) in the PO price list currency,
            // not converted to the base currency; on a tax-inclusive price list the line amounts already contain the tax.
            string rawSql = @"
                SELECT o.C_Order_ID AS PO_ID,
                       o.DocumentNo AS PO_NO,
                       cb.Name AS Supplier,
                       l.Name AS Address_Line,
                       w.Name AS Warehouse_Name,
                       o.DatePromised AS Promise_Date,
                       COALESCE(o.TotalLines, 0) AS PO_Value,
                       cur.CurSymbol AS Cur_Symbol,
                       cur.ISO_Code AS Cur_ISO,
                       cur.StdPrecision AS Cur_Precision,
                       ol.C_OrderLine_ID AS PO_Line_ID
                FROM C_Order o
                INNER JOIN C_OrderLine ol ON (ol.C_Order_ID=o.C_Order_ID)"
                + (!allowNonItem ? @"
                INNER JOIN M_Product ItemProduct ON (ItemProduct.M_Product_ID=ol.M_Product_ID AND ItemProduct.ProductType='I')" : "") + @"
                INNER JOIN M_Warehouse w ON (w.M_Warehouse_ID=o.M_Warehouse_ID)
                INNER JOIN C_BPartner cb ON (cb.C_BPartner_ID=o.C_BPartner_ID)
                INNER JOIN C_BPartner_Location l ON (l.C_BPartner_Location_ID=o.C_BPartner_Location_ID)
                INNER JOIN C_Currency cur ON (cur.C_Currency_ID=o.C_Currency_ID)
                WHERE o.AD_Client_ID=@AD_Client_ID
                  AND o.DocStatus='CO'
                  AND o.DatePromised" + (pendingMode ? "<" : ">=") + @"@Promised_From
                  AND o.IsSOTrx='N'
                  AND o.IsReturnTrx='N'
                  AND o.IsSalesQuotation='N'
                  AND o.IsBlanketTrx='N'
                  AND (COALESCE(ol.QtyOrdered, 0) - COALESCE(ol.QtyDelivered, 0)) > 0";

            rawSql = MRole.GetDefault(ctx).AddAccessSQL(
                rawSql,
                "o",
                MRole.SQL_FULLYQUALIFIED,
                MRole.SQL_RO
            );

            string sql = @"
                SELECT ExpectedPO.PO_ID,
                       ExpectedPO.PO_NO,
                       ExpectedPO.Supplier,
                       ExpectedPO.Address_Line,
                       ExpectedPO.Warehouse_Name,
                       ExpectedPO.Promise_Date,
                       ExpectedPO.Line_Count,
                       ExpectedPO.PO_Value,
                       ExpectedPO.Cur_Symbol,
                       ExpectedPO.Cur_ISO,
                       ExpectedPO.Cur_Precision,
                       COUNT(1) OVER () AS TotalRecords
                FROM (
                    SELECT RawData.PO_ID,
                           RawData.PO_NO,
                           RawData.Supplier,
                           RawData.Address_Line,
                           RawData.Warehouse_Name,
                           RawData.Promise_Date,
                           RawData.PO_Value,
                           RawData.Cur_Symbol,
                           RawData.Cur_ISO,
                           RawData.Cur_Precision,
                           COUNT(RawData.PO_Line_ID) AS Line_Count
                    FROM (
                        " + rawSql + @"
                    ) RawData
                    GROUP BY RawData.PO_ID,
                             RawData.PO_NO,
                             RawData.Supplier,
                             RawData.Address_Line,
                             RawData.Warehouse_Name,
                             RawData.Promise_Date,
                             RawData.PO_Value,
                             RawData.Cur_Symbol,
                             RawData.Cur_ISO,
                             RawData.Cur_Precision
                ) ExpectedPO
                ORDER BY ExpectedPO.Promise_Date DESC, ExpectedPO.PO_NO
                OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY";

            // Parameters in order of appearance (the DB layer binds positionally).
            List<SqlParameter> parameters = new List<SqlParameter>();
            parameters.Add(new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()));
            parameters.Add(new SqlParameter("@Promised_From", SqlDbType.DateTime) { Value = DateTime.Today });
            parameters.Add(new SqlParameter("@Offset", offset));
            parameters.Add(new SqlParameter("@PageSize", pageSize));

            List<object> rows = new List<object>();
            int totalRecords = 0;
            IDataReader dr = null;

            try
            {
                dr = DB.ExecuteReader(sql, parameters.ToArray());

                while (dr != null && dr.Read())
                {
                    totalRecords = Util.GetValueOfInt(dr["TotalRecords"]);
                    DateTime? promiseDate = Util.GetValueOfDateTime(dr["Promise_Date"]);
                    string curIso = Util.GetValueOfString(dr["Cur_ISO"]);
                    string curSymbol = Util.GetValueOfString(dr["Cur_Symbol"]);
                    if (String.IsNullOrEmpty(curSymbol)) { curSymbol = curIso; }

                    rows.Add(new
                    {
                        poId = Util.GetValueOfInt(dr["PO_ID"]),
                        poNo = Util.GetValueOfString(dr["PO_NO"]),
                        supplier = Util.GetValueOfString(dr["Supplier"]),
                        addressLine = Util.GetValueOfString(dr["Address_Line"]),
                        warehouseName = Util.GetValueOfString(dr["Warehouse_Name"]),
                        curSymbol = curSymbol,
                        currencyIso = curIso,
                        stdPrecision = Util.GetValueOfInt(dr["Cur_Precision"]),
                        promiseDate = promiseDate.HasValue ? promiseDate.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "",
                        lineCount = Util.GetValueOfInt(dr["Line_Count"]),
                        poValue = Util.GetValueOfDecimal(dr["PO_Value"])
                    });
                }

                return Ok(new
                {
                    rows = rows,
                    pageNo = pageNo,
                    pageSize = pageSize,
                    totalRecords = totalRecords,
                    totalPages = pageSize == 0 ? 0 : Convert.ToInt32(Math.Ceiling((decimal)totalRecords / pageSize))
                });
            }
            catch (Exception ex)
            {
                return Fail(ex.Message);
            }
            finally
            {
                if (dr != null)
                {
                    dr.Close();
                    dr.Dispose();
                }
            }
        }

        /// <summary>
        /// Open (un-received) order lines for one purchase order, with the default
        /// received quantity pre-set to the remaining open quantity.
        /// </summary>
        /// <param name="poId">C_Order_ID of the selected purchase order.</param>
        /// <returns>JSON { rows[] }.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetPurchaseOrderLines(int poId = 0)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;

            // The line's pending quantity is QtyOrdered - QtyDelivered - the quantity
            // already on GRNs that are not completed yet (GetUncompletedReceiptQty),
            // matching the create-time validation (GetOpenLineInfo). The list keeps
            // the PO until it is actually delivered (correction 2026-07-18).
            bool allowNonItem = Util.GetValueOfString(ctx.GetContext("$AllowNonItem")).Equals("Y");

            // QA sheet GRN #23 (2026-09-15): quantities are shown in the PO line's own UOM (the UOM label
            // already was) - QtyOrdered / QtyDelivered are product-UOM quantities, so 5,000 ml ordered
            // used to read "5 Milliliter". Product-UOM values are rescaled by QtyEntered / QtyOrdered;
            // CreateGRN converts the entered quantity back.
            string lineSql = @"
                SELECT ol.C_OrderLine_ID AS PO_Line_ID,
                       p.Name AS Item_Name,
                       asi.Description AS Attribute_Name,
                       ol.M_Product_ID AS Product_ID,
                       o.C_BPartner_ID AS Vendor_ID,
                       COALESCE(ol.M_AttributeSetInstance_ID, 0) AS Attribute_Set_Instance_ID,
                       COALESCE(ats.IsInstanceAttribute, 'N') AS Is_Instance_Attribute,
                       COALESCE(ats.MandatoryType, 'N') AS Attribute_Mandatory_Type,
                       COALESCE(ats.IsLotMandatory, 'N') AS Is_Lot_Mandatory,
                       COALESCE(ats.IsSerNoMandatory, 'N') AS Is_SerNo_Mandatory,
                       COALESCE(ats.IsGuaranteeDateMandatory, 'N') AS Is_Guarantee_Mandatory,
                       COALESCE(ol.QtyEntered, ol.QtyOrdered, 0) AS PO_Qty,
                       /* ROUND: a non-terminating ratio (e.g. 1/3) yields a 40-digit Oracle NUMBER that does not fit .NET decimal. */
                       CASE WHEN COALESCE(ol.QtyOrdered, 0) <> 0
                            THEN ROUND(COALESCE(ol.QtyDelivered, 0) * COALESCE(ol.QtyEntered, ol.QtyOrdered) / ol.QtyOrdered, 12)
                            ELSE COALESCE(ol.QtyDelivered, 0) END AS Already_Received_Qty,
                       CASE WHEN COALESCE(ol.QtyOrdered, 0) <> 0
                            THEN ROUND((COALESCE(ol.QtyOrdered, 0) - COALESCE(ol.QtyDelivered, 0)) * COALESCE(ol.QtyEntered, ol.QtyOrdered) / ol.QtyOrdered, 12)
                            ELSE 0 END AS Default_Received_Qty,
                       COALESCE(u.Name, u.UOMSymbol) AS UOM,
                       COALESCE(u.StdPrecision, 0) AS UOM_Precision
                FROM C_Order o
                INNER JOIN C_OrderLine ol ON (ol.C_Order_ID=o.C_Order_ID)
                INNER JOIN M_Product p ON (p.M_Product_ID=ol.M_Product_ID" + (!allowNonItem ? " AND p.ProductType='I'" : "") + @")
                LEFT OUTER JOIN M_AttributeSetInstance asi ON (asi.M_AttributeSetInstance_ID=ol.M_AttributeSetInstance_ID)
                LEFT OUTER JOIN M_AttributeSet ats ON (ats.M_AttributeSet_ID=p.M_AttributeSet_ID AND ats.IsActive='Y')
                LEFT OUTER JOIN C_UOM u ON (u.C_UOM_ID=ol.C_UOM_ID)
                WHERE o.IsSOTrx='N'
                  AND o.DocStatus='CO'
                  AND o.AD_Client_ID=@AD_Client_ID
                  AND ol.C_Order_ID=@PO_ID
                  AND (COALESCE(ol.QtyOrdered, 0) - COALESCE(ol.QtyDelivered, 0)) > 0";

            lineSql = MRole.GetDefault(ctx).AddAccessSQL(
                lineSql,
                "o",
                MRole.SQL_FULLYQUALIFIED,
                MRole.SQL_RO
            );

            string sql = lineSql + @"
                ORDER BY ol.Line";

            List<SqlParameter> parameters = new List<SqlParameter>();
            parameters.Add(new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()));
            parameters.Add(new SqlParameter("@PO_ID", poId));

            List<object> rows = new List<object>();
            IDataReader dr = null;

            try
            {
                Dictionary<int, decimal> uncompletedQty = GetUncompletedReceiptQty(ctx, poId);
                dr = DB.ExecuteReader(sql, parameters.ToArray());

                while (dr != null && dr.Read())
                {
                    int poLineId = Util.GetValueOfInt(dr["PO_Line_ID"]);
                    decimal poQty = Util.GetValueOfDecimal(dr["PO_Qty"]);
                    decimal alreadyReceivedQty = Util.GetValueOfDecimal(dr["Already_Received_Qty"]);
                    decimal defaultReceivedQty = Util.GetValueOfDecimal(dr["Default_Received_Qty"]);
                    decimal onOpenReceipts;
                    if (uncompletedQty.TryGetValue(poLineId, out onOpenReceipts))
                    {
                        defaultReceivedQty = Math.Max(0, defaultReceivedQty - onOpenReceipts);
                    }

                    // A set yields an instance per receipt only when IsInstanceAttribute = 'Y'
                    // ('N' too when the product has no active attribute set). Mandatory type
                    // 'Y' = always, 'S' = when shipping / receiving. Same rules as VAS_090.
                    bool hasAttributeSet = Util.GetValueOfString(dr["Is_Instance_Attribute"]) == "Y";
                    string mandatoryType = Util.GetValueOfString(dr["Attribute_Mandatory_Type"]);
                    bool attributeMandatory = hasAttributeSet
                        && (mandatoryType == "Y" || mandatoryType == "S"
                            || Util.GetValueOfString(dr["Is_Lot_Mandatory"]) == "Y"
                            || Util.GetValueOfString(dr["Is_SerNo_Mandatory"]) == "Y"
                            || Util.GetValueOfString(dr["Is_Guarantee_Mandatory"]) == "Y");

                    rows.Add(new
                    {
                        poLineId = poLineId,
                        productId = Util.GetValueOfInt(dr["Product_ID"]),
                        bpartnerId = Util.GetValueOfInt(dr["Vendor_ID"]),
                        attributeSetInstanceId = Util.GetValueOfInt(dr["Attribute_Set_Instance_ID"]),
                        hasAttributeSet = hasAttributeSet,
                        attributeMandatory = attributeMandatory,
                        itemName = Util.GetValueOfString(dr["Item_Name"]),
                        attributeName = Util.GetValueOfString(dr["Attribute_Name"]),
                        poQty = poQty,
                        alreadyReceivedQty = alreadyReceivedQty,
                        defaultReceivedQty = defaultReceivedQty,
                        openQty = defaultReceivedQty,
                        uom = Util.GetValueOfString(dr["UOM"]),
                        uomPrecision = Util.GetValueOfInt(dr["UOM_Precision"])
                    });
                }

                return Ok(new { rows = rows });
            }
            catch (Exception ex)
            {
                return Fail(ex.Message);
            }
            finally
            {
                if (dr != null)
                {
                    dr.Close();
                    dr.Dispose();
                }
            }
        }

        /// <summary>
        /// Creates and completes a Material Receipt (GRN) for the given purchase
        /// order and received quantities. Re-validates each line against the live
        /// open quantity, then saves the receipt and its lines through the M_InOut /
        /// M_InOutLine model classes inside a single transaction (rolled back on any
        /// failure).
        /// </summary>
        /// <param name="poId">C_Order_ID of the purchase order being received.</param>
        /// <param name="linesJson">JSON array of { poLineId, receivedQty, attributeSetInstanceId } inputs.</param>
        /// <returns>JSON { success, grnId, grnNo, message } or { success:false, error }.</returns>
        [HttpPost]
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult CreateGRN(int poId = 0, string linesJson = null)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;

            if (poId <= 0)
            {
                return Fail("Purchase Order is required.");
            }

            List<ExpectedGRNLineInput> inputs = string.IsNullOrWhiteSpace(linesJson)
                ? new List<ExpectedGRNLineInput>()
                : JsonConvert.DeserializeObject<List<ExpectedGRNLineInput>>(linesJson);
            if (inputs == null)
            {
                inputs = new List<ExpectedGRNLineInput>();
            }
            Dictionary<int, decimal> qtyByLine = new Dictionary<int, decimal>();
            // Attribute set instance per line, picked in the pop-up or carried by the PO line.
            Dictionary<int, int> attributeByLine = new Dictionary<int, int>();

            foreach (ExpectedGRNLineInput input in inputs)
            {
                if (input == null || input.PoLineId <= 0) { continue; }
                if (input.ReceivedQty < 0) { return Fail("Received quantity cannot be negative."); }
                if (input.ReceivedQty == 0) { continue; }

                if (input.AttributeSetInstanceId > 0)
                {
                    attributeByLine[input.PoLineId] = input.AttributeSetInstanceId;
                }

                if (qtyByLine.ContainsKey(input.PoLineId))
                {
                    qtyByLine[input.PoLineId] += input.ReceivedQty;
                }
                else
                {
                    qtyByLine[input.PoLineId] = input.ReceivedQty;
                }
            }

            if (qtyByLine.Count == 0)
            {
                return Fail("Enter received quantity for at least one line.");
            }

            Dictionary<int, ExpectedGRNLineInfo> openLines = GetOpenLineInfo(ctx, poId, qtyByLine.Keys);

            if (openLines.Count != qtyByLine.Count)
            {
                return Fail("One or more selected PO lines are no longer open.");
            }

            foreach (KeyValuePair<int, decimal> selectedLine in qtyByLine)
            {
                ExpectedGRNLineInfo lineInfo = openLines[selectedLine.Key];
                if (selectedLine.Value > lineInfo.OpenQty)
                {
                    return Fail("Received quantity cannot be greater than ordered quantity.");
                }
            }

            Trx trx = null;

            try
            {
                trx = Trx.Get("VAS_ExpectedGRN" + DateTime.Now.Ticks);

                MOrder order = new MOrder(ctx, poId, trx);
                if (order.Get_ID() == 0 || order.IsSOTrx() || order.GetDocStatus() != MOrder.DOCSTATUS_Completed)
                {
                    trx.Rollback();
                    return Fail("Purchase Order is not available for receiving.");
                }

                int warehouseId = order.GetM_Warehouse_ID();
                if (warehouseId <= 0)
                {
                    warehouseId = openLines.Values.First().WarehouseId;
                }

                int locatorId = GetDefaultLocatorId(warehouseId, trx);
                int docTypeId = GetDocTypeId(order.GetAD_Org_ID(), ctx.GetAD_Client_ID());

                if (docTypeId <= 0)
                {
                    trx.Rollback();
                    return Fail("Material Receipt document type was not found.");
                }

                MInOut receipt = new MInOut(order, docTypeId, DateTime.Now);
                receipt.SetAD_Client_ID(ctx.GetAD_Client_ID());
                receipt.SetAD_Org_ID(order.GetAD_Org_ID());
                receipt.SetIsSOTrx(false);
                receipt.SetIsReturnTrx(false);
                receipt.SetMovementType(MInOut.MOVEMENTTYPE_VendorReceipts);
                receipt.SetC_DocType_ID(docTypeId);
                receipt.SetM_Warehouse_ID(warehouseId);
                receipt.SetC_Order_ID(poId);
                if (locatorId > 0)
                {
                    receipt.Set_Value("M_Locator_ID", locatorId);
                }

                if (!receipt.Save(trx))
                {
                    trx.Rollback();
                    return Fail(GetSaveError(ctx, "VAS_GRNNotSaved", "GRN could not be saved."));
                }

                foreach (KeyValuePair<int, decimal> selectedLine in qtyByLine)
                {
                    MOrderLine orderLine = new MOrderLine(ctx, selectedLine.Key, trx);
                    if (orderLine.Get_ID() == 0)
                    {
                        trx.Rollback();
                        return Fail("One or more selected PO lines are no longer available.");
                    }

                    // The received quantity is entered in the PO line's own UOM (the modal shows 5,000 ml, not 5 l).
                    // MovementQty stays in the product UOM (rescaled by QtyOrdered / QtyEntered); QtyEntered is
                    // what the user typed.
                    decimal enteredQty = selectedLine.Value;

                    // QA sheet GRN #25 (2026-09-15): no more decimal places than the line UOM's standard precision
                    // (Each / Milliliter: whole numbers, Liter: 3). Shared with Pending GRN, which posts here too.
                    int uomPrecision = MUOM.GetPrecision(ctx, orderLine.GetC_UOM_ID());
                    if (uomPrecision >= 0 && decimal.Round(enteredQty, uomPrecision, MidpointRounding.AwayFromZero) != enteredQty)
                    {
                        trx.Rollback();
                        return Fail(uomPrecision == 0
                            ? "Enter a whole number as the received quantity."
                            : "The received quantity allows only " + uomPrecision.ToString(CultureInfo.InvariantCulture) + " decimal places.");
                    }

                    decimal receivedQty = enteredQty;
                    if (orderLine.GetQtyEntered() != 0 && orderLine.GetQtyEntered() != orderLine.GetQtyOrdered())
                    {
                        receivedQty = decimal.Round(
                            decimal.Divide(decimal.Multiply(enteredQty, orderLine.GetQtyOrdered()), orderLine.GetQtyEntered()),
                            12,
                            MidpointRounding.AwayFromZero);
                    }

                    MInOutLine receiptLine = new MInOutLine(receipt);
                    receiptLine.SetOrderLine(orderLine, locatorId, receivedQty);
                    receiptLine.SetQty(receivedQty);
                    receiptLine.SetQtyEntered(enteredQty);

                    // After SetOrderLine, which copies the PO line's own instance. Without a
                    // picked attribute the line keeps what the PO line carried.
                    int attributeSetInstanceId;
                    if (attributeByLine.TryGetValue(selectedLine.Key, out attributeSetInstanceId))
                    {
                        receiptLine.SetM_AttributeSetInstance_ID(attributeSetInstanceId);
                    }

                    if (receiptLine.Get_ColumnIndex("PrintDescription") >= 0)
                    {
                        receiptLine.Set_Value("PrintDescription", orderLine.Get_Value("PrintDescription"));
                    }

                    if (!receiptLine.Save(trx))
                    {
                        trx.Rollback();
                        return Fail(GetSaveError(ctx, "VAS_GRNNotSaved", "GRN line could not be saved."));
                    }
                }

                // The receipt + lines are saved in this transaction as a DRAFT;
                // commit them, then run the standard document completion through
                // the document process (DocumentEngine.CompleteOrReverse - the same
                // path the core runs on Complete). That process executes outside
                // this transaction, so the record is committed first. The
                // AD_Table_ID and AD_Process_ID are resolved from the dictionary at
                // runtime by name/Value - never hardcoded.
                trx.Commit();
                trx.Close();
                trx = null;

                int receiptId = receipt.GetM_InOut_ID();
                string completeError = DocumentEngine.CompleteOrReverse(
                    ctx,
                    "M_InOut",
                    GetTableId("M_InOut"),
                    receiptId,
                    GetProcessIdByValue(ctx, "M_InOut Process"),
                    MInOut.DOCACTION_Complete);

                if (!string.IsNullOrEmpty(completeError))
                {
                    return Fail(completeError);
                }

                MInOut completedReceipt = new MInOut(ctx, receiptId, null);
                return Ok(new
                {
                    success = true,
                    shipmentId = receiptId,
                    grnId = receiptId,
                    grnNo = completedReceipt.GetDocumentNo(),
                    message = Msg.GetMsg(ctx, "VAS_GRNSaved") ?? "GRN created."
                });
            }
            catch (Exception ex)
            {
                if (trx != null)
                {
                    trx.Rollback();
                }

                return Fail(ex.Message);
            }
            finally
            {
                if (trx != null)
                {
                    trx.Close();
                }
            }
        }

        /// <summary>
        /// Re-reads the live open quantity and warehouse for the selected PO lines,
        /// keyed by C_OrderLine_ID, so CreateGRN can validate against current data.
        /// </summary>
        /// <param name="ctx">Session context.</param>
        /// <param name="poId">C_Order_ID of the purchase order.</param>
        /// <param name="lineIds">Selected C_OrderLine_ID values.</param>
        /// <returns>Map of C_OrderLine_ID to its open-line info.</returns>
        private Dictionary<int, ExpectedGRNLineInfo> GetOpenLineInfo(Ctx ctx, int poId, IEnumerable<int> lineIds)
        {
            Dictionary<int, ExpectedGRNLineInfo> lines = new Dictionary<int, ExpectedGRNLineInfo>();
            List<int> selectedLineIds = lineIds == null
                ? new List<int>()
                : lineIds.Where(id => id > 0).Distinct().ToList();

            if (selectedLineIds.Count == 0)
            {
                return lines;
            }

            List<SqlParameter> parameters = new List<SqlParameter>();
            parameters.Add(new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()));
            parameters.Add(new SqlParameter("@PO_ID", poId));

            List<string> lineIdParameters = new List<string>();
            for (int i = 0; i < selectedLineIds.Count; i++)
            {
                string parameterName = "@PO_Line_ID" + i.ToString(CultureInfo.InvariantCulture);
                lineIdParameters.Add(parameterName);
                parameters.Add(new SqlParameter(parameterName, selectedLineIds[i]));
            }

            string sql = @"
                SELECT ol.C_OrderLine_ID AS PO_Line_ID,
                       COALESCE(ol.M_Warehouse_ID, o.M_Warehouse_ID) AS Warehouse_ID,
                       CASE WHEN COALESCE(ol.QtyOrdered, 0) <> 0
                            THEN ROUND((COALESCE(ol.QtyOrdered, 0) - COALESCE(ol.QtyDelivered, 0)) * COALESCE(ol.QtyEntered, ol.QtyOrdered) / ol.QtyOrdered, 12)
                            ELSE 0 END AS Open_Qty
                FROM C_Order o
                INNER JOIN C_OrderLine ol ON (ol.C_Order_ID=o.C_Order_ID)
                INNER JOIN M_Product p ON (p.M_Product_ID=ol.M_Product_ID AND p.IsActive='Y')
                WHERE o.IsActive='Y'
                  AND ol.IsActive='Y'
                  AND o.IsSOTrx='N'
                  AND o.DocStatus='CO'
                  AND o.AD_Client_ID=@AD_Client_ID
                  AND o.C_Order_ID=@PO_ID
                  AND ol.C_OrderLine_ID IN (" + string.Join(",", lineIdParameters) + @")
                  AND COALESCE(ol.QtyOrdered, 0) > COALESCE(ol.QtyDelivered, 0)";

            sql = MRole.GetDefault(ctx).AddAccessSQL(
                sql,
                "o",
                MRole.SQL_FULLYQUALIFIED,
                MRole.SQL_RO
            );

            IDataReader dr = null;
            try
            {
                Dictionary<int, decimal> uncompletedQty = GetUncompletedReceiptQty(ctx, poId);
                dr = DB.ExecuteReader(sql, parameters.ToArray());
                while (dr != null && dr.Read())
                {
                    int lineId = Util.GetValueOfInt(dr["PO_Line_ID"]);
                    decimal openQty = Util.GetValueOfDecimal(dr["Open_Qty"]);
                    decimal onOpenReceipts;
                    if (uncompletedQty.TryGetValue(lineId, out onOpenReceipts))
                    {
                        openQty = Math.Max(0, openQty - onOpenReceipts);
                    }

                    lines[lineId] = new ExpectedGRNLineInfo
                    {
                        PoLineId = lineId,
                        WarehouseId = Util.GetValueOfInt(dr["Warehouse_ID"]),
                        OpenQty = openQty
                    };
                }
            }
            finally
            {
                if (dr != null)
                {
                    dr.Close();
                    dr.Dispose();
                }
            }

            return lines;
        }

        /// <summary>
        /// Quantity per PO line that sits on material receipts which are not completed
        /// yet (drafted, in progress, awaiting confirmation). QtyDelivered does not
        /// include it, so it is subtracted to get the quantity still pending.
        /// </summary>
        /// <param name="ctx">Session context.</param>
        /// <param name="poId">C_Order_ID of the purchase order.</param>
        /// <returns>Map of C_OrderLine_ID to quantity in the PO line's own UOM.</returns>
        private Dictionary<int, decimal> GetUncompletedReceiptQty(Ctx ctx, int poId)
        {
            Dictionary<int, decimal> quantities = new Dictionary<int, decimal>();

            string sql = @"
                SELECT iol.C_OrderLine_ID AS PO_Line_ID,
                       ROUND(SUM(iol.MovementQty) * MAX(COALESCE(ol.QtyEntered, ol.QtyOrdered)) / MAX(ol.QtyOrdered), 12) AS Uncompleted_Qty
                FROM M_InOut io
                INNER JOIN M_InOutLine iol ON (iol.M_InOut_ID=io.M_InOut_ID)
                INNER JOIN C_OrderLine ol ON (ol.C_OrderLine_ID=iol.C_OrderLine_ID)
                WHERE io.IsActive='Y'
                  AND iol.IsActive='Y'
                  AND io.IsSOTrx='N'
                  AND io.IsReturnTrx='N'
                  AND io.DocStatus NOT IN ('CO','CL','VO','RE')
                  AND COALESCE(ol.QtyOrdered, 0) <> 0
                  AND io.AD_Client_ID=@AD_Client_ID
                  AND ol.C_Order_ID=@PO_ID";

            sql = MRole.GetDefault(ctx).AddAccessSQL(
                sql,
                "io",
                MRole.SQL_FULLYQUALIFIED,
                MRole.SQL_RO
            ) + " GROUP BY iol.C_OrderLine_ID";

            SqlParameter[] parameters =
            {
                new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                new SqlParameter("@PO_ID", poId)
            };

            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, parameters);
                while (dr != null && dr.Read())
                {
                    quantities[Util.GetValueOfInt(dr["PO_Line_ID"])] = Util.GetValueOfDecimal(dr["Uncompleted_Qty"]);
                }
            }
            finally
            {
                if (dr != null)
                {
                    dr.Close();
                    dr.Dispose();
                }
            }

            return quantities;
        }

        /// <summary>
        /// Resolves the Material Receipt (DocBaseType 'MMR') document type for the
        /// given organization, preferring an org-specific type over the shared one.
        /// </summary>
        /// <param name="orgId">AD_Org_ID of the receipt.</param>
        /// <param name="clientId">AD_Client_ID context.</param>
        /// <returns>C_DocType_ID, or 0 when none is configured.</returns>
        private int GetDocTypeId(int orgId, int clientId)
        {
            // Prefer an org-specific receipt type; C_DocType_ID is the deterministic
            // tiebreak so the plain "MM Receipt" (lower id) is chosen over the
            // "MM Receipt with Confirmation" one - the latter completes to In
            // Progress (awaiting confirmation) instead of Completed. Without the
            // tiebreak the pick was arbitrary and GRNs could land un-completed.
            string sql = @"
                SELECT DocType.C_DocType_ID
                FROM C_DocType DocType
                WHERE DocType.DocBaseType='MMR'
                  AND DocType.AD_Client_ID=@AD_Client_ID
                  AND DocType.IsActive='Y'
                  AND DocType.AD_Org_ID IN (0, @AD_Org_ID)
                  AND DocType.IsSOTrx='N'
                  AND DocType.IsReturnTrx='N'
                ORDER BY DocType.AD_Org_ID DESC, DocType.C_DocType_ID";

            List<SqlParameter> parameters = new List<SqlParameter>();
            parameters.Add(new SqlParameter("@AD_Client_ID", clientId));
            parameters.Add(new SqlParameter("@AD_Org_ID", orgId));

            return Util.GetValueOfInt(DB.ExecuteScalar(sql, parameters.ToArray(), null));
        }

        /// <summary>
        /// Returns the default locator for a warehouse (falling back to any active
        /// locator), used as the receipt-line locator.
        /// </summary>
        /// <param name="warehouseId">M_Warehouse_ID of the receipt.</param>
        /// <param name="trx">Active transaction.</param>
        /// <returns>M_Locator_ID, or 0 when none is found.</returns>
        private int GetDefaultLocatorId(int warehouseId, Trx trx)
        {
            if (warehouseId <= 0) { return 0; }

            string sql = @"
                SELECT Locator.M_Locator_ID
                FROM M_Locator Locator
                WHERE Locator.IsActive='Y'
                  AND Locator.M_Warehouse_ID=@M_Warehouse_ID
                ORDER BY Locator.IsDefault DESC";

            SqlParameter[] parameters = { new SqlParameter("@M_Warehouse_ID", warehouseId) };
            return Util.GetValueOfInt(DB.ExecuteScalar(sql, parameters, trx));
        }

        /// <summary>
        /// Builds a user-facing save error: the logged model error if present, else
        /// the resolved fallback message key, else the literal fallback text.
        /// </summary>
        /// <param name="ctx">Session context.</param>
        /// <param name="fallbackKey">AD_Message key used when no model error exists.</param>
        /// <param name="fallback">Literal text used when the key does not resolve.</param>
        /// <returns>The resolved error message.</returns>
        private string GetSaveError(Ctx ctx, string fallbackKey, string fallback)
        {
            ValueNamePair pp = VLogger.RetrieveError();
            string error = pp != null ? pp.GetName() : "";

            if (string.IsNullOrEmpty(error))
            {
                error = pp != null ? Msg.GetMsg(ctx, pp.GetValue()) : "";
            }

            if (string.IsNullOrEmpty(error))
            {
                error = Msg.GetMsg(ctx, fallbackKey);
            }

            return string.IsNullOrEmpty(error) ? fallback : error;
        }

        /// <summary>Resolves the AD_Table_ID for a physical table name (0 when missing).</summary>
        private int GetTableId(string tableName)
        {
            try
            {
                return Util.GetValueOfInt(DB.ExecuteScalar(
                    @"SELECT AD_Table_ID FROM AD_Table WHERE TableName=@TableName AND IsActive='Y'",
                    new SqlParameter[] { new SqlParameter("@TableName", tableName) }, null));
            }
            catch
            {
                return 0;
            }
        }

        /// <summary>
        /// Resolves the AD_Process_ID of a document process by its (stable) Value -
        /// e.g. "M_InOut Process" - preferring a client-specific record, then the
        /// system one. Resolving by Value keeps the completion dynamic (the numeric
        /// id can differ per database).
        /// </summary>
        private int GetProcessIdByValue(Ctx ctx, string processValue)
        {
            try
            {
                return Util.GetValueOfInt(DB.ExecuteScalar(
                    @"SELECT AD_Process_ID
                      FROM AD_Process
                      WHERE Value=@Value
                        AND IsActive='Y'
                        AND AD_Client_ID IN (0, @AD_Client_ID)
                      ORDER BY AD_Client_ID DESC
                      FETCH FIRST 1 ROW ONLY",
                    new SqlParameter[]
                    {
                        new SqlParameter("@Value", processValue),
                        new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID())
                    }, null));
            }
            catch
            {
                return 0;
            }
        }

        /// <summary>Wraps a success payload as a serialized JSON result.</summary>
        /// <param name="result">Anonymous payload object to serialize.</param>
        /// <returns>JSON result.</returns>
        private JsonResult Ok(object result)
        {
            return Json(JsonConvert.SerializeObject(result), JsonRequestBehavior.AllowGet);
        }

        /// <summary>Wraps a failure message as a serialized JSON result.</summary>
        /// <param name="message">User-facing error/message text.</param>
        /// <returns>JSON result with success:false.</returns>
        private JsonResult Fail(string message)
        {
            return Json(JsonConvert.SerializeObject(new
            {
                success = false,
                error = message,
                message = message
            }), JsonRequestBehavior.AllowGet);
        }

        private sealed class ExpectedGRNLineInput
        {
            [JsonProperty("poLineId")]
            public int PoLineId { get; set; }

            [JsonProperty("receivedQty")]
            public decimal ReceivedQty { get; set; }

            /// <summary>Picked attribute set instance (0 = keep the PO line's).</summary>
            [JsonProperty("attributeSetInstanceId")]
            public int AttributeSetInstanceId { get; set; }
        }

        private sealed class ExpectedGRNLineInfo
        {
            public int PoLineId { get; set; }
            public int WarehouseId { get; set; }
            public decimal OpenQty { get; set; }
        }
    }
}
