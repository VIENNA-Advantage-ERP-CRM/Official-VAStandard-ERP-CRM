-- ===================================================================== --
--  VAS overview tab panels - AD_Message seed                            --
--                                                                       --
--  Purpose : Seeds the message codes the overview panels added on        --
--            2026-08-20/21 across VAS_092, VAS_098 - VAS_104, VAS_106    --
--            and VAS_190, plus VAS_092's 2026-08-24 Send Invoice button  --
--            and its "Email Sent" order-progress state (keys 81 - 83),   --
--            and VAS_106's Send Invoice button and header "Email Sent"   --
--            badge (keys 84 - 86).                                       --
--            Until these exist every one of them falls back              --
--            to the English default compiled into the panel, so the UI   --
--            reads correctly either way - this makes the text            --
--            translatable and editable from the Message window.          --
--                                                                        --
--  Safe to re-run: every statement is guarded, so a key that already     --
--  exists is left exactly as it is and nothing is duplicated.            --
--                                                                        --
--  Portable across Oracle and PostgreSQL:                                --
--    * CURRENT_TIMESTAMP, not SYSDATE / now()                            --
--    * no FROM DUAL - the id comes from an aggregate over AD_Message     --
--    * the "already there?" test is a HAVING, not a WHERE: with an       --
--      aggregate and no GROUP BY, a WHERE that matches nothing still     --
--      returns one row (a NULL id), which would insert a broken record.  --
--      HAVING returns no row at all, which is what "skip it" means.      --
--                                                                        --
--  BEFORE RUNNING, confirm these two against your install:               --
--    1. AD_Client_ID 0 / AD_Org_ID 0 - dictionary scope, which is where  --
--       the existing VAS_* messages live. Change if yours are tenanted.  --
--       CreatedBy / UpdatedBy 100 is SuperUser.                          --
--    2. EntityType 'U' (user maintained). 'D' would mark them as         --
--       dictionary rows, which a platform migration may overwrite.       --
--                                                                        --
--  Run the AD_Sequence block at the end, and take a backup first.        --
-- ===================================================================== --
-- 1. VAS_092_ExclTaxFreight
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_092_ExclTaxFreight', 'Exclusive Taxes', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_092_ExclTaxFreight');

-- 2. VAS_092_TagAppointment
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_092_TagAppointment', 'Meeting', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_092_TagAppointment');

-- 3. VAS_092_TagTask
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_092_TagTask', 'Task', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_092_TagTask');

-- 4. VAS_092_TagCall
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_092_TagCall', 'Call', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_092_TagCall');

-- 5. VAS_092_TagLetter
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_092_TagLetter', 'Letter', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_092_TagLetter');

-- 6. VAS_092_ActCancelled
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_092_ActCancelled', 'Cancelled', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_092_ActCancelled');

-- 7. VAS_092_ActCompleted
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_092_ActCompleted', 'Completed', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_092_ActCompleted');

-- 8. VAS_098_Received
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_098_Received', 'Received', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_098_Received');

-- 9. VAS_098_ReceivedOfOrdered
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_098_ReceivedOfOrdered', 'Received of ordered', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_098_ReceivedOfOrdered');

-- 10. VAS_098_BlanketSalesOrder
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_098_BlanketSalesOrder', 'Blanket Sales Order', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_098_BlanketSalesOrder');

-- 11. VAS_098_ActAppointment
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_098_ActAppointment', 'Meeting', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_098_ActAppointment');

-- 12. VAS_098_ActTask
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_098_ActTask', 'Task', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_098_ActTask');

-- 13. VAS_098_ActCall
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_098_ActCall', 'Call', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_098_ActCall');

-- 14. VAS_098_ActLetter
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_098_ActLetter', 'Letter', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_098_ActLetter');

-- 15. VAS_098_ActCancelled
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_098_ActCancelled', 'Cancelled', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_098_ActCancelled');

-- 16. VAS_098_ActCompleted
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_098_ActCompleted', 'Completed', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_098_ActCompleted');

-- 17. VAS_099_TagAppointment
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_099_TagAppointment', 'Meeting', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_099_TagAppointment');

