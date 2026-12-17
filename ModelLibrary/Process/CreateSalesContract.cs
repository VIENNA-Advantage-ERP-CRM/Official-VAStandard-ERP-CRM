/// <summary>
/// Module Name : VAS (ModelLibrary)
/// Purpose     : Process behind the "Create Service Contract" button on the sales order. Creates one service contract
///               (C_Contract, Accounts Receivable, Drafted) for every active contract line of the completed order
///               (C_OrderLine.IsContract = 'Y', no contract yet), links it back to the line
///               (C_OrderLine.C_Contract_ID, CreateServiceContract = 'Y') and flags the order (CreateServiceContract).
///               Optimized 02-Dec-2026:
///               1. No IDataReader: the contract lines are read ONCE into a DataSet with bind parameters and each line
///                  object is built from its row (before: a reader, then every line re-read by id).
///               2. Price list values (tax included, standard precision) are read once per run, not once per line.
///               3. The tax (no surcharge tax) is MTax.CalculateTax on the line amount: rounded once to the currency
///                  precision and tax-included aware, as on the order line (before: a SELECT on C_Tax per line, tax
///                  per unit rounded to 2 decimals times the quantity, always calculated as exclusive).
///               4. The unchanged order line is no longer "saved" (PO.Save returns at once when nothing changed);
///                  the link is written with one UPDATE with bind parameters.
///               5. No "null" in front of the document numbers in the result message and no trailing comma.
///               6. The order flag (CreateServiceContract) is set with one UPDATE instead of a full order save; the
///                  order and the order lines get Updated / UpdatedBy stamped by these UPDATEs.
///               17-Dec-2026: result messages per case (one / several / no contract created) with the document numbers,
///               and a readable text when a contract cannot be saved (before: the raw error key, e.g.
///               "VISDBERRORCOLUMN: C_CONTRACT_ID"). Shared with Line Create Sale Contract (ServiceContractMessage).
/// Messages    : FirstCompleteOrder, VAS_ServiceContractCreated, VAS_ServiceContractsCreated,
///               VAS_ServiceContractNoneCreated, VAS_ServiceContractNotSaved (replace ServiceContractGenerationDone)
/// Chronological development:
///   Arpit Singh   31-Jan-2012 (original process)
///   VAI145        02-Dec-2026 DataReader and per-line queries removed, tax on the line amount, UPDATEs for the links
///   17-Dec-2026   result and save error messages (ServiceContractMessage)
/// </summary>
using System;
using System.Collections.Generic;
using System.Data;
using System.Data.SqlClient;
using VAdvantage.DataBase;
using VAdvantage.Logging;
using VAdvantage.Model;
using VAdvantage.ProcessEngine;
using VAdvantage.Utility;

namespace ViennaAdvantageServer.Process
{
    class CreateSalesContract : SvrProcess
    {
        #region Private Variables
        /// <summary>C_Order_ID the button was pressed on</summary>
        private int _orderID = 0;
        /// <summary>Price list of the order includes tax (read once per run)</summary>
        private bool _isTaxIncluded = false;
        /// <summary>Standard precision of the price list currency (read once per run)</summary>
        private int _stdPrecision = 0;
        #endregion

        /// <summary>
        /// Prepare - the order is the record the button was pressed on; the process has no parameters.
        /// </summary>
        protected override void Prepare()
        {
            _orderID = GetRecord_ID();
        }

