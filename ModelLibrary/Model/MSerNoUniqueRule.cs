/********************************************************
 * Module Name    : VAS
 * Purpose        : "Unique Serial No" (M_AttributeSet.VAS_IsUniqueSerNo). Only for attribute groups where the
 *                  setting is ticked:
 *                  - a new or changed serial number must not exist yet in the attribute group
 *                  - after a stock document, each serial number it moved is in stock at most once in total and
 *                    never below zero at a locator; a serial item is never booked into stock without a serial
 *                  With the setting off (default) or the column not yet in the database, every method here
 *                  returns at once and nothing changes.
 * Class Used     : static helper, called from MAttributeSetInstance, MSerNoCtl, MInOut, MInventory, MMovement
 * Chronological  : Development
 *   VAS            28-Nov-2026  Created
 ******************************************************/

using System;
using System.Collections.Generic;
using System.Data;
using System.Text;
using VAdvantage.DataBase;
using VAdvantage.Logging;
using VAdvantage.Utility;

namespace VAdvantage.Model
{
    /// <summary>
    /// Checks of the attribute group setting "Unique Serial No".
    /// </summary>
    public static class MSerNoUniqueRule
    {
        /// <summary>Column of the setting on M_AttributeSet</summary>
        public const string COLUMNNAME_VAS_IsUniqueSerNo = "VAS_IsUniqueSerNo";

        private static VLogger _log = VLogger.GetVLogger(typeof(MSerNoUniqueRule).FullName);
        private static bool _columnPresent = false;
        private static DateTime _columnCheckedAt = DateTime.MinValue;
        private static readonly object _lock = new object();

        /// <summary>
        /// True when the database has the column M_AttributeSet.VAS_IsUniqueSerNo. Probed on its own connection (no
        /// transaction), so a missing column never breaks the caller's transaction. A found column is remembered; a
        /// missing one is probed again after 5 minutes (the install script may run while the server is up).
        /// </summary>
        /// <returns>true if the column exists</returns>
        public static bool IsColumnPresent()
        {
            if (_columnPresent)
                return true;
            lock (_lock)
            {
                if (_columnPresent)
                    return true;
                if ((DateTime.Now - _columnCheckedAt).TotalMinutes < 5)
                    return false;
                _columnCheckedAt = DateTime.Now;
                try
                {
                    int n = Util.GetValueOfInt(DB.ExecuteScalar("SELECT COUNT(1) FROM AD_Column c INNER JOIN AD_Table t ON (t.AD_Table_ID = c.AD_Table_ID)"
                        + " WHERE UPPER(t.TableName) = 'M_ATTRIBUTESET' AND UPPER(c.ColumnName) = 'VAS_ISUNIQUESERNO'", null, null));
                    if (n > 0)
                    {
                        // dictionary has it: make sure the physical column is there too (probe on its own connection)
                        DataSet ds = DB.ExecuteDataset("SELECT " + COLUMNNAME_VAS_IsUniqueSerNo + " FROM M_AttributeSet WHERE 1 = 0", null, null);
                        _columnPresent = ds != null;
                    }
                }
                catch (Exception e)
                {
                    _log.Fine("Unique Serial No column not available: " + e.Message);
                    _columnPresent = false;
                }
                return _columnPresent;
            }
        }

        /// <summary>
        /// True when the attribute group has a serial number and "Unique Serial No" is ticked. Read fresh from the
        /// database on its own connection (no cache, so ticking the setting takes effect at once).
        /// </summary>
        /// <param name="M_AttributeSet_ID">attribute group</param>
        /// <returns>true if the setting is on</returns>
        public static bool IsUnique(int M_AttributeSet_ID)
        {
            if (M_AttributeSet_ID <= 0 || !IsColumnPresent())
                return false;
            try
            {
                return "Y".Equals(Util.GetValueOfString(DB.ExecuteScalar("SELECT CASE WHEN IsSerNo = 'Y' AND " + COLUMNNAME_VAS_IsUniqueSerNo
                    + " = 'Y' THEN 'Y' ELSE 'N' END FROM M_AttributeSet WHERE M_AttributeSet_ID = " + M_AttributeSet_ID, null, null)));
            }
            catch (Exception e)
            {
                _log.Warning("Unique Serial No not read for M_AttributeSet_ID=" + M_AttributeSet_ID + ": " + e.Message);
                return false;
            }
        }

        /// <summary>
        /// True when at least one attribute group of the tenant has "Unique Serial No" ticked (cheap first test before
        /// the stock check of a document).
        /// </summary>
        /// <param name="AD_Client_ID">tenant</param>
        /// <returns>true if any attribute group of the tenant uses the setting</returns>
        public static bool IsUsedByClient(int AD_Client_ID)
        {
            if (!IsColumnPresent())
                return false;
            try
            {
                return Util.GetValueOfInt(DB.ExecuteScalar("SELECT COUNT(1) FROM M_AttributeSet WHERE IsSerNo = 'Y' AND " + COLUMNNAME_VAS_IsUniqueSerNo
                    + " = 'Y' AND AD_Client_ID IN (0, " + AD_Client_ID + ")", null, null)) > 0;
            }
            catch (Exception e)
            {
                _log.Warning("Unique Serial No not read for AD_Client_ID=" + AD_Client_ID + ": " + e.Message);
                return false;
            }
        }