-- 18. VAS_099_TagTask
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_099_TagTask', 'Task', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_099_TagTask');

-- 19. VAS_099_TagCall
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_099_TagCall', 'Call', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_099_TagCall');

-- 20. VAS_099_TagLetter
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_099_TagLetter', 'Letter', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_099_TagLetter');

-- 21. VAS_099_ActCancelled
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_099_ActCancelled', 'Cancelled', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_099_ActCancelled');

-- 22. VAS_099_ActCompleted2
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_099_ActCompleted2', 'Completed', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_099_ActCompleted2');

-- 23. VAS_100_MovementDate
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_100_MovementDate', 'Movement Date', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_100_MovementDate');

-- 24. VAS_100_StageInProgress
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_100_StageInProgress', 'In Progress', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_100_StageInProgress');

-- 25. VAS_100_StagePosted
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_100_StagePosted', 'Posted', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_100_StagePosted');

-- 26. VAS_100_StageInvoiced
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_100_StageInvoiced', 'Invoiced', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_100_StageInvoiced');

-- 27. VAS_100_TagAppointment
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_100_TagAppointment', 'Meeting', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_100_TagAppointment');

-- 28. VAS_100_TagTask
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_100_TagTask', 'Task', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_100_TagTask');

-- 29. VAS_100_TagCall
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_100_TagCall', 'Call', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_100_TagCall');

-- 30. VAS_100_TagLetter
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_100_TagLetter', 'Letter', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_100_TagLetter');

-- 31. VAS_100_ActCancelled
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_100_ActCancelled', 'Cancelled', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_100_ActCancelled');

-- 32. VAS_100_ActDone
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_100_ActDone', 'Completed', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_100_ActDone');

-- 33. VAS_101_TagAppointment
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_101_TagAppointment', 'Meeting', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_101_TagAppointment');

-- 34. VAS_101_TagTask
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_101_TagTask', 'Task', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_101_TagTask');

-- 35. VAS_101_TagCall
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_101_TagCall', 'Call', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_101_TagCall');

-- 36. VAS_101_TagLetter
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_101_TagLetter', 'Letter', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_101_TagLetter');

-- 37. VAS_101_ActCancelled
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_101_ActCancelled', 'Cancelled', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_101_ActCancelled');

-- 38. VAS_101_ActDone
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_101_ActDone', 'Completed', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_101_ActDone');

-- 39. VAS_102_TagAppointment
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_102_TagAppointment', 'Meeting', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_102_TagAppointment');

-- 40. VAS_102_TagTask
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_102_TagTask', 'Task', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_102_TagTask');

-- 41. VAS_102_TagCall
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_102_TagCall', 'Call', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_102_TagCall');

-- 42. VAS_102_TagLetter
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_102_TagLetter', 'Letter', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_102_TagLetter');

-- 43. VAS_102_ActCancelled
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_102_ActCancelled', 'Cancelled', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_102_ActCancelled');

-- 44. VAS_102_ActDone
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_102_ActDone', 'Completed', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_102_ActDone');

-- 45. VAS_103_TagAppointment
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_TagAppointment', 'Meeting', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_TagAppointment');

-- 46. VAS_103_TagTask
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_TagTask', 'Task', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_TagTask');

-- 47. VAS_103_TagCall
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_TagCall', 'Call', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_TagCall');

-- 48. VAS_103_TagLetter
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_TagLetter', 'Letter', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_TagLetter');

-- 49. VAS_103_TagEmail
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_TagEmail', 'Email', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_TagEmail');

-- 50. VAS_103_ActCancelled
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_ActCancelled', 'Cancelled', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_ActCancelled');

-- 51. VAS_103_ActDone
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_ActDone', 'Completed', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_ActDone');

-- 52. VAS_103_NoSubject
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_NoSubject', '(no subject)', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_NoSubject');

-- 53. VAS_103_ShowMailBody
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_ShowMailBody', 'Click to read the message', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_ShowMailBody');

-- 54. VAS_103_MailFrom
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_MailFrom', 'From:', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_MailFrom');

-- 55. VAS_103_MailTo
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_MailTo', 'To:', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_MailTo');

