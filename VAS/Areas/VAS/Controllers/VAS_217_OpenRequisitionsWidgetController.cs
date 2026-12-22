using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.Data;
using System.Data.SqlClient;
using System.Globalization;
using System.Web.Mvc;
using VAdvantage.Classes;
using VAdvantage.DataBase;
using VAdvantage.Logging;
using VAdvantage.Model;
using VAdvantage.Utility;
using VIS.Filters;

namespace VIS.Controllers
{
    /// <summary>
    /// Module Name : Open Requisitions Widget (Purchase Order Dashboard)
    /// Widget ID   : VAS_217_OpenRequisitionsWidget
    /// Purpose     : 3x3 Dashboard Widget that displays approved, completed requisitions 
    ///               (M_Requisition, DocStatus='CO') with remaining pending quantities (Qty > QtyOrdered).
    ///               Drives the 3-step conversion flow:
    ///                 Step 1: Select one requisition from the grid.
    ///                 Step 2: Select pending lines from that requisition and enforce a single vendor.
    ///                 Step 3: Collect PO header details (Page 1) and line parameters (Page 2),
    ///                         then transactionally create the Purchase Order (C_Order, C_OrderLine)
    ///                         linked back to source M_RequisitionLine records.
    /// Chronological development:
    ///   Builder Agent 15   2026-08-17 Created
    ///   Claude             2026-10-16 Quantities are shown, defaulted and ordered in the requisition line's SELECTED
    ///                      unit (C_UOM_ID, e.g. millilitre) instead of the product's base unit (litre): the line
    ///                      figures are Qty / QtyOrdered (base) divided by the unit's base-per-selected rate, and the
    ///                      order quantity typed in the selected unit is converted back to base for QtyOrdered and for
    ///                      the requisition line's QtyOrdered.
    /// </summary>
    public class VAS_217_OpenRequisitionsWidgetController : Controller
    {
        private static readonly VLogger Log = VLogger.GetVLogger(typeof(VAS_217_OpenRequisitionsWidgetController).FullName);

        /// <summary>
        /// Resolves the Purchase Order window ID (VAS_PurchaseOrder or Purchase Order) for record navigation.
        /// </summary>
        /// <returns>JSON { windowId }</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetPurchaseOrderWindowId()
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;
            try
            {
                int windowId = GetWindowIdByName(ctx, "VAS_PurchaseOrder");
                if (windowId <= 0)
                {
                    windowId = GetWindowIdByName(ctx, "Purchase Order");
                }
                return Ok(new { windowId = windowId });
            }
            catch (Exception ex)
            {
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.GetPurchaseOrderWindowId", ex);
                return Fail(ex.Message);
            }
        }

        /// <summary>
        /// Reads all completed purchase requisitions (DocStatus='CO') that have remaining pending quantity.
        /// ANSI-compliant portable SQL query mapping to M_Requisition, M_RequisitionLine and M_PriceList.
        /// </summary>
        /// <returns>JSON { rows[], summary: { totalRequisitions, readyToPO, partlyOrdered, totalPendingQty, totalPendingLines } }</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetOpenRequisitions()
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;
            int clientId = ctx.GetAD_Client_ID();

            string rawSql = @"
                SELECT
                    r.M_Requisition_ID AS requisition_id,
                    r.DocumentNo AS requisition_number,
                    r.DateRequired AS needed_by,
                    r.DocStatus AS requisition_doc_status,
                    r.AD_Org_ID AS organization_id,
                    r.M_Warehouse_ID AS warehouse_id,
                    r.M_PriceList_ID AS price_list_id,
                    r.C_BPartner_ID AS header_vendor_id,
                    r.C_IncoTerm_ID AS incoterm_id,
                    pl.C_Currency_ID AS currency_id,
                    COUNT(rl.M_RequisitionLine_ID) AS line_count,
                    SUM(COALESCE(rl.Qty, 0)) AS requisition_qty,
                    SUM(COALESCE(rl.QtyOrdered, 0)) AS already_ordered_qty,
                    SUM(
                        CASE
                            WHEN COALESCE(rl.Qty, 0) > COALESCE(rl.QtyOrdered, 0)
                            THEN COALESCE(rl.Qty, 0) - COALESCE(rl.QtyOrdered, 0)
                            ELSE 0
                        END
                    ) AS pending_qty,
                    SUM(
                        CASE
                            WHEN COALESCE(rl.Qty, 0) > COALESCE(rl.QtyOrdered, 0)
                            THEN 1 ELSE 0
                        END
                    ) AS pending_line_count
                FROM M_Requisition r
                INNER JOIN M_RequisitionLine rl
                    ON rl.M_Requisition_ID = r.M_Requisition_ID
                   AND rl.IsActive = 'Y'
                LEFT JOIN M_PriceList pl
                    ON pl.M_PriceList_ID = r.M_PriceList_ID
                WHERE r.AD_Client_ID = @AD_Client_ID
                  AND r.IsActive = 'Y'
                  AND r.DocStatus = 'CO'
                  AND r.M_Requisition_ID IN (@P_REQ_ACCESS@)
                GROUP BY
                    r.M_Requisition_ID,
                    r.DocumentNo,
                    r.DateRequired,
                    r.DocStatus,
                    r.AD_Org_ID,
                    r.M_Warehouse_ID,
                    r.M_PriceList_ID,
                    r.C_BPartner_ID,
                    r.C_IncoTerm_ID,
                    pl.C_Currency_ID
                HAVING SUM(
                    CASE
                        WHEN COALESCE(rl.Qty, 0) > COALESCE(rl.QtyOrdered, 0)
                        THEN COALESCE(rl.Qty, 0) - COALESCE(rl.QtyOrdered, 0)
                        ELSE 0
                    END
                ) > 0
                ORDER BY r.DateRequired, r.DocumentNo";

            // MRole.AddAccessSQL cannot parse this statement (GROUP BY / HAVING / JOIN..ON):
            // AccessSqlParser mis-locates the insertion point and appends the access predicates
            // after GROUP BY / HAVING / ORDER BY, producing ORA-00979 / ORA-00933. Apply the same
            // role access through a simple, parseable sub-query on M_Requisition instead.
            string reqAccessSql = MRole.GetDefault(ctx).AddAccessSQL(
                "SELECT accessReq.M_Requisition_ID FROM M_Requisition accessReq WHERE accessReq.AD_Client_ID = " + ctx.GetAD_Client_ID(),
                "accessReq",
                MRole.SQL_FULLYQUALIFIED,
                MRole.SQL_RO
            );
            string sql = rawSql.Replace("@P_REQ_ACCESS@", reqAccessSql);

            List<SqlParameter> parameters = new List<SqlParameter>
            {
                new SqlParameter("@AD_Client_ID", clientId)
            };

