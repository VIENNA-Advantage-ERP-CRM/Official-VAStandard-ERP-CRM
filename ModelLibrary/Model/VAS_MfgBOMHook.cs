/********************************************************
 * Module Name    : VAS (standard) - link to Manufacturing
 * Purpose        : Calls the Manufacturing module's BOM checks and BOM history (VAMFGSvc.Validator.VAMFG_BOMHooks) from
 *                  the standard models MBOMProduct (BOM line), MBOM (BOM header) and MProduct (product), so nothing has to
 *                  be entered in Tenant > Model Validation Classes for them.
 *                  Runs only when the Manufacturing module (prefix VAMFG_) is installed; without it nothing is called.
 *                  ModelLibrary cannot reference VAMFGSvc, so the class is found by name once and kept. When it is not
 *                  there (an older VAMFG), the save goes on as before and one warning is logged.
 *                  An error inside the Manufacturing code never stops a save; only its own check messages do.
 * Class Used     : MBOMProduct, MBOM, MProduct
 * Chronological Development
 * 16 Dec 2026    Created
 ******************************************************/

using System;
using System.Reflection;
using VAdvantage.Logging;
using VAdvantage.Utility;

namespace VAdvantage.Model
{
    /// <summary>
    /// Manufacturing (VAMFG) BOM hooks, called by the standard BOM and product models.
    /// </summary>
    public static class VAS_MfgBOMHook
    {
        /// <summary>Module prefix of Manufacturing.</summary>
        private const string MODULE_PREFIX = "VAMFG_";
        /// <summary>Assembly and class of the hooks in the Manufacturing module (fixed names, see VAMFG_BOMHooks).</summary>
        private const string HOOK_ASSEMBLY = "VAMFGSvc";
        private const string HOOK_CLASS = "VAMFGSvc.Validator.VAMFG_BOMHooks";

        private static readonly VLogger log = VLogger.GetVLogger(typeof(VAS_MfgBOMHook).FullName);
        private static readonly object _lock = new object();
        private static volatile bool _looked = false;
        private static MethodInfo _beforeSave = null;
        private static MethodInfo _afterSave = null;

        /// <summary>
        /// True when Manufacturing is installed and its hook class was found.
        /// </summary>
        private static bool IsActive()
        {
            if (!Env.IsModuleInstalled(MODULE_PREFIX))
                return false;
            if (!_looked)
            {
                lock (_lock)
                {
                    if (!_looked)
                    {
                        try
                        {
                            Assembly asm = Assembly.Load(HOOK_ASSEMBLY);
                            Type type = asm == null ? null : asm.GetType(HOOK_CLASS);
                            if (type != null)
                            {
                                BindingFlags flags = BindingFlags.Public | BindingFlags.Static;
                                _beforeSave = type.GetMethod("BeforeSave", flags, null, new[] { typeof(PO), typeof(bool) }, null);
                                _afterSave = type.GetMethod("AfterSave", flags, null, new[] { typeof(PO), typeof(bool), typeof(bool) }, null);
                            }
                            if (_beforeSave == null || _afterSave == null)
                            {
                                _beforeSave = null;
                                _afterSave = null;
                                log.Warning(HOOK_CLASS + " not found in " + HOOK_ASSEMBLY + " - Manufacturing BOM checks and BOM history are not run");
                            }
                        }
                        catch (Exception e)
                        {
                            _beforeSave = null;
                            _afterSave = null;
                            log.Warning(HOOK_ASSEMBLY + " not loaded - Manufacturing BOM checks and BOM history are not run: " + e.Message);
                        }
                        _looked = true;
                    }
                }
            }
            return _beforeSave != null;
        }

        /// <summary>
        /// Call at the end of the model's BeforeSave, after its own checks and defaults.
        /// </summary>
        /// <param name="po">BOM line, BOM header or product being saved</param>
        /// <param name="newRecord">new record</param>
        /// <returns>The message that stops the save, or null</returns>
        public static string BeforeSave(PO po, bool newRecord)
        {
            if (po == null || !IsActive())
                return null;
            try
            {
                string msg = _beforeSave.Invoke(null, new object[] { po, newRecord }) as string;
                return string.IsNullOrEmpty(msg) ? null : msg;
            }
            catch (Exception e)
            {
                Exception inner = e.InnerException ?? e;
                log.Severe("Manufacturing BOM hook (before save) on " + po.Get_TableName() + ": " + inner.Message);
                return null;
            }
        }

        /// <summary>
        /// Call at the end of the model's AfterSave.
        /// </summary>
        /// <param name="po">BOM line or BOM header that was saved</param>
        /// <param name="newRecord">new record</param>
        /// <param name="success">the save succeeded</param>
        /// <returns>false only when Manufacturing could not finish its part (BOM template lines); otherwise success</returns>
        public static bool AfterSave(PO po, bool newRecord, bool success)
        {
            if (po == null || !IsActive())
                return success;
            try
            {
                object result = _afterSave.Invoke(null, new object[] { po, newRecord, success });
                return result is bool ? (bool)result : success;
            }
            catch (Exception e)
            {
                Exception inner = e.InnerException ?? e;
                log.Severe("Manufacturing BOM hook (after save) on " + po.Get_TableName() + ": " + inner.Message);
                return success;
            }
        }
    }
}
