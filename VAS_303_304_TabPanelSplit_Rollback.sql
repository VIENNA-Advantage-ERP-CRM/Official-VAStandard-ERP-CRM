-- ===================================================================== --
--  ROLLBACK of VAS_303_304_TabPanelSplit.sql (24-Sep-2026)              --
--                                                                       --
--  Points the Sales Order and Purchase Order windows back to            --
--  VAS.VAS_107_CreateOrderBottomPanel:                                  --
--    1. re-activates the VAS_107 row on every tab that carries a        --
--       VAS_303 / VAS_304 panel,                                        --
--    2. then deletes the VAS_303 / VAS_304 rows on those tabs.          --
--  Sales Quotation is not touched (it never left VAS_107).               --
--                                                                       --
--  Safe to re-run. A VAS_303 / VAS_304 row is deleted only where the    --
--  tab's VAS_107 row exists and is active again, so no tab is ever left --
--  without its panel. Portable across Oracle and PostgreSQL.            --
-- ===================================================================== --

-- 1. VAS_107 back on the tabs that carry the new panels
UPDATE AD_TabPanel
   SET IsActive = 'Y', Updated = CURRENT_TIMESTAMP, UpdatedBy = 100
 WHERE Classname LIKE '%VAS\_107\_CreateOrderBottomPanel' ESCAPE '\'
   AND IsActive = 'N'
   AND AD_Tab_ID IN (SELECT n.AD_Tab_ID FROM AD_TabPanel n
                      WHERE n.Classname LIKE '%VAS\_303\_PurchaseOrderBottom' ESCAPE '\'
                         OR n.Classname LIKE '%VAS\_304\_SalesOrderBottom' ESCAPE '\');

-- 2. Remove the VAS_303 / VAS_304 registrations
DELETE FROM AD_TabPanel
 WHERE (Classname LIKE '%VAS\_303\_PurchaseOrderBottom' ESCAPE '\'
     OR Classname LIKE '%VAS\_304\_SalesOrderBottom' ESCAPE '\')
   AND EXISTS (SELECT 1 FROM AD_TabPanel o
                WHERE o.AD_Tab_ID = AD_TabPanel.AD_Tab_ID
                  AND o.IsActive = 'Y'
                  AND o.Classname LIKE '%VAS\_107\_CreateOrderBottomPanel' ESCAPE '\');

COMMIT;

-- POST-CHECK (read only): no VAS_303 / VAS_304 rows left; VAS_107 active on
-- Sales Order, Purchase Order and Sales Quotation.
-- SELECT w.Name AS WindowName, t.Name AS TabName, tp.Classname, tp.IsActive
--   FROM AD_TabPanel tp
--   JOIN AD_Tab t    ON t.AD_Tab_ID    = tp.AD_Tab_ID
--   JOIN AD_Window w ON w.AD_Window_ID = t.AD_Window_ID
--  WHERE tp.Classname LIKE '%VAS\_107\_CreateOrderBottomPanel' ESCAPE '\'
--     OR tp.Classname LIKE '%VAS\_303\_PurchaseOrderBottom' ESCAPE '\'
--     OR tp.Classname LIKE '%VAS\_304\_SalesOrderBottom' ESCAPE '\'
--  ORDER BY w.Name, t.SeqNo;
