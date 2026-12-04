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
using VIS.Filters;

namespace VAS.Controllers
{
    /// <summary>
    /// Module Name : VAS_143_DOInvoicingWidget (Delivery Order dashboard)
    /// Purpose     : Data endpoints for the 3x2 "DO Invoicing Status" widget -
    ///               period-scoped (Month/Quarter/FY) counts and values of
    ///               customer sales invoices linked to delivery orders (directly,
    ///               through the header C_Invoice_ID, through a line-level
    ///               M_InOutLine_ID, or through the Sales Order at header or line
    ///               level), bucketed Raised/Completed/Open, plus a coverage %
    ///               (invoiced value vs. period DO value) and a trend % vs the
    ///               prior equivalent period. The drill-down modal lists the
    ///               underlying invoices for one category+period, newest first,
    ///               server-paginated. Never loads raw invoice rows to compute the
    ///               summary - both endpoints are pure aggregate SQL. MRole is
    ///               applied to the primary fetched table (C_Invoice) on every
    ///               read; all input is parameterized; the SQL uses only
    ///               COALESCE / CASE / EXISTS / UNION (no NVL, DECODE, TRUNC,
    ///               TO_CHAR/EXTRACT for filtering, LIMIT/ROWNUM - pagination via
    ///               OFFSET/FETCH which both Oracle 12c+ and PostgreSQL support),
    ///               so it runs unchanged on Oracle and PostgreSQL. Every bind
    ///               parameter that repeats in the assembled SQL text uses a
    ///               uniquely-suffixed name with matching array entries in exact
    ///               left-to-right order (DB.ExecuteReader binds positionally, not
    ///               by name - see VAS_133's fix for the same class of bug).
    ///               DO value has no header total (M_InOut has none) so it is
    ///               derived per line from the linked C_OrderLine's per-unit
    ///               value (LineTotalAmt/QtyOrdered, falling back to LineNetAmt/
    ///               QtyOrdered, then PriceActual, then PriceEntered) times the
    ///               delivered MovementQty; a DO line with no linked order line
    ///               contributes 0 (cannot be derived without an order line).
    /// Widget number 143.
    /// Chronological development:
    ///   &lt;EmpCode&gt;   2026-07-21 Created
    ///   VAS163      2026-11-30 Sr 71-74 Source DO id per row, amounts without tax in the base currency,
    ///                          coverage % (DO value) removed with the widget's progress bar.
    ///   VAS163      2026-12-02 Sr 109 drill-down amount in the invoice currency (cards stay in the base currency).
    /// </summary>
    public class VAS_143_DOInvoicingWidgetController : Controller
    {
        private class PeriodBounds
        {
            public DateTime PeriodStart;
            public DateTime PeriodEnd;
            public DateTime PriorStart;
            public DateTime PriorEnd;
            public string PeriodLabel;
            public string TrendLabel;
        }

        /// <summary>
        /// Resolves the half-open [start, end) window for the requested period and
        /// its immediately-prior equivalent window. FY uses the client's active
        /// calendar (C_Year/C_Period, PeriodType='S') the same way the Top
        /// Vendors/Top Customers widgets resolve fiscal years; falls back to the
        /// calendar year if no calendar data is found for the client.
        /// </summary>
        private PeriodBounds ResolvePeriod(Ctx ctx, string period)
        {
            DateTime today = DateTime.Now.Date;

            if (string.Equals(period, "quarter", StringComparison.OrdinalIgnoreCase))
            {
                int qStartMonth = (((today.Month - 1) / 3) * 3) + 1;
                DateTime start = new DateTime(today.Year, qStartMonth, 1);
                DateTime end = start.AddMonths(3);
                return new PeriodBounds
                {
                    PeriodStart = start,
                    PeriodEnd = end,
                    PriorStart = start.AddMonths(-3),
                    PriorEnd = start,
                    PeriodLabel = "This Quarter",
                    TrendLabel = "vs prior quarter"
                };
            }

            if (string.Equals(period, "fy", StringComparison.OrdinalIgnoreCase))
            {
                PeriodBounds fy = ResolveFiscalYear(ctx, today);
                if (fy != null) { return fy; }
                // No calendar data for this client - fall back to calendar year.
                DateTime cyStart = new DateTime(today.Year, 1, 1);
                return new PeriodBounds
                {
                    PeriodStart = cyStart,
                    PeriodEnd = cyStart.AddYears(1),
                    PriorStart = cyStart.AddYears(-1),
                    PriorEnd = cyStart,
                    PeriodLabel = "FY " + today.Year,
                    TrendLabel = "vs prior year"
                };
            }

            // Default: Month.
            DateTime mStart = new DateTime(today.Year, today.Month, 1);
            return new PeriodBounds
            {
                PeriodStart = mStart,
                PeriodEnd = mStart.AddMonths(1),
                PriorStart = mStart.AddMonths(-1),
                PriorEnd = mStart,
                PeriodLabel = "This Month",
                TrendLabel = "vs prior month"
            };
        }

