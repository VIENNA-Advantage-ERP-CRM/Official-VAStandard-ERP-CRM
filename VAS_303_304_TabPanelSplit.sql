-- ===================================================================== --
--  VAS_303 / VAS_304 - split of the VAS_107 order bottom panel          --
--  (24-Sep-2026)                                                        --
--                                                                       --
--  Purpose : Sales Order    -> VAS.VAS_304_SalesOrderBottom             --
--            Purchase Order -> VAS.VAS_303_PurchaseOrderBottom          --
--            Sales Quotation stays on VAS.VAS_107_CreateOrderBottomPanel --
--            (its AD_TabPanel row is not touched by this script).       --
--                                                                       --
--  How     : for every tab of the Sales Order / Purchase Order window   --
--            that carries the VAS_107 panel, a NEW AD_TabPanel row is   --
--            created as a copy of that row (same Name, SeqNo, IsDefault,--
--            IconPath, ExtraInfo, TabPanelAlignment, client / org) with --
--            the new Classname, and the VAS_107 row on THAT tab only is --
--            set IsActive = 'N'. Nothing is deleted, so the rollback    --
--            script (VAS_303_304_TabPanelSplit_Rollback.sql) restores   --
--            the previous mapping exactly.                              --
--                                                                       --
--  Safe to re-run: the insert skips a tab that already has the new      --
--  panel, and a VAS_107 row is deactivated only where its replacement   --
--  exists and is active - no tab is ever left without its panel.        --
--  Portable across Oracle and PostgreSQL (same pattern as               --
--  VAS_107_MessageCodes.sql: CURRENT_TIMESTAMP, no DUAL).               --
--                                                                       --
--  BEFORE RUNNING, confirm against your install:                         --
--    1. Run the PRE-CHECK below. It must list the VAS_107 rows on the    --
--       VAS_SalesOrder and VAS_PurchaseOrder windows (and, separately,   --
--       VAS_SalesQuotation, which this script leaves alone). If your     --
--       Sales / Purchase Order windows carry other names, change the two --
--       window names in sections 1 and 2 (and in the rollback).          --
--    2. CreatedBy / UpdatedBy 100.                                       --
--    3. If AD_TabPanel on your install has further NOT NULL columns      --
--       (e.g. an Export_ID / UUID column), add them to both INSERTs -    --
--       the insert fails loudly rather than guessing.                    --
--  Take a backup first; the AD_Sequence block at the end must run too.   --
-- ===================================================================== --

-- --------------------------------------------------------------------- --
--  PRE-CHECK (read only)                                                --
-- --------------------------------------------------------------------- --
-- SELECT w.Name AS WindowName, t.Name AS TabName, tp.AD_TabPanel_ID,
--        tp.AD_Tab_ID, tp.Classname, tp.IsActive, tp.SeqNo, tp.IsDefault,
--        tp.TabPanelAlignment
--   FROM AD_TabPanel tp
--   JOIN AD_Tab t    ON t.AD_Tab_ID    = tp.AD_Tab_ID
--   JOIN AD_Window w ON w.AD_Window_ID = t.AD_Window_ID
--  WHERE tp.Classname LIKE '%VAS\_107\_CreateOrderBottomPanel' ESCAPE '\'
--  ORDER BY w.Name, t.SeqNo;

-- --------------------------------------------------------------------- --
--  1. Purchase Order -> VAS_303_PurchaseOrderBottom                     --
-- --------------------------------------------------------------------- --
INSERT INTO AD_TabPanel (AD_TabPanel_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy,
        AD_Tab_ID, Name, Classname, SeqNo, IsDefault, IconPath, ExtraInfo, TabPanelAlignment)
