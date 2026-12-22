using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using VAdvantage.Classes;
using ViennaAdvantage.Process;
using System.Windows.Forms;
//using ViennaAdvantage.Model;
using VAdvantage.DataBase;
using VAdvantage.SqlExec;
using VAdvantage.Utility;
using System.Data;
using VAdvantage.Logging;
using VAdvantage.ProcessEngine;
using ModelLibrary.Classes;

namespace ViennaAdvantageServer.Process
{
    /// <summary>
    /// Generate Customer button of the Prospect window (C_BPartner.GenerateAccount): marks the prospect as a customer.
    /// 22-Dec-2026: result messages. Success names the prospect (VAS_ProspectConverted, before: AccountGenerated).
    /// When no record was updated, or the update failed, the process ends as an error with VAS_ProspectNotConverted
    /// (before: "Customer Created Successfully" when no record was updated; AccountNotGenerated, shown as a normal
    /// result, when the update failed).
    /// </summary>
    public class GenerateAccount : SvrProcess
    {
        private int C_Bpartner_ID = 0;

        protected override void Prepare()
        {
            C_Bpartner_ID = GetRecord_ID();
        } //prepare

        protected override String DoIt()
        {
            int value = 0, bpAgent_ID = 0;
            // VAdvantage.Model.MBPartner bp = new VAdvantage.Model.MBPartner(GetCtx(), C_Bpartner_ID, Get_TrxName());
            //BPartner.SetC_Greeting_ID(
            if (Env.IsModuleInstalled("VA114_"))
            {
                bpAgent_ID = Util.GetValueOfInt(DB.ExecuteScalar(@"SELECT C_BPartner_ID FROM AD_User WHERE AD_User_ID = (SELECT SalesRep_ID FROM 
                    C_BPartner WHERE C_BPartner_ID=" + C_Bpartner_ID + ")"));
            }

            string sqlbp = "UPDATE C_BPartner SET VAS_IsConverted='Y', IsCustomer='Y', IsProspect='N'" +
                    // VIS0060: Changes done to set BPartner Agent on Customer in Case Partner Management module is installed.
                    (Env.IsModuleInstalled("VA114_") && bpAgent_ID > 0 ? ", VA114_BPAgent_ID = " + bpAgent_ID : "") +
                    " WHERE C_BPartner_ID=" + C_Bpartner_ID;
            value = DB.ExecuteQuery(sqlbp, null, Get_TrxName());
            // 22-Dec-2026: 0 = no record updated, -1 = database error. Thrown, so it is shown as an error and rolled back
            if (value <= 0)
            {
                log.Severe("GenerateAccount: C_BPartner_ID=" + C_Bpartner_ID + " not converted, result " + value);
                throw new ArgumentException(GetText("VAS_ProspectNotConverted", "The prospect could not be converted into a customer."));
            }
            //VAI050-to create entry on AI Assistant window
            if (Env.IsModuleInstalled("VAI01_"))
            {
                VAS_CommonMethod.CreateAITabPanel(291, 291, C_Bpartner_ID, C_Bpartner_ID, "VAS_CustomerMaster", Get_TrxName(), GetCtx());
            }
            //bp.SetIsCustomer(true);
            //bp.SetIsProspect(false);

            string name = Util.GetValueOfString(DB.ExecuteScalar("SELECT Name FROM C_BPartner WHERE C_BPartner_ID=" + C_Bpartner_ID, null, Get_TrxName()));
            return GetText("VAS_ProspectConverted", "Prospect {0} is now a customer.").Replace("{0}", name);
        }

        /// <summary>
        /// AD_Message text, or the English text while the message is not in the dictionary
        /// </summary>
        /// <param name="key">AD_Message value</param>
        /// <param name="english">English text</param>
        /// <returns>Message text</returns>
        private string GetText(string key, string english)
        {
            string msg = Msg.GetMsg(GetCtx(), key);
            return (string.IsNullOrWhiteSpace(msg) || msg == key || msg == "[" + key + "]") ? english : msg;
        }
    }
}
