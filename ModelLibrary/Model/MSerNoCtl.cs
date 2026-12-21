/********************************************************
 * Module Name    : Workflow
 * Purpose        : 
 * Class Used     : X_M_SerNoCtl
 * Chronological Development
 * Veena Pandey     16-June-2009
 ******************************************************/

using System;
using System.Collections.Generic;
//using System.Linq;
using System.Text;
using System.Data;
using VAdvantage.Classes;
using VAdvantage.Utility;
using VAdvantage.DataBase;
using VAdvantage.Logging;

namespace VAdvantage.Model
{
    public class MSerNoCtl : X_M_SerNoCtl
    {

        /// <summary>
        /// Standard Constructor
        /// </summary>
        /// <param name="ctx">context</param>
        /// <param name="M_SerNoCtl_ID">id</param>
        /// <param name="trxName">transaction</param>
        public MSerNoCtl(Ctx ctx, int M_SerNoCtl_ID, Trx trxName)
            : base(ctx, M_SerNoCtl_ID, trxName)
        {
            if (M_SerNoCtl_ID == 0)
            {
                //	setM_SerNoCtl_ID (0);
                SetStartNo(1);
                SetCurrentNext(1);
                SetIncrementNo(1);
                //	setName (null);
            }
        }

        /// <summary>
        /// Load Constructor
        /// </summary>
        /// <param name="ctx">context</param>
        /// <param name="rs">result set</param>
        /// <param name="trxName">transaction</param>
        public MSerNoCtl(Ctx ctx, DataRow rs, Trx trxName)
            : base(ctx, rs, trxName)
        {
        }

        /// <summary>
        /// Create new Lot.
        /// Increments Current Next and Commits
        /// </summary>
        /// <returns>saved Lot</returns>
        public String CreateSerNo()
        {
            StringBuilder name = new StringBuilder();
            if (GetPrefix() != null)
                name.Append(GetPrefix());
            int no = GetCurrentNext();
            name.Append(no);
            if (GetSuffix() != null)
                name.Append(GetSuffix());
            //
            no += GetIncrementNo();
            SetCurrentNext(no);
            Save();
            return name.ToString();
        }

        /// <summary>Most numbers skipped before giving up (Unique Serial No)</summary>
        public const int UNIQUE_MAX_TRIES = 1000;

        /// <summary>
        /// Next serial number for an attribute group with "Unique Serial No" ticked (VAS 28-Nov-2026). Like CreateSerNo,
        /// but the counter row is locked until the transaction ends, so two users never get the same number, and
        /// numbers already used in the attribute group are skipped. Only called for ticked attribute groups; product,
        /// business partner and asset numbering keep using CreateSerNo / CreateDefiniteSerNo.
        /// </summary>
        /// <param name="AD_Client_ID">tenant of the new serial number</param>
        /// <param name="M_AttributeSet_ID">attribute group of the new serial number</param>
        /// <returns>serial number, or null (error saved in the log) when no free number is found</returns>
        public String CreateUniqueSerNo(int AD_Client_ID, int M_AttributeSet_ID)
        {
            Trx trx = Get_Trx();
            bool ownTrx = trx == null;
            if (ownTrx)
                trx = Trx.GetTrx("SerNoCtl" + DateTime.Now.Ticks);
            string found = null;
            try
            {
                // lock the counter row (held until commit / rollback of this transaction)
                if (DB.ExecuteQuery("UPDATE M_SerNoCtl SET CurrentNext = CurrentNext WHERE M_SerNoCtl_ID = " + GetM_SerNoCtl_ID(), null, trx) < 0)
                {
                    log.Warning("Serial no control not locked: " + GetM_SerNoCtl_ID());
                    if (ownTrx)
                        trx.Rollback();
                    return null;
                }
                DataSet ds = DB.ExecuteDataset("SELECT CurrentNext, IncrementNo, Prefix, Suffix FROM M_SerNoCtl WHERE M_SerNoCtl_ID = " + GetM_SerNoCtl_ID(), null, trx);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                {
                    if (ownTrx)
                        trx.Rollback();
                    log.SaveError("VAS_SerNoControlNotFound", Msg.GetMsg(GetCtx(), "VAS_SerNoControlNotFound"));
                    return null;
                }
                DataRow dr = ds.Tables[0].Rows[0];
                int next = Util.GetValueOfInt(dr["CurrentNext"]);
                int increment = Util.GetValueOfInt(dr["IncrementNo"]);
                if (increment <= 0)
                    increment = 1;
                string prefix = Util.GetValueOfString(dr["Prefix"]);
                string suffix = Util.GetValueOfString(dr["Suffix"]);

                for (int i = 0; i < UNIQUE_MAX_TRIES; i++)
                {
                    string candidate = prefix + next + suffix;
                    next += increment;
                    if (!MSerNoUniqueRule.IsUsed(AD_Client_ID, M_AttributeSet_ID, candidate, trx))
                    {
                        found = candidate;
                        break;
                    }
                }

                // keep the counter after the last number looked at, also when nothing was free
                DB.ExecuteQuery("UPDATE M_SerNoCtl SET CurrentNext = " + next + " WHERE M_SerNoCtl_ID = " + GetM_SerNoCtl_ID(), null, trx);
                Set_ValueNoCheck("CurrentNext", next);
                if (ownTrx)
                    trx.Commit();

                if (found == null)
                    log.SaveError("VAS_SerNoNoFreeNumber", MSerNoUniqueRule.Format(GetCtx(), "VAS_SerNoNoFreeNumber", GetName(), UNIQUE_MAX_TRIES));
                return found;
            }
            catch (Exception e)
            {
                log.Log(Level.SEVERE, "(Unique Serial No)", e);
                if (ownTrx)
                    trx.Rollback();
                return null;
            }
            finally
            {
                if (ownTrx)
                    trx.Close();
            }
        }

