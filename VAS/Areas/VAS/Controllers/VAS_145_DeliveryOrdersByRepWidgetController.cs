using Newtonsoft.Json;
using System;
using System.Collections.Generic;
using System.Data;
using System.Data.SqlClient;
using System.Globalization;
using System.Web.Mvc;
using VAdvantage.DataBase;
using VAdvantage.Model;
using VAdvantage.Utility;
using VASLogic.Classes;
using VIS.Filters;

namespace VAS.Controllers
{
    /// <summary>
    /// Module Name : VAS_145_DeliveryOrdersByRepWidget (Delivery Order dashboard)
    /// Purpose     : Data endpoints for the 4x2 "Delivery Orders by
    ///               Representative" widget - per-representative status-mix
    ///               counts of outbound customer delivery orders (M_InOut,
    ///               IsSOTrx='Y', MovementType='C-', returns excluded) for one
    ///               calendar month, and the representative's delivery orders
    ///               for the drill-down modal. The representative comes
    ///               STRICTLY from M_InOut.SalesRep_ID (never the sales order,
    ///               customer or creator) joined to AD_User for the name. The
    ///               delivery-order value is the actual line sales value
    ///               SUM(M_InOutLine.MovementQty * C_OrderLine.PriceActual) -
    ///               never C_Order.GrandTotal and never cost. Read-only.
    ///               MRole is applied to the primary fetched table (M_InOut) on
    ///               every read; all input is parameterized; the SQL uses only
    ///               CASE / COALESCE / COUNT / GROUP BY and half-open date-range
    ///               parameters computed server-side, so it runs unchanged on
    ///               Oracle and PostgreSQL (no TRUNC / DATE_TRUNC / ADD_MONTHS /
    ///               TO_CHAR / EXTRACT).
    /// Widget size : 4 columns x 2 rows.
    /// Widget number 145.
    /// Chronological development:
    ///   &lt;EmpCode&gt;   2026-07-18 Created
    ///   VAS163      2026-11-30 Sr 75/78 own buckets for Closed and Reversed; Sr 77 DO value without tax
    ///                          (SO price per product UOM) in the base currency, one currency per pop-up.
    ///   VAS163      2026-12-02 Sr 110 pop-up value in the SO (price list) currency; Sr 77 footer total = sum of
    ///                          the per-DO base-currency values.
    ///   VAS163      2026-12-14 Representative shown with first and last name (VAS_UserNameSql.FullName).
    /// </summary>
    public class VAS_145_DeliveryOrdersByRepWidgetController : Controller
    {
        /// <summary>
        /// Per-representative delivery-order counts of one calendar month,
        /// split by document status (in progress / draft / completed / voided),
        /// most orders first then representative name. One row per M_InOut
        /// header - the lines are intentionally NOT joined here.
        /// </summary>
        /// <param name="year">Calendar year of the selected month.</param>
        /// <param name="month">Calendar month (1-12).</param>
        /// <returns>JSON { items[] }.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetRepresentativeSummary(int year = 0, int month = 0)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;

            if (year < 1900 || year > 9999 || month < 1 || month > 12)
            {
                return Fail("Invalid month/year filter.");
            }

            DateTime dateFrom = new DateTime(year, month, 1);
            DateTime dateTo = dateFrom.AddMonths(1);

            // Status buckets are baked into the CASEs below and mirrored by the
            // widget's single frontend mapping constant.
            // VAS163 2026-11-30: Sr 75/78 each status its own bucket: DR = Drafted, CO = Completed, CL = Closed,
            // VO = Voided, RE = Reversed, everything else = In Progress (CO+CL / VO+RE were grouped before).
            string rawSql = @"
                SELECT io.SalesRep_ID AS Representative_ID,
                       " + VAS_UserNameSql.FullName("rep") + @" AS Representative_Name,
                       SUM(CASE
                               WHEN io.DocStatus IN ('DR','CO','CL','VO','RE') THEN 0
                               ELSE 1
                           END) AS In_Progress_Count,
                       SUM(CASE WHEN io.DocStatus = 'DR' THEN 1 ELSE 0 END) AS Draft_Count,
                       SUM(CASE WHEN io.DocStatus = 'CO' THEN 1 ELSE 0 END) AS Completed_Count,
                       SUM(CASE WHEN io.DocStatus = 'CL' THEN 1 ELSE 0 END) AS Closed_Count,
                       SUM(CASE WHEN io.DocStatus = 'VO' THEN 1 ELSE 0 END) AS Voided_Count,
                       SUM(CASE WHEN io.DocStatus = 'RE' THEN 1 ELSE 0 END) AS Reversed_Count,
                       COUNT(*) AS Total_Count
                FROM M_InOut io
                INNER JOIN AD_User rep ON (rep.AD_User_ID = io.SalesRep_ID)
                WHERE io.IsActive = 'Y'
                  AND io.IsSOTrx = 'Y'
                  AND io.MovementType = 'C-'
                  AND COALESCE(io.IsReturnTrx, 'N') = 'N'
                  AND io.SalesRep_ID IS NOT NULL
                  AND io.AD_Client_ID = @AD_Client_ID
                  AND io.MovementDate >= @Date_From
                  AND io.MovementDate < @Date_To";