-- 56. VAS_103_MailCc
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_MailCc', 'Cc:', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_MailCc');

-- 57. VAS_103_MailBcc
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_103_MailBcc', 'Bcc:', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_103_MailBcc');

-- 58. VAS_104_TagAppointment
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_TagAppointment', 'Meeting', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_TagAppointment');

-- 59. VAS_104_TagTask
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_TagTask', 'Task', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_TagTask');

-- 60. VAS_104_TagCall
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_TagCall', 'Call', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_TagCall');

-- 61. VAS_104_TagLetter
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_TagLetter', 'Letter', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_TagLetter');

-- 62. VAS_104_TagEmail
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_TagEmail', 'Email', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_TagEmail');

-- 63. VAS_104_ActCancelled
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_ActCancelled', 'Cancelled', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_ActCancelled');

-- 64. VAS_104_ActDone
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_ActDone', 'Completed', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_ActDone');

-- 65. VAS_104_NoSubject
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_NoSubject', '(no subject)', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_NoSubject');

-- 66. VAS_104_ShowMailBody
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_ShowMailBody', 'Click to read the message', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_ShowMailBody');

-- 67. VAS_104_MailFrom
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_MailFrom', 'From:', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_MailFrom');

-- 68. VAS_104_MailTo
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_MailTo', 'To:', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_MailTo');

-- 69. VAS_104_MailCc
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_MailCc', 'Cc:', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_MailCc');

-- 70. VAS_104_MailBcc
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_104_MailBcc', 'Bcc:', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_104_MailBcc');

-- 71. VAS_106_ExclTax
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_ExclTax', 'Exclusive Taxes', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_ExclTax');

-- 72. VAS_106_FullyDelivered
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_FullyDelivered', 'Fully delivered', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_FullyDelivered');

-- 73. VAS_106_PartiallyDelivered
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_PartiallyDelivered', 'Partially delivered', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_PartiallyDelivered');

-- 74. VAS_106_ReadyToShip
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_ReadyToShip', 'Ready to ship', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_ReadyToShip');

-- 75. VAS_106_TagAppointment
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_TagAppointment', 'Meeting', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_TagAppointment');

-- 76. VAS_106_TagTask
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_TagTask', 'Task', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_TagTask');

-- 77. VAS_106_TagCall
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_TagCall', 'Call', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_TagCall');

-- 78. VAS_106_TagLetter
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_TagLetter', 'Letter', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_TagLetter');

-- 79. VAS_190_TagLetter
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_190_TagLetter', 'Letter', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_190_TagLetter');

-- 80. VAS_190_TagCall
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_190_TagCall', 'Call', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_190_TagCall');

-- 81. VAS_092_SendInvoice
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_092_SendInvoice', 'Send Invoice', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_092_SendInvoice');

-- 82. VAS_092_EmailSent
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_092_EmailSent', 'Email Sent', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_092_EmailSent');

-- 83. VAS_092_ActionFailed
--     MsgType 'E': unlike every key above it this one is not a label but the
--     text of a failure the panel reports (the share form is unavailable, or
--     the window carries no print process to share from).
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_092_ActionFailed', 'The action could not be completed.', 'E', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_092_ActionFailed');

-- 84. VAS_106_SendInvoice
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_SendInvoice', 'Send Invoice', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_SendInvoice');

-- 85. VAS_106_EmailSent
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_EmailSent', 'Email Sent', 'I', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_EmailSent');

-- 86. VAS_106_ActionFailed
--     MsgType 'E', like VAS_092_ActionFailed above: the text of a failure the
--     panel reports, not a label.
INSERT INTO AD_Message (AD_Message_ID, AD_Client_ID, AD_Org_ID, IsActive,
        Created, CreatedBy, Updated, UpdatedBy, Value, MsgText, MsgType, EntityType)
SELECT COALESCE(MAX(AD_Message_ID), 0) + 1, 0, 0, 'Y',
       CURRENT_TIMESTAMP, 100, CURRENT_TIMESTAMP, 100, 'VAS_106_ActionFailed', 'The action could not be completed.', 'E', 'U'
  FROM AD_Message