        /// <summary>
        /// Duplicate check for a new or changed serial number (ignores upper/lower case and spaces at either end).
        /// </summary>
        /// <param name="ctx">context</param>
        /// <param name="AD_Client_ID">tenant</param>
        /// <param name="M_AttributeSet_ID">attribute group</param>
        /// <param name="serNo">serial number</param>
        /// <param name="M_AttributeSetInstance_ID">the record itself (excluded), 0 for a new one</param>
        /// <param name="trx">transaction of the save (sees instances created in it)</param>
        /// <returns>error text, or null when the serial number is free</returns>
        public static string CheckDuplicate(Ctx ctx, int AD_Client_ID, int M_AttributeSet_ID, string serNo, int M_AttributeSetInstance_ID, Trx trx)
        {
            if (string.IsNullOrWhiteSpace(serNo))
                return null;
            int other = Util.GetValueOfInt(DB.ExecuteScalar("SELECT MAX(M_AttributeSetInstance_ID) FROM M_AttributeSetInstance"
                + " WHERE M_AttributeSet_ID = " + M_AttributeSet_ID + " AND AD_Client_ID = " + AD_Client_ID
                + " AND M_AttributeSetInstance_ID <> " + M_AttributeSetInstance_ID
                + " AND UPPER(TRIM(SerNo)) = " + DB.TO_STRING(serNo.Trim().ToUpper()), null, trx));
            if (other <= 0)
                return null;
            string setName = Util.GetValueOfString(DB.ExecuteScalar("SELECT Name FROM M_AttributeSet WHERE M_AttributeSet_ID = " + M_AttributeSet_ID, null, trx));
            return Format(ctx, "VAS_SerNoDuplicate", serNo.Trim(), setName);
        }

        /// <summary>
        /// True when the serial number is already used in the attribute group (used by the running number to skip it).
        /// </summary>
        /// <param name="AD_Client_ID">tenant</param>
        /// <param name="M_AttributeSet_ID">attribute group</param>
        /// <param name="serNo">serial number</param>
        /// <param name="trx">transaction</param>
        /// <returns>true if used</returns>
        public static bool IsUsed(int AD_Client_ID, int M_AttributeSet_ID, string serNo, Trx trx)
        {
            return Util.GetValueOfInt(DB.ExecuteScalar("SELECT COUNT(1) FROM M_AttributeSetInstance WHERE M_AttributeSet_ID = " + M_AttributeSet_ID
                + " AND AD_Client_ID = " + AD_Client_ID + " AND UPPER(TRIM(SerNo)) = " + DB.TO_STRING(serNo.Trim().ToUpper()), null, trx)) > 0;
        }