            // AddAccessSQL appends its predicate to the END of the given string,
            // so GROUP BY / ORDER BY are appended only afterwards.
            rawSql = MRole.GetDefault(ctx).AddAccessSQL(
                rawSql,
                "io",
                MRole.SQL_FULLYQUALIFIED,
                MRole.SQL_RO
            );

            rawSql += @"
                GROUP BY io.SalesRep_ID, " + VAS_UserNameSql.FullName("rep") + @"
                ORDER BY Total_Count DESC, Representative_Name ASC";

            List<object> items = new List<object>();
            IDataReader dr = null;

            try
            {
                dr = DB.ExecuteReader(rawSql, new SqlParameter[]
                {
                    new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                    new SqlParameter("@Date_From", SqlDbType.DateTime) { Value = dateFrom },
                    new SqlParameter("@Date_To", SqlDbType.DateTime) { Value = dateTo }
                });

                while (dr != null && dr.Read())
                {
                    items.Add(new
                    {
                        representativeId = Util.GetValueOfInt(dr["Representative_ID"]),
                        representativeName = Util.GetValueOfString(dr["Representative_Name"]),
                        inProgressCount = Util.GetValueOfInt(dr["In_Progress_Count"]),
                        draftCount = Util.GetValueOfInt(dr["Draft_Count"]),
                        completedCount = Util.GetValueOfInt(dr["Completed_Count"]),
                        closedCount = Util.GetValueOfInt(dr["Closed_Count"]), // VAS163 2026-11-30: Sr 75
                        voidedCount = Util.GetValueOfInt(dr["Voided_Count"]),
                        reversedCount = Util.GetValueOfInt(dr["Reversed_Count"]), // VAS163 2026-11-30: Sr 75/78
                        totalCount = Util.GetValueOfInt(dr["Total_Count"])
                    });
                }

                return Ok(new { items = items });
            }
            catch (Exception ex)
            {
                return Fail(ex.Message);
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }
        }

        /// <summary>
        /// One representative's delivery orders of the selected month for the
        /// drill-down modal: DO number, customer, date, raw document status and
        /// the derived value (actual line qty x linked sales-order line price)
        /// with the document currency's ISO code. Rows whose lines carry no
        /// sales-order link contribute zero value (never cost). Newest first.
        /// </summary>
        /// <param name="year">Calendar year of the selected month.</param>
        /// <param name="month">Calendar month (1-12).</param>
        /// <param name="representativeId">M_InOut.SalesRep_ID of the clicked row.</param>
        /// <returns>JSON { representativeId, representativeName, items[] }.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetRepresentativeOrders(int year = 0, int month = 0, int representativeId = 0)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;

            if (year < 1900 || year > 9999 || month < 1 || month > 12)
            {
                return Fail("Invalid month/year filter.");
            }
            if (representativeId <= 0)
            {
                return Fail("Representative is required.");
            }

            DateTime dateFrom = new DateTime(year, month, 1);
            DateTime dateTo = dateFrom.AddMonths(1);

            // The value aggregate is a correlated scalar subquery injected AFTER
            // the access SQL is applied: on roles with record-access rules
            // AddAccessSQL appends a predicate for every table alias it finds -
            // including the subquery's M_InOutLine / C_OrderLine aliases - to
            // the OUTER where-clause, where those aliases are out of scope
            // (ORA-00904). Logically it is the spec's per-DO
            // SUM(MovementQty * PriceActual) over the DO's active lines.
            // VAS163 2026-12-02: Sr 110/77 per DO the value in its SO currency (row) and in the base currency
            // (footer total) plus the SO currency id, all injected after AddAccessSQL.
            string rawSql = @"
                SELECT io.M_InOut_ID AS Delivery_Order_ID,
                       io.DocumentNo AS Delivery_Order_Number,
                       bp.Name AS Customer_Name,
                       io.MovementDate AS Document_Date,
                       io.DocStatus AS Document_Status,
                       COALESCE(__VAS_DO_LINE_VALUE__, 0) AS Delivery_Order_Value,
                       COALESCE(__VAS_DO_BASE_VALUE__, 0) AS Delivery_Order_Base,
                       __VAS_DO_CURRENCY__ AS Currency_ID
                FROM M_InOut io
                INNER JOIN C_BPartner bp ON (bp.C_BPartner_ID = io.C_BPartner_ID)
                WHERE io.IsActive = 'Y'
                  AND io.IsSOTrx = 'Y'
                  AND io.MovementType = 'C-'
                  AND COALESCE(io.IsReturnTrx, 'N') = 'N'
                  AND io.AD_Client_ID = @AD_Client_ID
                  AND io.SalesRep_ID = @SalesRep_ID
                  AND io.MovementDate >= @Date_From
                  AND io.MovementDate < @Date_To";

