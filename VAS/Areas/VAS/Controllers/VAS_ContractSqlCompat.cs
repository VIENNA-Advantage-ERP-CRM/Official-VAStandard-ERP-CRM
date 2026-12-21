/******************************************************
 * Module Name    : VAS
 * Purpose        : Oracle compatibility for the Service Contracts dashboard queries
 * chronological  : Development
 * Created Date   : 2026-11-26
 * Created by     : VAI052
 ******************************************************/

using System;
using System.Collections.Generic;
using System.Data;
using System.Data.SqlClient;
using System.Text.RegularExpressions;
using VAdvantage.DataBase;
using VAdvantage.Model;
using VAdvantage.Utility;

namespace VAS.Controllers
{
    /// <summary>
    /// Module Name : VAS_ContractSqlCompat
    /// Purpose     : Covers the two things the Service Contracts widgets
    ///               (VAS_241 to VAS_267) need on Oracle that PostgreSQL
    ///               tolerates: (1) Oracle binds parameters by position, not
    ///               by name, so the array must follow the order of the
    ///               placeholders in the final SQL; (2) a code column
    ///               (ISO_Code, AD_Ref_List.Value) cannot share a CASE or
    ///               COALESCE with a national-text column (ORA-12704).
    /// Chronological development:
    ///   VAI052      2026-11-26 Created
    ///   VAI052      2026-12-07 AddAccessSQL for statements with SELECT-list subqueries.
    ///   VAI052      2026-12-08 ContractValueSql - the whole contract's value.
    ///   VAI052      2026-12-09 ContractCycleSql - one cycle's value (contract popup).
    ///   VAI052      2026-12-09 ContractCycleSql includes tax (contract popup shows amounts with tax).
    /// </summary>
    internal static class VAS_ContractSqlCompat
    {
        private static readonly Regex Placeholder = new Regex(@"@\w+", RegexOptions.Compiled);

        /// <summary>
        /// Value of the WHOLE contract "co", excluding tax, in the contract's currency.
        /// The C_Contract amounts are for one billing period, so this is the sum of
        /// the schedule periods; before a schedule is generated it is the period
        /// amount times the number of invoices. A statement that selects it holds a
        /// SELECT-list subquery and must be secured with <see cref="AddAccessSQL"/>
        /// of this class.
        /// </summary>
        public const string ContractValueSql =
            "COALESCE(( SELECT SUM(csv.GrandTotal - COALESCE(csv.TaxAmt, 0) - COALESCE(csv.SurchargeAmt, 0)) FROM C_ContractSchedule csv" +
            " WHERE csv.C_Contract_ID = co.C_Contract_ID AND csv.AD_Client_ID = co.AD_Client_ID AND csv.IsActive = 'Y' )," +
            " (co.GrandTotal - COALESCE(co.TaxAmt, 0) - COALESCE(co.SurchargeAmt, 0)) * COALESCE(NULLIF(co.TotalInvoice, 0), 1))";

        /// <summary>
        /// Value of ONE billing cycle of the contract "co", INCLUDING tax, in the contract's
        /// currency - the amount each schedule period carries.
        /// </summary>
        public const string ContractCycleSql =
            "COALESCE(co.GrandTotal, 0)";

        /// <summary>A stored code column in the character type of the name columns beside it.</summary>
        /// <param name="codeExpr">Qualified column holding the stored code.</param>
        /// <returns>The expression, cast on Oracle only.</returns>
        public static string AsNationalText(string codeExpr)
        {
            return DB.IsOracle() ? "CAST(" + codeExpr + " AS NVARCHAR2(100))" : codeExpr;
        }

        /// <summary>
        /// MRole access restrictions for a statement that has subqueries in its
        /// SELECT list. AddAccessSQL takes such a subquery's table for the main
        /// one and appends a filter on an alias the outer WHERE cannot see
        /// (ORA-00904), so it is given the statement from the main FROM onwards.
        /// </summary>
        /// <param name="ctx">Session context.</param>
        /// <param name="sql">SELECT without ORDER BY / OFFSET.</param>
        /// <param name="alias">Alias of the main table.</param>
        /// <returns>The original SELECT list followed by the secured FROM / WHERE.</returns>
        public static string AddAccessSQL(Ctx ctx, string sql, string alias)
        {
            string secured = MRole.GetDefault(ctx).AddAccessSQL("SELECT 1 " + sql.Substring(MainFromIndex(sql)),
                alias, MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

            return sql.Substring(0, MainFromIndex(sql)) + secured.Substring(MainFromIndex(secured));
        }

        /// <summary>Position of the statement's own FROM - the first one outside every bracket and quoted text.</summary>
        /// <param name="sql">SELECT statement.</param>
        /// <returns>Zero-based index of the keyword.</returns>
        private static int MainFromIndex(string sql)
        {
            int depth = 0;
            bool quoted = false;

            for (int i = 0; i < sql.Length; i++)
            {
                char c = sql[i];
                if (c == '\'') { quoted = !quoted; }
                if (quoted) { continue; }

                if (c == '(') { depth++; }
                else if (c == ')') { depth--; }
                else if (depth == 0 && i > 0 && char.IsWhiteSpace(sql[i - 1])
                    && i + 4 < sql.Length && char.IsWhiteSpace(sql[i + 4])
                    && string.Compare(sql, i, "FROM", 0, 4, StringComparison.OrdinalIgnoreCase) == 0)
                {
                    return i;
                }
            }

            throw new ArgumentException("No FROM clause in statement.", "sql");
        }

        /// <summary>DB.ExecuteReader with the parameters ordered to match the SQL.</summary>
        /// <param name="sql">Final SQL text, after MRole and any appended clauses.</param>
        /// <param name="parameters">Parameters in any order.</param>
        /// <returns>Open data reader.</returns>
        public static IDataReader ExecuteReader(string sql, SqlParameter[] parameters)
        {
            return DB.ExecuteReader(sql, InSqlOrder(sql, parameters));
        }

        /// <summary>DB.ExecuteScalar with the parameters ordered to match the SQL.</summary>
        /// <param name="sql">Final SQL text, after MRole and any appended clauses.</param>
        /// <param name="parameters">Parameters in any order.</param>
        /// <param name="trx">Transaction, or null.</param>
        /// <returns>First column of the first row.</returns>
        public static object ExecuteScalar(string sql, SqlParameter[] parameters, Trx trx)
        {
            return DB.ExecuteScalar(sql, InSqlOrder(sql, parameters), trx);
        }

        /// <summary>
        /// The parameters in order of first appearance in the SQL. A parameter the
        /// statement does not mention is left out, since by position it would shift
        /// every value after it. Each placeholder must occur only once per statement.
        /// </summary>
        /// <param name="sql">Final SQL text.</param>
        /// <param name="parameters">Parameters in any order.</param>
        /// <returns>Ordered parameter array.</returns>
        private static SqlParameter[] InSqlOrder(string sql, SqlParameter[] parameters)
        {
            List<SqlParameter> ordered = new List<SqlParameter>();
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            foreach (Match match in Placeholder.Matches(sql))
            {
                if (!seen.Add(match.Value)) { continue; }

                SqlParameter parameter = Array.Find(parameters,
                    p => string.Equals(p.ParameterName, match.Value, StringComparison.OrdinalIgnoreCase));
                if (parameter != null) { ordered.Add(parameter); }
            }

            return ordered.ToArray();
        }
    }
}
