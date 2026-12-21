/********************************************************
 * Module Name    : VAS
 * Purpose        : Related product (M_RelatedProduct): sales order accessories (type C) keep the stock item
 *                  that a production order issues for a non-stocked "with unit" label product
 * Class Used     : MRelatedProduct
 * Chronological Development
 * VAI147         27-Nov-2026
 ******************************************************/

using System;
using System.Data;
using System.Data.SqlClient;
using VAdvantage.DataBase;
using VAdvantage.Logging;
using VAdvantage.Utility;

namespace VAdvantage.Model
{
    public class MRelatedProduct : X_M_RelatedProduct
    {
        /// <summary>Related product type: Accessories</summary>
        public const string RELATEDPRODUCTTYPE_Accessories = "C";

        private static VLogger _log = VLogger.GetVLogger(typeof(MRelatedProduct).FullName);

        /// <summary>
        /// Standard Constructor
        /// </summary>
        /// <param name="ctx">Context</param>
        /// <param name="M_RelatedProduct_ID">ID</param>
        /// <param name="trxName">Transaction</param>
        public MRelatedProduct(Ctx ctx, int M_RelatedProduct_ID, Trx trxName)
            : base(ctx, M_RelatedProduct_ID, trxName)
        {
        }

        /// <summary>
        /// Load Constructor
        /// </summary>
        /// <param name="ctx">Context</param>
        /// <param name="dr">Data row</param>
        /// <param name="trxName">Transaction</param>
        public MRelatedProduct(Ctx ctx, DataRow dr, Trx trxName)
            : base(ctx, dr, trxName)
        {
        }

        /// <summary>
        /// Before Save: keeps the Stocked flag of the related product and checks the stock item of an accessory
        /// </summary>
        /// <param name="newRecord">New record</param>
        /// <returns>true when it can be saved</returns>
        protected override bool BeforeSave(bool newRecord)
        {
            // Columns are added by the dictionary script of this release
            if (Get_ColumnIndex("VAS_IsStocked") < 0 || Get_ColumnIndex("VAS_ProductionItem_ID") < 0)
            {
                return true;
            }

            // Stocked flag of the related product (also set by the callout): decides whether the stock item is shown
            MProduct related = MProduct.Get(GetCtx(), GetRelatedProduct_ID());
            bool relatedStocked = related != null && related.IsStocked();
            Set_Value("VAS_IsStocked", relatedStocked);

            int productionItemId = Util.GetValueOfInt(Get_Value("VAS_ProductionItem_ID"));

            // S3: only a non-stocked accessory has a stock item for production
            if (!RELATEDPRODUCTTYPE_Accessories.Equals(GetRelatedProductType()) || relatedStocked)
            {
                if (productionItemId > 0)
                {
                    Set_Value("VAS_ProductionItem_ID", null);
                    productionItemId = 0;
                }
            }
            // S1: a non-stocked accessory needs the stock item the production order issues
            else if (productionItemId == 0)
            {
                log.SaveError("VAS_ProductionItemRequired", "");
                return false;
            }
            // S2: the stock item must be an active, stocked item (so never a "with unit" label product)
            else if (newRecord || Is_ValueChanged("VAS_ProductionItem_ID"))
            {
                MProduct item = MProduct.Get(GetCtx(), productionItemId);
                if (item == null || !item.IsActive() || !item.IsStocked()
                    || !MProduct.PRODUCTTYPE_Item.Equals(item.GetProductType()))
                {
                    log.SaveError("VAS_ProductionItemNotStocked", "");
                    return false;
                }
            }

            // S4: a mapping used on sales orders keeps its stock item and products
            if (!newRecord && (Is_ValueChanged("VAS_ProductionItem_ID") || Is_ValueChanged("RelatedProduct_ID")
                || Is_ValueChanged("M_Product_ID") || Is_ValueChanged("RelatedProductType"))
                && RELATEDPRODUCTTYPE_Accessories.Equals(Util.GetValueOfString(Get_ValueOld("RelatedProductType")))
                && IsUsedOnOrder(Util.GetValueOfInt(Get_ValueOld("M_Product_ID")), Util.GetValueOfInt(Get_ValueOld("RelatedProduct_ID"))))
            {
                log.SaveError("VAS_AccessoryMappingLocked", "");
                return false;
            }
            return true;
        }

        /// <summary>
        /// Before Delete: an accessory used on sales orders cannot be deleted (it can be deactivated)
        /// </summary>
        /// <returns>true when it can be deleted</returns>
        protected override bool BeforeDelete()
        {
            if (RELATEDPRODUCTTYPE_Accessories.Equals(GetRelatedProductType())
                && Get_ColumnIndex("VAS_ProductionItem_ID") >= 0
                && IsUsedOnOrder(GetM_Product_ID(), GetRelatedProduct_ID()))
            {
                log.SaveError("VAS_AccessoryMappingLocked", "");
                return false;
            }
            return true;
        }

        /// <summary>
        /// Is the accessory used on an order line linked to a main line of the main product (order not voided or reversed)
        /// </summary>
        /// <param name="mainProductId">Main product</param>
        /// <param name="accessoryProductId">Accessory product</param>
        /// <returns>true when used</returns>
        private bool IsUsedOnOrder(int mainProductId, int accessoryProductId)
        {
            if (mainProductId == 0 || accessoryProductId == 0)
            {
                return false;
            }
            // Starts from the accessory product (indexed); the main line is read by its key
            string sql = @"SELECT COUNT(1) FROM C_OrderLine acc
                           INNER JOIN C_OrderLine m ON (m.C_OrderLine_ID=acc.VAS_MainOrderLine_ID)
                           INNER JOIN C_Order o ON (o.C_Order_ID=acc.C_Order_ID)
                           WHERE acc.M_Product_ID=@accessory AND m.M_Product_ID=@main AND o.DocStatus NOT IN ('VO','RE')";
            SqlParameter[] param = new SqlParameter[]
            {
                new SqlParameter("@accessory", accessoryProductId),
                new SqlParameter("@main", mainProductId)
            };
            return Util.GetValueOfInt(DB.ExecuteScalar(sql, param, Get_Trx())) > 0;
        }
    }
}