        /// <summary>
        /// Stock rule at the end of a document's completion, from the material transactions the document wrote in this
        /// transaction. Only products whose attribute group has "Unique Serial No" ticked are looked at:
        /// - stock booked in without a serial number: refused
        /// - a serial number whose total stock goes up through this document: total stock of that serial (all
        ///   locators) must not be more than 1
        /// - a locator whose stock of a serial number (or of "no serial") goes down through this document: it must not
        ///   end below zero
        /// A material transfer moves a serial from one locator to another (net 0), so it only has to be in stock at the
        /// source locator. Serial numbers that are in stock twice today are not blocked when they are moved or issued.
        /// </summary>
        /// <param name="ctx">context</param>
        /// <param name="AD_Client_ID">tenant</param>
        /// <param name="transactionWhere">condition on M_Transaction (alias t) selecting this document's transactions</param>
        /// <param name="trx">document transaction</param>
        /// <returns>error text, or null when the rule is kept</returns>
        public static string CheckStock(Ctx ctx, int AD_Client_ID, string transactionWhere, Trx trx)
        {
            try
            {
                if (string.IsNullOrEmpty(transactionWhere) || !IsUsedByClient(AD_Client_ID))
                    return null;

                // this document's net movement per serial item, instance and locator (the new column is not used inside the
                // document transaction, so a database without it can never break the transaction)
                DataSet ds = DB.ExecuteDataset("SELECT p.M_AttributeSet_ID, t.M_Product_ID, NVL(t.M_AttributeSetInstance_ID, 0) AS M_AttributeSetInstance_ID,"
                    + " t.M_Locator_ID, SUM(t.MovementQty) AS Qty"
                    + " FROM M_Transaction t INNER JOIN M_Product p ON (p.M_Product_ID = t.M_Product_ID)"
                    + " INNER JOIN M_AttributeSet s ON (s.M_AttributeSet_ID = p.M_AttributeSet_ID)"
                    + " WHERE s.IsSerNo = 'Y' AND (" + transactionWhere + ")"
                    + " GROUP BY p.M_AttributeSet_ID, t.M_Product_ID, NVL(t.M_AttributeSetInstance_ID, 0), t.M_Locator_ID", null, trx);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                    return null;

                Dictionary<int, bool> uniqueBySet = new Dictionary<int, bool>();
                Dictionary<int, decimal> netByAsi = new Dictionary<int, decimal>();
                Dictionary<int, int> productByAsi = new Dictionary<int, int>();
                List<string> errors = new List<string>();
                foreach (DataRow dr in ds.Tables[0].Rows)
                {
                    int setId = Util.GetValueOfInt(dr["M_AttributeSet_ID"]);
                    bool unique;
                    if (!uniqueBySet.TryGetValue(setId, out unique))
                    {
                        unique = IsUnique(setId);
                        uniqueBySet[setId] = unique;
                    }
                    if (!unique)
                        continue;

                    int productId = Util.GetValueOfInt(dr["M_Product_ID"]);
                    int asiId = Util.GetValueOfInt(dr["M_AttributeSetInstance_ID"]);
                    int locatorId = Util.GetValueOfInt(dr["M_Locator_ID"]);
                    decimal qty = Util.GetValueOfDecimal(dr["Qty"]);
                    if (qty == 0)
                        continue;

                    if (asiId == 0)
                    {
                        // no serial: never into stock; out of stock only from stock without serial that exists (old data)
                        if (qty > 0 || OnHand(asiId, productId, locatorId, trx) < 0)
                            AddError(errors, Format(ctx, "VAS_SerNoMissing", ProductName(ctx, productId)));
                        continue;
                    }

                    decimal net;
                    netByAsi.TryGetValue(asiId, out net);
                    netByAsi[asiId] = net + qty;
                    productByAsi[asiId] = productId;

                    if (qty < 0 && OnHand(asiId, 0, locatorId, trx) < 0)
                        AddError(errors, Format(ctx, "VAS_SerNoNotInStock", SerNo(asiId, trx), ProductName(ctx, productId), LocatorName(ctx, locatorId)));
                }

                foreach (KeyValuePair<int, decimal> kv in netByAsi)
                {
                    if (kv.Value <= 0)
                        continue;
                    if (OnHand(kv.Key, 0, 0, trx) > 1)
                        AddError(errors, Format(ctx, "VAS_SerNoInStock", SerNo(kv.Key, trx), ProductName(ctx, productByAsi[kv.Key])));
                }

                return errors.Count == 0 ? null : string.Join(" ", errors);
            }
            catch (Exception e)
            {
                // a fault in this check must never stop a document: log it and let the document complete
                _log.Log(Level.SEVERE, "Unique Serial No stock check", e);
                return null;
            }
        }

        /// <summary>
        /// Text of a message with its {0}.. placeholders filled; the key itself when the message is not installed.
        /// </summary>
        /// <param name="ctx">context</param>
        /// <param name="key">AD_Message key</param>
        /// <param name="args">values</param>
        /// <returns>text</returns>
        public static string Format(Ctx ctx, string key, params object[] args)
        {
            string text = Msg.GetMsg(ctx, key);
            if (string.IsNullOrEmpty(text) || text == key)
                return key + (args != null && args.Length > 0 ? ": " + string.Join(", ", args) : "");
            try
            {
                return string.Format(text, args);
            }
            catch (FormatException)
            {
                return text + " " + string.Join(", ", args);
            }
        }

        private static void AddError(List<string> errors, string text)
        {
            if (errors.Count < 5 && !errors.Contains(text))
                errors.Add(text);
        }

        private static decimal OnHand(int asiId, int productId, int locatorId, Trx trx)
        {
            StringBuilder sql = new StringBuilder("SELECT NVL(SUM(QtyOnHand), 0) FROM M_Storage WHERE NVL(M_AttributeSetInstance_ID, 0) = " + asiId);
            if (productId > 0)
                sql.Append(" AND M_Product_ID = " + productId);
            if (locatorId > 0)
                sql.Append(" AND M_Locator_ID = " + locatorId);
            return Util.GetValueOfDecimal(DB.ExecuteScalar(sql.ToString(), null, trx));
        }

        private static string SerNo(int asiId, Trx trx)
        {
            string s = Util.GetValueOfString(DB.ExecuteScalar("SELECT NVL(SerNo, Description) FROM M_AttributeSetInstance WHERE M_AttributeSetInstance_ID = " + asiId, null, trx));
            return string.IsNullOrEmpty(s) ? "#" + asiId : s;
        }

        private static string ProductName(Ctx ctx, int productId)
        {
            MProduct p = MProduct.Get(ctx, productId);
            return p == null ? productId.ToString() : p.GetValue() + " - " + p.GetName();
        }

        private static string LocatorName(Ctx ctx, int locatorId)
        {
            MLocator l = MLocator.Get(ctx, locatorId);
            return l == null ? locatorId.ToString() : l.GetValue();
        }
    }
}
