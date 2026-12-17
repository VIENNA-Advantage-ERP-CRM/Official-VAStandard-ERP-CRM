using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using VAdvantage.ProcessEngine;
using VAdvantage.Utility;
using VAdvantage.Logging;
//using ViennaAdvantage.Model;
using VAdvantage.DataBase;
using System.Data;
using VAdvantage.Model;

/* Process: Create Contract Schedule
 * Writer :Arpit Singh
 * Date   : 31/1/12
 *
 * 17-Dec-2026: messages
 *   - Success: VAS_ContractScheduleCreated with the number of lines and the first and last date (before:
 *     ContractScheduleDone "Invoices are scheduled successfully", also when no line was created).
 *   - Total Invoice 0: VAS_ContractScheduleNoLines; nothing is created and the contract stays unscheduled (as before).
 *   - No Bill Start Date: VAS_ContractScheduleNoBillStart (before: the .NET error "Nullable object must have a value").
 *     The End Date was read without being used, so an empty End Date no longer stops the process.
 *   - A line or the contract cannot be saved: VAS_ContractScheduleNotSaved with a readable cause (before: the raw
 *     error key, e.g. "VISDBERRORCOLUMN: ..."); the process transaction is rolled back.
 *   - The contract is saved once after all lines (before: after every line, and a failed save was ignored).
 */
namespace ViennaAdvantageServer.Process
{
    class ScheduleContract : SvrProcess
    {
        int contractID;
        protected override void Prepare()
        {
            contractID = GetRecord_ID();
        }

        protected override String DoIt()
        {
            VAdvantage.Model.X_C_Contract contract = new VAdvantage.Model.X_C_Contract(GetCtx(), contractID, Get_TrxName());
            // 17-Dec-2026: a missing Bill Start Date gets a message (before: "Nullable object must have a value");
            // the End Date is not used, so it is no longer read
            if (contract.GetBillStartDate() == null)
            {
                throw new ArgumentException(Text("VAS_ContractScheduleNoBillStart",
                    "Enter a Bill Start Date before scheduling the contract."));
            }
            DateTime start = (DateTime)contract.GetBillStartDate();
            DateTime firstDate = start;
            DateTime lastDate = start;
            int frequency = contract.GetC_Frequency_ID();

            string Sql = "SELECT NoofMonths FROM C_Frequency WHERE C_Frequency_ID=" + frequency;
            int months = Util.GetValueOfInt(DB.ExecuteScalar(Sql, null, Get_TrxName()));
            int count = Util.GetValueOfInt(contract.GetTotalInvoice());

            // 17-Dec-2026: nothing to schedule - say so instead of "scheduled successfully"
            if (count <= 0)
            {
                return Text("VAS_ContractScheduleNoLines", "No invoice schedule created: Total Invoice is 0.");
            }

            for (int i = 1; i <= count; i++)
            {

                VAdvantage.Model.X_C_ContractSchedule CSchedule = new VAdvantage.Model.X_C_ContractSchedule(GetCtx(), 0, Get_TrxName());
                //Neha ---Set Tenant, Organization On Invoice Schedule when we create Invoice Schedule from Schedule Contract button on header--12 Sep,2018
                CSchedule.SetAD_Client_ID(contract.GetAD_Client_ID());
                CSchedule.SetAD_Org_ID(contract.GetAD_Org_ID());
                //-----------------------End--------------------
                CSchedule.SetC_Contract_ID(contractID);
                CSchedule.SetC_BPartner_ID(contract.GetC_BPartner_ID());
                CSchedule.SetFROMDATE(start);
                CSchedule.SetProcessed(true);
                CSchedule.SetUnitsDelivered(contract.GetQtyEntered());
                CSchedule.SetFROMDATE(start);
                DateTime toDate = start.AddMonths(months);
                toDate = toDate.AddDays(-1);
                CSchedule.SetEndDate(toDate);
                lastDate = toDate;
                start = start.AddMonths(months);
                // if (i != count)
                // {

                // CSchedule.SetNoOfDays(days);
                // }
                // else
                // {
                //     CSchedule.SetEndDate(end);
                //     CSchedule.SetNoOfDays((end - start).Days+1);
                // }
                CSchedule.SetM_Product_ID(contract.GetM_Product_ID());
                // Added by Vivek on 21/11/2017 asigned by Pradeep
                CSchedule.SetM_AttributeSetInstance_ID(contract.GetM_AttributeSetInstance_ID());
                CSchedule.SetTotalAmt(contract.GetLineNetAmt()); 
                CSchedule.SetGrandTotal(contract.GetGrandTotal());
                CSchedule.SetTaxAmt(contract.GetTaxAmt());

                // if Surcharge Tax is selected on Tax, then set value in Surcharge Amount
                if (CSchedule.Get_ColumnIndex("SurchargeAmt") > 0)
                {
                    CSchedule.SetSurchargeAmt(contract.GetSurchargeAmt());
                }

                CSchedule.SetC_UOM_ID(contract.GetC_UOM_ID());
                CSchedule.SetPriceEntered(contract.GetPriceEntered());
                if (!CSchedule.Save())
                {
                    //Neha----If Invoice Shedule not saved then will show the exception---12 Sep,2018
                    // 17-Dec-2026: readable text instead of the raw error key; the process rolls back
                    throw new ArgumentException(NotSavedText());
                }
            }

            // 17-Dec-2026: the contract is marked scheduled once, after all lines (before: after every line, and a
            // failed save was ignored, so the button stayed and a second run doubled the schedule)
            contract.SetProcessed(true);
            contract.SetScheduleContract("Y");
            if (!contract.Save())
            {
                throw new ArgumentException(NotSavedText());
            }

            // 17-Dec-2026: what was created (before: "Invoices are scheduled successfully" in every case)
            return Text("VAS_ContractScheduleCreated", "Invoice schedule created: {0} lines from {1} to {2}.")
                .Replace("{0}", count.ToString())
                .Replace("{1}", firstDate.ToString("yyyy-MM-dd"))
                .Replace("{2}", lastDate.ToString("yyyy-MM-dd"));

        }

