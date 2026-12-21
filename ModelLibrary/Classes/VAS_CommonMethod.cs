/********************************************************
 * Module Name    : VAS
 * Purpose        : To use for common methods
 * Class Used     : VAS_CommonMethod
 * Chronological Development
 * VAI050    24-03-2025
 * VAI052    14-12-2026  Copied history (mails, appointments, notes, calls) keeps the original times
 ******************************************************/
using CoreLibrary.Classes;
using System;
using System.Collections.Generic;
using System.Data;
using System.Data.SqlClient;
using System.Globalization;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using VAdvantage.Common;
using VAdvantage.DataBase;
using VAdvantage.Logging;
using VAdvantage.Model;
using VAdvantage.ProcessEngine;
using VAdvantage.Utility;
using ViennaAdvantage.Model;
using ViennaAdvantageWeb.Areas.VIS.Models;
using static VAModelAD.AIHelper.AIPayload;

namespace ModelLibrary.Classes
{

    public class VAS_CommonMethod
    {
        private static VLogger log = VLogger.GetVLogger("VAS_CommonMethod");
        private static CCache<int, List<string>> s_cache_AmtDim = new CCache<int, List<string>>("AmtDim", 40);

        /// <summary>
        /// Gives a copied record the same date-times as the original, including Created.
        /// A date-time read from the database holds UTC with no kind set. Saving treats such a value as
        /// server local time and converts it again, which moves the copy by the server's UTC offset.
        /// Marking it as UTC saves it unchanged.
        /// Chronological development:
        ///   VAI052      2026-12-14  Created.
        /// </summary>
        /// <param name="from">original record</param>
        /// <param name="to">copy, after CopyTo and before Save</param>
        private static void KeepStoredTimes(PO from, PO to)
        {
            for (int i = 0; i < from.Get_ColumnCount(); i++)
            {
                string column = from.Get_ColumnName(i);
                object value = from.Get_Value(i);
                // Updated belongs to the copy itself
                if (!(value is DateTime) || column == "Updated" || to.Get_ColumnIndex(column) < 0)
                    continue;

                DateTime time = (DateTime)value;
                if (time.Kind == DateTimeKind.Unspecified)
                    time = DateTime.SpecifyKind(time, DateTimeKind.Utc);
                to.Set_ValueNoCheck(column, time);
            }
        }

