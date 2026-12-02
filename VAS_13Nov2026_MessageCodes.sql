-- ===================================================================== --
--  VAS widget fixes - AllWidgetIssues.xlsx "Fail" rows (13 Nov 2026)     --
--  Branch  : VAS163-12Nov                                                 --
--                                                                         --
--  Adds the message keys the 13-Nov fixes use. Every widget falls back   --
--  to the English text when a key is missing; this makes them            --
--  translatable (and removes raw [KEY] labels on older builds).          --
--  Safe to re-run (guarded inserts). Portable across Oracle / PostgreSQL. --
--  BEFORE RUNNING confirm AD_Client_ID 0 / AD_Org_ID 0, CreatedBy 100     --
--  and EntityType 'U' match your install, and take a backup first.        --
-- ===================================================================== --
-- 1. VAS_271_DeliveryPartialChip
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_271_DeliveryPartialChip', 'Partial', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_271_DeliveryPartialChip');

-- 2. VAS_211_FullyReceived
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_211_FullyReceived', 'Fully Received', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_211_FullyReceived');

-- 3. VAS_203_LoadMore
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_203_LoadMore', 'Load more', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_203_LoadMore');

-- 4. VAS_305_Days
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_305_Days', 'days', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_305_Days');

-- 5. VAS_305_Attribute
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_305_Attribute', 'Attribute', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_305_Attribute');

-- 6. VAS_305_UOM
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_305_UOM', 'UOM', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_305_UOM');

-- 7. VAS_305_NoLines
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_305_NoLines', 'No lines on this requisition yet', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_305_NoLines');

-- 8. VAS_305_DocPO
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_305_DocPO', 'Purchase order', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_305_DocPO');

-- 9. VAS_305_DocBPO
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_305_DocBPO', 'Blanket purchase order', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_305_DocBPO');

-- 10. VAS_305_DocMT
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_305_DocMT', 'Material transfer', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_305_DocMT');

-- 11. VAS_305_DocIU
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_305_DocIU', 'Inventory use', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_305_DocIU');

-- 12. VAS_305_DocRFQ
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_305_DocRFQ', 'RFQ', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_305_DocRFQ');

-- 13. VAS_130_TV_ColQuantity
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_130_TV_ColQuantity', 'Qty', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_130_TV_ColQuantity');

-- 14. VAS_130_TV_ColUOM
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_130_TV_ColUOM', 'UOM', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_130_TV_ColUOM');

-- 15. VAS_131_TC_ColQuantity
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_131_TC_ColQuantity', 'Qty', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_131_TC_ColQuantity');

-- 16. VAS_131_TC_ColUOM
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_131_TC_ColUOM', 'UOM', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_131_TC_ColUOM');

-- Translation rows, one per system language, seeded with the English text.
INSERT INTO AD_Message_Trl (AD_Message_ID, AD_Language, AD_Client_ID, AD_Org_ID,
        IsActive, Created, CreatedBy, Updated, UpdatedBy, MsgText, IsTranslated)
SELECT m.AD_Message_ID, l.AD_Language, 0, 0,
       'Y', CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, m.MsgText, 'N'
  FROM AD_Message m
 CROSS JOIN AD_Language l
 WHERE m.Value IN ('VAS_271_DeliveryPartialChip',
                   'VAS_211_FullyReceived',
                   'VAS_203_LoadMore',
                   'VAS_305_Days',
                   'VAS_305_Attribute',
                   'VAS_305_UOM',
                   'VAS_305_NoLines',
                   'VAS_305_DocPO',
                   'VAS_305_DocBPO',
                   'VAS_305_DocMT',
                   'VAS_305_DocIU',
                   'VAS_305_DocRFQ',
                   'VAS_130_TV_ColQuantity',
                   'VAS_130_TV_ColUOM',
                   'VAS_131_TC_ColQuantity',
                   'VAS_131_TC_ColUOM')
   AND COALESCE(l.IsActive, 'Y') = 'Y'
   AND COALESCE(l.IsSystemLanguage, 'N') = 'Y'
   AND NOT EXISTS (SELECT 1 FROM AD_Message_Trl t
                    WHERE t.AD_Message_ID = m.AD_Message_ID
                      AND t.AD_Language   = l.AD_Language);

-- Keep the id generator ahead of what was just inserted.
UPDATE AD_Sequence
   SET CurrentNext = (SELECT MAX(AD_Message_ID) + 1 FROM AD_Message)
 WHERE Name = 'AD_Message'
   AND CurrentNext <= (SELECT MAX(AD_Message_ID) FROM AD_Message);

COMMIT;