        /// <summary>
        /// Create a service contract for every contract line of the completed order that has none yet.
        /// </summary>
        /// <returns>Message with the document numbers of the created contracts</returns>
        protected override String DoIt()
        {
            try
            {
                X_C_Order order = new X_C_Order(GetCtx(), _orderID, Get_TrxName());
                if (order.GetDocStatus() != "CO")
                {
                    return Msg.GetMsg(GetCtx(), "FirstCompleteOrder");
                }

                // VAI145: price list values once per run (before: read again for every line). They belong to the
                // price list, so every version row gave the same values; the check on a version is kept so a price
                // list without any version behaves as before (no row -> not tax included, precision 0).
                LoadPriceListValues(order.GetM_PriceList_ID());

                // VAI145: all contract lines in one query (no DataReader). COALESCE(C_Contract_ID, 0) = 0 is the
                // "no contract yet" check that was done per line, moved into the query so no line is loaded only to
                // be skipped.
                string sql = @"SELECT * FROM C_OrderLine
                                WHERE C_Order_ID = @orderId
                                  AND CreateServiceContract = 'N'
                                  AND IsContract = 'Y'
                                  AND IsActive = 'Y'
                                  AND COALESCE(C_Contract_ID, 0) = 0
                                ORDER BY Line, C_OrderLine_ID";
                DataSet ds = DB.ExecuteDataset(sql, new SqlParameter[] { new SqlParameter("@orderId", _orderID) }, Get_TrxName());

                List<string> documentNos = new List<string>();
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow row in ds.Tables[0].Rows)
                    {
                        X_C_OrderLine line = new X_C_OrderLine(GetCtx(), row, Get_TrxName());
                        X_C_Contract contract = CreateContract(order, line);
                        documentNos.Add(contract.GetDocumentNo());
                    }
                }

                // VAI145: the order flag with one UPDATE (before: order.Save() for one flag - a full PO save with its
                // change log), stamping Updated / UpdatedBy. As before, the flag is best effort: a failure does not
                // undo the contracts.
                DB.ExecuteQuery("UPDATE C_Order SET CreateServiceContract = 'Y', Updated = " + UpdatedNow() + ", UpdatedBy = @userId WHERE C_Order_ID = @orderId",
                    new SqlParameter[] {
                        new SqlParameter("@userId", GetCtx().GetAD_User_ID()),
                        new SqlParameter("@orderId", _orderID) }, Get_TrxName());