            rawSql = MRole.GetDefault(ctx).AddAccessSQL(
                rawSql,
                "io",
                MRole.SQL_FULLYQUALIFIED,
                MRole.SQL_RO
            );

            // VAS163 2026-11-30: Sr 77 DO value = movement qty x SO price per product UOM without tax, converted
            // to the base currency (same rule as the Shipping Method widget, 27-Nov).
            // VAS163 2026-12-02: Sr 110 the row value is in the DO's sales order (price list) currency; Sr 77 the
            // base-currency value (converted per DO before summing) is selected next to it for the footer total.
            int baseCurrencyId = GetBaseCurrencyId(ctx);
            rawSql = rawSql.Replace("__VAS_DO_LINE_VALUE__", BuildDoAmountSubquery(0));
            rawSql = rawSql.Replace("__VAS_DO_BASE_VALUE__", BuildDoAmountSubquery(baseCurrencyId));
            // DO currency = currency of its sales order (header link, else the order of its lines); base otherwise.
            rawSql = rawSql.Replace("__VAS_DO_CURRENCY__", @"COALESCE(
                    (SELECT hso.C_Currency_ID FROM C_Order hso WHERE hso.C_Order_ID = io.C_Order_ID),
                    (SELECT MAX(so.C_Currency_ID) FROM M_InOutLine iol
                      INNER JOIN C_OrderLine ol ON (ol.C_OrderLine_ID = iol.C_OrderLine_ID)
                      INNER JOIN C_Order so ON (so.C_Order_ID = ol.C_Order_ID)
                      WHERE iol.M_InOut_ID = io.M_InOut_ID AND iol.IsActive = 'Y'), " + baseCurrencyId + ")");

            rawSql += " ORDER BY io.MovementDate DESC, io.DocumentNo DESC";

            // The representative name for the modal title (same strict source:
            // the id IS M_InOut.SalesRep_ID, resolved through AD_User).
            string representativeName = Util.GetValueOfString(DB.ExecuteScalar(
                "SELECT " + VAS_UserNameSql.FullName("u") + " FROM AD_User u WHERE u.AD_User_ID=@Rep_ID",
                new SqlParameter[] { new SqlParameter("@Rep_ID", representativeId) }, null));

            // VAS163 2026-11-30: Sr 77 every value is in the base currency (accounting schema 1); the session
            // currency only when the tenant has no accounting schema currency.
            int displayCurrencyId = baseCurrencyId > 0 ? baseCurrencyId : ctx.GetContextAsInt("$C_Currency_ID");
            string defaultCurrencyIso = "";
            string defaultCurrencySymbol = "";
            int defaultCurrencyPrecision = 2;
            DataSet curDs = DB.ExecuteDataset(
                @"SELECT c.ISO_Code, c.CurSymbol, c.StdPrecision FROM C_Currency c WHERE c.C_Currency_ID=@Currency_ID",
                new SqlParameter[] { new SqlParameter("@Currency_ID", displayCurrencyId) }, null);
            if (curDs != null && curDs.Tables.Count > 0 && curDs.Tables[0].Rows.Count > 0)
            {
                DataRow curRow = curDs.Tables[0].Rows[0];
                defaultCurrencyIso = Util.GetValueOfString(curRow["ISO_Code"]);
                defaultCurrencySymbol = Util.GetValueOfString(curRow["CurSymbol"]);
                defaultCurrencyPrecision = Util.GetValueOfInt(curRow["StdPrecision"]);
            }

            List<object> items = new List<object>();
            decimal totalBaseValue = 0;
            // VAS163 2026-12-02: Sr 110 ISO / symbol / precision per DO currency, read once per distinct currency.
            Dictionary<int, object[]> rowCurrencies = new Dictionary<int, object[]>();
            rowCurrencies[displayCurrencyId] = new object[] { defaultCurrencyIso, defaultCurrencySymbol, defaultCurrencyPrecision };
            IDataReader dr = null;

