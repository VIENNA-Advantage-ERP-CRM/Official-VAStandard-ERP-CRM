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
    /// Module Name : VAS_147_DeliveryStatusMixWidget (Delivery Order dashboard)
    /// Purpose     : Backend for the 4x2 "Delivery Orders Status Mix" analytics
    ///               widget. For a selected Month + Year it groups outbound
    ///               customer Delivery Orders (M_InOut, IsSOTrx 'Y', MovementType
    ///               'C-') by sales representative (SalesRep_ID -> AD_User.Name)
    ///               and buckets each rep's document counts into four status
    ///               segments - In Progress (IP/WC/IN), Draft (DR), Completed
    ///               (CO/CL) and Voided (VO/RE) - with a per-rep total. Clicking
    ///               a rep opens a drill-down list of that rep's Delivery Orders
    ///               for the period with a computed value (sum of line
    ///               MovementQty * C_OrderLine.PriceActual - no dependency on any
    ///               optional amount column). Read-only: creates nothing. MRole
    ///               is applied to the primary fetched table (M_InOut) on every
    ///               read; all input is parameterized; the SQL uses only ANSI
    ///               constructs (EXTRACT, CASE, COUNT, OFFSET/FETCH) and never
    ///               COALESCEs the (possibly national-character) rep/customer
    ///               name against a literal, so it runs unchanged on Oracle and
    ///               PostgreSQL.
    /// Widget number 147.
    /// Chronological development:
    ///   &lt;EmpCode&gt;   2026-07-22 Created
    ///   VAS163      2026-12-09 Drill-down total added DO values of different currencies. Each DO's
    ///                          value is now also converted to the base currency (accounting schema 1)
    ///                          per DO before summing, like VAS_143 / VAS_145 / VAS_154; the total is
    ///                          shown in the base currency. DO values are without tax (Sales Order window's
    ///                          Sub Total rule, as VAS_282).
    ///   VAS163      2026-12-14 Representative shown with first and last name (VAS_UserNameSql.FullName).
    /// </summary>
    public class VAS_147_DeliveryStatusMixWidgetController : Controller
    {
        // Bucketed statuses only, so a rep's total equals the sum of the four
        // segments (unbucketed statuses such as Approved/Waiting-Payment are
        // excluded from this status-mix view).
        private const string BucketedStatuses = "('IP','WC','IN','DR','CO','CL','VO','RE')";

        /// <summary>
        /// Status-mix rows (per rep, four status buckets + total) for a period,
        /// plus the list of years that have Delivery Order activity.
        /// </summary>
        /// <param name="month">1-12; defaults to the current month when &lt;= 0.</param>
        /// <param name="year">4-digit year; defaults to the current year when &lt;= 0.</param>
        /// <returns>JSON { years[], month, year, rows[] }.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetStatusMix(int month = 0, int year = 0)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }
            Ctx ctx = Session["ctx"] as Ctx;

            DateTime today = DateTime.Today;
            if (month <= 0 || month > 12) { month = today.Month; }
            if (year <= 0) { year = today.Year; }

            try
            {
                List<int> years = GetYears(ctx, today.Year);

                // Half-open month window (>= first day of the month, < first day of
                // the next month), bound as DateTime params. Portable across Oracle
                // and PostgreSQL - no EXTRACT/TRUNC on the filtered column.
                DateTime dateFrom = new DateTime(year, month, 1);
                DateTime dateTo = dateFrom.AddMonths(1);

                string rawSql = @"
                    SELECT io.SalesRep_ID AS Rep_ID, " + VAS_UserNameSql.FullName("u") + @" AS Rep_Name,
                        SUM(CASE WHEN io.DocStatus IN ('IP','WC','IN') THEN 1 ELSE 0 END) AS In_Progress,
                        SUM(CASE WHEN io.DocStatus = 'DR' THEN 1 ELSE 0 END) AS Draft,
                        SUM(CASE WHEN io.DocStatus IN ('CO','CL') THEN 1 ELSE 0 END) AS Completed,
                        SUM(CASE WHEN io.DocStatus IN ('VO','RE') THEN 1 ELSE 0 END) AS Voided,
                        COUNT(*) AS Total_Count
                    FROM M_InOut io
                    LEFT JOIN AD_User u ON u.AD_User_ID = io.SalesRep_ID
                    WHERE io.IsActive = 'Y'
                      AND io.IsSOTrx = 'Y'
                      AND io.MovementType = 'C-'
                      AND io.DocStatus IN " + BucketedStatuses + @"
                      AND io.MovementDate >= @Date_From
                      AND io.MovementDate < @Date_To";

                // AddAccessSQL appends its access predicate to the END of the string,
                // so it must run on the SELECT...WHERE BEFORE the GROUP BY is attached
                // - otherwise the predicate lands after GROUP BY (ORA-00907).
                rawSql = MRole.GetDefault(ctx).AddAccessSQL(rawSql, "io", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                rawSql += " GROUP BY io.SalesRep_ID, " + VAS_UserNameSql.FullName("u");

                string sql = @"
                    SELECT Mix.Rep_ID, Mix.Rep_Name, Mix.In_Progress, Mix.Draft, Mix.Completed, Mix.Voided, Mix.Total_Count
                    FROM ( " + rawSql + @" ) Mix
                    ORDER BY Mix.Total_Count DESC, Mix.Rep_Name ASC";

                List<object> rows = new List<object>();
                IDataReader dr = null;
                try
                {
                    dr = DB.ExecuteReader(sql, new SqlParameter[]
                    {
                        new SqlParameter("@Date_From", SqlDbType.DateTime) { Value = dateFrom },
                        new SqlParameter("@Date_To", SqlDbType.DateTime) { Value = dateTo }
                    });
                    while (dr != null && dr.Read())
                    {
                        string repName = Util.GetValueOfString(dr["Rep_Name"]);
                        rows.Add(new
                        {
                            repId = Util.GetValueOfInt(dr["Rep_ID"]),
                            repName = string.IsNullOrEmpty(repName) ? "" : repName,
                            inProgress = Util.GetValueOfInt(dr["In_Progress"]),
                            draft = Util.GetValueOfInt(dr["Draft"]),
                            completed = Util.GetValueOfInt(dr["Completed"]),
                            voided = Util.GetValueOfInt(dr["Voided"]),
                            total = Util.GetValueOfInt(dr["Total_Count"])
                        });
                    }
                }
                finally
                {
                    if (dr != null) { dr.Close(); dr.Dispose(); }
                }

                return Ok(new { years = years, month = month, year = year, rows = rows });
            }
            catch (Exception ex)
            {
                return Fail(ex.Message);
            }
        }

        /// <summary>
        /// Drill-down: the Delivery Orders for one rep in a given period, each
        /// with a computed value without tax (VAS163 2026-12-09: shipped qty x order line amount without
        /// tax and surcharge / ordered qty; was MovementQty * C_OrderLine.PriceActual).
        /// </summary>
        /// <param name="repId">SalesRep_ID; 0 means the unassigned (null rep) bucket.</param>
        /// <param name="month">1-12.</param>
        /// <param name="year">4-digit year.</param>
        /// <returns>JSON { rows[], totalValue }.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetRepDeliveryOrders(int repId, int month, int year)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }
            Ctx ctx = Session["ctx"] as Ctx;
            if (month <= 0 || month > 12 || year <= 0) { return Fail("Invalid period."); }

            string repFilter = repId > 0 ? " AND io.SalesRep_ID = @Rep_ID " : " AND io.SalesRep_ID IS NULL ";

            // Half-open month window (portable, no EXTRACT on the filtered column).
            DateTime dateFrom = new DateTime(year, month, 1);
            DateTime dateTo = dateFrom.AddMonths(1);

            // The DO value is a correlated subquery injected AFTER AddAccessSQL: with
            // SQL_FULLYQUALIFIED, AddAccessSQL would otherwise append predicates for
            // the subquery's M_InOutLine/C_OrderLine aliases to the OUTER where-clause
            // where they are out of scope (ORA-00904).
            string sql = @"
                SELECT io.DocumentNo, bp.Name AS Customer_Name, io.MovementDate, io.DocStatus,
                    COALESCE(__DO_VALUE__, 0) AS DO_Value,
                    COALESCE(__DO_BASE_VALUE__, 0) AS DO_Base_Value,
                    __DO_CURRENCY__ AS Currency_Id
                FROM M_InOut io
                LEFT JOIN C_BPartner bp ON bp.C_BPartner_ID = io.C_BPartner_ID
                WHERE io.IsActive = 'Y'
                  AND io.IsSOTrx = 'Y'
                  AND io.MovementType = 'C-'
                  AND io.DocStatus IN " + BucketedStatuses + @"
                  AND io.MovementDate >= @Date_From
                  AND io.MovementDate < @Date_To "
                  + repFilter;

            sql = MRole.GetDefault(ctx).AddAccessSQL(sql, "io", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

            // VAS163 2026-12-09: a DO line is valued without tax by the Sales Order window's Sub Total rule, as
            // VAS_282's dispatch value: shipped qty x (order line amount - tax - surcharge when the SO's prices
            // include tax) / ordered qty. MovementQty * PriceActual kept the tax and surcharge in on such orders.
            string lineAmt = "(iol.MovementQty * (COALESCE(ol.LineNetAmt, 0) - CASE WHEN COALESCE(so.IsTaxIncluded, 'N') = 'Y' " +
                "THEN COALESCE(ol.TaxAmt, 0) + COALESCE(ol.SurchargeAmt, 0) ELSE 0 END) / NULLIF(ol.QtyOrdered, 0))";
            sql = sql.Replace("__DO_VALUE__", @"(
                     SELECT SUM(" + lineAmt + @")
                     FROM M_InOutLine iol
                     LEFT OUTER JOIN C_OrderLine ol ON (ol.C_OrderLine_ID = iol.C_OrderLine_ID)
                     LEFT OUTER JOIN C_Order so ON (so.C_Order_ID = ol.C_Order_ID)
                     WHERE iol.M_InOut_ID = io.M_InOut_ID AND iol.IsActive = 'Y')");
            // VAS163 2026-11-12: the linked order's currency, injected after AddAccessSQL like the value.
            sql = sql.Replace("__DO_CURRENCY__", @"(SELECT o.C_Currency_ID FROM C_Order o WHERE o.C_Order_ID = io.C_Order_ID)");
            // VAS163 2026-12-09: the same value converted per DO line from its sales order's currency to the
            // base currency (accounting schema 1; the session currency when the tenant has none) with the SO's
            // conversion type and COALESCE(DateAcct, DateOrdered), as VAS_145 / VAS_154 do. A missing rate
            // gives 0. The modal total sums this, so it never adds amounts of different currencies.
            int baseCurrencyId = 0;
            try { baseCurrencyId = GetBaseCurrencyId(ctx); }
            catch (Exception) { baseCurrencyId = 0; } // falls back to the session currency below, no HTTP 500
            if (baseCurrencyId <= 0) { baseCurrencyId = ctx.GetContextAsInt("$C_Currency_ID"); }
            string baseAmt = baseCurrencyId > 0
                ? "(CASE WHEN so.C_Currency_ID = " + baseCurrencyId + " THEN " + lineAmt + " " +
                  "ELSE COALESCE(currencyConvert(" + lineAmt + ", so.C_Currency_ID, " + baseCurrencyId + ", " +
                  "COALESCE(so.DateAcct, so.DateOrdered), so.C_ConversionType_ID, so.AD_Client_ID, so.AD_Org_ID), 0) END)"
                : lineAmt;
            sql = sql.Replace("__DO_BASE_VALUE__", @"(
                     SELECT SUM(" + baseAmt + @")
                     FROM M_InOutLine iol
                     LEFT OUTER JOIN C_OrderLine ol ON (ol.C_OrderLine_ID = iol.C_OrderLine_ID)
                     LEFT OUTER JOIN C_Order so ON (so.C_Order_ID = ol.C_Order_ID)
                     WHERE iol.M_InOut_ID = io.M_InOut_ID AND iol.IsActive = 'Y')");

            sql += " ORDER BY io.MovementDate DESC, io.DocumentNo DESC";

            List<SqlParameter> parameters = new List<SqlParameter>();
            parameters.Add(new SqlParameter("@Date_From", SqlDbType.DateTime) { Value = dateFrom });
            parameters.Add(new SqlParameter("@Date_To", SqlDbType.DateTime) { Value = dateTo });
            if (repId > 0) { parameters.Add(new SqlParameter("@Rep_ID", repId)); }

            List<object> rows = new List<object>();
            decimal totalValue = 0;
            Dictionary<int, object[]> curCache = new Dictionary<int, object[]>(); // VAS163 2026-11-12
            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, parameters.ToArray());
                while (dr != null && dr.Read())
                {
                    decimal value = Util.GetValueOfDecimal(dr["DO_Value"]);
                    // VAS163 2026-12-09: the total sums the base-currency value, not the order-currency one.
                    totalValue += Util.GetValueOfDecimal(dr["DO_Base_Value"]);
                    DateTime? d = Util.GetValueOfDateTime(dr["MovementDate"]);
                    int curId = Util.GetValueOfInt(dr["Currency_Id"]);
                    if (!curCache.ContainsKey(curId)) { curCache[curId] = LookupCurrency(curId); }
                    object[] cur = curCache[curId];
                    rows.Add(new
                    {
                        documentNo = Util.GetValueOfString(dr["DocumentNo"]),
                        customerName = Util.GetValueOfString(dr["Customer_Name"]),
                        movementDate = d.HasValue ? d.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "",
                        docStatus = Util.GetValueOfString(dr["DocStatus"]),
                        value = value,
                        currencyIso = (string)cur[0],
                        currencySymbol = (string)cur[1],
                        currencyPrecision = (int)cur[2]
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

            // VAS163 2026-12-09: currency = the base currency totalValue is in.
            return Ok(new { rows = rows, totalValue = totalValue, currency = GetCurrencyInfo(baseCurrencyId) });
        }

        /// <summary>
        /// The currency of the modal total (the base currency) as ISO code +
        /// symbol + precision, so the modal shows amounts in the tenant's real
        /// currency instead of a hardcoded rupee. Returns empties if unavailable.
        /// </summary>
        /// <param name="currencyId">VAS163 2026-12-09: base currency (accounting schema 1, else session currency).</param>
        private object GetCurrencyInfo(int currencyId)
        {
            // VAS163 2026-11-12: StdPrecision sent too (the modal showed 0 decimals).
            object[] cur = LookupCurrency(currencyId);
            return new { iso = (string)cur[0], symbol = (string)cur[1], precision = (int)cur[2] };
        }

        /// <summary>VAS163 2026-12-09: base currency = currency of the tenant's accounting schema 1 (as VAS_145).</summary>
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

        /// <summary>VAS163 2026-11-12: { ISO_Code, CurSymbol, StdPrecision } of a currency; empties / 2 if unavailable.</summary>
        private object[] LookupCurrency(int currencyId)
        {
            string iso = "";
            string symbol = "";
            int precision = 2;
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
            return new object[] { iso, symbol, precision };
        }

        /// <summary>Distinct years with Delivery Order activity (desc), with the current year guaranteed present.</summary>
        private List<int> GetYears(Ctx ctx, int currentYear)
        {
            // VAS163 2026-12-07: EXTRACT(YEAR FROM ...) sits in an outer query, not in the string
            // passed to AddAccessSQL - its FROM keyword in the SELECT list made AccessSqlParser
            // misread the main table ("TableName not correctly parsed", no record access on M_InOut).
            // The ORDER BY is added only on the outer query, after AddAccessSQL.
            string sql = @"
                SELECT io.MovementDate
                FROM M_InOut io
                WHERE io.IsActive = 'Y' AND io.IsSOTrx = 'Y' AND io.MovementType = 'C-'
                  AND io.DocStatus IN " + BucketedStatuses + @"
                  AND io.MovementDate IS NOT NULL";
            sql = MRole.GetDefault(ctx).AddAccessSQL(sql, "io", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
            sql = "SELECT DISTINCT EXTRACT(YEAR FROM d.MovementDate) AS Yr FROM (" + sql + ") d ORDER BY Yr DESC";

            List<int> years = new List<int>();
            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, new SqlParameter[0]);
                while (dr != null && dr.Read())
                {
                    int y = Util.GetValueOfInt(dr["Yr"]);
                    if (y > 0) { years.Add(y); }
                }
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }

            if (!years.Contains(currentYear))
            {
                years.Add(currentYear);
                years.Sort();
                years.Reverse();
            }
            return years;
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