                // One / several / no contract created, with the document numbers (before: "created successfully"
                // also when nothing was created, numbers appended without a separator)
                return ServiceContractMessage.Result(GetCtx(), documentNos, "VAS_ServiceContractNoneCreated",
                    "No service contract created: every contract line of this order already has one.");
            }
            catch (Exception ex)
            {
                // as before: the error text is returned as the process message
                log.Log(Level.SEVERE, "CreateSalesContract " + _orderID, ex);
                return Msg.GetMsg(GetCtx(), ex.Message);
            }
        }

        /// <summary>
        /// VAI145: the "now" for Updated in a direct UPDATE, written exactly as PO.Save writes it -
        /// GlobalVariable.TO_DATE(DateTime.Now, false) turns the time into UTC and into the date literal of the
        /// database in use (Oracle / PostgreSQL). SysDate would store the database server's local time instead.
        /// </summary>
        /// <returns>SQL date-time literal of the current time in UTC</returns>
        private static string UpdatedNow()
        {
            return GlobalVariable.TO_DATE(DateTime.Now, false);
        }

        /// <summary>
        /// Tax included and standard precision of the order's price list (M_PriceList, its currency and its
        /// versions; the values do not depend on the version).
        /// </summary>
        /// <param name="priceListId">M_PriceList_ID of the order</param>
        private void LoadPriceListValues(int priceListId)
        {
            string sql = @"SELECT pl.IsTaxIncluded, c.StdPrecision
                             FROM M_PriceList pl
                            INNER JOIN C_Currency c ON (c.C_Currency_ID = pl.C_Currency_ID)
                            WHERE pl.M_PriceList_ID = @priceListId
                              AND EXISTS (SELECT 1 FROM M_PriceList_Version plv WHERE plv.M_PriceList_ID = pl.M_PriceList_ID)";
            DataSet ds = DB.ExecuteDataset(sql, new SqlParameter[] { new SqlParameter("@priceListId", priceListId) }, Get_TrxName());
            if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0) return;
            DataRow r = ds.Tables[0].Rows[0];
            _isTaxIncluded = "Y".Equals(Util.GetValueOfString(r["IsTaxIncluded"]));
            _stdPrecision = Util.GetValueOfInt(r["StdPrecision"]);
        }

        /// <summary>
        /// Create and save the service contract of one order line and link it to the line.
        /// </summary>
        /// <param name="order">Sales order</param>
        /// <param name="line">Contract line</param>
        /// <returns>Saved contract</returns>
        private X_C_Contract CreateContract(X_C_Order order, X_C_OrderLine line)
        {
            X_C_Contract contract = new X_C_Contract(GetCtx(), 0, Get_TrxName());
            contract.SetAD_Client_ID(order.GetAD_Client_ID());
            contract.SetAD_Org_ID(order.GetAD_Org_ID());
            contract.SetContractType(X_C_Contract.CONTRACTTYPE_AccountsReceivable);
            contract.SetDescription(order.GetDescription());
            contract.SetC_Order_ID(order.GetC_Order_ID());
            contract.SetC_OrderLine_ID(line.GetC_OrderLine_ID());
            contract.SetStartDate(line.GetStartDate());
            contract.SetBillStartDate(line.GetStartDate());
            contract.SetEndDate(line.GetEndDate());

            contract.SetC_BPartner_ID(order.GetC_BPartner_ID());
            contract.SetBill_Location_ID(order.GetBill_Location_ID());
            if (contract.Get_ColumnIndex("Bill_BPartner_ID") >= 0)
            {
                contract.SetBill_BPartner_ID(order.GetBill_BPartner_ID());
            }
            contract.SetBill_User_ID(order.GetBill_User_ID());
            contract.SetSalesRep_ID(order.GetSalesRep_ID());

            contract.SetC_Currency_ID(line.GetC_Currency_ID());
            contract.SetC_ConversionType_ID(order.GetC_ConversionType_ID());
            contract.SetC_PaymentTerm_ID(order.GetC_PaymentTerm_ID());
            contract.SetM_PriceList_ID(order.GetM_PriceList_ID());
            contract.SetC_Frequency_ID(line.GetC_Frequency_ID());
            if (contract.Get_ColumnIndex("VA009_PaymentMethod_ID") >= 0)
            {
                contract.Set_Value("VA009_PaymentMethod_ID", order.GetVA009_PaymentMethod_ID());
            }

            contract.SetPriceList(line.GetPriceList());
            contract.SetPriceActual(line.GetPriceActual());
            contract.SetPriceEntered(line.GetPriceEntered());
            contract.SetQtyEntered(line.GetQtyPerCycle());
            contract.SetDiscount(line.GetDiscount());

            // invoice count = number of cycles
            contract.SetTotalInvoice(line.GetNoofCycle());
            contract.SetC_Project_ID(order.GetC_Project_ID());
            contract.SetC_UOM_ID(line.GetC_UOM_ID());
            contract.SetM_Product_ID(line.GetM_Product_ID());
            contract.SetM_AttributeSetInstance_ID(line.GetM_AttributeSetInstance_ID());
            contract.SetC_Tax_ID(line.GetC_Tax_ID());
            contract.SetC_Campaign_ID(order.GetC_Campaign_ID());

            contract.SetLineNetAmt(Decimal.Multiply(line.GetQtyPerCycle(), line.GetPriceActual()));

            // if Surcharge Tax is selected on Tax, then set value in Surcharge Amount
            MTax tax = MTax.Get(GetCtx(), line.GetC_Tax_ID());
            bool hasSurchargeCol = contract.Get_ColumnIndex("SurchargeAmt") > 0;
            if (hasSurchargeCol && tax != null && tax.GetSurcharge_Tax_ID() > 0)
            {
                Decimal surchargeAmt = Env.ZERO;
                // Calculate Surcharge Amount
                Decimal totalRate = tax.CalculateSurcharge(contract.GetLineNetAmt(), _isTaxIncluded, _stdPrecision, out surchargeAmt);
                contract.SetTaxAmt(totalRate);
                contract.SetSurchargeAmt(surchargeAmt);
            }
            else
            {
                // VAI145: tax on the LINE amount, rounded once to the currency precision, and inside the amount when
                // the price list includes tax - MTax.CalculateTax, as the order line calculates it. Before, the tax
                // was rounded PER UNIT to 2 decimals and multiplied by the quantity (the rounding error grew with the
                // quantity: 0.333 x 1000 at 19% gave 60.00 instead of 63.27), and always calculated as exclusive, so
                // on a tax-included price list the tax was too high.
                contract.SetTaxAmt(tax != null ? tax.CalculateTax(contract.GetLineNetAmt(), _isTaxIncluded, _stdPrecision) : Env.ZERO);
            }

            // Set Grand Total Amount
            if (_isTaxIncluded)
                contract.SetGrandTotal(contract.GetLineNetAmt());
            else if (hasSurchargeCol)
                contract.SetGrandTotal(Decimal.Add(Decimal.Add(contract.GetLineNetAmt(), contract.GetTaxAmt()), contract.GetSurchargeAmt()));
            else
                contract.SetGrandTotal(Decimal.Add(contract.GetLineNetAmt(), contract.GetTaxAmt()));

            contract.SetDocStatus(X_C_Contract.DOCSTATUS_Drafted);
            contract.SetRenewContract("N");
            if (!contract.Save())
            {
                // readable text instead of the raw error key (e.g. "VISDBERRORCOLUMN: C_CONTRACT_ID")
                throw new ArgumentException(ServiceContractMessage.NotSaved(GetCtx()));
            }

            // Set CreateServiceContract, Contract on the Order Line (same UPDATE as before, values bound here).
            // VAI145: the unchanged line is not "saved" first - PO.Save returns at once when nothing changed - and
            // Updated / UpdatedBy are stamped (before they were left unchanged).
            DB.ExecuteQuery(@"UPDATE C_OrderLine SET C_Contract_ID = @contractId, CreateServiceContract = 'Y',
                                Updated = " + UpdatedNow() + ", UpdatedBy = @userId WHERE C_OrderLine_ID = @lineId",
                new SqlParameter[] {
                    new SqlParameter("@contractId", contract.GetC_Contract_ID()),
                    new SqlParameter("@userId", GetCtx().GetAD_User_ID()),
                    new SqlParameter("@lineId", line.GetC_OrderLine_ID()) }, Get_TrxName());
            return contract;
        }
    }

    /// <summary>
    /// Messages of Create Service Contract (sales order) and Line Create Sale Contract (order line), 17-Dec-2026.
    /// Each text comes from AD_Message; the English text given here is used while the message is not in the dictionary.
    /// </summary>
    internal static class ServiceContractMessage
    {
        /// <summary>
        /// Result message: one contract - VAS_ServiceContractCreated ({0} = document no); several -
        /// VAS_ServiceContractsCreated ({0} = count, {1} = document nos); none - the given "none" message.
        /// </summary>
        /// <param name="ctx">Context</param>
        /// <param name="documentNos">Document numbers of the created contracts</param>
        /// <param name="noneKey">AD_Message when no contract was created</param>
        /// <param name="noneText">English text of that message</param>
        /// <returns>Process message</returns>
        internal static string Result(Ctx ctx, List<string> documentNos, string noneKey, string noneText)
        {
            if (documentNos == null || documentNos.Count == 0)
            {
                return Get(ctx, noneKey, noneText);
            }
            if (documentNos.Count == 1)
            {
                return Get(ctx, "VAS_ServiceContractCreated", "Service contract {0} created.").Replace("{0}", documentNos[0]);
            }
            return Get(ctx, "VAS_ServiceContractsCreated", "{0} service contracts created: {1}.")
                .Replace("{0}", documentNos.Count.ToString()).Replace("{1}", string.Join(", ", documentNos));
        }

        /// <summary>
        /// Text when a contract cannot be saved: VAS_ServiceContractNotSaved, followed by the save error. A database
        /// error comes as "message key: column" (e.g. "VISDBERRORCOLUMN: C_CONTRACT_ID"); its key is translated, and
        /// when the key has no message only the column is kept, so no raw key reaches the user.
        /// </summary>
        /// <param name="ctx">Context</param>
        /// <returns>Error text</returns>
        internal static string NotSaved(Ctx ctx)
        {
            string text = Get(ctx, "VAS_ServiceContractNotSaved", "Cannot save Service Contract.");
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
                string translated = Msg.GetMsg(ctx, key);
                bool found = !string.IsNullOrWhiteSpace(translated) && translated != key && translated != "[" + key + "]";
                detail = found ? (rest.Length > 0 ? translated + ": " + rest : translated) : rest;
            }
            return detail.Length > 0 ? text + " " + detail : text;
        }

        /// <summary>
        /// AD_Message text, or the English text while the message is not in the dictionary
        /// </summary>
        private static string Get(Ctx ctx, string key, string english)
        {
            string msg = Msg.GetMsg(ctx, key);
            return (string.IsNullOrWhiteSpace(msg) || msg == key || msg == "[" + key + "]") ? english : msg;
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
    }
}