            try
            {
                dr = DB.ExecuteReader(rawSql, new SqlParameter[]
                {
                    new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()),
                    new SqlParameter("@SalesRep_ID", representativeId),
                    new SqlParameter("@Date_From", SqlDbType.DateTime) { Value = dateFrom },
                    new SqlParameter("@Date_To", SqlDbType.DateTime) { Value = dateTo }
                });

                while (dr != null && dr.Read())
                {
                    DateTime? documentDate = Util.GetValueOfDateTime(dr["Document_Date"]);
                    // VAS163 2026-12-04: Sr 117 each DO value is rounded to its currency precision before it is added
                    // to the footer total: the unrounded values (tax-inclusive orders give e.g. 189.5729411765) made
                    // the decimals of the total differ from the sum of the values shown in the rows.
                    int rowCurrencyId = Util.GetValueOfInt(dr["Currency_ID"]);
                    object[] rc;
                    if (!rowCurrencies.TryGetValue(rowCurrencyId, out rc))
                    {
                        rc = LookupCurrency(rowCurrencyId);
                        rowCurrencies[rowCurrencyId] = rc;
                    }
                    decimal rawValue = Util.GetValueOfDecimal(dr["Delivery_Order_Value"]);
                    decimal rawBase = Util.GetValueOfDecimal(dr["Delivery_Order_Base"]);
                    decimal shownValue = Math.Round(rawValue, (int)rc[2], MidpointRounding.AwayFromZero);
                    // VAS163 2026-12-04: Sr 117 the footer adds the value SHOWN in the row converted to the base currency:
                    // the shown value (rounded in the order currency) times the DO's own rate (base / document value).
                    // Converting the unrounded value (e.g. $1,137.4435 -> 113,744.35) made the total differ from the rows.
                    decimal baseValue = rawValue != 0m ? shownValue * (rawBase / rawValue) : rawBase;
                    totalBaseValue += Math.Round(baseValue, defaultCurrencyPrecision, MidpointRounding.AwayFromZero);

                    items.Add(new
                    {
                        deliveryOrderId = Util.GetValueOfInt(dr["Delivery_Order_ID"]),
                        deliveryOrderNumber = Util.GetValueOfString(dr["Delivery_Order_Number"]),
                        customerName = Util.GetValueOfString(dr["Customer_Name"]),
                        documentDate = documentDate.HasValue ? documentDate.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "",
                        documentStatus = Util.GetValueOfString(dr["Document_Status"]),
                        // VAS163 2026-12-02: Sr 110 value in the DO's sales order (price list) currency.
                        // VAS163 2026-12-04: Sr 117 rounded to the row currency precision (same figure as shown).
                        value = shownValue,
                        currencyIso = (string)rc[0],
                        currencySymbol = (string)rc[1],
                        currencyPrecision = (int)rc[2]
                    });
                }

