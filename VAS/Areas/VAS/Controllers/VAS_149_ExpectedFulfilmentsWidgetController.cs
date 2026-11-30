using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.Data;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;
using System.Web.Mvc;
using VAdvantage.DataBase;
using VAdvantage.Logging;
using VAdvantage.Model;
using VAdvantage.Utility;
using VIS.Filters;

namespace VAS.Controllers
{
    /// <summary>
    /// Module Name : VAS_149_ExpectedFulfilmentsWidget (Delivery Order dashboard)
    /// Purpose     : Backend for the 3x2 "Expected Fulfilments" list widget and its
    ///               "Generate Delivery Order" modal. A fulfilment is an open
    ///               Sales Order requirement (C_Order/C_OrderLine): a completed
    ///               sales order (not a quotation, blanket order or return) with
    ///               at least one active line still to deliver whose promised
    ///               date - COALESCE(line DatePromised, order DatePromised) - is
    ///               TODAY OR IN THE FUTURE (>= today). Still to deliver =
    ///               ordered - delivered - quantity already on a delivery order
    ///               that is not completed yet. The modal converts one fulfilment
    ///               into a DRAFT customer Delivery Order (M_InOut + M_InOutLine,
    ///               DocStatus 'DR', IsSOTrx 'Y', MovementType 'C-'); it is never
    ///               completed/released here. MRole is applied to C_Order on every
    ///               read; all input is parameterized; the read SQL uses only
    ///               ANSI constructs so it runs unchanged on Oracle and
    ///               PostgreSQL. Document creation goes through the existing
    ///               MInOut/MInOutLine model layer inside one transaction.
    /// Widget number 149.
    /// Chronological development:
    ///   &lt;EmpCode&gt;   2026-07-22 Created
    ///   VAS163        2026-11-30 Issues-30Nov Sr 86-106 (see the VAS163 2026-11-30 notes below)
    /// </summary>
    public class VAS_149_ExpectedFulfilmentsWidgetController : Controller
    {
        // The promised-date direction that defines this widget. Expected =
        // upcoming (promised date today or later). The sibling "Due
        // Fulfilments" widget is the same query with "<".
        // VAS163 2026-11-30: compared with today's date as a parameter (Oracle CURRENT_DATE carries the time of day,
        // so a line promised for today counted as overdue in the morning and was missing here).
        private const string DateFilter = "COALESCE(ol.DatePromised, o.DatePromised) >= @Today";

        /// <summary>Prefix of this widget's message keys.</summary>
        private const string MsgPrefix = "VAS_149_EXF_";

        /// <summary>
        /// VAS163 2026-11-30: Sr 104 - quantity still to deliver (product UOM): ordered - delivered - the quantity
        /// already on customer delivery orders that are not completed yet (Draft / In Progress / Invalid), so a
        /// line drops out (or shows only its remainder) as soon as a draft delivery order is generated for it.
        /// </summary>
        private const string OpenQtySql = "(COALESCE(ol.QtyOrdered, 0) - COALESCE(ol.QtyDelivered, 0) - COALESCE(pend.Pending_Qty, 0))";

        private const string PendingJoinSql = @"
                LEFT JOIN (SELECT iol.C_OrderLine_ID, SUM(COALESCE(iol.MovementQty, 0)) AS Pending_Qty
                           FROM M_InOutLine iol
                           INNER JOIN M_InOut io ON io.M_InOut_ID = iol.M_InOut_ID
                           WHERE io.AD_Client_ID = @Pend_Client AND io.IsSOTrx = 'Y' AND COALESCE(io.IsReturnTrx, 'N') = 'N'
                             AND io.DocStatus NOT IN ('CO', 'CL', 'VO', 'RE')
                             AND iol.IsActive = 'Y' AND iol.C_OrderLine_ID > 0
                           GROUP BY iol.C_OrderLine_ID) pend ON pend.C_OrderLine_ID = ol.C_OrderLine_ID";

        /// <summary>
        /// VAS163 2026-11-30: Sr 105 - only sales orders: quotations / proposals (IsSalesQuotation, sub type ON / OB),
        /// blanket orders (base type BOO) and returns (RMA) are left out.
        /// </summary>
        private const string SalesOrderDocTypeSql = @"
                  AND dt.DocBaseType = 'SOO'
                  AND COALESCE(dt.IsSalesQuotation, 'N') = 'N'
                  AND COALESCE(dt.DocSubTypeSO, 'SO') NOT IN ('ON', 'OB')
                  AND COALESCE(dt.IsReturnTrx, 'N') = 'N'";

        /// <summary>
        /// One page of expected fulfilments (upcoming open sales orders), earliest
        /// promised date first.
        /// </summary>
        /// <param name="pageNo">1-based page number.</param>
        /// <param name="pageSize">Rows per page (max 50).</param>
        /// <returns>JSON { rows[], pageNo, pageSize, totalRecords, totalPages }.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetFulfilments(int pageNo = 1, int pageSize = 4)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;

            if (pageNo <= 0) { pageNo = 1; }
            if (pageSize <= 0) { pageSize = 4; }
            if (pageSize > 50) { pageSize = 50; }
            int offset = (pageNo - 1) * pageSize;