        /// <summary>Current and immediately-prior fiscal year bounds from the client's active calendar, or null if none configured.</summary>
        private PeriodBounds ResolveFiscalYear(Ctx ctx, DateTime today)
        {
            string sql = @"
                SELECT y.C_Year_ID AS YearId, y.FiscalYear AS FiscalYear,
                       MIN(p.StartDate) AS StartDate, MAX(p.EndDate) AS EndDate
                FROM AD_ClientInfo ci
                JOIN C_Year y ON (y.C_Calendar_ID = ci.C_Calendar_ID AND y.AD_Client_ID = ci.AD_Client_ID)
                JOIN C_Period p ON (p.C_Year_ID = y.C_Year_ID AND p.AD_Client_ID = y.AD_Client_ID)
                WHERE ci.AD_Client_ID = @AD_Client_ID
                  AND y.IsActive = 'Y'
                  AND p.IsActive = 'Y'
                  AND p.PeriodType = 'S'
                GROUP BY y.C_Year_ID, y.FiscalYear
                ORDER BY MIN(p.StartDate) DESC";

            List<Tuple<string, DateTime, DateTime>> years = new List<Tuple<string, DateTime, DateTime>>();
            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, new SqlParameter[]
                {
                    new SqlParameter("@AD_Client_ID", ctx.GetAD_Client_ID())
                });
                while (dr != null && dr.Read())
                {
                    DateTime? start = Util.GetValueOfDateTime(dr["StartDate"]);
                    DateTime? end = Util.GetValueOfDateTime(dr["EndDate"]);
                    if (!start.HasValue || !end.HasValue) { continue; }
                    years.Add(Tuple.Create(Util.GetValueOfString(dr["FiscalYear"]), start.Value, end.Value));
                }
            }
            finally
            {
                if (dr != null) { dr.Close(); dr.Dispose(); }
            }

            if (years.Count == 0) { return null; }

            int currentIdx = years.FindIndex(y => today >= y.Item2 && today < y.Item3.AddDays(1));
            if (currentIdx < 0) { currentIdx = 0; } // newest year first; default to most recent if today falls outside all ranges

            Tuple<string, DateTime, DateTime> current = years[currentIdx];
            DateTime priorStart, priorEnd;
            if (currentIdx + 1 < years.Count)
            {
                Tuple<string, DateTime, DateTime> prior = years[currentIdx + 1];
                priorStart = prior.Item2;
                priorEnd = current.Item2;
            }
            else
            {
                // No earlier configured year - use an equal-length window immediately before this one.
                TimeSpan span = current.Item3 - current.Item2;
                priorStart = current.Item2 - span;
                priorEnd = current.Item2;
            }

