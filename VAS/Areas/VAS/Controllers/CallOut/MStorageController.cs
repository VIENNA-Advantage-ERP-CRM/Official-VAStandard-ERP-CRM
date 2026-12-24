using System;
using System.Collections.Generic;
using System.Linq;
using System.Web;
using System.Web.Mvc;
using Newtonsoft.Json;
using VAdvantage.Model;
using VAdvantage.Utility;
using VIS.Models;

namespace VIS.Controllers
{
    public class MStorageController:Controller
    {
        public ActionResult Index()
        {
            return View();
        }

        public JsonResult GetQtyAvailable(string fields)
        {
            
            string retJSON = "";
            if (Session["ctx"] != null)
            {
                VAdvantage.Utility.Ctx ctx = Session["ctx"] as Ctx;
                MStorageModel objStorageModel = new MStorageModel();
                retJSON = JsonConvert.SerializeObject(objStorageModel.GetQtyAvailable(ctx,fields));
            }
            return Json(retJSON, JsonRequestBehavior.AllowGet);
        }

        /// <summary>VAS163 2026-12-24: locator stock for the Move Line "no stock" warning.</summary>
        /// <param name="fields">M_Product_ID, M_AttributeSetInstance_ID, M_Locator_ID</param>
        /// <returns>serialized names and on-hand quantity</returns>
        public JsonResult GetLocatorStock(string fields)
        {
            string retJSON = "";
            if (Session["ctx"] != null)
            {
                Ctx ctx = Session["ctx"] as Ctx;
                MStorageModel objStorageModel = new MStorageModel();
                retJSON = JsonConvert.SerializeObject(objStorageModel.GetLocatorStock(ctx, fields));
            }
            return Json(retJSON, JsonRequestBehavior.AllowGet);
        }
    }
}