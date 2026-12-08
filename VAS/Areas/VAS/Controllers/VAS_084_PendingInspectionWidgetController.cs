using Newtonsoft.Json;
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Data;
using System.Web.Mvc;
using System.Web.SessionState;
using VAdvantage.Classes;
using VAdvantage.DataBase;
using VAdvantage.Model;
using VAdvantage.Utility;
using VIS.Filters;

namespace VIS.Controllers
{
    /// <summary>
    /// Module Name : Pending Inspection (Material Receipt / GRN dashboard KPI)
    /// Purpose     : KPI = COUNT(DISTINCT M_InOutLine) of vendor-GRN lines awaiting inspection:
    ///               the GRN document type has IsShipConfirm = 'Y', the GRN is In Progress,
    ///               a receipt confirmation exists for it, and its confirmation line carries a
    ///               quality parameter (VA010_ShipConfParameters) whose actual value is still
    ///               empty. Read-only. MRole is applied to the primary fetched table
    ///               (M_InOutLine); the other tables are join/filter only.
    /// Chronological development:
    ///   &lt;EmpCode&gt;   2026-06-18 Created
    ///   2026-09-15 Criteria aligned with QA sheet GRN #2 (In Progress ship-confirm GRNs, parameter records only)
    ///   VAS163     2026-12-07 Performance: read-only session (no session lock), physical-schema lookups cached per process
    /// </summary>
    [SessionState(SessionStateBehavior.ReadOnly)]
    public class VAS_084_PendingInspectionWidgetController : Controller
    {
        /* VAS163 2026-12-07: the schema checks (information_schema on PostgreSQL) ran on every
           open; their results are cached per process - an object that exists is kept, a missing
           one is re-checked after SchemaMissRecheck. */
        private static readonly ConcurrentDictionary<string, KeyValuePair<bool, DateTime>> SchemaCache =
            new ConcurrentDictionary<string, KeyValuePair<bool, DateTime>>(StringComparer.OrdinalIgnoreCase);
        private static readonly TimeSpan SchemaMissRecheck = TimeSpan.FromMinutes(10);
        private static string _qaOwnerCache;
        private static DateTime _qaOwnerCheckedAt = DateTime.MinValue;