SELECT (SELECT COALESCE(MAX(x.AD_TabPanel_ID), 0) FROM AD_TabPanel x)
         + ROW_NUMBER() OVER (ORDER BY tp.AD_TabPanel_ID),
       tp.AD_Client_ID, tp.AD_Org_ID, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100,
       tp.AD_Tab_ID, tp.Name,
       REPLACE(tp.Classname, 'VAS_107_CreateOrderBottomPanel', 'VAS_303_PurchaseOrderBottom'),
       tp.SeqNo, tp.IsDefault, tp.IconPath, tp.ExtraInfo, tp.TabPanelAlignment
  FROM AD_TabPanel tp
  JOIN AD_Tab t    ON t.AD_Tab_ID    = tp.AD_Tab_ID
  JOIN AD_Window w ON w.AD_Window_ID = t.AD_Window_ID
 WHERE w.Name = 'VAS_PurchaseOrder'
   AND tp.Classname LIKE '%VAS\_107\_CreateOrderBottomPanel' ESCAPE '\'
   AND NOT EXISTS (SELECT 1 FROM AD_TabPanel n
                    WHERE n.AD_Tab_ID = tp.AD_Tab_ID
                      AND n.Classname LIKE '%VAS\_303\_PurchaseOrderBottom' ESCAPE '\');

UPDATE AD_TabPanel
   SET IsActive = 'N', Updated = CURRENT_TIMESTAMP, UpdatedBy = 100
 WHERE Classname LIKE '%VAS\_107\_CreateOrderBottomPanel' ESCAPE '\'
   AND IsActive = 'Y'
   AND AD_Tab_ID IN (SELECT t.AD_Tab_ID
                       FROM AD_Tab t
                       JOIN AD_Window w ON w.AD_Window_ID = t.AD_Window_ID
                      WHERE w.Name = 'VAS_PurchaseOrder')
   AND EXISTS (SELECT 1 FROM AD_TabPanel n
                WHERE n.AD_Tab_ID = AD_TabPanel.AD_Tab_ID
                  AND n.IsActive = 'Y'
                  AND n.Classname LIKE '%VAS\_303\_PurchaseOrderBottom' ESCAPE '\');

-- --------------------------------------------------------------------- --
--  2. Sales Order -> VAS_304_SalesOrderBottom                           --
-- --------------------------------------------------------------------- --
INSERT INTO AD_TabPanel (AD_TabPanel_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy,
        AD_Tab_ID, Name, Classname, SeqNo, IsDefault, IconPath, ExtraInfo, TabPanelAlignment)
SELECT (SELECT COALESCE(MAX(x.AD_TabPanel_ID), 0) FROM AD_TabPanel x)
         + ROW_NUMBER() OVER (ORDER BY tp.AD_TabPanel_ID),
       tp.AD_Client_ID, tp.AD_Org_ID, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100,
       tp.AD_Tab_ID, tp.Name,
       REPLACE(tp.Classname, 'VAS_107_CreateOrderBottomPanel', 'VAS_304_SalesOrderBottom'),
       tp.SeqNo, tp.IsDefault, tp.IconPath, tp.ExtraInfo, tp.TabPanelAlignment
  FROM AD_TabPanel tp
  JOIN AD_Tab t    ON t.AD_Tab_ID    = tp.AD_Tab_ID
  JOIN AD_Window w ON w.AD_Window_ID = t.AD_Window_ID
 WHERE w.Name = 'VAS_SalesOrder'
   AND tp.Classname LIKE '%VAS\_107\_CreateOrderBottomPanel' ESCAPE '\'
   AND NOT EXISTS (SELECT 1 FROM AD_TabPanel n
                    WHERE n.AD_Tab_ID = tp.AD_Tab_ID
                      AND n.Classname LIKE '%VAS\_304\_SalesOrderBottom' ESCAPE '\');

UPDATE AD_TabPanel
   SET IsActive = 'N', Updated = CURRENT_TIMESTAMP, UpdatedBy = 100
 WHERE Classname LIKE '%VAS\_107\_CreateOrderBottomPanel' ESCAPE '\'
   AND IsActive = 'Y'
   AND AD_Tab_ID IN (SELECT t.AD_Tab_ID
                       FROM AD_Tab t
                       JOIN AD_Window w ON w.AD_Window_ID = t.AD_Window_ID
                      WHERE w.Name = 'VAS_SalesOrder')
   AND EXISTS (SELECT 1 FROM AD_TabPanel n
                WHERE n.AD_Tab_ID = AD_TabPanel.AD_Tab_ID
                  AND n.IsActive = 'Y'
                  AND n.Classname LIKE '%VAS\_304\_SalesOrderBottom' ESCAPE '\');

-- --------------------------------------------------------------------- --
--  Keep the id generator ahead of what we just inserted.                 --
-- --------------------------------------------------------------------- --
UPDATE AD_Sequence
   SET CurrentNext = (SELECT MAX(AD_TabPanel_ID) + 1 FROM AD_TabPanel)
 WHERE Name = 'AD_TabPanel'
   AND CurrentNext <= (SELECT MAX(AD_TabPanel_ID) FROM AD_TabPanel);

COMMIT;

-- --------------------------------------------------------------------- --
--  POST-CHECK (read only): exactly one ACTIVE panel of this family per   --
--  tab - VAS_303 on Purchase Order, VAS_304 on Sales Order, VAS_107 on   --
--  Sales Quotation.                                                      --
-- --------------------------------------------------------------------- --
-- SELECT w.Name AS WindowName, t.Name AS TabName, tp.Classname, tp.IsActive
--   FROM AD_TabPanel tp
--   JOIN AD_Tab t    ON t.AD_Tab_ID    = tp.AD_Tab_ID
--   JOIN AD_Window w ON w.AD_Window_ID = t.AD_Window_ID
--  WHERE tp.Classname LIKE '%VAS\_107\_CreateOrderBottomPanel' ESCAPE '\'
--     OR tp.Classname LIKE '%VAS\_303\_PurchaseOrderBottom' ESCAPE '\'
--     OR tp.Classname LIKE '%VAS\_304\_SalesOrderBottom' ESCAPE '\'
--  ORDER BY w.Name, t.SeqNo, tp.IsActive DESC;