            return new PeriodBounds
            {
                PeriodStart = current.Item2,
                PeriodEnd = current.Item3.AddDays(1),
                PriorStart = priorStart,
                PriorEnd = priorEnd,
                PeriodLabel = "FY " + current.Item1,
                TrendLabel = "vs prior year"
            };
        }

        /// <summary>
        /// Period summary: Raised / Completed / Open counts + values, DO count,
        /// coverage %, trend % vs the prior equivalent period. Pure aggregate SQL -
        /// never loads raw invoice rows.
        /// </summary>
        /// <param name="period">month | quarter | fy</param>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetSummary(string period = "month")
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;
            period = NormalizePeriod(period);
            PeriodBounds bounds = ResolvePeriod(ctx, period);

            // base_invoice and do_line_value each read their primary table (C_Invoice /
            // M_InOut) directly, so MRole is applied to each individually before they
            // are spliced into the combined WITH clause below - AddAccessSQL appends
            // its predicate to the END of the string it's given, so each call happens
            // on a WHERE-only block, with anything that must follow (GROUP BY) appended
            // afterward. Every :period_start / :period_end / :prior_start / :prior_end
            // in the prompt's reference SQL is given a UNIQUE suffixed name here,
            // counted in the exact left-to-right order it appears below, with a
            // matching SqlParameter array (DB.ExecuteReader binds positionally).
            // VAS163 2026-11-30: Sr 72/73 the invoice columns needed for the amount without tax in the base currency.
            string baseInvoiceSql = @"
                    SELECT i.C_Invoice_ID, i.DocumentNo, i.DateInvoiced, i.GrandTotal, i.TotalLines,
                           i.VA009_OpenAmount, i.VA009_PaidAmount, i.IsPaid,
                           i.C_Order_ID, i.C_BPartner_ID, i.C_Currency_ID,
                           i.DateAcct, i.C_ConversionType_ID, i.AD_Client_ID, i.AD_Org_ID,
                           i.IsTaxIncluded
                    FROM C_Invoice i
                    JOIN C_DocType dt ON (dt.C_DocType_ID = i.C_DocType_ID AND dt.IsActive = 'Y')
                    WHERE i.IsActive = 'Y'
                      AND i.IsSOTrx = 'Y'
                      AND i.DocStatus IN ('CO', 'CL')
                      AND COALESCE(i.IsReturnTrx, 'N') = 'N'
                      AND COALESCE(dt.DocBaseType, 'X') NOT IN ('ARC', 'APC')
                      AND i.AD_Client_ID = @AD_Client_ID1
                      AND i.DateInvoiced >= @PriorStart1
                      AND i.DateInvoiced <  @PeriodEnd1";
            baseInvoiceSql = MRole.GetDefault(ctx).AddAccessSQL(baseInvoiceSql, "i", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

            // VAS163 2026-11-30: Sr 74 the coverage bar (invoiced vs DO value) is removed, so the DO value is no
            // longer derived from the lines; only the DO count of the period is needed (one row per DO header).
            string doLineValueSql = @"
                    SELECT io.M_InOut_ID
                    FROM M_InOut io
                    WHERE io.IsActive = 'Y'
                      AND io.IsSOTrx = 'Y'
                      AND io.MovementType = 'C-'
                      AND io.DocStatus IN ('CO', 'CL')
                      AND io.AD_Client_ID = @AD_Client_ID2
                      AND io.MovementDate >= @PeriodStart1
                      AND io.MovementDate <  @PeriodEnd2";
            doLineValueSql = MRole.GetDefault(ctx).AddAccessSQL(doLineValueSql, "io", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

            int baseCurrencyId = GetBaseCurrencyId(ctx);

            string sql = @"
                WITH base_invoice AS (
                " + baseInvoiceSql + @"
                ),
                " + BuildInvoiceAmountCtes(baseCurrencyId) + @",
                do_invoice_link AS (
                    SELECT DISTINCT bi.C_Invoice_ID, io.M_InOut_ID, io.C_Order_ID, 'DO' AS LinkType
                    FROM base_invoice bi
                    JOIN M_InOut io ON (io.C_Invoice_ID = bi.C_Invoice_ID AND io.IsActive='Y' AND io.IsSOTrx='Y' AND io.MovementType='C-' AND io.DocStatus IN ('CO','CL'))
                    UNION
                    SELECT DISTINCT bi.C_Invoice_ID, io.M_InOut_ID, io.C_Order_ID, 'DO' AS LinkType
                    FROM base_invoice bi
                    JOIN C_InvoiceLine il ON (il.C_Invoice_ID = bi.C_Invoice_ID AND il.IsActive='Y')
                    JOIN M_InOutLine iol ON (iol.M_InOutLine_ID = il.M_InOutLine_ID AND iol.IsActive='Y')
                    JOIN M_InOut io ON (io.M_InOut_ID = iol.M_InOut_ID AND io.IsActive='Y' AND io.IsSOTrx='Y' AND io.MovementType='C-' AND io.DocStatus IN ('CO','CL'))
                    UNION
                    SELECT DISTINCT bi.C_Invoice_ID, io.M_InOut_ID, io.C_Order_ID, 'SO' AS LinkType
                    FROM base_invoice bi
                    JOIN M_InOut io ON (io.C_Order_ID = bi.C_Order_ID AND io.IsActive='Y' AND io.IsSOTrx='Y' AND io.MovementType='C-' AND io.DocStatus IN ('CO','CL'))
                    WHERE bi.C_Order_ID IS NOT NULL
                    UNION
                    SELECT DISTINCT bi.C_Invoice_ID, io.M_InOut_ID, ol.C_Order_ID, 'SO' AS LinkType
                    FROM base_invoice bi
                    JOIN C_InvoiceLine il ON (il.C_Invoice_ID = bi.C_Invoice_ID AND il.IsActive='Y' AND il.C_OrderLine_ID IS NOT NULL)
                    JOIN C_OrderLine ol ON (ol.C_OrderLine_ID = il.C_OrderLine_ID AND ol.IsActive='Y')
                    JOIN M_InOutLine iol ON (iol.C_OrderLine_ID = il.C_OrderLine_ID AND iol.IsActive='Y')
                    JOIN M_InOut io ON (io.M_InOut_ID = iol.M_InOut_ID AND io.IsActive='Y' AND io.IsSOTrx='Y' AND io.MovementType='C-' AND io.DocStatus IN ('CO','CL'))
                ),
                linked_invoice AS (
                    SELECT DISTINCT bi.C_Invoice_ID, bi.DocumentNo, bi.DateInvoiced, bi.IsPaid, ia.NetBase, ia.OpenBase
                    FROM base_invoice bi
                    JOIN do_invoice_link l ON (l.C_Invoice_ID = bi.C_Invoice_ID)
                    JOIN invoice_amt ia ON (ia.C_Invoice_ID = bi.C_Invoice_ID)
                ),
                do_line_value AS (
                " + doLineValueSql + @"
                ),
                do_summary AS (
                    SELECT COUNT(*) AS DOCount
                    FROM do_line_value
                ),
                invoice_stats AS (
                    SELECT
                        COALESCE(SUM(CASE WHEN DateInvoiced >= @PeriodStart2 AND DateInvoiced < @PeriodEnd3 THEN 1 ELSE 0 END), 0) AS RaisedCount,
                        COALESCE(SUM(CASE WHEN DateInvoiced >= @PeriodStart3 AND DateInvoiced < @PeriodEnd4 THEN COALESCE(NetBase, 0) ELSE 0 END), 0) AS RaisedValue,
                        COALESCE(SUM(CASE WHEN DateInvoiced >= @PeriodStart4 AND DateInvoiced < @PeriodEnd5 AND COALESCE(IsPaid, 'N') = 'Y' THEN 1 ELSE 0 END), 0) AS CompletedCount,
                        COALESCE(SUM(CASE WHEN DateInvoiced >= @PeriodStart5 AND DateInvoiced < @PeriodEnd6 AND COALESCE(IsPaid, 'N') = 'Y' THEN COALESCE(NetBase, 0) ELSE 0 END), 0) AS CompletedValue,
                        COALESCE(SUM(CASE WHEN DateInvoiced >= @PeriodStart6 AND DateInvoiced < @PeriodEnd7 AND COALESCE(IsPaid, 'N') <> 'Y' THEN 1 ELSE 0 END), 0) AS OpenCount,
                        COALESCE(SUM(CASE WHEN DateInvoiced >= @PeriodStart7 AND DateInvoiced < @PeriodEnd8 AND COALESCE(IsPaid, 'N') <> 'Y'
                            THEN COALESCE(OpenBase, 0)
                            ELSE 0
                        END), 0) AS OpenValue,
                        COALESCE(SUM(CASE WHEN DateInvoiced >= @PriorStart2 AND DateInvoiced < @PriorEnd1 THEN 1 ELSE 0 END), 0) AS PriorRaisedCount
                    FROM linked_invoice
                )
                SELECT
                    s.RaisedCount AS raised_count, s.RaisedValue AS raised_value,
                    s.CompletedCount AS completed_count, s.CompletedValue AS completed_value,
                    s.OpenCount AS open_count, s.OpenValue AS open_value,
                    d.DOCount AS do_count,
                    CASE
                        WHEN s.PriorRaisedCount = 0 THEN NULL
                        ELSE ROUND(((s.RaisedCount - s.PriorRaisedCount) * 100.0) / s.PriorRaisedCount)
                    END AS trend_pct
                FROM invoice_stats s
                CROSS JOIN do_summary d";

            List<SqlParameter> parameters = new List<SqlParameter>
            {
                new SqlParameter("@AD_Client_ID1", ctx.GetAD_Client_ID()),
                new SqlParameter("@PriorStart1", bounds.PriorStart),
                new SqlParameter("@PeriodEnd1", bounds.PeriodEnd),
                new SqlParameter("@AD_Client_ID2", ctx.GetAD_Client_ID()),
                new SqlParameter("@PeriodStart1", bounds.PeriodStart),
                new SqlParameter("@PeriodEnd2", bounds.PeriodEnd),
                new SqlParameter("@PeriodStart2", bounds.PeriodStart),
                new SqlParameter("@PeriodEnd3", bounds.PeriodEnd),
                new SqlParameter("@PeriodStart3", bounds.PeriodStart),
                new SqlParameter("@PeriodEnd4", bounds.PeriodEnd),
                new SqlParameter("@PeriodStart4", bounds.PeriodStart),
                new SqlParameter("@PeriodEnd5", bounds.PeriodEnd),
                new SqlParameter("@PeriodStart5", bounds.PeriodStart),
                new SqlParameter("@PeriodEnd6", bounds.PeriodEnd),
                new SqlParameter("@PeriodStart6", bounds.PeriodStart),
                new SqlParameter("@PeriodEnd7", bounds.PeriodEnd),
                new SqlParameter("@PeriodStart7", bounds.PeriodStart),
                new SqlParameter("@PeriodEnd8", bounds.PeriodEnd),
                new SqlParameter("@PriorStart2", bounds.PriorStart),
                new SqlParameter("@PriorEnd1", bounds.PriorEnd)
            };

            IDataReader dr = null;
            try
            {
                dr = DB.ExecuteReader(sql, parameters.ToArray());

                int raisedCount = 0, completedCount = 0, openCount = 0, doCount = 0;
                decimal raisedValue = 0, completedValue = 0, openValue = 0;
                int? trendPct = null;

                if (dr != null && dr.Read())
                {
                    raisedCount = Util.GetValueOfInt(dr["raised_count"]);
                    raisedValue = Util.GetValueOfDecimal(dr["raised_value"]);
                    completedCount = Util.GetValueOfInt(dr["completed_count"]);
                    completedValue = Util.GetValueOfDecimal(dr["completed_value"]);
                    openCount = Util.GetValueOfInt(dr["open_count"]);
                    openValue = Util.GetValueOfDecimal(dr["open_value"]);
                    doCount = Util.GetValueOfInt(dr["do_count"]);
                    object trendRaw = dr["trend_pct"];
                    trendPct = (trendRaw == null || trendRaw == DBNull.Value) ? (int?)null : Util.GetValueOfInt(trendRaw);
                }

                return Ok(new
                {
                    period = period,
                    periodLabel = bounds.PeriodLabel,
                    raisedCount = raisedCount,
                    raisedValue = raisedValue,
                    completedCount = completedCount,
                    completedValue = completedValue,
                    openCount = openCount,
                    openValue = openValue,
                    doCount = doCount,
                    trendPct = trendPct,
                    trendLabel = bounds.TrendLabel,
                    currency = GetCurrencyInfo(ctx, baseCurrencyId)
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
        /// One page of the invoices behind one category+period, newest first.
        /// </summary>
        /// <param name="category">raised | completed | open</param>
        /// <param name="period">month | quarter | fy</param>
        /// <param name="page">0-based page number.</param>
        /// <param name="size">Rows per page (clamped 3-12, matching the widget's adaptive modal sizing).</param>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetDrillDown(string category = "raised", string period = "month", int page = 0, int size = 8)
        {
            if (Session["ctx"] == null)
            {
                return Fail(Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired");
            }

            Ctx ctx = Session["ctx"] as Ctx;
            category = NormalizeCategory(category);
            period = NormalizePeriod(period);
            if (page < 0) { page = 0; }
            if (size < 3) { size = 3; }
            if (size > 12) { size = 12; }

            PeriodBounds bounds = ResolvePeriod(ctx, period);
            int offset = page * size;

            // Same MRole-before-splicing technique as GetSummary (see its comment).
            // VAS163 2026-11-30: Sr 72/73 the invoice columns needed for the amount without tax in the base currency.
            string baseInvoiceSql = @"
                    SELECT i.C_Invoice_ID, i.DocumentNo, i.DateInvoiced, i.GrandTotal, i.TotalLines,
                           i.VA009_OpenAmount, i.VA009_PaidAmount, i.IsPaid,
                           i.C_Order_ID, i.C_BPartner_ID, i.C_Currency_ID,
                           i.DateAcct, i.C_ConversionType_ID, i.AD_Client_ID, i.AD_Org_ID,
                           i.IsTaxIncluded
                    FROM C_Invoice i
                    JOIN C_DocType dt ON (dt.C_DocType_ID = i.C_DocType_ID AND dt.IsActive = 'Y')
                    WHERE i.IsActive = 'Y'
                      AND i.IsSOTrx = 'Y'
                      AND i.DocStatus IN ('CO', 'CL')
                      AND COALESCE(i.IsReturnTrx, 'N') = 'N'
                      AND COALESCE(dt.DocBaseType, 'X') NOT IN ('ARC', 'APC')
                      AND i.AD_Client_ID = @AD_Client_ID1
                      AND i.DateInvoiced >= @PeriodStart1
                      AND i.DateInvoiced <  @PeriodEnd1
                      AND (
                            @Category1 = 'raised'
                         OR (@Category2 = 'completed' AND COALESCE(i.IsPaid, 'N') = 'Y')
                         OR (@Category3 = 'open' AND COALESCE(i.IsPaid, 'N') <> 'Y')
                      )";
            baseInvoiceSql = MRole.GetDefault(ctx).AddAccessSQL(baseInvoiceSql, "i", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

            int baseCurrencyId = GetBaseCurrencyId(ctx);

            // VAS163 2026-12-04: Sr 115 the Source DO column always shows a delivery order: the DO linked to the
            // invoice (header / line link) and otherwise the (first) DO of the invoice's sales order - every link
            // of do_invoice_link carries that DO. The sales order number was shown when the invoice had no direct
            // DO link.
            string sql = @"
                WITH base_invoice AS (
                " + baseInvoiceSql + @"
                ),
                " + BuildInvoiceAmountCtes(baseCurrencyId) + @",
                do_invoice_link AS (
                    SELECT DISTINCT bi.C_Invoice_ID, io.M_InOut_ID, io.C_Order_ID, 'DO' AS LinkType
                    FROM base_invoice bi
                    JOIN M_InOut io ON (io.C_Invoice_ID = bi.C_Invoice_ID AND io.IsActive='Y' AND io.IsSOTrx='Y' AND io.MovementType='C-' AND io.DocStatus IN ('CO','CL'))
                    UNION
                    SELECT DISTINCT bi.C_Invoice_ID, io.M_InOut_ID, io.C_Order_ID, 'DO' AS LinkType
                    FROM base_invoice bi
                    JOIN C_InvoiceLine il ON (il.C_Invoice_ID = bi.C_Invoice_ID AND il.IsActive='Y')
                    JOIN M_InOutLine iol ON (iol.M_InOutLine_ID = il.M_InOutLine_ID AND iol.IsActive='Y')
                    JOIN M_InOut io ON (io.M_InOut_ID = iol.M_InOut_ID AND io.IsActive='Y' AND io.IsSOTrx='Y' AND io.MovementType='C-' AND io.DocStatus IN ('CO','CL'))
                    UNION
                    SELECT DISTINCT bi.C_Invoice_ID, io.M_InOut_ID, io.C_Order_ID, 'SO' AS LinkType
                    FROM base_invoice bi
                    JOIN M_InOut io ON (io.C_Order_ID = bi.C_Order_ID AND io.IsActive='Y' AND io.IsSOTrx='Y' AND io.MovementType='C-' AND io.DocStatus IN ('CO','CL'))
                    WHERE bi.C_Order_ID IS NOT NULL
                    UNION
                    SELECT DISTINCT bi.C_Invoice_ID, io.M_InOut_ID, ol.C_Order_ID, 'SO' AS LinkType
                    FROM base_invoice bi
                    JOIN C_InvoiceLine il ON (il.C_Invoice_ID = bi.C_Invoice_ID AND il.IsActive='Y' AND il.C_OrderLine_ID IS NOT NULL)
                    JOIN C_OrderLine ol ON (ol.C_OrderLine_ID = il.C_OrderLine_ID AND ol.IsActive='Y')
                    JOIN M_InOutLine iol ON (iol.C_OrderLine_ID = il.C_OrderLine_ID AND iol.IsActive='Y')
                    JOIN M_InOut io ON (io.M_InOut_ID = iol.M_InOut_ID AND io.IsActive='Y' AND io.IsSOTrx='Y' AND io.MovementType='C-' AND io.DocStatus IN ('CO','CL'))
                ),
                ref_link AS (
                    SELECT C_Invoice_ID,
                           MIN(CASE WHEN LinkType = 'DO' THEN M_InOut_ID END) AS DirectDO_ID,
                           MIN(CASE WHEN LinkType = 'SO' THEN M_InOut_ID END) AS OrderDO_ID
                    FROM do_invoice_link
                    GROUP BY C_Invoice_ID
                ),
                ref_choice AS (
                    SELECT C_Invoice_ID, COALESCE(DirectDO_ID, OrderDO_ID) AS RefDO_ID
                    FROM ref_link
                ),
                rows_base AS (
                    SELECT
                        bi.C_Invoice_ID,
                        bi.DocumentNo AS InvoiceNo,
                        bi.DateInvoiced AS InvoiceDate,
                        dio.DocumentNo AS RefNo,
                        'DO' AS RefType,
                        rc.RefDO_ID AS RefDoId,
                        dio.MovementDate AS RefDate,
                        bp.Name AS CustomerName,
                        COALESCE(ia.NetAmt, 0) AS Amount,
                        cur.ISO_Code AS CurIso,
                        cur.CurSymbol AS CurSymbol,
                        cur.StdPrecision AS CurPrecision,
                        CASE
                            WHEN COALESCE(bi.IsPaid, 'N') = 'Y' THEN 'Completed'
                            WHEN COALESCE(bi.VA009_PaidAmount, 0) > 0 THEN 'Partially Paid'
                            ELSE 'Raised'
                        END AS StatusLabel
                    FROM base_invoice bi
                    JOIN ref_choice rc ON (rc.C_Invoice_ID = bi.C_Invoice_ID)
                    JOIN invoice_amt ia ON (ia.C_Invoice_ID = bi.C_Invoice_ID)
                    LEFT JOIN M_InOut dio ON (dio.M_InOut_ID = rc.RefDO_ID)
                    JOIN C_BPartner bp ON (bp.C_BPartner_ID = bi.C_BPartner_ID AND bp.IsActive = 'Y')
                    LEFT OUTER JOIN C_Currency cur ON (cur.C_Currency_ID = bi.C_Currency_ID)
                )
                SELECT COUNT(*) OVER() AS total_count,
                       C_Invoice_ID AS invoice_id,
                       InvoiceNo AS invoice_no, InvoiceDate AS invoice_date,
                       RefNo AS ref_no, RefType AS ref_type, RefDoId AS ref_do_id, RefDate AS ref_date,
                       CustomerName AS customer_name, Amount AS amount, StatusLabel AS status,
                       CurIso AS cur_iso, CurSymbol AS cur_symbol, CurPrecision AS cur_precision
                FROM rows_base
                ORDER BY InvoiceDate DESC, InvoiceNo DESC
                OFFSET @Offset1 ROWS FETCH NEXT @Size1 ROWS ONLY";

            List<SqlParameter> parameters = new List<SqlParameter>
            {
                new SqlParameter("@AD_Client_ID1", ctx.GetAD_Client_ID()),
                new SqlParameter("@PeriodStart1", bounds.PeriodStart),
                new SqlParameter("@PeriodEnd1", bounds.PeriodEnd),
                new SqlParameter("@Category1", category),
                new SqlParameter("@Category2", category),
                new SqlParameter("@Category3", category),
                new SqlParameter("@Offset1", offset),
                new SqlParameter("@Size1", size)
            };

            List<object> rows = new List<object>();
            int total = 0;
            IDataReader dr = null;

            try
            {
                dr = DB.ExecuteReader(sql, parameters.ToArray());
                while (dr != null && dr.Read())
                {
                    total = Util.GetValueOfInt(dr["total_count"]);
                    DateTime? invDate = Util.GetValueOfDateTime(dr["invoice_date"]);
                    DateTime? refDate = Util.GetValueOfDateTime(dr["ref_date"]);

                    rows.Add(new
                    {
                        // VAS163 2026-11-27: Sr 68 invoice id so the widget can open the AR Invoice record.
                        invoiceId = Util.GetValueOfInt(dr["invoice_id"]),
                        invoiceNo = Util.GetValueOfString(dr["invoice_no"]),
                        invoiceDate = invDate.HasValue ? invDate.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "",
                        refNo = Util.GetValueOfString(dr["ref_no"]),
                        refType = Util.GetValueOfString(dr["ref_type"]),
                        // VAS163 2026-11-30: Sr 71 the Source DO id so the widget can open the Delivery Order record.
                        refDoId = Util.GetValueOfInt(dr["ref_do_id"]),
                        refDate = refDate.HasValue ? refDate.Value.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : "",
                        customerName = Util.GetValueOfString(dr["customer_name"]),
                        // VAS163 2026-12-02: Sr 109 amount without tax in the invoice's own (price list) currency,
                        // with that currency's ISO code / symbol / precision (the cards stay in the base currency).
                        amount = Util.GetValueOfDecimal(dr["amount"]),
                        currencyIso = Util.GetValueOfString(dr["cur_iso"]),
                        currencySymbol = Util.GetValueOfString(dr["cur_symbol"]),
                        currencyPrecision = dr["cur_precision"] == DBNull.Value ? 2 : Util.GetValueOfInt(dr["cur_precision"]),
                        status = Util.GetValueOfString(dr["status"])
                    });
                }

                return Ok(new { total = total, rows = rows, currency = GetCurrencyInfo(ctx, baseCurrencyId) });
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

        private string NormalizePeriod(string period)
        {
            if (string.Equals(period, "quarter", StringComparison.OrdinalIgnoreCase)) { return "quarter"; }
            if (string.Equals(period, "fy", StringComparison.OrdinalIgnoreCase)) { return "fy"; }
            return "month";
        }

        private string NormalizeCategory(string category)
        {
            if (string.Equals(category, "completed", StringComparison.OrdinalIgnoreCase)) { return "completed"; }
            if (string.Equals(category, "open", StringComparison.OrdinalIgnoreCase)) { return "open"; }
            return "raised";
        }

        /// <summary>
        /// VAS163 2026-11-30: Sr 72/73 CTEs invoice_tax / invoice_net / invoice_amt on top of base_invoice: the
        /// invoice amount without tax (totals-based rule as the SO widgets use on C_Order: the invoice is tax
        /// inclusive when 2 * (GrandTotal - TotalLines) &lt; SUM(C_InvoiceTax.TaxAmt); then net = TotalLines - tax,
        /// else net = TotalLines), and the open balance reduced by the same net / gross ratio, both converted to
        /// the base currency with the invoice's conversion type and COALESCE(DateAcct, DateInvoiced). A missing
        /// rate gives 0, as in the other SO / DO widgets. C_InvoiceTax is a child of the MRole-filtered invoices.
        /// </summary>
        /// <param name="baseCurrencyId">Base currency (accounting schema 1 of the tenant); 0 = no conversion.</param>
        /// <returns>CTE text (without leading or trailing comma).</returns>
        private static string BuildInvoiceAmountCtes(int baseCurrencyId)
        {
            Func<string, string> convert = delegate (string amt)
            {
                if (baseCurrencyId <= 0) { return amt; }
                return "(CASE WHEN bi.C_Currency_ID = " + baseCurrencyId + " THEN " + amt + " " +
                       "ELSE COALESCE(currencyConvert(" + amt + ", bi.C_Currency_ID, " + baseCurrencyId + ", " +
                       "COALESCE(bi.DateAcct, bi.DateInvoiced), bi.C_ConversionType_ID, bi.AD_Client_ID, bi.AD_Org_ID), 0) END)";
            };
            string openGross = "GREATEST(COALESCE(bi.VA009_OpenAmount, bi.GrandTotal - COALESCE(bi.VA009_PaidAmount, 0), bi.GrandTotal, 0), 0)";
            string openNet = "(CASE WHEN COALESCE(bi.GrandTotal, 0) <> 0 THEN " + openGross + " * n.NetAmt / bi.GrandTotal ELSE 0 END)";

            // VAS163 2026-12-04: Sr 114 amount without tax whatever the invoice's "Tax Included" flag says: TotalLines
            // (sum of LineNetAmt) contains the tax of every line that was calculated tax-included (the line follows
            // its price list: LineTotalAmt = LineNetAmt), so that line tax (invoice_incl_tax) is taken out. An invoice
            // with IsTaxIncluded = 'N' whose lines were tax-included (GrandTotal = lines + tax) was shown with tax.
            // Without such lines the totals-based rule decides as before.

            return @"
                invoice_tax AS (
                    SELECT it.C_Invoice_ID, SUM(COALESCE(it.TaxAmt, 0)) AS TaxSum
                    FROM C_InvoiceTax it
                    INNER JOIN base_invoice bt ON (bt.C_Invoice_ID = it.C_Invoice_ID)
                    WHERE it.IsActive = 'Y'
                    GROUP BY it.C_Invoice_ID
                ),
                invoice_incl_tax AS (
                    SELECT il.C_Invoice_ID, SUM(il.TaxAmt) AS InclTax
                    FROM C_InvoiceLine il
                    INNER JOIN base_invoice bl ON (bl.C_Invoice_ID = il.C_Invoice_ID)
                    WHERE il.IsActive = 'Y'
                      AND COALESCE(il.TaxAmt, 0) <> 0
                      AND (il.LineTotalAmt = il.LineNetAmt
                           OR (il.LineTotalAmt IS NULL AND COALESCE(bl.IsTaxIncluded, 'N') = 'Y'))
                    GROUP BY il.C_Invoice_ID
                ),
                invoice_net AS (
                    SELECT bi.C_Invoice_ID,
                           CASE WHEN lt.InclTax IS NOT NULL
                                THEN COALESCE(bi.TotalLines, 0) - lt.InclTax
                                WHEN 2 * (COALESCE(bi.GrandTotal, 0) - COALESCE(bi.TotalLines, 0)) < COALESCE(tx.TaxSum, 0)
                                THEN COALESCE(bi.TotalLines, 0) - COALESCE(tx.TaxSum, 0)
                                ELSE COALESCE(bi.TotalLines, 0)
                           END AS NetAmt
                    FROM base_invoice bi
                    LEFT OUTER JOIN invoice_tax tx ON (tx.C_Invoice_ID = bi.C_Invoice_ID)
                    LEFT OUTER JOIN invoice_incl_tax lt ON (lt.C_Invoice_ID = bi.C_Invoice_ID)
                ),
                invoice_amt AS (
                    SELECT bi.C_Invoice_ID,
                           n.NetAmt AS NetAmt,
                           " + convert("n.NetAmt") + @" AS NetBase,
                           " + convert(openNet) + @" AS OpenBase
                    FROM base_invoice bi
                    INNER JOIN invoice_net n ON (n.C_Invoice_ID = bi.C_Invoice_ID)
                )";
        }

        /// <summary>VAS163 2026-11-30: Sr 73 base currency = currency of the tenant's accounting schema 1 (as VAS_285).</summary>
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

        /// <summary>
        /// The currency all widget amounts are shown in as ISO code + symbol + precision.
        /// VAS163 2026-11-30: Sr 73 the base currency of the accounting schema (amounts are converted to it);
        /// the session currency ($C_Currency_ID) only when the tenant has no accounting schema currency.
        /// Returns empties if unavailable.
        /// </summary>
        /// <param name="ctx">Context.</param>
        /// <param name="baseCurrencyId">Base currency id from GetBaseCurrencyId (0 = use the session currency).</param>
        /// <returns>{ iso, symbol, precision }</returns>
        private object GetCurrencyInfo(Ctx ctx, int baseCurrencyId)
        {
            string iso = "";
            string symbol = "";
            int precision = 2; // VAS163 2026-11-12: StdPrecision sent too
            int currencyId = baseCurrencyId > 0 ? baseCurrencyId : ctx.GetContextAsInt("$C_Currency_ID");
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