HAVING NOT EXISTS (SELECT 1 FROM AD_Message x WHERE x.Value = 'VAS_106_ActionFailed');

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
           'VAS_092_ExclTaxFreight', 'VAS_092_TagAppointment', 'VAS_092_TagTask', 'VAS_092_TagCall',
           'VAS_092_TagLetter', 'VAS_092_ActCancelled', 'VAS_092_ActCompleted', 'VAS_098_Received',
           'VAS_098_ReceivedOfOrdered', 'VAS_098_BlanketSalesOrder', 'VAS_098_ActAppointment', 'VAS_098_ActTask',
           'VAS_098_ActCall', 'VAS_098_ActLetter', 'VAS_098_ActCancelled', 'VAS_098_ActCompleted',
           'VAS_099_TagAppointment', 'VAS_099_TagTask', 'VAS_099_TagCall', 'VAS_099_TagLetter',
           'VAS_099_ActCancelled', 'VAS_099_ActCompleted2', 'VAS_100_MovementDate', 'VAS_100_StageInProgress',
           'VAS_100_StagePosted', 'VAS_100_StageInvoiced', 'VAS_100_TagAppointment', 'VAS_100_TagTask',
           'VAS_100_TagCall', 'VAS_100_TagLetter', 'VAS_100_ActCancelled', 'VAS_100_ActDone',
           'VAS_101_TagAppointment', 'VAS_101_TagTask', 'VAS_101_TagCall', 'VAS_101_TagLetter',
           'VAS_101_ActCancelled', 'VAS_101_ActDone', 'VAS_102_TagAppointment', 'VAS_102_TagTask',
           'VAS_102_TagCall', 'VAS_102_TagLetter', 'VAS_102_ActCancelled', 'VAS_102_ActDone',
           'VAS_103_TagAppointment', 'VAS_103_TagTask', 'VAS_103_TagCall', 'VAS_103_TagLetter',
           'VAS_103_TagEmail', 'VAS_103_ActCancelled', 'VAS_103_ActDone', 'VAS_103_NoSubject',
           'VAS_103_ShowMailBody', 'VAS_103_MailFrom', 'VAS_103_MailTo', 'VAS_103_MailCc',
           'VAS_103_MailBcc', 'VAS_104_TagAppointment', 'VAS_104_TagTask', 'VAS_104_TagCall',
           'VAS_104_TagLetter', 'VAS_104_TagEmail', 'VAS_104_ActCancelled', 'VAS_104_ActDone',
           'VAS_104_NoSubject', 'VAS_104_ShowMailBody', 'VAS_104_MailFrom', 'VAS_104_MailTo',
           'VAS_104_MailCc', 'VAS_104_MailBcc', 'VAS_106_ExclTax', 'VAS_106_FullyDelivered',
           'VAS_106_PartiallyDelivered', 'VAS_106_ReadyToShip', 'VAS_106_TagAppointment', 'VAS_106_TagTask',
           'VAS_106_TagCall', 'VAS_106_TagLetter', 'VAS_190_TagLetter', 'VAS_190_TagCall',
           'VAS_092_SendInvoice', 'VAS_092_EmailSent', 'VAS_092_ActionFailed',
           'VAS_106_SendInvoice', 'VAS_106_EmailSent', 'VAS_106_ActionFailed'
       )
   AND COALESCE(l.IsActive, 'Y') = 'Y'
   AND COALESCE(l.IsSystemLanguage, 'N') = 'Y'
   AND NOT EXISTS (SELECT 1 FROM AD_Message_Trl t
                    WHERE t.AD_Message_ID = m.AD_Message_ID
                      AND t.AD_Language   = l.AD_Language);

-- --------------------------------------------------------------------- --
--  Keep the id generator ahead of what we just inserted, so the next     --
--  dictionary insert cannot collide with these rows.                     --
-- --------------------------------------------------------------------- --
UPDATE AD_Sequence
   SET CurrentNext = (SELECT MAX(AD_Message_ID) + 1 FROM AD_Message)
 WHERE Name = 'AD_Message'
   AND CurrentNext <= (SELECT MAX(AD_Message_ID) FROM AD_Message);

COMMIT;