            List<object> rows = new List<object>();
            int totalRequisitions = 0;
            int readyToPOCount = 0;
            int partlyOrderedCount = 0;
            decimal totalPendingQty = 0;
            int totalPendingLines = 0;

            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, parameters.ToArray());
                while (dr != null && dr.Read())
                {
                    int reqId = Util.GetValueOfInt(dr["requisition_id"]);
                    string reqNo = Util.GetValueOfString(dr["requisition_number"]);
                    DateTime? needDate = Util.GetValueOfDateTime(dr["needed_by"]);
                    int lineCount = Util.GetValueOfInt(dr["line_count"]);
                    decimal reqQty = Util.GetValueOfDecimal(dr["requisition_qty"]);
                    decimal alreadyOrderedQty = Util.GetValueOfDecimal(dr["already_ordered_qty"]);
                    decimal pendingQty = Util.GetValueOfDecimal(dr["pending_qty"]);
                    int pendingLineCount = Util.GetValueOfInt(dr["pending_line_count"]);
                    int orgId = Util.GetValueOfInt(dr["organization_id"]);
                    int warehouseId = Util.GetValueOfInt(dr["warehouse_id"]);
                    int priceListId = Util.GetValueOfInt(dr["price_list_id"]);
                    int headerVendorId = Util.GetValueOfInt(dr["header_vendor_id"]);
                    int incotermId = Util.GetValueOfInt(dr["incoterm_id"]);
                    int currencyId = Util.GetValueOfInt(dr["currency_id"]);

                    string derivedStatus = alreadyOrderedQty > 0 ? "Partly ordered" : "Ready to PO";
                    string statusChip = alreadyOrderedQty > 0 ? "chip-warn" : "chip-ok";

                    totalRequisitions++;
                    if (alreadyOrderedQty > 0)
                    {
                        partlyOrderedCount++;
                    }
                    else
                    {
                        readyToPOCount++;
                    }
                    totalPendingQty += pendingQty;
                    totalPendingLines += pendingLineCount;

                    rows.Add(new
                    {
                        requisitionId = reqId,
                        requisitionNumber = reqNo,
                        neededBy = needDate.HasValue ? needDate.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "",
                        neededByShort = needDate.HasValue ? needDate.Value.ToString("dd MMM", CultureInfo.InvariantCulture) : "",
                        neededByDisplay = needDate.HasValue ? needDate.Value.ToString("dd MMM yyyy", CultureInfo.InvariantCulture) : "",
                        lineCount = lineCount,
                        pendingLineCount = pendingLineCount,
                        requisitionQty = reqQty,
                        alreadyOrderedQty = alreadyOrderedQty,
                        pendingQty = pendingQty,
                        status = derivedStatus,
                        statusChip = statusChip,
                        organizationId = orgId,
                        warehouseId = warehouseId,
                        priceListId = priceListId,
                        headerVendorId = headerVendorId,
                        incotermId = incotermId,
                        currencyId = currencyId
                    });
                }

                return Ok(new
                {
                    rows = rows,
                    summary = new
                    {
                        totalRequisitions = totalRequisitions,
                        readyToPO = readyToPOCount,
                        partlyOrdered = partlyOrderedCount,
                        totalPendingQty = totalPendingQty,
                        totalPendingLines = totalPendingLines
                    }
                });
            }
            catch (Exception ex)
            {
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.GetOpenRequisitions", ex);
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
        /// How many BASE units one unit of the line's SELECTED unit is (0.001 for a millilitre of a product held
        /// in litres). The product's own UOM conversion is the definition of the rate (it is what
        /// MRequisitionLine.BeforeSave converts QtyEntered to Qty with); the line's own Qty / QtyEntered is the
        /// fallback for a unit with no conversion; 1 when nothing can be read, or the line is in the base unit.
        /// </summary>
        private static decimal ResolveUomRatio(Ctx ctx, int productId, int uomId, int productUomId, decimal baseQty, decimal enteredQty)
        {
            if (productId <= 0 || uomId <= 0) { return 1m; }
            if (productUomId > 0 && productUomId == uomId) { return 1m; }

            try
            {
                decimal? rate = MUOMConversion.GetProductRateFrom(ctx, productId, uomId);
                if (rate.HasValue && rate.Value > 0m) { return rate.Value; }
            }
            catch (Exception ex)
            {
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.ResolveUomRatio", ex);
            }

            if (baseQty > 0m && enteredQty > 0m) { return baseQty / enteredQty; }
            return 1m;
        }

        /// <summary>A base-unit quantity restated in the line's selected unit.</summary>
        private static decimal ToSelectedUom(decimal baseQty, decimal uomRatio)
        {
            if (uomRatio <= 0m || uomRatio == 1m) { return baseQty; }
            return Math.Round(baseQty / uomRatio, 6, MidpointRounding.AwayFromZero);
        }

        /// <summary>
        /// Returns active pending lines of a specific requisition (M_RequisitionLine),
        /// alongside preferred vendor lookups from M_Product_PO.
        /// </summary>
        /// <param name="requisitionId">M_Requisition_ID</param>
        /// <returns>JSON { lines[] }</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetRequisitionLines(int requisitionId = 0)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;
            if (requisitionId <= 0)
            {
                return Fail(Msg.GetMsg(ctx, "VAS_RequisitionRequired") ?? "Requisition ID is required.");
            }

            // M_RequisitionLine.C_BPartner_ID is not present on every database (absent on DB 1 and DB 2);
            // selecting it unconditionally raised ORA-00904 and no line could ever be picked.
            // The vendor defaults ONLY from the line's own business partner, and only when that partner is
            // actually a vendor. The requisition header's business partner is the requestor, not a vendor,
            // so it is no longer used as a fallback - a line with no vendor is left blank for the user to pick.
            string lineVendorExpr = HasColumn("M_RequisitionLine", "C_BPartner_ID")
                ? "rl.C_BPartner_ID"
                : "NULL";

            // The line's partner is often the requestor's own business partner (an employee partner can
            // also be flagged as vendor); the requestor is never defaulted as the vendor - the line is left
            // with "Select vendor" for the user to choose.
            // Resolved up front (plain ids) so the outer join carries no sub-query.
            string requestorExclusion = "";
            List<int> requestorBpIds = new List<int>();
            try
            {
                List<string> requestorCols = new List<string>();
                if (HasColumn("M_Requisition", "C_BPartner_ID"))
                {
                    requestorCols.Add("COALESCE(r.C_BPartner_ID, 0) AS HeaderBPartner");
                }
                if (HasColumn("M_Requisition", "AD_User_ID"))
                {
                    requestorCols.Add("COALESCE(ru.C_BPartner_ID, 0) AS RequestorBPartner");
                }
                if (requestorCols.Count > 0)
                {
                    string requestorSql = "SELECT " + string.Join(", ", requestorCols) + @"
                        FROM M_Requisition r"
                        + (HasColumn("M_Requisition", "AD_User_ID") ? " LEFT JOIN AD_User ru ON ru.AD_User_ID = r.AD_User_ID" : "") + @"
                        WHERE r.M_Requisition_ID = @M_Requisition_ID";
                    DataSet reqDs = DB.ExecuteDataset(requestorSql, new SqlParameter[] { new SqlParameter("@M_Requisition_ID", requisitionId) }, null);
                    if (reqDs != null && reqDs.Tables.Count > 0 && reqDs.Tables[0].Rows.Count > 0)
                    {
                        foreach (DataColumn col in reqDs.Tables[0].Columns)
                        {
                            int requestorBpId = Util.GetValueOfInt(reqDs.Tables[0].Rows[0][col]);
                            if (requestorBpId > 0)
                            {
                                requestorBpIds.Add(requestorBpId);
                                requestorExclusion += " AND bp.C_BPartner_ID <> " + requestorBpId;
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.GetRequisitionLines (requestor)", ex);
            }

            // QtyEntered is the quantity in the line's selected unit; not every database carries the column.
            string enteredQtyExpr = HasColumn("M_RequisitionLine", "QtyEntered")
                ? "COALESCE(rl.QtyEntered, 0)"
                : "0";

            string rawSql = @"
                SELECT
                    rl.M_RequisitionLine_ID AS requisition_line_id,
                    rl.M_Requisition_ID AS requisition_id,
                    rl.Line AS line_no,
                    rl.M_Product_ID AS product_id,
                    rl.C_Charge_ID AS charge_id,
                    COALESCE(p.Name, ch.Name, rl.Description, N'') AS product_name,
                    COALESCE(p.Value, N'') AS product_code,
                    rl.M_AttributeSetInstance_ID AS attribute_set_instance_id,
                    CASE WHEN COALESCE(rl.M_AttributeSetInstance_ID, 0) > 0
                             THEN COALESCE(asi.Description, N'')
                             ELSE N'' END AS attribute_description,
                    COALESCE(rl.C_UOM_ID, p.C_UOM_ID, 0) AS uom_id,
                    COALESCE(u.Name, u.UOMSymbol, N'') AS uom_name,
                    COALESCE(p.C_UOM_ID, 0) AS product_uom_id,
                    " + enteredQtyExpr + @" AS entered_qty,
                    COALESCE(rl.Qty, 0) AS requested_qty,
                    COALESCE(rl.QtyOrdered, 0) AS already_ordered_qty,
                    CASE
                        WHEN COALESCE(rl.Qty, 0) > COALESCE(rl.QtyOrdered, 0)
                        THEN COALESCE(rl.Qty, 0) - COALESCE(rl.QtyOrdered, 0)
                        ELSE 0
                    END AS pending_qty,
                    COALESCE(rl.PriceActual, 0) AS requisition_rate,
                    COALESCE(rl.Description, N'') AS description,
                    COALESCE(rl.PrintDescription, N'') AS print_description,
                    COALESCE(bp.C_BPartner_ID, 0) AS line_vendor_id,
                    COALESCE(bp.Name, N'') AS line_vendor_name
                FROM M_RequisitionLine rl
                INNER JOIN M_Requisition r
                    ON r.M_Requisition_ID = rl.M_Requisition_ID
                LEFT JOIN M_Product p
                    ON p.M_Product_ID = rl.M_Product_ID
                LEFT JOIN C_Charge ch
                    ON ch.C_Charge_ID = rl.C_Charge_ID
                LEFT JOIN M_AttributeSetInstance asi
                    ON asi.M_AttributeSetInstance_ID = rl.M_AttributeSetInstance_ID
                LEFT JOIN C_UOM u
                    ON u.C_UOM_ID = COALESCE(rl.C_UOM_ID, p.C_UOM_ID)
                LEFT JOIN C_BPartner bp
                    ON bp.C_BPartner_ID = " + lineVendorExpr + @"
                   AND bp.IsVendor = 'Y'
                   AND bp.IsActive = 'Y'" + requestorExclusion + @"
                WHERE rl.M_Requisition_ID = @M_Requisition_ID
                  AND rl.IsActive = 'Y'
                  AND r.IsActive = 'Y'
                  AND r.DocStatus = 'CO'
                  AND r.M_Requisition_ID IN (@P_REQ_ACCESS@)
                  AND COALESCE(rl.Qty, 0) > COALESCE(rl.QtyOrdered, 0)
                ORDER BY rl.Line ASC";

            // MRole.AddAccessSQL cannot parse this statement (GROUP BY / HAVING / JOIN..ON):
            // AccessSqlParser mis-locates the insertion point and appends the access predicates
            // after GROUP BY / HAVING / ORDER BY, producing ORA-00979 / ORA-00933. Apply the same
            // role access through a simple, parseable sub-query on M_Requisition instead.
            string reqAccessSql = MRole.GetDefault(ctx).AddAccessSQL(
                "SELECT accessReq.M_Requisition_ID FROM M_Requisition accessReq WHERE accessReq.AD_Client_ID = " + ctx.GetAD_Client_ID(),
                "accessReq",
                MRole.SQL_FULLYQUALIFIED,
                MRole.SQL_RO
            );
            string sql = rawSql.Replace("@P_REQ_ACCESS@", reqAccessSql);

            List<SqlParameter> parameters = new List<SqlParameter>
            {
                new SqlParameter("@M_Requisition_ID", requisitionId)
            };

            List<RequisitionLineDto> lineList = new List<RequisitionLineDto>();
            List<int> productIds = new List<int>();

            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, parameters.ToArray());
                while (dr != null && dr.Read())
                {
                    int pId = Util.GetValueOfInt(dr["product_id"]);
                    if (pId > 0 && !productIds.Contains(pId))
                    {
                        productIds.Add(pId);
                    }

                    lineList.Add(new RequisitionLineDto
                    {
                        requisitionLineId = Util.GetValueOfInt(dr["requisition_line_id"]),
                        requisitionId = Util.GetValueOfInt(dr["requisition_id"]),
                        lineNo = Util.GetValueOfInt(dr["line_no"]),
                        productId = pId,
                        chargeId = Util.GetValueOfInt(dr["charge_id"]),
                        productName = Util.GetValueOfString(dr["product_name"]),
                        productCode = Util.GetValueOfString(dr["product_code"]),
                        attributeSetInstanceId = Util.GetValueOfInt(dr["attribute_set_instance_id"]),
                        attributeDescription = Util.GetValueOfString(dr["attribute_description"]),
                        uomId = Util.GetValueOfInt(dr["uom_id"]),
                        uomName = Util.GetValueOfString(dr["uom_name"]),
                        productUomId = Util.GetValueOfInt(dr["product_uom_id"]),
                        enteredQty = Util.GetValueOfDecimal(dr["entered_qty"]),
                        requestedQty = Util.GetValueOfDecimal(dr["requested_qty"]),
                        alreadyOrderedQty = Util.GetValueOfDecimal(dr["already_ordered_qty"]),
                        pendingQty = Util.GetValueOfDecimal(dr["pending_qty"]),
                        requisitionRate = Util.GetValueOfDecimal(dr["requisition_rate"]),
                        description = Util.GetValueOfString(dr["description"]),
                        printDescription = Util.GetValueOfString(dr["print_description"]),
                        lineVendorId = Util.GetValueOfInt(dr["line_vendor_id"]),
                        lineVendorName = Util.GetValueOfString(dr["line_vendor_name"])
                    });
                }
            }
            catch (Exception ex)
            {
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.GetRequisitionLines", ex);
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

            // Lookup preferred vendors from M_Product_PO for all product IDs
            Dictionary<int, ProductPoVendorDto> preferredVendors = GetProductPreferredVendors(ctx, productIds);

            List<object> lines = new List<object>();
            foreach (RequisitionLineDto l in lineList)
            {
                int effectiveVendorId = l.lineVendorId;
                string effectiveVendorName = l.lineVendorName;
                decimal effectiveRate = l.requisitionRate;

                if (preferredVendors.ContainsKey(l.productId))
                {
                    ProductPoVendorDto poVendor = preferredVendors[l.productId];
                    if (effectiveVendorId <= 0 && !requestorBpIds.Contains(poVendor.vendorId))
                    {
                        effectiveVendorId = poVendor.vendorId;
                        effectiveVendorName = poVendor.vendorName;
                    }
                    if (effectiveRate <= 0 && poVendor.vendorPrice > 0)
                    {
                        effectiveRate = poVendor.vendorPrice;
                    }
                }

                // The row is stated in the line's SELECTED unit (uomName), not the product's base unit that
                // Qty / QtyOrdered are stored in: 5 litre of a product requested in millilitre reads 5000.
                decimal uomRatio = ResolveUomRatio(ctx, l.productId, l.uomId, l.productUomId, l.requestedQty, l.enteredQty);
                decimal requestedSel = ToSelectedUom(l.requestedQty, uomRatio);
                decimal orderedSel = ToSelectedUom(l.alreadyOrderedQty, uomRatio);
                decimal pendingSel = ToSelectedUom(l.pendingQty, uomRatio);

                lines.Add(new
                {
                    requisitionLineId = l.requisitionLineId,
                    requisitionId = l.requisitionId,
                    lineNo = l.lineNo,
                    productId = l.productId,
                    chargeId = l.chargeId,
                    productName = l.productName,
                    productCode = l.productCode,
                    attributeSetInstanceId = l.attributeSetInstanceId,
                    attributeDescription = l.attributeDescription,
                    uomId = l.uomId,
                    uomName = l.uomName,
                    requestedQty = requestedSel,
                    alreadyOrderedQty = orderedSel,
                    pendingQty = pendingSel,
                    orderQty = pendingSel,
                    requisitionRate = l.requisitionRate,
                    rate = effectiveRate,
                    amount = pendingSel * effectiveRate,
                    description = l.description,
                    printDescription = l.printDescription,
                    vendorId = effectiveVendorId,
                    vendorName = effectiveVendorName
                });
            }

            return Ok(new { lines = lines });
        }

        /// <summary>
        /// Returns lookup references required for the PO creation form (vendors, warehouses, payment terms, doc types, taxes, currencies, incoterms, etc.).
        /// </summary>
        /// <param name="requisitionId">Selected M_Requisition_ID</param>
        /// <param name="vendorId">Selected C_BPartner_ID</param>
        /// <returns>JSON lookups object</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetFormLookups(int requisitionId = 0, int vendorId = 0)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;
            int clientId = ctx.GetAD_Client_ID();

            try
            {
                // 1. Vendors (active purchase vendors)
                List<object> vendors = new List<object>();
                string vendorSql = @"
                    SELECT C_BPartner_ID AS id, Name AS name, Value AS code
                    FROM C_BPartner
                    WHERE IsActive='Y' AND IsVendor='Y' AND AD_Client_ID=@AD_Client_ID
                    ORDER BY Name ASC";
                using (IDataReader dr = DB.ExecuteReader(vendorSql, new SqlParameter[] { new SqlParameter("@AD_Client_ID", clientId) }))
                {
                    while (dr != null && dr.Read())
                    {
                        vendors.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            name = Util.GetValueOfString(dr["name"]),
                            code = Util.GetValueOfString(dr["code"])
                        });
                    }
                }

                // 2. Vendor Locations (addresses for selected vendor)
                List<object> vendorLocations = new List<object>();
                if (vendorId > 0)
                {
                    string locSql = @"
                        SELECT C_BPartner_Location_ID AS id, Name AS name
                        FROM C_BPartner_Location
                        WHERE IsActive='Y' AND C_BPartner_ID=@C_BPartner_ID
                        ORDER BY Name ASC";
                    using (IDataReader dr = DB.ExecuteReader(locSql, new SqlParameter[] { new SqlParameter("@C_BPartner_ID", vendorId) }))
                    {
                        while (dr != null && dr.Read())
                        {
                            vendorLocations.Add(new
                            {
                                id = Util.GetValueOfInt(dr["id"]),
                                name = Util.GetValueOfString(dr["name"])
                            });
                        }
                    }
                }

                // 3. Vendor Contacts (AD_User for selected vendor)
                List<object> vendorContacts = new List<object>();
                if (vendorId > 0)
                {
                    string conSql = @"
                        SELECT AD_User_ID AS id, Name AS name, Phone AS phone
                        FROM AD_User
                        WHERE IsActive='Y' AND C_BPartner_ID=@C_BPartner_ID
                        ORDER BY Name ASC";
                    using (IDataReader dr = DB.ExecuteReader(conSql, new SqlParameter[] { new SqlParameter("@C_BPartner_ID", vendorId) }))
                    {
                        while (dr != null && dr.Read())
                        {
                            vendorContacts.Add(new
                            {
                                id = Util.GetValueOfInt(dr["id"]),
                                name = Util.GetValueOfString(dr["name"]),
                                phone = Util.GetValueOfString(dr["phone"])
                            });
                        }
                    }
                }

                // 4. Warehouses
                List<object> warehouses = new List<object>();
                string whSql = @"
                    SELECT M_Warehouse_ID AS id, Name AS name, Value AS code
                    FROM M_Warehouse
                    WHERE IsActive='Y' AND AD_Client_ID=@AD_Client_ID
                    ORDER BY Name ASC";
                using (IDataReader dr = DB.ExecuteReader(whSql, new SqlParameter[] { new SqlParameter("@AD_Client_ID", clientId) }))
                {
                    while (dr != null && dr.Read())
                    {
                        warehouses.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            name = Util.GetValueOfString(dr["name"]),
                            code = Util.GetValueOfString(dr["code"])
                        });
                    }
                }

                // 5. Payment Terms
                List<object> paymentTerms = new List<object>();
                string termSql = @"
                    SELECT C_PaymentTerm_ID AS id, Name AS name
                    FROM C_PaymentTerm
                    WHERE IsActive='Y' AND AD_Client_ID IN (0, @AD_Client_ID)
                    ORDER BY Name ASC";
                using (IDataReader dr = DB.ExecuteReader(termSql, new SqlParameter[] { new SqlParameter("@AD_Client_ID", clientId) }))
                {
                    while (dr != null && dr.Read())
                    {
                        paymentTerms.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            name = Util.GetValueOfString(dr["name"])
                        });
                    }
                }

                // 6. Target Document Types - the same list the Purchase Order window offers in C_DocTypeTarget_ID
                //    (validation rule "C_DocType PO or SO" for a purchase, non-return, non-blanket order in the requisition's org)
                int reqOrgId = GetRequisitionOrgId(ctx, requisitionId);
                List<object> docTypes = new List<object>();
                string docTypeSql = @"
                    SELECT C_DocType_ID AS id, Name AS name
                    FROM C_DocType
                    WHERE " + PurchaseDocTypeWhere + @"
                    ORDER BY IsDefault DESC, Name ASC";
                using (IDataReader dr = DB.ExecuteReader(docTypeSql, new SqlParameter[]
                {
                    new SqlParameter("@AD_Client_ID", clientId),
                    new SqlParameter("@AD_Org_ID", reqOrgId)
                }))
                {
                    while (dr != null && dr.Read())
                    {
                        docTypes.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            name = Util.GetValueOfString(dr["name"])
                        });
                    }
                }

                // 7. Taxes
                List<object> taxes = new List<object>();
                string taxSql = @"
                    SELECT C_Tax_ID AS id, Name AS name, Rate AS rate
                    FROM C_Tax
                    WHERE IsActive='Y' AND AD_Client_ID IN (0, @AD_Client_ID)
                      AND IsSurcharge='N'
                      AND COALESCE(Parent_Tax_ID, 0)=0
                      AND AD_Org_ID IN (0, @AD_Org_ID)
                    ORDER BY Name ASC";
                using (IDataReader dr = DB.ExecuteReader(taxSql, new SqlParameter[]
                {
                    new SqlParameter("@AD_Client_ID", clientId),
                    new SqlParameter("@AD_Org_ID", reqOrgId)
                }))
                {
                    while (dr != null && dr.Read())
                    {
                        taxes.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            name = Util.GetValueOfString(dr["name"]),
                            rate = Util.GetValueOfDecimal(dr["rate"])
                        });
                    }
                }

                // 8. Price Lists (Purchase Price Lists, IsSOPriceList = 'N')
                List<object> priceLists = new List<object>();
                string plSql = @"
                    SELECT M_PriceList_ID AS id, Name AS name, C_Currency_ID AS currency_id
                    FROM M_PriceList
                    WHERE IsActive='Y' AND IsSOPriceList='N' AND AD_Client_ID=@AD_Client_ID
                    ORDER BY Name ASC";
                using (IDataReader dr = DB.ExecuteReader(plSql, new SqlParameter[] { new SqlParameter("@AD_Client_ID", clientId) }))
                {
                    while (dr != null && dr.Read())
                    {
                        priceLists.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            name = Util.GetValueOfString(dr["name"]),
                            currencyId = Util.GetValueOfInt(dr["currency_id"])
                        });
                    }
                }

                // 9. Currencies
                List<object> currencies = new List<object>();
                string curSql = @"
                    SELECT C_Currency_ID AS id, ISO_Code AS code, CurSymbol AS symbol, StdPrecision AS std_precision
                    FROM C_Currency
                    WHERE IsActive='Y'
                    ORDER BY ISO_Code ASC";
                using (IDataReader dr = DB.ExecuteReader(curSql, null))
                {
                    while (dr != null && dr.Read())
                    {
                        currencies.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            code = Util.GetValueOfString(dr["code"]),
                            symbol = Util.GetValueOfString(dr["symbol"]),
                            // VAS163 2026-11-12: currency precision for the client-side amount format.
                            precision = dr["std_precision"] == DBNull.Value ? 2 : Util.GetValueOfInt(dr["std_precision"])
                        });
                    }
                }

                // 10. Currency Rate Types (Conversion Types) - the default type (Spot) is listed first and flagged
                List<object> conversionTypes = new List<object>();
                string convSql = @"
                    SELECT C_ConversionType_ID AS id, Name AS name, IsDefault AS is_default
                    FROM C_ConversionType
                    WHERE IsActive='Y' AND AD_Client_ID IN (0, @AD_Client_ID)
                    ORDER BY IsDefault DESC, Name ASC";
                using (IDataReader dr = DB.ExecuteReader(convSql, new SqlParameter[] { new SqlParameter("@AD_Client_ID", clientId) }))
                {
                    while (dr != null && dr.Read())
                    {
                        conversionTypes.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            name = Util.GetValueOfString(dr["name"]),
                            isDefault = Util.GetValueOfString(dr["is_default"]) == "Y"
                        });
                    }
                }

                // 11. Incoterms
                List<object> incoterms = new List<object>();
                string incoSql = @"
                    SELECT C_IncoTerm_ID AS id, Name AS name
                    FROM C_IncoTerm
                    WHERE IsActive='Y' AND AD_Client_ID IN (0, @AD_Client_ID)
                    ORDER BY Name ASC";
                using (IDataReader dr = DB.ExecuteReader(incoSql, new SqlParameter[] { new SqlParameter("@AD_Client_ID", clientId) }))
                {
                    while (dr != null && dr.Read())
                    {
                        incoterms.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            name = Util.GetValueOfString(dr["name"])
                        });
                    }
                }

                // 12. Payment Methods - the options of the Purchase Order window's Payment Method field:
                //     VA009_PaymentMethod_ID when the payment module is installed, else the C_Order.PaymentMethod list
                List<object> paymentMethods = new List<object>();
                bool useVA009PaymentMethod = HasColumn("C_Order", "VA009_PaymentMethod_ID");
                string payMethSql;
                SqlParameter[] payMethParams;
                if (useVA009PaymentMethod)
                {
                    payMethSql = @"
                        SELECT VA009_PaymentMethod_ID AS id, VA009_Name AS name
                        FROM VA009_PaymentMethod
                        WHERE IsActive='Y' AND AD_Client_ID=@AD_Client_ID AND AD_Org_ID IN (0, @AD_Org_ID)
                        ORDER BY VA009_Name ASC";
                    payMethParams = new SqlParameter[]
                    {
                        new SqlParameter("@AD_Client_ID", clientId),
                        new SqlParameter("@AD_Org_ID", reqOrgId)
                    };
                }
                else
                {
                    payMethSql = @"
                        SELECT Value AS id, Name AS name
                        FROM AD_Ref_List
                        WHERE AD_Reference_ID = 195 AND IsActive='Y'
                        ORDER BY Name ASC";
                    payMethParams = null;
                }
                using (IDataReader dr = DB.ExecuteReader(payMethSql, payMethParams))
                {
                    while (dr != null && dr.Read())
                    {
                        paymentMethods.Add(new
                        {
                            id = Util.GetValueOfString(dr["id"]),
                            name = Util.GetValueOfString(dr["name"])
                        });
                    }
                }

                // 13. Priorities - the C_Order.PriorityRule reference list (translated) and its column default (Medium)
                string defaultPriority;
                List<object> priorities = GetOrderColumnListOptions(ctx, "PriorityRule", null, out defaultPriority);

                // 14. PO stage - Drafted or Completed from the C_Order.DocStatus list (translated); column default Drafted
                string defaultDocStatus;
                List<object> docStatuses = GetOrderColumnListOptions(ctx, "DocStatus",
                    new string[] { MOrder.DOCSTATUS_Drafted, MOrder.DOCSTATUS_Completed }, out defaultDocStatus);

                return Ok(new
                {
                    vendors = vendors,
                    vendorLocations = vendorLocations,
                    vendorContacts = vendorContacts,
                    warehouses = warehouses,
                    paymentTerms = paymentTerms,
                    docTypes = docTypes,
                    taxes = taxes,
                    priceLists = priceLists,
                    currencies = currencies,
                    conversionTypes = conversionTypes,
                    incoterms = incoterms,
                    paymentMethods = paymentMethods,
                    paymentMethodField = useVA009PaymentMethod ? "VA009_PaymentMethod_ID" : "PaymentMethod",
                    priorities = priorities,
                    defaultPriority = defaultPriority,
                    docStatuses = docStatuses,
                    defaultDocStatus = string.IsNullOrEmpty(defaultDocStatus) ? MOrder.DOCSTATUS_Drafted : defaultDocStatus
                });
            }
            catch (Exception ex)
            {
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.GetFormLookups", ex);
                return Fail(ex.Message);
            }
        }

        /// <summary>
        /// Retrieves vendor locations and contacts for a chosen vendor (used when vendor is toggled/changed).
        /// </summary>
        /// <param name="vendorId">C_BPartner_ID</param>
        /// <returns>JSON { locations[], contacts[] }</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetVendorLocationsAndContacts(int vendorId = 0)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            if (vendorId <= 0)
            {
                return Ok(new { locations = new List<object>(), contacts = new List<object>() });
            }

            try
            {
                List<object> locations = new List<object>();
                string locSql = @"
                    SELECT C_BPartner_Location_ID AS id, Name AS name
                    FROM C_BPartner_Location
                    WHERE IsActive='Y' AND C_BPartner_ID=@C_BPartner_ID
                    ORDER BY Name ASC";
                using (IDataReader dr = DB.ExecuteReader(locSql, new SqlParameter[] { new SqlParameter("@C_BPartner_ID", vendorId) }))
                {
                    while (dr != null && dr.Read())
                    {
                        locations.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            name = Util.GetValueOfString(dr["name"])
                        });
                    }
                }

                List<object> contacts = new List<object>();
                string conSql = @"
                    SELECT AD_User_ID AS id, Name AS name, Phone AS phone
                    FROM AD_User
                    WHERE IsActive='Y' AND C_BPartner_ID=@C_BPartner_ID
                    ORDER BY Name ASC";
                using (IDataReader dr = DB.ExecuteReader(conSql, new SqlParameter[] { new SqlParameter("@C_BPartner_ID", vendorId) }))
                {
                    while (dr != null && dr.Read())
                    {
                        contacts.Add(new
                        {
                            id = Util.GetValueOfInt(dr["id"]),
                            name = Util.GetValueOfString(dr["name"]),
                            phone = Util.GetValueOfString(dr["phone"])
                        });
                    }
                }

                // Payment method configured on the vendor (purchase side first) - preselected in the PO form
                string defaultPaymentMethodId = "";
                if (HasColumn("C_Order", "VA009_PaymentMethod_ID"))
                {
                    List<string> vendorPaymentMethodColumns = new List<string>();
                    if (HasColumn("C_BPartner", "VA009_PO_PaymentMethod_ID"))
                    {
                        vendorPaymentMethodColumns.Add("VA009_PO_PaymentMethod_ID");
                    }
                    if (HasColumn("C_BPartner", "VA009_PaymentMethod_ID"))
                    {
                        vendorPaymentMethodColumns.Add("VA009_PaymentMethod_ID");
                    }
                    if (vendorPaymentMethodColumns.Count > 0)
                    {
                        vendorPaymentMethodColumns.Add("0");
                        int vendorPaymentMethodId = Util.GetValueOfInt(DB.ExecuteScalar(
                            "SELECT COALESCE(" + string.Join(", ", vendorPaymentMethodColumns) + ") FROM C_BPartner WHERE C_BPartner_ID=@C_BPartner_ID",
                            new SqlParameter[] { new SqlParameter("@C_BPartner_ID", vendorId) }, null));
                        if (vendorPaymentMethodId > 0)
                        {
                            defaultPaymentMethodId = vendorPaymentMethodId.ToString(CultureInfo.InvariantCulture);
                        }
                    }
                }

                return Ok(new { locations = locations, contacts = contacts, defaultPaymentMethodId = defaultPaymentMethodId });
            }
            catch (Exception ex)
            {
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.GetVendorLocationsAndContacts", ex);
                return Fail(ex.Message);
            }
        }

        /// <summary>
        /// Retrieves alternate UOM conversion options for a given product.
        /// </summary>
        /// <param name="productId">M_Product_ID</param>
        /// <param name="baseUomId">C_UOM_ID</param>
        /// <returns>JSON { uoms[] }</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetProductAlternateUOMs(int productId = 0, int baseUomId = 0)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            try
            {
                List<object> uoms = new List<object>();
                if (productId > 0)
                {
                    string uomSql = @"
                        SELECT u.C_UOM_ID AS id, COALESCE(u.Name, u.UOMSymbol) AS name
                        FROM C_UOM_Conversion c
                        INNER JOIN C_UOM u ON u.C_UOM_ID = c.C_UOM_To_ID AND u.IsActive = 'Y'
                        WHERE c.IsActive = 'Y' AND c.M_Product_ID = @M_Product_ID
                        UNION
                        SELECT u.C_UOM_ID AS id, COALESCE(u.Name, u.UOMSymbol) AS name
                        FROM C_UOM u
                        WHERE u.C_UOM_ID = @Base_UOM_ID AND u.IsActive = 'Y'";

                    using (IDataReader dr = DB.ExecuteReader(uomSql, new SqlParameter[]
                    {
                        new SqlParameter("@M_Product_ID", productId),
                        new SqlParameter("@Base_UOM_ID", baseUomId)
                    }))
                    {
                        while (dr != null && dr.Read())
                        {
                            uoms.Add(new
                            {
                                id = Util.GetValueOfInt(dr["id"]),
                                name = Util.GetValueOfString(dr["name"])
                            });
                        }
                    }
                }
                return Ok(new { uoms = uoms });
            }
            catch (Exception ex)
            {
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.GetProductAlternateUOMs", ex);
                return Fail(ex.Message);
            }
        }

        /// <summary>
        /// Transactionally creates a new Purchase Order (C_Order, C_OrderLine) from the selected requisition lines.
        /// Enforces single-vendor and single-requisition validation, organization parity, and line links.
        /// </summary>
        /// <param name="requisitionId">Source M_Requisition_ID</param>
        /// <param name="vendorId">Target C_BPartner_ID</param>
        /// <param name="vendorLocationId">C_BPartner_Location_ID</param>
        /// <param name="vendorContactId">AD_User_ID</param>
        /// <param name="warehouseId">M_Warehouse_ID</param>
        /// <param name="docTypeId">C_DocType_ID (Target PO doc type)</param>
        /// <param name="paymentTermId">C_PaymentTerm_ID</param>
        /// <param name="paymentMethod">PaymentMethod code</param>
        /// <param name="priceListId">M_PriceList_ID</param>
        /// <param name="currencyId">C_Currency_ID</param>
        /// <param name="conversionTypeId">C_ConversionType_ID</param>
        /// <param name="incotermId">C_IncoTerm_ID</param>
        /// <param name="orderReference">POReference string</param>
        /// <param name="dateOrdered">PO Date string</param>
        /// <param name="datePromised">Promised Date string</param>
        /// <param name="priority">Priority string (3=Low, 5=Medium/Normal, 7=High, 1=Urgent)</param>
        /// <param name="description">Header Description</param>
        /// <param name="defaultTaxId">Header fallback C_Tax_ID for lines</param>
        /// <param name="linesJson">JSON serialized array of line payloads</param>
        /// <param name="docStatus">PO stage chosen by the user: DR (create drafted) or CO (create and complete)</param>
        /// <returns>JSON { success, orderId, documentNo, docStatus, message }</returns>
        [HttpPost]
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult CreatePurchaseOrder(
            int requisitionId = 0,
            int vendorId = 0,
            int vendorLocationId = 0,
            int vendorContactId = 0,
            int warehouseId = 0,
            int docTypeId = 0,
            int paymentTermId = 0,
            string paymentMethod = null,
            int priceListId = 0,
            int currencyId = 0,
            int conversionTypeId = 0,
            int incotermId = 0,
            string orderReference = null,
            string dateOrdered = null,
            string datePromised = null,
            string priority = null,
            string description = null,
            int defaultTaxId = 0,
            string linesJson = null,
            string docStatus = null)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;

            if (requisitionId <= 0)
            {
                return Fail(Msg.GetMsg(ctx, "VAS_RequisitionRequired") ?? "Requisition ID is required.");
            }
            if (vendorId <= 0)
            {
                return Fail(Msg.GetMsg(ctx, "VAS_VendorRequired") ?? "Vendor is required.");
            }
            // The order is placed on a vendor business partner only - never on a requestor or any other partner
            if (Util.GetValueOfInt(DB.ExecuteScalar(
                "SELECT COUNT(1) FROM C_BPartner WHERE C_BPartner_ID = @C_BPartner_ID AND IsVendor = 'Y' AND IsActive = 'Y'",
                new SqlParameter[] { new SqlParameter("@C_BPartner_ID", vendorId) }, null)) <= 0)
            {
                return Fail(MsgOr(ctx, "VAS_217_VendorNotAVendor", "The selected business partner is not a vendor."));
            }

            List<POLinePayload> lineInputs = string.IsNullOrWhiteSpace(linesJson)
                ? new List<POLinePayload>()
                : JsonConvert.DeserializeObject<List<POLinePayload>>(linesJson);

            if (lineInputs == null || lineInputs.Count == 0)
            {
                return Fail(Msg.GetMsg(ctx, "VAS_SelectLinesToOrder") ?? "Please select at least one line to order.");
            }

            Trx trx = null;
            try
            {
                trx = Trx.Get("VAS_217_PO_" + DateTime.Now.Ticks);

                // 1. Validate source requisition exists, is active, completed, and extract AD_Org_ID
                string reqOrgTrxExpr = HasColumn("M_Requisition", "AD_OrgTrx_ID") ? "AD_OrgTrx_ID" : "0";
                string reqCheckSql = @"
                    SELECT AD_Org_ID, " + reqOrgTrxExpr + @" AS req_orgtrx_id, M_Warehouse_ID, M_PriceList_ID, DocStatus
                    FROM M_Requisition
                    WHERE M_Requisition_ID = @M_Requisition_ID AND IsActive = 'Y'";

                int reqOrgId = 0;
                int reqOrgTrxId = 0;
                int reqWhId = 0;
                int reqPlId = 0;
                string reqDocStatus = "";

                using (IDataReader drReq = DB.ExecuteReader(reqCheckSql, new SqlParameter[] { new SqlParameter("@M_Requisition_ID", requisitionId) }, trx))
                {
                    if (drReq != null && drReq.Read())
                    {
                        reqOrgId = Util.GetValueOfInt(drReq["AD_Org_ID"]);
                        reqOrgTrxId = Util.GetValueOfInt(drReq["req_orgtrx_id"]);
                        reqWhId = Util.GetValueOfInt(drReq["M_Warehouse_ID"]);
                        reqPlId = Util.GetValueOfInt(drReq["M_PriceList_ID"]);
                        reqDocStatus = Util.GetValueOfString(drReq["DocStatus"]);
                    }
                }

                if (reqOrgId <= 0 || reqDocStatus != "CO")
                {
                    trx.Rollback();
                    return Fail(Msg.GetMsg(ctx, "VAS_InvalidRequisitionStatus") ?? "Requisition must be approved and completed (DocStatus = 'CO').");
                }

                // 2. Validate warehouse fallback
                if (warehouseId <= 0)
                {
                    warehouseId = reqWhId > 0 ? reqWhId : GetDefaultWarehouse(ctx, reqOrgId);
                }

                // 3. Validate target DocType - only a type the Purchase Order window offers for this org
                if (docTypeId <= 0)
                {
                    string dtSql = @"
                        SELECT C_DocType_ID
                        FROM C_DocType
                        WHERE " + PurchaseDocTypeWhere + @"
                        ORDER BY IsDefault DESC, Name ASC";
                    docTypeId = Util.GetValueOfInt(DB.ExecuteScalar(dtSql, new SqlParameter[]
                    {
                        new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                        new SqlParameter("@AD_Org_ID", reqOrgId)
                    }, trx));
                }
                else
                {
                    string dtCheckSql = @"
                        SELECT COUNT(1)
                        FROM C_DocType
                        WHERE C_DocType_ID = @C_DocType_ID
                          AND " + PurchaseDocTypeWhere;
                    int allowedDocType = Util.GetValueOfInt(DB.ExecuteScalar(dtCheckSql, new SqlParameter[]
                    {
                        new SqlParameter("@C_DocType_ID", docTypeId),
                        new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                        new SqlParameter("@AD_Org_ID", reqOrgId)
                    }, trx));
                    if (allowedDocType <= 0)
                    {
                        trx.Rollback();
                        return Fail(MsgOr(ctx, "VAS_InvalidPODocType", "The selected document type is not valid for a Purchase Order."));
                    }
                }

                // 4. Validate vendor location fallback
                if (vendorLocationId <= 0)
                {
                    string locSql = "SELECT C_BPartner_Location_ID FROM C_BPartner_Location WHERE C_BPartner_ID=@C_BPartner_ID AND IsActive='Y' ORDER BY IsBillTo DESC, C_BPartner_Location_ID ASC";
                    vendorLocationId = Util.GetValueOfInt(DB.ExecuteScalar(locSql, new SqlParameter[] { new SqlParameter("@C_BPartner_ID", vendorId) }, trx));
                }

                // 5. Parse Dates
                DateTime orderDate = DateTime.Now;
                if (!string.IsNullOrEmpty(dateOrdered))
                {
                    DateTime parsed;
                    if (DateTime.TryParse(dateOrdered, CultureInfo.InvariantCulture, DateTimeStyles.None, out parsed))
                    {
                        orderDate = parsed;
                    }
                }

                DateTime promiseDate = orderDate.AddDays(7);
                if (!string.IsNullOrEmpty(datePromised))
                {
                    DateTime parsed;
                    if (DateTime.TryParse(datePromised, CultureInfo.InvariantCulture, DateTimeStyles.None, out parsed))
                    {
                        promiseDate = parsed;
                    }
                }

                // Date promised may not precede the order date - on the header or on any line
                string datePromisedError = MsgOr(ctx, "VAS_DatePromisedBeforeDateOrdered", "Error: Date Promised should be greater than or equal to Date Ordered");
                if (promiseDate.Date < orderDate.Date)
                {
                    trx.Rollback();
                    return Fail(datePromisedError);
                }
                foreach (POLinePayload lineInput in lineInputs)
                {
                    DateTime linePromised;
                    if (lineInput != null && !string.IsNullOrEmpty(lineInput.DatePromised)
                        && DateTime.TryParse(lineInput.DatePromised, CultureInfo.InvariantCulture, DateTimeStyles.None, out linePromised)
                        && linePromised.Date < orderDate.Date)
                    {
                        trx.Rollback();
                        return Fail(datePromisedError);
                    }
                }

                // 6. Create C_Order Header
                MOrder order = new MOrder(ctx, 0, trx);
                order.SetAD_Client_ID(ctx.GetAD_Client_ID());
                order.SetAD_Org_ID(reqOrgId); // STRICT RULE: Must equal selected M_Requisition.AD_Org_ID
                if (reqOrgTrxId > 0)
                {
                    // Organization Unit follows the requisition
                    order.SetAD_OrgTrx_ID(reqOrgTrxId);
                }
                order.SetIsSOTrx(false);
                order.SetIsReturnTrx(false);
                order.SetC_BPartner_ID(vendorId);

                if (vendorLocationId > 0)
                {
                    order.SetC_BPartner_Location_ID(vendorLocationId);
                }
                if (vendorContactId > 0)
                {
                    order.SetAD_User_ID(vendorContactId);
                }
                if (warehouseId > 0)
                {
                    order.SetM_Warehouse_ID(warehouseId);
                }
                if (docTypeId > 0)
                {
                    order.SetC_DocType_ID(docTypeId);
                    order.SetC_DocTypeTarget_ID(docTypeId);
                }
                if (paymentTermId > 0)
                {
                    order.SetC_PaymentTerm_ID(paymentTermId);
                }
                int effectivePriceListId = priceListId > 0 ? priceListId : reqPlId;
                if (effectivePriceListId > 0)
                {
                    order.SetM_PriceList_ID(effectivePriceListId);

                    // Currency is read-only in the form: it always follows the selected price list
                    int priceListCurrencyId = Util.GetValueOfInt(DB.ExecuteScalar(
                        "SELECT C_Currency_ID FROM M_PriceList WHERE M_PriceList_ID = @M_PriceList_ID",
                        new SqlParameter[] { new SqlParameter("@M_PriceList_ID", effectivePriceListId) }, trx));
                    if (priceListCurrencyId > 0)
                    {
                        currencyId = priceListCurrencyId;
                    }
                }
                if (currencyId > 0)
                {
                    order.SetC_Currency_ID(currencyId);
                }
                if (conversionTypeId > 0)
                {
                    order.SetC_ConversionType_ID(conversionTypeId);
                }
                if (incotermId > 0 && order.Get_ColumnIndex("C_IncoTerm_ID") >= 0)
                {
                    order.Set_Value("C_IncoTerm_ID", incotermId);
                }

                int va009PaymentMethodId;
                if (!string.IsNullOrEmpty(paymentMethod) && order.Get_ColumnIndex("VA009_PaymentMethod_ID") >= 0
                    && int.TryParse(paymentMethod, NumberStyles.Integer, CultureInfo.InvariantCulture, out va009PaymentMethodId)
                    && va009PaymentMethodId > 0)
                {
                    // Same field as the Purchase Order window; PaymentMethod / PaymentRule carry the method's
                    // base type, exactly as on the purchase orders saved through that window
                    order.Set_Value("VA009_PaymentMethod_ID", va009PaymentMethodId);
                    string paymentBaseType = Util.GetValueOfString(DB.ExecuteScalar(
                        "SELECT VA009_PaymentBaseType FROM VA009_PaymentMethod WHERE VA009_PaymentMethod_ID = @VA009_PaymentMethod_ID",
                        new SqlParameter[] { new SqlParameter("@VA009_PaymentMethod_ID", va009PaymentMethodId) }, trx));
                    if (!string.IsNullOrEmpty(paymentBaseType))
                    {
                        if (order.Get_ColumnIndex("PaymentMethod") >= 0)
                        {
                            order.Set_Value("PaymentMethod", paymentBaseType);
                        }
                        if (order.Get_ColumnIndex("PaymentRule") >= 0)
                        {
                            order.Set_Value("PaymentRule", paymentBaseType);
                        }
                    }
                }
                else if (!string.IsNullOrEmpty(paymentMethod) && order.Get_ColumnIndex("PaymentMethod") >= 0)
                {
                    order.Set_Value("PaymentMethod", paymentMethod);
                }
                if (!string.IsNullOrEmpty(orderReference))
                {
                    order.SetPOReference(orderReference);
                }
                if (!string.IsNullOrEmpty(priority))
                {
                    order.SetPriorityRule(priority);
                }

                order.SetDateOrdered(orderDate);
                order.SetDatePromised(promiseDate);

                if (!string.IsNullOrEmpty(description))
                {
                    order.SetDescription(Truncate(description, 255));
                }

                order.SetDocStatus(MOrder.DOCSTATUS_Drafted);
                order.SetDocAction(MOrder.DOCACTION_Complete);

                if (!order.Save(trx))
                {
                    trx.Rollback();
                    string error = GetSaveError(ctx, "VAS_PONotSaved", "Purchase order could not be saved.");
                    return Fail(error);
                }

                // 7. Create C_OrderLine rows
                int lineSeq = 10;
                foreach (POLinePayload item in lineInputs)
                {
                    if (item == null || item.Qty <= 0) { continue; }

                    // item.Qty is in the line's selected unit (item.UomId); the requisition line's Qty / QtyOrdered
                    // and the order line's QtyOrdered are in the product's base unit, so the quantity is restated
                    // in base before it is checked and stored.
                    int itemProductUomId = item.ProductId > 0
                        ? Util.GetValueOfInt(DB.ExecuteScalar(
                            "SELECT C_UOM_ID FROM M_Product WHERE M_Product_ID = @M_Product_ID",
                            new SqlParameter[] { new SqlParameter("@M_Product_ID", item.ProductId) }, trx))
                        : 0;
                    decimal itemEnteredQty = 0m;
                    decimal itemBaseQtyOnLine = 0m;
                    int itemOrgTrxId = 0;
                    decimal itemUomRatio = ResolveUomRatio(ctx, item.ProductId, item.UomId, itemProductUomId, 0m, 0m);
                    decimal orderBaseQty = Math.Round(item.Qty * itemUomRatio, 12, MidpointRounding.AwayFromZero);

                    // Re-validate remaining pending quantity immediately before insert
                    if (item.RequisitionLineId > 0)
                    {
                        string checkEnteredExpr = HasColumn("M_RequisitionLine", "QtyEntered") ? "COALESCE(QtyEntered, 0)" : "0";
                        string lineOrgTrxExpr = HasColumn("M_RequisitionLine", "AD_OrgTrx_ID") ? "AD_OrgTrx_ID" : "0";
                        string checkLineQtySql = @"
                            SELECT COALESCE(Qty, 0) AS ReqQty, COALESCE(QtyOrdered, 0) AS QtyOrdered, " + checkEnteredExpr + @" AS EnteredQty, " + lineOrgTrxExpr + @" AS line_orgtrx_id
                            FROM M_RequisitionLine
                            WHERE M_RequisitionLine_ID = @M_RequisitionLine_ID AND M_Requisition_ID = @M_Requisition_ID AND IsActive = 'Y'";

                        decimal curReqQty = 0;
                        decimal curOrderedQty = 0;
                        using (IDataReader drLine = DB.ExecuteReader(checkLineQtySql, new SqlParameter[]
                        {
                            new SqlParameter("@M_RequisitionLine_ID", item.RequisitionLineId),
                            new SqlParameter("@M_Requisition_ID", requisitionId)
                        }, trx))
                        {
                            if (drLine != null && drLine.Read())
                            {
                                curReqQty = Util.GetValueOfDecimal(drLine["ReqQty"]);
                                curOrderedQty = Util.GetValueOfDecimal(drLine["QtyOrdered"]);
                                itemEnteredQty = Util.GetValueOfDecimal(drLine["EnteredQty"]);
                                itemBaseQtyOnLine = curReqQty;
                                itemOrgTrxId = Util.GetValueOfInt(drLine["line_orgtrx_id"]);
                            }
                        }

                        // A unit with no product conversion falls back on the line's own Qty / QtyEntered.
                        if (itemUomRatio == 1m && item.UomId != itemProductUomId)
                        {
                            itemUomRatio = ResolveUomRatio(ctx, item.ProductId, item.UomId, itemProductUomId, itemBaseQtyOnLine, itemEnteredQty);
                            orderBaseQty = Math.Round(item.Qty * itemUomRatio, 12, MidpointRounding.AwayFromZero);
                        }

                        decimal remainingPending = curReqQty - curOrderedQty;
                        // The tolerance absorbs the rounding of the quantity the pop-up displayed in the selected unit.
                        if (remainingPending <= 0 || orderBaseQty > remainingPending + 0.000001m)
                        {
                            trx.Rollback();
                            return Fail(string.Format(Msg.GetMsg(ctx, "VAS_RequisitionLineQtyExceeded") ?? "Order quantity for line {0} exceeds remaining pending quantity ({1}).", item.LineNo, ToSelectedUom(remainingPending, itemUomRatio)));
                        }

                        // Ordering the whole pending balance consumes exactly that balance, however the
                        // selected-unit figure was rounded for display.
                        if (orderBaseQty > remainingPending) { orderBaseQty = remainingPending; }
                    }

                    MOrderLine ol = new MOrderLine(order);
                    ol.SetLine(lineSeq);
                    lineSeq += 10;

                    // Organization Unit of the requisition line, if empty of the requisition
                    if (itemOrgTrxId <= 0) { itemOrgTrxId = reqOrgTrxId; }
                    if (itemOrgTrxId > 0)
                    {
                        ol.SetAD_OrgTrx_ID(itemOrgTrxId);
                    }

                    if (item.ProductId > 0)
                    {
                        ol.SetM_Product_ID(item.ProductId);
                    }
                    else if (item.ChargeId > 0)
                    {
                        // Charge line: no product, the charge itself is ordered
                        ol.SetC_Charge_ID(item.ChargeId);
                    }
                    if (item.AttributeSetInstanceId > 0)
                    {
                        ol.SetM_AttributeSetInstance_ID(item.AttributeSetInstanceId);
                    }
                    int lineUomId = item.UomId;
                    if (lineUomId <= 0 && item.ProductId <= 0 && HasColumn("C_UOM", "IsDefault"))
                    {
                        // A charge carries no unit of its own: use the default unit of measure
                        lineUomId = Util.GetValueOfInt(DB.ExecuteScalar(
                            "SELECT MIN(C_UOM_ID) FROM C_UOM WHERE IsActive = 'Y' AND IsDefault = 'Y'", null, trx));
                    }
                    if (lineUomId > 0)
                    {
                        ol.SetC_UOM_ID(lineUomId);
                    }

                    // QtyEntered is in the selected unit (what the buyer typed); QtyOrdered is the same quantity in
                    // the product's base unit.
                    ol.SetQty(item.Qty);
                    ol.SetQtyOrdered(orderBaseQty);
                    ol.SetQtyEntered(item.Qty);

                    if (item.Rate > 0)
                    {
                        ol.SetPrice(item.Rate);
                        ol.SetPriceActual(item.Rate);
                        ol.SetPriceEntered(item.Rate);
                        ol.SetPriceList(item.Rate);
                        ol.SetLineNetAmt(item.Qty * item.Rate);
                    }

                    int lineTaxId = item.TaxId > 0 ? item.TaxId : defaultTaxId;
                    if (lineTaxId > 0)
                    {
                        ol.SetC_Tax_ID(lineTaxId);
                    }

                    if (!string.IsNullOrEmpty(item.DatePromised))
                    {
                        DateTime linePromise;
                        if (DateTime.TryParse(item.DatePromised, CultureInfo.InvariantCulture, DateTimeStyles.None, out linePromise))
                        {
                            ol.SetDatePromised(linePromise);
                        }
                    }
                    else
                    {
                        ol.SetDatePromised(promiseDate);
                    }

                    if (!string.IsNullOrEmpty(item.Description))
                    {
                        ol.SetDescription(Truncate(item.Description, 255));
                    }
                    if (!string.IsNullOrEmpty(item.PrintDescription) && ol.Get_ColumnIndex("PrintDescription") >= 0)
                    {
                        ol.Set_Value("PrintDescription", Truncate(item.PrintDescription, 255));
                    }

                    // Mandatory source link to M_RequisitionLine_ID
                    if (item.RequisitionLineId > 0 && ol.Get_ColumnIndex("M_RequisitionLine_ID") >= 0)
                    {
                        ol.Set_Value("M_RequisitionLine_ID", item.RequisitionLineId);
                    }

                    if (!ol.Save(trx))
                    {
                        trx.Rollback();
                        string error = GetSaveError(ctx, "VAS_POLineNotSaved", "Purchase order line could not be saved.");
                        return Fail(error);
                    }

                    // Update QtyOrdered on M_RequisitionLine inside same transaction
                    if (item.RequisitionLineId > 0)
                    {
                        // The requisition line is also linked to the order line from its own side
                        // (M_RequisitionLine.C_OrderLine_ID), the link the platform's Create PO from
                        // Requisition writes, so the PO's "Generated from" shows the requisition rather
                        // than a manual PO. A line already linked to an earlier order keeps that link.
                        string orderLineLinkSql = HasColumn("M_RequisitionLine", "C_OrderLine_ID")
                            ? @"C_OrderLine_ID = CASE WHEN COALESCE(C_OrderLine_ID, 0) = 0 THEN @C_OrderLine_ID ELSE C_OrderLine_ID END,"
                            : "";
                        string updateReqLineSql = @"
                            UPDATE M_RequisitionLine
                            SET QtyOrdered = COALESCE(QtyOrdered, 0) + @OrderQty,
                                " + orderLineLinkSql + @"
                                Updated = @Updated,
                                UpdatedBy = @UpdatedBy
                            WHERE M_RequisitionLine_ID = @M_RequisitionLine_ID";

                        // Parameters in the order they appear in the statement
                        List<SqlParameter> updateReqLineParams = new List<SqlParameter>
                        {
                            new SqlParameter("@OrderQty", orderBaseQty)
                        };
                        if (orderLineLinkSql.Length > 0)
                        {
                            updateReqLineParams.Add(new SqlParameter("@C_OrderLine_ID", ol.GetC_OrderLine_ID()));
                        }
                        updateReqLineParams.Add(new SqlParameter("@Updated", DateTime.Now));
                        updateReqLineParams.Add(new SqlParameter("@UpdatedBy", ctx.GetAD_User_ID()));
                        updateReqLineParams.Add(new SqlParameter("@M_RequisitionLine_ID", item.RequisitionLineId));

                        DB.ExecuteQuery(updateReqLineSql, updateReqLineParams.ToArray(), trx);
                    }
                }

                // PO stage chosen by the user: Completed runs the normal document workflow inside the same transaction
                if (MOrder.DOCSTATUS_Completed.Equals(docStatus))
                {
                    order.SetDocAction(MOrder.DOCACTION_Complete);
                    if (!order.ProcessIt(MOrder.DOCACTION_Complete))
                    {
                        string processMessage = order.GetProcessMsg();
                        trx.Rollback();
                        return Fail(!string.IsNullOrEmpty(processMessage)
                            ? processMessage
                            : MsgOr(ctx, "VAS_PONotCompleted", "Purchase order could not be completed."));
                    }
                    if (!order.Save(trx))
                    {
                        trx.Rollback();
                        return Fail(GetSaveError(ctx, "VAS_PONotCompleted", "Purchase order could not be completed."));
                    }
                }

                trx.Commit();

                return Ok(new
                {
                    success = true,
                    orderId = order.GetC_Order_ID(),
                    documentNo = order.GetDocumentNo(),
                    docStatus = order.GetDocStatus(),
                    // New key (not VAS_POSaved) so a seeded row of the old wording cannot override this text;
                    // the real document number is appended, or placed at {0} when the message carries it
                    message = BuildCreatedMessage(MsgOr(ctx, "VAS_217_POCreatedWithDocNo",
                        "Purchase order created successfully with document number:"), order.GetDocumentNo())
                });
            }
            catch (Exception ex)
            {
                if (trx != null)
                {
                    trx.Rollback();
                }
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.CreatePurchaseOrder", ex);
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
        /// Calculates each PO line's tax with the framework tax engine (MTax) - surcharge taxes included - on the
        /// selected price list's tax inclusion and currency precision, the same calculation the saved PO line performs.
        /// </summary>
        /// <param name="priceListId">M_PriceList_ID selected on the PO</param>
        /// <param name="linesJson">JSON array of { taxId, amount }</param>
        /// <returns>JSON { success, isTaxIncluded, lines: [{ taxAmt, surchargeAmt }] }</returns>
        [HttpPost]
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult CalculateLineTaxes(int priceListId = 0, string linesJson = null)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;
            try
            {
                bool isTaxIncluded = false;
                int precision = 2;
                if (priceListId > 0)
                {
                    string plSql = @"
                        SELECT pl.IsTaxIncluded AS is_tax_included, c.StdPrecision AS std_precision
                        FROM M_PriceList pl
                        INNER JOIN C_Currency c ON (c.C_Currency_ID = pl.C_Currency_ID)
                        WHERE pl.M_PriceList_ID = @M_PriceList_ID";
                    using (IDataReader dr = DB.ExecuteReader(plSql, new SqlParameter[] { new SqlParameter("@M_PriceList_ID", priceListId) }))
                    {
                        if (dr != null && dr.Read())
                        {
                            isTaxIncluded = Util.GetValueOfString(dr["is_tax_included"]) == "Y";
                            precision = Util.GetValueOfInt(dr["std_precision"]);
                        }
                    }
                }

                List<LineTaxInput> inputs = string.IsNullOrWhiteSpace(linesJson)
                    ? null
                    : JsonConvert.DeserializeObject<List<LineTaxInput>>(linesJson);

                List<object> lines = new List<object>();
                foreach (LineTaxInput input in inputs ?? new List<LineTaxInput>())
                {
                    decimal taxAmt = 0;
                    decimal surchargeAmt = 0;
                    if (input != null && input.TaxId > 0 && input.Amount != 0)
                    {
                        MTax tax = MTax.Get(ctx, input.TaxId);
                        if (tax.Get_ColumnIndex("Surcharge_Tax_ID") >= 0 && tax.GetSurcharge_Tax_ID() > 0)
                        {
                            taxAmt = tax.CalculateSurcharge(input.Amount, isTaxIncluded, precision, out surchargeAmt);
                        }
                        else
                        {
                            taxAmt = tax.CalculateTax(input.Amount, isTaxIncluded, precision);
                        }
                    }
                    lines.Add(new
                    {
                        taxAmt = taxAmt + surchargeAmt,
                        surchargeAmt = surchargeAmt
                    });
                }

                return Ok(new { success = true, isTaxIncluded = isTaxIncluded, lines = lines });
            }
            catch (Exception ex)
            {
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.CalculateLineTaxes", ex);
                return Fail(ex.Message);
            }
        }

        /// <summary>
        /// Options of a C_Order list column translated to the session language, plus the column's default value.
        /// </summary>
        /// <param name="ctx">Session context</param>
        /// <param name="columnName">C_Order column (PriorityRule, DocStatus)</param>
        /// <param name="onlyValues">Optional list values to keep - code constants only, never user input</param>
        /// <param name="defaultValue">The column default when it is one of the options, else empty</param>
        private List<object> GetOrderColumnListOptions(Ctx ctx, string columnName, string[] onlyValues, out string defaultValue)
        {
            defaultValue = "";
            List<object> options = new List<object>();
            string valueFilter = (onlyValues != null && onlyValues.Length > 0)
                ? " AND RefList.Value IN ('" + string.Join("', '", onlyValues) + "')"
                : "";
            string sql = @"
                SELECT RefList.Value AS id, COALESCE(RefListTrl.Name, RefList.Name) AS name, ColumnInfo.DefaultValue AS default_value
                FROM AD_Column ColumnInfo
                INNER JOIN AD_Table TableInfo ON (TableInfo.AD_Table_ID = ColumnInfo.AD_Table_ID)
                INNER JOIN AD_Ref_List RefList ON (RefList.AD_Reference_ID = ColumnInfo.AD_Reference_Value_ID)
                LEFT OUTER JOIN AD_Ref_List_Trl RefListTrl ON (RefListTrl.AD_Ref_List_ID = RefList.AD_Ref_List_ID AND RefListTrl.AD_Language = @AD_Language)
                WHERE TableInfo.TableName = 'C_Order'
                  AND ColumnInfo.ColumnName = @ColumnName
                  AND RefList.IsActive = 'Y'" + valueFilter + @"
                ORDER BY RefList.Value ASC";
            using (IDataReader dr = DB.ExecuteReader(sql, new SqlParameter[]
            {
                new SqlParameter("@AD_Language", ctx.GetAD_Language()),
                new SqlParameter("@ColumnName", columnName)
            }))
            {
                while (dr != null && dr.Read())
                {
                    string value = Util.GetValueOfString(dr["id"]);
                    options.Add(new
                    {
                        id = value,
                        name = Util.GetValueOfString(dr["name"])
                    });
                    if (value == Util.GetValueOfString(dr["default_value"]))
                    {
                        defaultValue = value;
                    }
                }
            }
            return options;
        }

        private sealed class LineTaxInput
        {
            [JsonProperty("taxId")]
            public int TaxId { get; set; }

            [JsonProperty("amount")]
            public decimal Amount { get; set; }
        }

        private Dictionary<int, ProductPoVendorDto> GetProductPreferredVendors(Ctx ctx, List<int> productIds)
        {
            Dictionary<int, ProductPoVendorDto> dict = new Dictionary<int, ProductPoVendorDto>();
            if (productIds == null || productIds.Count == 0)
            {
                return dict;
            }

            string idList = string.Join(",", productIds);
            string sql = string.Format(@"
                SELECT
                    mpo.M_Product_ID AS product_id,
                    mpo.C_BPartner_ID AS vendor_id,
                    bp.Name AS vendor_name,
                    mpo.PricePO AS vendor_price,
                    mpo.C_UOM_ID AS vendor_uom_id
                FROM M_Product_PO mpo
                INNER JOIN C_BPartner bp
                    ON bp.C_BPartner_ID = mpo.C_BPartner_ID
                WHERE mpo.IsActive = 'Y'
                  AND mpo.IsCurrentVendor = 'Y'
                  AND bp.IsVendor = 'Y'
                  AND bp.IsActive = 'Y'
                  AND mpo.M_Product_ID IN ({0})
                ORDER BY mpo.M_Product_ID, bp.Name", idList);

            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, null);
                while (dr != null && dr.Read())
                {
                    int pId = Util.GetValueOfInt(dr["product_id"]);
                    if (!dict.ContainsKey(pId))
                    {
                        dict[pId] = new ProductPoVendorDto
                        {
                            productId = pId,
                            vendorId = Util.GetValueOfInt(dr["vendor_id"]),
                            vendorName = Util.GetValueOfString(dr["vendor_name"]),
                            vendorPrice = Util.GetValueOfDecimal(dr["vendor_price"]),
                            vendorUomId = Util.GetValueOfInt(dr["vendor_uom_id"])
                        };
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Log(Level.WARNING, "VAS_217_OpenRequisitionsWidget.GetProductPreferredVendors", ex);
            }
            finally
            {
                if (dr != null)
                {
                    dr.Close();
                    dr.Dispose();
                }
            }

            return dict;
        }

        /// <summary>
        /// Purchase document types offered by the Purchase Order window's Target Doc Type field
        /// (validation rule "C_DocType PO or SO" for IsSOTrx='N', IsReturnTrx='N', IsSalesQuotation='N', IsBlanketTrx='N').
        /// Binds @AD_Client_ID then @AD_Org_ID, in that order.
        /// </summary>
        private const string PurchaseDocTypeWhere = @"IsActive='Y'
                      AND DocBaseType IN ('SOO', 'POO', 'BOO')
                      AND IsSOTrx='N' AND IsReturnTrx='N' AND IsSalesQuotation='N' AND IsBlanketTrx='N'
                      AND AD_Client_ID IN (0, @AD_Client_ID)
                      AND AD_Org_ID IN (0, @AD_Org_ID)";

        private int GetRequisitionOrgId(Ctx ctx, int requisitionId)
        {
            if (requisitionId <= 0)
            {
                return ctx.GetAD_Org_ID();
            }
            return Util.GetValueOfInt(DB.ExecuteScalar(
                "SELECT AD_Org_ID FROM M_Requisition WHERE M_Requisition_ID = @M_Requisition_ID",
                new SqlParameter[] { new SqlParameter("@M_Requisition_ID", requisitionId) }, null));
        }

        private bool HasColumn(string tableName, string columnName)
        {
            string sql;
            if (DB.IsPostgreSQL())
            {
                sql = @"
                    SELECT COUNT(1)
                    FROM information_schema.columns
                    WHERE UPPER(table_name)=UPPER(@TableName)
                      AND UPPER(column_name)=UPPER(@ColumnName)";
            }
            else
            {
                sql = @"
                    SELECT COUNT(1)
                    FROM USER_TAB_COLUMNS
                    WHERE TABLE_NAME=UPPER(@TableName)
                      AND COLUMN_NAME=UPPER(@ColumnName)";
            }

            return Util.GetValueOfInt(DB.ExecuteScalar(sql, new SqlParameter[]
            {
                new SqlParameter("@TableName", tableName),
                new SqlParameter("@ColumnName", columnName)
            }, null)) > 0;
        }

        /// <summary>
        /// Msg.GetMsg returns the key itself when the message is not defined; fall back to readable text then.
        /// </summary>
        private string MsgOr(Ctx ctx, string key, string fallback)
        {
            string msg = Msg.GetMsg(ctx, key);
            return (string.IsNullOrEmpty(msg) || msg == key || msg == "[" + key + "]") ? fallback : msg;
        }

        private static string Truncate(string value, int maxLength)
        {
            return (value != null && value.Length > maxLength) ? value.Substring(0, maxLength) : value;
        }

        private static string BuildCreatedMessage(string text, string documentNo)
        {
            return text.Contains("{0}")
                ? string.Format(text, documentNo)
                : text.TrimEnd() + " " + documentNo;
        }

        /// <summary>
        /// Vendor business partner's own purchasing configuration: price list, payment term and payment method.
        /// The caller still lets the user change all three.
        /// </summary>
        /// <param name="vendorId">C_BPartner_ID</param>
        /// <returns>JSON { success, priceListId, paymentTermId, paymentMethodId }</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetVendorDefaults(int vendorId = 0)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            try
            {
                int priceListId = 0;
                int paymentTermId = 0;
                string paymentMethodId = "";
                if (vendorId > 0)
                {
                    // Purchase side first; the generic payment term is the fallback. Columns are checked because
                    // not every tenant carries them (payment method comes from the optional payment module).
                    List<string> priceListColumns = new List<string>();
                    if (HasColumn("C_BPartner", "PO_PriceList_ID"))
                    {
                        priceListColumns.Add("PO_PriceList_ID");
                    }
                    if (priceListColumns.Count > 0)
                    {
                        priceListColumns.Add("0");
                        priceListId = Util.GetValueOfInt(DB.ExecuteScalar(
                            "SELECT COALESCE(" + string.Join(", ", priceListColumns) + ") FROM C_BPartner WHERE C_BPartner_ID=@C_BPartner_ID",
                            new SqlParameter[] { new SqlParameter("@C_BPartner_ID", vendorId) }, null));
                    }

                    List<string> termColumns = new List<string>();
                    if (HasColumn("C_BPartner", "PO_PaymentTerm_ID"))
                    {
                        termColumns.Add("PO_PaymentTerm_ID");
                    }
                    if (HasColumn("C_BPartner", "C_PaymentTerm_ID"))
                    {
                        termColumns.Add("C_PaymentTerm_ID");
                    }
                    if (termColumns.Count > 0)
                    {
                        termColumns.Add("0");
                        paymentTermId = Util.GetValueOfInt(DB.ExecuteScalar(
                            "SELECT COALESCE(" + string.Join(", ", termColumns) + ") FROM C_BPartner WHERE C_BPartner_ID=@C_BPartner_ID",
                            new SqlParameter[] { new SqlParameter("@C_BPartner_ID", vendorId) }, null));
                    }

                    if (HasColumn("C_Order", "VA009_PaymentMethod_ID"))
                    {
                        List<string> methodColumns = new List<string>();
                        if (HasColumn("C_BPartner", "VA009_PO_PaymentMethod_ID"))
                        {
                            methodColumns.Add("VA009_PO_PaymentMethod_ID");
                        }
                        if (HasColumn("C_BPartner", "VA009_PaymentMethod_ID"))
                        {
                            methodColumns.Add("VA009_PaymentMethod_ID");
                        }
                        if (methodColumns.Count > 0)
                        {
                            methodColumns.Add("0");
                            int methodId = Util.GetValueOfInt(DB.ExecuteScalar(
                                "SELECT COALESCE(" + string.Join(", ", methodColumns) + ") FROM C_BPartner WHERE C_BPartner_ID=@C_BPartner_ID",
                                new SqlParameter[] { new SqlParameter("@C_BPartner_ID", vendorId) }, null));
                            if (methodId > 0)
                            {
                                paymentMethodId = methodId.ToString(CultureInfo.InvariantCulture);
                            }
                        }
                    }
                }

                return Ok(new
                {
                    success = true,
                    priceListId = priceListId,
                    paymentTermId = paymentTermId,
                    paymentMethodId = paymentMethodId
                });
            }
            catch (Exception ex)
            {
                Log.Log(Level.SEVERE, "VAS_217_OpenRequisitionsWidget.GetVendorDefaults", ex);
                return Fail(ex.Message);
            }
        }

        private int GetDefaultWarehouse(Ctx ctx, int orgId)
        {
            string sql = "SELECT M_Warehouse_ID FROM M_Warehouse WHERE IsActive='Y' AND AD_Client_ID=@AD_Client_ID ORDER BY AD_Org_ID DESC, M_Warehouse_ID ASC";
            return Util.GetValueOfInt(DB.ExecuteScalar(sql, new SqlParameter[]
            {
                new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID())
            }, null));
        }

        private int GetWindowIdByName(Ctx ctx, string windowName)
        {
            string sql = @"
                SELECT ADWindow.AD_Window_ID
                FROM AD_Window ADWindow
                WHERE ADWindow.IsActive='Y'
                  AND ADWindow.Name=@Window_Name
                  AND ADWindow.AD_Client_ID IN (0, @AD_Client_ID)";

            sql = MRole.GetDefault(ctx).AddAccessSQL(
                sql,
                "ADWindow",
                MRole.SQL_FULLYQUALIFIED,
                MRole.SQL_RO
            );
            sql += " ORDER BY ADWindow.AD_Window_ID DESC";

            return Util.GetValueOfInt(DB.ExecuteScalar(sql, new SqlParameter[]
            {
                new SqlParameter("@Window_Name", windowName),
                new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID())
            }, null));
        }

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

        private JsonResult Ok(object result)
        {
            return Json(JsonConvert.SerializeObject(result), JsonRequestBehavior.AllowGet);
        }

        private JsonResult Fail(string message)
        {
            return Json(JsonConvert.SerializeObject(new
            {
                success = false,
                error = message,
                message = message
            }), JsonRequestBehavior.AllowGet);
        }

        private sealed class RequisitionLineDto
        {
            public int requisitionLineId { get; set; }
            public int requisitionId { get; set; }
            public int lineNo { get; set; }
            public int productId { get; set; }
            public int chargeId { get; set; }
            public string productName { get; set; }
            public string productCode { get; set; }
            public int attributeSetInstanceId { get; set; }
            public string attributeDescription { get; set; }
            public int uomId { get; set; }
            public string uomName { get; set; }
            public int productUomId { get; set; }
            public decimal enteredQty { get; set; }
            public decimal requestedQty { get; set; }
            public decimal alreadyOrderedQty { get; set; }
            public decimal pendingQty { get; set; }
            public decimal requisitionRate { get; set; }
            public string description { get; set; }
            public string printDescription { get; set; }
            public int lineVendorId { get; set; }
            public string lineVendorName { get; set; }
        }

        private sealed class ProductPoVendorDto
        {
            public int productId { get; set; }
            public int vendorId { get; set; }
            public string vendorName { get; set; }
            public decimal vendorPrice { get; set; }
            public int vendorUomId { get; set; }
        }

        private sealed class POLinePayload
        {
            [JsonProperty("requisitionLineId")]
            public int RequisitionLineId { get; set; }

            [JsonProperty("lineNo")]
            public int LineNo { get; set; }

            [JsonProperty("productId")]
            public int ProductId { get; set; }

            [JsonProperty("chargeId")]
            public int ChargeId { get; set; }

            [JsonProperty("attributeSetInstanceId")]
            public int AttributeSetInstanceId { get; set; }

            [JsonProperty("uomId")]
            public int UomId { get; set; }

            [JsonProperty("qty")]
            public decimal Qty { get; set; }

            [JsonProperty("rate")]
            public decimal Rate { get; set; }

            [JsonProperty("taxId")]
            public int TaxId { get; set; }

            [JsonProperty("datePromised")]
            public string DatePromised { get; set; }

            [JsonProperty("description")]
            public string Description { get; set; }

            [JsonProperty("printDescription")]
            public string PrintDescription { get; set; }
        }
    }
}