            // VAS163 2026-11-30: Sr 93 - the value is without tax: on a tax-inclusive price list LineNetAmt carries the
            // tax, so the line tax (C_OrderLine.TaxAmt) is taken off. Sr 104 - only the share of the line still to
            // deliver is counted (open qty / ordered qty), same as the quantities shown in the pop-up; rounded to 6 decimals in SQL (an
            // unrounded Oracle quotient has more digits than a .NET decimal holds: "Specified cast is not valid").
            string sql = @"
                SELECT Page.Fulfilment_ID, Page.Fulfilment_No, Page.Customer_Name,
                       Page.Addr1, Page.Addr2, Page.City, Page.Warehouse_ID, Page.Warehouse_Name,
                       Page.Promised_Date, Page.Line_Count, Page.Fulfilment_Value,
                       Page.Cur_Iso, Page.Cur_Symbol, Page.Cur_Precision,
                       COUNT(1) OVER () AS TotalRecords
                FROM (
                    SELECT o.C_Order_ID AS Fulfilment_ID,
                           o.DocumentNo AS Fulfilment_No,
                           bp.Name AS Customer_Name,
                           loc.Address1 AS Addr1,
                           loc.Address2 AS Addr2,
                           loc.City AS City,
                           o.M_Warehouse_ID AS Warehouse_ID,
                           wh.Name AS Warehouse_Name,
                           MIN(COALESCE(ol.DatePromised, o.DatePromised)) AS Promised_Date,
                           COUNT(ol.C_OrderLine_ID) AS Line_Count,
                           ROUND(SUM((CASE WHEN COALESCE(pl.IsTaxIncluded, 'N') = 'Y'
                                     THEN COALESCE(ol.LineNetAmt, 0) - COALESCE(ol.TaxAmt, 0)
                                     ELSE COALESCE(ol.LineNetAmt, 0) END)
                               * " + OpenQtySql + @" / ol.QtyOrdered), 6) AS Fulfilment_Value,
                           cur.ISO_Code AS Cur_Iso, cur.CurSymbol AS Cur_Symbol, cur.StdPrecision AS Cur_Precision
                    FROM C_Order o
                    INNER JOIN C_OrderLine ol ON ol.C_Order_ID = o.C_Order_ID
                    INNER JOIN C_DocType dt ON dt.C_DocType_ID = o.C_DocType_ID
                    INNER JOIN C_BPartner bp ON bp.C_BPartner_ID = o.C_BPartner_ID
                    LEFT JOIN M_Product lp ON lp.M_Product_ID = ol.M_Product_ID
                    LEFT JOIN M_PriceList pl ON pl.M_PriceList_ID = o.M_PriceList_ID
                    LEFT JOIN C_BPartner_Location bpl ON bpl.C_BPartner_Location_ID = o.C_BPartner_Location_ID
                    LEFT JOIN C_Location loc ON loc.C_Location_ID = bpl.C_Location_ID
                    LEFT JOIN M_Warehouse wh ON wh.M_Warehouse_ID = o.M_Warehouse_ID
                    LEFT JOIN C_Currency cur ON cur.C_Currency_ID = o.C_Currency_ID" + PendingJoinSql + @"
                    WHERE o.AD_Client_ID = @AD_Client_ID
                      AND o.IsSOTrx = 'Y'
                      AND o.DocStatus = 'CO'
                      AND o.IsActive = 'Y'
                      AND ol.IsActive = 'Y'
                      AND ol.QtyOrdered > 0
                      AND " + LineTypeFilter(ctx) + @"
                      AND " + OpenQtySql + @" > 0
                      AND " + DateFilter + SalesOrderDocTypeSql + @"
                      AND o.C_Order_ID IN (" + OrderAccessSql(ctx) + @")
                    GROUP BY o.C_Order_ID, o.DocumentNo, bp.Name, loc.Address1, loc.Address2, loc.City,
                             o.M_Warehouse_ID, wh.Name, cur.ISO_Code, cur.CurSymbol, cur.StdPrecision
                ) Page
                ORDER BY Page.Promised_Date ASC, Page.Fulfilment_No ASC
                OFFSET @Offset ROWS FETCH NEXT @PageSize ROWS ONLY";

