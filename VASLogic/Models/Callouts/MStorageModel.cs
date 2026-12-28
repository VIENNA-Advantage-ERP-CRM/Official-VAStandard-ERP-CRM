using System;
using System.Collections.Generic;
using System.Data;
using System.Data.SqlClient;
using System.Linq;
using System.Web;
using VAdvantage.DataBase;
using VAdvantage.Model;
using VAdvantage.Utility;

namespace VIS.Models
{
    public class MStorageModel
    {
        /// <summary>
        /// GetQtyAvailable
        /// </summary>
        /// <param name="fields"></param>
        /// <returns></returns>
        public Decimal? GetQtyAvailable(Ctx ctx,string fields)
        {
            string[] paramValue = fields.Split(',');

            //Assign parameter value
            int M_Warehouse_ID = Util.GetValueOfInt(paramValue[0].ToString());
            int M_Product_ID = Util.GetValueOfInt(paramValue[1].ToString());
            int M_AttributeSetInstance_ID = Util.GetValueOfInt(paramValue[2].ToString());
            //End Assign parameter value

            return MStorage.GetQtyAvailable(M_Warehouse_ID, M_Product_ID, M_AttributeSetInstance_ID, null);

        }

        /// <summary>
        /// VAS163 2026-12-24: on-hand quantity of one product / attribute instance in one
        /// locator, with both names, for the Move Line "no stock" warning. The instance is
        /// matched exactly (0 = none), as MMovementLine.BeforeSave reads stock.
        /// </summary>
        /// <param name="ctx">session context</param>
        /// <param name="fields">M_Product_ID, M_AttributeSetInstance_ID, M_Locator_ID</param>
        /// <returns>names and quantity, or null when the product or locator cannot be read</returns>
        public Dictionary<string, object> GetLocatorStock(Ctx ctx, string fields)
        {
            string[] paramValue = (fields ?? "").Split(',');
            if (paramValue.Length < 3) return null;
            int M_Product_ID = Util.GetValueOfInt(paramValue[0]);
            int M_AttributeSetInstance_ID = Util.GetValueOfInt(paramValue[1]);
            int M_Locator_ID = Util.GetValueOfInt(paramValue[2]);
            if (M_Product_ID <= 0 || M_Locator_ID <= 0) return null;

            string sql = @"SELECT p.Name AS ProductName,
                             COALESCE(l.LocatorCombination, l.Bin, l.Value) AS LocatorName
                           FROM M_Locator l
                           INNER JOIN M_Product p ON (p.M_Product_ID = @M_Product_ID)
                           WHERE l.M_Locator_ID = @M_Locator_ID";
            sql = MRole.GetDefault(ctx).AddAccessSQL(sql, "l", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
            DataSet names = DB.ExecuteDataset(sql, new SqlParameter[] {
                new SqlParameter("@M_Product_ID", M_Product_ID),
                new SqlParameter("@M_Locator_ID", M_Locator_ID) }, null);
            if (names == null || names.Tables.Count == 0 || names.Tables[0].Rows.Count == 0) return null;

            sql = @"SELECT COALESCE(SUM(s.QtyOnHand), 0) AS QtyOnHand
                    FROM M_Storage s
                    WHERE s.IsActive = 'Y'
                      AND s.M_Locator_ID = @M_Locator_ID
                      AND s.M_Product_ID = @M_Product_ID
                      AND COALESCE(s.M_AttributeSetInstance_ID, 0) = @M_AttributeSetInstance_ID";
            sql = MRole.GetDefault(ctx).AddAccessSQL(sql, "s", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);
            DataSet stock = DB.ExecuteDataset(sql, new SqlParameter[] {
                new SqlParameter("@M_Locator_ID", M_Locator_ID),
                new SqlParameter("@M_Product_ID", M_Product_ID),
                new SqlParameter("@M_AttributeSetInstance_ID", M_AttributeSetInstance_ID) }, null);
            if (stock == null || stock.Tables.Count == 0 || stock.Tables[0].Rows.Count == 0) return null;   // unknown - never warn on a failed read

            Dictionary<string, object> result = new Dictionary<string, object>();
            result["ProductName"] = Util.GetValueOfString(names.Tables[0].Rows[0]["ProductName"]);
            result["LocatorName"] = Util.GetValueOfString(names.Tables[0].Rows[0]["LocatorName"]);
            result["QtyOnHand"] = Util.GetValueOfDecimal(stock.Tables[0].Rows[0]["QtyOnHand"]);
            return result;
        }
    }
}