        /// <summary>
        /// VAI050-This method used to copy history record data
        /// </summary>
        /// <param name="FromTableID"></param>
        /// <param name="ToTableID"></param>
        /// <param name="ToRecordID"></param>
        /// <param name="FromRecordID"></param>
        /// <param name="trx"></param>
        /// <param name="ctx"></param>
        public static void CopyHistorRecordData(int FromTableID, int ToTableID, int ToRecordID, int FromRecordID, Trx trx, Ctx ctx, string windowName)
        {
            if (Env.IsModuleInstalled("VAI01_"))
            {
                if (string.IsNullOrEmpty(windowName))
                {
                    windowName = "Opportunity";
                }
                if (ToTableID == 291)
                {
                    windowName = "Prospects";
                }
                CreateAITabPanel(FromTableID, ToTableID, ToRecordID, FromRecordID, windowName, trx, ctx);
            }
            if (FromTableID > 0)
            {
                Thread thread = new Thread(new ThreadStart(() =>
                {
                    //VAI052-An unhandled exception on a background thread would stop the whole web application
                    try
                    {
                        // copy attachment data
                        CopyAttachments(FromRecordID, FromTableID, ToRecordID, ToTableID, ctx, trx);
                        // copy dms document
                        CopyDmsDocument(FromTableID, ToTableID, ToRecordID, FromRecordID, ctx, trx);
                    }
                    catch (Exception ex)
                    {
                        log.Severe(Msg.GetMsg(ctx, "VAS_CopyBackgroundFailed") + ": " + ex.Message);
                    }
                }));

                thread.IsBackground = true;
                thread.Start();



                // Copy Mail Attachments
                int[] mailAttachmentIDs = MMailAttachment1.GetAllIDs("MailAttachment1",
                    "AD_Table_ID=" + FromTableID + " AND Record_ID=" + FromRecordID, trx);
                if (mailAttachmentIDs.Length > 0)
                {
                    MMailAttachment1 newAttachment = null;
                    MMailAttachment1 oldAttachment = null;
                    for (int i = 0; i < mailAttachmentIDs.Length; i++)
                    {
                        oldAttachment = new MMailAttachment1(ctx, mailAttachmentIDs[i], trx);
                        newAttachment = new MMailAttachment1(ctx, 0, trx);
                        oldAttachment.CopyTo(newAttachment);
                        // CopyTo sets tenant and organization to * (0); the copy keeps those of the original
                        newAttachment.SetClientOrg(oldAttachment);
                        KeepStoredTimes(oldAttachment, newAttachment);
                        if (ToRecordID != 0)
                            newAttachment.SetRecord_ID(ToRecordID);
                        if (ToTableID > 0)
                            newAttachment.SetAD_Table_ID(ToTableID);
                        if (!newAttachment.Save())
                            log.SaveError("", Msg.GetMsg(ctx, "VAS_CopyEmailFailed"));
                    }
                }

                // Copy History Records

                int[] historyRecordIDs = MAppointmentsInfo.GetAllIDs("AppointmentsInfo",
                    "AD_Table_ID=" + FromTableID + " AND Record_ID=" + FromRecordID, trx);
                if (historyRecordIDs.Length > 0)
                {
                    MAppointmentsInfo newAppointment = null;
                    MAppointmentsInfo oldAppointment = null;
                    // Window of the target screen, for the AD_Window_ID of the copied tasks (looked up once)
                    int toWindowID = -1;
                    for (int i = 0; i < historyRecordIDs.Length; i++)
                    {
                        oldAppointment = new MAppointmentsInfo(ctx, historyRecordIDs[i], trx);
                        newAppointment = new MAppointmentsInfo(ctx, 0, trx);
                        oldAppointment.CopyTo(newAppointment);
                        // CopyTo sets tenant and organization to * (0); the copy keeps those of the original
                        newAppointment.SetClientOrg(oldAppointment);
                        KeepStoredTimes(oldAppointment, newAppointment);

                        if (ToRecordID != 0)
                            newAppointment.SetRecord_ID(ToRecordID);
                        if (ToTableID > 0)
                            newAppointment.SetAD_Table_ID(ToTableID);

                        // CopyTo keeps the window of the source screen (e.g. Lead); the copied task belongs
                        // to the target screen, so its window is saved instead (empty if none is found)
                        if (ToTableID > 0 && newAppointment.Get_ColumnIndex("AD_Window_ID") >= 0)
                        {
                            if (toWindowID < 0)
                                toWindowID = GetTargetWindowID(ToTableID, trx);
                            if (toWindowID > 0)
                                newAppointment.Set_Value("AD_Window_ID", toWindowID);
                            else
                                newAppointment.Set_Value("AD_Window_ID", null);
                        }

                        if (!newAppointment.Save())
                            log.SaveError("", Msg.GetMsg(ctx, "VAS_CopyHistoryFailed"));

                        //To copy Appointment transcript
                        int[] AppointmentTranscriptIDs = MAppointmentsInfo.GetAllIDs("AppointmentTranscript", "AppointmentsInfo_ID = " + historyRecordIDs[i], trx);
                        if (AppointmentTranscriptIDs.Length > 0)
                        {

                            MTable tbl = new MTable(ctx, MTable.Get_Table_ID("AppointmentTranscript"), trx);
                            for (int j = 0; j < AppointmentTranscriptIDs.Length; j++)
                            {
                                PO fromTranscript = tbl.GetPO(ctx, AppointmentTranscriptIDs[j], trx);
                                PO toTranscript = tbl.GetPO(ctx, 0, trx);
                                fromTranscript.CopyTo(toTranscript);
                                toTranscript.SetClientOrg(fromTranscript);
                                KeepStoredTimes(fromTranscript, toTranscript);
                                toTranscript.Set_ValueNoCheck("AppointmentsInfo_ID", newAppointment.GetAppointmentsInfo_ID());
                                if (!toTranscript.Save())
                                {
                                    log.SaveError("", Msg.GetMsg(ctx, "VAS_CopyTranscriptFailed"));
                                }
                                else
                                {
                                    int AD_Table_ID = Util.GetValueOfInt(toTranscript.Get_Table_ID());
                                    string threadID = Common.GetThreadID(AD_Table_ID, toTranscript.Get_ID());
                                    if (!string.IsNullOrEmpty(threadID))
                                    {
                                        if (!ExecuteThreadAction(actionType: ActionType.Update, tableID: AD_Table_ID, recordID: toTranscript.Get_ID(),
                                            attachmentID: toTranscript.Get_ID(), userID: ctx.GetAD_User_ID(), ctx: ctx, threadID: threadID, attachmentType: "A"))
                                        {
                                            log.SaveError("", Msg.GetMsg(ctx, "VAS_CopyTranscriptThreadFailed") + ": " + toTranscript.Get_ID());
                                        }

                                    }

                                }
                            }
                        }
                    }
                }

                // Copy Chat Data
                int[] chatIDs = MChat.GetAllIDs("CM_Chat",
                    "AD_Table_ID=" + FromTableID + " AND Record_ID=" + FromRecordID, trx);
                if (chatIDs.Length > 0)
                {
                    MChatEntry newChatEntry = null;
                    MChatEntry oldChatEntry = null;
                    MChat oldChat = new MChat(ctx, chatIDs[0], trx);
                    MChat newChat = new MChat(ctx, 0, trx);
                    oldChat.CopyTo(newChat);
                    // CopyTo sets tenant and organization to * (0); the copy keeps those of the original
                    newChat.SetClientOrg(oldChat);
                    KeepStoredTimes(oldChat, newChat);
                    if (ToRecordID != 0)
                        newChat.SetRecord_ID(ToRecordID);
                    if (ToTableID > 0)
                        newChat.SetAD_Table_ID(ToTableID);

                    if (newChat.Save())
                    {
                        string sql = "SELECT CM_ChatEntry_ID FROM CM_ChatEntry WHERE IsActive='Y' AND CM_Chat_ID=" + chatIDs[0];
                        DataSet ds = DB.ExecuteDataset(sql, null, trx);

                        if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                        {
                            for (int i = 0; i < ds.Tables[0].Rows.Count; i++)
                            {
                                int chatEntryID = Util.GetValueOfInt(ds.Tables[0].Rows[i]["CM_ChatEntry_ID"]);
                                oldChatEntry = new MChatEntry(ctx, chatEntryID, trx);
                                newChatEntry = new MChatEntry(ctx, 0, trx);
                                oldChatEntry.CopyTo(newChatEntry);
                                newChatEntry.SetClientOrg(oldChatEntry);
                                newChatEntry.SetCM_Chat_ID(newChat.GetCM_Chat_ID());
                                newChatEntry.SetCharacterData(oldChatEntry.GetCharacterData());
                                KeepStoredTimes(oldChatEntry, newChatEntry);

                                if (!newChatEntry.Save())
                                {
                                    log.Severe("VIS_ErrorCopyChatData");
                                }
                            }
                        }
                    }
                    else
                    {
                        log.Severe("VIS_ErrorCopyChatData");
                    }
                }
                //copy call data
                if (Env.IsModuleInstalled("VA048_"))
                {
                    string query = @"SELECT cd.VA048_CALLDETAILS_ID FROM VA048_CALLDETAILS cd
                                     WHERE cd.VA048_TO IS NOT NULL AND cd.ISACTIVE = 'Y'
                                     AND cd.AD_TABLE_ID = " + FromTableID + "   AND cd.RECORD_ID = " + FromRecordID;
                    DataSet dsChat = DB.ExecuteDataset(query);
                    if (dsChat != null && dsChat.Tables.Count > 0 && dsChat.Tables[0].Rows.Count > 0)
                    {
                        MTable tbl = new MTable(ctx, MTable.Get_Table_ID("VA048_CallDetails"), trx);

                        for (int i = 0; i < dsChat.Tables[0].Rows.Count; i++)
                        {
                            PO FromRecord = tbl.GetPO(ctx, Util.GetValueOfInt(dsChat.Tables[0].Rows[i]["VA048_CallDetails_ID"]), trx);
                            PO ToRecord = tbl.GetPO(ctx, 0, trx);
                            FromRecord.CopyTo(ToRecord);
                            // CopyTo sets tenant and organization to * (0); the copy keeps those of the original
                            ToRecord.SetClientOrg(FromRecord);
                            KeepStoredTimes(FromRecord, ToRecord);
                            if (ToRecordID != 0)
                                ToRecord.Set_Value("Record_ID", ToRecordID);
                            if (ToTableID > 0)
                                ToRecord.Set_Value("AD_Table_ID", ToTableID);
                            if (!ToRecord.Save())
                            {
                                log.Severe("VIS_ErrorCopyCallData");
                            }
                        }
                    }
                }
            }
        }

        /// <summary>
        /// VAI050-This method used to copy history record data
        /// </summary>
        /// <param name="FromTableID"></param>
        /// <param name="ToTableID"></param>
        /// <param name="ToRecordID"></param>
        /// <param name="FromRecordID"></param>
        /// <param name="trx"></param>
        /// <param name="ctx"></param>
        public static void CopyHistorRecordData(int FromTableID, int ToTableID, int ToRecordID, int FromRecordID, Trx trx, Ctx ctx)
        {
            CopyHistorRecordData(FromTableID, ToTableID, ToRecordID, FromRecordID, trx, ctx, "");
        }