                return Ok(new
                {
                    representativeId = representativeId,
                    representativeName = representativeName,
                    items = items,
                    // VAS163 2026-12-02: Sr 77 footer total = sum of the per-DO base-currency values.
                    totalValue = totalBaseValue,
                    // VAS163 2026-11-30: Sr 77 the (base) currency of the footer total.
                    currency = new { iso = defaultCurrencyIso, symbol = defaultCurrencySymbol, precision = defaultCurrencyPrecision }
                });
            }
            catch (Exception ex)
            {
                return Fail(ex.Message);
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }
        }

        /// <summary>
        /// VAS163 2026-11-30: Sr 77 computed DO value, correlated to the outer M_InOut alias "io": the sum over the
        /// DO's active lines of MovementQty (product UOM) x the SO line price per product UOM without tax
        /// (PriceActual * QtyEntered / QtyOrdered; on a tax-inclusive order - totals-based rule:
        /// 2 * (GrandTotal - TotalLines) &lt; SUM(C_OrderTax.TaxAmt) - reduced by the net / gross ratio of the
        /// line's tax), converted from the SO currency to the base currency with the SO's conversion type and
        /// COALESCE(DateAcct, DateOrdered). A missing rate gives 0, as in the other SO / DO widgets; a DO line
        /// without an SO line contributes 0. Injected after AddAccessSQL (its aliases must not reach it).
        /// </summary>
        /// <param name="baseCurrencyId">Base currency (accounting schema 1 of the tenant); 0 = no conversion.</param>
        /// <returns>Scalar sub query text.</returns>
        private static string BuildDoAmountSubquery(int baseCurrencyId)
        {
            string uomPriceSql = "(CASE WHEN COALESCE(ol.QtyOrdered, 0) <> 0 AND COALESCE(ol.QtyEntered, 0) <> 0 " +
                                 "THEN ol.PriceActual * ol.QtyEntered / ol.QtyOrdered ELSE COALESCE(ol.PriceActual, 0) END)";
            string netPriceSql = @"(CASE WHEN 2 * (COALESCE(so.GrandTotal, 0) - COALESCE(so.TotalLines, 0)) <
                                 (SELECT COALESCE(SUM(COALESCE(ot.TaxAmt, 0)), 0) FROM C_OrderTax ot
                                   WHERE ot.C_Order_ID = so.C_Order_ID AND ot.IsActive = 'Y')
                            THEN " + uomPriceSql + @" * COALESCE(1 -
                                 (SELECT COALESCE(SUM(COALESCE(otx.TaxAmt, 0)), 0) FROM C_OrderTax otx
                                   WHERE otx.C_Order_ID = so.C_Order_ID AND otx.C_Tax_ID = ol.C_Tax_ID AND otx.IsActive = 'Y')
                                 / NULLIF((SELECT SUM(olx.LineNetAmt) FROM C_OrderLine olx
                                            WHERE olx.C_Order_ID = so.C_Order_ID AND olx.C_Tax_ID = ol.C_Tax_ID AND olx.IsActive = 'Y'), 0), 1)
                            ELSE " + uomPriceSql + @" END)";
            string amountSql = "COALESCE(iol.MovementQty, 0) * " + netPriceSql;
            string convertedSql = baseCurrencyId > 0
                ? "(CASE WHEN so.C_Currency_ID = " + baseCurrencyId + " THEN " + amountSql + " " +
                  "ELSE COALESCE(currencyConvert(" + amountSql + ", so.C_Currency_ID, " + baseCurrencyId + ", " +
                  "COALESCE(so.DateAcct, so.DateOrdered), so.C_ConversionType_ID, so.AD_Client_ID, so.AD_Org_ID), 0) END)"
                : amountSql;

            // VAS163 2026-12-02: Sr 110 rounded to 10 decimals - the unconverted (SO currency) value of a tax-inclusive
            // order keeps the full division precision, which the data reader cannot cast to decimal
            return @"
            (SELECT COALESCE(ROUND(SUM(" + convertedSql + @"), 10), 0)
             FROM M_InOutLine iol
             INNER JOIN C_OrderLine ol ON (ol.C_OrderLine_ID = iol.C_OrderLine_ID)
             INNER JOIN C_Order so ON (so.C_Order_ID = ol.C_Order_ID)
             WHERE iol.M_InOut_ID = io.M_InOut_ID AND iol.IsActive = 'Y')";
        }

        /// <summary>VAS163 2026-12-02: Sr 110 { ISO_Code, CurSymbol, StdPrecision } of a currency; empties / 2 if unavailable.</summary>
        /// <param name="currencyId">C_Currency_ID.</param>
        /// <returns>object[] { iso, symbol, precision }.</returns>
        private static object[] LookupCurrency(int currencyId)
        {
            string iso = "";
            string symbol = "";
            int precision = 2;
            if (currencyId > 0)
            {
                DataSet ds = DB.ExecuteDataset(
                    @"SELECT c.ISO_Code, c.CurSymbol, c.StdPrecision FROM C_Currency c WHERE c.C_Currency_ID=@Currency_ID",
                    new SqlParameter[] { new SqlParameter("@Currency_ID", currencyId) }, null);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    DataRow row = ds.Tables[0].Rows[0];
                    iso = Util.GetValueOfString(row["ISO_Code"]);
                    symbol = Util.GetValueOfString(row["CurSymbol"]);
                    precision = Util.GetValueOfInt(row["StdPrecision"]);
                }
            }
            return new object[] { iso, symbol, precision };
        }

        /// <summary>VAS163 2026-11-30: Sr 77 base currency = currency of the tenant's accounting schema 1.</summary>
        /// <param name="ctx">Context.</param>
        /// <returns>C_Currency_ID or 0.</returns>
        private static int GetBaseCurrencyId(Ctx ctx)
        {
            if (ctx == null) { return 0; }
            return Util.GetValueOfInt(DB.ExecuteScalar(@"
                SELECT cs.C_Currency_ID
                  FROM AD_ClientInfo ci
                 INNER JOIN C_AcctSchema cs ON (cs.C_AcctSchema_ID = ci.C_AcctSchema1_ID)
                 WHERE ci.AD_Client_ID = @AD_Client_ID",
                new[] { new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID()) }, null));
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
