-- ===================================================================== --
--  VAS_107 Create Order bottom panel - AD_Message seed (23-Sep-2026)     --
--                                                                       --
--  Purpose : Every caption / message the panel shows on the Sales       --
--            Order, Purchase Order and Sales Quotation screens, so none  --
--            renders as a raw or [bracketed] key. Until a key exists the --
--            panel falls back to the English default compiled into it.   --
--                                                                       --
--  Safe to re-run: every statement is guarded - a key that already      --
--  exists is left exactly as it is and nothing is duplicated.           --
--  Portable across Oracle and PostgreSQL (same pattern as                --
--  VAS_OverviewPanels_MessageCodes.sql: CURRENT_TIMESTAMP, no DUAL,      --
--  HAVING NOT EXISTS so a present key inserts no row at all).            --
--                                                                       --
--  File encoding is UTF-8 (the View-only note and two placeholders use   --
--  an en dash / ellipsis): run it with a UTF-8 client character set      --
--  (Oracle: NLS_LANG=.AL32UTF8; psql: \encoding UTF8).                   --
--                                                                       --
--  BEFORE RUNNING, confirm against your install:                         --
--    1. AD_Client_ID 0 / AD_Org_ID 0, CreatedBy / UpdatedBy 100.         --
--    2. EntityType 'U' (user maintained).                                --
--  Take a backup first; the AD_Sequence block at the end must run too.   --
-- ===================================================================== --
-- 1. VAS_107_Price
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_Price', 'Price', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_Price');

-- 2. VAS_107_Tax
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_Tax', 'Tax', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_Tax');

-- 3. VAS_107_Description
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_Description', 'Description', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_Description');

-- 4. VAS_107_TaxableAmt
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_TaxableAmt', 'Taxable Amount', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_TaxableAmt');

-- 5. VAS_107_GrpDimensions
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_GrpDimensions', 'Dimensions', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_GrpDimensions');

-- 6. VAS_107_GrpReferences
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_GrpReferences', 'References', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_GrpReferences');

-- 7. VAS_107_GrpContract
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_GrpContract', 'Contract', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_GrpContract');

-- 8. VAS_107_AdditionalInfo
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_AdditionalInfo', 'Additional Info', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_AdditionalInfo');

-- 9. VAS_107_More
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_More', 'More', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_More');

-- 10. VAS_107_NoAdditionalInfo
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_NoAdditionalInfo', 'No additional info for this line', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_NoAdditionalInfo');

-- 11. VAS_107_Done
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_Done', 'Done', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_Done');

-- 12. VAS_107_Close
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_Close', 'Close', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_Close');

-- 13. VAS_107_DocLockedViewOnly
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_DocLockedViewOnly', 'View only – this document is no longer editable.', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_DocLockedViewOnly');

-- 14. VAS_107_DocLockedNow
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_DocLockedNow', 'This {0} is no longer editable - the lines are now read-only', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_DocLockedNow');

-- 15. VAS_107_DocOrder
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_DocOrder', 'Order', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_DocOrder');

-- 16. VAS_107_DocQuotation
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_DocQuotation', 'Quotation', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_DocQuotation');

-- 17. VAS_107_Code
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_Code', 'Code', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_Code');

-- 18. VAS_107_GuaranteeDate
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_GuaranteeDate', 'Guarantee Date', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_GuaranteeDate');

-- 19. VAS_107_QtyOnHand
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_QtyOnHand', 'On Hand', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_QtyOnHand');

-- 20. VAS_107_AddProductChargeMsg
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_AddProductChargeMsg', 'Add product / charge', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_AddProductChargeMsg');

-- 21. VAS_107_AddProductCharge
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_AddProductCharge', 'Add product / charge…', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_AddProductCharge');

-- 22. VAS_107_NoBlanketItems
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_NoBlanketItems', 'No products or charges on the blanket order of this release', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_NoBlanketItems');

-- 23. VAS_107_NoOpenBlanketLine
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_NoOpenBlanketLine', 'This product / charge has no line on the blanket order', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_NoOpenBlanketLine');

-- 24. VAS_107_BlanketLineNotFound
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_BlanketLineNotFound', 'The blanket order line could not be read', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_BlanketLineNotFound');

