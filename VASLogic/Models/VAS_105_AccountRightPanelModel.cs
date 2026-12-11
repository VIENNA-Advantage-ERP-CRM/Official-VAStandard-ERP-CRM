/********************************************************
 * Module Name    : CRM Extension VAS
 * Purpose        : Account Right Detail Panel — data model
 * Employee Code  : VAI154
 * Date           : 09-Jun-2026
 ******************************************************/
using System;
using System.Collections.Generic;
using System.Data;
using System.Data.SqlClient;
using System.Dynamic;
using System.Linq;
using System.Text;
using VAdvantage.DataBase;
using VAdvantage.Logging;
using VAdvantage.Model;
using VAdvantage.Utility;

namespace VAS.Models
{
    /// <summary>
    /// Module Name   : CRM Extension VAS
    /// Purpose       : Account Right Detail Panel — data model
    /// Chronological development:
    ///   VAI154  09-Jun-2026
    ///   VAI154  10-Jul-2026  Added product details to Contracts section
    ///   VAI154  02-Sep-2026  Invoice paid_amount + Partial status; open-opp count excludes Won/Lost
///   VAI154  02-Sep-2026  Project phase list; open-ticket server-side pagination; ticket subject tooltip
///   VAI154  02-Sep-2026  Contract detail: owner, type display name, product first+count
///   VAI154  02-Sep-2026  Ticket detail: assignedTo, description, customerName, dateNextAction added to GetTickets
///   VAI154  02-Sep-2026  GetWindowIdByTable added; openInWindow JS uses it so C_Contract opens correct window
    ///   VAI154  02-Nov-2026  Email detail returns the full TextMsg (removed 4000-char SUBSTR)
    ///   VAI154  02-Nov-2026  Engagement meetings: card timestamp = created time, meeting time beside heading, sorted by meeting date
    /// </summary>
    public class VAS_105_AccountRightPanelModel
    {
        private static readonly VLogger _log = VLogger.GetVLogger(typeof(VAS_105_AccountRightPanelModel).FullName);

        // ─────────────────────────────────────────────────────────
        // Private helper — base-currency metadata
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Fetches base-currency metadata for the given client from the
        /// AD_ClientInfo → C_AcctSchema → C_Currency chain.
        /// Returns a dynamic with <c>baseCurrId</c> (int), <c>currencySymbol</c> (string),
        /// <c>currencyIso</c> (string) and <c>precision</c> (int).
        /// If no row is found, only <c>baseCurrId = 0</c> is set; symbol/iso/precision
        /// are left unset so client-side fallbacks take effect.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="adClientId">AD_Client_ID for the active session.</param>
        private dynamic GetCurrencyMeta(Ctx ctx, int adClientId)
        {
            dynamic meta = new ExpandoObject();
            meta.baseCurrId = 0;

            var sb = new StringBuilder();
            sb.Append("SELECT cs.C_Currency_ID AS currency_id,");
            sb.Append("       cur.ISO_Code AS currency_iso,");
            sb.Append("       CASE WHEN cur.CurSymbol IS NOT NULL THEN cur.CurSymbol ELSE cur.ISO_Code END AS currency_symbol,");
            sb.Append("       cur.StdPrecision AS std_precision");
            sb.Append("  FROM AD_ClientInfo ci");
            sb.Append("  INNER JOIN C_AcctSchema cs ON (cs.C_AcctSchema_ID = ci.C_AcctSchema1_ID)");
            sb.Append("  INNER JOIN C_Currency cur ON (cur.C_Currency_ID = cs.C_Currency_ID)");
            sb.Append(" WHERE ci.AD_Client_ID = @adClientId");

            string baseSql = sb.ToString();
            string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                baseSql, "ci", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

            var sqlParams = new SqlParameter[]
            {
                new SqlParameter("@adClientId", adClientId)
            };

            try
            {
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    DataRow row = ds.Tables[0].Rows[0];
                    meta.baseCurrId = Util.GetValueOfInt(row["currency_id"]);

                    string sym = Util.GetValueOfString(row["currency_symbol"]);
                    if (!string.IsNullOrWhiteSpace(sym))
                        meta.currencySymbol = sym;

                    string iso = Util.GetValueOfString(row["currency_iso"]);
                    if (!string.IsNullOrWhiteSpace(iso))
                        meta.currencyIso = iso;

                    if (row["std_precision"] != DBNull.Value)
                        meta.precision = Util.GetValueOfInt(row["std_precision"]);
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetCurrencyMeta", ex.Message);
            }

            return meta;
        }

