-- ===================================================================== --
--  MailAttachment1 recipient columns - full address lists (09-Oct-2026) --
--                                                                       --
--  Problem : a mail sent to several people is STORED with its To / Cc / --
--            Bcc list cut after a fixed number of characters (seen: 50), --
--            so the product Activity feed (VAS_190), the history panel   --
--            and a Reply all show only the first addresses.              --
--  Cause   : PO.Set_Value trims every string to the column's             --
--            AD_Column.FieldLength before saving. The composer sends the --
--            whole list; the DICTIONARY length is what cuts it. No panel  --
--            code can restore what was never saved - mails already       --
--            stored stay cut; mails sent after this script are complete. --
--  Fix     : raise AD_Column.FieldLength of MailAddress, MailAddressCc   --
--            and MailAddressBcc to 2000, and widen the physical column   --
--            where it is narrower.                                       --
--                                                                       --
--  BEFORE RUNNING:                                                      --
--    1. Run the PRE-CHECK. It shows the dictionary length and the        --
--       physical length of each column.                                  --
--    2. Run section 1 only for a column whose PHYSICAL length is under   --
--       2000 (a FieldLength above the physical size makes every save of  --
--       a long list fail outright instead of trimming it).               --
--    3. Restart the application server (or reset the cache) afterwards - --
--       the column length is cached by the model layer.                  --
--  Take a backup first. Safe to re-run.                                  --
-- ===================================================================== --

-- --------------------------------------------------------------------- --
--  PRE-CHECK (read only)                                                --
-- --------------------------------------------------------------------- --
SELECT c.ColumnName, c.FieldLength, c.AD_Reference_ID
FROM AD_Column c
INNER JOIN AD_Table t ON (t.AD_Table_ID = c.AD_Table_ID)
WHERE UPPER(t.TableName) = 'MAILATTACHMENT1'
  AND UPPER(c.ColumnName) IN ('MAILADDRESS', 'MAILADDRESSCC', 'MAILADDRESSBCC', 'MAILADDRESSFROM');

-- Physical length - Oracle:
-- SELECT column_name, data_type, char_length FROM user_tab_columns
--  WHERE table_name = 'MAILATTACHMENT1'
--    AND column_name IN ('MAILADDRESS', 'MAILADDRESSCC', 'MAILADDRESSBCC');
-- Physical length - PostgreSQL:
-- SELECT column_name, data_type, character_maximum_length FROM information_schema.columns
--  WHERE table_name = 'mailattachment1'
--    AND column_name IN ('mailaddress', 'mailaddresscc', 'mailaddressbcc');

-- --------------------------------------------------------------------- --
--  1. PHYSICAL column - only where the pre-check shows under 2000        --
--     (uncomment the block for your database)                            --
-- --------------------------------------------------------------------- --
-- Oracle:
-- ALTER TABLE MailAttachment1 MODIFY (MailAddress    NVARCHAR2(2000));
-- ALTER TABLE MailAttachment1 MODIFY (MailAddressCc  NVARCHAR2(2000));
-- ALTER TABLE MailAttachment1 MODIFY (MailAddressBcc NVARCHAR2(2000));
-- PostgreSQL:
-- ALTER TABLE MailAttachment1 ALTER COLUMN MailAddress    TYPE VARCHAR(2000);
-- ALTER TABLE MailAttachment1 ALTER COLUMN MailAddressCc  TYPE VARCHAR(2000);
-- ALTER TABLE MailAttachment1 ALTER COLUMN MailAddressBcc TYPE VARCHAR(2000);

-- --------------------------------------------------------------------- --
--  2. DICTIONARY length                                                 --
-- --------------------------------------------------------------------- --
UPDATE AD_Column
   SET FieldLength = 2000,
       Updated     = CURRENT_TIMESTAMP,
       UpdatedBy   = 100
 WHERE AD_Table_ID = (SELECT t.AD_Table_ID FROM AD_Table t
                      WHERE UPPER(t.TableName) = 'MAILATTACHMENT1')
   AND UPPER(ColumnName) IN ('MAILADDRESS', 'MAILADDRESSCC', 'MAILADDRESSBCC')
   AND COALESCE(FieldLength, 0) < 2000;

COMMIT;
