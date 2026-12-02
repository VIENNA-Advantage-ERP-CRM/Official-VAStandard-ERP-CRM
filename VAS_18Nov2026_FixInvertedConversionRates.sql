-- VAS163 2026-11-18: swap MultiplyRate / DivideRate on USD<->INR conversion rates entered the wrong way round
-- Client: Express (AD_Client_ID = 1000005)
-- Rule (1 USD is about 90 INR):
--   USD -> INR : MultiplyRate must be > 1  (wrong when MultiplyRate < 1, e.g. Multiply 0.0111 / Divide 90)
--   INR -> USD : MultiplyRate must be < 1  (wrong when MultiplyRate > 1, e.g. Multiply 90 / Divide 0.0111)
-- Rows found wrong during the 17-Nov analysis: 1000050, 1000054, 1000058, 1000059, 1000061
-- (plus their INR->USD counterparts if those are also inverted). Correct rows such as 1000051, 1000055, 1000063
-- are not touched because they do not match the condition.

-- 1) PREVIEW: rows that will be changed
SELECT r.C_Conversion_Rate_ID, cf.ISO_Code AS From_Cur, ct.ISO_Code AS To_Cur,
       r.MultiplyRate, r.DivideRate, r.ValidFrom, r.ValidTo, r.C_ConversionType_ID, r.AD_Org_ID
FROM   C_Conversion_Rate r
JOIN   C_Currency cf ON cf.C_Currency_ID = r.C_Currency_ID
JOIN   C_Currency ct ON ct.C_Currency_ID = r.C_Currency_ID_To
WHERE  r.AD_Client_ID = 1000005
AND  ( (cf.ISO_Code = 'USD' AND ct.ISO_Code = 'INR' AND r.MultiplyRate < 1)
    OR (cf.ISO_Code = 'INR' AND ct.ISO_Code = 'USD' AND r.MultiplyRate > 1) )
ORDER BY cf.ISO_Code, r.ValidFrom;

-- 2) BACKUP of exactly those rows (for rollback)
CREATE TABLE VAS_ConvRate_Bkp_18Nov2026 AS
SELECT r.*
FROM   C_Conversion_Rate r
JOIN   C_Currency cf ON cf.C_Currency_ID = r.C_Currency_ID
JOIN   C_Currency ct ON ct.C_Currency_ID = r.C_Currency_ID_To
WHERE  r.AD_Client_ID = 1000005
AND  ( (cf.ISO_Code = 'USD' AND ct.ISO_Code = 'INR' AND r.MultiplyRate < 1)
    OR (cf.ISO_Code = 'INR' AND ct.ISO_Code = 'USD' AND r.MultiplyRate > 1) );

-- 3) FIX: swap the two rates (Oracle uses the old values on the right-hand side, so a direct swap is safe)
UPDATE C_Conversion_Rate r
SET    r.MultiplyRate = r.DivideRate,
       r.DivideRate   = r.MultiplyRate,
       r.Updated      = SYSDATE
WHERE  r.C_Conversion_Rate_ID IN (SELECT b.C_Conversion_Rate_ID FROM VAS_ConvRate_Bkp_18Nov2026 b);

-- Expect the same row count as the preview, then:
COMMIT;

-- 4) VERIFY: should return no rows
SELECT r.C_Conversion_Rate_ID, r.MultiplyRate, r.DivideRate
FROM   C_Conversion_Rate r
JOIN   C_Currency cf ON cf.C_Currency_ID = r.C_Currency_ID
JOIN   C_Currency ct ON ct.C_Currency_ID = r.C_Currency_ID_To
WHERE  r.AD_Client_ID = 1000005
AND  ( (cf.ISO_Code = 'USD' AND ct.ISO_Code = 'INR' AND r.MultiplyRate < 1)
    OR (cf.ISO_Code = 'INR' AND ct.ISO_Code = 'USD' AND r.MultiplyRate > 1) );

-- ROLLBACK (only if needed): restore the original values from the backup
-- UPDATE C_Conversion_Rate r
-- SET (r.MultiplyRate, r.DivideRate, r.Updated) =
--     (SELECT b.MultiplyRate, b.DivideRate, b.Updated FROM VAS_ConvRate_Bkp_18Nov2026 b
--      WHERE b.C_Conversion_Rate_ID = r.C_Conversion_Rate_ID)
-- WHERE r.C_Conversion_Rate_ID IN (SELECT C_Conversion_Rate_ID FROM VAS_ConvRate_Bkp_18Nov2026);
-- COMMIT;
-- DROP TABLE VAS_ConvRate_Bkp_18Nov2026;   -- once the fix is confirmed