            List<object> rows = new List<object>();
            int totalRecords = 0;
            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, new SqlParameter[]
                {
                    new SqlParameter("@Pend_Client", ctx.GetAD_Client_ID()),
                    new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                    new SqlParameter("@Today", DateTime.Now.Date),
                    new SqlParameter("@Offset", offset),
                    new SqlParameter("@PageSize", pageSize)
                });
                while (dr != null && dr.Read())
                {
                    totalRecords = Util.GetValueOfInt(dr["TotalRecords"]);
                    rows.Add(new
                    {
                        fulfilmentId = Util.GetValueOfInt(dr["Fulfilment_ID"]),
                        fulfilmentNo = Util.GetValueOfString(dr["Fulfilment_No"]),
                        customerName = Util.GetValueOfString(dr["Customer_Name"]),
                        shipToAddress = BuildAddress(dr),
                        warehouseId = Util.GetValueOfInt(dr["Warehouse_ID"]),
                        warehouseName = Util.GetValueOfString(dr["Warehouse_Name"]),
                        lineCount = Util.GetValueOfInt(dr["Line_Count"]),
                        fulfilmentValue = Util.GetValueOfDecimal(dr["Fulfilment_Value"]),
                        // VAS163 2026-11-12: the order's own currency for the value (was formatted
                        // with the session currency and 0 decimals).
                        currencyIso = Util.GetValueOfString(dr["Cur_Iso"]),
                        currencySymbol = Util.GetValueOfString(dr["Cur_Symbol"]),
                        currencyPrecision = Util.GetValueOfInt(dr["Cur_Precision"])
                    });
                }
            }
            catch (Exception ex)
            {
                return Fail(ex.Message);
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }

            int totalPages = pageSize > 0 ? (int)Math.Ceiling((double)totalRecords / pageSize) : 0;
            return Ok(new { rows = rows, pageNo = pageNo, pageSize = pageSize, totalRecords = totalRecords, totalPages = totalPages, currency = GetCurrencyInfo(ctx) });
        }

        /// <summary>
        /// Modal bootstrap for one fulfilment: header defaults plus every dropdown
        /// (document types, warehouses, freight categories, shippers, priority +
        /// shipping-method reference lists) and the line list / locators for the
        /// default warehouse.
        /// </summary>
        /// <param name="orderId">C_Order_ID of the fulfilment.</param>
        /// <returns>JSON modal payload.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetModalData(int orderId)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }
            Ctx ctx = Session["ctx"] as Ctx;
            if (orderId <= 0) { return Fail("Invalid fulfilment."); }

            try
            {
                HeaderInfo header = GetHeader(ctx, orderId);
                if (header == null) { return Fail("Fulfilment is no longer available."); }

                int defaultWarehouseId = header.defaultWarehouseId;

                return Ok(new
                {
                    header = header,
                    docTypes = GetDocTypes(ctx, header.orgId),
                    warehouses = GetWarehouses(ctx, header.orgId, header.isDropShip),
                    freightCategories = GetFreightCategories(ctx),
                    shippers = GetShippers(ctx, header.orgId),
                    priorities = GetRefList(ctx, "PriorityRule"),
                    shippingMethods = GetRefList(ctx, "DeliveryViaRule"),
                    locators = GetLocators(ctx, defaultWarehouseId),
                    lines = GetModalLines(ctx, orderId, defaultWarehouseId)
                });
            }
            catch (Exception ex)
            {
                return Fail(ex.Message);
            }
        }

        /// <summary>
        /// Locators and re-computed line availability for a chosen warehouse
        /// (used when the user switches warehouse in the modal).
        /// </summary>
        /// <param name="orderId">C_Order_ID of the fulfilment.</param>
        /// <param name="warehouseId">Selected M_Warehouse_ID.</param>
        /// <returns>JSON { locators[], lines[] }.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetWarehouseData(int orderId, int warehouseId)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }
            Ctx ctx = Session["ctx"] as Ctx;
            if (orderId <= 0 || warehouseId <= 0) { return Fail("Invalid selection."); }

            try
            {
                return Ok(new
                {
                    locators = GetLocators(ctx, warehouseId),
                    lines = GetModalLines(ctx, orderId, warehouseId)
                });
            }
            catch (Exception ex)
            {
                return Fail(ex.Message);
            }
        }

        /// <summary>
        /// On-hand quantity of one product in one locator (used when the user
        /// changes a line's locator). Product UOM.
        /// </summary>
        /// <param name="productId">M_Product_ID.</param>
        /// <param name="locatorId">M_Locator_ID.</param>
        /// <returns>JSON { onHandQty }.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetLocatorOnHand(int productId, int locatorId)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }
            if (productId <= 0 || locatorId <= 0) { return Ok(new { onHandQty = 0 }); }

            try
            {
                string sql = @"
                    SELECT COALESCE(SUM(s.QtyOnHand), 0) AS On_Hand_Qty
                    FROM M_Storage s
                    WHERE s.IsActive = 'Y'
                      AND s.M_Product_ID = @Product_ID
                      AND s.M_Locator_ID = @Locator_ID";
                decimal qty = Util.GetValueOfDecimal(DB.ExecuteScalar(sql, new SqlParameter[]
                {
                    new SqlParameter("@Product_ID", productId),
                    new SqlParameter("@Locator_ID", locatorId)
                }, null));
                return Ok(new { onHandQty = qty });
            }
            catch (Exception ex)
            {
                return Fail(ex.Message);
            }
        }

        /// <summary>
        /// Creates a DRAFT customer Delivery Order (M_InOut + M_InOutLine) from a
        /// fulfilment and the user's line selection. The document is left in
        /// Draft (DocStatus 'DR') - never completed or released here.
        /// Line quantities arrive in the order line's UOM (QtyEntered) and are
        /// converted to the product UOM (MovementQty) with the order line's
        /// QtyOrdered / QtyEntered.
        /// </summary>
        /// <returns>JSON confirmation payload.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        [HttpPost]
        public JsonResult CreateDeliveryOrder(int orderId, int warehouseId, int docTypeId,
            string priorityRule, string deliveryViaRule, int freightCategoryId, int shipperId,
            string noPackages, decimal grossWeight, decimal tareWeight, string linesJson)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }
            Ctx ctx = Session["ctx"] as Ctx;
            if (orderId <= 0) { return Fail("Invalid fulfilment."); }

            // VAS163 2026-11-30: Sr 91 / Sr 92 / Sr 99 - No. of Packages is read as text (digits only, at most 10):
            // a long number no longer breaks the request ("Delivery Order could not be created.").
            int packages = 0;
            string pkgText = (noPackages ?? "").Trim();
            if (pkgText.Length > 0)
            {
                long pkgValue;
                if (pkgText.Length > 10 || !pkgText.All(char.IsDigit) || !long.TryParse(pkgText, out pkgValue) || pkgValue > int.MaxValue)
                {
                    return Fail(MsgOr(ctx, "PackagesInvalid", "No. of Packages must be a whole number up to " + int.MaxValue.ToString("N0", CultureInfo.InvariantCulture) + "."));
                }
                packages = (int)pkgValue;
            }
            if (grossWeight < 0 || tareWeight < 0 || grossWeight >= 10000000000m || tareWeight >= 10000000000m)
            {
                return Fail(MsgOr(ctx, "WeightInvalid", "Gross and Tare Weight must be positive numbers of at most 10 characters."));
            }
            // VAS163 2026-11-30: Sr 90 / Sr 99 - a delivery by shipper needs the shipper (MInOut refuses to save
            // without it, which showed only "Delivery Order could not be created.").
            if (deliveryViaRule == "S" && shipperId <= 0)
            {
                return Fail(MsgOr(ctx, "ShipperRequired", "Select the Shipper for shipping method Shipper."));
            }

            List<DeliveryLineInput> inputs;
            try
            {
                inputs = JsonConvert.DeserializeObject<List<DeliveryLineInput>>(linesJson ?? "[]")
                         ?? new List<DeliveryLineInput>();
            }
            catch { return Fail("Invalid line selection."); }

            inputs = inputs.Where(l => l != null && l.orderLineId > 0 && l.qty > 0).ToList();
            if (inputs.Count == 0) { return Fail("Select at least one line to include."); }

            Trx trx = null;
            try
            {
                trx = Trx.Get("VAS_NewDO" + DateTime.Now.Ticks);

                MOrder order = new MOrder(ctx, orderId, trx);
                if (order.Get_ID() == 0 || !order.IsSOTrx() || order.GetDocStatus() != MOrder.DOCSTATUS_Completed)
                {
                    trx.Rollback();
                    return Fail("Fulfilment is not available for delivery.");
                }

                int shipWarehouseId = warehouseId > 0 ? warehouseId : order.GetM_Warehouse_ID();
                if (shipWarehouseId <= 0)
                {
                    trx.Rollback();
                    return Fail("A ship-from warehouse is required.");
                }

                if (docTypeId <= 0) { docTypeId = GetShipmentDocTypeId(ctx, order.GetAD_Org_ID()); }
                if (docTypeId <= 0)
                {
                    trx.Rollback();
                    return Fail("Delivery Order document type was not found.");
                }

                // The header below is hardcoded as an outbound customer shipment
                // (IsSOTrx = true, IsReturnTrx = false, MovementType = Customer Shipment).
                // If the caller supplies a document type that is a RETURN, the saved document is
                // internally contradictory - doc type says receipt, header says shipment - and the
                // document either refuses to save or cannot be completed afterwards.
                // Validate server-side; the dropdown filter alone is not enough, because docTypeId
                // arrives from the browser.
                if (!IsValidShipmentDocType(ctx, docTypeId))
                {
                    trx.Rollback();
                    return Fail("The selected document type is not a delivery/shipment document type.");
                }

                bool allowNonItem = IsAllowNonItem(ctx);

                MInOut ship = new MInOut(order, docTypeId, DateTime.Now);
                ship.SetAD_Client_ID(ctx.GetAD_Client_ID());
                ship.SetAD_Org_ID(order.GetAD_Org_ID());
                ship.SetIsSOTrx(true);
                ship.SetIsReturnTrx(false);
                ship.SetMovementType(MInOut.MOVEMENTTYPE_CustomerShipment);
                ship.SetC_DocType_ID(docTypeId);
                ship.SetM_Warehouse_ID(shipWarehouseId);
                ship.SetC_Order_ID(orderId);
                ship.SetMovementDate(DateTime.Now);
                SetIfPresent(ship, "C_BPartner_Location_ID", order.GetC_BPartner_Location_ID());
                if (!string.IsNullOrEmpty(priorityRule)) { SetIfPresent(ship, "PriorityRule", priorityRule); }
                if (!string.IsNullOrEmpty(deliveryViaRule)) { SetIfPresent(ship, "DeliveryViaRule", deliveryViaRule); }
                if (freightCategoryId > 0) { SetIfPresent(ship, "M_FreightCategory_ID", freightCategoryId); }
                if (deliveryViaRule == "S" && shipperId > 0) { SetIfPresent(ship, "M_Shipper_ID", shipperId); }
                if (packages > 0) { SetIfPresent(ship, "NoPackages", packages); }
                if (grossWeight > 0) { SetIfPresent(ship, "VAS_GrossWeight", grossWeight); }
                if (tareWeight > 0) { SetIfPresent(ship, "VAS_TareWeight", tareWeight); }
                // Force Draft - the modal never releases the document.
                ship.SetDocStatus(MInOut.DOCSTATUS_Drafted);
                ship.SetDocAction(MInOut.DOCACTION_Complete);

                if (!ship.Save(trx))
                {
                    string reason = LastError();
                    trx.Rollback();
                    return Fail(MsgOr(ctx, "CreateFailed", "Delivery Order could not be created.") + (reason.Length > 0 ? " " + reason : ""));
                }

                int seq = 10;
                int savedLines = 0;
                decimal totalQty = 0;
                foreach (DeliveryLineInput input in inputs)
                {
                    MOrderLine orderLine = new MOrderLine(ctx, input.orderLineId, trx);
                    if (orderLine.Get_ID() == 0 || orderLine.GetC_Order_ID() != orderId)
                    {
                        trx.Rollback();
                        return Fail("One or more selected lines are no longer available.");
                    }
                    // VAS163 2026-11-30: Sr 106 - non-item / charge lines only when the tenant allows non-item products
                    if (!allowNonItem && !IsItemLine(orderLine, trx))
                    {
                        trx.Rollback();
                        return Fail("One or more selected lines are no longer available.");
                    }

                    // Sr 104: still to deliver = ordered - delivered - qty on other not completed delivery orders
                    decimal openQty = orderLine.GetQtyOrdered() - orderLine.GetQtyDelivered() - PendingQty(orderLine.GetC_OrderLine_ID(), trx);
                    if (openQty <= 0) { continue; }

                    // Sr 100: the quantity is entered in the line UOM; QtyEntered / QtyOrdered converts.
                    decimal toEntered = (orderLine.GetQtyOrdered() != 0m && orderLine.GetQtyEntered() != 0m)
                        ? orderLine.GetQtyEntered() / orderLine.GetQtyOrdered() : 1m;
                    int uomPrecision = MUOM.GetPrecision(ctx, orderLine.GetC_UOM_ID());
                    if (uomPrecision < 0) { uomPrecision = 0; }
                    decimal precisionFactor = (decimal)Math.Pow(10, uomPrecision);
                    decimal openEntered = decimal.Truncate(openQty * toEntered * precisionFactor) / precisionFactor;

                    // Honour the line UOM precision (StdPrecision): truncate any
                    // extra decimals so e.g. a precision-0 UOM never ships 1.5.
                    decimal enteredQty = decimal.Truncate(input.qty * precisionFactor) / precisionFactor;
                    if (enteredQty <= 0) { continue; }
                    // Sr 95: never more than is still to deliver
                    if (enteredQty > openEntered)
                    {
                        trx.Rollback();
                        return Fail(MsgOr(ctx, "QtyExceeds", "Entered Quantity should not be more than Ordered Quantity"));
                    }
                    decimal movementQty = enteredQty == openEntered
                        ? openQty
                        : Math.Round(enteredQty / toEntered, Math.Max(0, ProductPrecision(ctx, orderLine)), MidpointRounding.AwayFromZero);
                    if (movementQty > openQty) { movementQty = openQty; }
                    if (movementQty <= 0) { continue; }

                    int lineLocatorId = input.locatorId > 0 ? input.locatorId : GetDefaultLocatorId(shipWarehouseId, trx);

                    MInOutLine shipLine = new MInOutLine(ship);
                    shipLine.SetOrderLine(orderLine, lineLocatorId, movementQty);
                    shipLine.SetQty(movementQty);
                    shipLine.SetC_UOM_ID(orderLine.GetC_UOM_ID());
                    shipLine.SetQtyEntered(enteredQty);
                    shipLine.SetMovementQty(movementQty);
                    shipLine.SetLine(seq);
                    if (lineLocatorId > 0) { shipLine.SetM_Locator_ID(lineLocatorId); }

                    if (!shipLine.Save(trx))
                    {
                        string reason = LastError();
                        trx.Rollback();
                        return Fail("Delivery Order line could not be saved." + (reason.Length > 0 ? " " + reason : ""));
                    }
                    seq += 10;
                    savedLines++;
                    totalQty += enteredQty;
                }

                if (savedLines == 0)
                {
                    trx.Rollback();
                    return Fail("No valid lines to include.");
                }

                trx.Commit();

                return Ok(new
                {
                    success = true,
                    deliveryOrderId = ship.GetM_InOut_ID(),
                    deliveryOrderNo = ship.GetDocumentNo(),
                    lineCount = savedLines,
                    totalQty = totalQty
                });
            }
            catch (Exception ex)
            {
                if (trx != null) { trx.Rollback(); }
                return Fail(ex.Message);
            }
            finally
            {
                if (trx != null) { trx.Close(); }
            }
        }

        /* ---------------- private read helpers ---------------- */

        /// <summary>
        /// The system currency (the session's base currency, $C_Currency_ID) as
        /// ISO code + symbol. Returns empties if unavailable.
        /// </summary>
        private object GetCurrencyInfo(Ctx ctx)
        {
            string iso = "";
            string symbol = "";
            int precision = 2; // VAS163 2026-11-12: StdPrecision sent too
            int currencyId = ctx.GetContextAsInt("$C_Currency_ID");
            if (currencyId > 0)
            {
                IDataReader cdr = null;
                try
                {
                    cdr = DB.ExecuteReader(
                        "SELECT ISO_Code, CurSymbol, StdPrecision FROM C_Currency WHERE C_Currency_ID = @Cur",
                        new SqlParameter[] { new SqlParameter("@Cur", currencyId) });
                    if (cdr != null && cdr.Read())
                    {
                        iso = Util.GetValueOfString(cdr["ISO_Code"]);
                        symbol = Util.GetValueOfString(cdr["CurSymbol"]);
                        precision = Util.GetValueOfInt(cdr["StdPrecision"]);
                    }
                }
                finally { if (cdr != null) { cdr.Close(); cdr.Dispose(); } }
            }
            return new { iso = iso, symbol = symbol, precision = precision };
        }

        /// <summary>
        /// VAS163 2026-11-30: C_Order ids the role may read, as a sub-select (the access predicate is built on a
        /// plain one-table SELECT, so the joins / sub-queries of the callers never reach AddAccessSQL).
        /// </summary>
        private string OrderAccessSql(Ctx ctx)
        {
            return MRole.GetDefault(ctx).AddAccessSQL("SELECT ao.C_Order_ID FROM C_Order ao WHERE ao.IsSOTrx = 'Y'",
                "ao", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
        }

        /// <summary>VAS163 2026-11-30: Sr 106 - AD_Client.IsAllowNonItem of the login tenant.</summary>
        private bool IsAllowNonItem(Ctx ctx)
        {
            return Util.GetValueOfString(DB.ExecuteScalar("SELECT IsAllowNonItem FROM AD_Client WHERE AD_Client_ID = @Client_ID",
                new SqlParameter[] { new SqlParameter("@Client_ID", ctx.GetAD_Client_ID()) }, null)) == "Y";
        }

        /// <summary>
        /// VAS163 2026-11-30: Sr 106 - which sales order lines are listed, by the tenant's "Allow Non Item" setting:
        /// Y - every product type (item, service, resource, expense ...) and charge lines; N - item products only.
        /// Needs M_Product joined as "lp".
        /// </summary>
        private string LineTypeFilter(Ctx ctx)
        {
            return IsAllowNonItem(ctx)
                ? "(ol.M_Product_ID > 0 OR ol.C_Charge_ID > 0)"
                : "(ol.M_Product_ID > 0 AND lp.ProductType = 'I')";
        }

        /// <summary>True when the order line is an item product (no charge, ProductType 'I').</summary>
        private bool IsItemLine(MOrderLine line, Trx trx)
        {
            if (line.GetM_Product_ID() <= 0) { return false; }
            return Util.GetValueOfString(DB.ExecuteScalar("SELECT ProductType FROM M_Product WHERE M_Product_ID = @Product_ID",
                new SqlParameter[] { new SqlParameter("@Product_ID", line.GetM_Product_ID()) }, trx)) == "I";
        }

        /// <summary>
        /// VAS163 2026-11-30: Sr 104 - product-UOM quantity of an order line already on customer delivery orders that
        /// are not completed (and not voided / reversed).
        /// </summary>
        private decimal PendingQty(int orderLineId, Trx trx)
        {
            return Util.GetValueOfDecimal(DB.ExecuteScalar(@"
                SELECT COALESCE(SUM(iol.MovementQty), 0)
                FROM M_InOutLine iol
                INNER JOIN M_InOut io ON io.M_InOut_ID = iol.M_InOut_ID
                WHERE iol.C_OrderLine_ID = @OrderLine_ID AND iol.IsActive = 'Y'
                  AND io.IsSOTrx = 'Y' AND COALESCE(io.IsReturnTrx, 'N') = 'N'
                  AND io.DocStatus NOT IN ('CO', 'CL', 'VO', 'RE')",
                new SqlParameter[] { new SqlParameter("@OrderLine_ID", orderLineId) }, trx));
        }

        /// <summary>Precision of the product UOM (quantity on hand / movement quantity).</summary>
        private int ProductPrecision(Ctx ctx, MOrderLine line)
        {
            if (line.GetM_Product_ID() <= 0) { return MUOM.GetPrecision(ctx, line.GetC_UOM_ID()); }
            int uomId = Util.GetValueOfInt(DB.ExecuteScalar("SELECT C_UOM_ID FROM M_Product WHERE M_Product_ID = @Product_ID",
                new SqlParameter[] { new SqlParameter("@Product_ID", line.GetM_Product_ID()) }, null));
            return uomId > 0 ? MUOM.GetPrecision(ctx, uomId) : MUOM.GetPrecision(ctx, line.GetC_UOM_ID());
        }

        private HeaderInfo GetHeader(Ctx ctx, int orderId)
        {
            string sql = @"
                SELECT o.C_Order_ID, o.DocumentNo, o.C_BPartner_ID, bp.Name AS Customer_Name,
                       o.C_BPartner_Location_ID, o.M_Warehouse_ID AS Default_Warehouse_ID,
                       wh.Name AS Default_Warehouse_Name, o.PriorityRule AS Default_Priority_Rule,
                       o.AD_Org_ID, o.IsDropShip
                FROM C_Order o
                JOIN C_BPartner bp ON bp.C_BPartner_ID = o.C_BPartner_ID
                LEFT JOIN M_Warehouse wh ON wh.M_Warehouse_ID = o.M_Warehouse_ID
                WHERE o.C_Order_ID = @Order_ID";
            sql = MRole.GetDefault(ctx).AddAccessSQL(sql, "o", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, new SqlParameter[] { new SqlParameter("@Order_ID", orderId) });
                if (dr != null && dr.Read())
                {
                    return new HeaderInfo
                    {
                        fulfilmentId = Util.GetValueOfInt(dr["C_Order_ID"]),
                        fulfilmentNo = Util.GetValueOfString(dr["DocumentNo"]),
                        customerName = Util.GetValueOfString(dr["Customer_Name"]),
                        defaultWarehouseId = Util.GetValueOfInt(dr["Default_Warehouse_ID"]),
                        defaultWarehouseName = Util.GetValueOfString(dr["Default_Warehouse_Name"]),
                        defaultPriorityRule = Util.GetValueOfString(dr["Default_Priority_Rule"]),
                        orgId = Util.GetValueOfInt(dr["AD_Org_ID"]),
                        isDropShip = Util.GetValueOfString(dr["IsDropShip"]) == "Y"
                    };
                }
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }
            return null;
        }

        private class HeaderInfo
        {
            public int fulfilmentId { get; set; }
            public string fulfilmentNo { get; set; }
            public string customerName { get; set; }
            public int defaultWarehouseId { get; set; }
            public string defaultWarehouseName { get; set; }
            public string defaultPriorityRule { get; set; }
            public int orgId { get; set; }
            public bool isDropShip { get; set; }
        }

        private List<object> GetDocTypes(Ctx ctx, int orgId)
        {
            // DocBaseType 'MMS' alone is not "outbound shipment": on this data it also matches
            // "MM Customer Return" and "MM Customer Return with Confirmation", which are inbound
            // return documents (IsReturnTrx = 'Y'). IsReturnTrx is what separates them here.
            // VAS163 2026-11-30: Sr 94 - same organization rule as the Delivery Order window (AD_Org_ID 0 or the order's).
            string sql = @"
                SELECT dt.C_DocType_ID, dt.Name
                FROM C_DocType dt
                WHERE dt.IsActive = 'Y' AND dt.IsSOTrx = 'Y' AND dt.DocBaseType = 'MMS'
                  AND COALESCE(dt.IsReturnTrx, 'N') = 'N'
                  AND dt.AD_Client_ID IN (0, @AD_Client_ID)
                  AND dt.AD_Org_ID IN (0, @AD_Org_ID)
                ORDER BY dt.Name";
            return ReadIdName(sql, "C_DocType_ID", new SqlParameter[]
            {
                new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                new SqlParameter("@AD_Org_ID", orgId)
            });
        }

        /// <summary>
        /// VAS163 2026-11-30: Sr 94 - the warehouses the Delivery Order window offers (validation M_WarehouseIsDrop):
        /// warehouses of the order's organization with the order's drop-ship setting.
        /// </summary>
        private List<object> GetWarehouses(Ctx ctx, int orgId, bool isDropShip)
        {
            string sql = @"
                SELECT w.M_Warehouse_ID, w.Name
                FROM M_Warehouse w
                WHERE w.IsActive = 'Y' AND w.AD_Client_ID = @AD_Client_ID
                  AND w.AD_Org_ID = @AD_Org_ID
                  AND COALESCE(w.IsDropShip, 'N') = @IsDropShip
                ORDER BY w.Name";
            return ReadIdName(sql, "M_Warehouse_ID", new SqlParameter[]
            {
                new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                new SqlParameter("@AD_Org_ID", orgId),
                new SqlParameter("@IsDropShip", isDropShip ? "Y" : "N")
            });
        }

        private List<object> GetFreightCategories(Ctx ctx)
        {
            string sql = @"
                SELECT fc.M_FreightCategory_ID, fc.Name
                FROM M_FreightCategory fc
                WHERE fc.IsActive = 'Y' AND fc.AD_Client_ID IN (0, @AD_Client_ID)
                ORDER BY fc.Name";
            return ReadIdName(sql, "M_FreightCategory_ID", new SqlParameter[] { new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()) });
        }

        /// <summary>
        /// VAS163 2026-11-30: Sr 90 - shippers of the tenant (organization 0 or the order's) with their freight
        /// category; the pop-up offers them when the shipping method is Shipper.
        /// </summary>
        private List<object> GetShippers(Ctx ctx, int orgId)
        {
            List<object> list = new List<object>();
            string sql = @"
                SELECT s.M_Shipper_ID, s.Name, s.M_FreightCategory_ID
                FROM M_Shipper s
                WHERE s.IsActive = 'Y' AND s.AD_Client_ID = @AD_Client_ID AND s.AD_Org_ID IN (0, @AD_Org_ID)
                ORDER BY s.Name";
            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, new SqlParameter[]
                {
                    new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                    new SqlParameter("@AD_Org_ID", orgId)
                });
                while (dr != null && dr.Read())
                {
                    list.Add(new
                    {
                        id = Util.GetValueOfInt(dr["M_Shipper_ID"]),
                        name = Util.GetValueOfString(dr["Name"]),
                        freightCategoryId = Util.GetValueOfInt(dr["M_FreightCategory_ID"])
                    });
                }
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }
            return list;
        }

        private List<object> ReadIdName(string sql, string idColumn, SqlParameter[] parameters)
        {
            List<object> list = new List<object>();
            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, parameters ?? new SqlParameter[0]);
                while (dr != null && dr.Read())
                {
                    list.Add(new { id = Util.GetValueOfInt(dr[idColumn]), name = Util.GetValueOfString(dr["Name"]) });
                }
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }
            return list;
        }

        /// <summary>Reference-list (value/label) for an M_InOut list column, e.g. PriorityRule / DeliveryViaRule.</summary>
        private List<object> GetRefList(Ctx ctx, string columnName)
        {
            string sql = @"
                SELECT rl.Value, rl.Name
                FROM AD_Column c
                JOIN AD_Ref_List rl ON rl.AD_Reference_ID = c.AD_Reference_Value_ID AND rl.IsActive = 'Y'
                WHERE c.AD_Table_ID = (SELECT AD_Table_ID FROM AD_Table WHERE TableName = 'M_InOut')
                  AND c.ColumnName = @Column_Name
                ORDER BY rl.Value";
            List<object> list = new List<object>();
            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, new SqlParameter[] { new SqlParameter("@Column_Name", columnName) });
                while (dr != null && dr.Read())
                {
                    list.Add(new { value = Util.GetValueOfString(dr["Value"]), name = Util.GetValueOfString(dr["Name"]) });
                }
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }
            return list;
        }

        private List<object> GetLocators(Ctx ctx, int warehouseId)
        {
            List<object> list = new List<object>();
            if (warehouseId <= 0) { return list; }
            string sql = @"
                SELECT l.M_Locator_ID, l.Value AS Locator_Code,
                       COALESCE(l.LocatorCombination, l.Value) AS Locator_Name
                FROM M_Locator l
                WHERE l.IsActive = 'Y' AND l.M_Warehouse_ID = @Warehouse_ID
                ORDER BY COALESCE(l.PriorityNo, 999999), l.Value";
            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, new SqlParameter[] { new SqlParameter("@Warehouse_ID", warehouseId) });
                while (dr != null && dr.Read())
                {
                    list.Add(new
                    {
                        locatorId = Util.GetValueOfInt(dr["M_Locator_ID"]),
                        locatorCode = Util.GetValueOfString(dr["Locator_Code"]),
                        locatorName = Util.GetValueOfString(dr["Locator_Name"])
                    });
                }
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }
            return list;
        }

        /// <summary>
        /// Lines of the fulfilment still to deliver, with the default locator / on-hand quantity of the warehouse.
        /// VAS163 2026-11-30:
        ///  - Sr 100: requiredQty is in the line UOM (QtyEntered), converted from the product-UOM open quantity with
        ///    the line's QtyEntered / QtyOrdered; toBase converts back (product UOM = entered qty * toBase).
        ///  - Sr 102: onHandQty stays in the product UOM; the pop-up compares it with qty * toBase.
        ///  - Sr 104: open quantity net of not completed delivery orders.
        ///  - Sr 96: readable attribute set instance (attribute: value, lot, serial no, guarantee date).
        ///  - Sr 106: non-item / charge lines only when the tenant allows them (no stock check for them).
        /// </summary>
        private List<object> GetModalLines(Ctx ctx, int orderId, int warehouseId)
        {
            string sql = @"
                WITH stock_by_locator AS (
                    SELECT s.M_Product_ID, l.M_Locator_ID, l.M_Warehouse_ID,
                           l.Value AS Locator_Code,
                           COALESCE(l.LocatorCombination, l.Value) AS Locator_Name,
                           SUM(COALESCE(s.QtyOnHand, 0)) AS On_Hand_Qty
                    FROM M_Locator l
                    LEFT JOIN M_Storage s ON s.M_Locator_ID = l.M_Locator_ID AND s.IsActive = 'Y'
                    WHERE l.IsActive = 'Y' AND l.M_Warehouse_ID = @Warehouse_ID
                    GROUP BY s.M_Product_ID, l.M_Locator_ID, l.M_Warehouse_ID, l.Value, l.LocatorCombination
                ),
                ranked_stock AS (
                    SELECT stock_by_locator.*,
                           ROW_NUMBER() OVER (PARTITION BY M_Product_ID ORDER BY On_Hand_Qty DESC, Locator_Code ASC) AS rn
                    FROM stock_by_locator
                )
                SELECT ol.C_OrderLine_ID, ol.M_Product_ID, ol.C_Charge_ID,
                       COALESCE(lp.Name, ch.Name) AS Product_Name, lp.ProductType,
                       ol.C_UOM_ID, u.Name AS UOM_Name, u.StdPrecision AS UOM_Precision,
                       bu.Name AS Base_UOM_Name, bu.StdPrecision AS Base_UOM_Precision,
                       ol.QtyOrdered, ol.QtyEntered,
                       " + OpenQtySql + @" AS Open_Qty,
                       ol.M_AttributeSetInstance_ID AS Asi_ID, asi.Description AS Asi_Description,
                       asi.Lot AS Asi_Lot, asi.SerNo AS Asi_SerNo, asi.GuaranteeDate AS Asi_Guarantee_Date,
                       rs.M_Locator_ID AS Default_Locator_ID,
                       COALESCE(rs.On_Hand_Qty, 0) AS On_Hand_Qty
                FROM C_OrderLine ol
                INNER JOIN C_Order o ON o.C_Order_ID = ol.C_Order_ID
                LEFT JOIN M_Product lp ON lp.M_Product_ID = ol.M_Product_ID
                LEFT JOIN C_Charge ch ON ch.C_Charge_ID = ol.C_Charge_ID
                LEFT JOIN C_UOM u ON u.C_UOM_ID = ol.C_UOM_ID
                LEFT JOIN C_UOM bu ON bu.C_UOM_ID = lp.C_UOM_ID
                LEFT JOIN M_AttributeSetInstance asi ON asi.M_AttributeSetInstance_ID = ol.M_AttributeSetInstance_ID AND ol.M_AttributeSetInstance_ID > 0
                LEFT JOIN ranked_stock rs ON rs.M_Product_ID = ol.M_Product_ID AND rs.rn = 1" + PendingJoinSql + @"
                WHERE ol.C_Order_ID = @Order_ID
                  AND ol.IsActive = 'Y'
                  AND ol.QtyOrdered > 0
                  AND " + LineTypeFilter(ctx) + @"
                  AND " + OpenQtySql + @" > 0
                  AND " + DateFilter + @"
                ORDER BY ol.Line ASC, ol.C_OrderLine_ID ASC";

            List<Dictionary<string, object>> rows = new List<Dictionary<string, object>>();
            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, new SqlParameter[]
                {
                    new SqlParameter("@Warehouse_ID", warehouseId),
                    new SqlParameter("@Pend_Client", ctx.GetAD_Client_ID()),
                    new SqlParameter("@Order_ID", orderId),
                    new SqlParameter("@Today", DateTime.Now.Date)
                });
                while (dr != null && dr.Read())
                {
                    decimal ordered = Util.GetValueOfDecimal(dr["QtyOrdered"]);
                    decimal entered = Util.GetValueOfDecimal(dr["QtyEntered"]);
                    decimal open = Util.GetValueOfDecimal(dr["Open_Qty"]);
                    decimal onHand = Util.GetValueOfDecimal(dr["On_Hand_Qty"]);
                    int precision = Math.Max(0, Util.GetValueOfInt(dr["UOM_Precision"]));
                    decimal toEntered = (ordered != 0m && entered != 0m) ? entered / ordered : 1m;
                    decimal factor = (decimal)Math.Pow(10, precision);
                    decimal required = decimal.Truncate(open * toEntered * factor) / factor;
                    bool isItem = Util.GetValueOfInt(dr["M_Product_ID"]) > 0 && Util.GetValueOfString(dr["ProductType"]) == "I";
                    string baseUom = Util.GetValueOfString(dr["Base_UOM_Name"]);

                    Dictionary<string, object> line = new Dictionary<string, object>();
                    line["orderLineId"] = Util.GetValueOfInt(dr["C_OrderLine_ID"]);
                    line["productId"] = Util.GetValueOfInt(dr["M_Product_ID"]);
                    line["productName"] = Util.GetValueOfString(dr["Product_Name"]);
                    line["isItem"] = isItem;
                    line["uomName"] = Util.GetValueOfString(dr["UOM_Name"]);
                    line["uomPrecision"] = precision;
                    line["baseUomName"] = string.IsNullOrEmpty(baseUom) ? Util.GetValueOfString(dr["UOM_Name"]) : baseUom;
                    line["baseUomPrecision"] = Math.Max(0, Util.GetValueOfInt(dr["Base_UOM_Precision"]));
                    line["toBase"] = toEntered != 0m ? 1m / toEntered : 1m;
                    line["requiredQty"] = required;
                    line["defaultLocatorId"] = Util.GetValueOfInt(dr["Default_Locator_ID"]);
                    line["onHandQty"] = onHand;
                    line["stockStatus"] = (!isItem || onHand >= open) ? "Available" : "Short";
                    line["asiId"] = dr["Asi_ID"] == DBNull.Value ? 0 : Util.GetValueOfInt(dr["Asi_ID"]);
                    line["asiDescription"] = (Util.GetValueOfString(dr["Asi_Description"]) ?? "").Trim();
                    line["asiLot"] = (Util.GetValueOfString(dr["Asi_Lot"]) ?? "").Trim();
                    line["asiSerNo"] = (Util.GetValueOfString(dr["Asi_SerNo"]) ?? "").Trim();
                    line["asiGuaranteeDate"] = dr["Asi_Guarantee_Date"] == DBNull.Value
                        ? ""
                        : Convert.ToDateTime(dr["Asi_Guarantee_Date"]).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
                    rows.Add(line);
                }
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }

            Dictionary<int, List<object>> attributesByAsi = GetAttributeInstanceValues(ctx, orderId);
            string lotLabel = Msg.Translate(ctx, "Lot");
            string serNoLabel = Msg.Translate(ctx, "SerNo");
            string guaranteeLabel = Msg.Translate(ctx, "GuaranteeDate");
            List<object> list = new List<object>();
            foreach (Dictionary<string, object> line in rows)
            {
                int asiId = (int)line["asiId"];
                List<object> parts = new List<object>();
                if (asiId > 0)
                {
                    if (attributesByAsi.ContainsKey(asiId)) { parts.AddRange(attributesByAsi[asiId]); }
                    string lot = (string)line["asiLot"];
                    string serNo = (string)line["asiSerNo"];
                    string guaranteeDate = (string)line["asiGuaranteeDate"];
                    if (lot.Length > 0) { parts.Add(new { label = lotLabel, value = lot, isDate = false }); }
                    if (serNo.Length > 0) { parts.Add(new { label = serNoLabel, value = serNo, isDate = false }); }
                    if (guaranteeDate.Length > 0) { parts.Add(new { label = guaranteeLabel, value = guaranteeDate, isDate = true }); }
                }
                line["attributeParts"] = parts;
                line.Remove("asiLot");
                line.Remove("asiSerNo");
                line.Remove("asiGuaranteeDate");
                list.Add(line);
            }
            return list;
        }

        /// <summary>
        /// VAS163 2026-11-30: Sr 96 - attribute instance values (attribute name + value) of the attribute set
        /// instances on the lines of one sales order, in the attribute set's sequence.
        /// </summary>
        private Dictionary<int, List<object>> GetAttributeInstanceValues(Ctx ctx, int orderId)
        {
            Dictionary<int, List<object>> result = new Dictionary<int, List<object>>();
            string sql = @"
                SELECT Ai.M_AttributeSetInstance_ID AS Asi_ID,
                       Attr.Name AS Attribute_Name,
                       Ai.Value AS Attribute_Value,
                       Au.SeqNo AS Seq_No
                FROM C_OrderLine Line
                INNER JOIN M_AttributeSetInstance Asi ON (Asi.M_AttributeSetInstance_ID = Line.M_AttributeSetInstance_ID)
                INNER JOIN M_AttributeInstance Ai ON (Ai.M_AttributeSetInstance_ID = Asi.M_AttributeSetInstance_ID AND Ai.IsActive = 'Y')
                INNER JOIN M_Attribute Attr ON (Attr.M_Attribute_ID = Ai.M_Attribute_ID)
                LEFT OUTER JOIN M_AttributeUse Au ON (Au.M_AttributeSet_ID = Asi.M_AttributeSet_ID AND Au.M_Attribute_ID = Ai.M_Attribute_ID)
                WHERE Line.IsActive = 'Y'
                  AND Line.AD_Client_ID = @AD_Client_ID
                  AND Line.C_Order_ID = @Order_ID
                  AND Line.M_AttributeSetInstance_ID > 0
                  AND Ai.Value IS NOT NULL
                ORDER BY Ai.M_AttributeSetInstance_ID, Au.SeqNo, Attr.Name";

            DataSet ds = DB.ExecuteDataset(sql, new SqlParameter[]
            {
                new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                new SqlParameter("@Order_ID", orderId)
            }, null);
            if (ds == null || ds.Tables.Count == 0) { return result; }

            // Several lines can share one instance: keep each attribute once per instance.
            HashSet<string> seen = new HashSet<string>();
            foreach (DataRow row in ds.Tables[0].Rows)
            {
                int asiId = Util.GetValueOfInt(row["Asi_ID"]);
                string name = Util.GetValueOfString(row["Attribute_Name"]);
                string value = (Util.GetValueOfString(row["Attribute_Value"]) ?? "").Trim();
                if (asiId <= 0 || value.Length == 0 || !seen.Add(asiId + "|" + name)) { continue; }
                if (!result.ContainsKey(asiId)) { result[asiId] = new List<object>(); }
                result[asiId].Add(new { label = name, value = value, isDate = false });
            }
            return result;
        }

        /// <summary>
        /// True when the document type is an outbound sales shipment for this tenant: base type
        /// MMS, IsSOTrx = 'Y' and NOT a return. Mirrors the filter used to build the dropdown, so
        /// the server enforces the same rule the screen shows.
        /// </summary>
        private bool IsValidShipmentDocType(Ctx ctx, int docTypeId)
        {
            string sql = @"
                SELECT COUNT(*)
                FROM C_DocType dt
                WHERE dt.C_DocType_ID = @C_DocType_ID
                  AND dt.IsActive = 'Y'
                  AND dt.IsSOTrx = 'Y'
                  AND dt.DocBaseType = 'MMS'
                  AND COALESCE(dt.IsReturnTrx, 'N') = 'N'
                  AND dt.AD_Client_ID IN (0, @AD_Client_ID)";

            return Util.GetValueOfInt(DB.ExecuteScalar(sql, new SqlParameter[]
            {
                new SqlParameter("@C_DocType_ID", docTypeId),
                new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID())
            }, null)) > 0;
        }

        private int GetShipmentDocTypeId(Ctx ctx, int orgId)
        {
            string sql = @"
                SELECT dt.C_DocType_ID
                FROM C_DocType dt
                WHERE dt.IsActive = 'Y' AND dt.IsSOTrx = 'Y' AND dt.DocBaseType = 'MMS'
                  AND COALESCE(dt.IsReturnTrx, 'N') = 'N'
                  AND dt.AD_Client_ID = @AD_Client_ID
                  AND dt.AD_Org_ID IN (0, @AD_Org_ID)
                ORDER BY dt.AD_Org_ID DESC, dt.C_DocType_ID ASC";
            return Util.GetValueOfInt(DB.ExecuteScalar(sql, new SqlParameter[]
            {
                new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                new SqlParameter("@AD_Org_ID", orgId)
            }, null));
        }

        private int GetDefaultLocatorId(int warehouseId, Trx trx)
        {
            if (warehouseId <= 0) { return 0; }
            string sql = @"
                SELECT Locator.M_Locator_ID
                FROM M_Locator Locator
                WHERE Locator.IsActive = 'Y' AND Locator.M_Warehouse_ID = @M_Warehouse_ID
                ORDER BY Locator.IsDefault DESC";
            return Util.GetValueOfInt(DB.ExecuteScalar(sql, new SqlParameter[] { new SqlParameter("@M_Warehouse_ID", warehouseId) }, trx));
        }

        /// <summary>Sets a column only when it exists on the record (schema-guarded).</summary>
        private void SetIfPresent(MInOut inout, string columnName, object value)
        {
            if (inout.Get_ColumnIndex(columnName) >= 0)
            {
                inout.Set_Value(columnName, value);
            }
        }

        /// <summary>VAS163 2026-11-30: Sr 99 - the save error the model layer logged (empty when none).</summary>
        private static string LastError()
        {
            ValueNamePair pp = VLogger.RetrieveError();
            if (pp == null) { return ""; }
            string text = !string.IsNullOrEmpty(pp.GetName()) ? pp.GetName() : pp.GetValue();
            return (text ?? "").Trim();
        }

        /// <summary>Message text of this widget's key, or the English fallback when the key is not in the dictionary.</summary>
        private static string MsgOr(Ctx ctx, string key, string fallback)
        {
            string full = MsgPrefix + key;
            string text = Msg.GetMsg(ctx, full);
            return (string.IsNullOrEmpty(text) || text == full || text == "[" + full + "]") ? fallback : text;
        }

        private string BuildAddress(IDataReader dr)
        {
            List<string> parts = new List<string>();
            string a1 = Util.GetValueOfString(dr["Addr1"]);
            string a2 = Util.GetValueOfString(dr["Addr2"]);
            string city = Util.GetValueOfString(dr["City"]);
            if (!string.IsNullOrEmpty(a1)) { parts.Add(a1.Trim().TrimEnd(',')); }
            if (!string.IsNullOrEmpty(a2)) { parts.Add(a2.Trim().TrimEnd(',')); }
            if (!string.IsNullOrEmpty(city)) { parts.Add(city.Trim()); }
            return string.Join(", ", parts);
        }

        private class DeliveryLineInput
        {
            public int orderLineId { get; set; }
            public int locatorId { get; set; }
            public decimal qty { get; set; }
        }

        /// <summary>Wraps a success payload as a serialized JSON result.</summary>
        private JsonResult Ok(object result)
        {
            return Json(JsonConvert.SerializeObject(result), JsonRequestBehavior.AllowGet);
        }

        /// <summary>Wraps a failure message as a serialized JSON result.</summary>
        private JsonResult Fail(string message)
        {
            return Json(JsonConvert.SerializeObject(new
            {
                success = false,
                error = message,
                message = message
            }), JsonRequestBehavior.AllowGet);
        }
    }
}