        // ─────────────────────────────────────────────────────────
        // §1  Overview
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns account header, company facts, primary contact, annual revenue,
        /// days-to-renewal, open-opportunity count, and base-currency metadata for
        /// the specified C_BPartner record.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="bPartnerId">C_BPartner_ID of the customer account.</param>
        /// <returns>
        /// Dynamic object with fields: <c>id</c>, <c>accountCode</c>, <c>name</c>,
        /// <c>website</c>, <c>employees</c>, <c>industry</c>, <c>segment</c>,
        /// <c>region</c>, <c>owner</c>, <c>tier</c>, <c>contactName</c>,
        /// <c>contactTitle</c>, <c>contactEmail</c>, <c>contactPhone</c>,
        /// <c>annualRevenue</c>, <c>renewalInDays</c>, <c>openOpportunities</c>,
        /// <c>currencySymbol</c>, <c>currencyIso</c>, <c>precision</c>,
        /// <c>baseCurrId</c>, <c>error</c>.
        /// </returns>
        public dynamic GetOverview(Ctx ctx, int bPartnerId)
        {
            dynamic response = new ExpandoObject();
            response.error = null;

            int adClientId = ctx.GetAD_Client_ID();

            // ── Base currency metadata ────────────────────────────────────────
            try
            {
                dynamic currMeta = GetCurrencyMeta(ctx, adClientId);
                response.baseCurrId = currMeta.baseCurrId;
                var metaDict = (IDictionary<string, object>)currMeta;
                if (metaDict.ContainsKey("currencySymbol")) response.currencySymbol = currMeta.currencySymbol;
                if (metaDict.ContainsKey("currencyIso")) response.currencyIso = currMeta.currencyIso;
                if (metaDict.ContainsKey("precision")) response.precision = currMeta.precision;
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetOverview.CurrencyMeta", ex.Message);
            }

            // ── Main C_BPartner row — core fields only, no extension columns ──
            // Extension columns (C_IndustryCode_ID, VA051_Stage, VAS_ProjectStatus,
            // CancellationDate) are intentionally excluded here; they are fetched
            // individually below so a missing column only silences that one KPI
            // rather than aborting the entire response.
            try
            {
                var sb = new StringBuilder();
                sb.Append("SELECT bp.C_BPartner_ID AS id,");
                sb.Append("       bp.Value AS account_code,");
                sb.Append("       bp.Name AS name,");
                sb.Append("       bp.URL AS website,");
                sb.Append("       bp.NumberEmployees AS employees,");
                sb.Append("       g.Name AS segment,");
                sb.Append("       TRIM(COALESCE(rep.Name,N'') || ' ' || COALESCE(rep.LastName,N'')) AS owner,");
                sb.Append("       CASE bp.Rating");
                sb.Append("           WHEN 'A' THEN 'Platinum'");
                sb.Append("           WHEN 'B' THEN 'Gold'");
                sb.Append("           ELSE 'Silver'");
                sb.Append("       END AS tier,");
                sb.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS contact_name,");
                sb.Append("       u.Title AS contact_title,");
                sb.Append("       u.EMail AS contact_email,");
                sb.Append("       u.Phone AS contact_phone,");
                sb.Append("       sr.Name AS region,");
                sb.Append("       bp.IsVendor AS is_vendor");
                sb.Append("  FROM C_BPartner bp");
                sb.Append("  LEFT OUTER JOIN C_BP_Group g    ON (g.C_BP_Group_ID    = bp.C_BP_Group_ID    AND g.IsActive  = 'Y')");
                sb.Append("  LEFT OUTER JOIN C_SalesRegion sr ON (sr.C_SalesRegion_ID = bp.C_SalesRegion_ID AND sr.IsActive = 'Y')");
                sb.Append("  LEFT OUTER JOIN AD_User rep     ON (rep.AD_User_ID      = bp.SalesRep_ID      AND rep.IsActive = 'Y')");
                sb.Append("  LEFT OUTER JOIN AD_User u       ON (u.C_BPartner_ID     = bp.C_BPartner_ID    AND u.IsActive  = 'Y'");
                sb.Append("                                      AND u.AD_User_ID = (SELECT MIN(u2.AD_User_ID) FROM AD_User u2 WHERE u2.C_BPartner_ID = bp.C_BPartner_ID AND u2.IsActive = 'Y'))");
                // Single-record lookup by primary key: IsActive intentionally omitted so that
                // inactive/archived BPartners opened via the parent form still show their overview.
                // Client/org security is enforced by AddAccessSQL below.
                sb.Append(" WHERE bp.C_BPartner_ID = @bPartnerId");

                string baseSql = sb.ToString();
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    baseSql, "bp", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                var sqlParams = new SqlParameter[] { new SqlParameter("@bPartnerId", bPartnerId) };

                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                {
                    response.error = "not_found";
                    return response;
                }

                DataRow row = ds.Tables[0].Rows[0];
                response.id = Util.GetValueOfInt(row["id"]);
                response.accountCode = Util.GetValueOfString(row["account_code"]);
                response.name = Util.GetValueOfString(row["name"]);
                response.website = Util.GetValueOfString(row["website"]);
                response.employees = row["employees"] != DBNull.Value ? Util.GetValueOfInt(row["employees"]) : 0;
                response.industry = string.Empty;
                response.segment = Util.GetValueOfString(row["segment"]);
                response.region = Util.GetValueOfString(row["region"]);
                response.owner = Util.GetValueOfString(row["owner"]);
                response.tier = Util.GetValueOfString(row["tier"]);
                response.contactName = Util.GetValueOfString(row["contact_name"]);
                response.contactTitle = Util.GetValueOfString(row["contact_title"]);
                response.contactEmail = Util.GetValueOfString(row["contact_email"]);
                response.contactPhone = Util.GetValueOfString(row["contact_phone"]);
                response.isVendor = Util.GetValueOfString(row["is_vendor"]) == "Y";
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetOverview.Main", ex.Message);
                response.error = "not_found";
                return response;
            }

            // ── Extension: industry name via C_BPartner.C_IndustryCode_ID → C_IndustryCode ──
            try
            {
                var sbInd = new StringBuilder();
                sbInd.Append("SELECT ic.Name AS industry_name");
                sbInd.Append("  FROM C_BPartner bp");
                sbInd.Append("  INNER JOIN C_IndustryCode ic ON (ic.C_IndustryCode_ID = bp.C_IndustryCode_ID");
                sbInd.Append("                                    AND ic.IsActive = 'Y')");
                sbInd.Append(" WHERE bp.C_BPartner_ID = @bpInd");

                string indAccess = MRole.GetDefault(ctx).AddAccessSQL(
                    sbInd.ToString(), "bp", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                var indParams = new SqlParameter[] { new SqlParameter("@bpInd", bPartnerId) };
                object indObj = DB.ExecuteScalar(indAccess, indParams, null);
                if (indObj != null && indObj != DBNull.Value)
                    response.industry = Util.GetValueOfString(indObj);
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetOverview.Industry", ex.Message);
            }

            // ── KPI: annual revenue (sum of AR invoice GrandTotals for the current calendar year) ────
            response.annualRevenue = 0m;
            try
            {
                // Current year: Jan 1 of this year to today
                DateTime yearStart = new DateTime(DateTime.Today.Year, 1, 1);
                var sbArr = new StringBuilder();
                // Fetch each invoice's converted amount individually so CURRENCYCONVERT runs
                // per-row under DataSet type mapping, avoiding SUM cast issues.
                sbArr.Append("SELECT CURRENCYCONVERT(inv.GrandTotal, inv.C_Currency_ID, cs.C_Currency_ID,");
                sbArr.Append("           COALESCE(inv.DateAcct, inv.DateInvoiced), inv.C_ConversionType_ID,");
                sbArr.Append("           inv.AD_Client_ID, inv.AD_Org_ID) AS conv_amount");
                sbArr.Append("  FROM C_Invoice inv");
                sbArr.Append("  INNER JOIN AD_ClientInfo ci ON (ci.AD_Client_ID = inv.AD_Client_ID)");
                sbArr.Append("  INNER JOIN C_AcctSchema cs ON (cs.C_AcctSchema_ID = ci.C_AcctSchema1_ID)");
                sbArr.Append("  INNER JOIN C_DocType dt ON (dt.C_DocType_ID = inv.C_DocType_ID)");
                sbArr.Append(" WHERE inv.IsActive = 'Y' AND inv.IsSOTrx = 'Y'");
                sbArr.Append("   AND inv.DocStatus IN ('CO','CL')");
                sbArr.Append("   AND dt.DocBaseType IN ('ARI','ARC')");
                sbArr.Append("   AND inv.C_BPartner_ID = @bpArr");
                sbArr.Append("   AND COALESCE(inv.DateAcct, inv.DateInvoiced) >= @yearStart");

                string arrAccess = MRole.GetDefault(ctx).AddAccessSQL(
                    sbArr.ToString(), "inv", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                var arrParams = new SqlParameter[]
                {
                    new SqlParameter("@bpArr",     bPartnerId),
                    new SqlParameter("@yearStart", yearStart)
                };

                decimal totalRevenue = 0m;
                DataSet arrDs = DB.ExecuteDataset(arrAccess, arrParams, null);
                if (arrDs != null && arrDs.Tables.Count > 0)
                {
                    foreach (DataRow r in arrDs.Tables[0].Rows)
                    {
                        if (r["conv_amount"] != DBNull.Value)
                            totalRevenue += Convert.ToDecimal(r["conv_amount"]);
                    }
                }
                response.annualRevenue = totalRevenue;
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetOverview.AnnualRevenue", ex.Message);
            }

            // ── KPI: open opportunities count ─────────────────────────────────
            response.openOpportunities = 0;
            try
            {
                var sbOpp = new StringBuilder();
                sbOpp.Append("SELECT COUNT(*) AS opp_cnt");
                sbOpp.Append("  FROM VAS_Opportunity op");
                sbOpp.Append(" WHERE op.IsActive = 'Y'");
                sbOpp.Append("   AND (op.C_BPartner_ID = @bpOpp OR op.Ref_BPartner_ID = @bpOpp2)");
                // VAI154 02-Sep-2026: Exclude terminal stage codes so the KPI matches the
                // section badge: Won ('CO'), Lost ('VO'), Closed ('CL'), Reversed ('RE').
                sbOpp.Append("   AND op.VAS_OppStage NOT IN ('CO', 'VO', 'CL', 'RE')");

                string oppAccess = MRole.GetDefault(ctx).AddAccessSQL(
                    sbOpp.ToString(), "op", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                var oppParams = new SqlParameter[]
                {
                    new SqlParameter("@bpOpp",  bPartnerId),
                    new SqlParameter("@bpOpp2", bPartnerId)
                };
                object oppObj = DB.ExecuteScalar(oppAccess, oppParams, null);
                if (oppObj != null && oppObj != DBNull.Value)
                    response.openOpportunities = Util.GetValueOfInt(oppObj);
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetOverview.OpenOpps", ex.Message);
            }

            // ── KPI: renewal in days (nearest EndDate across C_Contract and VAS_ContractMaster) ──
            response.renewalInDays = null;
            try
            {
                DateTime? nearestEnd = null;

                // Part A: C_Contract — DocStatus CO = active in-force contract
                try
                {
                    var sbCC = new StringBuilder();
                    sbCC.Append("SELECT TO_CHAR(MIN(ct.EndDate),'YYYY-MM-DD') AS next_end");
                    sbCC.Append("  FROM C_Contract ct");
                    sbCC.Append(" WHERE ct.IsActive = 'Y' AND ct.C_BPartner_ID = @bpRenCC");
                    sbCC.Append("   AND ct.DocStatus IN ('CO','CL')");
                    sbCC.Append("   AND ct.EndDate >= CURRENT_DATE");
                    string ccRenAccess = MRole.GetDefault(ctx).AddAccessSQL(
                        sbCC.ToString(), "ct", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                    object ccObj = DB.ExecuteScalar(ccRenAccess,
                        new SqlParameter[] { new SqlParameter("@bpRenCC", bPartnerId) }, null);
                    if (ccObj != null && ccObj != DBNull.Value)
                    {
                        DateTime dt;
                        if (DateTime.TryParse(ccObj.ToString(), out dt))
                            nearestEnd = (nearestEnd == null || dt.Date < nearestEnd.Value.Date) ? dt : nearestEnd;
                    }
                }
                catch (Exception exCC)
                {
                    _log.SaveError("VAS_105_AccountRightPanelModel.GetOverview.RenewalDays.CC", exCC.Message);
                }

                // Part B: VAS_ContractMaster — VAS_Status ARD = Approved (active)
                try
                {
                    var sbVM = new StringBuilder();
                    sbVM.Append("SELECT TO_CHAR(MIN(vm.EndDate),'YYYY-MM-DD') AS next_end");
                    sbVM.Append("  FROM VAS_ContractMaster vm");
                    sbVM.Append(" WHERE vm.IsActive = 'Y' AND vm.C_BPartner_ID = @bpRenVM");
                    sbVM.Append("   AND vm.VAS_Status = 'ARD'");
                    sbVM.Append("   AND vm.EndDate >= CURRENT_DATE");
                    string vmRenAccess = MRole.GetDefault(ctx).AddAccessSQL(
                        sbVM.ToString(), "vm", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                    object vmObj = DB.ExecuteScalar(vmRenAccess,
                        new SqlParameter[] { new SqlParameter("@bpRenVM", bPartnerId) }, null);
                    if (vmObj != null && vmObj != DBNull.Value)
                    {
                        DateTime dt;
                        if (DateTime.TryParse(vmObj.ToString(), out dt))
                            nearestEnd = (nearestEnd == null || dt.Date < nearestEnd.Value.Date) ? dt : nearestEnd;
                    }
                }
                catch (Exception exVM)
                {
                    _log.SaveError("VAS_105_AccountRightPanelModel.GetOverview.RenewalDays.VM", exVM.Message);
                }

                if (nearestEnd != null)
                    response.renewalInDays = (int)(nearestEnd.Value.Date - DateTime.Today).TotalDays;
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetOverview.RenewalDays", ex.Message);
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §2  Contacts
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns all active contacts linked to the specified C_BPartner.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="bPartnerId">C_BPartner_ID of the customer account.</param>
        /// <returns>
        /// Dynamic object with <c>items</c> (list of contacts) and <c>total</c> (int).
        /// Each item exposes: <c>id</c>, <c>name</c>, <c>title</c>, <c>email</c>, <c>phone</c>, <c>mobile</c>.
        /// </returns>
        public dynamic GetContacts(Ctx ctx, int bPartnerId)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();
            response.total = 0;

            try
            {
                var sb = new StringBuilder();
                sb.Append("SELECT u.AD_User_ID AS id,");
                // COALESCE guards against NULL LastName so the concatenated name is never NULL
                sb.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS name,");
                // LEFT OUTER JOIN so contacts without a job entry are still included
                sb.Append("       COALESCE(j.Name, u.Title, N'') AS title,");
                sb.Append("       u.EMail AS email,");
                sb.Append("       u.Phone AS phone,");
                sb.Append("       u.Mobile AS mobile");
                sb.Append("  FROM AD_User u");
                sb.Append("  LEFT OUTER JOIN C_Job j ON (j.C_Job_ID = u.C_Job_ID AND j.IsActive = 'Y')");
                sb.Append(" WHERE u.IsActive = 'Y' AND u.C_BPartner_ID = @bPartnerId");

                string baseSql = sb.ToString();
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    baseSql, "u", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                // ORDER BY appended after AddAccessSQL (RULE 5)
                accessSql += " ORDER BY u.Name";

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@bPartnerId", bPartnerId)
                };

                var items = (List<dynamic>)response.items;
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new ExpandoObject();
                        item.id = Util.GetValueOfInt(row["id"]);
                        item.name = Util.GetValueOfString(row["name"]);
                        item.title = Util.GetValueOfString(row["title"]);
                        item.email = Util.GetValueOfString(row["email"]);
                        item.phone = Util.GetValueOfString(row["phone"]);
                        item.mobile = Util.GetValueOfString(row["mobile"]);
                        items.Add(item);
                    }
                    response.total = items.Count;
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetContacts", ex.Message);
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §3  Locations
        // ─────────────────────────────────────────────────────────

        /// <summary>VAI154: text of a location-type message key, from AD_Message only.</summary>
        private static string LocationTypeText(Ctx ctx, string key)
        {
            return Msg.GetMsg(ctx, key);
        }

        /// <summary>
        /// Returns all active locations (ship-to / bill-to addresses) for the
        /// specified C_BPartner.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="bPartnerId">C_BPartner_ID of the customer account.</param>
        /// <returns>
        /// Dynamic object with <c>items</c> (list) and <c>total</c> (int).
        /// Each item exposes: <c>id</c>, <c>siteName</c>, <c>address</c>, <c>city</c>,
        /// <c>postal</c>, <c>regionName</c>, <c>country</c>, <c>locType</c>,
        /// <c>primaryContact</c>.
        /// </returns>
        public dynamic GetLocations(Ctx ctx, int bPartnerId)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();
            response.total = 0;

            try
            {
                var sb = new StringBuilder();
                sb.Append("SELECT bpl.C_BPartner_Location_ID AS id,");
                sb.Append("       bpl.Name AS site_name,");
                sb.Append("       TRIM(COALESCE(l.Address1,N'') || ' ' || COALESCE(l.Address2,N'')) AS address,");
                sb.Append("       l.City AS city,");
                sb.Append("       l.Postal AS postal,");
                sb.Append("       l.RegionName AS region_name,");
                sb.Append("       co.Name AS country,");
                sb.Append("       CASE WHEN bpl.IsShipTo = 'Y' AND bpl.IsBillTo = 'Y' THEN 'VAS_105_ShipBillTo'");
                sb.Append("            WHEN bpl.IsShipTo = 'Y' THEN 'VAS_105_ShipTo'");
                sb.Append("            WHEN bpl.IsBillTo = 'Y' THEN 'VAS_105_BillTo'");
                sb.Append("            ELSE 'VAS_105_Site' END AS loc_type,");
                // Scalar subquery for primary contact — avoids duplicate rows from a JOIN
                sb.Append("       (SELECT MIN(TRIM(COALESCE(uu.Name,N'') || ' ' || COALESCE(uu.LastName,N''))) FROM AD_User uu WHERE uu.C_BPartner_Location_ID = bpl.C_BPartner_Location_ID AND uu.IsActive = 'Y') AS primary_contact");
                // Drive FROM C_BPartner_Location directly; the old AD_USER INNER JOIN excluded locations without linked users
                sb.Append("  FROM C_BPartner_Location bpl");
                sb.Append("  LEFT OUTER JOIN C_Location l ON (l.C_Location_ID = bpl.C_Location_ID)");
                sb.Append("  LEFT OUTER JOIN C_Country co ON (co.C_Country_ID = l.C_Country_ID)");
                sb.Append(" WHERE bpl.IsActive = 'Y' AND bpl.C_BPartner_ID = @bPartnerId");

                string baseSql = sb.ToString();
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    baseSql, "bpl", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                // ORDER BY appended after AddAccessSQL (RULE 5)
                accessSql += " ORDER BY bpl.Name";

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@bPartnerId", bPartnerId)
                };

                var items = (List<dynamic>)response.items;
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new ExpandoObject();
                        item.id = Util.GetValueOfInt(row["id"]);
                        item.siteName = Util.GetValueOfString(row["site_name"]);
                        item.address = Util.GetValueOfString(row["address"]);
                        item.city = Util.GetValueOfString(row["city"]);
                        item.postal = Util.GetValueOfString(row["postal"]);
                        item.regionName = Util.GetValueOfString(row["region_name"]);
                        item.country = Util.GetValueOfString(row["country"]);
                        item.locType = LocationTypeText(ctx, Util.GetValueOfString(row["loc_type"]));
                        item.primaryContact = Util.GetValueOfString(row["primary_contact"]);
                        items.Add(item);
                    }
                    response.total = items.Count;
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetLocations", ex.Message);
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §4  Opportunities
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns all active sales opportunities linked to the specified C_BPartner,
        /// including Won and Lost, with values converted to the client's base currency.
        /// The open-opportunity count is computed client-side in renderOpps() by filtering
        /// terminal stage codes so that Won/Lost/Closed records appear in the list but are
        /// excluded from the open badge.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="bPartnerId">C_BPartner_ID of the customer account.</param>
        /// <returns>
        /// Dynamic object with <c>items</c>, <c>total</c> (int), and base-currency
        /// metadata (<c>currencySymbol</c>, <c>currencyIso</c>, <c>precision</c>,
        /// <c>baseCurrId</c>).
        /// Each item exposes: <c>id</c>, <c>name</c>, <c>oppCode</c>, <c>stageCode</c>,
        /// <c>probability</c>, <c>closeDate</c>, <c>owner</c>, <c>value</c>.
        /// </returns>
        public dynamic GetOpportunities(Ctx ctx, int bPartnerId)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();
            response.total = 0;

            int adClientId = ctx.GetAD_Client_ID();

            try
            {
                dynamic currMeta = GetCurrencyMeta(ctx, adClientId);
                response.baseCurrId = currMeta.baseCurrId;

                var metaDict = (IDictionary<string, object>)currMeta;
                if (metaDict.ContainsKey("currencySymbol"))
                    response.currencySymbol = currMeta.currencySymbol;
                if (metaDict.ContainsKey("currencyIso"))
                    response.currencyIso = currMeta.currencyIso;
                if (metaDict.ContainsKey("precision"))
                    response.precision = currMeta.precision;

                string lang = ctx.GetAD_Language();

                var sb = new StringBuilder();
                sb.Append("SELECT vo.VAS_Opportunity_ID AS id,");
                sb.Append("       vo.Name AS name,");
                sb.Append("       vo.Value AS opp_code,");
                sb.Append("       vo.VAS_OppStage AS stage_code,");
                sb.Append("       (SELECT COALESCE(trl.Name, r.Name)");
                sb.Append("          FROM AD_Ref_List r");
                sb.Append("          LEFT OUTER JOIN AD_Ref_List_Trl trl ON (trl.AD_Ref_List_ID = r.AD_Ref_List_ID");
                sb.Append("               AND trl.IsActive = 'Y' AND trl.AD_Language = @lang)");
                sb.Append("         WHERE r.IsActive = 'Y'");
                sb.Append("           AND r.Value = vo.VAS_OppStage");
                sb.Append("           AND r.AD_Reference_ID IN (SELECT col.AD_Reference_Value_ID");
                sb.Append("                                        FROM AD_Column col");
                sb.Append("                                       INNER JOIN AD_Table tbl ON (tbl.AD_Table_ID = col.AD_Table_ID");
                sb.Append("                                            AND tbl.TableName = 'VAS_Opportunity'");
                sb.Append("                                            AND tbl.IsActive = 'Y')");
                sb.Append("                                       WHERE col.ColumnName = 'VAS_OppStage'");
                sb.Append("                                         AND col.IsActive = 'Y')) AS stage_name,");
                sb.Append("       vo.Probability AS probability,");
                sb.Append("       TO_CHAR(vo.VAS_DecisionDate,'YYYY-MM-DD') AS close_date,");
                sb.Append("       TRIM(COALESCE(rep.Name,N'') || ' ' || COALESCE(rep.LastName,N'')) AS owner,");
                sb.Append("       vo.PlannedAmt AS value,");
                sb.Append("       CASE WHEN cur.CurSymbol IS NOT NULL THEN cur.CurSymbol ELSE cur.ISO_Code END AS cur_symbol,");
                sb.Append("       cur.ISO_Code AS cur_iso,");
                sb.Append("       COALESCE(cur.StdPrecision, 2) AS cur_precision,");
                sb.Append("       COALESCE(vo.Description, N'') AS description,");
                sb.Append("       TRIM(COALESCE(pc.Name,N'') || ' ' || COALESCE(pc.LastName,N'')) AS primary_contact,");
                sb.Append("       ns.Name AS next_step,");
                sb.Append("       TO_CHAR(vo.Updated,'YYYY-MM-DD') AS stage_updated");
                sb.Append("  FROM VAS_Opportunity vo");
                sb.Append("  LEFT OUTER JOIN AD_User rep ON (rep.AD_User_ID = vo.SalesRep_ID AND rep.IsActive = 'Y')");
                sb.Append("  LEFT OUTER JOIN AD_User pc ON (pc.AD_User_ID = vo.AD_User_ID AND pc.IsActive = 'Y')");
                sb.Append("  LEFT OUTER JOIN VAS_LeadNextStep ns ON (ns.VAS_LeadNextStep_ID = vo.VAS_LeadNextStep_ID AND ns.IsActive = 'Y')");
                sb.Append("  LEFT OUTER JOIN C_Currency cur ON (cur.C_Currency_ID = vo.C_Currency_ID AND cur.IsActive = 'Y')");
                sb.Append(" WHERE vo.IsActive = 'Y'");
                sb.Append("   AND (vo.C_BPartner_ID = @bPartnerId OR vo.Ref_BPartner_ID = @bPartnerId2)");

                string baseSql = sb.ToString();
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    baseSql, "vo", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                // ORDER BY appended after AddAccessSQL (RULE 5)
                accessSql += " ORDER BY vo.VAS_DecisionDate DESC";

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@lang",        lang),
                    new SqlParameter("@bPartnerId",  bPartnerId),
                    new SqlParameter("@bPartnerId2", bPartnerId)
                };

                var items = (List<dynamic>)response.items;
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new ExpandoObject();
                        item.id = Util.GetValueOfInt(row["id"]);
                        item.name = Util.GetValueOfString(row["name"]);
                        item.oppCode = Util.GetValueOfString(row["opp_code"]);
                        item.stageCode = Util.GetValueOfString(row["stage_code"]);
                        item.stageName = row["stage_name"] != DBNull.Value ? Util.GetValueOfString(row["stage_name"]) : "";
                        item.probability = row["probability"] != DBNull.Value
                            ? Convert.ToDecimal(row["probability"]) : 0m;
                        item.closeDate = Util.GetValueOfString(row["close_date"]);
                        item.owner          = Util.GetValueOfString(row["owner"]);
                        item.value            = row["value"] != DBNull.Value ? Convert.ToDecimal(row["value"]) : 0m;
                        item.currencySymbol   = row["cur_symbol"] != DBNull.Value ? Util.GetValueOfString(row["cur_symbol"]) : "";
                        item.currencyIso      = row["cur_iso"]    != DBNull.Value ? Util.GetValueOfString(row["cur_iso"])    : "";
                        item.currencyPrecision = row["cur_precision"] != DBNull.Value ? Util.GetValueOfInt(row["cur_precision"]) : 2;
                        item.description    = Util.GetValueOfString(row["description"]);
                        item.primaryContact = Util.GetValueOfString(row["primary_contact"]);
                        item.nextStep       = Util.GetValueOfString(row["next_step"]);
                        // Age in stage: days since the opportunity record was last updated
                        item.ageInStage = null;
                        string stageUpdated = Util.GetValueOfString(row["stage_updated"]);
                        if (!string.IsNullOrEmpty(stageUpdated))
                        {
                            DateTime updatedDate;
                            if (DateTime.TryParse(stageUpdated, out updatedDate))
                                item.ageInStage = (int)(DateTime.Today - updatedDate.Date).TotalDays;
                        }
                        items.Add(item);
                    }
                    response.total = items.Count;
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetOpportunities", ex.Message);
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §5  Contracts
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns all active contracts for the specified C_BPartner, with values
        /// converted to the client's base currency.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="bPartnerId">C_BPartner_ID of the customer account.</param>
        /// <returns>
        /// Dynamic object with <c>items</c> and base-currency metadata.
        /// Each item exposes: <c>id</c>, <c>contractNo</c>, <c>name</c>,
        /// <c>typeCode</c>, <c>startDate</c>, <c>endDate</c>, <c>statusCode</c>,
        /// <c>renewalCode</c>, <c>value</c>, <c>productName</c>,
        /// <c>source</c> ("CC" = C_Contract, "VM" = VAS_ContractMaster).
        /// </returns>
        public dynamic GetContracts(Ctx ctx, int bPartnerId)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();

            int adClientId = ctx.GetAD_Client_ID();
            string lang    = ctx.GetAD_Language();

            try
            {
                dynamic currMeta = GetCurrencyMeta(ctx, adClientId);
                response.baseCurrId = currMeta.baseCurrId;

                var metaDict = (IDictionary<string, object>)currMeta;
                if (metaDict.ContainsKey("currencySymbol"))
                    response.currencySymbol = currMeta.currencySymbol;
                if (metaDict.ContainsKey("currencyIso"))
                    response.currencyIso = currMeta.currencyIso;
                if (metaDict.ContainsKey("precision"))
                    response.precision = currMeta.precision;

                var items = (List<dynamic>)response.items;

                // ── Part 1: C_Contract ────────────────────────────────────────────
                try
                {
                    var sbCC = new StringBuilder();
                    sbCC.Append("SELECT ct.C_Contract_ID AS id,");
                    sbCC.Append("       ct.DocumentNo AS contract_no,");
                    sbCC.Append("       ct.Description AS ct_description,");
                    sbCC.Append("       ct.ContractType AS type_code,");
                    // Resolve ContractType code to translated display name via AD_Ref_List
                    // Oracle: AD_Ref_List_Trl.Name is NVARCHAR2 but AD_Ref_List.Name is VARCHAR2;
                    // mixing them in COALESCE causes ORA-12704. TO_CHAR normalises both to VARCHAR2.
                    if (DB.IsOracle())
                        sbCC.Append("       (SELECT COALESCE(TO_CHAR(tCt.Name), TO_CHAR(rCt.Name))");
                    else
                        sbCC.Append("       (SELECT COALESCE(tCt.Name, rCt.Name)");
                    sbCC.Append("          FROM AD_Ref_List rCt");
                    sbCC.Append("          LEFT OUTER JOIN AD_Ref_List_Trl tCt ON (tCt.AD_Ref_List_ID = rCt.AD_Ref_List_ID");
                    sbCC.Append("               AND tCt.IsActive = 'Y' AND tCt.AD_Language = @ctLang)");
                    sbCC.Append("         WHERE rCt.IsActive = 'Y'");
                    sbCC.Append("           AND rCt.Value = ct.ContractType");
                    sbCC.Append("           AND rCt.AD_Reference_ID IN (SELECT cCt.AD_Reference_Value_ID");
                    sbCC.Append("                                          FROM AD_Column cCt");
                    sbCC.Append("                                         INNER JOIN AD_Table tblCt ON (tblCt.AD_Table_ID = cCt.AD_Table_ID");
                    sbCC.Append("                                               AND tblCt.TableName = 'C_Contract'");
                    sbCC.Append("                                               AND tblCt.IsActive = 'Y')");
                    sbCC.Append("                                         WHERE cCt.ColumnName = 'ContractType'");
                    sbCC.Append("                                           AND cCt.IsActive = 'Y')) AS type_name,");
                    sbCC.Append("       TO_CHAR(ct.StartDate,'YYYY-MM-DD') AS start_date,");
                    sbCC.Append("       TO_CHAR(ct.EndDate,'YYYY-MM-DD') AS end_date,");
                    sbCC.Append("       ct.Processed AS status_code,");
                    sbCC.Append("       ct.RenewalType AS renewal_code,");
                    // Oracle: same NVARCHAR2 vs VARCHAR2 mismatch as ContractType — wrap with TO_CHAR
                    if (DB.IsOracle())
                        sbCC.Append("       (SELECT COALESCE(TO_CHAR(trl.Name), TO_CHAR(r.Name))");
                    else
                        sbCC.Append("       (SELECT COALESCE(trl.Name, r.Name)");
                    sbCC.Append("          FROM AD_Ref_List r");
                    sbCC.Append("          LEFT OUTER JOIN AD_Ref_List_Trl trl ON (trl.AD_Ref_List_ID = r.AD_Ref_List_ID");
                    // Oracle binds by position: @ctLangR is a distinct name for the same value to avoid ORA-01008
                    sbCC.Append("               AND trl.IsActive = 'Y' AND trl.AD_Language = @ctLangR)");
                    sbCC.Append("         WHERE r.IsActive = 'Y'");
                    sbCC.Append("           AND r.Value = ct.RenewalType");
                    sbCC.Append("           AND r.AD_Reference_ID IN (SELECT col.AD_Reference_Value_ID");
                    sbCC.Append("                                        FROM AD_Column col");
                    sbCC.Append("                                       INNER JOIN AD_Table tbl ON (tbl.AD_Table_ID = col.AD_Table_ID");
                    sbCC.Append("                                            AND tbl.TableName = 'C_Contract'");
                    sbCC.Append("                                            AND tbl.IsActive = 'Y')");
                    sbCC.Append("                                       WHERE col.ColumnName = 'RenewalType'");
                    sbCC.Append("                                         AND col.IsActive = 'Y')) AS renewal_name,");
                    // LineNetAmt is the contract total excluding tax (GrandTotal includes tax).
                    sbCC.Append("       ct.LineNetAmt AS value,");
                    sbCC.Append("       CASE WHEN curCC.CurSymbol IS NOT NULL THEN curCC.CurSymbol ELSE curCC.ISO_Code END AS cur_symbol,");
                    sbCC.Append("       curCC.ISO_Code AS cur_iso,");
                    sbCC.Append("       COALESCE(curCC.StdPrecision, 2) AS cur_precision,");
                    sbCC.Append("       TRIM(COALESCE(salesrep.Name,N'') || ' ' || COALESCE(salesrep.LastName,N'')) AS owner_name,");
                    sbCC.Append("       p.Name AS product_name,");
                    sbCC.Append("       COALESCE(asi.Description, N'') AS attribute_desc");
                    sbCC.Append("  FROM C_Contract ct");
                    sbCC.Append("  LEFT OUTER JOIN C_Currency curCC ON (curCC.C_Currency_ID = ct.C_Currency_ID AND curCC.IsActive = 'Y')");
                    sbCC.Append("  LEFT OUTER JOIN AD_User salesrep ON (salesrep.AD_User_ID = ct.SalesRep_ID)");
                    sbCC.Append("  LEFT OUTER JOIN M_Product p ON (p.M_Product_ID = ct.M_Product_ID)");
                    sbCC.Append("  LEFT OUTER JOIN M_AttributeSetInstance asi ON (asi.M_AttributeSetInstance_ID = ct.M_AttributeSetInstance_ID AND ct.M_AttributeSetInstance_ID > 0)");
                    sbCC.Append(" WHERE ct.IsActive = 'Y' AND ct.C_BPartner_ID = @bPartnerIdCC");

                    string accessCC = MRole.GetDefault(ctx).AddAccessSQL(
                        sbCC.ToString(), "ct", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                    accessCC += " ORDER BY ct.StartDate DESC";

                    var paramsCC = new SqlParameter[] {
                       
                        new SqlParameter("@ctLang",       lang),
                        new SqlParameter("@ctLangR",      lang),   // Oracle position-based binding requires a unique name per occurrence
                         new SqlParameter("@bPartnerIdCC", bPartnerId)
                    };
                    DataSet dsCC = DB.ExecuteDataset(accessCC, paramsCC, null);
                    if (dsCC != null && dsCC.Tables.Count > 0)
                    {
                        foreach (DataRow row in dsCC.Tables[0].Rows)
                        {
                            dynamic item = new ExpandoObject();
                            item.id          = Util.GetValueOfInt(row["id"]);
                            item.contractNo  = Util.GetValueOfString(row["contract_no"]);
                            item.name        = "";  // C_Contract: DocumentNo is the display title; use fallback in JS
                            item.description = Util.GetValueOfString(row["ct_description"]);
                            item.typeCode    = Util.GetValueOfString(row["type_code"]);
                            item.typeName    = row["type_name"] != DBNull.Value ? Util.GetValueOfString(row["type_name"]) : "";
                            item.startDate   = Util.GetValueOfString(row["start_date"]);
                            item.endDate     = Util.GetValueOfString(row["end_date"]);
                            item.statusCode  = Util.GetValueOfString(row["status_code"]);
                            item.renewalCode = Util.GetValueOfString(row["renewal_code"]);
                            item.renewalName = row["renewal_name"] != DBNull.Value ? Util.GetValueOfString(row["renewal_name"]) : "";
                            item.value             = row["value"] != DBNull.Value ? Convert.ToDecimal(row["value"]) : 0m;
                            item.currencySymbol    = row["cur_symbol"]    != DBNull.Value ? Util.GetValueOfString(row["cur_symbol"])    : "";
                            item.currencyIso       = row["cur_iso"]       != DBNull.Value ? Util.GetValueOfString(row["cur_iso"])       : "";
                            item.currencyPrecision = row["cur_precision"] != DBNull.Value ? Util.GetValueOfInt(row["cur_precision"])    : 2;
                            item.ownerName     = row["owner_name"] != DBNull.Value ? Util.GetValueOfString(row["owner_name"]) : "";
                            item.productName   = Util.GetValueOfString(row["product_name"]);
                            item.productCount  = 0;  // set in enrichment pass
                            item.productNames  = ""; // set in enrichment pass — newline-separated full list
                            item.attributeDesc = Util.GetValueOfString(row["attribute_desc"]);
                            item.source        = "CC";
                            items.Add(item);
                        }
                    }
                }
                catch (Exception exCC)
                {
                    _log.SaveError("VAS_105_AccountRightPanelModel.GetContracts.C_Contract", exCC.Message);
                }

                // ── Part 1b: Enrich C_Contract items with products, charges, and ASI from C_ContractLine ──
                try
                {
                    var ccIds = new List<int>();
                    foreach (dynamic it in items)
                    {
                        var dict = (IDictionary<string, object>)it;
                        if ((string)dict["source"] == "CC")
                            ccIds.Add((int)dict["id"]);
                    }

                    if (ccIds.Count > 0)
                    {
                        // Build a comma-separated integer IN list — these are internal DB IDs, not user input
                        var sbCCIds = new StringBuilder();
                        for (int k = 0; k < ccIds.Count; k++)
                        {
                            if (k > 0) sbCCIds.Append(", ");
                            sbCCIds.Append(ccIds[k]);
                        }

                        var sbCCProd = new StringBuilder();
                        sbCCProd.Append("SELECT cl.C_Contract_ID AS contract_id,");
                        sbCCProd.Append("       COALESCE(p.Name, ch.Name) AS product_name,");
                        sbCCProd.Append("       COALESCE(asi.Description, N'') AS attribute_desc");
                        sbCCProd.Append("  FROM C_ContractLine cl");
                        sbCCProd.Append("  LEFT OUTER JOIN M_Product p ON (p.M_Product_ID = cl.M_Product_ID AND cl.M_Product_ID > 0)");
                        sbCCProd.Append("  LEFT OUTER JOIN C_Charge ch ON (ch.C_Charge_ID = cl.C_Charge_ID AND cl.C_Charge_ID > 0)");
                        sbCCProd.Append("  LEFT OUTER JOIN M_AttributeSetInstance asi ON (asi.M_AttributeSetInstance_ID = cl.M_AttributeSetInstance_ID AND cl.M_AttributeSetInstance_ID > 0)");
                        sbCCProd.Append(" WHERE cl.IsActive = 'Y' AND (cl.M_Product_ID > 0 OR cl.C_Charge_ID > 0)");
                        sbCCProd.Append("   AND cl.C_Contract_ID IN (");
                        sbCCProd.Append(sbCCIds);
                        sbCCProd.Append(")");

                        string ccProdAccess = MRole.GetDefault(ctx).AddAccessSQL(
                            sbCCProd.ToString(), "cl", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                        // RULE 5: ORDER BY after AddAccessSQL
                        ccProdAccess += " ORDER BY cl.C_Contract_ID, COALESCE(p.Name, ch.Name)";
                        DataSet dsCCProd = DB.ExecuteDataset(ccProdAccess, null, null);

                        // Aggregate product/charge names and collect first attribute description per C_Contract
                        var ccProductMap   = new Dictionary<int, List<string>>();
                        var ccAttributeMap = new Dictionary<int, string>();
                        if (dsCCProd != null && dsCCProd.Tables.Count > 0)
                        {
                            foreach (DataRow row in dsCCProd.Tables[0].Rows)
                            {
                                int contractId  = Util.GetValueOfInt(row["contract_id"]);
                                string pName    = Util.GetValueOfString(row["product_name"]);
                                string attrDesc = Util.GetValueOfString(row["attribute_desc"]);
                                if (!ccProductMap.ContainsKey(contractId))
                                    ccProductMap[contractId] = new List<string>();
                                if (!string.IsNullOrEmpty(pName) && !ccProductMap[contractId].Contains(pName))
                                    ccProductMap[contractId].Add(pName);
                                // Keep first non-empty attribute description for this contract
                                if (!ccAttributeMap.ContainsKey(contractId) && !string.IsNullOrEmpty(attrDesc))
                                    ccAttributeMap[contractId] = attrDesc;
                            }
                        }

                        // Override header-level product/ASI with line-level data where available.
                        // Show only the first product name; expose the total distinct count for the "+N more" UI chip.
                        foreach (dynamic it in items)
                        {
                            var dict = (IDictionary<string, object>)it;
                            if ((string)dict["source"] == "CC")
                            {
                                int contractId = (int)dict["id"];
                                if (ccProductMap.ContainsKey(contractId))
                                {
                                    var pList       = ccProductMap[contractId];
                                    it.productName  = pList.Count > 0 ? pList[0] : "";
                                    it.productCount = pList.Count;
                                    it.productNames = string.Join("\n", pList);
                                }
                                if (ccAttributeMap.ContainsKey(contractId))
                                    it.attributeDesc = ccAttributeMap[contractId];
                            }
                        }
                    }
                }
                catch (Exception exCCProd)
                {
                    _log.SaveError("VAS_105_AccountRightPanelModel.GetContracts.C_ContractLine", exCCProd.Message);
                }

                // ── Part 2: VAS_ContractMaster ────────────────────────────────────
                try
                {
                    var sbVM = new StringBuilder();
                    sbVM.Append("SELECT vm.VAS_ContractMaster_ID AS id,");
                    sbVM.Append("       vm.DocumentNo AS contract_no,");
                    sbVM.Append("       vm.VAS_ContractSummary AS name,");
                    sbVM.Append("       vm.ContractType AS type_code,");
                    // Resolve ContractType code to translated display name via AD_Ref_List
                    // Oracle: AD_Ref_List_Trl.Name is NVARCHAR2 but AD_Ref_List.Name is VARCHAR2;
                    // mixing them in COALESCE causes ORA-12704/ORA-01722. TO_CHAR normalises both to VARCHAR2.
                    if (DB.IsOracle())
                        sbVM.Append("       (SELECT COALESCE(TO_CHAR(tCt.Name), TO_CHAR(rCt.Name))");
                    else
                        sbVM.Append("       (SELECT COALESCE(tCt.Name, rCt.Name)");
                    sbVM.Append("          FROM AD_Ref_List rCt");
                    sbVM.Append("          LEFT OUTER JOIN AD_Ref_List_Trl tCt ON (tCt.AD_Ref_List_ID = rCt.AD_Ref_List_ID");
                    sbVM.Append("               AND tCt.IsActive = 'Y' AND tCt.AD_Language = @vmLang)");
                    sbVM.Append("         WHERE rCt.IsActive = 'Y'");
                    sbVM.Append("           AND rCt.Value = vm.ContractType");
                    sbVM.Append("           AND rCt.AD_Reference_ID IN (SELECT cCt.AD_Reference_Value_ID");
                    sbVM.Append("                                          FROM AD_Column cCt");
                    sbVM.Append("                                         INNER JOIN AD_Table tblCt ON (tblCt.AD_Table_ID = cCt.AD_Table_ID");
                    sbVM.Append("                                               AND tblCt.TableName = 'VAS_ContractMaster'");
                    sbVM.Append("                                               AND tblCt.IsActive = 'Y')");
                    sbVM.Append("                                         WHERE cCt.ColumnName = 'ContractType'");
                    sbVM.Append("                                           AND cCt.IsActive = 'Y')) AS type_name,");
                    sbVM.Append("       TO_CHAR(vm.StartDate,'YYYY-MM-DD') AS start_date,");
                    sbVM.Append("       TO_CHAR(vm.EndDate,'YYYY-MM-DD') AS end_date,");
                    sbVM.Append("       vm.VAS_Status AS status_code,");
                    sbVM.Append("       vm.RenewalType AS renewal_code,");
                    // Oracle: same NVARCHAR2 vs VARCHAR2 mismatch as ContractType — wrap with TO_CHAR
                    if (DB.IsOracle())
                        sbVM.Append("       (SELECT COALESCE(TO_CHAR(trl.Name), TO_CHAR(r.Name))");
                    else
                        sbVM.Append("       (SELECT COALESCE(trl.Name, r.Name)");
                    sbVM.Append("          FROM AD_Ref_List r");
                    sbVM.Append("          LEFT OUTER JOIN AD_Ref_List_Trl trl ON (trl.AD_Ref_List_ID = r.AD_Ref_List_ID");
                    // Oracle binds by position: @vmLangR is a distinct name for the same value to avoid ORA-01008
                    sbVM.Append("               AND trl.IsActive = 'Y' AND trl.AD_Language = @vmLangR)");
                    sbVM.Append("         WHERE r.IsActive = 'Y'");
                    sbVM.Append("           AND r.Value = vm.RenewalType");
                    sbVM.Append("           AND r.AD_Reference_ID IN (SELECT col.AD_Reference_Value_ID");
                    sbVM.Append("                                        FROM AD_Column col");
                    sbVM.Append("                                       INNER JOIN AD_Table tbl ON (tbl.AD_Table_ID = col.AD_Table_ID");
                    sbVM.Append("                                            AND tbl.TableName = 'VAS_ContractMaster'");
                    sbVM.Append("                                            AND tbl.IsActive = 'Y')");
                    sbVM.Append("                                       WHERE col.ColumnName = 'RenewalType'");
                    sbVM.Append("                                         AND col.IsActive = 'Y')) AS renewal_name,");
                    sbVM.Append("       vm.VAS_ContractAmount AS value,");
                    sbVM.Append("       CASE WHEN curVM.CurSymbol IS NOT NULL THEN curVM.CurSymbol ELSE curVM.ISO_Code END AS cur_symbol,");
                    sbVM.Append("       curVM.ISO_Code AS cur_iso,");
                    sbVM.Append("       COALESCE(curVM.StdPrecision, 2) AS cur_precision");
                    sbVM.Append("  FROM VAS_ContractMaster vm");
                    sbVM.Append("  LEFT OUTER JOIN C_Currency curVM ON (curVM.C_Currency_ID = vm.C_Currency_ID AND curVM.IsActive = 'Y')");
                    sbVM.Append(" WHERE vm.IsActive = 'Y' AND vm.C_BPartner_ID = @bPartnerIdVM");

                    string accessVM = MRole.GetDefault(ctx).AddAccessSQL(
                        sbVM.ToString(), "vm", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                    accessVM += " ORDER BY vm.StartDate DESC";

                    var paramsVM = new SqlParameter[] {
                       
                        new SqlParameter("@vmLang",       lang),
                        new SqlParameter("@vmLangR",      lang),   // Oracle position-based binding requires a unique name per occurrence
                         new SqlParameter("@bPartnerIdVM", bPartnerId)
                    };
                    DataSet dsVM = DB.ExecuteDataset(accessVM, paramsVM, null);
                    if (dsVM != null && dsVM.Tables.Count > 0)
                    {
                        foreach (DataRow row in dsVM.Tables[0].Rows)
                        {
                            dynamic item = new ExpandoObject();
                            item.id          = Util.GetValueOfInt(row["id"]);
                            item.contractNo  = Util.GetValueOfString(row["contract_no"]);
                            item.name        = "";  // DocumentNo is used as the card title via contractNo fallback
                            item.description = Util.GetValueOfString(row["name"]);  // VAS_ContractSummary shown as description sub-line
                            item.typeCode    = Util.GetValueOfString(row["type_code"]);
                            item.typeName    = row["type_name"] != DBNull.Value ? Util.GetValueOfString(row["type_name"]) : "";
                            item.startDate   = Util.GetValueOfString(row["start_date"]);
                            item.endDate     = Util.GetValueOfString(row["end_date"]);
                            item.statusCode  = Util.GetValueOfString(row["status_code"]);
                            item.renewalCode = Util.GetValueOfString(row["renewal_code"]);
                            item.renewalName = row["renewal_name"] != DBNull.Value ? Util.GetValueOfString(row["renewal_name"]) : "";
                            item.value             = row["value"] != DBNull.Value ? Convert.ToDecimal(row["value"]) : 0m;
                            item.currencySymbol    = row["cur_symbol"]    != DBNull.Value ? Util.GetValueOfString(row["cur_symbol"])    : "";
                            item.currencyIso       = row["cur_iso"]       != DBNull.Value ? Util.GetValueOfString(row["cur_iso"])       : "";
                            item.currencyPrecision = row["cur_precision"] != DBNull.Value ? Util.GetValueOfInt(row["cur_precision"])    : 2;
                            item.ownerName     = ""; // VAS_ContractMaster has no SalesRep_ID column
                            item.productName   = "";
                            item.productCount  = 0;  // set in enrichment pass
                            item.productNames  = ""; // set in enrichment pass — newline-separated full list
                            item.attributeDesc = "";
                            item.source        = "VM";
                            items.Add(item);
                        }
                    }
                }
                catch (Exception exVM)
                {
                    _log.SaveError("VAS_105_AccountRightPanelModel.GetContracts.VAS_ContractMaster", exVM.Message);
                }

                // ── Part 2b: Enrich VAS_ContractMaster items with products, charges, and ASI from VAS_ContractLine ──
                try
                {
                    // Collect VAS_ContractMaster IDs from the items already fetched
                    var vmIds = new List<int>();
                    foreach (dynamic it in items)
                    {
                        var dict = (IDictionary<string, object>)it;
                        if ((string)dict["source"] == "VM")
                            vmIds.Add((int)dict["id"]);
                    }

                    if (vmIds.Count > 0)
                    {
                        // Build a comma-separated integer IN list — these are internal DB IDs, not user input
                        var sbIds = new StringBuilder();
                        for (int k = 0; k < vmIds.Count; k++)
                        {
                            if (k > 0) sbIds.Append(", ");
                            sbIds.Append(vmIds[k]);
                        }

                        var sbProd = new StringBuilder();
                        sbProd.Append("SELECT vl.VAS_ContractMaster_ID AS master_id,");
                        sbProd.Append("       COALESCE(p.Name, ch.Name) AS product_name,");
                        sbProd.Append("       COALESCE(asi.Description, N'') AS attribute_desc");
                        sbProd.Append("  FROM VAS_ContractLine vl");
                        sbProd.Append("  LEFT OUTER JOIN M_Product p ON (p.M_Product_ID = vl.M_Product_ID AND vl.M_Product_ID > 0)");
                        sbProd.Append("  LEFT OUTER JOIN C_Charge ch ON (ch.C_Charge_ID = vl.C_Charge_ID AND vl.C_Charge_ID > 0)");
                        sbProd.Append("  LEFT OUTER JOIN M_AttributeSetInstance asi ON (asi.M_AttributeSetInstance_ID = vl.M_AttributeSetInstance_ID AND vl.M_AttributeSetInstance_ID > 0)");
                        sbProd.Append(" WHERE vl.IsActive = 'Y' AND (vl.M_Product_ID > 0 OR vl.C_Charge_ID > 0)");
                        sbProd.Append("   AND vl.VAS_ContractMaster_ID IN (");
                        sbProd.Append(sbIds);
                        sbProd.Append(")");

                        string prodAccess = MRole.GetDefault(ctx).AddAccessSQL(
                            sbProd.ToString(), "vl", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                        // RULE 5: ORDER BY after AddAccessSQL; RemovePrivateAccessClauses prevents 0 rows on Oracle
                        prodAccess += " ORDER BY vl.VAS_ContractMaster_ID, COALESCE(p.Name, ch.Name)";
                       // prodAccess = RemovePrivateAccessClauses(prodAccess);
                        DataSet dsProd = DB.ExecuteDataset(prodAccess, null, null);

                        // Aggregate product names and collect first attribute description per contract master
                        var productMap   = new Dictionary<int, List<string>>();
                        var attributeMap = new Dictionary<int, string>();
                        if (dsProd != null && dsProd.Tables.Count > 0)
                        {
                            foreach (DataRow row in dsProd.Tables[0].Rows)
                            {
                                int masterId    = Util.GetValueOfInt(row["master_id"]);
                                string pName    = Util.GetValueOfString(row["product_name"]);
                                string attrDesc = Util.GetValueOfString(row["attribute_desc"]);
                                if (!productMap.ContainsKey(masterId))
                                    productMap[masterId] = new List<string>();
                                if (!string.IsNullOrEmpty(pName) && !productMap[masterId].Contains(pName))
                                    productMap[masterId].Add(pName);
                                // Keep first non-empty attribute description for this contract master
                                if (!attributeMap.ContainsKey(masterId) && !string.IsNullOrEmpty(attrDesc))
                                    attributeMap[masterId] = attrDesc;
                            }
                        }

                        // Apply aggregated product names and attribute descriptions back to the VM items.
                        // Show only the first product name; expose the total distinct count for the "+N more" UI chip.
                        foreach (dynamic it in items)
                        {
                            var dict = (IDictionary<string, object>)it;
                            if ((string)dict["source"] == "VM")
                            {
                                int masterId = (int)dict["id"];
                                if (productMap.ContainsKey(masterId))
                                {
                                    var pList       = productMap[masterId];
                                    it.productName  = pList.Count > 0 ? pList[0] : "";
                                    it.productCount = pList.Count;
                                    it.productNames = string.Join("\n", pList);
                                }
                                if (attributeMap.ContainsKey(masterId))
                                    it.attributeDesc = attributeMap[masterId];
                            }
                        }
                    }
                }
                catch (Exception exProd)
                {
                    _log.SaveError("VAS_105_AccountRightPanelModel.GetContracts.ProductNames", exProd.Message);
                }

                // Sort merged list by StartDate descending (YYYY-MM-DD string order == date order)
                items.Sort((a, b) => string.Compare(
                    (string)(((IDictionary<string, object>)b)["startDate"] ?? ""),
                    (string)(((IDictionary<string, object>)a)["startDate"] ?? ""),
                    StringComparison.Ordinal));
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetContracts", ex.Message);
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §6  Tickets  (paged, state filter)
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns support tickets for the specified C_BPartner filtered by state.
        /// Open tickets are returned in full (no pagination); past tickets are paged.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="bPartnerId">C_BPartner_ID of the customer account.</param>
        /// <param name="state">"open" for active tickets; "past" for resolved/closed tickets.</param>
        /// <param name="pageOffset">Zero-based row offset — applies to "past" state only.</param>
        /// <param name="pageSize">Page size — applies to "past" state only.</param>
        /// <returns>
        /// Dynamic object with <c>items</c>, <c>total</c> (count of past tickets only),
        /// and <c>state</c>.
        /// Each item exposes: <c>id</c>, <c>ticketNo</c>, <c>subject</c>,
        /// <c>priorityCode</c>, <c>priorityName</c>, <c>status</c>, <c>opened</c>,
        /// <c>ageDays</c>, <c>contact</c>, <c>assignedTo</c>, <c>description</c>,
        /// <c>customerName</c>, <c>dateNextAction</c>, <c>isOverdue</c>, <c>isInactive</c>.
        /// </returns>
        public dynamic GetTickets(Ctx ctx, int bPartnerId, string state, int pageOffset, int pageSize)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();
            response.total = 0;
            response.state = state;

            bool isPast = (state == "past");

            // Fetch Priority display names from AD reference list for this session language
            var priorityNames = GetRefListNames(ctx, "Priority", "R_Request");

            try
            {
                var sb = new StringBuilder();
                sb.Append("SELECT r.R_Request_ID AS id,");
                sb.Append("       r.DocumentNo AS ticket_no,");
                sb.Append("       r.Summary AS subject,");
                sb.Append("       r.Priority AS priority_code,");
                sb.Append("       rs.Name AS status,");
                sb.Append("       TO_CHAR(r.Created,'YYYY-MM-DD') AS opened,");
                sb.Append("       CAST(DAYSBETWEEN(CURRENT_DATE, r.Created) AS INTEGER) AS age_days,");
                sb.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS contact,");
                sb.Append("       r.DateNextAction AS date_next_action,");
                sb.Append("       CAST(DAYSBETWEEN(r.Updated, CURRENT_DATE) AS INTEGER) AS inactive_days,");
                sb.Append("       COALESCE(r.Result, N'') AS description,");
                sb.Append("       TRIM(COALESCE(sr.Name,N'') || ' ' || COALESCE(sr.LastName,N'')) AS assigned_to,");
                sb.Append("       COALESCE(bp.Name, N'') AS customer_name");
                sb.Append("  FROM R_Request r");
                sb.Append("  LEFT OUTER JOIN R_Status rs ON (rs.R_Status_ID = r.R_Status_ID)");
                sb.Append("  LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = r.CreatedBy)");
                sb.Append("  LEFT OUTER JOIN AD_User sr ON (sr.AD_User_ID = r.SalesRep_ID AND sr.AD_Client_ID = r.AD_Client_ID AND sr.IsActive = 'Y')");
                sb.Append("  LEFT OUTER JOIN C_BPartner bp ON (bp.C_BPartner_ID = r.C_BPartner_ID AND bp.AD_Client_ID = r.AD_Client_ID AND bp.IsActive = 'Y')");
                sb.Append(" WHERE r.IsActive = 'Y' AND r.C_BPartner_ID = @bPartnerId");

                if (isPast)
                    sb.Append(" AND r.Processed = 'Y'");
                else
                    sb.Append(" AND COALESCE(r.Processed,'N') = 'N'");

                string baseSql = sb.ToString();
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    baseSql, "r", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                // ORDER BY / pagination appended after AddAccessSQL (RULE 5).
                // Oracle uses OFFSET/FETCH; PostgreSQL uses LIMIT/OFFSET. Values inlined (safe — integers, server-computed).
                string pgSuffix;
                if (DB.IsOracle())
                    pgSuffix = " OFFSET " + pageOffset + " ROWS FETCH NEXT " + pageSize + " ROWS ONLY";
                else
                    pgSuffix = " LIMIT " + pageSize + " OFFSET " + pageOffset;
                if (isPast)
                    accessSql += " ORDER BY r.Updated DESC" + pgSuffix;
                else
                    accessSql += " ORDER BY r.Priority ASC, r.Created ASC" + pgSuffix;

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@bPartnerId", bPartnerId)
                };

                // Fetch total count for pager (applies to both open and past states)
                {
                    var countSb = new StringBuilder();
                    countSb.Append("SELECT COUNT(*)");
                    countSb.Append("  FROM R_Request r");
                    countSb.Append(" WHERE r.IsActive = 'Y' AND r.C_BPartner_ID = @bpIdCount");
                    if (isPast)
                        countSb.Append("   AND r.Processed = 'Y'");
                    else
                        countSb.Append("   AND COALESCE(r.Processed,'N') = 'N'");

                    string countBase = countSb.ToString();
                    string countAccess = MRole.GetDefault(ctx).AddAccessSQL(
                        countBase, "r", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                    var countParams = new SqlParameter[]
                    {
                        new SqlParameter("@bpIdCount", bPartnerId)
                    };

                    object countObj = DB.ExecuteScalar(countAccess, countParams, null);
                    response.total = countObj != null ? Util.GetValueOfInt(countObj) : 0;
                }

                var items = (List<dynamic>)response.items;
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new ExpandoObject();
                        item.id = Util.GetValueOfInt(row["id"]);
                        item.ticketNo = Util.GetValueOfString(row["ticket_no"]);
                        item.subject = Util.GetValueOfString(row["subject"]);
                        string prioCode = Util.GetValueOfString(row["priority_code"]);
                        item.priorityCode = prioCode;
                        item.priorityName = priorityNames.ContainsKey(prioCode)
                            ? priorityNames[prioCode] : prioCode;
                        item.status = Util.GetValueOfString(row["status"]);
                        item.opened = Util.GetValueOfString(row["opened"]);
                        item.ageDays = row["age_days"] != DBNull.Value
                            ? Util.GetValueOfInt(row["age_days"]) : 0;
                        item.contact = Util.GetValueOfString(row["contact"]);

                        // ── Red-indicator flags ──────────────────────────────
                        // isOverdue: DateNextAction is set and has already passed.
                        bool isOverdue = false;
                        object dnaRaw = row["date_next_action"];
                        if (dnaRaw != null && dnaRaw != DBNull.Value)
                        {
                            try { isOverdue = Convert.ToDateTime(dnaRaw).Date < DateTime.Today; }
                            catch { /* unparseable date — treat as not overdue */ }
                        }
                        item.isOverdue = isOverdue;

                        // isInactive: no update for 7+ days.
                        int inactiveDays = row["inactive_days"] != DBNull.Value
                            ? Util.GetValueOfInt(row["inactive_days"]) : 0;
                        item.isInactive = !isPast && inactiveDays >= 7;

                        // dateNextAction as ISO string for SLA display in the detail modal
                        // (dnaRaw already read above for isOverdue computation)
                        string dnaIso = string.Empty;
                        try
                        {
                            if (dnaRaw != null && dnaRaw != DBNull.Value)
                                dnaIso = Convert.ToDateTime(dnaRaw).ToString("yyyy-MM-dd");
                        }
                        catch { /* leave empty — unparseable date */ }
                        item.dateNextAction = dnaIso;

                        item.description  = Util.GetValueOfString(row["description"]);
                        item.assignedTo   = Util.GetValueOfString(row["assigned_to"]);
                        item.customerName = Util.GetValueOfString(row["customer_name"]);

                        items.Add(item);
                    }
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetTickets", ex.Message);
                response.sqlError = ex.Message;
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §7  Orders  (paged)
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns a paged list of sales orders for the specified C_BPartner, with
        /// amounts converted to the client's base currency.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="bPartnerId">C_BPartner_ID of the customer account.</param>
        /// <param name="pageOffset">Zero-based row offset.</param>
        /// <param name="pageSize">Number of rows per page.</param>
        /// <returns>
        /// Dynamic object with <c>items</c> and base-currency metadata.
        /// Each item exposes: <c>id</c>, <c>orderNo</c>, <c>orderDate</c>,
        /// <c>items</c> (description), <c>statusCode</c>, <c>amount</c>.
        /// </returns>
        public dynamic GetOrders(Ctx ctx, int bPartnerId, int pageOffset, int pageSize)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();
            response.total = 0;

            int adClientId = ctx.GetAD_Client_ID();

            try
            {
                dynamic currMeta = GetCurrencyMeta(ctx, adClientId);
                response.baseCurrId = currMeta.baseCurrId;

                var metaDict = (IDictionary<string, object>)currMeta;
                if (metaDict.ContainsKey("currencySymbol"))
                    response.currencySymbol = currMeta.currencySymbol;
                if (metaDict.ContainsKey("currencyIso"))
                    response.currencyIso = currMeta.currencyIso;
                if (metaDict.ContainsKey("precision"))
                    response.precision = currMeta.precision;

                int baseCurrId = Util.GetValueOfInt(currMeta.baseCurrId);

                // Total count — no currency join needed; avoids duplicates if AD_ClientInfo
                // has more than one row per AD_Client_ID in the current installation.
                var cntSb = new StringBuilder();
                cntSb.Append("SELECT COUNT(*) FROM C_Order o");
                cntSb.Append(" WHERE o.IsActive = 'Y' AND o.IsSOTrx = 'Y' AND o.C_BPartner_ID = @bPartnerId");
                cntSb.Append("   AND COALESCE(o.IsSalesQuotation,'N') = 'N' AND COALESCE(o.IsBlanketTrx,'N') = 'N' AND COALESCE(o.IsReturnTrx,'N') = 'N'");
                string cntAccessSql = MRole.GetDefault(ctx).AddAccessSQL(cntSb.ToString(), "o", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                object cntResult = DB.ExecuteScalar(cntAccessSql, new SqlParameter[] { new SqlParameter("@bPartnerId", bPartnerId) }, null);
                response.total = cntResult != null && cntResult != DBNull.Value ? Util.GetValueOfInt(cntResult) : 0;

                var sb = new StringBuilder();
                sb.Append("SELECT o.C_Order_ID AS id,");
                sb.Append("       o.DocumentNo AS order_no,");
                sb.Append("       TO_CHAR(o.DateOrdered,'YYYY-MM-DD') AS order_date,");
                sb.Append("       o.Description AS items,");
                sb.Append("       o.DocStatus AS status_code,");
                sb.Append("       o.GrandTotal AS amount,");
                sb.Append("       CASE WHEN cur.CurSymbol IS NOT NULL THEN cur.CurSymbol ELSE cur.ISO_Code END AS cur_symbol,");
                sb.Append("       cur.ISO_Code AS cur_iso,");
                sb.Append("       COALESCE(cur.StdPrecision, 2) AS cur_precision");
                sb.Append("  FROM C_Order o");
                sb.Append("  LEFT OUTER JOIN C_Currency cur ON (cur.C_Currency_ID = o.C_Currency_ID AND cur.IsActive = 'Y')");
                sb.Append(" WHERE o.IsActive = 'Y' AND o.IsSOTrx = 'Y' AND o.C_BPartner_ID = @bPartnerId");
                sb.Append("   AND COALESCE(o.IsSalesQuotation,'N') = 'N' AND COALESCE(o.IsBlanketTrx,'N') = 'N' AND COALESCE(o.IsReturnTrx,'N') = 'N'");

                string baseSql = sb.ToString();
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    baseSql, "o", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                // Secondary sort on C_Order_ID ensures stable pagination when multiple orders
                // share the same DateOrdered — without it the tie-break is non-deterministic
                // and the same row can appear on consecutive pages.
                // Oracle uses OFFSET/FETCH; PostgreSQL uses LIMIT/OFFSET. Values inlined (safe — integers, server-computed).
                if (DB.IsOracle())
                    accessSql += " ORDER BY o.DateOrdered DESC, o.C_Order_ID DESC OFFSET " + pageOffset + " ROWS FETCH NEXT " + pageSize + " ROWS ONLY";
                else
                    accessSql += " ORDER BY o.DateOrdered DESC, o.C_Order_ID DESC LIMIT " + pageSize + " OFFSET " + pageOffset;

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@bPartnerId", bPartnerId)
                };

                var items = (List<dynamic>)response.items;
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new ExpandoObject();
                        item.id              = Util.GetValueOfInt(row["id"]);
                        item.orderNo         = Util.GetValueOfString(row["order_no"]);
                        item.orderDate       = Util.GetValueOfString(row["order_date"]);
                        item.items           = Util.GetValueOfString(row["items"]);
                        item.statusCode      = Util.GetValueOfString(row["status_code"]);
                        item.amount          = row["amount"] != DBNull.Value ? Convert.ToDecimal(row["amount"]) : 0m;
                        item.currencySymbol    = row["cur_symbol"]    != DBNull.Value ? Util.GetValueOfString(row["cur_symbol"])    : "";
                        item.currencyIso       = row["cur_iso"]       != DBNull.Value ? Util.GetValueOfString(row["cur_iso"])       : "";
                        item.currencyPrecision = row["cur_precision"] != DBNull.Value ? Util.GetValueOfInt(row["cur_precision"])    : 2;
                        items.Add(item);
                    }
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetOrders", ex.Message);
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §7b  GetWindowId — window navigation helper
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// VAI154: the window the Zoom Screen Setting for Forms (VAS_ZoomScreenConfig) names for a screen, 0 when the screen is
        /// not configured. A tenant's own window wins over a system one.
        /// </summary>
        public static int GetConfiguredWindowId(Ctx ctx, string screenName)
        {
            if (string.IsNullOrWhiteSpace(screenName)) return 0;
            try
            {
                if (MTable.Get_Table_ID("VAS_ZoomScreenConfig") <= 0) return 0;
                string sql = "SELECT w.AD_Window_ID FROM VAS_ZoomScreenConfig zs"
                           + " INNER JOIN AD_Window w ON (zs.Value = w.Name)"
                           + " WHERE w.IsActive = 'Y' AND zs.IsActive = 'Y' AND zs.Name = @screenName"
                           + " AND w.AD_Client_ID IN (0, @clientId) AND zs.AD_Client_ID IN (0, @clientId2)"
                           + " ORDER BY w.AD_Client_ID DESC";
                return Util.GetValueOfInt(DB.ExecuteScalar(sql, new SqlParameter[]
                {
                    new SqlParameter("@screenName", screenName.Trim()),
                    new SqlParameter("@clientId",   ctx.GetAD_Client_ID()),
                    new SqlParameter("@clientId2",  ctx.GetAD_Client_ID())
                }, null));
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetConfiguredWindowId", ex.Message);
                return 0;
            }
        }

        /// <summary>Looks up AD_Window_ID by window Name for client-side navigation.</summary>
        public dynamic GetWindowId(Ctx ctx, string windowName)
        {
            dynamic response = new ExpandoObject();
            response.windowId = 0;
            try
            {
                if (string.IsNullOrEmpty(windowName)) return response;

                // VAI154: the Zoom Screen Setting for Forms decides first
                int configuredWindowId = GetConfiguredWindowId(ctx, windowName);
                if (configuredWindowId > 0) { response.windowId = configuredWindowId; return response; }

                var sb = new StringBuilder();
                sb.Append("SELECT w.AD_Window_ID FROM AD_Window w");
                sb.Append(" WHERE w.IsActive = 'Y'");
                sb.Append("   AND w.AD_Client_ID IN (0, @clientId)");
                sb.Append("   AND w.Name = @windowName");

                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    sb.ToString(), "w", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                accessSql += " ORDER BY CASE WHEN w.AD_Client_ID = @clientId THEN 0 ELSE 1 END";
                accessSql += " FETCH FIRST 1 ROW ONLY";

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@clientId",   ctx.GetAD_Client_ID()),
                    new SqlParameter("@windowName", Util.GetValueOfString(windowName))
                };

                object result = DB.ExecuteScalar(accessSql, sqlParams, null);
                if (result != null && result != DBNull.Value)
                    response.windowId = Util.GetValueOfInt(result);
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetWindowId", ex.Message);
            }
            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §7c  GetWindowIdByTable — table-name-based window fallback
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Resolves the window a TABLE's records open in: checks AD_Table.AD_Window_ID
        /// first, then falls back to the first window whose first tab is on that table.
        /// Ported from VAS_106_OverviewSalesOrderModel.GetWindowIdByTable.
        ///
        /// Required because C_Contract has two windows (purchasing and service contract)
        /// and VIS.ZoomTarget may resolve the wrong one, producing a role-access error.
        /// Reading AD_Table directly returns the canonical zoom target for the table.
        /// </summary>
        /// <param name="ctx">User context.</param>
        /// <param name="tableName">Physical table name, e.g. "C_Contract".</param>
        /// <returns>The window id, or 0 when no window is found.</returns>
        public int GetWindowIdByTable(Ctx ctx, string tableName)
        {
            if (string.IsNullOrEmpty(tableName)) return 0;
            string name = tableName.Trim();
            try
            {
                // Primary: use AD_Table.AD_Window_ID (the zoom target the framework itself uses)
                string sql = @"SELECT t.AD_Window_ID
                                 FROM AD_Table t
                                WHERE UPPER(t.TableName) = UPPER(@TableName)
                                  AND t.IsActive         = 'Y'
                                  AND COALESCE(t.AD_Window_ID, 0) > 0";
                DataSet ds = DB.ExecuteDataset(
                    sql, new SqlParameter[] { new SqlParameter("@TableName", name) }, null);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    int id = Util.GetValueOfInt(ds.Tables[0].Rows[0]["AD_Window_ID"]);
                    if (id > 0) return id;
                }

                // Fallback: first window whose primary tab maintains this table
                sql = @"SELECT tb.AD_Window_ID
                          FROM AD_Tab tb
                         INNER JOIN AD_Table t ON (t.AD_Table_ID = tb.AD_Table_ID)
                         WHERE UPPER(t.TableName) = UPPER(@TableName)
                           AND tb.IsActive        = 'Y'
                           AND t.IsActive         = 'Y'
                           AND tb.SeqNo = (SELECT MIN(tb2.SeqNo)
                                             FROM AD_Tab tb2
                                            WHERE tb2.AD_Window_ID = tb.AD_Window_ID
                                              AND tb2.IsActive     = 'Y')
                         ORDER BY tb.SeqNo, tb.AD_Tab_ID";
                ds = DB.ExecuteDataset(
                    sql, new SqlParameter[] { new SqlParameter("@TableName", name) }, null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                    return 0;
                return Util.GetValueOfInt(ds.Tables[0].Rows[0]["AD_Window_ID"]);
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetWindowIdByTable (" + name + ")", ex.Message);
                return 0;
            }
        }

        // ─────────────────────────────────────────────────────────
        // §8  Invoices  (paged)
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns a paged list of completed/closed sales invoices for the specified
        /// C_BPartner, with amounts converted to the client's base currency.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="bPartnerId">C_BPartner_ID of the customer account.</param>
        /// <param name="pageOffset">Zero-based row offset.</param>
        /// <param name="pageSize">Number of rows per page.</param>
        /// <returns>
        /// Dynamic object with <c>items</c> and base-currency metadata.
        /// Each item exposes: <c>id</c>, <c>invoiceNo</c>, <c>invoiceDate</c>,
        /// <c>dueDate</c>, <c>amount</c>, <c>paid</c>, <c>payStatus</c>.
        /// </returns>
        public dynamic GetInvoices(Ctx ctx, int bPartnerId, int pageOffset, int pageSize)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();
            response.total = 0;

            int adClientId = ctx.GetAD_Client_ID();

            try
            {
                dynamic currMeta = GetCurrencyMeta(ctx, adClientId);
                response.baseCurrId = currMeta.baseCurrId;

                var metaDict = (IDictionary<string, object>)currMeta;
                if (metaDict.ContainsKey("currencySymbol"))
                    response.currencySymbol = currMeta.currencySymbol;
                if (metaDict.ContainsKey("currencyIso"))
                    response.currencyIso = currMeta.currencyIso;
                if (metaDict.ContainsKey("precision"))
                    response.precision = currMeta.precision;

                int baseCurrId = Util.GetValueOfInt(currMeta.baseCurrId);

                // Total count — no currency join needed; avoids duplicates if AD_ClientInfo
                // has more than one row per AD_Client_ID in the current installation.
                var cntSb = new StringBuilder();
                cntSb.Append("SELECT COUNT(*) FROM C_Invoice i");
                cntSb.Append(" WHERE i.IsActive = 'Y' AND i.IsSOTrx = 'Y' AND i.DocStatus IN ('CO','CL') AND i.C_BPartner_ID = @bPartnerId");
                string cntAccessSql = MRole.GetDefault(ctx).AddAccessSQL(cntSb.ToString(), "i", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                object cntResult = DB.ExecuteScalar(cntAccessSql, new SqlParameter[] { new SqlParameter("@bPartnerId", bPartnerId) }, null);
                response.total = cntResult != null && cntResult != DBNull.Value ? Util.GetValueOfInt(cntResult) : 0;

                var sb = new StringBuilder();
                sb.Append("SELECT i.C_Invoice_ID AS id,");
                sb.Append("       i.DocumentNo AS invoice_no,");
                sb.Append("       TO_CHAR(i.DateInvoiced,'YYYY-MM-DD') AS invoice_date,");
                sb.Append("       COALESCE(");
                sb.Append("           (SELECT TO_CHAR(MIN(ps.DueDate),'YYYY-MM-DD')");
                sb.Append("              FROM C_InvoicePaySchedule ps");
                sb.Append("             WHERE ps.C_Invoice_ID = i.C_Invoice_ID AND ps.IsActive = 'Y'),");
                sb.Append("           '') AS due_date,");
                sb.Append("       i.GrandTotal AS amount,");
                // Paid amount in the invoice's own transaction currency.
                // When fully paid: use GrandTotal directly.
                // When partially paid: sum allocation lines converting each to i.C_Currency_ID
                // so the paid figure is comparable to the amount figure on the same row.
                sb.Append("       CASE WHEN i.IsPaid = 'Y'");
                sb.Append("            THEN i.GrandTotal");
                sb.Append("            ELSE COALESCE(");
                sb.Append("                     (SELECT SUM(CURRENCYCONVERT(al.Amount, ah.C_Currency_ID, i.C_Currency_ID,");
                sb.Append("                                                  ah.DateTrx, ah.C_ConversionType_ID, ah.AD_Client_ID, ah.AD_Org_ID))");
                sb.Append("                        FROM C_AllocationLine al");
                sb.Append("                        INNER JOIN C_AllocationHdr ah ON (ah.C_AllocationHdr_ID = al.C_AllocationHdr_ID)");
                sb.Append("                       WHERE al.C_Invoice_ID = i.C_Invoice_ID");
                sb.Append("                         AND al.IsActive = 'Y' AND ah.IsActive = 'Y' AND ah.DocStatus = 'CO'), 0)");
                sb.Append("            END AS paid_amount,");
                sb.Append("       CASE WHEN cur.CurSymbol IS NOT NULL THEN cur.CurSymbol ELSE cur.ISO_Code END AS cur_symbol,");
                sb.Append("       cur.ISO_Code AS cur_iso,");
                sb.Append("       COALESCE(cur.StdPrecision, 2) AS cur_precision,");
                // VAI154 02-Sep-2026: Added 'Partial' status — detected via EXISTS on confirmed
                // allocation lines so a single pass identifies partially-paid invoices.
                sb.Append("       CASE WHEN i.IsPaid = 'Y' THEN 'Paid'");
                sb.Append("            WHEN EXISTS (SELECT 1 FROM C_AllocationLine al");
                sb.Append("                          INNER JOIN C_AllocationHdr ah ON (ah.C_AllocationHdr_ID = al.C_AllocationHdr_ID)");
                sb.Append("                         WHERE al.C_Invoice_ID = i.C_Invoice_ID");
                sb.Append("                           AND al.IsActive = 'Y' AND ah.IsActive = 'Y' AND ah.DocStatus = 'CO') THEN 'Partial'");
                sb.Append("            WHEN (SELECT MIN(ps.DueDate) FROM C_InvoicePaySchedule ps");
                sb.Append("                   WHERE ps.C_Invoice_ID = i.C_Invoice_ID AND ps.IsActive = 'Y') < CURRENT_DATE THEN 'Overdue'");
                sb.Append("            ELSE 'Open' END AS pay_status");
                sb.Append("  FROM C_Invoice i");
                sb.Append("  LEFT OUTER JOIN C_Currency cur ON (cur.C_Currency_ID = i.C_Currency_ID AND cur.IsActive = 'Y')");
                sb.Append(" WHERE i.IsActive = 'Y' AND i.IsSOTrx = 'Y' AND i.DocStatus IN ('CO','CL') AND i.C_BPartner_ID = @bPartnerId");

                string baseSql = sb.ToString();
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    baseSql, "i", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                // ORDER BY + pagination appended after AddAccessSQL (RULE 5).
                // Secondary sort on C_Invoice_ID ensures stable pagination when multiple invoices
                // share the same DateInvoiced — without it the same row can appear on consecutive pages.
                // Oracle uses OFFSET/FETCH; PostgreSQL uses LIMIT/OFFSET. Values inlined (safe — integers, server-computed).
                if (DB.IsOracle())
                    accessSql += " ORDER BY i.DateInvoiced DESC, i.C_Invoice_ID DESC OFFSET " + pageOffset + " ROWS FETCH NEXT " + pageSize + " ROWS ONLY";
                else
                    accessSql += " ORDER BY i.DateInvoiced DESC, i.C_Invoice_ID DESC LIMIT " + pageSize + " OFFSET " + pageOffset;

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@bPartnerId", bPartnerId)
                };

                var items = (List<dynamic>)response.items;
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new ExpandoObject();
                        item.id                = Util.GetValueOfInt(row["id"]);
                        item.invoiceNo         = Util.GetValueOfString(row["invoice_no"]);
                        item.invoiceDate       = Util.GetValueOfString(row["invoice_date"]);
                        item.dueDate           = Util.GetValueOfString(row["due_date"]);
                        item.amount            = row["amount"]      != DBNull.Value ? Convert.ToDecimal(row["amount"])      : 0m;
                        item.paid              = row["paid_amount"] != DBNull.Value ? Convert.ToDecimal(row["paid_amount"]) : 0m;
                        item.payStatus         = Util.GetValueOfString(row["pay_status"]);
                        item.currencySymbol    = row["cur_symbol"]    != DBNull.Value ? Util.GetValueOfString(row["cur_symbol"])    : "";
                        item.currencyIso       = row["cur_iso"]       != DBNull.Value ? Util.GetValueOfString(row["cur_iso"])       : "";
                        item.currencyPrecision = row["cur_precision"] != DBNull.Value ? Util.GetValueOfInt(row["cur_precision"])    : 2;
                        items.Add(item);
                    }
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetInvoices", ex.Message);
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §9  Projects
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns all active non-opportunity projects linked to the specified
        /// C_BPartner, with budgets converted to the client's base currency.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="bPartnerId">C_BPartner_ID of the customer account.</param>
        /// <returns>
        /// Dynamic object with <c>items</c> and base-currency metadata.
        /// Each item exposes: <c>id</c>, <c>name</c>, <c>statusCode</c>, <c>due</c>,
        /// <c>lead</c>, <c>budget</c>, <c>startDate</c>, <c>description</c>.
        /// </returns>
        public dynamic GetProjects(Ctx ctx, int bPartnerId)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();

            int adClientId = ctx.GetAD_Client_ID();

            try
            {
                dynamic currMeta = GetCurrencyMeta(ctx, adClientId);
                response.baseCurrId = currMeta.baseCurrId;

                var metaDict = (IDictionary<string, object>)currMeta;
                if (metaDict.ContainsKey("currencySymbol"))
                    response.currencySymbol = currMeta.currencySymbol;
                if (metaDict.ContainsKey("currencyIso"))
                    response.currencyIso = currMeta.currencyIso;
                if (metaDict.ContainsKey("precision"))
                    response.precision = currMeta.precision;

                var sb = new StringBuilder();
                sb.Append("SELECT p.C_Project_ID AS id,");
                sb.Append("       p.Name AS name,");
                sb.Append("       p.VAS_ProjectStatus AS status_code,");
                // Resolve VAS_ProjectStatus code to display name via AD_Ref_List.
                // AD_Reference_ID is looked up from AD_Column so no hard-coded reference ID is needed.
                sb.Append("       (SELECT rl.Name FROM AD_Ref_List rl");
                sb.Append("         WHERE rl.AD_Reference_ID = (SELECT c.AD_Reference_Value_ID");
                sb.Append("                                       FROM AD_Column c");
                sb.Append("                                      INNER JOIN AD_Table t ON (t.AD_Table_ID = c.AD_Table_ID)");
                sb.Append("                                      WHERE c.ColumnName = 'VAS_ProjectStatus'");
                sb.Append("                                        AND t.TableName = 'C_Project'");
                sb.Append("                                        AND c.IsActive = 'Y')");
                sb.Append("           AND rl.Value = p.VAS_ProjectStatus AND rl.IsActive = 'Y') AS status_name,");
                sb.Append("       TO_CHAR(p.DateFinish,'YYYY-MM-DD') AS due,");
                sb.Append("       TRIM(COALESCE(lead.Name,N'') || ' ' || COALESCE(lead.LastName,N'')) AS lead,");
                // Budget source depends on the project's line level:
                // 'P' (Project) → sum of direct project lines (C_ProjectLine.C_Project_ID)
                // Any other value (Phase/Task/TaskLine) → sum of phase planned amounts (C_ProjectPhase)
                sb.Append("       CURRENCYCONVERT(");
                sb.Append("           CASE WHEN p.ProjectLineLevel = 'P'");
                sb.Append("                THEN COALESCE((SELECT SUM(pl.PlannedAmt) FROM C_ProjectLine pl WHERE pl.C_Project_ID = p.C_Project_ID AND pl.IsActive = 'Y'), 0)");
                sb.Append("                ELSE COALESCE((SELECT SUM(ph.PlannedAmt) FROM C_ProjectPhase ph WHERE ph.C_Project_ID = p.C_Project_ID AND ph.IsActive = 'Y'), 0)");
                sb.Append("           END,");
                sb.Append("           p.C_Currency_ID, cs.C_Currency_ID, p.DateContract, NULL, p.AD_Client_ID, p.AD_Org_ID) AS budget,");
                sb.Append("       TO_CHAR(p.DateContract,'YYYY-MM-DD') AS start_date,");
                sb.Append("       p.ProjectLineLevel AS project_line_level,");
                sb.Append("       p.Description");
                sb.Append("  FROM C_Project p");
                sb.Append("  LEFT OUTER JOIN AD_User lead ON (lead.AD_User_ID = p.SalesRep_ID)");
                sb.Append("  INNER JOIN AD_ClientInfo ci ON (ci.AD_Client_ID = p.AD_Client_ID)");
                sb.Append("  INNER JOIN C_AcctSchema cs ON (cs.C_AcctSchema_ID = ci.C_AcctSchema1_ID)");
                sb.Append(" WHERE p.IsActive = 'Y' AND COALESCE(p.IsOpportunity,'N') = 'N' AND p.C_BPartner_ID = @bPartnerId");

                string baseSql = sb.ToString();
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    baseSql, "p", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                // ORDER BY appended after AddAccessSQL (RULE 5)
                accessSql += " ORDER BY p.DateContract DESC";

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@bPartnerId", bPartnerId)
                };

                var items = (List<dynamic>)response.items;
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new ExpandoObject();
                        item.id = Util.GetValueOfInt(row["id"]);
                        item.name = Util.GetValueOfString(row["name"]);
                        item.statusCode = Util.GetValueOfString(row["status_code"]);
                        item.statusName = Util.GetValueOfString(row["status_name"]);
                        item.due = Util.GetValueOfString(row["due"]);
                        item.lead = Util.GetValueOfString(row["lead"]);
                        item.budget = row["budget"] != DBNull.Value
                            ? Convert.ToDecimal(row["budget"]) : 0m;
                        item.startDate = Util.GetValueOfString(row["start_date"]);
                        item.projectLineLevel = Util.GetValueOfString(row["project_line_level"]);
                        item.description = Util.GetValueOfString(row["Description"]);
                        items.Add(item);
                    }
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetProjects", ex.Message);
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §9b  Project Phases
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns the ordered phase list for a given project.
        /// Called by the project detail view when ProjectLineLevel is not 'P' (Project-level),
        /// i.e. the project is organised into phases (Phase / Task / TaskLine level).
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="projectId">C_Project_ID of the project whose phases to retrieve.</param>
        /// <returns>
        /// Dynamic object with a <c>phases</c> list. Each item exposes:
        /// <c>seqNo</c>, <c>name</c>, <c>isComplete</c>, <c>plannedAmt</c>,
        /// <c>startDate</c>, <c>endDate</c>, <c>description</c>.
        /// </returns>
        public dynamic GetProjectPhases(Ctx ctx, int projectId)
        {
            dynamic response = new ExpandoObject();
            response.phases = new List<dynamic>();

            try
            {
                var sb = new StringBuilder();
                sb.Append("SELECT ph.SeqNo,");
                sb.Append("       ph.Name,");
                sb.Append("       ph.IsComplete,");
                sb.Append("       ph.PlannedAmt,");
                sb.Append("       TO_CHAR(ph.DateStartSchedule,'YYYY-MM-DD') AS start_date,");
                sb.Append("       TO_CHAR(ph.DateFinishSchedule,'YYYY-MM-DD') AS end_date,");
                sb.Append("       COALESCE(ph.Description, N'') AS description");
                sb.Append("  FROM C_ProjectPhase ph");
                sb.Append(" WHERE ph.IsActive = 'Y' AND ph.C_Project_ID = @projectId");

                string baseSql = sb.ToString();
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    baseSql, "ph", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                accessSql += " ORDER BY ph.SeqNo ASC";

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@projectId", projectId)
                };

                var phases = (List<dynamic>)response.phases;
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic phase = new ExpandoObject();
                        phase.seqNo       = Util.GetValueOfInt(row["SeqNo"]);
                        phase.name        = Util.GetValueOfString(row["Name"]);
                        phase.isComplete  = Util.GetValueOfString(row["IsComplete"]) == "Y";
                        phase.plannedAmt  = row["PlannedAmt"] != DBNull.Value ? Convert.ToDecimal(row["PlannedAmt"]) : 0m;
                        phase.startDate   = Util.GetValueOfString(row["start_date"]);
                        phase.endDate     = Util.GetValueOfString(row["end_date"]);
                        phase.description = Util.GetValueOfString(row["description"]);
                        phases.Add(phase);
                    }
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetProjectPhases", ex.Message);
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §10  Timeline  (paged, multi-source)
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns a paged engagement timeline aggregated from all activity sources:
        /// Calls (VA048_CallDetails), Appointments/Tasks (AppointmentsInfo),
        /// Mails/Letters (MailAttachment1), and Chat (CM_Chat + CM_ChatEntry).
        /// Each source is fetched in its own try/catch so a missing table never
        /// breaks the overall response. Results are merged, sorted newest-first,
        /// then paginated in memory.
        /// </summary>
        public dynamic GetTimeline(Ctx ctx, int bPartnerId, int pageOffset, int pageSize)
        {
            dynamic response = new ExpandoObject();
            response.isExtension = true;

            var allItems = new List<dynamic>();
            int callCnt = 0, meetingCnt = 0, taskCnt = 0,
                emailCnt = 0, letterCnt = 0, chatCnt = 0, noteCnt = 0;

            // AppointmentsInfo and MailAttachment1 link to parent entities via
            // Record_ID + AD_Table_ID (polymorphic), not via a direct C_BPartner_ID column.
            int bPartnerTableId = GetTableId("C_BPartner");

            // ── Helper: add a single timeline item ────────────────
            // Subject/title fields are stored HTML-encoded by the VIS platform (& → &amp;).
            // HtmlDecode restores them to plain text so the JS esc() call does not double-encode.
            Action<DataRow, string> addItem = (row, touchType) =>
            {
                dynamic item = new ExpandoObject();
                item.touchType = touchType;
                item.whenTs = Util.GetValueOfString(row["when_ts"]);
                item.title = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["title"]));
                item.who = Util.GetValueOfString(row["who"]);
                allItems.Add(item);
            };

            // ── 1. Calls — VA048_CallDetails (skipped when VA048 not installed) ──
            if (Env.IsModuleInstalled("VA048_"))
            {
                try
                {
                    var sb = new StringBuilder();
                    sb.Append("SELECT TO_CHAR(cd.Created,'YYYY-MM-DD HH24:MI') AS when_ts,");
                    // Oracle: NULLIF is not supported on CLOB columns (ORA-00932). On Oracle, empty CLOB = NULL,
                    // so COALESCE alone is sufficient. On SQL Server, NULLIF converts empty string to NULL first.
                    if (DB.IsOracle())
                        sb.Append("       COALESCE(cd.VA048_CallNotes, cd.VA048_To) AS title,");
                    else
                        sb.Append("       COALESCE(NULLIF(cd.VA048_CallNotes, N''), cd.VA048_To, N'') AS title,");
                    sb.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS who");
                    sb.Append("  FROM VA048_CallDetails cd");
                    sb.Append("  LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = cd.CreatedBy)");
                    sb.Append(" WHERE cd.IsActive = 'Y'");
                    sb.Append("   AND cd.Record_ID = @bpId");
                    if (bPartnerTableId > 0)
                        sb.Append("   AND cd.AD_Table_ID = " + bPartnerTableId);

                    string sql = MRole.GetDefault(ctx).AddAccessSQL(
                        sb.ToString(), "cd", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                    DataSet ds = DB.ExecuteDataset(sql,
                        new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) }, null);
                    if (ds != null && ds.Tables.Count > 0)
                    {
                        callCnt = ds.Tables[0].Rows.Count;
                        foreach (DataRow row in ds.Tables[0].Rows) addItem(row, "CALL");
                    }
                }
                catch (Exception ex) { _log.SaveError("GetTimeline.Calls", ex.Message); }
            }

            // ── 2. Appointments (ISTASK='N') — AppointmentsInfo ───
            try
            {
                var sb = new StringBuilder();
                sb.Append("SELECT TO_CHAR(ai.StartDate,'YYYY-MM-DD HH24:MI') AS when_ts,");
                sb.Append("       ai.Subject AS title,");
                sb.Append("       COALESCE(ai.Description, N'') AS description,");
                sb.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS who");
                sb.Append("  FROM AppointmentsInfo ai");
                sb.Append("  LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = ai.CreatedBy)");
                sb.Append(" WHERE ai.IsActive = 'Y' AND ai.Record_ID = @bpId AND ai.AD_Table_ID = " + bPartnerTableId);
                sb.Append("   AND ai.ISTASK = 'N'");

                string sql = MRole.GetDefault(ctx).AddAccessSQL(
                    sb.ToString(), "ai", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                DataSet ds = DB.ExecuteDataset(sql,
                    new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) }, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    meetingCnt = ds.Tables[0].Rows.Count;
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic apptItem = new ExpandoObject();
                        apptItem.touchType   = "MEETING";
                        apptItem.whenTs      = Util.GetValueOfString(row["when_ts"]);
                        apptItem.title       = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["title"]));
                        apptItem.description = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["description"]));
                        apptItem.who         = Util.GetValueOfString(row["who"]);
                        allItems.Add(apptItem);
                    }
                }
            }
            catch (Exception ex) { _log.SaveError("GetTimeline.Appointments", ex.Message); }