-- 25. VAS_107_UnsavedTitle
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_UnsavedTitle', 'Unsaved changes', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_UnsavedTitle');

-- 26. VAS_107_UnsavedRefresh
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_UnsavedRefresh', 'You have unsaved line changes. Save them before refreshing?', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_UnsavedRefresh');

-- 27. VAS_107_Save
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_Save', 'Save', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_Save');

-- 28. VAS_107_Discard
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_Discard', 'Discard', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_Discard');

-- 29. VAS_107_Cancel
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_Cancel', 'Cancel', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_Cancel');

-- 30. VAS_107_NothingToUndo
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_NothingToUndo', 'Nothing to undo', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_NothingToUndo');

-- 31. VAS_107_UndoChanges
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_UndoChanges', 'Undo changes', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_UndoChanges');

-- 32. VAS_107_UndoNewLine
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_UndoNewLine', 'Undo (remove line)', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_UndoNewLine');

-- 33. VAS_107_FieldRequired
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_FieldRequired', 'Required', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_FieldRequired');

-- 34. VAS_107_SelectTax
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_SelectTax', 'Select tax…', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_SelectTax');

-- 35. VAS_107_ShowMore
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_ShowMore', 'Show More', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_ShowMore');

-- 36. VAS_107_ShowLess
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_107_ShowLess', 'Show Less', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_107_ShowLess');

-- --------------------------------------------------------------------- --
--  Translation rows, one per system language, seeded with the English    --
--  text and IsTranslated = 'N' so a translator can see what is pending.  --
-- --------------------------------------------------------------------- --
INSERT INTO AD_Message_Trl (AD_Message_ID, AD_Language, AD_Client_ID, AD_Org_ID,
        IsActive, Created, CreatedBy, Updated, UpdatedBy, MsgText, IsTranslated)
SELECT m.AD_Message_ID, l.AD_Language, 0, 0,
       'Y', CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, m.MsgText, 'N'
  FROM AD_Message m
 CROSS JOIN AD_Language l
 WHERE m.Value IN (
           'VAS_107_Price',
           'VAS_107_Tax',
           'VAS_107_Description',
           'VAS_107_TaxableAmt',
           'VAS_107_GrpDimensions',
           'VAS_107_GrpReferences',
           'VAS_107_GrpContract',
           'VAS_107_AdditionalInfo',
           'VAS_107_More',
           'VAS_107_NoAdditionalInfo',
           'VAS_107_Done',
           'VAS_107_Close',
           'VAS_107_DocLockedViewOnly',
           'VAS_107_DocLockedNow',
           'VAS_107_DocOrder',
           'VAS_107_DocQuotation',
           'VAS_107_Code',
           'VAS_107_GuaranteeDate',
           'VAS_107_QtyOnHand',
           'VAS_107_AddProductChargeMsg',
           'VAS_107_AddProductCharge',
           'VAS_107_NoBlanketItems',
           'VAS_107_NoOpenBlanketLine',
           'VAS_107_BlanketLineNotFound',
           'VAS_107_UnsavedTitle',
           'VAS_107_UnsavedRefresh',
           'VAS_107_Save',
           'VAS_107_Discard',
           'VAS_107_Cancel',
           'VAS_107_NothingToUndo',
           'VAS_107_UndoChanges',
           'VAS_107_UndoNewLine',
           'VAS_107_FieldRequired',
           'VAS_107_SelectTax',
           'VAS_107_ShowMore',
           'VAS_107_ShowLess'
       )
   AND COALESCE(l.IsActive, 'Y') = 'Y'
   AND COALESCE(l.IsSystemLanguage, 'N') = 'Y'
   AND NOT EXISTS (SELECT 1 FROM AD_Message_Trl t
                    WHERE t.AD_Message_ID = m.AD_Message_ID
                      AND t.AD_Language   = l.AD_Language);

-- --------------------------------------------------------------------- --
--  Keep the id generator ahead of what we just inserted.                 --
-- --------------------------------------------------------------------- --
UPDATE AD_Sequence
   SET CurrentNext = (SELECT MAX(AD_Message_ID) + 1 FROM AD_Message)
 WHERE Name = 'AD_Message'
   AND CurrentNext <= (SELECT MAX(AD_Message_ID) FROM AD_Message);

COMMIT;
