/********************************************************
 * Module Name    : VAS
 * Purpose        : "Check Serial Numbers" button on the Attribute Group tab (Unique Serial No, 28-Nov-2026).
 *                  Lists the serial numbers of the attribute group that are used more than once or are in stock
 *                  more than once, shows the highest running number used against the serial no control's
 *                  Current Next, and with "Move Current Next" = Yes moves Current Next above the highest number.
 *                  Run it before ticking "Unique Serial No". It changes nothing else.
 * Class Used     : SvrProcess, Record_ID = M_AttributeSet_ID
 * Chronological  : Development
 *   VAS            28-Nov-2026  Created
 ******************************************************/

using System;
using System.Collections.Generic;
using System.Data;
using System.Text;
using VAdvantage.DataBase;
using VAdvantage.Logging;
using VAdvantage.Model;
using VAdvantage.Process;
using VAdvantage.ProcessEngine;
using VAdvantage.Utility;

namespace ModelLibrary.Process
{
    /// <summary>
    /// Check the serial numbers of an attribute group.
    /// </summary>
    public class VAS_CheckSerialNumbers : SvrProcess
    {
        /// <summary>Most serial numbers listed per section</summary>
        private const int MAX_LISTED = 20;

        private int _M_AttributeSet_ID = 0;
        private bool _moveCurrentNext = false;

        /// <summary>
        /// Prepare: record = attribute group, parameter VAS_MoveCurrentNext.
        /// </summary>
        protected override void Prepare()
        {
            ProcessInfoParameter[] para = GetParameter();
            for (int i = 0; i < para.Length; i++)
            {
                String name = para[i].GetParameterName();
                if (para[i].GetParameter() == null)
                {
                    ;
                }
                else if (name.Equals("VAS_MoveCurrentNext"))
                {
                    string v = Util.GetValueOfString(para[i].GetParameter()).Trim();
                    _moveCurrentNext = "Y".Equals(v, StringComparison.OrdinalIgnoreCase) || "true".Equals(v, StringComparison.OrdinalIgnoreCase);
                }
                else
                {
                    log.Log(Level.SEVERE, "Unknown Parameter: " + name);
                }
            }
            _M_AttributeSet_ID = GetRecord_ID();
        }