        /// <summary>
        /// KPI tile data: count of GRN lines awaiting QA inspection.
        /// </summary>
        /// <returns>JSON { pendingInspection }.</returns>
        [AjaxAuthorizeAttribute]
        [AjaxSessionFilterAttribute]
        public JsonResult GetPendingInspection()
        {
            if (Session["ctx"] == null)
            {
                return Json(new
                {
                    error = Msg.GetMsg(Env.GetCtx(), "SessionExpired") ?? "Session Expired"
                }, JsonRequestBehavior.AllowGet);
            }

            Ctx ctx = Session["ctx"] as Ctx;

            string lineConfirmTable = GetQATableName("M_InOutLineConfirm");
            string confirmTable = GetQATableName("M_InOutConfirm");
            string inOutLineTable = GetQATableName("M_InOutLine");
            string inOutTable = GetQATableName("M_InOut");
            string docTypeTable = GetQATableName("C_DocType");
            string qaTable = GetQATableName("VA010_ShipConfParameters");

            /* A confirmation line without any quality parameter record is not pending
               inspection, so the parameter table is an INNER JOIN (it was a LEFT JOIN,
               which counted every such line as "actual value empty"). */
            string sql = @"
                SELECT COUNT(DISTINCT InOutLine.M_InOutLine_ID) AS Pending_Inspection_Count
                FROM " + inOutLineTable + @" InOutLine
                INNER JOIN " + inOutTable + @" InOut ON (InOut.M_InOut_ID=InOutLine.M_InOut_ID)
                INNER JOIN " + docTypeTable + @" DocType ON (DocType.C_DocType_ID=InOut.C_DocType_ID)
                INNER JOIN " + confirmTable + @" Confirm ON (Confirm.M_InOut_ID=InOut.M_InOut_ID)
                INNER JOIN " + lineConfirmTable + @" LineConfirm ON (LineConfirm.M_InOutConfirm_ID=Confirm.M_InOutConfirm_ID AND LineConfirm.M_InOutLine_ID=InOutLine.M_InOutLine_ID)
                INNER JOIN " + qaTable + @" QAParam ON (QAParam.M_InOutLineConfirm_ID=LineConfirm.M_InOutLineConfirm_ID)
                WHERE InOutLine.IsActive='Y'
                  AND InOut.IsActive='Y'
                  AND InOut.IsSOTrx='N'
                  AND InOut.MovementType='V+'
                  AND InOut.DocStatus='IP'
                  AND DocType.IsShipConfirm='Y'
                  AND Confirm.IsActive='Y'
                  AND LineConfirm.IsActive='Y'
                  AND QAParam.IsActive='Y'
                  AND QAParam.VA010_ShipConfParameters_ID IS NOT NULL
                  AND (QAParam.VA010_ActualValue IS NULL OR QAParam.VA010_ActualValue='')";

            /* MRole supplies tenant + organization access. Applied only to the
               primary fetched table (M_InOutLine); the joined InOut / DocType /
               Confirm / LineConfirm / QAParam tables are filter/comparison sources
               (shared Prompt_Instructions CTE/self-join rule). */
            sql = MRole.GetDefault(ctx).AddAccessSQL(
                sql,
                "InOutLine",
                MRole.SQL_FULLYQUALIFIED,
                MRole.SQL_RO
            );

            IDataReader dr = null;

            try
            {
                int pendingInspection = 0;

                dr = DB.ExecuteReader(sql);
                if (dr != null && dr.Read())
                {
                    pendingInspection = Util.GetValueOfInt(dr["Pending_Inspection_Count"]);
                }

                var result = new
                {
                    pendingInspection = pendingInspection
                };

                return Json(JsonConvert.SerializeObject(result), JsonRequestBehavior.AllowGet);
            }
            catch (Exception ex)
            {
                return Json(new { error = ex.Message }, JsonRequestBehavior.AllowGet);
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

        private string GetQATableName(string tableName)
        {
            string owner = GetQASchemaOwner();
            return string.IsNullOrEmpty(owner) ? tableName : owner + "." + tableName;
        }

        private string GetQASchemaOwner()
        {
            if (HasColumn("M_InOutLineConfirm", "VA010_QualCheckMArk") && HasTable("VA010_ShipConfParameters"))
            {
                return "";
            }

            if (DB.IsPostgreSQL())
            {
                return "";
            }

            string cachedOwner = _qaOwnerCache;
            if (cachedOwner != null && (cachedOwner.Length > 0 || DateTime.UtcNow - _qaOwnerCheckedAt < SchemaMissRecheck))
            {
                return cachedOwner;
            }

            string sql = @"
                SELECT OwnerName
                FROM (
                    SELECT LineConfirmColumns.Owner AS OwnerName
                    FROM ALL_TAB_COLUMNS LineConfirmColumns
                    INNER JOIN ALL_TABLES QAParams
                        ON QAParams.Owner=LineConfirmColumns.Owner
                       AND QAParams.Table_Name='VA010_SHIPCONFPARAMETERS'
                    WHERE LineConfirmColumns.Table_Name='M_INOUTLINECONFIRM'
                      AND LineConfirmColumns.Column_Name='VA010_QUALCHECKMARK'
                    ORDER BY CASE WHEN LineConfirmColumns.Owner=USER THEN 0 ELSE 1 END
                )
                WHERE ROWNUM=1";

            string owner = Util.GetValueOfString(DB.ExecuteScalar(sql, null, null));
            string resolvedOwner = IsSafeDbIdentifier(owner) ? owner : "";
            _qaOwnerCheckedAt = DateTime.UtcNow;
            _qaOwnerCache = resolvedOwner;
            return resolvedOwner;
        }

        /// <summary>
        /// Returns a cached table/column existence result when there is a usable one: a found
        /// object is kept for the life of the process, a missing one only for SchemaMissRecheck.
        /// </summary>
        /// <param name="key">Cache key (kind, table, column).</param>
        /// <param name="exists">The cached result.</param>
        /// <returns>True when the cache answered.</returns>
        private static bool TryGetCachedSchema(string key, out bool exists)
        {
            KeyValuePair<bool, DateTime> entry;
            if (SchemaCache.TryGetValue(key, out entry) && (entry.Key || DateTime.UtcNow - entry.Value < SchemaMissRecheck))
            {
                exists = entry.Key;
                return true;
            }

            exists = false;
            return false;
        }

        /// <summary>Stores a table/column existence result and returns it.</summary>
        /// <param name="key">Cache key.</param>
        /// <param name="exists">Result of the dictionary lookup.</param>
        /// <returns>The stored result.</returns>
        private static bool CacheSchema(string key, bool exists)
        {
            SchemaCache[key] = new KeyValuePair<bool, DateTime>(exists, DateTime.UtcNow);
            return exists;
        }

        private bool HasTable(string tableName)
        {
            string cacheKey = "T|" + tableName;
            bool cachedExists;
            if (TryGetCachedSchema(cacheKey, out cachedExists))
            {
                return cachedExists;
            }

            string sql;
            if (DB.IsPostgreSQL())
            {
                sql = @"
                    SELECT COUNT(1)
                    FROM information_schema.tables
                    WHERE UPPER(table_name)=UPPER(@TableName)";
            }
            else
            {
                sql = @"
                    SELECT COUNT(1)
                    FROM USER_TABLES
                    WHERE TABLE_NAME=UPPER(@TableName)";
            }

            return CacheSchema(cacheKey, Util.GetValueOfInt(DB.ExecuteScalar(sql, new[] { new System.Data.SqlClient.SqlParameter("@TableName", tableName) }, null)) > 0);
        }

        private bool HasColumn(string tableName, string columnName)
        {
            string cacheKey = "C|" + tableName + "|" + columnName;
            bool cachedExists;
            if (TryGetCachedSchema(cacheKey, out cachedExists))
            {
                return cachedExists;
            }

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

            System.Data.SqlClient.SqlParameter[] parameters =
            {
                new System.Data.SqlClient.SqlParameter("@TableName", tableName),
                new System.Data.SqlClient.SqlParameter("@ColumnName", columnName)
            };
            return CacheSchema(cacheKey, Util.GetValueOfInt(DB.ExecuteScalar(sql, parameters, null)) > 0);
        }

        private bool IsSafeDbIdentifier(string value)
        {
            if (string.IsNullOrEmpty(value))
            {
                return false;
            }

            for (int i = 0; i < value.Length; i++)
            {
                char c = value[i];
                if (!char.IsLetterOrDigit(c) && c != '_')
                {
                    return false;
                }
            }

            return true;
        }
    }
}
