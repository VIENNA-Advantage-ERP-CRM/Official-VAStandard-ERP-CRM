/********************************************************
 * Module Name    : VAS
 * Purpose        : SQL expression for a user's full name (first + last name), shared by the VAS widgets
 *                  that show a sales representative.
 * Class Used     : -
 * Chronological Development
 * VAS163         : 2026-12-14 Created
 ******************************************************/
using VAdvantage.DataBase;

namespace VASLogic.Classes
{
    /// <summary>
    /// Builds the SQL for an AD_User's full name: first name (AD_User.Name) and last name (AD_User.LastName)
    /// separated by one space, trimmed, as VAS_105 / VAS_120 / VAS_123 show a person.
    /// </summary>
    public static class VAS_UserNameSql
    {
        /// <summary>
        /// Full name of the AD_User row with the given alias, for a SELECT list, WHERE, GROUP BY or ORDER BY.
        /// Oracle: COALESCE(&lt;VARCHAR2 column&gt;, N'') raises ORA-12704 and || already skips a NULL, so the
        /// columns are joined as they are; TRIM of an all-blank result is NULL there, as a NULL Name was.
        /// PostgreSQL: a NULL in || makes the whole text NULL, so each part is COALESCEd.
        /// </summary>
        /// <param name="alias">Alias of AD_User in the calling query (e.g. "u", "rep").</param>
        /// <returns>The SQL expression, without a column alias.</returns>
        public static string FullName(string alias)
        {
            if (DB.IsOracle())
            {
                return "TRIM(" + alias + ".Name || ' ' || " + alias + ".LastName)";
            }
            return "TRIM(COALESCE(" + alias + ".Name, '') || ' ' || COALESCE(" + alias + ".LastName, ''))";
        }
    }
}