        /// <summary>
        /// Window of the screen the history is copied to: the CRM window (Prospects, Opportunity) whose
        /// header tab is on the target table, otherwise the table's default window.
        /// </summary>
        /// <param name="ToTableID">target table</param>
        /// <param name="trx">transaction</param>
        /// <returns>AD_Window_ID, 0 if none is found</returns>
        private static int GetTargetWindowID(int ToTableID, Trx trx)
        {
            int windowID = Util.GetValueOfInt(DB.ExecuteScalar(@"SELECT MIN(w.AD_Window_ID)
                FROM AD_Window w
                INNER JOIN AD_Tab t ON (w.AD_Window_ID = t.AD_Window_ID)
                WHERE w.Name IN ('VAS_Prospects', 'VAS_Opportunity', 'VAS_OpportunityNew') AND w.IsActive = 'Y'
                AND t.AD_Column_ID IS NULL AND t.AD_Table_ID = " + ToTableID, null, trx));
            if (windowID <= 0)
            {
                windowID = Util.GetValueOfInt(DB.ExecuteScalar("SELECT AD_Window_ID FROM AD_Table WHERE AD_Table_ID = " + ToTableID, null, trx));
            }
            return windowID;
        }

        #region Reversal Document creation for Amount Dimension Control

        /// <summary>
        /// This function is used to get the Amount Dimension columns from the specified tables
        /// </summary>
        /// <param name="AD_Table_ID">table ID</param>
        /// <returns>List of Column Names</returns>
        /// <author>VIS_045, 17-July-2025</author>
        public static List<string> GetAmountDimensionColumns(int AD_Table_ID)
        {
            List<string> lstAmtDimCols = new List<string>();
            if (!s_cache_AmtDim.TryGetValue(AD_Table_ID, out lstAmtDimCols) || lstAmtDimCols.Count == 0)
            {
                if (lstAmtDimCols == null)
                {
                    lstAmtDimCols = new List<string>();
                }
                string sql = $@"SELECT ColumnName, AD_Column_ID FROM AD_Column WHERE AD_Table_ID = {AD_Table_ID} AND IsActive = 'Y' AND AD_Reference_ID = 47 ";
                DataSet ds = DB.ExecuteDataset(sql, null, null);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    for (int i = 0; i < ds.Tables[0].Rows.Count; i++)
                    {
                        lstAmtDimCols.Add(Util.GetValueOfString(ds.Tables[0].Rows[i]["ColumnName"]));
                    }
                    s_cache_AmtDim.Add(AD_Table_ID, lstAmtDimCols);
                }
            }
            return lstAmtDimCols;
        }

        /// <summary>
        /// This function is used to create Amount Dimension Copy record during Reversal
        /// </summary>
        /// <param name="from">From Object</param>
        /// <param name="To">To Object</param>
        /// <param name="AD_Table_ID">Table ID</param>
        /// <returns>Amount Dimesnion ID (when created Successfully)</returns>
        /// <author>VIS_045, 18-July-2025</author>
        public static string SetAmountDimControlValue(PO from, PO To, int AD_Table_ID)
        {
            string errormessage = string.Empty;
            try
            {
                // Get Column Name of Amount Dimension reference 
                List<string> lstAmtDimCol = VAS_CommonMethod.GetAmountDimensionColumns(AD_Table_ID);
                if (lstAmtDimCol != null && lstAmtDimCol.Count > 0)
                {
                    int C_DimAmt_ID = 0;
                    foreach (string columnName in lstAmtDimCol)
                    {
                        // Check Amount Dimension reference is linked or not
                        C_DimAmt_ID = from.Get_ValueAsInt(columnName);
                        if (C_DimAmt_ID > 0)
                        {
                            // Create reversal document of Amount Dimension Control Reference
                            C_DimAmt_ID = VAS_CommonMethod.CreateAmountDimensionEntry(from.GetCtx(), C_DimAmt_ID, To.Get_Trx(), out errormessage);
                            if (!string.IsNullOrEmpty(errormessage))
                            {
                                return errormessage;
                            }

                            // Set Value on reversal/copied document
                            To.Set_Value(columnName, C_DimAmt_ID);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                log.Log(Level.SEVERE, "Amount Dimesnion Control value not saved - " + ex.Message.ToString());
            }
            return errormessage;
        }

        /// <summary>
        /// This function is used to create counter entry for Reversal / Copieed Document of Amount Dimesnion Control
        /// </summary>
        /// <param name="ctx">Context</param>
        /// <param name="C_DimAmt_ID">Original Amount Dimension Control Reference ID</param>
        /// <param name="trxName">TrxName</param>
        /// <param name="errorMessage"> OUT Error Message</param>
        /// <returns>Reversal / Copied Amount Dimension Control Reference ID</returns>
        /// <author>VIS_045, 18-July-2025</author>
        public static int CreateAmountDimensionEntry(Ctx ctx, int C_DimAmt_ID, Trx trxName, out string errorMessage)
        {
            int reversalDimAmt_ID = 0;
            errorMessage = string.Empty;

            // Get Detail of Original Amount Dimension Control reference for copying
            DataSet dsData = GetDimAmtRecord(C_DimAmt_ID);

            if (dsData != null && dsData.Tables.Count == 3)
            {
                // CReate object of Amt Dimension Header
                PO _amtDim = MTable.GetPO(ctx, "C_DimAmt", 0, trxName);

                // Get All Columns
                MColumn[] DimAmtCols = MTable.Get(ctx, "C_DimAmt").GetColumns(false);

                foreach (DataColumn colName in dsData.Tables[0].Columns)
                {
                    // Get Column
                    MColumn columnName = DimAmtCols.FirstOrDefault(col => col.GetColumnName().Equals(colName.ColumnName, StringComparison.OrdinalIgnoreCase));

                    if (columnName != null)
                    {
                        // Set Values
                        if (columnName.GetColumnName().ToLower().Equals("amount"))
                        {
                            _amtDim.Set_ValueNoCheck(columnName.GetColumnName(), decimal.Negate(Util.GetValueOfDecimal(dsData.Tables[0].Rows[0][colName.ColumnName])));
                        }
                        else
                        {
                            _amtDim.Set_ValueNoCheck(columnName.GetColumnName(), dsData.Tables[0].Rows[0][colName.ColumnName]);
                        }
                    }
                }
                _amtDim.Set_ValueNoCheck("C_DimAmt_ID", 0);
                if (!_amtDim.Save())
                {
                    ValueNamePair vp = VLogger.RetrieveError();
                    if (vp != null)
                    {
                        string val = vp.GetName();
                        if (String.IsNullOrEmpty(val))
                        {
                            val = vp.GetValue();
                        }
                        errorMessage = val;
                    }
                    if (string.IsNullOrEmpty(errorMessage))
                    {
                        errorMessage = Msg.GetMsg(ctx, "VAS_AmtDimNotCreated");
                    }
                    return 0;
                }
                else
                {
                    // copied Header Amount Dimension ID
                    reversalDimAmt_ID = _amtDim.Get_ValueAsInt("C_DimAmt_ID");

                    int reversalDimTypeID = 0;
                    int reversalDimLineID = 0;

                    // Iteration on Amount DImension Type Records
                    for (int dimType = 0; dimType < dsData.Tables[1].Rows.Count; dimType++)
                    {
                        // Create Amount Dimession type
                        reversalDimTypeID = CreateAmtDimtypeRecord(ctx, reversalDimAmt_ID, dsData.Tables[1].Columns, dsData.Tables[1].Rows[dimType], trxName, out errorMessage);
                        if (reversalDimTypeID > 0)
                        {
                            // Get Amount Dimension Lines against Amount Dimension type
                            DataRow[] drAmtDimLine = dsData.Tables[2].Select("C_DimAmt_ID =" + Util.GetValueOfInt(dsData.Tables[0].Rows[0]["C_DimAmt_ID"]) +
                                " AND C_DimAmtAcctType_ID = " + Util.GetValueOfInt(dsData.Tables[1].Rows[dimType]["C_DimAmtAcctType_ID"]));
                            if (drAmtDimLine != null)
                            {
                                for (int line = 0; line < drAmtDimLine.Length; line++)
                                {
                                    // Create Amount Dimession type
                                    reversalDimLineID = CreateAmtDimLineRecord(ctx, reversalDimAmt_ID, reversalDimTypeID, dsData.Tables[2].Columns, drAmtDimLine[line], trxName, out errorMessage);
                                    if (reversalDimLineID < 0)
                                    {
                                        return 0;
                                    }
                                }
                            }
                        }
                        else
                        {
                            return 0;
                        }
                    }
                }
            }
            return reversalDimAmt_ID;
        }

        /// <summary>
        /// This function is used to create counter entry for Reversal / Copieed Document of Amount Dimesnion type
        /// </summary>
        /// <param name="ctx">Context</param>
        /// <param name="DimAmt_ID">Header Amt Dimension ID against whcih Type to be created</param>
        /// <param name="Columns">Data Columns</param>
        /// <param name="dr">DataRow</param>
        /// <param name="trxName">TrxName</param>
        /// <param name="errorMessage">OUT Error Message</param>
        /// <returns>Reversal / Copied Amount Dimension Type Reference ID</returns>
        /// <author>VIS_045, 18-July-2025</author>
        public static int CreateAmtDimtypeRecord(Ctx ctx, int DimAmt_ID, DataColumnCollection Columns, DataRow dr, Trx trxName, out string errorMessage)
        {
            errorMessage = string.Empty;

            // Create Object
            PO _amtDimType = MTable.GetPO(ctx, "C_DimAmtAcctType", 0, trxName);

            // Get All Columns
            MColumn[] DimAmtCols = MTable.Get(ctx, "C_DimAmtAcctType").GetColumns(false);

            foreach (DataColumn colName in Columns)
            {
                // Get Column
                MColumn columnName = DimAmtCols.FirstOrDefault(col => col.GetColumnName().Equals(colName.ColumnName, StringComparison.OrdinalIgnoreCase));
                if (columnName != null)
                {
                    // Set Values
                    if (columnName.GetColumnName().ToLower().Equals("totaldimlineamout"))
                    {
                        _amtDimType.Set_ValueNoCheck(columnName.GetColumnName(), decimal.Negate(Util.GetValueOfDecimal(dr[colName.ColumnName])));
                    }
                    else
                    {
                        _amtDimType.Set_ValueNoCheck(columnName.GetColumnName(), dr[colName.ColumnName]);
                    }
                }
            }

            // Set header ID
            _amtDimType.Set_ValueNoCheck("C_DimAmt_ID", DimAmt_ID);

            // Clear own ID
            _amtDimType.Set_ValueNoCheck("C_DimAmtAcctType_ID", 0);
            if (!_amtDimType.Save())
            {
                ValueNamePair vp = VLogger.RetrieveError();
                if (vp != null)
                {
                    string val = vp.GetName();
                    if (String.IsNullOrEmpty(val))
                    {
                        val = vp.GetValue();
                    }
                    errorMessage = val;
                }
                if (string.IsNullOrEmpty(errorMessage))
                {
                    errorMessage = Msg.GetMsg(ctx, "VAS_AmtDimTypeNotCreated");
                }
                return 0;
            }
            return _amtDimType.Get_ValueAsInt("C_DimAmtAcctType_ID");
        }

        /// <summary>
        /// This function is used to create counter entry for Reversal / Copieed Document of Amount Dimesnion Lines
        /// </summary>
        /// <param name="ctx">Context</param>
        /// <param name="DimAmt_ID">Header Amt Dimension ID against whcih Type to be created</param>
        /// <param name="C_DimAmtAcctType_ID">Amt Dimension Type ID against whcih Line to be created</param>
        /// <param name="Columns">Data Columns</param>
        /// <param name="dr">DataRow</param>
        /// <param name="trxName">TrxName</param>
        /// <param name="errorMessage">OUT Error Message</param>
        /// <returns>Reversal / Copied Amount Dimension Line Reference ID</returns>
        /// <author>VIS_045, 18-July-2025</author>
        public static int CreateAmtDimLineRecord(Ctx ctx, int DimAmt_ID, int C_DimAmtAcctType_ID, DataColumnCollection Columns, DataRow dr, Trx trxName, out string errorMessage)
        {
            errorMessage = string.Empty;

            // Create Object
            PO _amtDimLine = MTable.GetPO(ctx, "C_DimAmtLine", 0, trxName);

            // Get All Columns
            MColumn[] DimAmtCols = MTable.Get(ctx, "C_DimAmtLine").GetColumns(false);

            foreach (DataColumn colName in Columns)
            {
                // Get Column
                MColumn columnName = DimAmtCols.FirstOrDefault(col => col.GetColumnName().Equals(colName.ColumnName, StringComparison.OrdinalIgnoreCase));
                if (columnName != null)
                {
                    // Set Values
                    if (columnName.GetColumnName().ToLower().Equals("amount"))
                    {
                        _amtDimLine.Set_ValueNoCheck(columnName.GetColumnName(), decimal.Negate(Util.GetValueOfDecimal(dr[colName.ColumnName])));
                    }
                    else
                    {
                        _amtDimLine.Set_ValueNoCheck(columnName.GetColumnName(), dr[colName.ColumnName]);
                    }
                }
            }

            // Set Parent ID's
            _amtDimLine.Set_ValueNoCheck("C_DimAmt_ID", DimAmt_ID);
            _amtDimLine.Set_ValueNoCheck("C_DimAmtAcctType_ID", C_DimAmtAcctType_ID);

            // Clear own reference 
            _amtDimLine.Set_ValueNoCheck("C_DimAmtLine_ID", 0);
            if (!_amtDimLine.Save())
            {
                ValueNamePair vp = VLogger.RetrieveError();
                if (vp != null)
                {
                    string val = vp.GetName();
                    if (String.IsNullOrEmpty(val))
                    {
                        val = vp.GetValue();
                    }
                    errorMessage = val;
                }
                if (string.IsNullOrEmpty(errorMessage))
                {
                    errorMessage = Msg.GetMsg(ctx, "VAS_AmtDimTypeNotCreated");
                }
                return 0;
            }
            return _amtDimLine.Get_ValueAsInt("C_DimAmtLine_ID");
        }

        /// <summary>
        /// This function is used to get the Amount Dimesnion Control Record Details
        /// </summary>
        /// <param name="C_DimAmt_ID">Amount Dimension Control ID</param>
        /// <returns>Dataset</returns>
        /// <author>VIS_045, 18-July-2025</author>
        public static DataSet GetDimAmtRecord(int C_DimAmt_ID)
        {
            string sql = string.Empty;
            DataSet ds = new DataSet();

            // 1️ Load C_DimAmt table
            sql = $@"SELECT * FROM C_DimAmt WHERE C_DimAmt_ID = {C_DimAmt_ID}";
            DataTable dtDimAmt = DB.ExecuteDataset(sql).Tables[0].Copy(); ;
            if (dtDimAmt.Rows.Count > 0)
            {
                dtDimAmt.TableName = "C_DimAmt";
                ds.Tables.Add(dtDimAmt);
            }

            // 2️ Load C_DimAmtAcctType table
            sql = $@"SELECT * FROM C_DimAmtAcctType WHERE C_DimAmt_ID = {C_DimAmt_ID}";
            DataTable dtAcctType = DB.ExecuteDataset(sql).Tables[0].Copy(); ;
            if (dtAcctType.Rows.Count > 0)
            {
                dtAcctType.TableName = "C_DimAmtAcctType";
                ds.Tables.Add(dtAcctType);
            }

            // 3️ Load C_DimAmtLine table
            sql = $@"SELECT * FROM C_DimAmtLine WHERE C_DimAmt_ID = {C_DimAmt_ID}";
            DataTable dtAmtLine = DB.ExecuteDataset(sql).Tables[0].Copy(); ;
            if (dtAmtLine.Rows.Count > 0)
            {
                dtAmtLine.TableName = "C_DimAmtLine";
                ds.Tables.Add(dtAmtLine);
            }

            return ds;
        }

        #endregion

        /// <summary>
        /// VAI050-This method used to create entry on AI Assistant window
        /// </summary>
        /// <param name="ToTableID"></param>
        /// <param name="ToRecordID"></param>
        /// <param name="FromRecordID"></param>
        /// <param name="WindowName"></param>
        /// <param name="trx"></param>
        /// <param name="ctx"></param>
        public static void CreateAITabPanel(int FromTableID, int ToTableID, int ToRecordID, int FromRecordID, string WindowName, Trx trx, Ctx ctx)
        {
            string query = @"SELECT a.AD_Client_ID, a.AD_Org_ID, a.VAI01_AIAssistant_ID, b.VAI01_ThreadID 
                             FROM VAI01_AssistantScreen a
                             INNER JOIN VAI01_AssistantThread b ON a.VAI01_AssistantScreen_ID = b.VAI01_AssistantScreen_ID
                            WHERE a.AD_Table_ID=" + FromTableID + " AND b.VAI01_RecordID = '" + FromRecordID + "'";

            DataSet ds = DB.ExecuteDataset(query, null, trx);
            if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
            {
                int adClientId = Util.GetValueOfInt(ds.Tables[0].Rows[0]["AD_Client_ID"]);
                int adOrgId = Util.GetValueOfInt(ds.Tables[0].Rows[0]["AD_Org_ID"]);
                int aiAssistantId = Util.GetValueOfInt(ds.Tables[0].Rows[0]["VAI01_AIAssistant_ID"]);
                string threadId = Util.GetValueOfString(ds.Tables[0].Rows[0]["VAI01_ThreadID"]);
                query = @"SELECT w.AD_Window_ID, t.AD_Tab_ID 
                          FROM AD_Window w
                          INNER JOIN AD_Tab t ON w.AD_Window_ID = t.AD_Window_ID
                          WHERE w.IsActive='Y' AND t.IsActive='Y' AND w.Name LIKE '%" + WindowName +
                      "%' AND t.AD_Column_ID IS NULL AND t.AD_Table_ID=" + ToTableID + " ORDER BY t.SeqNo ASC";

                DataSet ds2 = DB.ExecuteDataset(query, null, trx);
                //VAI052-Null check first; the old condition read ds2.Tables when ds2 was null
                if (ds2 == null || ds2.Tables.Count == 0 || ds2.Tables[0].Rows.Count == 0)
                    return;

                int windowId = Util.GetValueOfInt(ds2.Tables[0].Rows[0]["AD_Window_ID"]);
                int tabId = Util.GetValueOfInt(ds2.Tables[0].Rows[0]["AD_Tab_ID"]);

                // Check if AssistantScreen already exists
                query = @"SELECT VAI01_AssistantScreen_ID 
                          FROM VAI01_AssistantScreen 
                           WHERE VAI01_AIAssistant_ID=" + aiAssistantId + " AND AD_Tab_ID = " + tabId + " AND AD_Window_ID = " + windowId;
                int assistantScreenId = Util.GetValueOfInt(DB.ExecuteScalar(query, null, trx));
                if (assistantScreenId == 0)
                {
                    MTable screenTable = new MTable(ctx, MTable.Get_Table_ID("VAI01_AssistantScreen"), null);
                    PO screen = screenTable.GetPO(ctx, 0, trx);
                    screen.SetAD_Client_ID(adClientId);
                    screen.SetAD_Org_ID(adOrgId);
                    screen.Set_ValueNoCheck("VAI01_AIAssistant_ID", aiAssistantId);
                    screen.Set_Value("AD_Window_ID", windowId);
                    screen.Set_Value("AD_Tab_ID", tabId);
                    screen.Set_Value("AD_Table_ID", ToTableID);
                    if (!screen.Save())
                    {
                        return;
                    }

                    assistantScreenId = screen.Get_ValueAsInt("VAI01_AssistantScreen_ID");
                }

                // Create or link AssistantThread
                MTable threadTable = new MTable(ctx, MTable.Get_Table_ID("VAI01_AssistantThread"), null);
                PO thread = threadTable.GetPO(ctx, 0, trx);
                thread.SetAD_Client_ID(adClientId);
                thread.SetAD_Org_ID(adOrgId);
                thread.Set_ValueNoCheck("VAI01_AssistantScreen_ID", assistantScreenId);
                thread.Set_Value("VAI01_ThreadID", threadId);
                thread.Set_Value("VAI01_RecordID", ToRecordID);
                if (!thread.Save())
                {
                    return;
                }
            }
        }


        /// <summary>
        /// VAI050-This method used to copy attachment data
        /// </summary>
        /// <param name="FromRecordID"></param>
        /// <param name="FromTableID"></param>
        /// <param name="ToRecordID"></param>
        /// <param name="ToTableID"></param>
        /// <param name="ctx"></param>
        /// <param name="trx"></param>

        public static void CopyAttachments(int FromRecordID, int FromTableID, int ToRecordID, int ToTableID, Ctx ctx, Trx trx)
        {
            try
            {
                string query = @"SELECT a.AD_Attachment_ID  FROM AD_Attachment a
                                  WHERE a.Record_ID = " + FromRecordID +
                                     " AND a.AD_Table_ID= " + FromTableID;

                DataSet ds = DB.ExecuteDataset(query, null, null);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    int attachmentID = Util.GetValueOfInt(ds.Tables[0].Rows[0]["AD_Attachment_ID"]);
                    List<FileAttachmentInfo> files = GetFileBytes(attachmentID, ctx);
                    SaveAttachment(files, ToRecordID, ToTableID, ctx);
                }
            }
            catch (Exception ex)
            {
                VLogger.Get().Severe("CopyAttachmentsInThread error: " + ex.Message);
            }
        }
        /// <summary>
        /// VAI050-Get file bytes
        /// </summary>
        /// <param name="recID"></param>
        /// <param name="ctx"></param>
        /// <returns></returns>
        public static List<FileAttachmentInfo> GetFileBytes(int attachmentID, Ctx ctx)
        {
            List<FileAttachmentInfo> filesList = new List<FileAttachmentInfo>();

            try
            {
                string tempFolderPath = System.IO.Path.Combine(System.Web.Hosting.HostingEnvironment.ApplicationPhysicalPath, "TempDownload");
                MAttachment attachment = null;
                // Get all attachment lines
                string sql = "SELECT AD_AttachmentLine_ID, FileName FROM AD_AttachmentLine WHERE AD_Attachment_ID=" + attachmentID;
                DataSet ds = DB.ExecuteDataset(sql);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    attachment = new MAttachment(ctx, attachmentID, null);
                    for (int i = 0; i < ds.Tables[0].Rows.Count; i++)
                    {
                        string subFolder = attachment.GetFile(Util.GetValueOfInt(ds.Tables[0].Rows[i]["AD_AttachmentLine_ID"])); // returns folder
                        string folderPath = System.IO.Path.Combine(tempFolderPath, subFolder);

                        if (!System.IO.Directory.Exists(folderPath))
                        {
                            log.SaveError("Error: Folder does not exist - ", folderPath);
                            continue;
                        }

                        string[] files = System.IO.Directory.GetFiles(folderPath);
                        if (files.Length == 0)
                        {
                            log.SaveError("Error: No files found in folder - ", folderPath);
                            continue;
                        }

                        string fullFilePath = files[0];
                        byte[] fileBytes = System.IO.File.ReadAllBytes(fullFilePath);

                        filesList.Add(new FileAttachmentInfo
                        {
                            FileName = Util.GetValueOfString(ds.Tables[0].Rows[i]["FileName"]),
                            FileBytes = fileBytes
                        });

                        // cleanup
                        try
                        {
                            System.IO.File.Delete(fullFilePath);
                            System.IO.Directory.Delete(folderPath);
                        }
                        catch (Exception cleanupEx)
                        {
                            log.SaveError("FileNotDeleted", cleanupEx.Message);
                        }
                    }
                }


            }
            catch (Exception ex)
            {
                log.SaveError("FileNotDownload", ex.Message);
            }

            return filesList;
        }


        /// <summary>
        /// VAI050-to save attachment  
        /// </summary>
        /// <param name="fileName"></param>
        /// <param name="file"></param>
        /// <param name="record_ID"></param>
        /// <param name="tableID"></param>
        /// <param name="ctx"></param>

        public static void SaveAttachment(List<FileAttachmentInfo> files, int record_ID, int tableID, Ctx ctx)
        {
            if (files == null || files.Count == 0)
                return;

            string folderPath = System.IO.Path.Combine(System.Web.Hosting.HostingEnvironment.ApplicationPhysicalPath, "TempDownload");
            System.IO.Directory.CreateDirectory(folderPath);

            List<AttFileInfo> ticketDocuments = new List<AttFileInfo>();

            foreach (var file in files)
            {
                if (string.IsNullOrWhiteSpace(file.FileName) || file.FileBytes == null)
                    continue;

                // Save to local temp
                string fullFilePath = System.IO.Path.Combine(folderPath, file.FileName);
                System.IO.File.WriteAllBytes(fullFilePath, file.FileBytes);

                // prepare metadata
                ticketDocuments.Add(new AttFileInfo
                {
                    Name = file.FileName,
                    Size = file.FileSize
                });
            }

            if (ticketDocuments.Count > 0)
            {
                var att = new AttachmentModel();
                att.CreateAttachmentEntries(ticketDocuments, 0, "", ctx, tableID, record_ID, "", 0, false);
            }
        }


        /// <summary>
        /// Send data to AI Knowledge base
        /// </summary>
        /// <param name="AD_Table_ID">Table ID</param>
        /// <param name="Record_ID">Record ID</param>
        /// <returns></returns>
        public static string SendInfoToAI(int AD_Table_ID, int Record_ID, Trx trx, Ctx ctx)
        {

            //, int AD_Window_ID, int AD_Tab_ID, Trx RecTrx, bool UpdateThread
            string threadID = Common.GetThreadID(AD_Table_ID, Record_ID);
            if (threadID != "")
            {
                if (trx != null)
                    trx.Commit();

                string windowName = "VAS_Opportunity";
                if (AD_Table_ID == 291)
                {
                    windowName = "VAS_Prospects";
                }
                else if (AD_Table_ID == 923)
                {
                    windowName = "VAS_Lead";
                }

                int AD_Tab_ID = Util.GetValueOfInt(DB.ExecuteScalar(@"SELECT t.AD_Tab_ID 
                    FROM AD_Window w
                    INNER JOIN AD_Tab t ON w.AD_Window_ID = t.AD_Window_ID
                    WHERE w.Name = '" + windowName + "' AND t.AD_Column_ID IS NULL AND t.AD_Table_ID=" + AD_Table_ID));

                if (AD_Tab_ID > 0)
                {
                    // Process fixed for thread data update in case AI Chat Bot module is there
                    int Process_ID = Util.GetValueOfInt(DB.ExecuteScalar("SELECT AD_Process_ID FROM AD_Process WHERE ISActive='Y' AND Value='VAI01_CreateUpdateRecordThread'"));
                    MPInstance pin = new MPInstance(ctx, Process_ID, 0); // create object of MPInstance
                    if (!pin.Save())
                    {
                        ValueNamePair vnp = VLogger.RetrieveError();
                        string errorMsg = "";
                        if (vnp != null)
                        {
                            errorMsg = vnp.GetName();
                            if (errorMsg == "")
                                errorMsg = vnp.GetValue();
                        }
                        if (errorMsg == "")
                            errorMsg = Msg.GetMsg(ctx, "NoInstance");
                        if (log != null)
                            log.Log(Level.SEVERE, errorMsg);
                        return "";
                    }
                    VAdvantage.ProcessEngine.ProcessInfo pi = new VAdvantage.ProcessEngine.ProcessInfo("WF", Process_ID);
                    pi.SetAD_User_ID(ctx.GetAD_User_ID());
                    pi.SetAD_Client_ID(ctx.GetAD_Client_ID());
                    pi.SetAD_PInstance_ID(pin.GetAD_PInstance_ID());
                    pi.SetRecord_ID(Record_ID);
                    pi.SetTable_ID(AD_Table_ID);
                    MPInstancePara para = new MPInstancePara(pin, 10);
                    para.setParameter("AD_Table_ID", AD_Table_ID);
                    if (!para.Save())
                    {
                        String msg = Msg.GetMsg(ctx, "VAS_AIParamNotAdded") + ": AD_Table_ID";
                        if (log != null)
                            log.Log(Level.SEVERE, msg);
                        return "";
                    }
                    para = new MPInstancePara(pin, 20);
                    para.setParameter("AD_Tab_ID", AD_Tab_ID);
                    if (!para.Save())
                    {
                        String msg = Msg.GetMsg(ctx, "VAS_AIParamNotAdded") + ": AD_Tab_ID";
                        if (log != null)
                            log.Log(Level.SEVERE, msg);
                        return "";
                    }
                    para = new MPInstancePara(pin, 30);
                    para.setParameter("record_ID", Record_ID);
                    if (!para.Save())
                    {
                        String msg = Msg.GetMsg(ctx, "VAS_AIParamNotAdded") + ": record_ID";
                        if (log != null)
                            log.Log(Level.SEVERE, msg);
                        return "";
                    }
                    para = new MPInstancePara(pin, 40);
                    para.setParameter("IsUpdate", "true");
                    if (!para.Save())
                    {
                        String msg = Msg.GetMsg(ctx, "VAS_AIParamNotAdded") + ": IsUpdate";
                        if (log != null)
                            log.Log(Level.SEVERE, msg);
                        return "";
                    }
                    para = new MPInstancePara(pin, 50);
                    para.setParameter("HasRecordTrx", "false");
                    if (!para.Save())
                    {
                        String msg = Msg.GetMsg(ctx, "VAS_AIParamNotAdded") + ": HasRecordTrx";
                        if (log != null)
                            log.Log(Level.SEVERE, msg);
                        return "";
                    }
                    ProcessCtl worker = new ProcessCtl(ctx, null, pi, null);
                    worker.Run();
                    if (pi.IsError())
                    {
                        ValueNamePair vnp = VLogger.RetrieveError();
                        string errorMsg = "";
                        if (vnp != null)
                        {
                            errorMsg = vnp.GetName();
                            if (errorMsg == "")
                                errorMsg = vnp.GetValue();
                        }
                        if (errorMsg == "")
                            errorMsg = pi.GetSummary();
                        if (errorMsg == "")
                            errorMsg = Msg.GetMsg(ctx, "DocNotCompleted");
                        if (log != null)
                            log.SaveError("", errorMsg);
                        return "";
                    }
                    else
                    {
                        threadID = Common.GetThreadID(AD_Table_ID, Record_ID);
                    }
                }
                else
                {
                    log.Log(Level.INFO, "Tab not found for screen : " + windowName);
                }
            }
            return threadID;
        }

        /// <summary>
        /// VAI050-To copy dms documents
        /// </summary>
        /// <param name="FromTableID"></param>
        /// <param name="ToTableID"></param>
        /// <param name="ToRecordID"></param>
        /// <param name="FromRecordID"></param>
        /// <param name="ctx"></param>
        /// <param name="trx"></param>
        public static void CopyDmsDocument(int FromTableID, int ToTableID, int ToRecordID, int FromRecordID, Ctx ctx, Trx trx)
        {
            string query = @"SELECT dlink.VADMS_Document_ID, meta.VADMS_MetaData_ID 
                              FROM VADMS_WindowDocLink dlink
                              INNER JOIN VADMS_MetaData meta ON(meta.VADMS_Document_ID = dlink.VADMS_Document_ID)
                               WHERE dlink.AD_Table_ID =" + FromTableID + " AND dlink.record_ID =" + FromRecordID;
            DataSet ds = DB.ExecuteDataset(query);
            if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
            {
                return;
            }
            string windowName = "VAS_Opportunity";
            if (ToTableID == 291)
            {
                windowName = "VAS_Prospects";
            }
            query = @"SELECT w.AD_Window_ID
                          FROM AD_Window w
                          INNER JOIN AD_Tab t ON w.AD_Window_ID = t.AD_Window_ID
                          WHERE w.Name = '" + windowName + "' AND t.AD_Column_ID IS NULL AND t.AD_Table_ID=" + ToTableID;
            int windowID = Util.GetValueOfInt(DB.ExecuteScalar(query));
            VAdvantage.Model.X_VADMS_WindowDocLink wlink = null;
            for (int i = 0; i < ds.Tables[0].Rows.Count; i++)
            {
                wlink = new VAdvantage.Model.X_VADMS_WindowDocLink(ctx, 0, null);
                wlink.SetAD_Client_ID(ctx.GetAD_Client_ID());
                wlink.SetAD_Org_ID(ctx.GetAD_Org_ID());
                wlink.SetAD_Table_ID(ToTableID);
                wlink.SetAD_Window_ID(windowID);
                wlink.SetRecord_ID(ToRecordID);
                wlink.SetVADMS_Document_ID(Util.GetValueOfInt(ds.Tables[0].Rows[i]["VADMS_Document_ID"]));
                if (wlink.Save())
                {

                    X_VADMS_AttachMetaData objAttachMetaData = new X_VADMS_AttachMetaData(ctx, 0, null);
                    objAttachMetaData.SetVADMS_WindowDocLink_ID(wlink.Get_ID());
                    objAttachMetaData.SetVADMS_Document_ID(wlink.GetVADMS_Document_ID());
                    objAttachMetaData.SetVADMS_MetaData_ID(Util.GetValueOfInt(ds.Tables[0].Rows[i]["VADMS_MetaData_ID"]));
                    //objAttachMetaData.SetRecord_ID(wlink.GetRecord_ID());
                    if (!objAttachMetaData.Save())
                    {
                        log.SaveError("", Msg.GetMsg(ctx, "VAS_CopyDmsMetaDataFailed"));
                    }

                }
                else
                {
                    log.SaveError("", Msg.GetMsg(ctx, "VAS_CopyDmsLinkFailed"));
                }
            }


        }


        public class FileAttachmentInfo
        {
            public string FileName { get; set; }
            public byte[] FileBytes { get; set; }
            public int FileSize => FileBytes?.Length ?? 0;
        }

        #region Get Reference Values

        private static readonly Regex s_sqlIdentifierRegex = new Regex(
            "^[A-Za-z_][A-Za-z0-9_]*$",
            RegexOptions.Compiled | RegexOptions.CultureInvariant);

        /// <summary>
        /// Reads a record and resolves the display value of every lookup/list column defined on the
        /// window tab that matches the given table, using the window metadata (tabs/fields/lookups)
        /// built in-process instead of calling the VAI01 AI service API.
        /// </summary>
        /// <param name="window_name">Window Name whose tab metadata should be used to resolve references</param>
        /// <param name="table_name">Table Name of the record to read</param>
        /// <param name="record_id">Record ID (value of {table_name}_ID) to read</param>
        /// <param name="document">Optional in-memory PO instance; when supplied, its pre-change (old) column
        /// values are resolved the same way as the current record and returned in OldJsonData</param>
        /// <returns>Reference-resolved column values (NewJsonData/OldJsonData) along with the raw record data</returns>
        public static RefValuesResult GetRefValues(Ctx ctx, string window_name, string table_name, int record_id, PO document, Trx trx)
        {
            var result = new RefValuesResult();
            try
            {
                GridWindow windowVO = GetWindowVO(ctx, window_name);

                string query = $"SELECT * FROM {table_name} WHERE {table_name}_ID = {record_id.ToString(CultureInfo.InvariantCulture)}";
                DataSet ds = DB.ExecuteDataset(query, null, trx);

                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                {
                    return result;
                }

                DataTable data = ds.Tables[0];
                result.Data = data;

                List<ColumnInfo> columnsInformation = GetTabColumnsInfo(windowVO, table_name);

                // De-duplicate by column name, then order by AD_Field.SeqNo so NewJsonData - and any
                // HTML built from it - lists columns in the same order they appear on the window tab.
                List<ColumnInfo> orderedColumns = columnsInformation
                    .Where(column => !string.IsNullOrWhiteSpace(column.ColumnName) && data.Columns.Contains(column.ColumnName))
                    .GroupBy(column => column.ColumnName, StringComparer.OrdinalIgnoreCase)
                    .Select(group => group.First())
                    .OrderBy(column => column.SeqNo)
                    .ToList();

                foreach (DataRow row in data.Rows)
                {
                    foreach (ColumnInfo columnMeta in orderedColumns)
                    {
                        string displayName = string.IsNullOrWhiteSpace(columnMeta.DisplayName)
                            ? columnMeta.ColumnName
                            : columnMeta.DisplayName;

                        object value = row[columnMeta.ColumnName];

                        if (!columnMeta.HasReference)
                        {
                            result.NewJsonData[displayName] = value == DBNull.Value ? null : value;
                        }
                        else if (value == null || value == DBNull.Value || columnMeta.ReferenceValueId == 0)
                        {
                            result.NewJsonData[displayName] = null;
                        }
                        else
                        {
                            string referenceQuery = BuildReferenceQuery(columnMeta, value);
                            result.NewJsonData[displayName] = GetReferenceDisplayValue(referenceQuery);
                        }

                        if (document != null)
                        {
                            object oldValue = document.Get_ValueOld(columnMeta.ColumnName);

                            if (!columnMeta.HasReference)
                            {
                                result.OldJsonData[displayName] = oldValue == DBNull.Value ? null : oldValue;
                            }
                            else if (oldValue == null || oldValue == DBNull.Value || columnMeta.ReferenceValueId == 0)
                            {
                                result.OldJsonData[displayName] = null;
                            }
                            else
                            {
                                string oldReferenceQuery = BuildReferenceQuery(columnMeta, oldValue);
                                result.OldJsonData[displayName] = GetReferenceDisplayValue(oldReferenceQuery);
                            }
                        }
                    }

                    // only the requested record is expected; stop after the first row
                    break;
                }
            }
            catch (Exception e)
            {
                log.Info(e.Message);
            }

            return result;
        }

        /// <summary>
        /// Builds the window Virtual Object (tabs/fields/lookup metadata) for the given window name,
        /// in-process, using the same framework calls the ViennaAdvantage UI relies on
        /// (AEnv.GetMWindowVO + GridWindow) - without going through the VAI01 AIService REST API.
        /// </summary>
        private static GridWindow GetWindowVO(Ctx ctx, string windowName)
        {
            if (string.IsNullOrEmpty(windowName))
            {
                throw new ArgumentException("Window name is required.", nameof(windowName));
            }

            int AD_Window_ID = GetWindowIdByName(windowName);
            if (AD_Window_ID < 1)
            {
                throw new InvalidOperationException("No window found for window name [" + windowName + "]");
            }

            bool hasAccess = MRole.GetDefault(ctx, false).GetWindowAccess(AD_Window_ID) ?? false;
            if (!hasAccess)
            {
                throw new InvalidOperationException(Msg.GetMsg(ctx, "AccessTableNoView"));
            }

            int windowNo = new Random().Next(10, 99999);

            ctx.SetContext("EnforceLookup", "Y");
            ctx.SetContext("#ShowTrl", "Y");
            ctx.SetContext("#ShowAcct", "Y");
            ctx.SetContext("#ShowAdvanced", "Y");

            var windowVO = VAdvantage.Classes.AEnv.GetMWindowVO(ctx, windowNo, AD_Window_ID, 0);
            if (windowVO == null)
            {
                throw new InvalidOperationException(Msg.GetMsg(ctx, "AccessTableNoView"));
            }

            return new GridWindow(windowVO);
        }

        /// <summary>
        /// Resolves AD_Window_ID for a window name.
        /// </summary>
        private static int GetWindowIdByName(string windowName)
        {
            string sql = "SELECT AD_WINDOW_ID FROM AD_WINDOW WHERE UPPER(NAME) = @windowName AND ISACTIVE = 'Y'";
            SqlParameter[] parameters = new SqlParameter[] { new SqlParameter("@windowName", windowName.ToUpper()) };
            return Util.GetValueOfInt(DB.ExecuteScalar(sql, parameters, null));
        }

        /// <summary>
        /// Finds the tab matching the given table (by table name or tab name) and returns metadata
        /// (reference/lookup info) for every non-virtual column on it - mirroring the tab/field/lookup
        /// walk previously done against the JSON returned by VAI01 AIService/GetWindowVO.
        /// </summary>
        private static List<ColumnInfo> GetTabColumnsInfo(GridWindow window, string tabNameToSearch)
        {
            var columnInformation = new List<ColumnInfo>();
            if (window == null || window._tabs == null)
            {
                return columnInformation;
            }

            foreach (GridTab tab in window._tabs)
            {
                string tableName = tab?._vo?.TableName ?? string.Empty;
                string displayName = tab?._vo?.Name ?? string.Empty;

                if (!string.Equals(displayName, tabNameToSearch, StringComparison.OrdinalIgnoreCase) &&
                    !string.Equals(tableName, tabNameToSearch, StringComparison.OrdinalIgnoreCase))
                {
                    continue;
                }

                List<GridField> fields = tab._gridTable?.m_fields ?? new List<GridField>();

                // GridTabVO loads fields ordered by "IsDisplayed DESC, SeqNo" (AD_Field.SeqNo), and
                // GridTab.LoadFields() adds them to m_fields in that same order, so the position in
                // this list doubles as the AD_Field.SeqNo-based display order.                
                foreach (GridField field in fields)
                {
                    var vo = field._vo;
                    string columnSql = vo?.ColumnSQL ?? string.Empty;

                    if (!string.IsNullOrEmpty(columnSql))
                    {
                        continue;
                    }

                    int displayType = vo?.displayType ?? 0;
                    bool hasReference = false;
                    string referenceColumnName = string.Empty;
                    string lookupParentName = string.Empty;
                    string keyColumn = string.Empty;
                    string queryDirect = string.Empty;
                    int referenceValueId = 0;

                    if (field._lookup is MLookup lookup && lookup._vInfo != null)
                    {
                        hasReference = true;
                        VAdvantage.Classes.VLookUpInfo vInfo = lookup._vInfo;

                        referenceColumnName = vInfo.displayColSubQ ?? string.Empty;
                        lookupParentName = vInfo.tableName ?? string.Empty;
                        keyColumn = vInfo.keyColumn ?? string.Empty;
                        queryDirect = vInfo.queryDirect ?? string.Empty;
                        referenceValueId = vInfo.AD_Reference_Value_ID;

                        if (vInfo.hasImageIdentifier && referenceColumnName.Contains("||"))
                        {
                            referenceColumnName = referenceColumnName
                                .Split(new[] { "||" }, StringSplitOptions.None)
                                .Last()
                                .Trim();
                        }
                    }
                    else if (displayType == 28)
                    {
                        hasReference = true;
                        referenceValueId = vo?.AD_Reference_Value_ID ?? 0;
                    }

                    if (displayType != 17 && displayType != 28)
                    {
                        referenceValueId = -1;
                    }

                    columnInformation.Add(new ColumnInfo
                    {
                        ColumnName = vo?.ColumnName ?? string.Empty,
                        DisplayName = vo?.Header ?? string.Empty,
                        HasReference = hasReference,
                        DisplayType = displayType,
                        Description = vo?.Description ?? string.Empty,
                        Help = vo?.Help ?? string.Empty,
                        ReferenceColumnName = referenceColumnName,
                        LookupParentName = lookupParentName,
                        KeyColumn = keyColumn,
                        ReferenceValueId = referenceValueId,
                        QueryDirect = queryDirect,
                        SeqNo = vo.seqNo
                    });
                }
            }

            return columnInformation;
        }

        private static string BuildReferenceQuery(ColumnInfo columnMeta, object value)
        {
            string valueExpression = ToSqlLiteral(value);

            if (columnMeta.ReferenceValueId == -1)
            {
                return
                    $"SELECT {columnMeta.ReferenceColumnName} " +
                    $"FROM {columnMeta.LookupParentName} " +
                    $"WHERE {columnMeta.KeyColumn} = {valueExpression}";
            }

            if (columnMeta.DisplayType == 28)
            {
                return
                    "SELECT AD_Ref_List.Name FROM AD_Ref_List " +
                    $"WHERE AD_Ref_List.Value = {valueExpression} " +
                    $"AND AD_Ref_List.AD_Reference_ID = {columnMeta.ReferenceValueId.ToString(CultureInfo.InvariantCulture)}";
            }

            return
                $"SELECT {columnMeta.ReferenceColumnName} " +
                $"FROM {columnMeta.LookupParentName} " +
                $"WHERE {columnMeta.KeyColumn} = {valueExpression} " +
                $"AND {columnMeta.LookupParentName}.AD_Reference_ID = " +
                columnMeta.ReferenceValueId.ToString(CultureInfo.InvariantCulture);
        }

        private static object GetReferenceDisplayValue(string referenceQuery)
        {
            try
            {
                object value = DB.ExecuteScalar(referenceQuery, null, null);
                return value == DBNull.Value ? null : value;
            }
            catch (Exception ex)
            {
                log.SaveError("GetRefValues_ReferenceQueryFailed", ex.Message);
                return null;
            }
        }

        private static string ToSqlLiteral(object value)
        {
            if (value == null || value == DBNull.Value)
            {
                return "NULL";
            }

            if (value is bool boolValue)
            {
                return boolValue ? "1" : "0";
            }

            if (value is byte || value is short || value is int || value is long)
            {
                return Convert.ToInt64(value, CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture);
            }

            if (value is decimal || value is double || value is float)
            {
                return Convert.ToDecimal(value, CultureInfo.InvariantCulture).ToString(CultureInfo.InvariantCulture);
            }

            return "'" + EscapeSqlString(Convert.ToString(value, CultureInfo.InvariantCulture)) + "'";
        }

        private static string EscapeSqlString(string value)
        {
            return value.Replace("'", "''");
        }

        public class RefValuesResult
        {
            public Dictionary<string, object> NewJsonData { get; set; } = new Dictionary<string, object>(StringComparer.OrdinalIgnoreCase);
            public Dictionary<string, object> OldJsonData { get; set; } = new Dictionary<string, object>(StringComparer.OrdinalIgnoreCase);
            public DataTable Data { get; set; }
        }

        private class ColumnInfo
        {
            public string ColumnName { get; set; } = string.Empty;
            public string DisplayName { get; set; } = string.Empty;
            public bool HasReference { get; set; }
            public int DisplayType { get; set; }
            public string Description { get; set; } = string.Empty;
            public string Help { get; set; } = string.Empty;
            public string ReferenceColumnName { get; set; } = string.Empty;
            public string LookupParentName { get; set; } = string.Empty;
            public string KeyColumn { get; set; } = string.Empty;
            public int ReferenceValueId { get; set; }
            public string QueryDirect { get; set; } = string.Empty;
            public int SeqNo { get; set; }
        }

        #endregion

    }
}