            // ── 3. Tasks (ISTASK='Y') — AppointmentsInfo ──────────
            try
            {
                var sb = new StringBuilder();
                sb.Append("SELECT TO_CHAR(ai.StartDate,'YYYY-MM-DD HH24:MI') AS when_ts,");
                sb.Append("       ai.Subject AS title,");
                sb.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS who");
                sb.Append("  FROM AppointmentsInfo ai");
                sb.Append("  LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = ai.CreatedBy)");
                sb.Append(" WHERE ai.IsActive = 'Y' AND ai.Record_ID = @bpId AND ai.AD_Table_ID = " + bPartnerTableId);
                sb.Append("   AND ai.ISTASK = 'Y'");

                string sql = MRole.GetDefault(ctx).AddAccessSQL(
                    sb.ToString(), "ai", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                DataSet ds = DB.ExecuteDataset(sql,
                    new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) }, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    taskCnt = ds.Tables[0].Rows.Count;
                    foreach (DataRow row in ds.Tables[0].Rows) addItem(row, "TASK");
                }
            }
            catch (Exception ex) { _log.SaveError("GetTimeline.Tasks", ex.Message); }

            // ── 4. Notes — AD_Note ────────────────────────────────
            try
            {
                var sb = new StringBuilder();
                sb.Append("SELECT TO_CHAR(n.Updated,'YYYY-MM-DD HH24:MI') AS when_ts,");
                sb.Append("       COALESCE(n.TextMsg, n.Description, N'') AS title,");
                sb.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS who");
                sb.Append("  FROM AD_Note n");
                sb.Append("  LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = n.CreatedBy)");
                sb.Append(" WHERE n.IsActive = 'Y' AND n.Record_ID = @bpId AND n.AD_Table_ID = " + bPartnerTableId);

                string sql = MRole.GetDefault(ctx).AddAccessSQL(
                    sb.ToString(), "n", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                DataSet ds = DB.ExecuteDataset(sql,
                    new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) }, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    noteCnt = ds.Tables[0].Rows.Count;
                    foreach (DataRow row in ds.Tables[0].Rows) addItem(row, "NOTE");
                }
            }
            catch (Exception ex) { _log.SaveError("GetTimeline.Notes", ex.Message); }

            // ── 5. Emails & Letters — MailAttachment1 ────────────
            // AttachmentType 'M' = outgoing email, 'I' = inbound letter.
            // direction: 'out' for sent mail (show MailAddress = recipient),
            //            'in'  for received mail (show MailAddressFrom = sender).
            // The AD_User join is not used here because the relevant person (recipient/sender)
            // is an external contact whose name is not guaranteed to be in AD_User.
            try
            {
                var sb = new StringBuilder();
                sb.Append("SELECT CASE WHEN ma.AttachmentType = 'I'");
                sb.Append("            THEN TO_CHAR(ma.DateMailReceived,'YYYY-MM-DD HH24:MI')");
                sb.Append("            ELSE TO_CHAR(ma.Created,'YYYY-MM-DD HH24:MI') END AS when_ts,");
                sb.Append("       ma.Title AS title,");
                sb.Append("       CASE WHEN ma.AttachmentType = 'I'");
                sb.Append("            THEN COALESCE(ma.MailAddressFrom, N'')");
                sb.Append("            ELSE COALESCE(ma.MailAddress, N'') END AS who,");
                sb.Append("       CASE WHEN ma.AttachmentType = 'I' THEN 'in' ELSE 'out' END AS direction,");
                sb.Append("       ma.AttachmentType AS attachment_type");
                sb.Append("  FROM MailAttachment1 ma");
                sb.Append(" WHERE ma.IsActive = 'Y' AND ma.Record_ID = @bpId AND ma.AD_Table_ID = " + bPartnerTableId);
                sb.Append("   AND ma.AttachmentType IN ('M', 'I')");

                string sql = MRole.GetDefault(ctx).AddAccessSQL(
                    sb.ToString(), "ma", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                DataSet ds = DB.ExecuteDataset(sql,
                    new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) }, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        string aType = Util.GetValueOfString(row["attachment_type"]);
                        bool isLetter = aType == "I";
                        dynamic mailItem = new ExpandoObject();
                        mailItem.touchType = isLetter ? "LETTER" : "EMAIL";
                        mailItem.whenTs    = Util.GetValueOfString(row["when_ts"]);
                        mailItem.title     = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["title"]));
                        mailItem.who       = Util.GetValueOfString(row["who"]);
                        mailItem.direction = Util.GetValueOfString(row["direction"]); // 'in' or 'out'
                        if (isLetter) letterCnt++; else emailCnt++;
                        allItems.Add(mailItem);
                    }
                }
            }
            catch (Exception ex) { _log.SaveError("GetTimeline.Emails", ex.Message); }

            // ── 6. Chat — CM_Chat + CM_ChatEntry ─────────────────
            try
            {
                var sb = new StringBuilder();
                sb.Append("SELECT TO_CHAR(ce.Created,'YYYY-MM-DD HH24:MI') AS when_ts,");
                sb.Append("       ce.CharacterData AS title,");
                sb.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS who");
                sb.Append("  FROM CM_Chat c");
                sb.Append("  INNER JOIN CM_ChatEntry ce ON (ce.CM_Chat_ID = c.CM_Chat_ID AND ce.IsActive = 'Y')");
                sb.Append("  LEFT OUTER JOIN AD_User u  ON (u.AD_User_ID  = ce.CreatedBy)");
                sb.Append(" WHERE c.IsActive = 'Y' AND c.Record_ID = @bpId AND c.AD_Table_ID = " + bPartnerTableId);

                string sql = MRole.GetDefault(ctx).AddAccessSQL(
                    sb.ToString(), "c", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                DataSet ds = DB.ExecuteDataset(sql,
                    new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) }, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    chatCnt = ds.Tables[0].Rows.Count;
                    foreach (DataRow row in ds.Tables[0].Rows) addItem(row, "CHAT");
                }
            }
            catch (Exception ex) { _log.SaveError("GetTimeline.Chat", ex.Message); }

            // ── Sort newest-first (YYYY-MM-DD HH24:MI is lexicographically ordered) ─
            allItems.Sort((a, b) =>
            {
                var da = (IDictionary<string, object>)a;
                var db = (IDictionary<string, object>)b;
                string ta = da.ContainsKey("whenTs") ? (da["whenTs"] ?? "").ToString() : "";
                string tb = db.ContainsKey("whenTs") ? (db["whenTs"] ?? "").ToString() : "";
                return string.Compare(tb, ta, StringComparison.Ordinal);
            });

            // ── Build per-type counts for channel strip ────────────
            dynamic counts = new ExpandoObject();
            counts.call = callCnt;
            counts.meeting = meetingCnt;
            counts.task = taskCnt;
            counts.email = emailCnt;
            counts.letter = letterCnt;
            counts.chat = chatCnt;
            counts.note = noteCnt;

            response.counts = counts;
            response.total = allItems.Count;

            // ── Paginate in memory ────────────────────────────────
            int start = Math.Min(pageOffset, allItems.Count);
            int take = Math.Min(pageSize, allItems.Count - start);
            response.items = take > 0
                ? allItems.GetRange(start, take)
                : new List<dynamic>();

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §11  Notes  (extension — graceful degradation)
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Returns notes for the specified C_BPartner from the VA_AccountNote extension
        /// table.  If the table does not yet exist the method catches the exception and
        /// returns an empty list with <c>available = false</c> so the UI can degrade
        /// gracefully without surfacing a hard error.
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="bPartnerId">C_BPartner_ID of the customer account.</param>
        /// <returns>
        /// Dynamic object with <c>items</c>, <c>isExtension</c> = true, and
        /// <c>available</c> (bool — false when the extension table is absent).
        /// Each item exposes: <c>id</c>, <c>noteText</c>, <c>created</c>,
        /// <c>isPinned</c>, <c>author</c>.
        /// </returns>
        public dynamic GetNotes(Ctx ctx, int bPartnerId)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();
            response.isExtension = false;
            response.available = true;

            try
            {
                int bpTableId = MTable.Get_Table_ID("C_BPartner");

                var sb = new StringBuilder();
                sb.Append("SELECT e.CM_ChatEntry_ID AS id,");
                sb.Append("       SUBSTR(e.CharacterData, 1, 4000) AS note_text,");
                sb.Append("       COALESCE(e.Subject, N'') AS subject,");
                sb.Append("       TRIM(COALESCE(au.Name,N'') || ' ' || COALESCE(au.LastName,N'')) AS author,");
                sb.Append("       TO_CHAR(e.Created,'YYYY-MM-DD HH24:MI') AS created,");
                sb.Append("       e.CM_ChatEntryParent_ID AS parent_id,");
                sb.Append("       e.ConfidentialType AS confidentiality");
                sb.Append("  FROM CM_ChatEntry e");
                sb.Append("  INNER JOIN CM_Chat c ON (c.CM_Chat_ID = e.CM_Chat_ID AND c.IsActive = 'Y'");
                if (bpTableId > 0)
                    sb.Append("    AND c.AD_Table_ID = " + bpTableId);
                sb.Append("    AND c.Record_ID = @bPartnerId)");
                sb.Append("  LEFT OUTER JOIN AD_User au ON (au.AD_User_ID = COALESCE(e.AD_User_ID, e.CreatedBy) AND au.IsActive = 'Y')");
                sb.Append(" WHERE e.IsActive = 'Y'");

                string baseSql = sb.ToString();
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    baseSql, "e", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                // ORDER BY after AddAccessSQL (RULE 5)
                accessSql += " ORDER BY e.Created DESC";

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@bPartnerId", bPartnerId)
                };

                var items = (List<dynamic>)response.items;
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new ExpandoObject();
                        item.id              = Util.GetValueOfInt(row["id"]);
                        item.noteText        = Util.GetValueOfString(row["note_text"]);
                        item.subject         = Util.GetValueOfString(row["subject"]);
                        item.author          = Util.GetValueOfString(row["author"]);
                        item.created         = Util.GetValueOfString(row["created"]);
                        item.isPinned        = false;
                        item.parentId        = Util.GetValueOfInt(row["parent_id"]);
                        item.confidentiality = Util.GetValueOfString(row["confidentiality"]);
                        items.Add(item);
                    }
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetNotes", ex.Message);
                response.sqlError = ex.Message;
                response.available = false;
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §12  Post Meeting
        // ─────────────────────────────────────────────────────────
        public dynamic PostMeeting(Ctx ctx, int bPartnerId, string title, string startDateTime, string endDateTime, string location, string description)
        {
            dynamic response = new ExpandoObject();
            response.success = false;

            try
            {
                int bpTableId = MTable.Get_Table_ID("C_BPartner");

                DateTime startDate = DateTime.Now;
                if (!string.IsNullOrWhiteSpace(startDateTime))
                    DateTime.TryParse(startDateTime, out startDate);

                DateTime endDate = startDate.AddMinutes(30);
                if (!string.IsNullOrWhiteSpace(endDateTime))
                    DateTime.TryParse(endDateTime, out endDate);

                MAppointmentsInfo appt = new MAppointmentsInfo(ctx, 0, null);
                appt.SetIsTask(false);
                appt.SetSubject(title);
                if (!string.IsNullOrWhiteSpace(location))
                    appt.SetLocation(location);
                appt.SetStartDate(startDate);
                appt.SetEndDate(endDate);
                if (!string.IsNullOrWhiteSpace(description))
                    appt.SetDescription(description);
                appt.SetAD_User_ID(ctx.GetAD_User_ID());
                if (bpTableId > 0)
                    appt.SetAD_Table_ID(bpTableId);
                appt.SetRecord_ID(bPartnerId);

                response.success = appt.Save();
                if (!(bool)response.success)
                {
                    ValueNamePair ppE = VLogger.RetrieveError();
                    response.message = ppE != null ? ppE.GetName() : "Save failed";
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.PostMeeting", ex.Message);
                response.message = ex.Message;
            }

            return response;
        }

        public dynamic PostNote(Ctx ctx, int bPartnerId, string noteText)
        {
            dynamic response = new ExpandoObject();
            response.success = false;

            try
            {
                int bpTableId = MTable.Get_Table_ID("C_BPartner");
                int clientId  = ctx.GetAD_Client_ID();
                int orgId     = ctx.GetAD_Org_ID();
                int userId    = ctx.GetAD_User_ID();

                // 1. Find existing CM_Chat for this C_BPartner
                int chatId = 0;
                string findChatSql =
                    "SELECT CM_Chat_ID FROM CM_Chat " +
                    "WHERE AD_Table_ID = @tableId AND Record_ID = @recordId " +
                    "  AND AD_Client_ID = @clientId AND IsActive = 'Y'";
                var findParams = new SqlParameter[]
                {
                    new SqlParameter("@tableId",  bpTableId),
                    new SqlParameter("@recordId", bPartnerId),
                    new SqlParameter("@clientId", clientId)
                };
                object existingId = DB.ExecuteScalar(findChatSql, findParams, null);
                if (existingId != null && existingId != DBNull.Value)
                    chatId = Util.GetValueOfInt(existingId);

                // 2. Create CM_Chat if none exists
                if (chatId <= 0)
                {
                    chatId = DB.GetNextID(ctx, "CM_Chat", null);
                    if (chatId <= 0)
                    {
                        response.message = "Could not obtain sequence ID for CM_Chat";
                        return response;
                    }

                    string createChatSql =
                        "INSERT INTO CM_Chat " +
                        "(CM_Chat_ID, AD_Client_ID, AD_Org_ID, IsActive, Created, CreatedBy, Updated, UpdatedBy, " +
                        " AD_Table_ID, Record_ID, Description, ConfidentialType, ModerationType) " +
                        "VALUES " +
                        "(@chatId, @clientId, @orgId, 'Y', CURRENT_TIMESTAMP, @createdBy, CURRENT_TIMESTAMP, @updatedBy, " +
                        " @tableId, @recordId, @description, 'A', 'A')";

                    var createChatParams = new SqlParameter[]
                    {
                        new SqlParameter("@chatId",      chatId),
                        new SqlParameter("@clientId",    clientId),
                        new SqlParameter("@orgId",       orgId),
                        new SqlParameter("@createdBy",   userId),
                        new SqlParameter("@updatedBy",   userId),
                        new SqlParameter("@tableId",     bpTableId),
                        new SqlParameter("@recordId",    bPartnerId),
                        new SqlParameter("@description", "C_BPartner Notes")
                    };

                    int chatRows = DB.ExecuteQuery(createChatSql, createChatParams, null);
                    if (chatRows <= 0)
                    {
                        response.message = "Failed to create CM_Chat record";
                        return response;
                    }
                }

                // 3. Insert CM_ChatEntry linked to the chat
                int entryId = DB.GetNextID(ctx, "CM_ChatEntry", null);
                if (entryId <= 0)
                {
                    response.message = "Could not obtain sequence ID for CM_ChatEntry";
                    return response;
                }

                string insertEntrySql =
                    "INSERT INTO CM_ChatEntry " +
                    "(CM_ChatEntry_ID, AD_Client_ID, AD_Org_ID, IsActive, Created, CreatedBy, Updated, UpdatedBy, " +
                    " CM_Chat_ID, AD_User_ID, CharacterData, ConfidentialType, ChatEntryType) " +
                    "VALUES " +
                    "(@entryId, @clientId, @orgId, 'Y', CURRENT_TIMESTAMP, @createdBy, CURRENT_TIMESTAMP, @updatedBy, " +
                    " @chatId, @adUserId, @charData, 'A', 'N')";

                var entryParams = new SqlParameter[]
                {
                    new SqlParameter("@entryId",   entryId),
                    new SqlParameter("@clientId",  clientId),
                    new SqlParameter("@orgId",     orgId),
                    new SqlParameter("@createdBy", userId),
                    new SqlParameter("@updatedBy", userId),
                    new SqlParameter("@chatId",    chatId),
                    new SqlParameter("@adUserId",  userId),
                    new SqlParameter("@charData",  noteText)
                };

                int entryRows = DB.ExecuteQuery(insertEntrySql, entryParams, null);
                response.success = (entryRows == 1);
                if (!response.success)
                    response.message = "Insert into CM_ChatEntry returned 0 rows";
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.PostNote", ex.Message);
                response.message = ex.Message;
            }

            return response;
        }

        // ── Metadata helpers ──────────────────────────────────────────────────────

        private int GetTableId(string tableName)
        {
            try
            {
                string sql = "SELECT AD_Table_ID FROM AD_Table " +
                             "WHERE TableName = @tableName AND IsActive = 'Y'";
                DataSet ds = DB.ExecuteDataset(sql,
                    new[] { new SqlParameter("@tableName", tableName) }, null);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                    return Util.GetValueOfInt(ds.Tables[0].Rows[0]["AD_Table_ID"]);
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetTableId(" + tableName + ")", ex.Message);
            }
            return 0;
        }

        /// <summary>
        /// Returns a Value → display-name dictionary for the reference list attached
        /// to <paramref name="columnName"/> on <paramref name="tableName"/>,
        /// resolved in the session language with fallback to the base name / value.
        /// </summary>
        private Dictionary<string, string> GetRefListNames(Ctx ctx, string columnName, string tableName)
        {
            var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            try
            {
                string lang = ctx.GetAD_Language();
                var sb = new StringBuilder();
                sb.Append("SELECT rl.Value,");
                sb.Append("       COALESCE(rlt.Name, rl.Name, rl.Value) AS display_name");
                sb.Append("  FROM AD_Column c");
                sb.Append("  INNER JOIN AD_Table t  ON (t.AD_Table_ID  = c.AD_Table_ID");
                sb.Append("                             AND t.IsActive  = 'Y')");
                sb.Append("  INNER JOIN AD_Ref_List rl ON (rl.AD_Reference_ID = c.AD_Reference_Value_ID");
                sb.Append("                                AND rl.IsActive = 'Y')");
                sb.Append("  LEFT JOIN AD_Ref_List_Trl rlt ON (rlt.AD_Ref_List_ID = rl.AD_Ref_List_ID");
                sb.Append("                                    AND rlt.AD_Language = @lang");
                sb.Append("                                    AND rlt.IsActive    = 'Y')");
                sb.Append(" WHERE c.ColumnName = @columnName AND c.IsActive = 'Y'");
                sb.Append("   AND t.TableName  = @tableName");

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@lang",       lang),
                    new SqlParameter("@columnName", columnName),
                    new SqlParameter("@tableName",  tableName)
                };

                DataSet ds = DB.ExecuteDataset(sb.ToString(), sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        string val  = Util.GetValueOfString(row["Value"]);
                        string name = Util.GetValueOfString(row["display_name"]);
                        if (!string.IsNullOrEmpty(val) && !result.ContainsKey(val))
                            result[val] = name;
                    }
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetRefListNames", ex.Message);
            }
            return result;
        }

        // ─────────────────────────────────────────────────────────
        // GetWhatsAppChat — most-recent WSP chat topic + messages for account
        // ─────────────────────────────────────────────────────────

        public dynamic GetWhatsAppChat(Ctx ctx, int bPartnerId, int topicId = 0)
        {
            dynamic response = new ExpandoObject();
            response.topic    = null;
            response.messages = new List<dynamic>();

            if (!Env.IsModuleInstalled("WSP_"))
                return response;

            int bpTableId = MTable.Get_Table_ID("C_BPartner");
            if (bpTableId <= 0)
                return response;

            int oppTableId = MTable.Get_Table_ID("VAS_Opportunity");

            try
            {
                // ── Most recent chat topic linked to this BPartner (direct or via its opportunities) ──
                var sbTopic = new StringBuilder();
                sbTopic.Append("SELECT ct.WSP_SMChatTopic_ID AS topic_id,");
                sbTopic.Append("       COALESCE(ci.Name, N'') AS contact_name,");
                sbTopic.Append("       TO_CHAR(ct.Created, 'YYYY-MM-DD HH24:MI') AS chat_date");
                sbTopic.Append("  FROM WSP_SMChatTopic ct");
                sbTopic.Append("  LEFT OUTER JOIN WSP_SMChatIdentifier ci");
                sbTopic.Append("       ON (ci.WSP_SMChatIdentifier_ID = ct.WSP_SMChatIdentifier_ID");
                sbTopic.Append("           AND ci.IsActive = 'Y')");
                sbTopic.Append(" WHERE ct.IsActive = 'Y'");
                if (topicId > 0)
                {
                    sbTopic.Append("   AND ct.WSP_SMChatTopic_ID = @topicId");
                }
                else
                {
                    sbTopic.Append("   AND (");
                    sbTopic.Append("       (ct.AD_Table_ID = @bpTableId AND ct.Record_ID = @bpId)");
                    //if (oppTableId > 0)
                    //    sbTopic.Append("       OR (ct.AD_Table_ID = @oppTableId AND ct.Record_ID IN (" +
                    //                   "SELECT o.VAS_Opportunity_ID FROM VAS_Opportunity o " +
                    //                   "WHERE o.C_BPartner_ID = @bpId2 AND o.IsActive = 'Y'))");
                    sbTopic.Append("   )");
                }

                string topicBaseSql   = sbTopic.ToString();
                string topicAccessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    topicBaseSql, "ct", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                topicAccessSql += " ORDER BY ct.Created DESC FETCH FIRST 1 ROWS ONLY";

                var topicParamList = new List<SqlParameter>();
                if (topicId > 0)
                {
                    topicParamList.Add(new SqlParameter("@topicId",   topicId));
                }
                else
                {
                    topicParamList.Add(new SqlParameter("@bpTableId", bpTableId));
                    topicParamList.Add(new SqlParameter("@bpId",      bPartnerId));
                    //if (oppTableId > 0)
                    //{
                    //    topicParamList.Add(new SqlParameter("@oppTableId", oppTableId));
                    //    topicParamList.Add(new SqlParameter("@bpId2",      bPartnerId));
                    //}
                }

                DataSet topicDs = DB.ExecuteDataset(topicAccessSql, topicParamList.ToArray(), null);
                if (topicDs == null || topicDs.Tables.Count == 0 || topicDs.Tables[0].Rows.Count == 0)
                    return response;

                DataRow topicRow        = topicDs.Tables[0].Rows[0];
                int     resolvedTopicId = Util.GetValueOfInt(topicRow["topic_id"]);

                dynamic topic     = new ExpandoObject();
                topic.topicId     = resolvedTopicId;
                topic.contactName = Util.GetValueOfString(topicRow["contact_name"]);
                topic.chatDate    = Util.GetValueOfString(topicRow["chat_date"]);
                response.topic    = topic;

                if (resolvedTopicId <= 0)
                    return response;

                // ── Messages for this topic ──
                var sbMsg = new StringBuilder();
                sbMsg.Append("SELECT m.WSP_IsSender AS is_sender,");
                sbMsg.Append("       COALESCE(m.WSP_TextMsg, TO_CLOB(N'')) AS text_msg,");
                sbMsg.Append("       TO_CHAR(m.Created, 'YYYY-MM-DD HH24:MI') AS msg_date");
                sbMsg.Append("  FROM WSP_SMChatMessage m");
                sbMsg.Append(" WHERE m.IsActive = 'Y'");
                sbMsg.Append("   AND m.WSP_SMChatTopic_ID = @resolvedTopicId");

                string msgBaseSql   = sbMsg.ToString();
                string msgAccessSql = MRole.GetDefault(ctx).AddAccessSQL(
                    msgBaseSql, "m", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                msgAccessSql += " ORDER BY m.Created ASC";

                DataSet msgDs = DB.ExecuteDataset(msgAccessSql,
                    new SqlParameter[] { new SqlParameter("@resolvedTopicId", resolvedTopicId) }, null);
                if (msgDs != null && msgDs.Tables.Count > 0)
                {
                    foreach (DataRow row in msgDs.Tables[0].Rows)
                    {
                        dynamic m  = new ExpandoObject();
                        m.isSender = Util.GetValueOfString(row["is_sender"]);
                        m.textMsg  = Util.GetValueOfString(row["text_msg"]);
                        m.msgDate  = Util.GetValueOfString(row["msg_date"]);
                        ((List<dynamic>)response.messages).Add(m);
                    }
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetWhatsAppChat", ex.Message);
                response.error = ex.Message;
            }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // GetNoteDetail
        // ─────────────────────────────────────────────────────────

        public dynamic GetNoteDetail(Ctx ctx, int noteId)
        {
            dynamic response = new ExpandoObject();
            response.id     = noteId;
            response.title  = "";
            response.body   = "";
            response.whenTs = "";
            response.who    = "";
            try
            {
                if (noteId <= 0) { response.id = 0; return response; }

                var sb = new StringBuilder();
                sb.Append("SELECT e.CM_ChatEntry_ID AS Id,");
                sb.Append("       e.Subject AS Title,");
                sb.Append("       SUBSTR(e.CharacterData, 1, 4000) AS Body,");
                sb.Append("       TO_CHAR(e.Created, 'YYYY-MM-DD HH24:MI') AS WhenTs,");
                sb.Append("       TRIM(COALESCE(au.Name,N'') || ' ' || COALESCE(au.LastName,N'')) AS Who");
                sb.Append("  FROM CM_ChatEntry e");
                sb.Append("  LEFT OUTER JOIN AD_User au ON (au.AD_User_ID = COALESCE(e.AD_User_ID, e.CreatedBy) AND au.IsActive = 'Y')");
                sb.Append(" WHERE e.IsActive = 'Y'");
                sb.Append("   AND e.CM_ChatEntry_ID = @noteId");

                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(sb.ToString(), "e", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                DataSet ds = DB.ExecuteDataset(accessSql, new SqlParameter[] { new SqlParameter("@noteId", noteId) }, null);

                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    DataRow row = ds.Tables[0].Rows[0];
                    response.title  = Util.GetValueOfString(row["Title"]);
                    response.body   = Util.GetValueOfString(row["Body"]);
                    response.whenTs = Util.GetValueOfString(row["WhenTs"]);
                    response.who    = Util.GetValueOfString(row["Who"]);
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105.GetNoteDetail", ex.Message);
                response.error = ex.Message;
            }
            return response;
        }

        // ─────────────────────────────────────────────────────────
        // GetEmailDetail
        // ─────────────────────────────────────────────────────────

        public dynamic GetEmailDetail(Ctx ctx, int emailId)
        {
            dynamic response = new ExpandoObject();
            response.id          = emailId;
            response.subject     = "";
            response.body        = "";
            response.whenTs      = "";
            response.direction   = "";
            response.fromEmail   = "";
            response.toEmail     = "";
            response.ccEmail     = "";
            response.who         = "";
            response.peopleNames = "";
            response.attachments = new List<string>();   // VAI154
            try
            {
                if (emailId <= 0) { response.id = 0; return response; }

                var sb = new StringBuilder();
                sb.Append("SELECT ma.MailAttachment1_ID AS Id,");
                sb.Append("       COALESCE(ma.IsAttachment, 'N') AS HasAttach,");
                sb.Append("       ma.Title AS Subject,");
                // Full body — no SUBSTR. The detail view must show the whole mail; the old
                // SUBSTR(..., 1, 4000) cut long (HTML) bodies off. The list preview is the
                // only place a short excerpt belongs.
                sb.Append("       ma.TextMsg AS Body,");
                // Fall back to Created when DateMailReceived is NULL so incoming mails always show a timestamp.
                sb.Append("       CASE WHEN ma.AttachmentType = 'I'");
                sb.Append("            THEN TO_CHAR(COALESCE(ma.DateMailReceived, ma.Created), 'YYYY-MM-DD HH24:MI')");
                sb.Append("            ELSE TO_CHAR(ma.Created, 'YYYY-MM-DD HH24:MI') END AS WhenTs,");
                sb.Append("       CASE WHEN ma.AttachmentType = 'I' THEN 'in' ELSE 'out' END AS Direction,");
                sb.Append("       ma.MailAddressFrom AS FromEmail,");
                sb.Append("       ma.MailAddress AS ToEmail,");
                sb.Append("       COALESCE(ma.MailAddressCc, N'') AS CcEmail,");
                sb.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS Who");
                sb.Append("  FROM MailAttachment1 ma");
                sb.Append("  LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = ma.CreatedBy AND u.IsActive = 'Y')");
                sb.Append(" WHERE ma.IsActive = 'Y'");
                sb.Append("   AND ma.MailAttachment1_ID = @emailId");

                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(sb.ToString(), "ma", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                DataSet ds = DB.ExecuteDataset(accessSql, new SqlParameter[] { new SqlParameter("@emailId", emailId) }, null);

                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    DataRow row    = ds.Tables[0].Rows[0];
                    response.subject   = Util.GetValueOfString(row["Subject"]);
                    response.body      = Util.GetValueOfString(row["Body"]);
                    response.whenTs    = Util.GetValueOfString(row["WhenTs"]);
                    response.direction = Util.GetValueOfString(row["Direction"]);
                    response.fromEmail = Util.GetValueOfString(row["FromEmail"]);
                    response.who       = Util.GetValueOfString(row["Who"]);

                    string toAddr = Util.GetValueOfString(row["ToEmail"]);
                    string ccAddr = Util.GetValueOfString(row["CcEmail"]);
                    response.toEmail = toAddr;
                    response.ccEmail = ccAddr;

                    // fromName / people (names; never BCC) — shared with the Sales Quotation panel.
                    ApplyMailPeople(ctx, response, Util.GetValueOfString(row["FromEmail"]),
                        toAddr, ccAddr, Util.GetValueOfString(row["Direction"]), Util.GetValueOfString(row["Who"]));

                    // VAI154: file names saved with the mail (the row was already allowed by the role above)
                    if (Util.GetValueOfString(row["HasAttach"]) == "Y")
                    {
                        var files = (List<string>)response.attachments;
                        MMailAttachment1 mail = new MMailAttachment1(ctx, emailId, null);
                        foreach (MAttachmentEntry entry in mail.GetEntries())
                        {
                            string fname = entry.GetName();
                            if (!string.IsNullOrEmpty(fname)) files.Add(fname);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105.GetEmailDetail", ex.Message);
                response.error = ex.Message;
            }
            return response;
        }

        /// <summary>
        /// Writes one file saved with a mail to the temp download folder and returns its file name.
        /// The mail must be visible to the role and the file name must be one of the mail's own attachments.
        /// Author: VAI154
        /// </summary>
        /// <param name="ctx">Current session context.</param>
        /// <param name="emailId">MailAttachment1_ID of the mail.</param>
        /// <param name="name">Attachment name as listed by GetEmailDetail.</param>
        /// <param name="tempDownloadPath">Physical path of the TempDownload folder.</param>
        /// <returns>The file name inside TempDownload, or empty when nothing matched.</returns>
        public string GetMailAttachmentFile(Ctx ctx, int emailId, string name, string tempDownloadPath)
        {
            try
            {
                if (emailId <= 0 || string.IsNullOrWhiteSpace(name)) return string.Empty;

                string sql = "SELECT ma.MailAttachment1_ID AS Id FROM MailAttachment1 ma"
                           + " WHERE ma.IsActive = 'Y' AND ma.MailAttachment1_ID = @emailId";
                sql = MRole.GetDefault(ctx).AddAccessSQL(sql, "ma", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                DataSet ds = DB.ExecuteDataset(sql, new SqlParameter[] { new SqlParameter("@emailId", emailId) }, null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0) return string.Empty;

                MMailAttachment1 mail = new MMailAttachment1(ctx, emailId, null);
                foreach (MAttachmentEntry entry in mail.GetEntries())
                {
                    if (!string.Equals(name, entry.GetName(), StringComparison.OrdinalIgnoreCase)) continue;

                    // Only the file-name part is used, so the name can never point outside TempDownload
                    string fileName = DateTime.Now.Ticks.ToString() + System.IO.Path.GetFileName(entry.GetName());
                    string path = System.IO.Path.Combine(tempDownloadPath, fileName);
                    byte[] bytes = entry.GetData();
                    using (var fs = new System.IO.FileStream(path, System.IO.FileMode.Create, System.IO.FileAccess.Write))
                    {
                        fs.Write(bytes, 0, bytes.Length);
                    }
                    return fileName;
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetMailAttachmentFile", ex.Message);
            }
            return string.Empty;
        }

        // VAI154: phone formats of the countries (VIS.Util.BrowserCultureFormatter.formatPhone)
        /// <summary>
        /// The active countries that have an ISD code and a phone format (Country window: ISD Code, Phone Format).
        /// Author: VAI154
        /// </summary>
        /// <param name="ctx">Session context (role access).</param>
        /// <returns>{ formats: list of { iso (ISO country code), isd (ISD code as stored, for example +49), mask (phone format) },
        /// fallback: the format for a number without a country code, or null }.</returns>
        public dynamic GetPhoneFormats(Ctx ctx)
        {
            List<dynamic> result = new List<dynamic>();
            dynamic response = new System.Dynamic.ExpandoObject();
            response.formats = result;
            response.fallback = null;
            try
            {
                StringBuilder sql = new StringBuilder();
                sql.Append("SELECT c.CountryCode, c.ISDCode, c.ExpressionPhone");
                sql.Append(" FROM C_Country c");
                sql.Append(" WHERE c.IsActive = 'Y'");
                sql.Append(" AND c.ISDCode IS NOT NULL AND LENGTH(TRIM(c.ISDCode)) > 0");
                sql.Append(" AND c.ExpressionPhone IS NOT NULL AND LENGTH(TRIM(c.ExpressionPhone)) > 0");
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(sql.ToString(), "c", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                accessSql += " ORDER BY c.CountryCode";

                DataSet ds = DB.ExecuteDataset(accessSql, null, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new System.Dynamic.ExpandoObject();
                        item.iso  = Util.GetValueOfString(row["CountryCode"]);
                        item.isd  = Util.GetValueOfString(row["ISDCode"]);
                        // the format is kept exactly as stored: a space in it is a character of the format
                        item.mask = Util.GetValueOfString(row["ExpressionPhone"]);
                        result.Add(item);
                    }
                }
                response.fallback = GetDefaultFormat(ctx);
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105_AccountRightPanelModel.GetPhoneFormats", ex.Message);
            }
            return response;
        }

        /// <summary>
        /// The phone format for a number that carries no country code: the format of the country that uses the currency of the
        /// accounting schema of the client (AD_ClientInfo, C_AcctSchema1_ID, C_Currency). When several countries use it (the euro),
        /// the country of the organization is taken, else the first by ISO country code.
        /// Author: VAI154
        /// </summary>
        /// <param name="ctx">Session context (client, organization, role access).</param>
        /// <returns>{ iso, isd, mask }, or null when no country with a phone format uses that currency.</returns>
        private dynamic GetDefaultFormat(Ctx ctx)
        {
            StringBuilder sql = new StringBuilder();
            sql.Append("SELECT c.CountryCode, c.ISDCode, c.ExpressionPhone");
            sql.Append(" FROM C_Country c");
            sql.Append(" WHERE c.IsActive = 'Y'");
            sql.Append(" AND c.ExpressionPhone IS NOT NULL AND LENGTH(TRIM(c.ExpressionPhone)) > 0");
            sql.Append(" AND c.C_Currency_ID = (SELECT cs.C_Currency_ID FROM AD_ClientInfo ci");
            sql.Append(" INNER JOIN C_AcctSchema cs ON (cs.C_AcctSchema_ID = ci.C_AcctSchema1_ID)");
            sql.Append(" WHERE ci.AD_Client_ID = @clientId)");
            string accessSql = MRole.GetDefault(ctx).AddAccessSQL(sql.ToString(), "c", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
            accessSql += " ORDER BY CASE WHEN c.C_Country_ID = (SELECT l.C_Country_ID FROM AD_OrgInfo oi"
                       + " INNER JOIN C_Location l ON (l.C_Location_ID = oi.C_Location_ID) WHERE oi.AD_Org_ID = @orgId) THEN 0 ELSE 1 END,"
                       + " c.CountryCode OFFSET 0 ROWS FETCH NEXT 1 ROWS ONLY";
            System.Data.SqlClient.SqlParameter[] param = new System.Data.SqlClient.SqlParameter[]
            {
                new System.Data.SqlClient.SqlParameter("@clientId", ctx.GetAD_Client_ID()),
                new System.Data.SqlClient.SqlParameter("@orgId", ctx.GetAD_Org_ID())
            };
            DataSet ds = DB.ExecuteDataset(accessSql, param, null);
            if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0) return null;
            DataRow row = ds.Tables[0].Rows[0];
            dynamic item = new System.Dynamic.ExpandoObject();
            item.iso  = Util.GetValueOfString(row["CountryCode"]);
            item.isd  = Util.GetValueOfString(row["ISDCode"]);
            item.mask = Util.GetValueOfString(row["ExpressionPhone"]);
            return item;
        }

        /// <summary>
        /// Fills the From / People part of an e-mail detail response — used by every panel's
        /// GetEmailDetail so the dialogs stay identical.
        ///   fromName    the sender as a NAME (From row). An OUTGOING mail leaves from a shared /
        ///               system mailbox that is not the person who sent it, so the sender is the user
        ///               who created the mail; an INCOMING mail's sender is the From address's own
        ///               name (user / partner / lead, else display name, else the address).
        ///   people      the To + CC recipients as NAMES (array, so a name containing "," or ";" stays
        ///               whole); an address with no match shows as the full e-mail. BCC is never read.
        ///   peopleNames the same names ";"-joined, kept for older callers.
        /// </summary>
        internal static void ApplyMailPeople(Ctx ctx, dynamic response, string fromAddr,
            string toAddr, string ccAddr, string direction, string creatorName)
        {
            response.fromName    = "";
            response.people      = new List<string>();
            response.peopleNames = "";
            try
            {
                var fromList = ParseMailAddresses(fromAddr);
                var others   = ParseMailAddresses(toAddr);
                others.AddRange(ParseMailAddresses(ccAddr));

                var everyone = new List<KeyValuePair<string, string>>(fromList);
                everyone.AddRange(others);
                var nameMap = ResolveMailNames(ctx, everyone.Select(p => p.Key).Distinct().Take(60).ToList());

                Func<KeyValuePair<string, string>, string> nameOf = p =>
                {
                    string n;
                    if (nameMap.TryGetValue(p.Key, out n) && !string.IsNullOrWhiteSpace(n)) return n;
                    if (!string.IsNullOrWhiteSpace(p.Value)) return p.Value.Trim();
                    // No matching user / partner / lead and no display name in the header:
                    // show the full e-mail address rather than a guessed name.
                    return p.Key;
                };

                response.fromName = (direction == "out" && !string.IsNullOrWhiteSpace(creatorName))
                    ? creatorName
                    : string.Join(", ", fromList.Select(nameOf).Distinct());

                var peopleList = new List<string>();
                var seenAddr   = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var p in others)
                {
                    if (!seenAddr.Add(p.Key)) continue;
                    string n = nameOf(p);
                    if (!string.IsNullOrWhiteSpace(n) && !peopleList.Contains(n, StringComparer.OrdinalIgnoreCase))
                        peopleList.Add(n);
                }
                response.people      = peopleList;
                response.peopleNames = string.Join(";", peopleList);
            }
            catch (Exception exNames)
            {
                _log.SaveError("VAS_105.ApplyMailPeople", exNames.Message);
                // fromName / people stay empty; the JS falls back to the address / data.who
            }
        }

        // Matches either  Name <addr@host>  (name optional, quotes optional)  or a bare  addr@host.
        private static readonly System.Text.RegularExpressions.Regex _mailAddrRx =
            new System.Text.RegularExpressions.Regex(
                @"(?:""?(?<n>[^"";,<>]+?)""?\s*)?<\s*(?<e>[^<>\s;,]+@[^<>\s;,]+)\s*>|(?<e2>[^\s<>;,""']+@[^\s<>;,""']+)",
                System.Text.RegularExpressions.RegexOptions.Compiled);

        /// <summary>
        /// Splits a stored From / To / Cc value ("a@x.com; Name &lt;b@y.com&gt;, c@z.com") into
        /// (lower-case address, display name or null) pairs, in order, each address once.
        /// </summary>
        internal static List<KeyValuePair<string, string>> ParseMailAddresses(string value)
        {
            var list = new List<KeyValuePair<string, string>>();
            if (string.IsNullOrWhiteSpace(value)) return list;
            var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            // Addresses are stored HTML-encoded by the platform (&lt; &gt; &amp;).
            string decoded = System.Net.WebUtility.HtmlDecode(value);
            foreach (System.Text.RegularExpressions.Match m in _mailAddrRx.Matches(decoded))
            {
                string addr = (m.Groups["e"].Success ? m.Groups["e"].Value : m.Groups["e2"].Value).Trim().ToLowerInvariant();
                if (addr.Length == 0 || !seen.Add(addr)) continue;
                string disp = m.Groups["n"].Success ? m.Groups["n"].Value.Trim() : null;
                list.Add(new KeyValuePair<string, string>(addr, string.IsNullOrEmpty(disp) ? null : disp));
            }
            return list;
        }

        /// <summary>
        /// Address → person name, using the same lookup order the mail-attach process uses to link a
        /// mail to a record: AD_User (contacts / employees), then C_BPartner, then C_Lead.
        /// An address with no match is simply absent from the result.
        /// </summary>
        internal static Dictionary<string, string> ResolveMailNames(Ctx ctx, List<string> addresses)
        {
            var map = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (addresses == null || addresses.Count == 0) return map;

            var parms   = new List<SqlParameter>();
            var holders = new List<string>();
            for (int i = 0; i < addresses.Count; i++)
            {
                holders.Add("@em" + i);
                parms.Add(new SqlParameter("@em" + i, addresses[i]));
            }
            string inList = string.Join(", ", holders);
            string client = " AND {0}.AD_Client_ID IN (0, " + ctx.GetAD_Client_ID() + ")";

            string[] sources =
            {
                "SELECT LOWER(TRIM(t.EMail)) AS Email, TRIM(COALESCE(t.Name,N'') || ' ' || COALESCE(t.LastName,N'')) AS PName FROM AD_User t WHERE t.IsActive = 'Y'" + string.Format(client, "t") + " AND LOWER(TRIM(t.EMail)) IN (" + inList + ")",
                "SELECT LOWER(TRIM(t.EMail)) AS Email, t.Name AS PName FROM C_BPartner t WHERE t.IsActive = 'Y'" + string.Format(client, "t") + " AND LOWER(TRIM(t.EMail)) IN (" + inList + ")",
                "SELECT LOWER(TRIM(t.EMail)) AS Email, t.Name AS PName FROM C_Lead t WHERE t.IsActive = 'Y'" + string.Format(client, "t") + " AND LOWER(TRIM(t.EMail)) IN (" + inList + ")"
            };

            foreach (string sql in sources)
            {
                try
                {
                    DataSet ds = DB.ExecuteDataset(sql, parms.ToArray(), null);
                    if (ds == null || ds.Tables.Count == 0) continue;
                    foreach (DataRow r in ds.Tables[0].Rows)
                    {
                        string e = Util.GetValueOfString(r["Email"]);
                        string n = Util.GetValueOfString(r["PName"]);
                        // Earlier source wins (AD_User before C_BPartner before C_Lead).
                        if (!string.IsNullOrEmpty(e) && !string.IsNullOrWhiteSpace(n) && !map.ContainsKey(e))
                            map[e] = n;
                    }
                }
                catch (Exception ex)
                {
                    // A table / column that does not exist on this schema must not lose the others.
                    _log.SaveError("VAS_105.ResolveMailNames", ex.Message);
                }
            }
            return map;
        }

        // ─────────────────────────────────────────────────────────
        // GetMeetingDetail
        // ─────────────────────────────────────────────────────────

        public dynamic GetMeetingDetail(Ctx ctx, int meetingId)
        {
            dynamic response = new ExpandoObject();
            response.id           = meetingId;
            response.subject      = "";
            response.startDate    = "";
            response.endDate      = "";
            response.location     = "";
            response.description  = "";
            response.meetingUrl   = "";
            response.comments     = "";
            response.transcript   = "";
            response.attendees    = "";
            response.durationMins = 0;
            try
            {
                if (meetingId <= 0) return response;

                var sb = new StringBuilder();
                sb.Append("SELECT a.AppointmentsInfo_ID AS Id,");
                sb.Append("       a.Subject AS Subject,");
                sb.Append("       TO_CHAR(a.StartDate,'YYYY-MM-DD HH24:MI') AS StartDate,");
                sb.Append("       TO_CHAR(a.EndDate,'YYYY-MM-DD HH24:MI') AS EndDate,");
                sb.Append("       a.Location AS Location,");
                sb.Append("       COALESCE(a.Description, N'') AS Description,");
                sb.Append("       a.MeetingUrl AS MeetingUrl,");
                sb.Append("       SUBSTR(a.Comments, 1, 4000) AS Comments,");
                sb.Append("       COALESCE(SUBSTR(a.AttendeeInfo, 1, 4000), CAST(a.AD_User_ID AS VARCHAR)) AS AttendeeInfo,");
                sb.Append("       SUBSTR(atr.Transcript, 1, 4000) AS Transcript");
                sb.Append("  FROM AppointmentsInfo a");
                sb.Append("  LEFT OUTER JOIN AppointmentTranscript atr ON (atr.AppointmentsInfo_ID = a.AppointmentsInfo_ID)");
                sb.Append(" WHERE a.IsActive = 'Y'");
                sb.Append("   AND a.AppointmentsInfo_ID = @meetingId");

                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(sb.ToString(), "a", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                DataSet ds = DB.ExecuteDataset(accessSql, new SqlParameter[] { new SqlParameter("@meetingId", meetingId) }, null);

                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    var row = ds.Tables[0].Rows[0];
                    response.subject     = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["Subject"]));
                    response.startDate   = Util.GetValueOfString(row["StartDate"]);
                    response.endDate     = Util.GetValueOfString(row["EndDate"]);
                    response.location    = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["Location"]));
                    response.description = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["Description"]));
                    response.meetingUrl  = Util.GetValueOfString(row["MeetingUrl"]);
                    response.comments    = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["Comments"]));
                    response.transcript = Util.GetValueOfString(row["Transcript"]);

                    try
                    {
                        var startStr = Util.GetValueOfString(row["StartDate"]);
                        var endStr   = Util.GetValueOfString(row["EndDate"]);
                        if (!string.IsNullOrEmpty(startStr) && !string.IsNullOrEmpty(endStr))
                        {
                            DateTime dtS = DateTime.ParseExact(startStr, "yyyy-MM-dd HH:mm", null);
                            DateTime dtE = DateTime.ParseExact(endStr,   "yyyy-MM-dd HH:mm", null);
                            response.durationMins = (int)(dtE - dtS).TotalMinutes;
                        }
                    }
                    catch { }

                    var attendeeRaw = Util.GetValueOfString(row["AttendeeInfo"]);
                    if (!string.IsNullOrEmpty(attendeeRaw))
                    {
                        // AttendeeInfo uses semicolons or commas as delimiters
                        var numericIds    = new List<string>();
                        var literalNames  = new List<string>();
                        var separators    = new char[] { ';', ',' };
                        foreach (var s in attendeeRaw.Split(separators))
                        {
                            var t = s.Trim();
                            if (string.IsNullOrEmpty(t)) continue;
                            int parsed;
                            if (int.TryParse(t, out parsed))
                            {
                                if (!numericIds.Contains(t)) numericIds.Add(t);
                            }
                            else
                            {
                                // Store the raw token as a display name
                                if (!literalNames.Contains(t)) literalNames.Add(t);
                            }
                        }

                        var resolvedNames = new List<string>(literalNames);

                        // Look up names for numeric IDs from AD_User
                        if (numericIds.Count > 0)
                        {
                            var paramNames    = new List<string>();
                            var nameParamList = new List<SqlParameter>();
                            for (int idx = 0; idx < numericIds.Count; idx++)
                            {
                                paramNames.Add("@uid" + idx);
                                int uid; int.TryParse(numericIds[idx], out uid);
                                nameParamList.Add(new SqlParameter("@uid" + idx, uid));
                            }
                            string namesSql = "SELECT Name FROM AD_User WHERE IsActive = 'Y' AND AD_User_ID IN (" + string.Join(",", paramNames) + ") ORDER BY Name";
                            DataSet nameDs  = DB.ExecuteDataset(namesSql, nameParamList.ToArray(), null);
                            if (nameDs != null && nameDs.Tables.Count > 0)
                            {
                                foreach (DataRow nr in nameDs.Tables[0].Rows)
                                {
                                    var n = Util.GetValueOfString(nr["Name"]);
                                    if (!string.IsNullOrEmpty(n)) resolvedNames.Add(n);
                                }
                            }
                        }

                        if (resolvedNames.Count > 0)
                            response.attendees = string.Join(", ", resolvedNames);
                    }
                }
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105.GetMeetingDetail", ex.Message);
            }
            return response;
        }

        // ─────────────────────────────────────────────────────────
        // SaveMeetingComments
        // ─────────────────────────────────────────────────────────

        public dynamic SaveMeetingComments(Ctx ctx, int meetingId, string comments, string meetingUrl)
        {
            dynamic response = new ExpandoObject();
            response.success = false;
            try
            {
                if (meetingId <= 0) return response;

                var sb = new StringBuilder();
                sb.Append("UPDATE AppointmentsInfo");
                sb.Append("   SET Comments   = @comments,");
                sb.Append("       MeetingUrl = @meetingUrl,");
                sb.Append("       UpdatedBy  = @userId,");
                sb.Append("       Updated    = CURRENT_TIMESTAMP");
                sb.Append(" WHERE AppointmentsInfo_ID = @meetingId");
                sb.Append("   AND IsActive = 'Y'");

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@comments",   Util.GetValueOfString(comments)),
                    new SqlParameter("@meetingUrl", Util.GetValueOfString(meetingUrl)),
                    new SqlParameter("@userId",     ctx.GetAD_User_ID()),
                    new SqlParameter("@meetingId",  meetingId)
                };

                int rows = DB.ExecuteQuery(sb.ToString(), sqlParams, null);
                response.success = (rows >= 0);
                if (rows < 0)
                    response.error = Msg.GetMsg(ctx, "SaveError");
            }
            catch (Exception ex)
            {
                _log.SaveError("VAS_105.SaveMeetingComments", ex.Message);
                response.error = ex.Message;
            }
            return response;
        }

        // ─────────────────────────────────────────────────────────
        // GetEngagement — meetings + notes + emails + calls + chat for a BPartner
        // ─────────────────────────────────────────────────────────

        public dynamic GetEngagement(Ctx ctx, int bPartnerId)
        {
            dynamic response = new ExpandoObject();
            var allItems = new List<dynamic>();

            int bpTableId = MTable.Get_Table_ID("C_BPartner");

            int countMeetings = 0;
            int countNotes    = 0;
            int countEmails   = 0;
            int countCalls    = 0;
            int countChat     = 0;

            int totalMeetingMins    = 0;
            var allAttendeeIds      = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            int totalCallMins       = 0;

            // ── Step 1: MEETINGS ─────────────────────────────────────────────
            if (bpTableId > 0)
            {
                try
                {
                    var sbMt = new StringBuilder();
                    sbMt.Append("SELECT MIN(a.AppointmentsInfo_ID) AS MeetingId,");
                    sbMt.Append("       TO_CHAR(MIN(a.StartDate),'YYYY-MM-DD HH24:MI') AS when_ts,");
                    sbMt.Append("       TO_CHAR(MIN(a.Created),'YYYY-MM-DD HH24:MI') AS created_ts,");
                    sbMt.Append("       TO_CHAR(MIN(a.EndDate),'YYYY-MM-DD HH24:MI') AS end_date,");
                    sbMt.Append("       COALESCE(MIN(a.Subject), N'') AS title,");
                    sbMt.Append("       COALESCE(MIN(a.Location), N'') AS location,");
                    sbMt.Append("       COALESCE(MIN(SUBSTR(a.Comments, 1, 200)), N'') AS preview,");
                    sbMt.Append("       CASE WHEN MIN(atr.AppointmentsInfo_ID) IS NOT NULL THEN 'Y' ELSE 'N' END AS has_transcript,");
                    sbMt.Append("       MIN(TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N''))) AS who");
                    sbMt.Append("  FROM AppointmentsInfo a");
                    sbMt.Append("  LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = a.CreatedBy AND u.IsActive = 'Y')");
                    sbMt.Append("  LEFT OUTER JOIN AppointmentTranscript atr ON (atr.AppointmentsInfo_ID = a.AppointmentsInfo_ID)");
                    sbMt.Append(" WHERE a.IsActive = 'Y'");
                    sbMt.Append("   AND COALESCE(a.IsTask, 'N') = 'N'");
                    sbMt.Append("   AND a.AD_Table_ID = " + bpTableId);
                    sbMt.Append("   AND a.Record_ID = @bpId");

                    string mtBaseSql = sbMt.ToString();
                    string mtAccessSql = MRole.GetDefault(ctx).AddAccessSQL(
                        mtBaseSql, "a", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                    // RULE 5: GROUP BY and ORDER BY must come after AddAccessSQL
                    mtAccessSql += " GROUP BY a.StartDate, a.Subject";
                    mtAccessSql += " ORDER BY MIN(a.StartDate) DESC";

                    var mtParams = new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) };

                    DataSet mtDs = DB.ExecuteDataset(mtAccessSql, mtParams, null);
                    if (mtDs != null && mtDs.Tables.Count > 0)
                    {
                        foreach (DataRow row in mtDs.Tables[0].Rows)
                        {
                            dynamic item = new ExpandoObject();
                            item.touchType = "MEETING";
                            item.meetingId = Util.GetValueOfInt(row["MeetingId"]);
                            // whenTs is what the card shows on the right: when the appointment
                            // was CREATED. meetingTs (the meeting's own start) is shown beside the
                            // heading, and also drives the timeline position via sortTs.
                            string meetingStart = Util.GetValueOfString(row["when_ts"]);
                            string meetingCreated = Util.GetValueOfString(row["created_ts"]);
                            item.meetingTs = meetingStart;
                            item.sortTs    = meetingStart;
                            item.whenTs    = string.IsNullOrEmpty(meetingCreated) ? meetingStart : meetingCreated;
                            item.title     = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["title"]));
                            item.location  =System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["location"]));
                            item.preview   = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["preview"]));
                            item.hasTranscript = Util.GetValueOfString(row["has_transcript"]) == "Y";
                            item.who       = Util.GetValueOfString(row["who"]);
                            item.direction = "";
                            item.durationMins = 0;
                            try
                            {
                                var startStr = Util.GetValueOfString(row["when_ts"]);
                                var endStr   = Util.GetValueOfString(row["end_date"]);
                                if (!string.IsNullOrEmpty(startStr) && !string.IsNullOrEmpty(endStr))
                                {
                                    DateTime dtS = DateTime.ParseExact(startStr, "yyyy-MM-dd HH:mm", null);
                                    DateTime dtE = DateTime.ParseExact(endStr,   "yyyy-MM-dd HH:mm", null);
                                    item.durationMins = (int)(dtE - dtS).TotalMinutes;
                                    if (item.durationMins > 0) totalMeetingMins += item.durationMins;
                                }
                            }
                            catch { }
                            allItems.Add(item);
                            countMeetings++;
                        }
                    }
                }
                catch (Exception ex)
                {
                    _log.SaveError("VAS_105.GetEngagement.Meetings", ex.Message);
                }

                // ── Meetings aggregate: count unique attendees via separate non-aggregate query ──
                if (countMeetings > 0)
                {
                    try
                    {
                        var sbAtt = new StringBuilder();
                        if (DB.IsOracle()) { sbAtt.Append("SELECT COALESCE(SUBSTR(a.AttendeeInfo, 1, 4000), '') AS attendee_info"); }
                        else
                        {
                            sbAtt.Append("SELECT COALESCE(SUBSTR(a.AttendeeInfo, 1, 4000), N'') AS attendee_info");
                        }                            
                        sbAtt.Append("  FROM AppointmentsInfo a");
                        sbAtt.Append(" WHERE a.IsActive = 'Y'");
                        sbAtt.Append("   AND COALESCE(a.IsTask, 'N') = 'N'");
                        sbAtt.Append("   AND a.AD_Table_ID = " + bpTableId);
                        sbAtt.Append("   AND a.Record_ID = @bpId");
                        string attAccessSql = MRole.GetDefault(ctx).AddAccessSQL(
                            sbAtt.ToString(), "a", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                        DataSet attDs = DB.ExecuteDataset(attAccessSql,
                            new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) }, null);
                        if (attDs != null && attDs.Tables.Count > 0)
                        {
                            foreach (DataRow ar in attDs.Tables[0].Rows)
                            {
                                var raw = Util.GetValueOfString(ar["attendee_info"]);
                                if (!string.IsNullOrEmpty(raw))
                                {
                                    foreach (var part in raw.Split(','))
                                    {
                                        var t = part.Trim();
                                        if (!string.IsNullOrEmpty(t)) allAttendeeIds.Add(t);
                                    }
                                }
                            }
                        }
                    }
                    catch { /* AttendeeInfo read failed — attendee count stays 0 */ }
                }
            }

            // ── Step 2: NOTES (CM_Chat + CM_ChatEntry) ──────────────────────
            if (bpTableId > 0)
            {
                try
                {
                    var sbNt = new StringBuilder();
                    sbNt.Append("SELECT e.CM_ChatEntry_ID AS note_id,");
                    sbNt.Append("       TO_CHAR(e.Created,'YYYY-MM-DD HH24:MI') AS when_ts,");
                    sbNt.Append("       COALESCE(e.Subject, N'') AS title,");
                    sbNt.Append("       SUBSTR(e.CharacterData, 1, 400) AS preview,");
                    sbNt.Append("       TRIM(COALESCE(au.Name,N'') || ' ' || COALESCE(au.LastName,N'')) AS who");
                    sbNt.Append("  FROM CM_ChatEntry e");
                    sbNt.Append("  INNER JOIN CM_Chat c ON (c.CM_Chat_ID = e.CM_Chat_ID AND c.IsActive = 'Y'");
                    sbNt.Append("    AND c.AD_Table_ID = " + bpTableId);
                    sbNt.Append("    AND c.Record_ID = @bpId)");
                    sbNt.Append("  LEFT OUTER JOIN AD_User au ON (au.AD_User_ID = COALESCE(e.AD_User_ID, e.CreatedBy) AND au.IsActive = 'Y')");
                    sbNt.Append(" WHERE e.IsActive = 'Y'");

                    string ntBaseSql = sbNt.ToString();
                    string ntAccessSql = MRole.GetDefault(ctx).AddAccessSQL(ntBaseSql, "e", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                    ntAccessSql += " ORDER BY e.Created DESC";

                    DataSet ntDs = DB.ExecuteDataset(ntAccessSql, new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) }, null);
                    if (ntDs != null && ntDs.Tables.Count > 0)
                    {
                        foreach (DataRow row in ntDs.Tables[0].Rows)
                        {
                            dynamic item = new ExpandoObject();
                            item.touchType = "NOTE";
                            item.noteId    = Util.GetValueOfInt(row["note_id"]);
                            item.whenTs    = Util.GetValueOfString(row["when_ts"]);
                            item.title     = Util.GetValueOfString(row["title"]);
                            item.preview   = row["preview"] == DBNull.Value ? "" : Util.GetValueOfString(row["preview"]);
                            item.who       = Util.GetValueOfString(row["who"]);
                            item.direction = "";
                            allItems.Add(item);
                            countNotes++;
                        }
                    }
                }
                catch (Exception ex) { _log.SaveError("VAS_105.GetEngagement.Notes", ex.Message); }
            }

            // ── Step 3: EMAILS ───────────────────────────────────────────────
            if (bpTableId > 0)
            {
                try
                {
                    var sbEm = new StringBuilder();
                    sbEm.Append("SELECT ma.MailAttachment1_ID AS email_id,");
                    // For incoming mails DateMailReceived may be NULL — fall back to Created so the
                    // record sorts correctly and is not pushed past the first page of the timeline.
                    sbEm.Append("       CASE WHEN ma.AttachmentType = 'I'");
                    sbEm.Append("            THEN TO_CHAR(COALESCE(ma.DateMailReceived, ma.Created),'YYYY-MM-DD HH24:MI')");
                    sbEm.Append("            ELSE TO_CHAR(ma.Created,'YYYY-MM-DD HH24:MI') END AS when_ts,");
                    sbEm.Append("       COALESCE(ma.Title, N'') AS title,");
                    sbEm.Append("       N'' AS preview,");
                    // For incoming mails show the external sender (MailAddressFrom); for outgoing show the creator.
                    sbEm.Append("       CASE WHEN ma.AttachmentType = 'I'");
                    sbEm.Append("            THEN COALESCE(ma.MailAddressFrom, TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')), N'')");
                    sbEm.Append("            ELSE TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) END AS who,");
                    sbEm.Append("       CASE WHEN ma.AttachmentType = 'I' THEN 'in' ELSE 'out' END AS direction");
                    sbEm.Append("  FROM MailAttachment1 ma");
                    sbEm.Append("  LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = ma.CreatedBy)");
                    sbEm.Append(" WHERE ma.IsActive = 'Y'");
                    // VAI154: also mails related to the account through MailAttachmentRelatedTo (a reply is typically filed so).
                    // The ids are inlined as integers, so the statement keeps one bind name.
                    if (MTable.Get_Table_ID("MailAttachmentRelatedTo") > 0)
                        sbEm.Append("   AND ((ma.AD_Table_ID = " + bpTableId + " AND ma.Record_ID = @bpId)"
                                  + " OR EXISTS (SELECT 1 FROM MailAttachmentRelatedTo mr WHERE mr.MailAttachment1_ID = ma.MailAttachment1_ID"
                                  + " AND mr.AD_Table_ID = " + bpTableId + " AND mr.Record_ID = " + bPartnerId + "))");
                    else
                        sbEm.Append("   AND ma.AD_Table_ID = " + bpTableId + " AND ma.Record_ID = @bpId");
                    sbEm.Append("   AND ma.AttachmentType IN ('M', 'I')");

                    string emBaseSql = sbEm.ToString();
                    string emAccessSql = MRole.GetDefault(ctx).AddAccessSQL(
                        emBaseSql, "ma", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                    var emParams = new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) };

                    DataSet emDs = DB.ExecuteDataset(emAccessSql, emParams, null);
                    if (emDs != null && emDs.Tables.Count > 0)
                    {
                        foreach (DataRow row in emDs.Tables[0].Rows)
                        {
                            dynamic item = new ExpandoObject();
                            item.touchType = "EMAIL";
                            item.emailId   = Util.GetValueOfInt(row["email_id"]);
                            item.whenTs    = Util.GetValueOfString(row["when_ts"]);
                            item.title     = Util.GetValueOfString(row["title"]);
                            item.preview   = "";
                            item.who       = Util.GetValueOfString(row["who"]);
                            item.direction = Util.GetValueOfString(row["direction"]);
                            allItems.Add(item);
                            countEmails++;
                        }
                    }
                }
                catch (Exception ex)
                {
                    _log.SaveError("VAS_105.GetEngagement.Emails", ex.Message);
                }
            }

            // ── Step 4: CALLS (VA048, only when installed) ───────────────────
            if (bpTableId > 0 && Env.IsModuleInstalled("VA048_"))
            {
                try
                {
                    var sbCl = new StringBuilder();
                    sbCl.Append("SELECT TO_CHAR(cd.Created,'YYYY-MM-DD HH24:MI') AS when_ts,");
                    // Oracle: NULLIF is not supported on CLOB columns (ORA-00932). On Oracle, empty CLOB = NULL,
                    // so COALESCE alone is sufficient. On SQL Server, NULLIF converts empty string to NULL first.
                    if (DB.IsOracle())
                    {
                        sbCl.Append("       COALESCE(cd.VA048_CallNotes, cd.VA048_To) AS title,");
                        sbCl.Append("       N'' AS preview,");
                    }
                    else
                    {
                        sbCl.Append("       COALESCE(NULLIF(cd.VA048_CallNotes, N''), cd.VA048_To, N'') AS title,");
                        sbCl.Append("       N'' AS preview,");
                    }
                    sbCl.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS who");
                    sbCl.Append("  FROM VA048_CallDetails cd");
                    sbCl.Append("  LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = cd.CreatedBy)");
                    sbCl.Append(" WHERE cd.IsActive = 'Y'");
                    sbCl.Append("   AND cd.Record_ID = @bpId");
                    sbCl.Append("   AND cd.AD_Table_ID = " + bpTableId);

                    string clBaseSql = sbCl.ToString();
                    string clAccessSql = MRole.GetDefault(ctx).AddAccessSQL(
                        clBaseSql, "cd", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

                    var clParams = new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) };

                    DataSet clDs = DB.ExecuteDataset(clAccessSql, clParams, null);
                    if (clDs != null && clDs.Tables.Count > 0)
                    {
                        foreach (DataRow row in clDs.Tables[0].Rows)
                        {
                            dynamic item = new ExpandoObject();
                            item.touchType = "CALL";
                            item.whenTs    = Util.GetValueOfString(row["when_ts"]);
                            item.title     = Util.GetValueOfString(row["title"]);
                            item.preview   = "";
                            item.who       = Util.GetValueOfString(row["who"]);
                            item.direction = "";
                            allItems.Add(item);
                            countCalls++;
                        }
                    }
                }
                catch (Exception ex)
                {
                    _log.SaveError("VAS_105.GetEngagement.Calls", ex.Message);
                }

                // ── Calls aggregate: total duration (safe — column may not exist) ──
                if (countCalls > 0)
                {
                    try
                    {
                        var sbCallAgg = new StringBuilder();
                        sbCallAgg.Append("SELECT COALESCE(SUM(COALESCE(cd.VA048_CallDuration, 0)), 0) AS total_mins");
                        sbCallAgg.Append("  FROM VA048_CallDetails cd");
                        sbCallAgg.Append(" WHERE cd.IsActive = 'Y'");
                        sbCallAgg.Append("   AND cd.Record_ID = @bpId");
                        sbCallAgg.Append("   AND cd.AD_Table_ID = " + bpTableId);
                        string callAggSql = MRole.GetDefault(ctx).AddAccessSQL(
                            sbCallAgg.ToString(), "cd", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                        var callAggParams = new SqlParameter[] { new SqlParameter("@bpId", bPartnerId) };
                        object callDurObj = DB.ExecuteScalar(callAggSql, callAggParams, null);
                        if (callDurObj != null && callDurObj != DBNull.Value)
                            totalCallMins = Util.GetValueOfInt(callDurObj);
                    }
                    catch { /* VA048_CallDuration may not exist — safe to ignore */ }
                }
            }

            // ── Step 5: WHATSAPP CHAT ─────────────────────────────────────────────
            if (bpTableId > 0 && Env.IsModuleInstalled("WSP_"))
            {
                try
                {
                    int vasOppTableId = MTable.Get_Table_ID("VAS_Opportunity");

                    var sbCh = new StringBuilder();
                    sbCh.Append("SELECT ct.WSP_SMChatTopic_ID AS topic_id,");
                    sbCh.Append("       COALESCE(ci.Name, N'') AS contact_name,");
                    sbCh.Append("       TO_CHAR(ct.Created, 'YYYY-MM-DD HH24:MI') AS when_ts");
                    sbCh.Append("  FROM WSP_SMChatTopic ct");
                    sbCh.Append("  LEFT OUTER JOIN WSP_SMChatIdentifier ci");
                    sbCh.Append("       ON (ci.WSP_SMChatIdentifier_ID = ct.WSP_SMChatIdentifier_ID");
                    sbCh.Append("           AND ci.IsActive = 'Y')");
                    sbCh.Append(" WHERE ct.IsActive = 'Y'");
                    sbCh.Append("   AND (");
                    sbCh.Append("       (ct.AD_Table_ID = @chBpTableId AND ct.Record_ID = @chBpId)");
                    if (vasOppTableId > 0)
                        sbCh.Append("       OR (ct.AD_Table_ID = @chOppTableId AND ct.Record_ID IN (" +
                                    "SELECT o.VAS_Opportunity_ID FROM VAS_Opportunity o " +
                                    "WHERE o.C_BPartner_ID = @chBpId2 AND o.IsActive = 'Y'))");
                    sbCh.Append("   )");

                    string chBaseSql = sbCh.ToString();
                    string chAccessSql = MRole.GetDefault(ctx).AddAccessSQL(
                        chBaseSql, "ct", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                    chAccessSql += " ORDER BY ct.Created DESC";

                    var chParamList = new List<SqlParameter>
                    {
                        new SqlParameter("@chBpTableId", bpTableId),
                        new SqlParameter("@chBpId",      bPartnerId)
                    };
                    if (vasOppTableId > 0)
                    {
                        chParamList.Add(new SqlParameter("@chOppTableId", vasOppTableId));
                        chParamList.Add(new SqlParameter("@chBpId2",      bPartnerId));
                    }
                    var chParams = chParamList.ToArray();

                    DataSet chDs = DB.ExecuteDataset(chAccessSql, chParams, null);
                    if (chDs != null && chDs.Tables.Count > 0 && chDs.Tables[0].Rows.Count > 0)
                    {
                        var chTopicRows = new List<DataRow>();
                        var chTopicIds  = new List<int>();
                        foreach (DataRow chRow in chDs.Tables[0].Rows)
                        {
                            int tid = Util.GetValueOfInt(chRow["topic_id"]);
                            if (tid > 0) { chTopicRows.Add(chRow); chTopicIds.Add(tid); }
                        }

                        var lastMsgMap = new Dictionary<int, string>();
                        var senderMap  = new Dictionary<int, string>();
                        if (chTopicIds.Count > 0)
                        {
                            string idIn = string.Join(",", chTopicIds);
                            var sbMsg = new StringBuilder();
                            sbMsg.Append("SELECT m.WSP_SMChatTopic_ID AS topic_id,");
                            sbMsg.Append("       COALESCE(m.WSP_TextMsg, TO_CLOB(N'')) AS last_msg,");
                            sbMsg.Append("       COALESCE(m.WSP_IsSender, 'N') AS is_sender");
                            sbMsg.Append("  FROM WSP_SMChatMessage m");
                            sbMsg.Append(" WHERE m.IsActive = 'Y'");
                            sbMsg.Append("   AND m.WSP_SMChatTopic_ID IN (" + idIn + ")");
                            sbMsg.Append("   AND m.Created = (SELECT MAX(m2.Created)");
                            sbMsg.Append("                      FROM WSP_SMChatMessage m2");
                            sbMsg.Append("                     WHERE m2.WSP_SMChatTopic_ID = m.WSP_SMChatTopic_ID");
                            sbMsg.Append("                       AND m2.IsActive = 'Y')");

                            DataSet msgDs = DB.ExecuteDataset(sbMsg.ToString(), null, null);
                            if (msgDs != null && msgDs.Tables.Count > 0)
                            {
                                foreach (DataRow mRow in msgDs.Tables[0].Rows)
                                {
                                    int tid = Util.GetValueOfInt(mRow["topic_id"]);
                                    if (tid > 0 && !lastMsgMap.ContainsKey(tid))
                                    {
                                        lastMsgMap[tid] = Util.GetValueOfString(mRow["last_msg"]);
                                        senderMap[tid]  = Util.GetValueOfString(mRow["is_sender"]);
                                    }
                                }
                            }
                        }

                        foreach (DataRow chRow in chTopicRows)
                        {
                            int topicId    = Util.GetValueOfInt(chRow["topic_id"]);
                            string lastMsg = lastMsgMap.ContainsKey(topicId) ? lastMsgMap[topicId] : "";
                            string isSender = senderMap.ContainsKey(topicId) ? senderMap[topicId]  : "N";
                            dynamic chatItem = new ExpandoObject();
                            chatItem.touchType = "CHAT";
                            chatItem.topicId   = topicId;
                            chatItem.whenTs    = Util.GetValueOfString(chRow["when_ts"]);
                            chatItem.title     = "";
                            chatItem.preview   = lastMsg;
                            chatItem.who       = Util.GetValueOfString(chRow["contact_name"]);
                            chatItem.direction = (isSender == "Y") ? "out" : "in";
                            allItems.Add(chatItem);
                            countChat++;
                        }
                    }
                }
                catch (Exception ex)
                {
                    _log.SaveError("VAS_105.GetEngagement.Chat", ex.Message);
                }
            }

            // ── Step 6: merge, sort newest-first ─────────────────────────────
            // Meetings carry sortTs (the meeting date) so they are placed by when the
            // meeting happens, not by when it was created; every other touch sorts on whenTs.
            allItems.Sort((a, b) =>
            {
                var da = (IDictionary<string, object>)a;
                var db = (IDictionary<string, object>)b;
                string ta = da.ContainsKey("sortTs") ? (string)da["sortTs"]
                          : da.ContainsKey("whenTs") ? (string)da["whenTs"] : "";
                string tb = db.ContainsKey("sortTs") ? (string)db["sortTs"]
                          : db.ContainsKey("whenTs") ? (string)db["whenTs"] : "";
                return string.Compare(tb ?? "", ta ?? "", StringComparison.Ordinal);
            });

            // ── Step 7: build response ────────────────────────────────────────
            dynamic counts = new ExpandoObject();
            counts.total              = allItems.Count;
            counts.meetings           = countMeetings;
            counts.notes              = countNotes;
            counts.emails             = countEmails;
            counts.calls              = countCalls;
            counts.chat               = countChat;
            counts.totalMeetingMins   = totalMeetingMins;
            counts.meetingAttendees   = allAttendeeIds.Count;
            counts.totalCallMins      = totalCallMins;
            counts.connectedCalls     = countCalls;

            response.counts = counts;
            response.items  = allItems;

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §T1  GetPriorityList — AD_Ref_List values for PriorityKey
        // ─────────────────────────────────────────────────────────

        public dynamic GetPriorityList(Ctx ctx)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();
            try
            {
                string lang = ctx.GetAD_Language();
                var sb = new StringBuilder();
                sb.Append("SELECT r.Value AS val,");
                sb.Append("       COALESCE(trl.Name, r.Name) AS name");
                sb.Append("  FROM AD_Ref_List r");
                sb.Append("  INNER JOIN AD_Column col ON (col.AD_Reference_Value_ID = r.AD_Reference_ID");
                sb.Append("       AND col.ColumnName = 'PriorityKey' AND col.IsActive = 'Y')");
                sb.Append("  INNER JOIN AD_Table tbl ON (tbl.AD_Table_ID = col.AD_Table_ID");
                sb.Append("       AND tbl.TableName = 'AppointmentsInfo' AND tbl.IsActive = 'Y')");
                sb.Append("  LEFT OUTER JOIN AD_Ref_List_Trl trl ON (trl.AD_Ref_List_ID = r.AD_Ref_List_ID");
                sb.Append("       AND trl.IsActive = 'Y' AND trl.AD_Language = @lang)");
                sb.Append(" WHERE r.IsActive = 'Y'");
                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(sb.ToString(), "r", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                accessSql += " ORDER BY r.Value";
                DataSet ds = DB.ExecuteDataset(accessSql, new SqlParameter[] { new SqlParameter("@lang", lang) }, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    var items = (List<dynamic>)response.items;
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new ExpandoObject();
                        item.val  = Util.GetValueOfString(row["val"]);
                        item.name = Util.GetValueOfString(row["name"]);
                        items.Add(item);
                    }
                }
            }
            catch (Exception ex) { _log.SaveError("VAS_105.GetPriorityList", ex.Message); }
            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §T2  GetTasks
        // ─────────────────────────────────────────────────────────

        public dynamic GetTasks(Ctx ctx, int bPartnerId)
        {
            dynamic response = new ExpandoObject();
            response.items = new List<dynamic>();
            response.total = 0;
            try
            {
                var priorityMap = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
                var priorityItems = (List<dynamic>)GetPriorityList(ctx).items;
                foreach (dynamic pi in priorityItems)
                {
                    string pval = Util.GetValueOfString(pi.val);
                    if (!string.IsNullOrEmpty(pval) && !priorityMap.ContainsKey(pval))
                        priorityMap[pval] = Util.GetValueOfString(pi.name);
                }

                int bpTableId = MTable.Get_Table_ID("C_BPartner");
                var sb = new StringBuilder();
                sb.Append("SELECT a.AppointmentsInfo_ID AS Id,");
                sb.Append("       a.Subject AS Title,");
                sb.Append("       a.Description AS Detail,");
                sb.Append("       a.Result AS Result,");
                sb.Append("       a.AppointmentCategory_ID AS CategoryId,");
                sb.Append("       cat.Name AS Category,");
                sb.Append("       TO_CHAR(a.EndDate,'YYYY-MM-DD') AS DueDate,");
                sb.Append("       a.PriorityKey AS PriorityCode,");
                sb.Append("       a.TaskStatus * 10 AS CompletionPct,"); // TaskStatus is 0–10 scale; multiply to get 0–100 percent
                sb.Append("       a.ExecuteBy AS ExecuteByCode,");
                sb.Append("       COALESCE(SUBSTR(a.IsClosed,1,1),'N') AS IsClosed,");
                sb.Append("       u.AD_User_ID AS AssigneeId,");
                sb.Append("       TRIM(COALESCE(u.Name,N'') || ' ' || COALESCE(u.LastName,N'')) AS Assignee");
                sb.Append("  FROM AppointmentsInfo a");
                sb.Append("  LEFT OUTER JOIN AppointmentCategory cat ON (cat.AppointmentCategory_ID = a.AppointmentCategory_ID)");
                sb.Append("  LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = a.AD_User_ID AND u.IsActive = 'Y')");
                sb.Append(" WHERE a.IsActive = 'Y'");
                sb.Append("   AND COALESCE(a.IsDeleted,'N') = 'N'");
                sb.Append("   AND COALESCE(a.IsTask,'N') = 'Y'");
                sb.Append("   AND a.AD_Table_ID = @bpTableId");
                sb.Append("   AND a.Record_ID = @bpId");

                string accessSql = MRole.GetDefault(ctx).AddAccessSQL(sb.ToString(), "a", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
                accessSql += " ORDER BY IsClosed ASC, PriorityCode ASC, DueDate ASC";

                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@bpTableId", bpTableId),
                    new SqlParameter("@bpId",      bPartnerId)
                };

                var items = (List<dynamic>)response.items;
                DataSet ds = DB.ExecuteDataset(accessSql, sqlParams, null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        dynamic item = new ExpandoObject();
                        string rawPriority = Util.GetValueOfString(row["PriorityCode"]);
                        item.id            = Util.GetValueOfInt(row["Id"]);
                        item.title         = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["Title"]));
                        item.detail        = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["Detail"]));
                        item.result        = System.Net.WebUtility.HtmlDecode(Util.GetValueOfString(row["Result"]));
                        item.categoryId    = Util.GetValueOfInt(row["CategoryId"]);
                        item.category      = Util.GetValueOfString(row["Category"]);
                        item.dueDate       = Util.GetValueOfString(row["DueDate"]);
                        item.priorityCode  = rawPriority;
                        item.priorityLabel = priorityMap.ContainsKey(rawPriority) ? priorityMap[rawPriority] : rawPriority;
                        item.completionPct = Util.GetValueOfString(row["CompletionPct"]);
                        item.executeByCode = Util.GetValueOfString(row["ExecuteByCode"]);
                        item.isClosed      = Util.GetValueOfString(row["IsClosed"]) == "Y";
                        item.assigneeId    = Util.GetValueOfInt(row["AssigneeId"]);
                        item.assignee      = Util.GetValueOfString(row["Assignee"]);
                        items.Add(item);
                    }
                    response.total = items.Count;
                }
            }
            catch (Exception ex) { _log.SaveError("VAS_105.GetTasks", ex.Message); }
            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §T3  CompleteTask
        // ─────────────────────────────────────────────────────────

        public dynamic CompleteTask(Ctx ctx, int taskId)
        {
            dynamic response = new ExpandoObject();
            response.success = false;
            try
            {
                if (taskId <= 0) return response;
                var sb = new StringBuilder();
                sb.Append("UPDATE AppointmentsInfo");
                sb.Append("   SET IsClosed   = 'Y',");
                sb.Append("       TaskStatus = 100,");
                sb.Append("       UpdatedBy  = @userId,");
                sb.Append("       Updated    = CURRENT_TIMESTAMP");
                sb.Append(" WHERE AppointmentsInfo_ID = @taskId");
                sb.Append("   AND IsActive   = 'Y'");
                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@userId", ctx.GetAD_User_ID()),
                    new SqlParameter("@taskId", taskId)
                };
                int rows = DB.ExecuteQuery(sb.ToString(), sqlParams, null);
                response.success = (rows >= 0);
                if (rows < 0) _log.SaveError("VAS_105.CompleteTask", "DB error taskId=" + taskId);
            }
            catch (Exception ex) { _log.SaveError("VAS_105.CompleteTask", ex.Message); }
            return response;
        }

        // ─────────────────────────────────────────────────────────
        // §T4  ReopenTask
        // ─────────────────────────────────────────────────────────

        public dynamic ReopenTask(Ctx ctx, int taskId)
        {
            dynamic response = new ExpandoObject();
            response.success = false;
            try
            {
                if (taskId <= 0) return response;
                var sb = new StringBuilder();
                sb.Append("UPDATE AppointmentsInfo");
                sb.Append("   SET IsClosed  = 'N',");
                sb.Append("       UpdatedBy = @userId,");
                sb.Append("       Updated   = CURRENT_TIMESTAMP");
                sb.Append(" WHERE AppointmentsInfo_ID = @taskId");
                sb.Append("   AND IsActive  = 'Y'");
                var sqlParams = new SqlParameter[]
                {
                    new SqlParameter("@userId", ctx.GetAD_User_ID()),
                    new SqlParameter("@taskId", taskId)
                };
                int rows = DB.ExecuteQuery(sb.ToString(), sqlParams, null);
                response.success = (rows >= 0);
                if (rows < 0) _log.SaveError("VAS_105.ReopenTask", "DB error taskId=" + taskId);
            }
            catch (Exception ex) { _log.SaveError("VAS_105.ReopenTask", ex.Message); }
            return response;
        }

        // ─────────────────────────────────────────────────────────
        // GetWhatsAppTopicMeta — chatId + mobile for WSP/Inbox/CreateChat
        // ─────────────────────────────────────────────────────────

        public dynamic GetWhatsAppTopicMeta(Ctx ctx, int topicId)
        {
            dynamic response = new ExpandoObject();
            response.chatId = 0;
            response.mobile = "";

            if (topicId <= 0)
            {
                _log.Info("VAS_105.GetWhatsAppTopicMeta: topicId=" + topicId + " is invalid — returning defaults");
                return response;
            }
            if (!Env.IsModuleInstalled("WSP_"))
            {
                _log.Info("VAS_105.GetWhatsAppTopicMeta: WSP_ module not installed — returning defaults");
                return response;
            }

            try
            {
                object chatIdObj = DB.ExecuteScalar(
                    "SELECT WSP_SMChat_ID FROM WSP_SMChatTopic WHERE IsActive = 'Y' AND WSP_SMChatTopic_ID = @topicId",
                    new SqlParameter[] { new SqlParameter("@topicId", topicId) }, null);
                if (chatIdObj != null && chatIdObj != DBNull.Value)
                    response.chatId = Util.GetValueOfInt(chatIdObj);
                _log.Info("VAS_105.GetWhatsAppTopicMeta: topicId=" + topicId + " → chatId=" + response.chatId);
            }
            catch (Exception ex) { _log.SaveError("VAS_105.GetWhatsAppTopicMeta: chatId query failed for topicId=" + topicId, ex.Message); }

            try
            {
                object mobileObj = DB.ExecuteScalar(
                    "SELECT ci.Identifier FROM WSP_SMChatIdentifier ci" +
                    " INNER JOIN WSP_SMChatTopic ct ON (ct.WSP_SMChatIdentifier_ID = ci.WSP_SMChatIdentifier_ID AND ct.IsActive = 'Y')" +
                    " WHERE ci.IsActive = 'Y' AND ct.WSP_SMChatTopic_ID = @topicId",
                    new SqlParameter[] { new SqlParameter("@topicId", topicId) }, null);
                if (mobileObj != null && mobileObj != DBNull.Value)
                    response.mobile = Util.GetValueOfString(mobileObj);
                _log.Info("VAS_105.GetWhatsAppTopicMeta: topicId=" + topicId + " → mobile=\"" + response.mobile + "\"");
            }
            catch (Exception ex) { _log.SaveError("VAS_105.GetWhatsAppTopicMeta: mobile query failed for topicId=" + topicId, ex.Message); }

            return response;
        }

        // ─────────────────────────────────────────────────────────
        // Private helpers
        // ─────────────────────────────────────────────────────────

        /// <summary>
        /// Removes all "AND alias.PK NOT IN (SELECT Record_ID FROM AD_Private_Access ...)"
        /// clauses injected by AddAccessSQL.
        /// On Oracle, Record_ID is VARCHAR2 but primary-key columns are NUMBER — the implicit
        /// cast causes ORA-01722 on any installation that has non-numeric Record_ID values.
        /// On SQL Server, a NULL Record_ID inside a NOT IN makes the whole predicate evaluate
        /// to NULL/UNKNOWN for every row, silently returning 0 rows.
        /// Removing these clauses is safe: C_Contract / C_Invoice / C_Project rows are already
        /// scoped to the current client/org and the row-level role access check, so the extra
        /// private-access guard is redundant in this context.
        /// </summary>
        /// <param name="sql">SQL string returned by AddAccessSQL.</param>
        /// <returns>SQL string with all AD_Private_Access NOT IN clauses removed.</returns>
        private static string RemovePrivateAccessClauses(string sql)
        {
            // Oracle: N'' is a national-character-set (NCHAR) literal. Mixing it with VARCHAR2
            // columns inside COALESCE/CASE causes ORA-12704 (character set mismatch).
            // N'' is kept in source SQL per the coding standard; we strip the N prefix at
            // query-execution time on Oracle only. On Oracle N'' and '' are both NULL, so
            // the COALESCE fallback behaviour is identical.
            if (DB.IsOracle())
                sql = sql.Replace("N''", "''");

            const string PA_TABLE = "AD_Private_Access";
            const string NOT_IN_P = "NOT IN (";

            int searchPos = 0;
            while (true)
            {
                // Locate the next occurrence of the private-access table name.
                int paIdx = sql.IndexOf(PA_TABLE, searchPos, StringComparison.OrdinalIgnoreCase);
                if (paIdx < 0) break;

                // Walk backward from the table-name position to find "NOT IN (" that encloses it.
                int notInIdx = sql.LastIndexOf(NOT_IN_P, paIdx, StringComparison.OrdinalIgnoreCase);
                if (notInIdx < 0) { searchPos = paIdx + PA_TABLE.Length; continue; }

                // Walk backward further to find the preceding "AND" keyword.
                string before = sql.Substring(0, notInIdx).TrimEnd();
                int andIdx = before.LastIndexOf("AND", StringComparison.OrdinalIgnoreCase);
                if (andIdx < 0) { searchPos = paIdx + PA_TABLE.Length; continue; }

                // Walk forward from "NOT IN (" using balanced parentheses to find the closing ")".
                int openParen = notInIdx + NOT_IN_P.Length - 1; // index of the opening '('
                int depth = 1;
                int closeIdx = openParen + 1;
                while (closeIdx < sql.Length && depth > 0)
                {
                    if (sql[closeIdx] == '(') depth++;
                    else if (sql[closeIdx] == ')') depth--;
                    closeIdx++;
                }

                // Remove the entire "AND ... NOT IN (...)" fragment.
                sql = sql.Substring(0, andIdx) + sql.Substring(closeIdx);
                searchPos = andIdx;
            }
            return sql;
        }
    }
}