        /// <summary>
        /// Organization level numbering needs the column that holds the record's organisation
        /// </summary>
        /// <param name="newRecord">new record</param>
        /// <returns>false if organization level numbering is ticked without an Org Column</returns>
        protected override bool BeforeSave(bool newRecord)
        {
            if (Get_ColumnIndex("IsOrgLevelSequence") >= 0 && Get_ColumnIndex("OrgColumn") >= 0
                && Util.GetValueOfBool(Get_Value("IsOrgLevelSequence"))
                && string.IsNullOrEmpty(Util.GetValueOfString(Get_Value("OrgColumn")).Trim()))
            {
                log.SaveError("", Msg.GetMsg(GetCtx(), "VAS_SerNoOrgColumnRequired"));
                return false;
            }
            return true;
        }

        /// <summary>
        /// Create Organization level Sequence No from Serial No Control
        /// </summary>
        /// <param name="po"></param>
        /// <returns>Serial No</returns>
        public String CreateDefiniteSerNo(PO po)
        {
            Boolean isUseOrgLevel = Util.GetValueOfBool(Get_Value("IsOrgLevelSequence"));
            String orgColumn = Util.GetValueOfString(Get_Value("OrgColumn"));

            int startNo = GetStartNo();
            int incrementNo = GetIncrementNo();
            String prefix = GetPrefix();
            String suffix = GetSuffix();
            String selectSQL = null;

            // if Organization level check box is true, the Get Current next from Serila No tab.
            if (isUseOrgLevel)
            {
                selectSQL = "SELECT y.CurrentNext, s.CurrentNext, y.prefix, y.suffix "
                        + "FROM M_SerNoCtl_No y, M_SerNoCtl s "
                        + "WHERE y.M_SerNoCtl_ID = s.M_SerNoCtl_ID "
                        + "AND s.M_SerNoCtl_ID = " + GetM_SerNoCtl_ID()
                        + " AND y.AD_Org_ID = @param1"
                        + " AND s.IsActive='Y' "
                        + "ORDER BY s.AD_Client_ID DESC";
            }
            else
            {
                selectSQL = "SELECT s.CurrentNext "
                        + "FROM M_SerNoCtl s "
                        + "WHERE s.M_SerNoCtl_ID = " + GetM_SerNoCtl_ID()
                        + " AND s.IsActive='Y' "
                        + "ORDER BY s.AD_Client_ID DESC";
            }

            int docOrg_ID = 0;
            int next = -1;

            String updateSQL = "";
            DataSet rs;
            try
            {
                if (po != null && orgColumn != null && orgColumn.Length > 0)
                {
                    docOrg_ID = Util.GetValueOfInt(po.Get_Value(orgColumn));
                }
                else if (isUseOrgLevel && po != null)
                {
                    // no Org Column defined: number per the organisation of the record itself instead of one shared counter
                    docOrg_ID = po.GetAD_Org_ID();
                }

                if (isUseOrgLevel)
                {
                    selectSQL = selectSQL.Replace("@param1", docOrg_ID.ToString());
                    rs = DB.ExecuteDataset(selectSQL, null, Get_TrxName());

                    // Check organization level document sequence settings and if exist then override general settings.
                    if (rs != null && rs.Tables[0].Rows.Count > 0)
                    {
                        string _prefix = Convert.ToString(rs.Tables[0].Rows[0]["Prefix"]);
                        string _suffix = Convert.ToString(rs.Tables[0].Rows[0]["suffix"]);

                        // if any of these fields contains data, then override parent tab's data....
                        // each one overrides independently, so filling in only one does not blank the other
                        if (!string.IsNullOrEmpty(_prefix))
                            prefix = _prefix;
                        if (!string.IsNullOrEmpty(_suffix))
                            suffix = _suffix;
                    }
                }
                else
                {
                    rs = DB.ExecuteDataset(selectSQL, null, Get_TrxName());
                }

                if (rs != null && rs.Tables.Count > 0 && rs.Tables[0].Rows.Count > 0)
                {
                    if (log.IsLoggable(Level.FINE))
                        log.Fine("M_SerNoCtl_ID=" + GetM_SerNoCtl_ID());

                    // Update current next on Serial No Control.
                    if (isUseOrgLevel)
                        updateSQL = "UPDATE M_SerNoCtl_No SET CurrentNext = CurrentNext + " + incrementNo + " WHERE M_SerNoCtl_ID= " + GetM_SerNoCtl_ID() + " AND AD_Org_ID=" + docOrg_ID;
                    else
                        updateSQL = "UPDATE M_SerNoCtl SET CurrentNext = CurrentNext + " + incrementNo + " WHERE M_SerNoCtl_ID=" + GetM_SerNoCtl_ID();

                    next = int.Parse(rs.Tables[0].Rows[0]["CurrentNext"].ToString());

                    if (DB.ExecuteQuery(updateSQL, null, Get_TrxName()) < 0)
                    {
                        next = -2;
                    }
                }
                else
                { // did not find Serial no .
                    if (isUseOrgLevel)
                    {   // create Serial no (CurrentNo = StartNo + IncrementNo) for this Organization and return first number (=StartNo)
                        next = startNo;

                        X_M_SerNoCtl_No seqno = new X_M_SerNoCtl_No(po.GetCtx(), 0, Get_TrxName());
                        seqno.SetM_SerNoCtl_ID(GetM_SerNoCtl_ID());
                        seqno.SetAD_Org_ID(docOrg_ID);
                        seqno.SetCurrentNext(startNo + incrementNo);
                        seqno.Save();
                    }
                    else    // standard
                    {
                        log.Warning("(Serial No)- no record found - " + GetName());
                        // tell the user instead of silently returning no serial number (control missing or inactive)
                        log.SaveError("", Msg.GetMsg(GetCtx(), "VAS_SerNoControlNotFound"));
                        next = -2;
                    }
                }
            }
            catch (Exception e)
            {
                log.Log(Level.SEVERE, "(Serial No)", e);
                next = -2;
            }

            //	Error
            if (next < 0)
                return null;

            //	create DocumentNo
            StringBuilder doc = new StringBuilder();
            if (prefix != null && prefix.Length > 0)
                doc.Append(prefix);

            doc.Append(next);
            if (suffix != null && suffix.Length > 0)
                doc.Append(suffix);
            String documentNo = doc.ToString();
            return documentNo;
        }
    }
}