        /// <summary>
        /// 17-Dec-2026: AD_Message text, or the English text while the message is not in the dictionary
        /// </summary>
        /// <param name="key">AD_Message value</param>
        /// <param name="english">English text</param>
        /// <returns>Message text</returns>
        private string Text(string key, string english)
        {
            string msg = Msg.GetMsg(GetCtx(), key);
            return (string.IsNullOrWhiteSpace(msg) || msg == key || msg == "[" + key + "]") ? english : msg;
        }

        /// <summary>
        /// 17-Dec-2026: VAS_ContractScheduleNotSaved followed by the save error. A database error comes as
        /// "message key: column" (e.g. "VISDBERRORCOLUMN: C_CONTRACTSCHEDULE_ID"); the key is translated, and when it
        /// has no message only the column is kept, so no raw key reaches the user.
        /// </summary>
        /// <returns>Error text</returns>
        private string NotSavedText()
        {
            string text = Text("VAS_ContractScheduleNotSaved", "Cannot save the invoice schedule.");
            ValueNamePair pp = VLogger.RetrieveError();
            if (pp == null)
            {
                return text;
            }
            string detail = pp.GetName();
            if (string.IsNullOrWhiteSpace(detail))
            {
                detail = pp.GetValue();
            }
            if (string.IsNullOrWhiteSpace(detail))
            {
                return text;
            }
            detail = detail.Trim();
            int colon = detail.IndexOf(':');
            string key = colon > 0 ? detail.Substring(0, colon).Trim() : detail;
            string rest = colon > 0 ? detail.Substring(colon + 1).Trim() : string.Empty;
            if (IsMessageKey(key))
            {
                string translated = Msg.GetMsg(GetCtx(), key);
                bool found = !string.IsNullOrWhiteSpace(translated) && translated != key && translated != "[" + key + "]";
                detail = found ? (rest.Length > 0 ? translated + ": " + rest : translated) : rest;
            }
            return detail.Length > 0 ? text + " " + detail : text;
        }

        /// <summary>
        /// A message key is one word of letters, digits and underscores (an error sentence has spaces)
        /// </summary>
        private static bool IsMessageKey(string s)
        {
            if (string.IsNullOrEmpty(s))
            {
                return false;
            }
            foreach (char c in s)
            {
                if (!char.IsLetterOrDigit(c) && c != '_')
                {
                    return false;
                }
            }
            return true;
        }

        //protected override String DoIt()
        //{
        //    X_C_Contract contract = new X_C_Contract(GetCtx(), contractID, null);
        //    DateTime start = (DateTime)contract.GetStartDate();
        //    DateTime end = (DateTime)contract.GetEndDate();
        //    int frequency = contract.GetC_Frequency_ID();

        //    string Sql = "Select NoofDays from C_Frequency where C_Frequency_ID=" + frequency;
        //    int days = Util.GetValueOfInt(DB.ExecuteScalar(Sql, null, null));
       
        //    int count = Util.GetValueOfInt(contract.GetTotalInvoice());

        //    for (int i = 1; i <= count; i++)
        //    {

        //        X_C_ContractSchedule CSchedule = new X_C_ContractSchedule(GetCtx(), 0, null);
        //        CSchedule.SetC_Contract_ID(contractID);
        //        CSchedule.SetC_BPartner_ID(contract.GetC_BPartner_ID());

        //        CSchedule.SetFROMDATE(start);
        //        CSchedule.SetProcessed(true);

        //        CSchedule.SetUnitsDelivered(contract.GetQtyEntered());
        //        CSchedule.SetFROMDATE(start);
        //        CSchedule.SetEndDate(start.AddDays(days - 1));
        //        start = start.AddDays(days);
        //        // if (i != count)
        //        // {

        //        // CSchedule.SetNoOfDays(days);
        //        // }
        //        // else
        //        // {
        //        //     CSchedule.SetEndDate(end);
        //        // CSchedule.SetNoOfDays((end - start).Days+1);
        //        // }
        //        CSchedule.SetM_Product_ID(contract.GetM_Product_ID());
        //        CSchedule.SetTotalAmt(contract.GetLineNetAmt());
        //        CSchedule.SetGrandTotal(contract.GetGrandTotal());
        //        CSchedule.SetTaxAmt(contract.GetTaxAmt());
        //        CSchedule.SetC_UOM_ID(contract.GetC_UOM_ID());
        //        CSchedule.SetPriceEntered(contract.GetPriceEntered());
        //        if (CSchedule.Save())
        //        {
        //            contract.SetProcessed(true);
        //            contract.SetScheduleContract("Y");
        //            contract.Save();
        //        }

        //    }





        //    return Msg.GetMsg(GetCtx(), "ContractScheduledDone ");

        //}

    }
}