        /// <summary>
        /// Check and report.
        /// </summary>
        /// <returns>report text</returns>
        protected override String DoIt()
        {
            MAttributeSet aset = new MAttributeSet(GetCtx(), _M_AttributeSet_ID, Get_TrxName());
            if (aset.Get_ID() == 0 || !aset.IsSerNo())
                return Msg.GetMsg(GetCtx(), "VAS_CheckSerNoNotSerial");

            StringBuilder report = new StringBuilder();

            // 1. serial numbers used more than once in the attribute group (upper / lower case and spaces ignored)
            DataSet ds = DB.ExecuteDataset("SELECT UPPER(TRIM(SerNo)) AS SerNo, COUNT(1) AS Cnt FROM M_AttributeSetInstance"
                + " WHERE M_AttributeSet_ID = " + _M_AttributeSet_ID + " AND SerNo IS NOT NULL"
                + " GROUP BY UPPER(TRIM(SerNo)) HAVING COUNT(1) > 1 ORDER BY COUNT(1) DESC, UPPER(TRIM(SerNo))", null, Get_TrxName());
            List<string> dup = new List<string>();
            if (ds != null && ds.Tables.Count > 0)
            {
                foreach (DataRow dr in ds.Tables[0].Rows)
                {
                    string s = Util.GetValueOfString(dr["SerNo"]);
                    if (!string.IsNullOrWhiteSpace(s))
                        dup.Add(s + " (" + Util.GetValueOfInt(dr["Cnt"]) + "x)");
                }
            }
            if (dup.Count == 0)
                report.Append(Msg.GetMsg(GetCtx(), "VAS_CheckSerNoNone"));
            else
                report.Append(MSerNoUniqueRule.Format(GetCtx(), "VAS_CheckSerNoDuplicates", dup.Count)).Append(" ").Append(List(dup));

            // 2. serial numbers in stock more than once (all locators together)
            ds = DB.ExecuteDataset("SELECT asi.SerNo, SUM(s.QtyOnHand) AS Qty FROM M_Storage s"
                + " INNER JOIN M_AttributeSetInstance asi ON (asi.M_AttributeSetInstance_ID = s.M_AttributeSetInstance_ID)"
                + " WHERE asi.M_AttributeSet_ID = " + _M_AttributeSet_ID
                + " GROUP BY asi.M_AttributeSetInstance_ID, asi.SerNo HAVING SUM(s.QtyOnHand) > 1 ORDER BY asi.SerNo", null, Get_TrxName());
            List<string> twice = new List<string>();
            if (ds != null && ds.Tables.Count > 0)
            {
                foreach (DataRow dr in ds.Tables[0].Rows)
                    twice.Add(Util.GetValueOfString(dr["SerNo"]) + " (" + Util.GetValueOfDecimal(dr["Qty"]).ToString("0.##") + ")");
            }
            if (twice.Count > 0)
                report.Append("\n").Append(MSerNoUniqueRule.Format(GetCtx(), "VAS_CheckSerNoStockTwice", twice.Count)).Append(" ").Append(List(twice));

            // 3. highest running number used against Current Next of the serial no control
            if (aset.GetM_SerNoCtl_ID() == 0)
            {
                report.Append("\n").Append(Msg.GetMsg(GetCtx(), "VAS_CheckSerNoNoControl"));
                return report.ToString();
            }
            MSerNoCtl ctl = new MSerNoCtl(GetCtx(), aset.GetM_SerNoCtl_ID(), Get_TrxName());
            string prefix = (ctl.GetPrefix() ?? "").Trim().ToUpper();
            string suffix = (ctl.GetSuffix() ?? "").Trim().ToUpper();
            int highest = -1;
            // every attribute group that uses this serial no control
            ds = DB.ExecuteDataset("SELECT DISTINCT UPPER(TRIM(asi.SerNo)) AS SerNo FROM M_AttributeSetInstance asi"
                + " INNER JOIN M_AttributeSet s ON (s.M_AttributeSet_ID = asi.M_AttributeSet_ID)"
                + " WHERE s.M_SerNoCtl_ID = " + ctl.GetM_SerNoCtl_ID() + " AND asi.SerNo IS NOT NULL", null, Get_TrxName());
            if (ds != null && ds.Tables.Count > 0)
            {
                foreach (DataRow dr in ds.Tables[0].Rows)
                {
                    string s = Util.GetValueOfString(dr["SerNo"]);
                    if (s.Length <= prefix.Length + suffix.Length || !s.StartsWith(prefix) || !s.EndsWith(suffix))
                        continue;
                    string middle = s.Substring(prefix.Length, s.Length - prefix.Length - suffix.Length);
                    int no;
                    if (IsDigits(middle) && int.TryParse(middle, out no) && no > highest)
                        highest = no;
                }
            }
            report.Append("\n").Append(MSerNoUniqueRule.Format(GetCtx(), "VAS_CheckSerNoHighest",
                highest < 0 ? "-" : highest.ToString(), ctl.GetName(), ctl.GetCurrentNext()));

            if (_moveCurrentNext && highest >= ctl.GetCurrentNext())
            {
                int increment = ctl.GetIncrementNo() > 0 ? ctl.GetIncrementNo() : 1;
                int newNext = highest + increment;
                if (DB.ExecuteQuery("UPDATE M_SerNoCtl SET CurrentNext = " + newNext + " WHERE M_SerNoCtl_ID = " + ctl.GetM_SerNoCtl_ID(), null, Get_TrxName()) < 0)
                {
                    ValueNamePair pp = VLogger.RetrieveError();
                    return report.ToString() + "\n" + (pp != null && !string.IsNullOrEmpty(pp.GetName()) ? pp.GetName() : Msg.GetMsg(GetCtx(), "NotSaved"));
                }
                report.Append("\n").Append(MSerNoUniqueRule.Format(GetCtx(), "VAS_CheckSerNoMoved", newNext));
            }
            return report.ToString();
        }

        private static string List(List<string> items)
        {
            if (items.Count <= MAX_LISTED)
                return string.Join(", ", items);
            return string.Join(", ", items.GetRange(0, MAX_LISTED)) + ", ... (+" + (items.Count - MAX_LISTED) + ")";
        }

        private static bool IsDigits(string s)
        {
            if (string.IsNullOrEmpty(s))
                return false;
            foreach (char c in s)
                if (c < '0' || c > '9')
                    return false;
            return true;
        }
    }
}
