/// <summary>
/// Module Name : VASLogic
/// Purpose     : Purchase Order Overview tab panel data (read side).
///               Returns header identity, vendor, linked origin documents,
///               stat strip, 7-stage progress, line items with received
///               progress, terms/notes and recent activity for a selected
///               purchase order (C_Order with IsSoTrx = 'N').
/// Chronological development:
///   VAI163   2026-06-10  Created
///   VAI163   2026-06-15  Added per-stage progress dates (receipt / invoice /
///                        payment) and the landed-cost section (expected from
///                        C_ExpectedCostDistribution, actual from
///                        C_LandedCostAllocation, distribution from
///                        C_ExpectedCost).
///   VAI163   2026-06-17  Reworked landed cost into a per-component view
///                        (one row per cost element + distribution) combining
///                        expected (C_ExpectedCost) with invoice-linked actual
///                        (C_LandedCostAllocation) by cost element, with section
///                        roll-ups. Fixed the expected-amount column name
///                        (C_ExpectedCost.Amt / C_ExpectedCostDistribution.Amt,
///                        was Amount).
///   VAI163   2026-07-01  Recent Activity now a real typed event feed: chat
///                        notes (CM_ChatEntry) merged with goods receipts
///                        (M_InOut), vendor invoices (C_Invoice), allocated
///                        payments (C_Payment) and the order create / approve
///                        milestones (C_Order), newest-first. ActivityData gains
///                        Type / DocumentNo / Count.
///   VAI163   2026-07-17  Priority now read from C_Order.PriorityRule (was
///                        derived). Added PriceListName. Generated From reworked
///                        to real origins only: requisition (M_Requisition) and
///                        contract reference (VAS_ContractMaster) via LoadOrigins.
///                        Added Notes (LoadNotes, mirrors Sales Order overview)
///                        and line change history (LoadHistory / C_OrderLineHistory).
///                        Landed cost: per-line distribution breakdown
///                        (LoadDistributionLines / C_ExpectedCostDistribution) and
///                        actuals now restricted to completed vendor invoices.
///   VAI163   2026-07-17  Surfaced OrderCompletedDate (DocComplete workflow node)
///                        on the payload — the value was fetched but never mapped,
///                        so the progress stepper fell back to DateOrdered for the
///                        Completed stage.
///   VAI163   2026-07-17  Moved OrderCompletedDate out of the main SELECT into
///                        GetOrderCompletedDate(). As a subselect its workflow
///                        aliases were picked up by MRole.AddAccessSQL and emitted
///                        as outer-WHERE access filters, so the whole overview
///                        failed with ORA-00904 and the panel showed "no data".
///   VAI163   2026-07-17  Added Documents (LoadDocuments): the GRNs (M_InOut) and
///                        vendor invoices (C_Invoice) prepared from this PO, each
///                        carrying TableName + RecordId so the client can open the
///                        document. Includes in-progress documents, unlike the
///                        activity feed which only reports completed ones.
///   VAI163   2026-07-17  Landed cost: expected components now load for CO *and*
///                        CL (reusing IsCompleted) — a closed order was silently
///                        dropping its expected costs and distribution lines,
///                        leaving every component actual-only.
///   VAI163   2026-07-24  Corrected the delivery state: the qty ordered/delivered,
///                        fully-received and new deliverable-line counts now count
///                        only stockable item lines (M_Product ProductType='I' and
///                        IsStocked='Y'), computed in a standalone LoadDeliveryStats
///                        query. Charge / service / non-stocked lines carry
///                        QtyOrdered but are never received, so a PO with a freight
///                        or landed-cost charge line no longer reads as "Partially
///                        Received" once its goods are fully received. Kept out of
///                        the MRole-rewritten main SELECT to avoid the subselect
///                        alias ORA-00904 (same reason as GetOrderCompletedDate).
///                        Line history now filters on C_OrderlineHistory.C_Order_ID
///                        with a LEFT JOIN to C_OrderLine so a removed line's
///                        snapshots still show. Landed cost: expected costs and the
///                        per-line distribution breakdown now load regardless of
///                        CO/CL and tolerate a null IsActive on
///                        C_ExpectedCostDistribution.
///   VAI163   2026-07-27  Line items now carry the Attribute Set Instance
///                        description (M_AttributeSetInstance.Description via
///                        C_OrderLine.M_AttributeSetInstance_ID) so the panel can
///                        show size / lot / serial attributes per product.
///   VAI163   2026-07-27  - Line items and line history now carry QtyEntered
///                          (the entered-UOM quantity) so the panel shows the qty
///                          as keyed on the order, not the base-UOM QtyOrdered.
///                        - Landed cost expected components tolerate a null
///                          IsActive (COALESCE(ec.IsActive,'Y')='Y') so the section
///                          shows whenever C_ExpectedCost rows exist, regardless
///                          of the order's document status (drafted included).
///   VAI163   2026-07-27  - Landed cost distribution method set explicitly from
///                          C_ExpectedCost.LandedCostDistribution on the expected
///                          pass so it always reflects the expected value.
///                        - Notes now prefix each line note with its line number
///                          so the C_OrderLine.Description is clearly shown.
///                        - GRN documents now carry a received value
///                          (Σ M_InOutLine.MovementQty × C_OrderLine.PriceActual).
///                        - Payment stage is "done" only when every invoice is
///                          fully paid (→ "Payment Completed"); a partial / no
///                          payment leaves it not-done (→ "Pending Amount").
///   VAI163   2026-07-27  - Documents now include the AP payments (C_Payment,
///                          IsReceipt='N') allocated to the order's invoices,
///                          carrying PayAmt + DiscountAmt and opening the AP
///                          Payment window (LoadPaymentDocuments).
///                        - Tax now read from SUM(C_OrderTax.TaxAmt) and SubTotal
///                          = GrandTotal - Tax, so a tax-inclusive price list
///                          (IsTaxIncluded='Y') shows the net subtotal and the
///                          extracted tax correctly (SubTotal + Tax = GrandTotal).
///                          Landed value goods base now uses SubTotal.
///                        - Surfaced C_Order.Posted for the panel's Posted badge.
///                        - Notes header (C_Order.Description) now loads via a
///                          LEFT JOIN to C_OrderLine so a line-less PO (manual /
///                          contract) still shows the Notes section.
///   VAI163   2026-07-27  - Received-card quantities now count Item-type products
///                          only (M_Product.ProductType='I'); the deliverable /
///                          fully-received line counts stay stockable-only.
///                        - Surfaced the GL budget breach: C_Order.IsBudgetViolated
///                          + MaxBudgetViolationAmount and C_OrderLine.
///                          BudgetViolationAmount for the panel's Budget section.
///   VAI163   2026-07-27  - LastInvoiceDate now comes from a standalone query
///                          (GetLastInvoiceDate) — the invoice DocComplete workflow
///                          timestamp — moved out of the main SELECT for the same
///                          MRole ORA-00904 reason as GetOrderCompletedDate.
///   VAI163   2026-07-27  - Contract origin now loads in two steps: the
///                          VAS_ContractMaster_ID from C_Order first (so the
///                          Generated From chip always shows when the order has
///                          one), then the DocumentNo enriched separately.
///   VAI163   2026-07-27  - Attribute Set Instance join now matches only a real
///                          instance (M_AttributeSetInstance_ID > 0) so a line
///                          with no ASI no longer picks up the zero-record's "--"
///                          description.
///   VAI163   2026-07-29  - Line history now also carries the snapshot's promised
///                          date and delivered quantity (both AD_Column-guarded),
///                          so the panel can show a past version under its line
///                          using the same columns as the line itself.
///                        - Chat-note activity resolves its author from
///                          CM_ChatEntry.AD_User_ID falling back to CreatedBy —
///                          platform-logged notes leave AD_User_ID null, which
///                          printed a note with no user name against it.
///   VAI163   2026-07-29  - Actual landed cost realigned to the agreed query:
///                          driven from C_LandedCost -> its invoice line (charge
///                          lines only) on a completed invoice, with the receipt
///                          line taken as COALESCE(lca.M_InOutLine_ID,
///                          lc.M_InOutLine_ID). Requiring the allocation to carry
///                          the receipt line, and the extra receipt-side filters,
///                          were dropping real costs out of the actual column.
///   VAI163   2026-07-29  - Actual landed cost now also reconciles onto the
///                          expected row by DISTRIBUTION when the landed cost
///                          carries a different cost element (or none), matching
///                          the agreed expected/actual join; and the IsActive
///                          filters that query does not have were removed.
///                        - Recent Activity now includes e-mails sent against the
///                          order (MailAttachment1 by AD_Table_ID + Record_ID):
///                          recipient, subject, body, when and who sent it.
///   VAI163   2026-07-29  - Those e-mails also travel as their own collection
///                          (Emails / EmailData) for the panel's Emails section:
///                          the complete list, newest first, where the activity
///                          feed only carries what survives its cap. One query
///                          feeds both.
///   VAI163   2026-07-31  - Line items now carry the received quantity in the
///                          line's ENTERED UOM (Σ M_InOutLine.QtyEntered over
///                          completed receipts, QtyReceivedEntered), so Received
///                          reads on the same scale as the ordered quantity
///                          (C_OrderLine.QtyEntered) instead of the converted
///                          stocking figure C_OrderLine.QtyDelivered.
///                        - Payment Completed now dates from the payment's own
///                          workflow DocComplete stamp (GetLastPaymentDate),
///                          falling back to C_Payment.DateTrx, so a back-dated
///                          booking no longer reads as the completion moment.
///                        - E-mail bodies (MailAttachment1.TextMsg) are flattened
///                          to readable text (MailBodyToText): an HTML mail used
///                          to render its own tags in the activity feed.
///   VAI163   2026-07-31  - Generated From gained three origins that previously
///                          fell through to "Manual": the RFQ the PO was raised
///                          from (C_RfQResponse.C_Order_ID -> C_RfQ), the project
///                          it was generated for (C_ProjectLine.C_OrderPO_ID ->
///                          C_Project), and the requisition reached through the
///                          RFQ (C_RfQ.M_Requisition_ID) when no direct
///                          M_RequisitionLine.C_OrderLine_ID link exists — so the
///                          chain Requisition -> RFQ -> PO still names its origin.
///                        - Blanket Order: the blanket the PO was released
///                          against (C_Order.C_Order_Blanket, parent
///                          IsBlanketTrx = 'Y').
///                        - Activity is now the record's whole lifecycle. The
///                          single "approval" row derived from C_Order.Updated
///                          (which could only show the LATEST change, hiding
///                          re-activations and every completion but the last) is
///                          replaced by one row per completed workflow node
///                          (LoadOrderWorkflowActivity: prepare / complete /
///                          re-activate / void / close / approve / reject), plus
///                          header edits from AD_ChangeLog collapsed to one row
///                          per save (LoadOrderChangeActivity). The feed cap rose
///                          from 12 to 200 so a long lifecycle is not truncated.
///                        - E-mail rows carry the Cc / Bcc recipients
///                          (MailAttachment1.MailAddressCc / MailAddressBcc)
///                          alongside the To address.
///   VAI163   2026-08-04  - Landed cost: each component now carries the DISPLAY
///                          NAME of its distribution method, read from the
///                          dictionary's reference list behind
///                          C_ExpectedCost.LandedCostDistribution
///                          (LoadDistributionNames), so the panel shows the value
///                          the record screen shows instead of a label hard-coded
///                          on the client.
///                        - Quantities are reported in the entered (selected) UOM
///                          throughout. The stat-strip totals sum
///                          C_OrderLine.QtyEntered and convert the delivered
///                          quantity with each line's entered / base ratio (they
///                          summed the base-UOM QtyOrdered / QtyDelivered, so an
///                          order keyed in a non-base UOM showed cards on a
///                          different scale to its own line rows), and carry the
///                          order's common UOM symbol / precision (QtyUOMSymbol,
///                          QtyPrecision) when every item line shares one unit.
///                        - A line's received quantity is now Σ
///                          M_InOutLine.MovementQty converted with that ratio
///                          instead of Σ M_InOutLine.QtyEntered: the receipt's
///                          entered figure is in the RECEIPT line's UOM, so a PO
///                          keyed in BOX and received in EA reported the EA count
///                          against a BOX label.
///   VAI163   2026-08-04  - Added GetWindowId: resolves an AD_Window_ID from a
///                          window NAME for the panel's record-open path, so a
///                          record whose screen is not its table's default zoom
///                          target (the RFQ -> VAS_RFQ window) can be opened.
///   VAI163   2026-08-05  - Generated From gained the MRP plan origin
///                          (LoadPlanOrigin / VAMRP_PlanRun_ID): a PO raised by
///                          a planning run named its plan nowhere, so it fell
///                          through to the "Manual" chip. The id column is
///                          looked for on C_Order then C_OrderLine and the plan
///                          run's identifier column is chosen from whichever the
///                          schema has, all AD_Column-guarded — a deployment
///                          without VAMRP behaves exactly as before.
///   VAI163   2026-08-11  - LastReceiptDate is the goods receipt's CREATED stamp
///                          (MAX(M_InOut.Created)) instead of MAX(MovementDate).
///                          The movement date is a document field a user can
///                          back-date or set forward, so the Order Progress
///                          receipt stage could report a date on which nothing
///                          had yet been entered.
///                        - The Blanket Order origin no longer REQUIRES
///                          IsBlanketTrx = 'Y' on the parent. The release order's
///                          own C_Order_Blanket reference is the part of the link
///                          the platform always writes, and demanding the parent
///                          flag hid the chip wherever it is not carried; the
///                          flag now only orders the result. NVL gave way to
///                          COALESCE so the statement reads the same on Oracle
///                          and PostgreSQL.
///   VAI163   2026-08-13  - The Blanket Order origin moved to its own
///                          LoadBlanketOrigin and no longer hides behind
///                          ColumnExists("C_Order","C_Order_Blanket"). That
///                          dictionary guard was the single point at which the
///                          chip failed on BOTH databases: the column is written
///                          by the platform (MOrder.SetC_Order_Blanket), but a
///                          deployment whose AD_Column lacks a row for it — or
///                          whose AD_Table carries more than one row named
///                          C_Order, which made the guard's scalar sub-select
///                          raise rather than answer — reported it absent and the
///                          chip never appeared however good the data was. The
///                          statement is now attempted, with a once-per-process
///                          flag so a schema that really has no such column
///                          reports it once instead of per order. IsBlanketTrx is
///                          no longer selected either: a second optional column
///                          was only more failure surface. Matches VAS_106.
///                        - The Blanket Order origin now also resolves through
///                          the LINES (LoadBlanketOriginFromLines:
///                          C_OrderLine.C_OrderLine_Blanket_ID -> the blanket's
///                          line -> its order) when the header column names
///                          nothing. The two records of the link are written by
///                          DIFFERENT code: C_Order.C_Order_Blanket is stamped
///                          only by the CreateReleaseDocFromBO process, while the
///                          line reference is written by MOrder.CopyFrom for ANY
///                          document type that IsReleaseDocument(). A release
///                          order raised through any other path recorded its
///                          blanket on the lines ONLY, so a panel reading just
///                          the header found nothing — on every database, which
///                          is why this presented as neither an Oracle nor a
///                          PostgreSQL fault.
///                        - Unit labels fall back to C_UOM.Name when UOMSymbol is
///                          blank (UomLabelExpr), on the line rows, the line
///                          history and the order-wide common unit. A unit set up
///                          with a name and no symbol printed no unit at all.
///                        - Activity reports header edits FIELD BY FIELD: one
///                          "updated" row per AD_ChangeLog entry, naming the
///                          column that changed, who changed it and when. It used
///                          to collapse a save to one row carrying only a column
///                          COUNT, which said something moved but never what.
///   VAI163   2026-08-14  - Surfaced C_Order.IsDropShip so the header can report
///                          whether the vendor ships straight to the customer
///                          (drop shipment) rather than into our warehouse. The
///                          panel showed a Warehouse against a drop-ship order
///                          with nothing saying the goods never arrive there.
///   VAI163   2026-08-17  Field-level activity carries the OLD and NEW values
///                        (AD_ChangeLog.OldValue / NewValue). Both are normalised
///                        through ChangeValue: the literal "null" the platform
///                        writes for a cleared field reads as empty, not as the
///                        word. A row whose two values are equal is dropped — a
///                        save that rewrote a field with the value it already had
///                        is not an edit, and the platform logs plenty of those.
///                        The trail said WHICH field moved but never what it moved
///                        from or to. Follows VAS_101 / VAS_104.
///                        The LINE change log joins it (C_OrderLine, matched to
///                        this order): an order's substantive edits are its
///                        quantities, prices and promised dates, and those live on
///                        the lines — a header-only trail reported nothing for the
///                        change a reader most wants to trace. Each line row names
///                        the line it landed on (ChangeScope), and both passes
///                        share AddChangeRow. The header table is matched with
///                        UPPER, which is the single point at which the whole
///                        loader could return nothing while the log was full of
///                        good rows.
///   VAI163   2026-08-20  A field-level activity row reports what the field SHOWS,
///                        not what the change log STORED (DisplayChangeValue):
///                          * a reference resolves to the referenced record's
///                            identifier — "Business Partner was 1000042 → now
///                            1000117" named the edit and nothing else. The table,
///                            its key and its display column all come from the
///                            dictionary (AD_Ref_Table, else the platform's own
///                            ColumnName-minus-_ID convention, with
///                            AD_Column.IsIdentifier for the display), so it works
///                            for a module's own references too, and every name it
///                            writes into a statement passes SAFE_NAME first;
///                          * a list value resolves through AD_Ref_List.Name;
///                          * a date reports the DATE alone. The log stores a full
///                            timestamp, so an edited Date Promised read
///                            "20-08-2026 00:00:00" — a midnight nobody chose,
///                            against a field that has no time part at all.
///                        Anything unresolvable keeps the logged value, and both
///                        lookups are cached per request, so a field edited ten
///                        times costs one read per distinct value.
///                        The no-real-edit test compares the RAW values, before
///                        either is resolved: two records can share a name, and
///                        dropping such a row would hide a real edit.
///   VAI163   2026-08-21  Activity: an appointment or task now carries the
///                        e-mails sent against IT - MailAttachment1 keyed on
///                        AppointmentsInfo rather than on this panel's own
///                        table - with the recipient (MailAddress), subject
///                        (Title), when (Created) and who sent it (CreatedBy).
///                        The body (TextMsg, flattened) travels with the row so
///                        the panel reveals it on click. Read in one query for
///                        the whole feed through VAS_ActivitySourcesModel.
///   VAI163   2026-08-24  - VendorEmail: the address the panel's Send Invoice
///                          button seeds the share/e-mail form's recipient with,
///                          beside the vendor's name. The order's own contact
///                          address is preferred; any active contact of the
///                          vendor (MIN over AD_User, so the scalar sub-select
///                          cannot return two rows and raise on Oracle) stands in
///                          when the order names none. A blank one is not a
///                          failure — VAS_SentEmailDocModel resolves the
///                          recipient from AD_Table_ID + RecordID on the server.
///                        - IsEmailSent (C_Order.VAS_IsEmailSent) so the Order
///                          Progress "With Vendor" stage can report "Email Sent"
///                          or "Pending" rather than repeating the completion
///                          date the stage above it already carries. Read in its
///                          OWN statement (LoadEmailSent) and ATTEMPTED rather
///                          than gated on ColumnExists: it is a module column, so
///                          selecting it alongside the header would fail the
///                          WHOLE overview on a deployment that has not taken it,
///                          and the dictionary guard has its own failure modes
///                          (see LoadBlanketOrigin). A missing column throws once
///                          and the stage reads "Pending".
///   VAI163   2026-09-01  VendorEmail came back BLANK on PostgreSQL, so Send
///                        Invoice fell through to the server recipient lookup,
///                        which failed the same way and left the user on the
///                        screen instead of the Preview and Share Document form.
///                        Cause: "EMail IS NOT NULL" is an Oracle-only test for
///                        "has an address" — on PostgreSQL an empty string is a
///                        real value that passes it, and since '' sorts first the
///                        MIN() picked the blank. Both the sub-select and the
///                        chosen address are now length-tested after TRIM, which
///                        reads the same on either engine.
///   VAI163   2026-09-01  Times were wrong on PostgreSQL — appointments first, but
///                        every stamp the panel prints had the same defect. The
///                        DateTimeKind the PROVIDER tags a value with reached the
///                        JSON: Oracle says Unspecified and Npgsql says Utc or
///                        Local, Newtonsoft writes a zone designator for the latter
///                        two and none for the first, and the panel's parseDbDate
///                        reads the two shapes differently. EVERY date and
///                        timestamp this model emits now goes through Stamp() — the
///                        header dates, the receipt / invoice / payment stamps, the
///                        line and history dates, the change log's EventOn and the
///                        reference documents' DocDate — as do the shared
///                        appointment / task / call / letter sources in
///                        VAS_ActivitySourcesModel, where the helper lives. A no-op
///                        on Oracle.
///   VAI163   2026-09-16  ComputeCurrentStage puts a prepared order (DocStatus IP)
///                        on stage 2, so the panel captions the Completed stage
///                        "In progress" instead of "Pending" while the window says
///                        In Progress.
///   VAS163   2026-12-07  Blanket Order chip missing on PostgreSQL: LoadBlanketOrigin no
///                        longer CASTs the VARCHAR C_Order_Blanket in SQL (fails on '' /
///                        non-numeric text); it is read and parsed in code, and one bad
///                        order no longer switches the lookup off for all of them.
/// </summary>

using System;
using System.Collections.Generic;
using System.Data;
using System.Globalization;
using System.Data.SqlClient;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using VAdvantage.DataBase;
using VAdvantage.Logging;
using VAdvantage.Model;
using VAdvantage.Utility;

namespace VASLogic.Models
{
    public class VAS_092_OverviewPurchaseOrderModel
    {
        private static readonly VLogger _log =
            VLogger.GetVLogger(typeof(VAS_092_OverviewPurchaseOrderModel).FullName);

        /// <summary>
        /// Returns the full overview payload for the selected purchase order.
        /// MRole access filtering is applied ONLY on the main physical table
        /// (C_Order alias "o"); child line/notes queries inherit the parent's
        /// authorization and are not separately role-filtered.
        /// </summary>
        /// <param name="ctx">User context (client/org/role).</param>
        /// <param name="C_Order_ID">Selected purchase order id.</param>
        /// <returns>Populated <see cref="PurchaseOrderOverviewData"/>; an empty
        /// instance when the id is invalid or no accessible row is found.</returns>
        public PurchaseOrderOverviewData GetPurchaseOrderOverview(Ctx ctx, int C_Order_ID)
        {
            PurchaseOrderOverviewData result = new PurchaseOrderOverviewData();
            if (C_Order_ID <= 0) return result;

            string sql = @"SELECT
                              o.C_Order_ID,
                              o.DocumentNo,
                              o.DateOrdered,
                              o.DatePromised,
                              o.DocStatus,
                              o.Created,
                              o.GrandTotal,
                              o.TotalLines,
                              o.C_BPartner_ID,
                              o.Description       AS OrderDescription,
                              o.POReference,
                              o.PriorityRule,
                              o.Posted,
                              o.IsDropShip,
                              o.IsBudgetViolated,
                              o.MaxBudgetViolationAmount,
                              o.Ref_Order_ID,
                              bp.Name             AS VendorName,
                              bpc.Name            AS ContactName,
                              bpc.Phone           AS ContactPhone,
                              bpc.EMail           AS ContactEmail,
                              -- The VENDOR's own e-mail address, used to seed the
                              -- Send Invoice recipient when the order names no
                              -- contact of its own. MIN, not a bare column: a
                              -- vendor can carry several contacts and a scalar
                              -- sub-select that returns more than one row raises
                              -- on Oracle instead of answering.
                              --   IS NOT NULL alone is an ORACLE-ONLY filter: there
                              -- an empty string IS null, on PostgreSQL it is a real
                              -- value that survives the test — and because '' sorts
                              -- before every address, MIN then returns the BLANK for
                              -- any vendor carrying one contact with no e-mail. That
                              -- is what left the Send Invoice recipient empty on
                              -- PostgreSQL. LENGTH(TRIM(..)) > 0 drops blank and
                              -- whitespace-only addresses on both engines (on Oracle
                              -- TRIM of a blank is null, so the row fails the test
                              -- there too).
                              (SELECT MIN(bpu.EMail)
                                 FROM AD_User bpu
                                WHERE bpu.C_BPartner_ID = o.C_BPartner_ID
                                  AND bpu.IsActive      = 'Y'
                                  AND bpu.EMail IS NOT NULL
                                  AND LENGTH(TRIM(bpu.EMail)) > 0)              AS VendorEMail,
                              sr.Name             AS BuyerName,
                              cu.Name             AS CreatedByName,
                              pt.Name             AS PaymentTermName,
                              pl.Name             AS PriceListName,
                              cur.CurSymbol       AS CurSymbol,
                              cur.ISO_Code        AS ISO_Code,
                              cur.StdPrecision    AS StdPrecision,
                              wh.Name             AS WarehouseName,
                              org.Name            AS OrgName,
                              loc.Address1        AS Address1,
                              loc.Address2        AS Address2,
                              loc.City            AS City,
                              loc.Postal          AS Postal,
                              ctry.Name           AS CountryName,
                              reg.Name            AS RegionName,
                              refo.DocumentNo     AS RefOrderDocNo,
                              (SELECT COALESCE(SUM(ol.QtyInvoiced), 0)
                                 FROM C_OrderLine ol
                                WHERE ol.C_Order_ID = o.C_Order_ID
                                  AND ol.IsActive   = 'Y')                       AS TotalQtyInvoiced,
                              (SELECT COUNT(*)
                                 FROM C_OrderLine ol
                                WHERE ol.C_Order_ID = o.C_Order_ID
                                  AND ol.IsActive   = 'Y'
                                  AND (ol.M_Product_ID > 0 OR ol.C_Charge_ID > 0)) AS LineCount,
                              (SELECT COUNT(*)
                                 FROM M_RequisitionLine rl
                                 INNER JOIN C_OrderLine ol2
                                    ON (rl.C_OrderLine_ID = ol2.C_OrderLine_ID
                                        OR rl.M_RequisitionLine_ID = ol2.M_RequisitionLine_ID)
                                WHERE ol2.C_Order_ID = o.C_Order_ID)             AS RequisitionLineCount,
                              (SELECT COUNT(*)
                                 FROM C_Invoice ci
                                WHERE ci.C_Order_ID = o.C_Order_ID
                                  AND ci.IsActive   = 'Y'
                                  AND ci.DocStatus IN ('CO', 'CL'))             AS OrderInvoiceCount,
                              (SELECT COUNT(*)
                                 FROM C_Invoice ci
                                WHERE ci.C_Order_ID = o.C_Order_ID
                                  AND ci.IsActive   = 'Y'
                                  AND ci.IsPaid     = 'Y'
                                  AND ci.DocStatus IN ('CO', 'CL'))             AS PaidInvoiceCount,
                              -- When the goods receipt was CREATED, not the date
                              -- it books stock on. MovementDate is a document
                              -- field a user can back-date (or set forward), so
                              -- the receipt stage of the Order Progress read as a
                              -- date on which nothing had been entered yet. The
                              -- creation stamp is when the GRN actually came into
                              -- being, which is what the stage reports.
                              (SELECT MAX(io.Created)
                                 FROM M_InOut io
                                WHERE io.C_Order_ID = o.C_Order_ID
                                  AND io.IsActive   = 'Y'
                                  AND io.DocStatus IN ('CO', 'CL'))             AS LastReceiptDate,
                              (SELECT MAX(p.DateTrx)
                                 FROM C_Payment p
                                 INNER JOIN C_AllocationLine al ON (al.C_Payment_ID = p.C_Payment_ID)
                                 INNER JOIN C_Invoice ci2       ON (al.C_Invoice_ID = ci2.C_Invoice_ID)
                                WHERE ci2.C_Order_ID = o.C_Order_ID
                                  AND p.IsActive     = 'Y'
                                  AND p.DocStatus IN ('CO', 'CL'))             AS LastPaymentDate
                            FROM C_Order o
                            INNER JOIN C_BPartner bp        ON (o.C_BPartner_ID          = bp.C_BPartner_ID)
                            LEFT OUTER JOIN AD_User bpc      ON (o.AD_User_ID             = bpc.AD_User_ID)
                            LEFT OUTER JOIN AD_User sr       ON (o.SalesRep_ID            = sr.AD_User_ID)
                            LEFT OUTER JOIN AD_User cu       ON (o.CreatedBy              = cu.AD_User_ID)
                            LEFT OUTER JOIN C_PaymentTerm pt ON (o.C_PaymentTerm_ID       = pt.C_PaymentTerm_ID)
                            LEFT OUTER JOIN M_PriceList pl   ON (o.M_PriceList_ID         = pl.M_PriceList_ID)
                            INNER JOIN C_Currency cur        ON (o.C_Currency_ID          = cur.C_Currency_ID)
                            LEFT OUTER JOIN M_Warehouse wh   ON (o.M_Warehouse_ID         = wh.M_Warehouse_ID)
                            LEFT OUTER JOIN AD_Org org       ON (o.AD_Org_ID              = org.AD_Org_ID)
                            LEFT OUTER JOIN C_BPartner_Location bpl ON (o.C_BPartner_Location_ID = bpl.C_BPartner_Location_ID)
                            LEFT OUTER JOIN C_Location loc   ON (bpl.C_Location_ID        = loc.C_Location_ID)
                            LEFT OUTER JOIN C_Country ctry   ON (loc.C_Country_ID         = ctry.C_Country_ID)
                            LEFT OUTER JOIN C_Region reg     ON (loc.C_Region_ID          = reg.C_Region_ID)
                            LEFT OUTER JOIN C_Order refo     ON (o.Ref_Order_ID           = refo.C_Order_ID)
                            WHERE o.C_Order_ID = @C_Order_ID
                              AND o.IsSoTrx    = 'N'";

            // MRole access only on the primary physical table the user is fetching.
            sql = MRole.GetDefault(ctx).AddAccessSQL(
                sql, "o", MRole.SQL_FULLYQUALIFIED, MRole.SQL_RO);

            SqlParameter[] param = new SqlParameter[]
            {
                new SqlParameter("@C_Order_ID", C_Order_ID)
            };

            DataSet ds = DB.ExecuteDataset(sql, param, null);
            if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                return result;

            DataRow r = ds.Tables[0].Rows[0];

            // ----- Header / identity -----
            result.C_Order_ID    = Util.GetValueOfInt(r["C_Order_ID"]);
            result.DocumentNo    = Util.GetValueOfString(r["DocumentNo"]);
            result.DateOrdered   = Stamp(r["DateOrdered"]);
            result.DatePromised  = Stamp(r["DatePromised"]);
            result.DocStatus     = Util.GetValueOfString(r["DocStatus"]);
            result.Created       = Stamp(r["Created"]);
            result.C_BPartner_ID = Util.GetValueOfInt(r["C_BPartner_ID"]);
            result.OrderDescription = Util.GetValueOfString(r["OrderDescription"]);
            result.POReference   = Util.GetValueOfString(r["POReference"]);
            result.PriorityRule  = Util.GetValueOfString(r["PriorityRule"]);
            result.Posted        = Util.GetValueOfString(r["Posted"]) == "Y";
            // Drop shipment: the goods are shipped by the vendor straight to the
            // customer instead of into our own warehouse (C_Order.IsDropShip).
            result.IsDropShip    = Util.GetValueOfString(r["IsDropShip"]) == "Y";

            result.VendorName    = Util.GetValueOfString(r["VendorName"]);
            result.ContactName   = Util.GetValueOfString(r["ContactName"]);
            result.ContactPhone  = Util.GetValueOfString(r["ContactPhone"]);
            result.ContactEmail  = Util.GetValueOfString(r["ContactEmail"]);
            // Recipient seed for the Send Invoice / share-document flow. The
            // order's own contact address is preferred — it is the person this
            // purchase order was actually placed with — and any active contact of
            // the vendor stands in when the order names none.
            //   Both candidates are TRIMMED before they are weighed: on PostgreSQL a
            // contact row can hold an empty (or whitespace-only) address where Oracle
            // would hold a null, and an all-blank string is not a recipient. What
            // survives is a real address or nothing at all, which is what the panel's
            // Send Invoice button needs to decide whether to seed the share form.
            result.VendorEmail   = result.ContactEmail.Trim().Length > 0
                                   ? result.ContactEmail.Trim()
                                   : Util.GetValueOfString(r["VendorEMail"]).Trim();
            result.BuyerName     = Util.GetValueOfString(r["BuyerName"]);
            result.CreatedByName = Util.GetValueOfString(r["CreatedByName"]);
            result.PaymentTermName = Util.GetValueOfString(r["PaymentTermName"]);
            result.PriceListName = Util.GetValueOfString(r["PriceListName"]);
            result.WarehouseName = Util.GetValueOfString(r["WarehouseName"]);
            result.OrgName       = Util.GetValueOfString(r["OrgName"]);

            result.CurSymbol     = Util.GetValueOfString(r["CurSymbol"]);
            result.ISO_Code      = Util.GetValueOfString(r["ISO_Code"]);
            result.StdPrecision  = Util.GetValueOfInt(r["StdPrecision"]);

            result.VendorAddress = BuildAddress(
                Util.GetValueOfString(r["Address1"]),
                Util.GetValueOfString(r["Address2"]),
                Util.GetValueOfString(r["City"]),
                Util.GetValueOfString(r["RegionName"]),
                Util.GetValueOfString(r["Postal"]),
                Util.GetValueOfString(r["CountryName"]));

            // ----- Header totals -----
            //  Tax is read from C_OrderTax (the extracted per-tax amounts), not
            //  derived as GrandTotal - TotalLines. That derivation is wrong for a
            //  tax-inclusive price list (IsTaxIncluded='Y'), where C_Order.TotalLines
            //  already carries the tax-inclusive amount and GrandTotal == TotalLines,
            //  so the old formula reported zero tax. Using SUM(C_OrderTax.TaxAmt)
            //  gives the real tax for both inclusive and exclusive pricing, and the
            //  net subtotal is then GrandTotal - Tax (which equals TotalLines for a
            //  tax-exclusive order, so nothing changes there). SubTotal + TaxAmt
            //  always equals GrandTotal.
            result.TotalLines    = Util.GetValueOfDecimal(r["TotalLines"]);
            result.TaxAmt        = GetOrderTaxAmt(C_Order_ID);
            //  The SUB TOTAL is the taxable base summed off the LINES, judged by the
            //  PRICE LIST's Prices-Include-Tax flag (18-Sep-2026) - not
            //  GrandTotal - Tax. The framework's two halves read two different
            //  flags: MOrderLine.IsTaxIncluded / MOrderTax read M_PriceList
            //  .IsTaxIncluded when they write LineNetAmt, TaxAmt and C_OrderTax,
            //  while MOrder.CalculateTaxTotal reads C_Order.IsTaxIncluded - a copy
            //  taken when the price list was ASSIGNED - to decide whether
            //  GrandTotal is TotalLines or TotalLines + tax. A price list whose flag
            //  was switched after the order was raised leaves the copy stale, and
            //  the header then reads GrandTotal = gross + extracted tax (2,630.33
            //  on a 2,500.00 tax-inclusive line). Derived from the lines the way
            //  MOrderLine wrote them, Sub Total + Tax always states the amounts the
            //  lines actually carry.
            //
            //  25-Sep-2026: on a tax-INCLUSIVE price list the per-line
            //  C_OrderLine.TaxAmt is no longer trusted - where it is 0 / not
            //  maintained the old "LineNetAmt - TaxAmt" sum left the gross in the
            //  Sub Total, and Grand Total (= Sub Total + Tax) then added the tax a
            //  second time. The two figures now come from quantities that always
            //  hold on such a list: the lines' SUM(LineNetAmt) IS the gross, i.e.
            //  the Grand Total, and the Sub Total is that gross less the order's
            //  extracted tax (SUM(C_OrderTax.TaxAmt)). Tax-exclusive is unchanged:
            //  Sub Total = SUM(LineNetAmt), Grand Total = Sub Total + Tax.
            bool plTaxIncluded;
            decimal linesNet = GetOrderLinesNet(C_Order_ID, result.TotalLines, out plTaxIncluded);
            if (plTaxIncluded)
            {
                result.GrandTotal = linesNet;
                result.SubTotal   = linesNet - result.TaxAmt;
            }
            else
            {
                result.SubTotal   = linesNet;
                result.GrandTotal = result.SubTotal + result.TaxAmt;
            }

            // ----- Budget control (GL budget breach) -----
            //  The platform's budget check (ModelLibrary BudgetCheck) stamps the
            //  order with IsBudgetViolated / MaxBudgetViolationAmount and each line
            //  with BudgetViolationAmount when the PO's committed spend exceeds the
            //  available GL budget. Surfaced here so the panel can flag the breach
            //  and show how far over budget the order (and each line) is. Amounts
            //  are in the accounting currency the budget is kept in.
            result.IsBudgetViolated          = Util.GetValueOfString(r["IsBudgetViolated"]) == "Y";
            result.MaxBudgetViolationAmount  = Util.GetValueOfDecimal(r["MaxBudgetViolationAmount"]);

            // ----- Stat-strip aggregates -----
            //  TotalQtyOrdered / TotalQtyDelivered / FullyReceivedLineCount /
            //  DeliverableLineCount are filled by LoadDeliveryStats below (stockable
            //  goods only, kept out of the MRole-rewritten main SELECT).
            result.TotalQtyInvoiced      = Util.GetValueOfDecimal(r["TotalQtyInvoiced"]);
            result.LineCount             = Util.GetValueOfInt(r["LineCount"]);

            // ----- Delivery aggregates (stockable goods only) -----
            LoadDeliveryStats(C_Order_ID, result);

            // ----- Linked / origin documents -----
            result.RefOrderDocNo      = Util.GetValueOfString(r["RefOrderDocNo"]);
            result.RefOrderId         = Util.GetValueOfInt(r["Ref_Order_ID"]);
            result.RequisitionLineCount = Util.GetValueOfInt(r["RequisitionLineCount"]);

            // ----- 7-stage progress -----
            int orderInvoiceCount = Util.GetValueOfInt(r["OrderInvoiceCount"]);
            int paidInvoiceCount  = Util.GetValueOfInt(r["PaidInvoiceCount"]);

            DateTime? lastPaymentDate = Stamp(r["LastPaymentDate"]);

            bool isCompleted    = result.DocStatus == "CO" || result.DocStatus == "CL";
            bool delivered      = result.TotalQtyDelivered > 0;
            // Fully delivered only when every deliverable (stockable item) line is
            // fully received. Both counts already exclude charge / service / non-
            // stocked lines (see LoadDeliveryStats), so a fully received order with
            // a freight or landed-cost charge line no longer stays "partial".
            // Count-based (not a sum comparison) so an over-received line cannot
            // mask a short one.
            bool fullyDelivered = result.DeliverableLineCount > 0
                                  && result.FullyReceivedLineCount >= result.DeliverableLineCount;
            bool invoiced       = orderInvoiceCount > 0;
            // Payment is "done" (→ "Payment Completed", green) only when every
            // invoice of the order is fully paid. Any other state (no payment or a
            // partial payment leaving a balance) is treated as not done and the
            // panel shows "Pending Amount".
            bool paid           = orderInvoiceCount > 0 && paidInvoiceCount >= orderInvoiceCount;

            result.IsCompleted        = isCompleted;
            result.IsWithVendor       = isCompleted;
            result.IsExpectedDelivery = isCompleted && result.DatePromised.HasValue;
            result.IsPartialDelivered = delivered;
            result.IsFullyDelivered   = fullyDelivered;
            result.IsInvoiceRaised    = invoiced;
            result.IsPaymentDone      = paid;
            result.CurrentStage       = ComputeCurrentStage(result);

            // ----- With Vendor: has the order been e-mailed out? -----
            LoadEmailSent(C_Order_ID, result);

            // ----- Per-stage action dates (for the progress stepper) -----
            result.OrderCompletedDate = GetOrderCompletedDate(C_Order_ID);
            result.LastReceiptDate = Stamp(r["LastReceiptDate"]);
            result.LastInvoiceDate = GetLastInvoiceDate(C_Order_ID);
            // Payment Completed shows when the payment was completed (its workflow
            // DocComplete stamp), not the date it was booked against. A payment
            // without a completed workflow node falls back to its transaction date
            // so the stage is never left blank.
            result.LastPaymentDate = GetLastPaymentDate(C_Order_ID) ?? lastPaymentDate;

            // ----- Line items -----
            result.Lines = LoadLines(C_Order_ID, result.StdPrecision);

            // ----- Origin documents (sales order / requisition / contract) -----
            //        Requisition and contract reference are loaded here so the
            //        Generated From strip only ever shows origins that exist.
            LoadOrigins(C_Order_ID, result);

            // ----- Notes (order header + per-line, mirrors Sales Order overview) -----
            result.Notes = LoadNotes(C_Order_ID);

            // ----- E-mails sent against the order (MailAttachment1) -----
            // Loaded once: the Emails section lists them all, the activity feed
            // merges the same rows in with everything else.
            result.Emails = LoadEmails(C_Order_ID);

            // ----- Recent activity (CM_ChatEntry + document milestones) -----
            // VAS163 2026-11-10: Activity section commented out (6-Nov retest2, All Right Panels).
            // result.Activity = LoadActivity(C_Order_ID, result.Emails);

            // ----- Documents raised from this PO (openable GRNs / invoices) -----
            result.Documents = LoadDocuments(C_Order_ID);

            // ----- Line change history (C_OrderLineHistory) -----
            result.History = LoadHistory(C_Order_ID);

            // ----- Landed cost (per cost-component: expected vs actual) -----
            result.LandedCostComponents = LoadLandedCostComponents(result);

            return result;
        }

        /// <summary>
        /// Resolves a window's AD_Window_ID from its name (AD_Window.Name) for the
        /// panel's record-open path. A record whose screen is not the table's
        /// default zoom target — the RFQ, which opens the VAS_RFQ window — is
        /// opened by naming its window instead, and the name is only ever turned
        /// into an id here, against the dictionary.
        ///
        /// Restricted to windows this tenant can see (AD_Client_ID 0 or its own),
        /// preferring the tenant's own row over the system one. Whether the ROLE
        /// may open it is the platform's call, made when the window is started.
        /// </summary>
        /// <param name="ctx">User context (client).</param>
        /// <param name="windowName">Window name to resolve.</param>
        /// <returns>The window id, or 0 when the name resolves to nothing.</returns>
        public int GetWindowId(Ctx ctx, string windowName)
        {
            if (string.IsNullOrEmpty(windowName)) return 0;
            try
            {
                string sql = @"SELECT w.AD_Window_ID
                                 FROM AD_Window w
                                WHERE w.Name        = @Name
                                  AND w.IsActive    = 'Y'
                                  AND w.AD_Client_ID IN (0, @AD_Client_ID)
                                ORDER BY w.AD_Client_ID DESC";
                SqlParameter[] param = new SqlParameter[]
                {
                    new SqlParameter("@Name", windowName.Trim()),
                    new SqlParameter("@AD_Client_ID", ctx == null ? 0 : ctx.GetAD_Client_ID())
                };
                DataSet ds = DB.ExecuteDataset(sql, param, null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                    return 0;
                return Util.GetValueOfInt(ds.Tables[0].Rows[0]["AD_Window_ID"]);
            }
            catch (Exception ex)
            {
                _log.Severe("GetWindowId (" + windowName + "): " + ex.Message);
                return 0;
            }
        }

        /// <summary>
        /// Determines the current progress stage (1..7) as the highest reached
        /// milestone. Stage 5 (Partial Delivered) is "reached" once any quantity
        /// has been received.
        /// </summary>
        /// <param name="d">Partly-populated overview data.</param>
        /// <returns>The 1-based current stage number.</returns>
        private int ComputeCurrentStage(PurchaseOrderOverviewData d)
        {
            int stage = 1;                              // Drafted (always reached)
            // A prepared order (IP) is on its way to Completed: the stage is
            // current but not reached, so the panel captions it "In progress"
            // rather than "Pending" and the badge stops reading "Drafted".
            if (d.DocStatus == "IP")  stage = 2;        // Completed under way
            if (d.IsCompleted)        stage = 3;        // Completed + With Vendor
            if (d.IsExpectedDelivery) stage = 4;        // Expected Delivery scheduled
            if (d.IsPartialDelivered) stage = 5;        // Partial / received
            if (d.IsInvoiceRaised)    stage = 6;        // Invoice Raised
            if (d.IsPaymentDone)      stage = 7;        // Payment Done
            return stage;
        }

        /// <summary>
        /// Concatenates the available C_Location parts into a single display
        /// address, skipping empty segments.
        /// </summary>
        private string BuildAddress(string address1, string address2, string city,
                                    string region, string postal, string country)
        {
            List<string> parts = new List<string>();
            if (!string.IsNullOrEmpty(address1)) parts.Add(address1.Trim());
            if (!string.IsNullOrEmpty(address2)) parts.Add(address2.Trim());

            List<string> cityLine = new List<string>();
            if (!string.IsNullOrEmpty(city))    cityLine.Add(city.Trim());
            if (!string.IsNullOrEmpty(region))  cityLine.Add(region.Trim());
            if (!string.IsNullOrEmpty(postal))  cityLine.Add(postal.Trim());
            if (cityLine.Count > 0) parts.Add(string.Join(" ", cityLine));

            if (!string.IsNullOrEmpty(country)) parts.Add(country.Trim());
            return string.Join(", ", parts);
        }

        /// <summary>
        /// Returns the order's total tax = SUM(C_OrderTax.TaxAmt). Works for both
        /// tax-exclusive and tax-inclusive (IsTaxIncluded='Y') price lists — the
        /// platform stores the extracted tax here in both cases. Kept as a
        /// standalone query (child of an already authorized order) so it never
        /// reaches the MRole rewriter on the main SELECT.
        /// </summary>
        /// <param name="C_Order_ID">Owning purchase order id.</param>
        private decimal GetOrderTaxAmt(int C_Order_ID)
        {
            try
            {
                string sql = @"SELECT COALESCE(SUM(ot.TaxAmt), 0) AS TaxAmt
                                 FROM C_OrderTax ot
                                WHERE ot.C_Order_ID = @C_Order_ID
                                  AND ot.IsActive   = 'Y'";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                    return 0;
                return Util.GetValueOfDecimal(ds.Tables[0].Rows[0]["TaxAmt"]);
            }
            catch (Exception ex)
            {
                _log.Severe("GetOrderTaxAmt (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
                return 0;
            }
        }

        /// <summary>
        /// SUM(C_OrderLine.LineNetAmt) over the order's active lines, and whether the
        /// order's PRICE LIST is tax-inclusive (the flag MOrderLine wrote LineNetAmt
        /// under: gross on a tax-inclusive list, net otherwise). Falls back to
        /// C_Order.TotalLines (and "not inclusive") when the lines cannot be read.
        /// Standalone query, child of an already authorized order, for the reason
        /// GetOrderTaxAmt gives. One bind name, once. (25-Sep-2026)
        /// </summary>
        /// <param name="C_Order_ID">Owning purchase order id.</param>
        /// <param name="totalLines">C_Order.TotalLines, the fallback.</param>
        /// <param name="taxIncluded">C_Order.IsTaxIncluded of the order.</param>
        private decimal GetOrderLinesNet(int C_Order_ID, decimal totalLines, out bool taxIncluded)
        {
            taxIncluded = false;
            try
            {
                // One order row, no GROUP BY (a scalar sub-select beside a GROUP BY is
                // an Oracle trap - ORA-22818).
                string sql = @"SELECT COALESCE(o.IsTaxIncluded, 'N') AS IsTaxIncluded,
                                      (SELECT COALESCE(SUM(ol.LineNetAmt), 0)
                                         FROM C_OrderLine ol
                                        WHERE ol.C_Order_ID = o.C_Order_ID
                                          AND ol.IsActive   = 'Y') AS LinesNet
                                 FROM C_Order o
                                WHERE o.C_Order_ID = @C_Order_ID";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                    return totalLines;
                DataRow r = ds.Tables[0].Rows[0];
                taxIncluded = Util.GetValueOfString(r["IsTaxIncluded"]) == "Y";
                return Util.GetValueOfDecimal(r["LinesNet"]);
            }
            catch (Exception ex)
            {
                _log.Severe("GetOrderLinesNet (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
                return totalLines;
            }
        }

        /// <summary>
        /// Computes the delivery aggregates over the order's *deliverable* lines
        /// only — stockable item products (M_Product.ProductType = 'I' AND
        /// IsStocked = 'Y'). Charge, service and non-stocked product lines carry a
        /// QtyOrdered but are never updated with a QtyDelivered by a goods receipt
        /// (mirrors the platform's own receivable-line test in
        /// MInOut.AddServiceLines / MOrder.ReserveStock), so counting them made a
        /// fully received order look only partially delivered.
        ///
        /// Deliberately a standalone query (not subselects in the main SELECT):
        /// the main query is rewritten by MRole.AddAccessSQL, and a joined
        /// M_Product alias living only inside a subselect there is prone to the
        /// same ORA-00904 that moved GetOrderCompletedDate out. Run separately it
        /// never reaches that rewriter. Child of an already authorized order.
        /// </summary>
        /// <param name="C_Order_ID">Owning purchase order id.</param>
        /// <param name="d">Overview data to populate (delivery fields only).</param>
        private void LoadDeliveryStats(int C_Order_ID, PurchaseOrderOverviewData d)
        {
            try
            {
                //  Received-card quantities count Item-type products only
                //  (M_Product.ProductType = 'I') — charge lines (no product) are
                //  dropped by the INNER JOIN, and every non-item product type
                //  (service / expense / resource / online) is excluded by the
                //  CASE, so the card reflects goods quantities alone. The
                //  deliverable / fully-received line counts use the same Item
                //  filter (VAS163 2026-12-03: no longer IsStocked = 'Y' only - a
                //  non-stocked item is received through the GRN as well).
                //
                //  Quantities are reported in the line's ENTERED (selected) unit of
                //  measure — C_OrderLine.QtyEntered — which is what the line rows
                //  show. QtyOrdered / QtyDelivered are the converted base-UOM
                //  figures, so on an order keyed in a non-base UOM (2 BOX = 24 EA)
                //  the cards read 24 while every line read 2. The delivered figure
                //  is converted onto the same scale with the line's own entered /
                //  base ratio, so both halves of "received of ordered" agree.
                //  MIN / MAX of the UOM symbol tell the caller whether the whole
                //  order shares one unit (they match) or mixes several (they do
                //  not) — a mixed order shows no unit label.
                //  A line counts when it is an Item product (stocked or not - the
                //  Stocked flag no longer drops it); charge lines and every other
                //  product type are left out. Item lines are received through the
                //  GRN (QtyDelivered).
                // VAS163 2026-12-03: Received card counts every Item product line (stocked or not) and
                // nothing else - charge lines and non-item product types are excluded. Received = the
                // GRN-updated QtyDelivered only (a non-stocked item is received through the GRN too), so
                // an invoice no longer marks a line received before any GRN is completed.
                string inc = "(p.ProductType = 'I')";
                string recv = "ol.QtyDelivered";
                string sql = @"SELECT
                                  COALESCE(SUM(CASE WHEN " + inc + @"
                                               THEN ol.QtyEntered   ELSE 0 END), 0) AS TotalQtyOrdered,
                                  COALESCE(SUM(CASE WHEN " + inc + @"
                                               THEN (" + recv + @") *
                                                    CASE WHEN ol.QtyOrdered <> 0
                                                         THEN ol.QtyEntered / ol.QtyOrdered
                                                         ELSE 1 END
                                               ELSE 0 END), 0) AS TotalQtyDelivered,
                                  SUM(CASE WHEN " + inc + @"
                                           THEN 1 ELSE 0 END)  AS DeliverableLineCount,
                                  SUM(CASE WHEN " + inc + @"
                                                AND (" + recv + @") >= ol.QtyOrdered
                                           THEN 1 ELSE 0 END)  AS FullyReceivedLineCount,
                                  MIN(CASE WHEN " + inc + @"
                                           THEN " + UomLabelExpr + @" END) AS MinUOMSymbol,
                                  MAX(CASE WHEN " + inc + @"
                                           THEN " + UomLabelExpr + @" END) AS MaxUOMSymbol,
                                  MAX(CASE WHEN " + inc + @"
                                           THEN uom.StdPrecision ELSE 0 END) AS QtyPrecision
                               FROM C_OrderLine ol
                               LEFT OUTER JOIN M_Product p ON (p.M_Product_ID = ol.M_Product_ID)
                               LEFT OUTER JOIN C_UOM uom ON (uom.C_UOM_ID = ol.C_UOM_ID)
                              WHERE ol.C_Order_ID  = @C_Order_ID
                                AND ol.IsActive    = 'Y'
                                AND ol.QtyOrdered  > 0";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                    return;

                DataRow r = ds.Tables[0].Rows[0];
                d.TotalQtyOrdered        = Util.GetValueOfDecimal(r["TotalQtyOrdered"]);
                d.TotalQtyDelivered      = Util.GetValueOfDecimal(r["TotalQtyDelivered"]);
                d.DeliverableLineCount   = Util.GetValueOfInt(r["DeliverableLineCount"]);
                d.FullyReceivedLineCount = Util.GetValueOfInt(r["FullyReceivedLineCount"]);
                d.QtyPrecision           = Util.GetValueOfInt(r["QtyPrecision"]);

                // One unit for the whole order, or none at all: a mixed-UOM order
                // must not label a summed figure with one line's unit.
                string minUom = Util.GetValueOfString(r["MinUOMSymbol"]);
                string maxUom = Util.GetValueOfString(r["MaxUOMSymbol"]);
                d.QtyUOMSymbol = (minUom == maxUom) ? minUom : "";
            }
            catch (Exception ex)
            {
                _log.Severe("LoadDeliveryStats (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Loads C_OrderLine rows for the given purchase order with product /
        /// charge metadata, UOM symbol, price precision and a derived received
        /// state per line. Child of an already authorized order, so no separate
        /// MRole filter is applied here.
        /// </summary>
        /// <param name="C_Order_ID">Owning purchase order id.</param>
        /// <param name="defaultPrecision">Currency precision fallback.</param>
        /// <returns>Ordered list of line rows (may be empty).</returns>
        private List<PurchaseOrderLineData> LoadLines(int C_Order_ID, int defaultPrecision)
        {
            List<PurchaseOrderLineData> lines = new List<PurchaseOrderLineData>();

            string sql = @"SELECT
                              ol.C_OrderLine_ID,
                              ol.Line,
                              ol.QtyEntered,
                              ol.QtyOrdered,
                              ol.QtyDelivered,
                              ol.QtyInvoiced,
                              ol.PriceActual,
                              ol.LineNetAmt,
                              ol.BudgetViolationAmount,
                              ol.DatePromised,
                              ol.Description    AS LineDescription,
                              ol.M_Product_ID,
                              ol.C_Charge_ID,
                              p.Name            AS ProductName,
                              p.Value           AS ProductValue,
                              p.ProductType     AS ProductType,
                              ch.Name           AS ChargeName,
                              " + UomLabelExpr + @" AS UOMSymbol,
                              uom.StdPrecision  AS UOMPrecision,
                              asi.Description   AS AttributeSetInstance,
                              COALESCE(pl.PricePrecision, 2) AS PricePrecision,
                              -- Received quantity in the ORDER LINE's entered UOM, so
                              -- it reads on the same scale and carries the same unit
                              -- label as the ordered quantity (C_OrderLine.QtyEntered).
                              -- The receipt is summed in the common base UOM
                              -- (M_InOutLine.MovementQty) and converted with the order
                              -- line's own entered / base ratio: M_InOutLine.QtyEntered
                              -- is the RECEIPT's entered figure, which is in the
                              -- receipt line's own UOM and need not be the one the
                              -- order was keyed in (a PO in BOX received in EA
                              -- reported the EA count against a BOX label).
                              (SELECT COALESCE(SUM(COALESCE(iol.MovementQty, 0)), 0)
                                 FROM M_InOutLine iol
                                 INNER JOIN M_InOut io ON (io.M_InOut_ID = iol.M_InOut_ID)
                                WHERE iol.C_OrderLine_ID = ol.C_OrderLine_ID
                                  AND COALESCE(iol.IsActive, 'Y') = 'Y'
                                  AND COALESCE(io.IsActive, 'Y')  = 'Y'
                                  AND io.DocStatus IN ('CO', 'CL'))
                              * CASE WHEN ol.QtyOrdered <> 0
                                     THEN ol.QtyEntered / ol.QtyOrdered
                                     ELSE 1 END                      AS QtyReceivedEntered
                           FROM C_OrderLine ol
                           LEFT OUTER JOIN M_Product   p   ON (ol.M_Product_ID = p.M_Product_ID)
                           LEFT OUTER JOIN C_Charge    ch  ON (ol.C_Charge_ID  = ch.C_Charge_ID)
                           LEFT OUTER JOIN C_UOM       uom ON (ol.C_UOM_ID     = uom.C_UOM_ID)
                           LEFT OUTER JOIN M_AttributeSetInstance asi ON (asi.M_AttributeSetInstance_ID = ol.M_AttributeSetInstance_ID
                                                                          AND ol.M_AttributeSetInstance_ID > 0)
                           LEFT OUTER JOIN C_Order     o   ON (ol.C_Order_ID   = o.C_Order_ID)
                           LEFT OUTER JOIN M_PriceList pl  ON (o.M_PriceList_ID = pl.M_PriceList_ID)
                           WHERE ol.C_Order_ID = @C_Order_ID
                             AND ol.IsActive   = 'Y'
                           ORDER BY ol.Line";

            SqlParameter[] param = new SqlParameter[]
            {
                new SqlParameter("@C_Order_ID", C_Order_ID)
            };

            DataSet ds = DB.ExecuteDataset(sql, param, null);
            if (ds == null || ds.Tables.Count == 0)
                return lines;

            foreach (DataRow r in ds.Tables[0].Rows)
            {
                PurchaseOrderLineData ln = new PurchaseOrderLineData();
                ln.C_OrderLine_ID = Util.GetValueOfInt(r["C_OrderLine_ID"]);
                ln.Line           = Util.GetValueOfInt(r["Line"]);
                ln.QtyEntered     = Util.GetValueOfDecimal(r["QtyEntered"]);
                ln.QtyOrdered     = Util.GetValueOfDecimal(r["QtyOrdered"]);
                ln.QtyDelivered   = Util.GetValueOfDecimal(r["QtyDelivered"]);
                ln.QtyReceivedEntered = Util.GetValueOfDecimal(r["QtyReceivedEntered"]);
                ln.QtyInvoiced    = Util.GetValueOfDecimal(r["QtyInvoiced"]);
                ln.PriceActual    = Util.GetValueOfDecimal(r["PriceActual"]);
                ln.LineNetAmt     = Util.GetValueOfDecimal(r["LineNetAmt"]);
                ln.BudgetViolationAmount = Util.GetValueOfDecimal(r["BudgetViolationAmount"]);
                ln.DatePromised   = Stamp(r["DatePromised"]);
                ln.Description    = Util.GetValueOfString(r["LineDescription"]);
                ln.M_Product_ID   = Util.GetValueOfInt(r["M_Product_ID"]);
                ln.C_Charge_ID    = Util.GetValueOfInt(r["C_Charge_ID"]);
                ln.ProductName    = Util.GetValueOfString(r["ProductName"]);
                ln.ProductValue   = Util.GetValueOfString(r["ProductValue"]);
                ln.ProductType    = Util.GetValueOfString(r["ProductType"]);
                ln.ChargeName     = Util.GetValueOfString(r["ChargeName"]);
                ln.UOMSymbol      = Util.GetValueOfString(r["UOMSymbol"]);
                ln.UOMPrecision   = Util.GetValueOfInt(r["UOMPrecision"]);
                ln.AttributeSetInstance = Util.GetValueOfString(r["AttributeSetInstance"]);
                ln.PricePrecision = Util.GetValueOfInt(r["PricePrecision"]);

                if (string.IsNullOrEmpty(ln.ProductName) && !string.IsNullOrEmpty(ln.ChargeName))
                    ln.ProductName = ln.ChargeName;

                // Derived received state: full / part / none.
                if (ln.QtyOrdered > 0 && ln.QtyDelivered >= ln.QtyOrdered)
                    ln.RecvState = "full";
                else if (ln.QtyDelivered > 0)
                    ln.RecvState = "part";
                else
                    ln.RecvState = "none";

                lines.Add(ln);
            }
            return lines;
        }

        /// <summary>
        /// Loads the PO's origin references shown in the Generated From strip so
        /// it only ever renders origins that actually exist:
        ///   - Requisition(s): the requisition whose lines were converted into
        ///     this PO (M_RequisitionLine.C_OrderLine_ID -> this order's lines).
        ///   - Contract reference: C_Order.VAS_ContractMaster_ID ->
        ///     VAS_ContractMaster.DocumentNo. That column is module-optional, so
        ///     it is read under its own guard.
        ///   - RFQ: the request for quotation the PO was raised from, reached
        ///     through the winning response (C_RfQResponse.C_Order_ID).
        ///   - Requisition through the RFQ: when the direct requisition link is
        ///     absent, C_RfQ.M_Requisition_ID walks the rest of the chain
        ///     (Requisition -> RFQ -> PO) so the original requisition still shows.
        ///   - Project: the project line the PO was generated for
        ///     (C_ProjectLine.C_OrderPO_ID).
        ///   - Blanket Order: the blanket the PO was released against
        ///     (C_Order.C_Order_Blanket -> a C_Order with IsBlanketTrx = 'Y').
        /// (The sales-order origin, Ref_Order_ID, is read in the main query.)
        /// </summary>
        private void LoadOrigins(int C_Order_ID, PurchaseOrderOverviewData d)
        {
            // --- Requisition(s): first requisition + distinct requisition count. ---
            try
            {
                //  The link is written from either side: Create PO from
                //  Requisition sets M_RequisitionLine.C_OrderLine_ID, while the
                //  New Purchase Order (VAS_204) and Open Requisitions (VAS_217)
                //  widgets set C_OrderLine.M_RequisitionLine_ID only — accept both.
                //  (29-Oct-2026) The Open Requisitions widget now writes both sides.
                string sql = @"SELECT r.M_Requisition_ID, r.DocumentNo
                                 FROM C_OrderLine ol
                                 INNER JOIN M_RequisitionLine rl
                                    ON (rl.C_OrderLine_ID = ol.C_OrderLine_ID
                                        OR rl.M_RequisitionLine_ID = ol.M_RequisitionLine_ID)
                                 INNER JOIN M_Requisition r ON (rl.M_Requisition_ID = r.M_Requisition_ID)
                                WHERE ol.C_Order_ID = @C_Order_ID
                                  AND r.IsActive    = 'Y'
                                GROUP BY r.M_Requisition_ID, r.DocumentNo
                                ORDER BY r.M_Requisition_ID";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    DataRow r0 = ds.Tables[0].Rows[0];
                    d.RequisitionId    = Util.GetValueOfInt(r0["M_Requisition_ID"]);
                    d.RequisitionDocNo = Util.GetValueOfString(r0["DocumentNo"]);
                    d.RequisitionCount = ds.Tables[0].Rows.Count;
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadOrigins/Requisition (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }

            // --- Contract reference (module-optional VAS_ContractMaster_ID). ---
            //  Read in two independent steps so the Generated From strip shows the
            //  contract chip whenever the order carries a VAS_ContractMaster_ID,
            //  even if the master row itself can't be read: (1) the id from
            //  C_Order alone (no join, so a missing/edge-case VAS_ContractMaster
            //  table can't suppress the chip); (2) the human DocumentNo enriched
            //  separately. If step 2 fails the chip still renders (with "#id").
            try
            {
                string sqlId = @"SELECT o.VAS_ContractMaster_ID AS ContractId
                                   FROM C_Order o
                                  WHERE o.C_Order_ID = @C_Order_ID";
                DataSet dsId = DB.ExecuteDataset(sqlId, OrderParam(C_Order_ID), null);
                if (dsId != null && dsId.Tables.Count > 0 && dsId.Tables[0].Rows.Count > 0)
                    d.ContractMasterId = Util.GetValueOfInt(dsId.Tables[0].Rows[0]["ContractId"]);
            }
            catch (Exception ex)
            {
                // A deployment without the VAS_ContractMaster_ID column reaches
                // here; keep the overview working (no contract chip).
                _log.Severe("LoadOrigins/ContractId (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }

            if (d.ContractMasterId > 0)
            {
                try
                {
                    string sqlNo = @"SELECT cm.DocumentNo AS ContractNo
                                       FROM VAS_ContractMaster cm
                                      WHERE cm.VAS_ContractMaster_ID = @VAS_ContractMaster_ID";
                    SqlParameter[] p = new SqlParameter[]
                    {
                        new SqlParameter("@VAS_ContractMaster_ID", d.ContractMasterId)
                    };
                    DataSet dsNo = DB.ExecuteDataset(sqlNo, p, null);
                    if (dsNo != null && dsNo.Tables.Count > 0 && dsNo.Tables[0].Rows.Count > 0)
                        d.ContractMasterNo = Util.GetValueOfString(dsNo.Tables[0].Rows[0]["ContractNo"]);
                }
                catch (Exception ex)
                {
                    // Contract number is a nicety; the chip still shows the id.
                    _log.Severe("LoadOrigins/ContractNo (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
                }
            }

            // --- RFQ: the request for quotation this PO was raised from. ---
            //  RfQCreatePO writes the order back onto the winning response
            //  (C_RfQResponse.C_Order_ID), so the response is what ties the two
            //  together. The RFQ also remembers the requisition it was raised
            //  from (C_RfQ.M_Requisition_ID) — read here so the chain
            //  Requisition -> RFQ -> PO can be walked below.
            int rfqRequisitionId = 0;
            try
            {
                // C_RfQ carries Name always; DocumentNo only in schemas that have
                // it, so the identifier is chosen under a column guard.
                string rfqNoExpr = ColumnExists("C_RfQ", "DocumentNo")
                    ? "COALESCE(rq.DocumentNo, rq.Name)"
                    : "rq.Name";

                string sql = @"SELECT rq.C_RfQ_ID          AS RfqId,
                                      " + rfqNoExpr + @"   AS RfqNo,
                                      rq.M_Requisition_ID  AS RfqRequisitionId
                                 FROM C_RfQResponse rr
                                 INNER JOIN C_RfQ rq ON (rq.C_RfQ_ID = rr.C_RfQ_ID)
                                WHERE rr.C_Order_ID = @C_Order_ID
                                  AND COALESCE(rr.IsActive, 'Y') = 'Y'
                                  AND COALESCE(rq.IsActive, 'Y') = 'Y'
                                GROUP BY rq.C_RfQ_ID, " + rfqNoExpr + @", rq.M_Requisition_ID
                                ORDER BY rq.C_RfQ_ID";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    DataRow r0 = ds.Tables[0].Rows[0];
                    d.RfqId          = Util.GetValueOfInt(r0["RfqId"]);
                    d.RfqNo          = Util.GetValueOfString(r0["RfqNo"]);
                    d.RfqCount       = ds.Tables[0].Rows.Count;
                    rfqRequisitionId = Util.GetValueOfInt(r0["RfqRequisitionId"]);
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadOrigins/RfQ (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }

            // --- Requisition reached through the RFQ (Requisition -> RFQ -> PO). ---
            //  Only when the direct path above found nothing: a PO raised from an
            //  RFQ has no M_RequisitionLine.C_OrderLine_ID link of its own, so the
            //  original requisition is only reachable through the RFQ.
            if (d.RequisitionId <= 0 && rfqRequisitionId > 0)
            {
                try
                {
                    string sql = @"SELECT r.M_Requisition_ID, r.DocumentNo
                                     FROM M_Requisition r
                                    WHERE r.M_Requisition_ID = @M_Requisition_ID
                                      AND COALESCE(r.IsActive, 'Y') = 'Y'";
                    SqlParameter[] p = new SqlParameter[]
                    {
                        new SqlParameter("@M_Requisition_ID", rfqRequisitionId)
                    };
                    DataSet ds = DB.ExecuteDataset(sql, p, null);
                    if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                    {
                        DataRow r0 = ds.Tables[0].Rows[0];
                        d.RequisitionId    = Util.GetValueOfInt(r0["M_Requisition_ID"]);
                        d.RequisitionDocNo = Util.GetValueOfString(r0["DocumentNo"]);
                        d.RequisitionCount = 1;
                        d.IsRequisitionViaRfq = true;
                    }
                }
                catch (Exception ex)
                {
                    _log.Severe("LoadOrigins/RequisitionViaRfQ (C_Order_ID="
                                + C_Order_ID + "): " + ex.Message);
                }
            }

            // --- Project: the project line this PO was generated for. ---
            //  ProjectGenPO stamps the order onto the project line it raised
            //  (C_ProjectLine.C_OrderPO_ID), so that column is the link.
            try
            {
                string sql = @"SELECT pj.C_Project_ID       AS ProjectId,
                                      COALESCE(pj.Value, pj.Name) AS ProjectNo,
                                      MAX(pj.Name)          AS ProjectName
                                 FROM C_ProjectLine pl
                                 INNER JOIN C_Project pj ON (pj.C_Project_ID = pl.C_Project_ID)
                                WHERE pl.C_OrderPO_ID = @C_Order_ID
                                  AND COALESCE(pl.IsActive, 'Y') = 'Y'
                                  AND COALESCE(pj.IsActive, 'Y') = 'Y'
                                GROUP BY pj.C_Project_ID, COALESCE(pj.Value, pj.Name)
                                ORDER BY pj.C_Project_ID";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                {
                    DataRow r0 = ds.Tables[0].Rows[0];
                    d.ProjectId   = Util.GetValueOfInt(r0["ProjectId"]);
                    d.ProjectNo   = Util.GetValueOfString(r0["ProjectNo"]);
                    d.ProjectName = Util.GetValueOfString(r0["ProjectName"]);
                    d.ProjectCount = ds.Tables[0].Rows.Count;
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadOrigins/Project (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }

            // --- Blanket Order: the blanket this PO was released against. ---
            //  A release order points back at its blanket through
            //  C_Order.C_Order_Blanket; the blanket itself is the order carrying
            //  IsBlanketTrx = 'Y'. That flag is re-checked on the parent so a
            //  stale reference to a non-blanket order cannot show up here.
            //  C_Order_Blanket is guarded — it is a module column and does not
            //  exist in every schema.
            LoadBlanketOrigin(C_Order_ID, d);

            // --- MRP plan run (module-optional VAMRP_PlanRun_ID). ---
            LoadPlanOrigin(C_Order_ID, d);
        }

        /// <summary>
        /// Remembers whether the blanket lookup is usable against this schema, so
        /// a database that genuinely has no C_Order_Blanket column reports its
        /// error once rather than on every order the panel opens.
        /// Null = not tried yet, false = the statement failed, true = it ran.
        /// </summary>
        private static bool? _blanketLookupUsable;

        /// <summary>
        /// The blanket purchase order this PO was released against
        /// (C_Order.C_Order_Blanket -> the blanket, itself a C_Order), for the
        /// Reference section's Blanket Order chip.
        ///
        /// The statement is ATTEMPTED rather than gated on ColumnExists. The
        /// dictionary guard was the single point at which this feature failed on
        /// both Oracle and PostgreSQL: C_Order_Blanket is written by the platform
        /// (MOrder.SetC_Order_Blanket, used by CreateReleaseDocFromBO), but a
        /// deployment whose AD_Column has no row for it — or whose AD_Table
        /// carries more than one row named C_Order, which made the guard's scalar
        /// sub-select raise instead of answer — reported "no such column" and the
        /// chip never appeared, however good the data was. Running the query and
        /// letting a genuinely missing column throw once is both more accurate and
        /// cheaper than asking the dictionary to describe the schema.
        ///
        /// IsBlanketTrx is neither required NOR selected: the release order's own
        /// reference is the part of the link the platform always writes, and
        /// reading a second optional flag only added another way for the statement
        /// to fail. Matches VAS_106's sales-side LoadBlanketOrigin.
        /// </summary>
        /// <param name="C_Order_ID">Selected purchase order id.</param>
        /// <param name="d">Overview being populated.</param>
        private void LoadBlanketOrigin(int C_Order_ID, PurchaseOrderOverviewData d)
        {
            // The header reference first — it names the blanket outright.
            if (_blanketLookupUsable != false)
            {
                // VAS163 2026-12-07: C_Order_Blanket is a VARCHAR column (Search reference). The join used
                // CAST(o.C_Order_Blanket AS INTEGER): Oracle stores '' as NULL, but PostgreSQL keeps '' (and any
                // non-numeric text) and the cast fails - and that one failure switched this lookup off for every
                // order until the app restarted. The column is now read as it is and parsed here; only a missing
                // column (the read itself failing) turns the lookup off. Same fix as VAS_106.
                string raw = null;
                try
                {
                    object v = DB.ExecuteScalar("SELECT C_Order_Blanket FROM C_Order WHERE C_Order_ID = @C_Order_ID",
                        OrderParam(C_Order_ID), null);
                    _blanketLookupUsable = true;
                    raw = v == null || v == DBNull.Value ? null : Convert.ToString(v, CultureInfo.InvariantCulture);
                }
                catch (Exception ex)
                {
                    // Almost certainly "no such column" on a schema without the
                    // blanket module. Recorded so the next order skips the attempt.
                    _blanketLookupUsable = false;
                    _log.Severe("LoadBlanketOrigin/header (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
                }

                decimal parsed;
                int blanketId = !string.IsNullOrWhiteSpace(raw)
                    && decimal.TryParse(raw.Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out parsed)
                    && parsed > 0m && parsed <= int.MaxValue ? (int)parsed : 0;
                if (blanketId > 0 && blanketId != C_Order_ID)
                {
                    try
                    {
                        // COALESCE, not NVL: this statement has to read the same on
                        // Oracle and PostgreSQL.
                        DataSet ds = DB.ExecuteDataset(@"SELECT bo.C_Order_ID AS BlanketId,
                                                                 bo.DocumentNo AS BlanketNo
                                                            FROM C_Order bo
                                                           WHERE bo.C_Order_ID = @Blanket_ID
                                                             AND COALESCE(bo.IsActive, 'Y') = 'Y'",
                            new SqlParameter[] { new SqlParameter("@Blanket_ID", blanketId) }, null);
                        if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                        {
                            DataRow r = ds.Tables[0].Rows[0];
                            d.BlanketOrderId = Util.GetValueOfInt(r["BlanketId"]);
                            d.BlanketOrderNo = Util.GetValueOfString(r["BlanketNo"]);
                            return;
                        }
                    }
                    catch (Exception ex)
                    {
                        _log.Severe("LoadBlanketOrigin/blanket (C_Order_ID=" + C_Order_ID + ", blanket=" + blanketId + "): " + ex.Message);
                    }
                }
            }

            LoadBlanketOriginFromLines(C_Order_ID, d);
        }

        /// <summary>
        /// Remembers whether the line-level blanket lookup is usable against this
        /// schema, so a database without C_OrderLine_Blanket_ID reports it once
        /// rather than on every order the panel opens.
        /// </summary>
        private static bool? _blanketLineLookupUsable;

        /// <summary>
        /// The blanket this PO was released against, resolved through its LINES
        /// (C_OrderLine.C_OrderLine_Blanket_ID -> the blanket's own order line ->
        /// that line's order).
        ///
        /// This is the fallback that makes the Blanket Order chip appear for
        /// release orders the header column does not describe, and it is not a
        /// rare case: the two records of the link are written by DIFFERENT code.
        /// The header column C_Order.C_Order_Blanket is stamped only by the
        /// CreateReleaseDocFromBO process (which sets it explicitly after copying),
        /// whereas the LINE reference is written by MOrder.CopyFrom for ANY
        /// document whose type IsReleaseDocument(). A release order raised through
        /// any other path therefore records its blanket on the lines ONLY, and a
        /// panel reading just the header found nothing to show — on every database,
        /// which is why this looked like neither an Oracle nor a PostgreSQL bug.
        ///
        /// Distinct blanket orders are counted so a release drawing on more than
        /// one blanket reports the first with a "+n more" tally, exactly as the
        /// requisition / RFQ / project origins already do. Ordered by id so the
        /// choice is stable between loads.
        /// </summary>
        /// <param name="C_Order_ID">Selected purchase order id.</param>
        /// <param name="d">Overview being populated.</param>
        private void LoadBlanketOriginFromLines(int C_Order_ID, PurchaseOrderOverviewData d)
        {
            if (_blanketLineLookupUsable == false) return;

            try
            {
                string sql = @"SELECT bo.C_Order_ID AS BlanketId,
                                      MAX(bo.DocumentNo) AS BlanketNo
                                 FROM C_OrderLine ol
                                INNER JOIN C_OrderLine bol
                                        ON (bol.C_OrderLine_ID = ol.C_OrderLine_Blanket_ID)
                                INNER JOIN C_Order bo
                                        ON (bo.C_Order_ID = bol.C_Order_ID)
                                WHERE ol.C_Order_ID = @C_Order_ID
                                  AND COALESCE(ol.IsActive, 'Y') = 'Y'
                                  AND COALESCE(bo.IsActive, 'Y') = 'Y'
                                GROUP BY bo.C_Order_ID
                                ORDER BY bo.C_Order_ID";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                _blanketLineLookupUsable = true;
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0) return;

                DataRow r = ds.Tables[0].Rows[0];
                d.BlanketOrderId    = Util.GetValueOfInt(r["BlanketId"]);
                d.BlanketOrderNo    = Util.GetValueOfString(r["BlanketNo"]);
                d.BlanketOrderCount = ds.Tables[0].Rows.Count;
            }
            catch (Exception ex)
            {
                // A schema without C_OrderLine_Blanket_ID simply has no line-level
                // link to read. Recorded so the next order skips the attempt.
                _blanketLineLookupUsable = false;
                _log.Severe("LoadBlanketOrigin/lines (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Loads notes for the Notes section, mirroring the Sales Order overview:
        /// the order header note (C_Order.Description) followed by each line's own
        /// note (product / charge name + line description). Composed in C# so the
        /// SQL stays portable (no DB-specific string functions).
        /// </summary>
        private List<NoteData> LoadNotes(int C_Order_ID)
        {
            List<NoteData> notes = new List<NoteData>();
            try
            {
                //  LEFT OUTER JOIN to C_OrderLine (with IsActive in the join, not
                //  the WHERE) so the C_Order row — and thus the header note
                //  (C_Order.Description) — is always returned even when the order
                //  has no active lines. An INNER JOIN dropped the whole result for
                //  a line-less PO (e.g. created manually or from a contract), which
                //  hid the Notes section even though Description had a value.
                string sql = @"SELECT o.Description  AS OrderNote,
                                      ol.Line        AS LineNo,
                                      ol.Description AS LineDescription,
                                      p.Name         AS ProductName,
                                      ch.Name        AS ChargeName
                                 FROM C_Order o
                                 LEFT OUTER JOIN C_OrderLine ol ON (ol.C_Order_ID = o.C_Order_ID
                                                                    AND ol.IsActive = 'Y')
                                 LEFT OUTER JOIN M_Product p  ON (p.M_Product_ID = ol.M_Product_ID)
                                 LEFT OUTER JOIN C_Charge  ch ON (ch.C_Charge_ID  = ol.C_Charge_ID)
                                WHERE o.C_Order_ID = @C_Order_ID
                                  AND o.IsActive   = 'Y'
                                ORDER BY ol.Line";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0) return notes;

                bool headerAdded = false;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    if (!headerAdded)
                    {
                        string headerNote = Util.GetValueOfString(r["OrderNote"]);
                        if (!string.IsNullOrEmpty(headerNote))
                            notes.Add(new NoteData { NoteType = "header", Text = headerNote.Trim() });
                        headerAdded = true;
                    }

                    // Per-line note = the description entered on C_OrderLine.
                    string lineDesc = Util.GetValueOfString(r["LineDescription"]);
                    if (string.IsNullOrEmpty(lineDesc)) continue;

                    string prod = Util.GetValueOfString(r["ProductName"]);
                    if (string.IsNullOrEmpty(prod)) prod = Util.GetValueOfString(r["ChargeName"]);

                    // Prefix with the line number (and product / charge, when present)
                    // so the C_OrderLine.Description is clearly shown and attributable.
                    int lineNo = Util.GetValueOfInt(r["LineNo"]);
                    string label = lineNo > 0 ? "#" + lineNo : "";
                    if (!string.IsNullOrEmpty(prod))
                        label = string.IsNullOrEmpty(label) ? prod.Trim() : label + " " + prod.Trim();

                    string text = string.IsNullOrEmpty(label)
                        ? lineDesc.Trim()
                        : label + " — " + lineDesc.Trim();
                    notes.Add(new NoteData { NoteType = "line", Text = text });
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadNotes (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
            return notes;
        }

        /// <summary>
        /// Loads the line change history (C_OrderLineHistory) for every line of
        /// the order — the prior versions the platform snapshots when a completed
        /// order line is re-activated / edited — newest change first per line.
        /// Column set mirrors the platform's proven PO line-history query.
        /// </summary>
        private List<HistoryData> LoadHistory(int C_Order_ID)
        {
            List<HistoryData> history = new List<HistoryData>();
            try
            {
                //  Filter on the history row's own C_Order_ID (populated by the
                //  platform snapshot) and LEFT JOIN the current order line, so a
                //  line that was later removed still shows its history — falling
                //  back to the snapshot's own Line sequence for display.
                // The panel draws a version beneath its line using the SAME columns
                // as the line itself, so the snapshot's promised date and delivered
                // quantity are read too. Both are guarded — a schema whose history
                // table omits them simply reports no date / no receipt.
                string promisedExpr = ColumnExists("C_OrderLineHistory", "DatePromised")
                    ? "olh.DatePromised" : "CAST(NULL AS DATE)";
                string deliveredExpr = ColumnExists("C_OrderLineHistory", "QtyDelivered")
                    ? "COALESCE(olh.QtyDelivered, 0)" : "0";

                string sql = @"SELECT olh.C_OrderLine_ID,
                                      COALESCE(ol.Line, olh.Line) AS LineNo,
                                      olh.Updated      AS ChangedOn,
                                      uu.Name          AS UpdatedByName,
                                      " + promisedExpr + @"  AS DatePromised,
                                      " + deliveredExpr + @" AS QtyDelivered,
                                      COALESCE(olh.QtyEntered, olh.QtyOrdered) AS QtyEntered,
                                      olh.QtyOrdered,
                                      olh.PriceActual,
                                      olh.LineNetAmt,
                                      olh.Discount,
                                      olh.Description  AS LineDescription,
                                      p.Name           AS ProductName,
                                      ch.Name          AS ChargeName,
                                      " + UomLabelExpr + @" AS UOMSymbol,
                                      COALESCE(uom.StdPrecision, 0) AS UOMPrecision,
                                      cur.StdPrecision AS StdPrecision
                                 FROM C_OrderLineHistory olh
                                 INNER JOIN C_Order o        ON (o.C_Order_ID = olh.C_Order_ID)
                                 LEFT OUTER JOIN C_OrderLine ol ON (ol.C_OrderLine_ID = olh.C_OrderLine_ID)
                                 LEFT OUTER JOIN M_Product p ON (p.M_Product_ID = olh.M_Product_ID)
                                 LEFT OUTER JOIN C_Charge  ch ON (ch.C_Charge_ID = olh.C_Charge_ID)
                                 LEFT OUTER JOIN C_UOM uom   ON (uom.C_UOM_ID = olh.C_UOM_ID)
                                 LEFT OUTER JOIN AD_User uu  ON (uu.AD_User_ID = olh.UpdatedBy)
                                 INNER JOIN C_Currency cur   ON (cur.C_Currency_ID = o.C_Currency_ID)
                                WHERE olh.C_Order_ID = @C_Order_ID
                                ORDER BY COALESCE(ol.Line, olh.Line), olh.Updated DESC";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0) return history;

                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    HistoryData h = new HistoryData();
                    h.C_OrderLine_ID = Util.GetValueOfInt(r["C_OrderLine_ID"]);
                    h.LineNo         = Util.GetValueOfInt(r["LineNo"]);
                    h.ChangedOn      = Stamp(r["ChangedOn"]);
                    h.UpdatedByName  = Util.GetValueOfString(r["UpdatedByName"]);
                    h.DatePromised   = Stamp(r["DatePromised"]);
                    h.QtyDelivered   = Util.GetValueOfDecimal(r["QtyDelivered"]);
                    h.QtyEntered     = Util.GetValueOfDecimal(r["QtyEntered"]);
                    h.QtyOrdered     = Util.GetValueOfDecimal(r["QtyOrdered"]);
                    h.PriceActual    = Util.GetValueOfDecimal(r["PriceActual"]);
                    h.LineNetAmt     = Util.GetValueOfDecimal(r["LineNetAmt"]);
                    h.Discount       = Util.GetValueOfDecimal(r["Discount"]);
                    h.Description    = Util.GetValueOfString(r["LineDescription"]);
                    h.ProductName    = Util.GetValueOfString(r["ProductName"]);
                    h.ChargeName     = Util.GetValueOfString(r["ChargeName"]);
                    h.UOMSymbol      = Util.GetValueOfString(r["UOMSymbol"]);
                    h.UOMPrecision   = Util.GetValueOfInt(r["UOMPrecision"]);
                    h.StdPrecision   = Util.GetValueOfInt(r["StdPrecision"]);
                    if (string.IsNullOrEmpty(h.ProductName) && !string.IsNullOrEmpty(h.ChargeName))
                        h.ProductName = h.ChargeName;
                    history.Add(h);
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadHistory (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
            return history;
        }

        /// <summary>
        /// Builds the Recent Activity feed from real purchase-order events —
        /// chat notes (CM_ChatEntry), goods receipts (M_InOut), vendor invoices
        /// (C_Invoice), allocated payments (C_Payment) and the order's own
        /// create / approve milestones (C_Order) — merged and ordered
        /// newest-first (capped at the most recent entries). Each source is
        /// loaded under its own guard so a DB-level issue with one degrades to a
        /// partial feed (logged via _log.Severe) rather than breaking the
        /// overview. The resulting rows carry a <see cref="ActivityData.Type"/>
        /// (note | grn | invoice | payment | approval | created) that the client
        /// maps to a tag + icon.
        /// </summary>
        /// <param name="C_Order_ID">Owning purchase order id.</param>
        /// <returns>Activity rows ordered newest-first (may be empty).</returns>
        private List<ActivityData> LoadActivity(int C_Order_ID, List<EmailData> emails)
        {
            // The feed is the record's lifecycle, so it is not trimmed to a
            // headline few: an order re-activated and re-completed several times
            // carries a long, legitimate history and every step has to survive.
            // The cap is only a runaway guard.
            const int MAX_ENTRIES = 200;

            List<ActivityData> activity = new List<ActivityData>();
            LoadNoteActivity(C_Order_ID, activity);
            LoadEmailActivity(emails, activity);
            LoadReceiptActivity(C_Order_ID, activity);
            LoadInvoiceActivity(C_Order_ID, activity);
            LoadPaymentActivity(C_Order_ID, activity);
            LoadOrderMilestoneActivity(C_Order_ID, activity);
            LoadOrderWorkflowActivity(C_Order_ID, activity);
            LoadOrderChangeActivity(C_Order_ID, activity);
            // Appointments, tasks, calls and letters filed against the order.
            LoadSharedSourceActivity(C_Order_ID, activity);

            // Newest first; entries with no timestamp sink to the bottom.
            activity.Sort((a, b) =>
                b.Created.GetValueOrDefault(DateTime.MinValue)
                 .CompareTo(a.Created.GetValueOrDefault(DateTime.MinValue)));

            if (activity.Count > MAX_ENTRIES)
                activity = activity.GetRange(0, MAX_ENTRIES);
            return activity;
        }

        /// <summary>Reads the appointment / task / call / letter sources every
        /// overview panel shares (VAS_ActivitySourcesModel).</summary>
        private readonly VAS_ActivitySourcesModel _activitySources = new VAS_ActivitySourcesModel();

        /// <summary>
        /// Every date and timestamp this panel hands the client is read through
        /// here rather than through Util.GetValueOfDateTime directly, so the
        /// DateTimeKind the PROVIDER tagged the value with cannot reach the JSON.
        /// Oracle tags Unspecified and Npgsql tags Utc or Local; Newtonsoft writes
        /// a zone designator for the latter two and none for the first, and the
        /// panel's parseDbDate reads the two shapes differently — which is why
        /// times were hours out on PostgreSQL. A no-op for a value that is already
        /// Unspecified, so the Oracle path is untouched. See
        /// VAS_ActivitySourcesModel.Stamp for the full account.
        /// </summary>
        private static DateTime? Stamp(object value)
        {
            return VAS_ActivitySourcesModel.Stamp(value);
        }

        /// <summary>
        /// The correspondence and engagement sources shared with every other
        /// overview panel: appointments and tasks (AppointmentsInfo, split on
        /// IsTask), calls (VA048_CallDetails) and letters (MailAttachment1,
        /// AttachmentType 'I'). Each hangs off the order by AD_Table_ID +
        /// Record_ID.
        ///
        /// Mails are not taken from here — LoadEmailActivity already reads them
        /// with the recipient and body detail the mail drawer needs, and it reads
        /// AttachmentType as not-'I', so the two kinds partition the table and
        /// cannot overlap.
        /// </summary>
        /// <param name="C_Order_ID">Selected purchase order id.</param>
        /// <param name="list">Activity list being populated.</param>
        private void LoadSharedSourceActivity(int C_Order_ID, List<ActivityData> list)
        {
            List<VAS_ActivitySourceRow> rows =
                _activitySources.Load("C_Order", C_Order_ID, false);
            foreach (VAS_ActivitySourceRow s in rows)
            {
                list.Add(new ActivityData
                {
                    Type        = s.Kind,      // appointment | task | call | letter
                    Text        = s.Title,
                    Body        = s.Body,
                    Location    = s.Location,
                    IsClosed    = s.IsClosed,
                    IsCancelled = s.IsCancelled,
                    MailTo      = s.MailTo,
                    MailCc      = s.MailCc,
                    MailBcc     = s.MailBcc,
                    MailFrom    = s.MailFrom,
                    IsMailSent  = s.IsMailSent,
                    // An appointment or task brings the mails sent against it.
                    Mails       = s.Mails,
                    UserName    = s.ActorName,
                    Created     = s.EventTime
                });
            }
        }

        /// <summary>
        /// Loads the e-mails sent against this order (MailAttachment1, joined by
        /// AD_Table_ID = C_Order + Record_ID = the order id), newest first:
        /// recipient (MailAddress), subject (Title), body (TextMsg), when (Created)
        /// and who sent it (CreatedBy). The body travels with the row so the panel
        /// can reveal it on click without a second round trip.
        ///
        /// Feeds both the Emails section (complete list) and the Recent Activity
        /// feed (merged and capped with everything else).
        /// </summary>
        /// <param name="C_Order_ID">Owning purchase order id.</param>
        /// <returns>E-mail rows, newest first (may be empty).</returns>
        private List<EmailData> LoadEmails(int C_Order_ID)
        {
            List<EmailData> emails = new List<EmailData>();
            try
            {
                // Three things kept real mails off this feed, and all three are
                // fixed here — VAS_099, VAS_100 and VAS_106 all corrected them and
                // this panel, which they were ported FROM, was left behind:
                //
                //   - The table id was a case-sensitive SCALAR sub-select. AD_Table
                //     can carry more than one row named C_Order (a duplicated or
                //     differently-cased dictionary entry) and a scalar sub-select
                //     returning several rows RAISES on Oracle, taking every e-mail
                //     into the catch below; a dictionary spelling the name any
                //     other way matched nothing at all. IN + UPPER answers
                //     whichever rows there are.
                //   - AttachmentType had to EQUAL 'M'. That value varies between
                //     installations, so demanding 'M' hid mails that were really
                //     there. The two kinds PARTITION this table: a letter is 'I'
                //     and an e-mail is anything else. Reading it as not-'I' hides
                //     nothing — and it still has to be read, because
                //     LoadSharedSourceActivity brings the letters in separately
                //     and dropping the test would list every letter twice.
                //   - NVL is Oracle-only and this panel runs on both databases.
                string sql = @"SELECT ma.MailAttachment1_ID,
                                      ma.MailAddress,
                                      ma.MailAddressCc,
                                      ma.MailAddressBcc,
                                      ma.MailAddressFrom,
                                      ma.Title,
                                      ma.TextMsg,
                                      ma.Created,
                                      ma.IsMailSent,
                                      u.Name AS UserName
                                 FROM MailAttachment1 ma
                                 LEFT OUTER JOIN AD_User u ON (u.AD_User_ID = ma.CreatedBy)
                                WHERE ma.AD_Table_ID IN
                                      (SELECT t.AD_Table_ID FROM AD_Table t
                                        WHERE UPPER(t.TableName) = 'C_ORDER')
                                  AND ma.Record_ID               = @C_Order_ID
                                  AND COALESCE(ma.IsActive, 'Y') = 'Y'
                                  -- Not COALESCE(TO_CHAR(...)): PostgreSQL has no
                                  -- single-argument to_char, so that form failed
                                  -- the whole statement there and the feed showed
                                  -- no mails. An IS NULL branch needs neither it
                                  -- nor a COALESCE across character sets, which is
                                  -- what the TO_CHAR was answering on Oracle.
                                  AND (ma.AttachmentType IS NULL
                                    OR TRIM(ma.AttachmentType) <> 'I')
                                ORDER BY ma.Created DESC";
                SqlParameter[] param = new SqlParameter[]
                {
                    new SqlParameter("@C_Order_ID", C_Order_ID)
                };
                DataSet ds = DB.ExecuteDataset(sql, param, null);
                if (ds == null || ds.Tables.Count == 0) return emails;

                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    emails.Add(new EmailData
                    {
                        MailAttachment1_ID = Util.GetValueOfInt(r["MailAttachment1_ID"]),
                        Subject    = Util.GetValueOfString(r["Title"]),
                        // Mails sent as HTML store their markup in TextMsg; the
                        // panel shows a body as text, so it is flattened here.
                        Body       = MailBodyToText(Util.GetValueOfString(r["TextMsg"])),
                        MailTo     = Util.GetValueOfString(r["MailAddress"]),
                        MailCc     = Util.GetValueOfString(r["MailAddressCc"]),
                        MailBcc    = Util.GetValueOfString(r["MailAddressBcc"]),
                        MailFrom   = Util.GetValueOfString(r["MailAddressFrom"]),
                        IsMailSent = Util.GetValueOfString(r["IsMailSent"]) == "Y",
                        SentBy     = Util.GetValueOfString(r["UserName"]),
                        Created    = Stamp(r["Created"])
                    });
                }
            }
            catch (Exception ex)
            {
                // Non-fatal: a schema without MailAttachment1 just shows no e-mails.
                _log.Severe("LoadEmails (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
            return emails;
        }

        /// <summary>
        /// Cheap "is this markup" test — a real tag, not a stray '&lt;' in a
        /// plain-text mail ("qty &lt; 10"), so a plain body is left untouched.
        /// </summary>
        private static readonly Regex HTML_BODY = new Regex(
            @"<\s*/?\s*(html|body|head|br|p|div|table|thead|tbody|tr|td|th|span|a|img|b|i|u"
            + @"|strong|em|ul|ol|li|h[1-6]|font|style|script)\b",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        /// <summary>
        /// Renders a mail body (MailAttachment1.TextMsg) as readable plain text.
        /// A mail sent as HTML stores its markup here, and the panel shows the
        /// body as text — so without this the reader gets tags instead of a
        /// message. Block-level markup becomes line breaks, table cells become
        /// tabs, everything else is dropped and entities are decoded last, so
        /// the browser still receives text it can safely escape: no markup is
        /// ever handed to the panel. A body with no markup is returned as it
        /// was stored.
        /// </summary>
        private static string MailBodyToText(string body)
        {
            if (string.IsNullOrEmpty(body)) return body;
            if (!HTML_BODY.IsMatch(body)) return body;      // plain-text mail

            try
            {
                string s = body;

                // Head matter, styles and scripts carry no reading content.
                s = Regex.Replace(s, @"<\s*(script|style|head)\b[^>]*>.*?<\s*/\s*\1\s*>", " ",
                                  RegexOptions.IgnoreCase | RegexOptions.Singleline);

                // Block boundaries become line breaks so paragraphs survive.
                s = Regex.Replace(s, @"<\s*br\s*/?\s*>", "\n", RegexOptions.IgnoreCase);
                s = Regex.Replace(s, @"<\s*/\s*(p|div|tr|li|h[1-6]|table|blockquote)\s*>", "\n",
                                  RegexOptions.IgnoreCase);
                // Opening tags too, so a <p> with no closing tag still breaks.
                // 'tr' is deliberately absent — </tr> already ends the row, and
                // breaking on both would leave a blank line between every row.
                s = Regex.Replace(s, @"<\s*(p|div|li|h[1-6])\b[^>]*>", "\n",
                                  RegexOptions.IgnoreCase);
                // Cells read better separated than run together.
                s = Regex.Replace(s, @"<\s*/\s*(td|th)\s*>", "\t", RegexOptions.IgnoreCase);

                // Everything left is presentation.
                s = Regex.Replace(s, @"<[^>]*>", string.Empty);

                // Entities last, so an escaped &lt;b&gt; in the text was never
                // treated as a tag above.
                s = WebUtility.HtmlDecode(s);
                s = s.Replace('\u00A0', ' ');               // nbsp reads as a space

                // Normalise the whitespace the markup left behind.
                s = s.Replace("\r\n", "\n").Replace('\r', '\n');
                s = Regex.Replace(s, @"[^\S\n\t]+", " ");   // runs of spaces -> one
                s = Regex.Replace(s, @"\t{2,}", "\t");
                s = Regex.Replace(s, @"[ \t]*\n[ \t]*", "\n");   // incl. the last cell's tab
                s = Regex.Replace(s, @"\n{3,}", "\n\n");    // at most one blank line

                return s.Trim();
            }
            catch (Exception ex)
            {
                // Never lose the mail over a formatting failure — show it raw.
                _log.Severe("MailBodyToText: " + ex.Message);
                return body;
            }
        }

        /// <summary>
        /// Adds the order's e-mails to the activity feed as "email" rows.
        /// </summary>
        private void LoadEmailActivity(List<EmailData> emails, List<ActivityData> list)
        {
            if (emails == null) return;
            foreach (EmailData m in emails)
            {
                list.Add(new ActivityData
                {
                    Type       = "email",
                    // Text is the row's headline everywhere in this feed; for an
                    // e-mail that is its subject.
                    Text       = m.Subject,
                    Body       = m.Body,
                    MailTo     = m.MailTo,
                    MailCc     = m.MailCc,
                    MailBcc    = m.MailBcc,
                    MailFrom   = m.MailFrom,
                    IsMailSent = m.IsMailSent,
                    UserName   = m.SentBy,
                    Created    = m.Created
                });
            }
        }

        /// <summary>
        /// Returns true when the given column exists on the given table, using the
        /// AD_Column dictionary. A DB issue degrades to "absent" (false) so a
        /// lookup failure never breaks the overview.
        /// </summary>
        /// <summary>
        /// Returns the first of the candidate columns that exists on the table, or
        /// an empty string when the table has none of them. Used where an optional
        /// module names the same concept differently across its revisions.
        /// </summary>
        private string FirstExistingColumn(string tableName, string[] candidates)
        {
            for (int i = 0; i < candidates.Length; i++)
            {
                if (ColumnExists(tableName, candidates[i])) return candidates[i];
            }
            return "";
        }

        /// <summary>
        /// Fills PlanRunId / PlanRunNo / PlanRunCount from the MRP plan run that
        /// generated this order (VAMRP_PlanRun_ID), so a PO raised by a planning
        /// run names its plan in the Generated From strip instead of reading
        /// "Manual".
        ///
        /// VAMRP is an optional module and is not part of this solution, so the
        /// tables are reached through plain SQL under AD_Column guards: the id
        /// column is looked for on C_Order first and on C_OrderLine second (the
        /// module stamps it in different places across revisions), and without
        /// either this is a no-op that leaves the strip exactly as it was.
        ///
        /// Read in two independent steps, like the contract origin above: the id
        /// comes from the order alone, so an unreadable VAMRP_PlanRun table cannot
        /// suppress the chip — it just renders from the id.
        /// </summary>
        /// <param name="C_Order_ID">Selected purchase order id.</param>
        /// <param name="d">Overview payload being populated.</param>
        private void LoadPlanOrigin(int C_Order_ID, PurchaseOrderOverviewData d)
        {
            bool onHeader = ColumnExists("C_Order", "VAMRP_PlanRun_ID");
            bool onLine   = ColumnExists("C_OrderLine", "VAMRP_PlanRun_ID");
            if (!onHeader && !onLine) return;

            // --- Step 1: the plan run id(s) the order carries. ---
            try
            {
                string sql = onHeader
                    ? @"SELECT DISTINCT o.VAMRP_PlanRun_ID AS PlanRunId
                          FROM C_Order o
                         WHERE o.C_Order_ID = @C_Order_ID
                           AND COALESCE(o.VAMRP_PlanRun_ID, 0) > 0"
                    : @"SELECT DISTINCT ol.VAMRP_PlanRun_ID AS PlanRunId
                          FROM C_OrderLine ol
                         WHERE ol.C_Order_ID = @C_Order_ID
                           AND COALESCE(ol.IsActive, 'Y') = 'Y'
                           AND COALESCE(ol.VAMRP_PlanRun_ID, 0) > 0";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0) return;

                d.PlanRunId    = Util.GetValueOfInt(ds.Tables[0].Rows[0]["PlanRunId"]);
                // Several plan runs can feed one order when the id sits on the
                // lines; the panel names the first and hints the rest with "+n".
                d.PlanRunCount = ds.Tables[0].Rows.Count;
            }
            catch (Exception ex)
            {
                _log.Severe("LoadPlanOrigin/PlanRunId (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
                return;
            }

            if (d.PlanRunId <= 0) return;

            // --- Step 2: the plan run's human identifier, whichever column this
            // revision of the module names it with. ---
            try
            {
                string noCol = FirstExistingColumn("VAMRP_PlanRun", new string[]
                {
                    "DocumentNo", "Name", "Value", "Description"
                });
                if (string.IsNullOrEmpty(noCol)) return;

                string sql = "SELECT pr." + noCol + @" AS PlanRunNo
                                FROM VAMRP_PlanRun pr
                               WHERE pr.VAMRP_PlanRun_ID = @VAMRP_PlanRun_ID";
                SqlParameter[] p = new SqlParameter[]
                {
                    new SqlParameter("@VAMRP_PlanRun_ID", d.PlanRunId)
                };
                DataSet ds = DB.ExecuteDataset(sql, p, null);
                if (ds != null && ds.Tables.Count > 0 && ds.Tables[0].Rows.Count > 0)
                    d.PlanRunNo = Util.GetValueOfString(ds.Tables[0].Rows[0]["PlanRunNo"]);
            }
            catch (Exception ex)
            {
                // The number is a nicety; the chip still shows the id.
                _log.Severe("LoadPlanOrigin/PlanRunNo (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// The unit label to print against a quantity: C_UOM.UOMSymbol, falling
        /// back to C_UOM.Name when the symbol is blank. Plenty of units are set up
        /// with a name and no symbol, and those quantities were rendering with no
        /// unit at all.
        ///
        /// Written as a CASE rather than COALESCE/NULLIF so it reads the same on
        /// both databases: Oracle treats '' AS NULL (so TRIM(x) IS NULL catches an
        /// empty or all-space symbol there) while PostgreSQL keeps it as an empty
        /// string (caught by the = '' arm). Assumes the C_UOM alias is "uom".
        /// </summary>
        private const string UomLabelExpr =
            "CASE WHEN TRIM(uom.UOMSymbol) IS NULL OR TRIM(uom.UOMSymbol) = '' " +
            "THEN uom.Name ELSE uom.UOMSymbol END";

        private bool ColumnExists(string tableName, string columnName)
        {
            try
            {
                string sql = @"SELECT COUNT(*) FROM AD_Column
                                WHERE UPPER(ColumnName) = UPPER(@ColumnName)
                                  AND AD_Table_ID = (SELECT AD_Table_ID FROM AD_Table
                                                      WHERE UPPER(TableName) = UPPER(@TableName))";
                SqlParameter[] param = new SqlParameter[]
                {
                    new SqlParameter("@ColumnName", columnName),
                    new SqlParameter("@TableName", tableName)
                };
                return Util.GetValueOfInt(DB.ExecuteScalar(sql, param, null)) > 0;
            }
            catch (Exception ex)
            {
                _log.Severe("ColumnExists (" + tableName + "." + columnName + "): " + ex.Message);
                return false;
            }
        }

        /// <summary>
        /// Loads free-text chat notes (CM_ChatEntry) logged against this order
        /// (via CM_Chat where AD_Table_ID = C_Order's table id and Record_ID =
        /// the order id) as "note" activity rows.
        ///
        /// The author is taken from CM_ChatEntry.AD_User_ID, falling back to
        /// CreatedBy: an entry logged through the platform's own chat plumbing
        /// often leaves AD_User_ID null, which left the activity feed printing a
        /// bare timestamp with no name against the note.
        /// </summary>
        private void LoadNoteActivity(int C_Order_ID, List<ActivityData> list)
        {
            try
            {
                string sql = @"SELECT ce.CM_ChatEntry_ID,
                                      COALESCE(ce.AD_User_ID, ce.CreatedBy) AS AD_User_ID,
                                      ce.CharacterData,
                                      ce.Created,
                                      COALESCE(u.Name, cu.Name) AS UserName
                                 FROM CM_ChatEntry ce
                                 INNER JOIN CM_Chat ch      ON (ce.CM_Chat_ID = ch.CM_Chat_ID)
                                 LEFT OUTER JOIN AD_User u  ON (ce.AD_User_ID = u.AD_User_ID)
                                 LEFT OUTER JOIN AD_User cu ON (ce.CreatedBy  = cu.AD_User_ID)
                                -- IN + UPPER, like the mail loader above: a scalar
                                -- sub-select RAISES on Oracle where AD_Table holds
                                -- more than one row named C_Order, and the
                                -- case-sensitive name matched nothing at all in a
                                -- dictionary that spells it any other way. Either
                                -- way every note vanished from the feed.
                                WHERE ch.AD_Table_ID IN
                                      (SELECT t.AD_Table_ID FROM AD_Table t
                                        WHERE UPPER(t.TableName) = 'C_ORDER')
                                  AND ch.Record_ID = @C_Order_ID
                                  AND ce.IsActive  = 'Y'";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0) return;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    list.Add(new ActivityData
                    {
                        Type            = "note",
                        CM_ChatEntry_ID = Util.GetValueOfInt(r["CM_ChatEntry_ID"]),
                        AD_User_ID      = Util.GetValueOfInt(r["AD_User_ID"]),
                        UserName        = Util.GetValueOfString(r["UserName"]),
                        Text            = Util.GetValueOfString(r["CharacterData"]),
                        Created         = Stamp(r["Created"])
                    });
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadNoteActivity (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Loads completed goods receipts (M_InOut, IsSoTrx = 'N') for this order
        /// as "grn" activity rows, carrying the receipt document number and its
        /// active line count.
        /// </summary>
        private void LoadReceiptActivity(int C_Order_ID, List<ActivityData> list)
        {
            try
            {
                string sql = @"SELECT io.DocumentNo,
                                      io.Created,
                                      u.Name AS UserName,
                                      (SELECT COUNT(*)
                                         FROM M_InOutLine iol
                                        WHERE iol.M_InOut_ID = io.M_InOut_ID
                                          AND iol.IsActive   = 'Y') AS LineCnt
                                 FROM M_InOut io
                                 LEFT OUTER JOIN AD_User u ON (io.CreatedBy = u.AD_User_ID)
                                WHERE io.C_Order_ID = @C_Order_ID
                                  AND io.IsActive   = 'Y'
                                  AND io.IsSoTrx    = 'N'
                                  AND io.DocStatus IN ('CO', 'CL')";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0) return;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    list.Add(new ActivityData
                    {
                        Type       = "grn",
                        DocumentNo = Util.GetValueOfString(r["DocumentNo"]),
                        Count      = Util.GetValueOfInt(r["LineCnt"]),
                        UserName   = Util.GetValueOfString(r["UserName"]),
                        Created    = Stamp(r["Created"])
                    });
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadReceiptActivity (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Loads completed vendor invoices (C_Invoice, IsSoTrx = 'N') for this
        /// order as "invoice" activity rows.
        /// </summary>
        private void LoadInvoiceActivity(int C_Order_ID, List<ActivityData> list)
        {
            try
            {
                string sql = @"SELECT ci.DocumentNo,
                                      ci.Created,
                                      u.Name AS UserName
                                 FROM C_Invoice ci
                                 LEFT OUTER JOIN AD_User u ON (ci.CreatedBy = u.AD_User_ID)
                                WHERE ci.C_Order_ID = @C_Order_ID
                                  AND ci.IsActive   = 'Y'
                                  AND ci.IsSoTrx    = 'N'
                                  AND ci.DocStatus IN ('CO', 'CL')";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0) return;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    list.Add(new ActivityData
                    {
                        Type       = "invoice",
                        DocumentNo = Util.GetValueOfString(r["DocumentNo"]),
                        UserName   = Util.GetValueOfString(r["UserName"]),
                        Created    = Stamp(r["Created"])
                    });
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadInvoiceActivity (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Loads completed payments allocated to this order's invoices
        /// (C_Payment via C_AllocationLine -> C_Invoice) as "payment" activity
        /// rows. DISTINCT so a payment allocated across several of the order's
        /// invoices is reported once.
        /// </summary>
        private void LoadPaymentActivity(int C_Order_ID, List<ActivityData> list)
        {
            try
            {
                string sql = @"SELECT DISTINCT p.C_Payment_ID,
                                               p.DocumentNo,
                                               p.Created,
                                               u.Name AS UserName
                                 FROM C_Payment p
                                 INNER JOIN C_AllocationLine al ON (al.C_Payment_ID = p.C_Payment_ID)
                                 INNER JOIN C_Invoice ci        ON (al.C_Invoice_ID = ci.C_Invoice_ID)
                                 LEFT OUTER JOIN AD_User u      ON (p.CreatedBy = u.AD_User_ID)
                                WHERE ci.C_Order_ID = @C_Order_ID
                                  AND p.IsActive    = 'Y'
                                  AND p.DocStatus IN ('CO', 'CL')";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0) return;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    list.Add(new ActivityData
                    {
                        Type       = "payment",
                        DocumentNo = Util.GetValueOfString(r["DocumentNo"]),
                        UserName   = Util.GetValueOfString(r["UserName"]),
                        Created    = Stamp(r["Created"])
                    });
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadPaymentActivity (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Adds the order's own creation entry (C_Order.Created / CreatedBy).
        /// Every later lifecycle event comes from the workflow log — see
        /// <see cref="LoadOrderWorkflowActivity"/> — so this only seeds the row
        /// that has no workflow node of its own.
        /// </summary>
        private void LoadOrderMilestoneActivity(int C_Order_ID, List<ActivityData> list)
        {
            try
            {
                string sql = @"SELECT o.Created,
                                      cu.Name AS CreatedByName
                                 FROM C_Order o
                                 LEFT OUTER JOIN AD_User cu ON (o.CreatedBy = cu.AD_User_ID)
                                WHERE o.C_Order_ID = @C_Order_ID";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0) return;

                DataRow r = ds.Tables[0].Rows[0];
                list.Add(new ActivityData
                {
                    Type     = "created",
                    UserName = Util.GetValueOfString(r["CreatedByName"]),
                    Created  = Stamp(r["Created"])
                });
            }
            catch (Exception ex)
            {
                _log.Severe("LoadOrderMilestoneActivity (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// The order's document lifecycle, one activity row per completed
        /// workflow node (AD_WF_Process -> AD_WF_Activity -> AD_WF_Node, WFState
        /// 'CC') against this C_Order: prepare, complete, re-activate, void,
        /// close, approve / reject — each with the node's own name, the user who
        /// ran it and when.
        ///
        /// This replaces the old single "approval" row derived from
        /// C_Order.Updated, which could only ever show the LATEST change and so
        /// hid re-activations and every completion but the last.
        ///
        /// Standalone query for the same MRole.AddAccessSQL / ORA-00904 reason as
        /// <see cref="GetOrderCompletedDate"/>.
        /// </summary>
        private void LoadOrderWorkflowActivity(int C_Order_ID, List<ActivityData> list)
        {
            try
            {
                string sql = @"SELECT wfa.Created            AS EventOn,
                                      COALESCE(wfn.Name, wfn.Value) AS NodeName,
                                      UPPER(TRIM(wfn.Value))   AS NodeValue,
                                      u.Name                 AS UserName
                                 FROM AD_WF_Process wfp
                                 INNER JOIN AD_WF_Activity wfa
                                         ON (wfa.AD_WF_Process_ID = wfp.AD_WF_Process_ID)
                                 INNER JOIN AD_WF_Node wfn
                                         ON (wfn.AD_WF_Node_ID = wfa.AD_WF_Node_ID)
                                 INNER JOIN AD_Table adt
                                         ON (adt.AD_Table_ID = wfp.AD_Table_ID)
                                 LEFT OUTER JOIN AD_User u
                                         ON (u.AD_User_ID = wfa.CreatedBy)
                                WHERE wfp.Record_ID = @C_Order_ID
                                  AND adt.TableName = 'C_Order'
                                  AND wfp.IsActive  = 'Y'
                                  AND wfa.IsActive  = 'Y'
                                  AND wfn.IsActive  = 'Y'
                                  AND wfa.WFState   = 'CC'
                                ORDER BY wfa.Created";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0) return;

                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    string nodeValue = Util.GetValueOfString(r["NodeValue"]);
                    string type      = WorkflowActivityType(nodeValue);
                    if (type == null) continue;      // routing / non-document node

                    list.Add(new ActivityData
                    {
                        Type     = type,
                        // The node's own name is the headline, so a tenant that
                        // renamed its workflow nodes reads in its own words.
                        Text     = Util.GetValueOfString(r["NodeName"]),
                        UserName = Util.GetValueOfString(r["UserName"]),
                        Created  = Stamp(r["EventOn"])
                    });
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadOrderWorkflowActivity (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Maps a workflow node value to an activity type the client can tag, or
        /// null for nodes that are pure routing (start / end / split) and carry no
        /// meaning for a reader.
        /// </summary>
        private static string WorkflowActivityType(string nodeValue)
        {
            if (string.IsNullOrEmpty(nodeValue)) return null;
            string v = nodeValue.Replace("(", "").Replace(")", "").Replace("_", "").Trim();

            if (v.Contains("REACTIVATE")) return "reactivated";   // before COMPLETE
            if (v.Contains("COMPLETE"))   return "completed";
            if (v.Contains("REJECT"))     return "rejected";
            if (v.Contains("APPROV"))     return "approval";
            if (v.Contains("VOID"))       return "voided";
            if (v.Contains("REVERSE"))    return "reversed";
            if (v.Contains("CLOSE"))      return "closed";
            if (v.Contains("PREPARE"))    return "prepared";
            if (v.Contains("INVALID"))    return "invalidated";
            return null;
        }

        /// <summary>
        /// Field-level edits to the order header, read from the platform's change
        /// log (AD_ChangeLog for C_Order / this record) as ONE ROW PER FIELD: each
        /// names the field that changed (the dictionary's display name for the
        /// column, falling back to the raw column name), who changed it and when,
        /// so a reader can track a single field through the order's life.
        ///
        /// This used to collapse a save to one row carrying only a column COUNT
        /// ("Order updated · 5 fields changed"), which said that something moved
        /// but never what — the reader had to open the record's own change log to
        /// find out.
        ///
        /// Silently degrades when change logging is off for the table (no rows).
        /// </summary>
        private void LoadOrderChangeActivity(int C_Order_ID, List<ActivityData> list)
        {
            // ----- Header edits -----
            try
            {
                // AD_Column is LEFT joined so a log row whose column has since been
                // removed from the dictionary still reports its change. The table is
                // matched with UPPER: an equality on the stored spelling is the
                // single point at which this whole loader returns nothing while the
                // change log is full of good rows, and it fails silently.
                string sql = @"SELECT cl.Created      AS EventOn,
                                      cl.OldValue     AS OldValue,
                                      cl.NewValue     AS NewValue,
                                      u.Name          AS UserName,
                                      col.Name        AS FieldLabel,
                                      col.ColumnName  AS FieldColumn,
                                      col.AD_Reference_ID       AS RefType,
                                      col.AD_Reference_Value_ID AS RefValueId
                                 FROM AD_ChangeLog cl
                                 INNER JOIN AD_Table adt
                                         ON (adt.AD_Table_ID = cl.AD_Table_ID)
                                 LEFT OUTER JOIN AD_Column col
                                         ON (col.AD_Column_ID = cl.AD_Column_ID)
                                 LEFT OUTER JOIN AD_User u
                                         ON (u.AD_User_ID = cl.CreatedBy)
                                WHERE cl.Record_ID = @C_Order_ID
                                  AND UPPER(adt.TableName) = 'C_ORDER'
                                  AND COALESCE(cl.IsActive, 'Y') = 'Y'
                                ORDER BY cl.Created";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow r in ds.Tables[0].Rows) AddChangeRow(r, "", list);
                }
            }
            catch (Exception ex)
            {
                // Change logging is optional; a schema without it just shows no
                // update rows.
                _log.Severe("LoadOrderChangeActivity/header (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }

            // ----- Line edits -----
            //
            // An order's substantive edits are its quantities, prices and promised
            // dates, and those live on the LINES. Reading only C_Order reported
            // nothing at all for the change a reader most wants to trace — a
            // corrected quantity left no record in the trail. Each row names the
            // line it landed on. Matches VAS_101 / VAS_099.
            try
            {
                string sql = @"SELECT cl.Created      AS EventOn,
                                      cl.OldValue     AS OldValue,
                                      cl.NewValue     AS NewValue,
                                      u.Name          AS UserName,
                                      col.Name        AS FieldLabel,
                                      col.ColumnName  AS FieldColumn,
                                      col.AD_Reference_ID       AS RefType,
                                      col.AD_Reference_Value_ID AS RefValueId,
                                      ol.Line         AS LineNo,
                                      p.Name          AS ProductName,
                                      ch.Name         AS ChargeName
                                 FROM AD_ChangeLog cl
                                 INNER JOIN AD_Table adt
                                         ON (adt.AD_Table_ID = cl.AD_Table_ID)
                                 INNER JOIN C_OrderLine ol
                                         ON (ol.C_OrderLine_ID = cl.Record_ID)
                                 LEFT OUTER JOIN M_Product p  ON (p.M_Product_ID = ol.M_Product_ID)
                                 LEFT OUTER JOIN C_Charge  ch ON (ch.C_Charge_ID  = ol.C_Charge_ID)
                                 LEFT OUTER JOIN AD_Column col
                                         ON (col.AD_Column_ID = cl.AD_Column_ID)
                                 LEFT OUTER JOIN AD_User u
                                         ON (u.AD_User_ID = cl.CreatedBy)
                                WHERE UPPER(adt.TableName) = 'C_ORDERLINE'
                                  AND COALESCE(cl.IsActive, 'Y') = 'Y'
                                  AND ol.C_Order_ID = @C_Order_ID
                                ORDER BY cl.Created";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds != null && ds.Tables.Count > 0)
                {
                    foreach (DataRow r in ds.Tables[0].Rows)
                    {
                        string scope = "#" + Util.GetValueOfInt(r["LineNo"]);
                        string item  = Util.GetValueOfString(r["ProductName"]);
                        if (string.IsNullOrEmpty(item)) item = Util.GetValueOfString(r["ChargeName"]);
                        if (!string.IsNullOrEmpty(item)) scope += " " + item.Trim();
                        AddChangeRow(r, scope, list);
                    }
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadOrderChangeActivity/lines (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Turns one AD_ChangeLog row into an activity entry, carrying the move
        /// itself — what the value was and what it became. A change whose column
        /// cannot be resolved through the dictionary is skipped: without a field
        /// name the row says only that "something" changed, which is what the
        /// field-level trail exists to stop reporting.
        /// </summary>
        private void AddChangeRow(DataRow r, string scope, List<ActivityData> list)
        {
            string field = Util.GetValueOfString(r["FieldLabel"]);
            string column = Util.GetValueOfString(r["FieldColumn"]);
            if (string.IsNullOrEmpty(field)) field = column;
            if (string.IsNullOrEmpty(field)) return;

            string oldRaw = ChangeValue(Util.GetValueOfString(r["OldValue"]));
            string newRaw = ChangeValue(Util.GetValueOfString(r["NewValue"]));
            // A save that rewrites a field with the value it already had is not an
            // edit, and the platform logs plenty of those. Compared on the RAW
            // values, before either is resolved: two different records can share a
            // name, and dropping such a row would hide a real edit.
            if (string.Equals(oldRaw, newRaw, StringComparison.Ordinal)) return;

            int refType    = Util.GetValueOfInt(r["RefType"]);
            int refValueId = Util.GetValueOfInt(r["RefValueId"]);

            list.Add(new ActivityData
            {
                Type        = "updated",
                FieldName   = field,
                OldValue    = _changeValues.Display(oldRaw, column, refType, refValueId),
                NewValue    = _changeValues.Display(newRaw, column, refType, refValueId),
                ChangeScope = scope,
                UserName    = Util.GetValueOfString(r["UserName"]),
                Created     = Stamp(r["EventOn"])
            });
        }

        /// <summary>
        /// Normalises a logged value for display. The platform writes the literal
        /// "null" into AD_ChangeLog for a cleared field, which would otherwise be
        /// shown to the reader as though it were the text "null". Follows VAS_101.
        /// </summary>
        private static string ChangeValue(string value)
        {
            if (string.IsNullOrEmpty(value)) return "";
            string v = value.Trim();
            return string.Equals(v, "null", StringComparison.OrdinalIgnoreCase) ? "" : v;
        }

        /// <summary>
        /// Resolves a change-log value into the text the field shows. Shared with
        /// the other nine overview panels — see VAS_ChangeLogValueModel, which is
        /// where this used to live privately. One per request, so its caches last
        /// exactly as long as the feed being built.
        /// </summary>
        private readonly VAS_ChangeLogValueModel _changeValues = new VAS_ChangeLogValueModel();

        /// <summary>Single-parameter helper for the C_Order-scoped activity queries.</summary>
        private SqlParameter[] OrderParam(int C_Order_ID)
        {
            return new SqlParameter[] { new SqlParameter("@C_Order_ID", C_Order_ID) };
        }

        /// <summary>
        /// Remembers whether C_Order.VAS_IsEmailSent is readable against this
        /// schema, so a deployment without the column reports it once rather than
        /// on every order the panel opens.
        /// </summary>
        private static bool? _emailSentLookupUsable;

        /// <summary>
        /// Whether the purchase order has been e-mailed to the vendor
        /// (C_Order.VAS_IsEmailSent = 'Y'), which is what the Order Progress
        /// "With Vendor" stage reports — "Email Sent" against a true flag,
        /// "Pending" otherwise.
        ///
        /// Read in its OWN statement rather than as a column of the main SELECT,
        /// and ATTEMPTED rather than gated on ColumnExists — the same reasoning as
        /// <see cref="LoadBlanketOrigin"/>. VAS_IsEmailSent is a module column: a
        /// deployment that has not taken it would fail the whole overview if it
        /// were selected alongside the header, and the dictionary guard has its own
        /// failure modes (a missing AD_Column row, or an AD_Table carrying more
        /// than one row named C_Order, which makes the guard's scalar sub-select
        /// raise instead of answer). A genuinely missing column throws once here
        /// and the stage simply reads "Pending".
        /// </summary>
        /// <param name="C_Order_ID">Selected purchase order id.</param>
        /// <param name="d">Overview being populated.</param>
        private void LoadEmailSent(int C_Order_ID, PurchaseOrderOverviewData d)
        {
            if (_emailSentLookupUsable == false) return;

            try
            {
                // COALESCE, not NVL: this statement has to read the same on Oracle
                // and PostgreSQL.
                string sql = @"SELECT COALESCE(o.VAS_IsEmailSent, 'N') AS IsEmailSent
                                 FROM C_Order o
                                WHERE o.C_Order_ID = @C_Order_ID";
                object v = DB.ExecuteScalar(sql, OrderParam(C_Order_ID), null);
                _emailSentLookupUsable = true;
                d.IsEmailSent = Util.GetValueOfString(v) == "Y";
            }
            catch (Exception ex)
            {
                // Almost certainly "no such column" on a schema without the
                // module column. Recorded so the next order skips the attempt.
                _emailSentLookupUsable = false;
                _log.Severe("LoadEmailSent (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Returns the moment the order was completed: the Created stamp of its
        /// workflow DocComplete activity (AD_WF_Process -> AD_WF_Activity ->
        /// AD_WF_Node), or null when the order has no completed workflow node.
        ///
        /// Deliberately a standalone query rather than a subselect in the main
        /// SELECT. The main query is rewritten by MRole.AddAccessSQL with
        /// SQL_FULLYQUALIFIED, whose parser walks every FROM/JOIN it can read —
        /// including inside subselects — and appends private-access filters for
        /// those tables to the OUTER WHERE. Aliases that live only inside a
        /// subselect are out of scope there, so the rewritten SQL died with
        /// ORA-00904 ("ADT"."AD_TABLE_ID": invalid identifier) and the whole
        /// overview returned no rows. Run separately, this SQL never reaches
        /// that rewriter.
        /// </summary>
        /// <param name="C_Order_ID">Selected purchase order id.</param>
        private DateTime? GetOrderCompletedDate(int C_Order_ID)
        {
            try
            {
                string sql = @"SELECT MAX(wfa.Created) AS OrderCompletedDate
                                 FROM AD_WF_Process wfp
                                 INNER JOIN AD_WF_Activity wfa
                                         ON (wfa.AD_WF_Process_ID = wfp.AD_WF_Process_ID)
                                 INNER JOIN AD_WF_Node wfn
                                         ON (wfn.AD_WF_Node_ID = wfa.AD_WF_Node_ID)
                                 INNER JOIN AD_Table adt
                                         ON (adt.AD_Table_ID = wfp.AD_Table_ID)
                                WHERE wfp.Record_ID = @C_Order_ID
                                  AND adt.TableName = 'C_Order'
                                  AND wfp.IsActive  = 'Y'
                                  AND wfa.IsActive  = 'Y'
                                  AND wfn.IsActive  = 'Y'
                                  AND wfa.WFState   = 'CC'
                                  AND UPPER(TRIM(wfn.Value)) IN ('DOCCOMPLETE', 'COMPLETE', '(DOCCOMPLETE)')";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                    return null;
                return Stamp(ds.Tables[0].Rows[0]["OrderCompletedDate"]);
            }
            catch (Exception ex)
            {
                // Non-fatal: the stepper falls back to DateOrdered.
                _log.Severe("GetOrderCompletedDate (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
                return null;
            }
        }

        /// <summary>
        /// Returns the moment the order's vendor invoice was completed: the
        /// Created stamp of the invoice's workflow DocComplete activity
        /// (C_Invoice -> AD_WF_Process -> AD_WF_Activity -> AD_WF_Node), taking
        /// the latest across every completed invoice raised from the order, or
        /// null when none has a completed workflow node.
        ///
        /// Extracted into a standalone query for the SAME reason as
        /// GetOrderCompletedDate: as a subselect in the main SELECT this workflow
        /// join (AD_WF_Process / AD_WF_Activity / AD_WF_Node / AD_Table) is walked
        /// by MRole.AddAccessSQL's SQL_FULLYQUALIFIED rewriter, which appends
        /// private-access filters referencing aliases that live only inside the
        /// subselect and dies with ORA-00904, returning the whole overview empty.
        /// Run separately (child of an already authorized order) it never reaches
        /// that rewriter.
        /// </summary>
        /// <param name="C_Order_ID">Selected purchase order id.</param>
        private DateTime? GetLastInvoiceDate(int C_Order_ID)
        {
            try
            {
                string sql = @"SELECT MAX(invoice_activity.Created) AS LastInvoiceDate
                                 FROM C_Invoice invoice_header
                                 INNER JOIN AD_WF_Process invoice_process
                                         ON (invoice_process.Record_ID = invoice_header.C_Invoice_ID)
                                 INNER JOIN AD_Table invoice_table
                                         ON (invoice_table.AD_Table_ID = invoice_process.AD_Table_ID)
                                 INNER JOIN AD_WF_Activity invoice_activity
                                         ON (invoice_activity.AD_WF_Process_ID = invoice_process.AD_WF_Process_ID)
                                 INNER JOIN AD_WF_Node invoice_node
                                         ON (invoice_node.AD_WF_Node_ID = invoice_activity.AD_WF_Node_ID)
                                WHERE invoice_header.C_Order_ID = @C_Order_ID
                                  AND invoice_header.IsActive   = 'Y'
                                  AND invoice_header.DocStatus IN ('CO', 'CL')
                                  AND invoice_table.TableName   = 'C_Invoice'
                                  AND invoice_process.IsActive  = 'Y'
                                  AND invoice_activity.IsActive = 'Y'
                                  AND invoice_node.IsActive     = 'Y'
                                  AND invoice_activity.WFState  = 'CC'
                                  AND UPPER(TRIM(invoice_node.Value)) IN ('DOCCOMPLETE', 'COMPLETE', '(DOCCOMPLETE)')";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                    return null;
                return Stamp(ds.Tables[0].Rows[0]["LastInvoiceDate"]);
            }
            catch (Exception ex)
            {
                // Non-fatal: the Invoice Raised stage falls back to no date.
                _log.Severe("GetLastInvoiceDate (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
                return null;
            }
        }

        /// <summary>
        /// Returns the moment the order's payment was completed: the Created stamp
        /// of the payment's workflow DocComplete activity (C_Payment ->
        /// AD_WF_Process -> AD_WF_Activity -> AD_WF_Node), taking the latest across
        /// every completed payment allocated to the order's invoices, or null when
        /// none has a completed workflow node.
        ///
        /// The Payment Completed stage wants the moment the payment was actually
        /// completed, not the date it was booked against (C_Payment.DateTrx /
        /// DateAcct) — those can be back-dated to a period end and then read as a
        /// milestone that happened before the invoice it settles.
        ///
        /// Standalone query for the SAME reason as GetLastInvoiceDate: as a
        /// subselect in the main SELECT this workflow join is walked by
        /// MRole.AddAccessSQL's SQL_FULLYQUALIFIED rewriter, which appends
        /// private-access filters referencing aliases that live only inside the
        /// subselect and dies with ORA-00904.
        /// </summary>
        /// <param name="C_Order_ID">Selected purchase order id.</param>
        private DateTime? GetLastPaymentDate(int C_Order_ID)
        {
            try
            {
                string sql = @"SELECT MAX(payment_activity.Created) AS LastPaymentDate
                                 FROM C_Payment payment_header
                                 INNER JOIN C_AllocationLine payment_alloc
                                         ON (payment_alloc.C_Payment_ID = payment_header.C_Payment_ID)
                                 INNER JOIN C_Invoice payment_invoice
                                         ON (payment_invoice.C_Invoice_ID = payment_alloc.C_Invoice_ID)
                                 INNER JOIN AD_WF_Process payment_process
                                         ON (payment_process.Record_ID = payment_header.C_Payment_ID)
                                 INNER JOIN AD_Table payment_table
                                         ON (payment_table.AD_Table_ID = payment_process.AD_Table_ID)
                                 INNER JOIN AD_WF_Activity payment_activity
                                         ON (payment_activity.AD_WF_Process_ID = payment_process.AD_WF_Process_ID)
                                 INNER JOIN AD_WF_Node payment_node
                                         ON (payment_node.AD_WF_Node_ID = payment_activity.AD_WF_Node_ID)
                                WHERE payment_invoice.C_Order_ID = @C_Order_ID
                                  AND payment_header.IsActive    = 'Y'
                                  AND payment_header.DocStatus IN ('CO', 'CL')
                                  AND payment_table.TableName    = 'C_Payment'
                                  AND payment_process.IsActive   = 'Y'
                                  AND payment_activity.IsActive  = 'Y'
                                  AND payment_node.IsActive      = 'Y'
                                  AND payment_activity.WFState   = 'CC'
                                  AND UPPER(TRIM(payment_node.Value)) IN ('DOCCOMPLETE', 'COMPLETE', '(DOCCOMPLETE)')";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0 || ds.Tables[0].Rows.Count == 0)
                    return null;
                return Stamp(ds.Tables[0].Rows[0]["LastPaymentDate"]);
            }
            catch (Exception ex)
            {
                // Non-fatal: the Payment stage falls back to the transaction date.
                _log.Severe("GetLastPaymentDate (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
                return null;
            }
        }

        // ----------------------------------------------------------------- //
        //  Documents raised against the order (read side)                    //
        // ----------------------------------------------------------------- //

        /// <summary>
        /// Loads the documents prepared from this purchase order — goods receipts
        /// (M_InOut) and vendor invoices (C_Invoice) — newest first. Unlike the
        /// activity feed these carry the table name + record id so the client can
        /// open the document, and they include in-progress documents (drafted /
        /// in-review), not just completed ones, so a receipt awaiting completion
        /// is still reachable. Reversed and voided documents are excluded. Each
        /// side is guarded so a DB issue degrades to a partial list rather than
        /// breaking the overview.
        /// </summary>
        /// <param name="C_Order_ID">Owning purchase order id.</param>
        /// <returns>Document rows ordered newest-first (may be empty).</returns>
        private List<DocumentData> LoadDocuments(int C_Order_ID)
        {
            List<DocumentData> docs = new List<DocumentData>();
            LoadReceiptDocuments(C_Order_ID, docs);
            LoadInvoiceDocuments(C_Order_ID, docs);
            LoadPaymentDocuments(C_Order_ID, docs);

            // Newest first; entries with no document date sink to the bottom.
            docs.Sort((a, b) =>
                b.DocDate.GetValueOrDefault(DateTime.MinValue)
                 .CompareTo(a.DocDate.GetValueOrDefault(DateTime.MinValue)));
            return docs;
        }

        /// <summary>
        /// Adds the goods receipts (M_InOut, IsSoTrx = 'N') raised against this
        /// order, carrying the receipt's active line count.
        /// </summary>
        private void LoadReceiptDocuments(int C_Order_ID, List<DocumentData> list)
        {
            try
            {
                string sql = @"SELECT io.M_InOut_ID,
                                      io.DocumentNo,
                                      io.DocStatus,
                                      io.MovementDate,
                                      (SELECT COUNT(*)
                                         FROM M_InOutLine iol
                                        WHERE iol.M_InOut_ID = io.M_InOut_ID
                                          AND iol.IsActive   = 'Y') AS LineCnt,
                                      (SELECT COALESCE(SUM(iol.MovementQty * COALESCE(ol.PriceActual, 0)), 0)
                                         FROM M_InOutLine iol
                                         LEFT OUTER JOIN C_OrderLine ol
                                                ON (ol.C_OrderLine_ID = iol.C_OrderLine_ID)
                                        WHERE iol.M_InOut_ID = io.M_InOut_ID
                                          AND iol.IsActive   = 'Y') AS ReceivedValue
                                 FROM M_InOut io
                                WHERE io.C_Order_ID = @C_Order_ID
                                  AND io.IsActive   = 'Y'
                                  AND io.IsSoTrx    = 'N'
                                  AND io.DocStatus NOT IN ('RE', 'VO')";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0) return;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    list.Add(new DocumentData
                    {
                        Type       = "grn",
                        TableName  = "M_InOut",
                        RecordId   = Util.GetValueOfInt(r["M_InOut_ID"]),
                        DocumentNo = Util.GetValueOfString(r["DocumentNo"]),
                        DocStatus  = Util.GetValueOfString(r["DocStatus"]),
                        DocDate    = Stamp(r["MovementDate"]),
                        LineCount  = Util.GetValueOfInt(r["LineCnt"]),
                        // Total received value = Σ (received qty × order-line price).
                        Amount     = Util.GetValueOfDecimal(r["ReceivedValue"])
                    });
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadReceiptDocuments (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Adds the vendor invoices (C_Invoice, IsSoTrx = 'N') raised against this
        /// order, carrying the invoice total and paid flag.
        /// </summary>
        private void LoadInvoiceDocuments(int C_Order_ID, List<DocumentData> list)
        {
            try
            {
                string sql = @"SELECT inv.C_Invoice_ID,
                                      inv.DocumentNo,
                                      inv.DocStatus,
                                      inv.DateInvoiced,
                                      COALESCE(inv.GrandTotal, 0) AS GrandTotal,
                                      inv.IsPaid
                                 FROM C_Invoice inv
                                WHERE inv.C_Order_ID = @C_Order_ID
                                  AND inv.IsActive   = 'Y'
                                  AND inv.IsSoTrx    = 'N'
                                  AND inv.DocStatus NOT IN ('RE', 'VO')";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0) return;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    list.Add(new DocumentData
                    {
                        Type       = "invoice",
                        TableName  = "C_Invoice",
                        RecordId   = Util.GetValueOfInt(r["C_Invoice_ID"]),
                        DocumentNo = Util.GetValueOfString(r["DocumentNo"]),
                        DocStatus  = Util.GetValueOfString(r["DocStatus"]),
                        DocDate    = Stamp(r["DateInvoiced"]),
                        Amount     = Util.GetValueOfDecimal(r["GrandTotal"]),
                        IsPaid     = Util.GetValueOfString(r["IsPaid"]) == "Y"
                    });
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadInvoiceDocuments (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Adds the AP payments (C_Payment, IsReceipt = 'N') allocated to this
        /// order's vendor invoices (via C_AllocationLine -> C_Invoice), carrying
        /// the payment amount (PayAmt) and discount taken (DiscountAmt). DISTINCT
        /// so a payment allocated across several of the order's invoices is listed
        /// once. TableName + RecordId open the AP Payment window on the client.
        /// Reversed / voided payments are excluded.
        /// </summary>
        private void LoadPaymentDocuments(int C_Order_ID, List<DocumentData> list)
        {
            try
            {
                string sql = @"SELECT DISTINCT p.C_Payment_ID,
                                               p.DocumentNo,
                                               p.DocStatus,
                                               p.DateTrx,
                                               COALESCE(p.PayAmt, 0)      AS PayAmt,
                                               COALESCE(p.DiscountAmt, 0) AS DiscountAmt
                                 FROM C_Payment p
                                 INNER JOIN C_AllocationLine al ON (al.C_Payment_ID = p.C_Payment_ID)
                                 INNER JOIN C_Invoice ci        ON (al.C_Invoice_ID = ci.C_Invoice_ID)
                                WHERE ci.C_Order_ID = @C_Order_ID
                                  AND p.IsActive    = 'Y'
                                  AND p.IsReceipt   = 'N'
                                  AND p.DocStatus NOT IN ('RE', 'VO')";
                DataSet ds = DB.ExecuteDataset(sql, OrderParam(C_Order_ID), null);
                if (ds == null || ds.Tables.Count == 0) return;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    list.Add(new DocumentData
                    {
                        Type        = "payment",
                        TableName   = "C_Payment",
                        RecordId    = Util.GetValueOfInt(r["C_Payment_ID"]),
                        DocumentNo  = Util.GetValueOfString(r["DocumentNo"]),
                        DocStatus   = Util.GetValueOfString(r["DocStatus"]),
                        DocDate     = Stamp(r["DateTrx"]),
                        Amount      = Util.GetValueOfDecimal(r["PayAmt"]),
                        DiscountAmt = Util.GetValueOfDecimal(r["DiscountAmt"])
                    });
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadPaymentDocuments (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        // ----------------------------------------------------------------- //
        //  Landed cost (read side)                                           //
        // ----------------------------------------------------------------- //
        //  Rendered per cost-component (one row per cost element + distribution
        //  method): the expected budget (C_ExpectedCost, available once the PO
        //  is completed — CO or CL) collapsed onto the matching invoice-linked actual
        //  (C_LandedCostAllocation -> C_LandedCost -> vendor invoice, reached
        //  through the GRN line M_InOutLine back to this PO). Each side is
        //  loaded under its own guard so a DB-level issue degrades to a hidden
        //  / partial section (logged via _log.Severe) rather than breaking the
        //  whole overview. Expected amounts read C_ExpectedCost.Amt (falling
        //  back to the sum of its C_ExpectedCostDistribution.Amt lines); actual
        //  amounts read SUM(C_LandedCostAllocation.Amt). A missing actual stays
        //  null ("Awaiting invoice") rather than being shown as zero.

        /// <summary>
        /// Builds the per-component landed-cost list for the order and rolls up
        /// the section totals (expected, actual-to-date, open/not-invoiced,
        /// landed value, component / invoiced counts) onto <paramref name="d"/>.
        /// Expected components are loaded whenever C_ExpectedCost rows exist for
        /// the order, regardless of document status (drafted / in-progress /
        /// completed / closed) — the section shows as soon as the data exists;
        /// actual components are always considered.
        /// </summary>
        private List<LandedCostComponentData> LoadLandedCostComponents(PurchaseOrderOverviewData d)
        {
            List<LandedCostComponentData> components = new List<LandedCostComponentData>();

            // Keyed by cost element + distribution so an expected component and
            // its actual invoice line collapse onto a single row.
            Dictionary<string, LandedCostComponentData> map =
                new Dictionary<string, LandedCostComponentData>();

            // Expected costs (and their per-line distribution) are generated when
            // the PO is completed, but a completed-then-reopened order still
            // carries them — so load them unconditionally and let the queries
            // self-gate (they return nothing when no expected cost is defined)
            // rather than hiding a reopened order's distribution breakdown behind
            // a CO/CL check.
            LoadExpectedComponents(d.C_Order_ID, map);
            // Per-line distribution breakdown for each expected component.
            LoadDistributionLines(d.C_Order_ID, map);

            LoadActualComponents(d.C_Order_ID, map);

            // The distribution method's display name, read from the dictionary's
            // own reference list for C_ExpectedCost.LandedCostDistribution — the
            // panel must show what the record screen shows for the value stored on
            // the row, never a label the client made up for the code.
            Dictionary<string, string> distributionNames = LoadDistributionNames();

            foreach (LandedCostComponentData c in map.Values)
            {
                string distName;
                if (!string.IsNullOrEmpty(c.DistributionCode) &&
                    distributionNames.TryGetValue(c.DistributionCode, out distName))
                {
                    c.DistributionName = distName;
                }

                // Variance + status only once an actual (invoice) exists.
                if (c.IsInvoiced)
                {
                    c.VarianceAmt = c.ActualAmt.GetValueOrDefault() - c.ExpectedAmt;
                    if (c.ActualAmt.GetValueOrDefault() > c.ExpectedAmt)      c.VarianceStatus = "over";
                    else if (c.ActualAmt.GetValueOrDefault() < c.ExpectedAmt) c.VarianceStatus = "under";
                    else                                                      c.VarianceStatus = "on_budget";
                }
                else
                {
                    c.VarianceStatus = "not_actualized";
                }
                components.Add(c);
            }

            components.Sort((a, b) => string.Compare(
                a.ComponentName, b.ComponentName, StringComparison.OrdinalIgnoreCase));

            // ----- Section roll-ups -----
            // PO goods value = net line amount excluding tax (SubTotal), not the
            // tax/freight-inclusive grand total. SubTotal equals C_Order.TotalLines
            // for a tax-exclusive order and the tax-extracted net for a
            // tax-inclusive one, so the landed value stays correct in both cases.
            decimal poGoodsValue = d.SubTotal;
            decimal expectedTotal = 0, actualTotal = 0, openTotal = 0, landedComponents = 0;
            int invoicedCount = 0;
            foreach (LandedCostComponentData c in components)
            {
                expectedTotal += c.ExpectedAmt;
                if (c.IsInvoiced)
                {
                    actualTotal      += c.ActualAmt.GetValueOrDefault();
                    landedComponents += c.ActualAmt.GetValueOrDefault();
                    invoicedCount++;
                }
                else
                {
                    openTotal        += c.ExpectedAmt;
                    landedComponents += c.ExpectedAmt;
                }
            }

            d.ExpectedLandedCost     = expectedTotal;
            d.ActualToDate           = actualTotal;
            d.OpenNotInvoiced        = openTotal;
            d.LandedValue            = poGoodsValue + landedComponents;
            d.LandedComponentCount   = components.Count;
            d.InvoicedComponentCount = invoicedCount;

            return components;
        }

        /// <summary>
        /// Reads the display names of the landed-cost distribution methods from
        /// the dictionary: every AD_Ref_List entry of the reference behind
        /// C_ExpectedCost.LandedCostDistribution, keyed by its stored value
        /// (I / Q / W / V / L / C ...). The panel labels each component's method
        /// with the name the dictionary carries for the value on the row, so a
        /// renamed, translated or newly added method shows correctly instead of a
        /// label hard-coded on the client. Degrades to an empty map (the client
        /// then falls back to its own defaults) rather than failing the overview.
        /// </summary>
        private Dictionary<string, string> LoadDistributionNames()
        {
            Dictionary<string, string> map = new Dictionary<string, string>();
            try
            {
                string sql = @"SELECT rl.Value AS Code, rl.Name AS Name
                                 FROM AD_Ref_List rl
                                WHERE COALESCE(rl.IsActive, 'Y') = 'Y'
                                  AND rl.AD_Reference_ID = (SELECT c.AD_Reference_Value_ID
                                                              FROM AD_Column c
                                                             INNER JOIN AD_Table t
                                                                    ON (t.AD_Table_ID = c.AD_Table_ID)
                                                             WHERE t.TableName  = 'C_ExpectedCost'
                                                               AND c.ColumnName = 'LandedCostDistribution')";
                DataSet ds = DB.ExecuteDataset(sql, null, null);
                if (ds == null || ds.Tables.Count == 0) return map;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    string code = Util.GetValueOfString(r["Code"]);
                    if (!string.IsNullOrEmpty(code) && !map.ContainsKey(code))
                        map[code] = Util.GetValueOfString(r["Name"]);
                }
            }
            catch (Exception ex)
            {
                // Non-fatal: the client falls back to its own method labels.
                _log.Severe("LoadDistributionNames: " + ex.Message);
            }
            return map;
        }

        /// <summary>
        /// Loads the expected landed-cost components (C_ExpectedCost) grouped by
        /// cost element + distribution. The expected amount is C_ExpectedCost.Amt,
        /// falling back to the sum of the component's C_ExpectedCostDistribution.Amt
        /// lines when Amt is null. Component name comes from M_CostElement.Name and
        /// the source sub-label from C_ExpectedCost.Description.
        /// </summary>
        private void LoadExpectedComponents(
            int C_Order_ID, Dictionary<string, LandedCostComponentData> map)
        {
            try
            {
                string sql = @"SELECT ec.M_CostElement_ID                    AS CostElementId,
                                      ec.LandedCostDistribution              AS DistCode,
                                      MAX(ce.Name)                           AS ComponentName,
                                      MAX(ec.Description)                    AS SourceLabel,
                                      SUM(COALESCE(ec.Amt, COALESCE(ead.AllocAmt, 0))) AS ExpectedAmt
                                 FROM C_ExpectedCost ec
                                 LEFT OUTER JOIN (SELECT ecd.C_ExpectedCost_ID,
                                                         SUM(COALESCE(ecd.Amt, 0)) AS AllocAmt
                                                    FROM C_ExpectedCostDistribution ecd
                                                   WHERE COALESCE(ecd.IsActive, 'Y') = 'Y'
                                                   GROUP BY ecd.C_ExpectedCost_ID) ead
                                        ON (ead.C_ExpectedCost_ID = ec.C_ExpectedCost_ID)
                                 LEFT OUTER JOIN M_CostElement ce
                                        ON (ce.M_CostElement_ID = ec.M_CostElement_ID)
                                WHERE ec.C_Order_ID = @C_Order_ID
                                  AND COALESCE(ec.IsActive, 'Y') = 'Y'
                                GROUP BY ec.M_CostElement_ID, ec.LandedCostDistribution";
                SqlParameter[] param = new SqlParameter[]
                {
                    new SqlParameter("@C_Order_ID", C_Order_ID)
                };
                DataSet ds = DB.ExecuteDataset(sql, param, null);
                if (ds == null || ds.Tables.Count == 0) return;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    LandedCostComponentData c = GetOrAddComponent(
                        map, Util.GetValueOfInt(r["CostElementId"]),
                        Util.GetValueOfString(r["DistCode"]));
                    c.ComponentName = Util.GetValueOfString(r["ComponentName"]);
                    c.SourceLabel   = Util.GetValueOfString(r["SourceLabel"]);
                    c.ExpectedAmt   = Util.GetValueOfDecimal(r["ExpectedAmt"]);
                    // Distribution method comes from C_ExpectedCost.LandedCostDistribution.
                    // Set it explicitly (not just via the map key) so the expected
                    // value always drives the displayed method, even if an actual
                    // (C_LandedCost) row registered the component first.
                    c.DistributionCode = Util.GetValueOfString(r["DistCode"]);
                }
            }
            catch (Exception ex)
            {
                // Non-fatal: keep the overview working, just drop expected costs.
                _log.Severe("LoadExpectedComponents (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Loads the per-line distribution breakdown for each expected cost
        /// component. Every C_ExpectedCost (one component + distribution method)
        /// carries C_ExpectedCostDistribution rows recording exactly how much of
        /// that cost was distributed onto each order line (Amt), plus the base /
        /// quantity the distribution was computed against. Rows are attached to
        /// the matching component (cost element + distribution).
        /// </summary>
        private void LoadDistributionLines(
            int C_Order_ID, Dictionary<string, LandedCostComponentData> map)
        {
            try
            {
                string sql = @"SELECT ec.M_CostElement_ID       AS CostElementId,
                                      ec.LandedCostDistribution  AS DistCode,
                                      ol.Line                    AS LineNo,
                                      COALESCE(p.Name, COALESCE(ch.Name, ol.Description)) AS LineLabel,
                                      COALESCE(ecd.Amt, 0)            AS Amt,
                                      COALESCE(ecd.Base, 0)           AS Base,
                                      COALESCE(ecd.Qty, 0)            AS Qty
                                 FROM C_ExpectedCostDistribution ecd
                                 INNER JOIN C_ExpectedCost ec
                                        ON (ec.C_ExpectedCost_ID = ecd.C_ExpectedCost_ID)
                                 INNER JOIN C_OrderLine ol
                                        ON (ol.C_OrderLine_ID = ecd.C_OrderLine_ID)
                                 LEFT OUTER JOIN M_Product p ON (p.M_Product_ID = ol.M_Product_ID)
                                 LEFT OUTER JOIN C_Charge  ch ON (ch.C_Charge_ID = ol.C_Charge_ID)
                                WHERE ec.C_Order_ID = @C_Order_ID
                                  AND COALESCE(ecd.IsActive, 'Y') = 'Y'
                                ORDER BY ec.M_CostElement_ID, ol.Line";
                SqlParameter[] param = new SqlParameter[]
                {
                    new SqlParameter("@C_Order_ID", C_Order_ID)
                };
                DataSet ds = DB.ExecuteDataset(sql, param, null);
                if (ds == null || ds.Tables.Count == 0) return;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    LandedCostComponentData c = GetOrAddComponent(
                        map, Util.GetValueOfInt(r["CostElementId"]),
                        Util.GetValueOfString(r["DistCode"]));
                    if (c.DistributionLines == null)
                        c.DistributionLines = new List<DistributionLineData>();
                    c.DistributionLines.Add(new DistributionLineData
                    {
                        LineNo    = Util.GetValueOfInt(r["LineNo"]),
                        LineLabel = Util.GetValueOfString(r["LineLabel"]),
                        Amt       = Util.GetValueOfDecimal(r["Amt"]),
                        Base      = Util.GetValueOfDecimal(r["Base"]),
                        Qty       = Util.GetValueOfDecimal(r["Qty"])
                    });
                }
            }
            catch (Exception ex)
            {
                _log.Severe("LoadDistributionLines (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Loads the actual landed-cost components: the landed costs charged on
        /// completed vendor invoices (C_LandedCost -> C_InvoiceLine, charge lines
        /// only) whose allocations reach this PO's order lines through the GRN
        /// line, grouped by cost element + distribution. The actual amount is
        /// SUM(C_LandedCostAllocation.Amt). Component name prefers
        /// M_CostElement.Name then C_Charge.Name then C_LandedCost.Description;
        /// the source sub-label prefers the invoice vendor / reference.
        ///
        /// The receipt line is resolved as COALESCE(lca.M_InOutLine_ID,
        /// lc.M_InOutLine_ID): an allocation does not always carry the receipt
        /// line itself, and requiring it dropped those costs from the actuals
        /// entirely. Reaching the order line through the receipt already scopes
        /// this to the PO, so no extra receipt-side filtering is applied.
        /// </summary>
        private void LoadActualComponents(
            int C_Order_ID, Dictionary<string, LandedCostComponentData> map)
        {
            try
            {
                // The receipt line lives on the allocation, and on the landed cost
                // itself in schemas that carry it there — guarded so the column is
                // only referenced where it exists.
                string inOutLineExpr = ColumnExists("C_LandedCost", "M_InOutLine_ID")
                    ? "COALESCE(lca.M_InOutLine_ID, lc.M_InOutLine_ID)"
                    : "lca.M_InOutLine_ID";

                string sql = @"SELECT lc.M_CostElement_ID      AS CostElementId,
                                      lc.LandedCostDistribution AS DistCode,
                                      MAX(COALESCE(ce.Name, COALESCE(ch.Name, lc.Description)))                       AS ComponentName,
                                      MAX(COALESCE(bp.Name, COALESCE(inv.InvoiceReference, COALESCE(inv.DocumentNo, lc.Description)))) AS SourceLabel,
                                      SUM(COALESCE(lca.Amt, 0))      AS ActualAmt,
                                      MAX(inv.DocumentNo)       AS InvoiceNo,
                                      MAX(inv.InvoiceReference) AS InvoiceReference,
                                      MAX(inv.DateInvoiced)     AS LatestInvoiceDate
                                 FROM C_LandedCost lc
                                 INNER JOIN C_InvoiceLine il
                                        ON (il.C_InvoiceLine_ID = lc.C_InvoiceLine_ID)
                                 INNER JOIN C_Invoice inv
                                        ON (inv.C_Invoice_ID = il.C_Invoice_ID
                                            AND inv.DocStatus IN ('CO', 'CL'))
                                 INNER JOIN C_LandedCostAllocation lca
                                        ON (lca.C_LandedCost_ID = lc.C_LandedCost_ID)
                                 INNER JOIN M_InOutLine iol
                                        ON (iol.M_InOutLine_ID = " + inOutLineExpr + @")
                                 INNER JOIN C_OrderLine ol
                                        ON (ol.C_OrderLine_ID = iol.C_OrderLine_ID
                                            AND ol.C_Order_ID = @C_Order_ID)
                                 LEFT OUTER JOIN C_BPartner bp
                                        ON (bp.C_BPartner_ID = inv.C_BPartner_ID)
                                 LEFT OUTER JOIN M_CostElement ce
                                        ON (ce.M_CostElement_ID = COALESCE(lc.M_CostElement_ID, lca.M_CostElement_ID))
                                 LEFT OUTER JOIN C_Charge ch
                                        ON (ch.C_Charge_ID = il.C_Charge_ID)
                                WHERE il.C_Charge_ID IS NOT NULL
                                GROUP BY lc.M_CostElement_ID, lc.LandedCostDistribution";
                SqlParameter[] param = new SqlParameter[]
                {
                    new SqlParameter("@C_Order_ID", C_Order_ID)
                };
                DataSet ds = DB.ExecuteDataset(sql, param, null);
                if (ds == null || ds.Tables.Count == 0) return;
                foreach (DataRow r in ds.Tables[0].Rows)
                {
                    LandedCostComponentData c = ResolveActualComponent(
                        map, Util.GetValueOfInt(r["CostElementId"]),
                        Util.GetValueOfString(r["DistCode"]));

                    // Prefer an explicit component name / vendor source from the
                    // actual side; otherwise keep whatever the expected side set.
                    string actualName = Util.GetValueOfString(r["ComponentName"]);
                    string actualSrc  = Util.GetValueOfString(r["SourceLabel"]);
                    if (!string.IsNullOrEmpty(actualName)) c.ComponentName = actualName;
                    if (!string.IsNullOrEmpty(actualSrc))  c.SourceLabel   = actualSrc;

                    c.ActualAmt         = Util.GetValueOfDecimal(r["ActualAmt"]);
                    c.IsInvoiced        = true;
                    c.InvoiceNo         = Util.GetValueOfString(r["InvoiceNo"]);
                    c.InvoiceReference  = Util.GetValueOfString(r["InvoiceReference"]);
                    c.LatestInvoiceDate = Stamp(r["LatestInvoiceDate"]);
                }
            }
            catch (Exception ex)
            {
                // Non-fatal: keep the overview working, just drop actual costs.
                _log.Severe("LoadActualComponents (C_Order_ID=" + C_Order_ID + "): " + ex.Message);
            }
        }

        /// <summary>
        /// Finds the component an actual amount belongs to.
        ///
        /// Cost element + distribution first. Failing that, the actual is matched
        /// on the DISTRIBUTION alone against a component that has no actual yet —
        /// the agreed reconciliation joins expected to actual on the distribution,
        /// and the landed cost (C_LandedCost) often carries a different cost
        /// element than the expected cost, or none at all. Without this the actual
        /// landed on a row of its own and the expected row read "awaiting invoice"
        /// even though the cost had been invoiced. Only when neither matches does
        /// a new component row appear.
        /// </summary>
        private LandedCostComponentData ResolveActualComponent(
            Dictionary<string, LandedCostComponentData> map, int costElementId, string distCode)
        {
            string key = costElementId + "|" + (distCode ?? "");
            LandedCostComponentData c;
            if (map.TryGetValue(key, out c)) return c;

            if (!string.IsNullOrEmpty(distCode))
            {
                foreach (LandedCostComponentData candidate in map.Values)
                {
                    if (candidate.DistributionCode == distCode && !candidate.ActualAmt.HasValue)
                        return candidate;
                }
            }
            return GetOrAddComponent(map, costElementId, distCode);
        }

        /// <summary>
        /// Returns the component row for the given cost element + distribution,
        /// creating and registering it on first use so the expected and actual
        /// passes can populate the same row.
        /// </summary>
        private LandedCostComponentData GetOrAddComponent(
            Dictionary<string, LandedCostComponentData> map, int costElementId, string distCode)
        {
            string key = costElementId + "|" + (distCode ?? "");
            LandedCostComponentData c;
            if (!map.TryGetValue(key, out c))
            {
                c = new LandedCostComponentData
                {
                    M_CostElement_ID = costElementId,
                    DistributionCode = distCode
                };
                map[key] = c;
            }
            return c;
        }

        // ----------------------------------------------------------------- //
        //  Data carriers                                                     //
        // ----------------------------------------------------------------- //

        /// <summary>
        /// A document prepared from the order (goods receipt or vendor invoice).
        /// TableName + RecordId are what the client opens the document with.
        /// </summary>
        public class DocumentData
        {
            public string    Type        { get; set; }   // grn | invoice | payment
            public string    TableName   { get; set; }   // M_InOut | C_Invoice | C_Payment
            public int       RecordId    { get; set; }   // M_InOut_ID | C_Invoice_ID | C_Payment_ID
            public string    DocumentNo  { get; set; }
            public string    DocStatus   { get; set; }   // DocStatus code
            public DateTime? DocDate     { get; set; }   // MovementDate | DateInvoiced | DateTrx
            public decimal?  Amount      { get; set; }   // invoice grand total | GRN received value | payment PayAmt
            public int       LineCount   { get; set; }   // receipt line count
            public bool      IsPaid      { get; set; }   // invoice only
            public decimal?  DiscountAmt { get; set; }   // AP payment discount taken
        }

        public class PurchaseOrderLineData
        {
            public int      C_OrderLine_ID { get; set; }
            public int      Line           { get; set; }
            public decimal  QtyEntered     { get; set; }   // C_OrderLine.QtyEntered (entered UOM) — the displayed qty
            public decimal  QtyOrdered     { get; set; }
            public decimal  QtyDelivered   { get; set; }
            /// <summary>Σ M_InOutLine.MovementQty over completed receipts, converted
            /// with the line's entered / base ratio — the received quantity on the
            /// same (entered) scale and unit as QtyEntered, whichever UOM the
            /// receipt itself was keyed in.</summary>
            public decimal  QtyReceivedEntered { get; set; }
            public decimal  QtyInvoiced    { get; set; }
            public decimal  PriceActual    { get; set; }
            public decimal  LineNetAmt     { get; set; }
            public decimal  BudgetViolationAmount { get; set; }   // C_OrderLine.BudgetViolationAmount (0 = within budget)
            public DateTime? DatePromised  { get; set; }
            public string   Description    { get; set; }
            public int      M_Product_ID   { get; set; }
            public int      C_Charge_ID    { get; set; }
            public string   ProductName    { get; set; }
            public string   ProductValue   { get; set; }   // SKU
            public string   ProductType    { get; set; }
            public string   ChargeName     { get; set; }
            public string   UOMSymbol      { get; set; }
            public int      UOMPrecision   { get; set; }
            public string   AttributeSetInstance { get; set; }   // M_AttributeSetInstance.Description (size / lot / serial ...)
            public int      PricePrecision { get; set; }
            public string   RecvState      { get; set; }    // full | part | none
        }

        public class LandedCostComponentData
        {
            public int      M_CostElement_ID   { get; set; }
            public string   ComponentName      { get; set; }   // cost element / charge name
            public string   SourceLabel        { get; set; }   // vendor / reference sub-label
            public string   DistributionCode   { get; set; }   // raw LandedCostDistribution (I/Q/W/V/L/C)
            /// <summary>AD_Ref_List name of <see cref="DistributionCode"/> for
            /// C_ExpectedCost.LandedCostDistribution — the label the panel shows.</summary>
            public string   DistributionName   { get; set; }
            public decimal  ExpectedAmt        { get; set; }   // budgeted amount (0 if none)
            public decimal? ActualAmt          { get; set; }   // null = awaiting invoice
            public decimal? VarianceAmt        { get; set; }   // null until actualised
            public string   VarianceStatus     { get; set; }   // over | under | on_budget | not_actualized
            public bool     IsInvoiced         { get; set; }   // an invoice-linked actual exists
            public string   InvoiceNo          { get; set; }
            public string   InvoiceReference   { get; set; }
            public DateTime? LatestInvoiceDate { get; set; }
            // Per-line distribution breakdown (C_ExpectedCostDistribution).
            public List<DistributionLineData> DistributionLines { get; set; }
        }

        public class DistributionLineData
        {
            public int      LineNo    { get; set; }   // C_OrderLine.Line
            public string   LineLabel { get; set; }   // product / charge / description
            public decimal  Amt       { get; set; }   // distributed amount for this line
            public decimal  Base      { get; set; }   // base value the split was computed on
            public decimal  Qty       { get; set; }   // quantity the split was computed on
        }

        public class NoteData
        {
            public string NoteType { get; set; }   // header | line
            public string Text     { get; set; }
        }

        public class HistoryData
        {
            public int      C_OrderLine_ID { get; set; }
            public int      LineNo         { get; set; }
            public DateTime? ChangedOn     { get; set; }
            public string   UpdatedByName  { get; set; }   // who made the change (C_OrderLineHistory.UpdatedBy)
            public DateTime? DatePromised  { get; set; }   // snapshot expected delivery
            public decimal  QtyEntered     { get; set; }   // snapshot C_OrderLineHistory.QtyEntered (entered UOM)
            public decimal  QtyOrdered     { get; set; }
            public decimal  QtyDelivered   { get; set; }   // snapshot received quantity
            public decimal  PriceActual    { get; set; }
            public decimal  LineNetAmt     { get; set; }
            public decimal  Discount       { get; set; }
            public string   Description    { get; set; }
            public string   ProductName    { get; set; }
            public string   ChargeName     { get; set; }
            public string   UOMSymbol      { get; set; }
            public int      UOMPrecision   { get; set; }
            public int      StdPrecision   { get; set; }
        }

        public class ActivityData
        {
            public string    Type            { get; set; }   // note | email | grn | invoice | payment | approval | created
            public int       CM_ChatEntry_ID { get; set; }
            public int       AD_User_ID      { get; set; }
            public string    UserName        { get; set; }   // actor
            public string    Text            { get; set; }   // note text / e-mail subject
            public string    DocumentNo      { get; set; }   // related document (grn / invoice / payment)
            public int       Count           { get; set; }   // grn line count (0 otherwise)
            /// <summary>For an "updated" row: the display name of the field that
            /// changed. One row per field, so the trail says what moved.</summary>
            public string    FieldName       { get; set; }
            /// <summary>For an "updated" row: the move itself — what the field held
            /// before the edit and what it holds after. Either side is empty when
            /// the log recorded no value, which is a field being cleared or
            /// filled.</summary>
            public string    OldValue        { get; set; }
            public string    NewValue        { get; set; }
            /// <summary>For an "updated" row made on a LINE: which line it landed
            /// on ("#20 Bolt M8"). Empty for a header edit.</summary>
            public string    ChangeScope     { get; set; }
            public DateTime? Created         { get; set; }

            // Appointment / task rows (AppointmentsInfo): where the meeting is and
            // whether it has been dealt with. Empty on every other type.
            public string    Location        { get; set; }
            public bool      IsClosed        { get; set; }
            public bool      IsCancelled     { get; set; }

            // E-mail (MailAttachment1) — the body is revealed on click. A LETTER is
            // the same record filed under AttachmentType 'I' and carries the same
            // fields.
            public string    Body            { get; set; }
            public string    MailTo          { get; set; }
            public string    MailCc          { get; set; }
            public string    MailBcc         { get; set; }
            public string    MailFrom        { get; set; }
            public bool      IsMailSent      { get; set; }

            /// <summary>The e-mails sent against an APPOINTMENT or TASK itself
            /// (MailAttachment1 anchored on AppointmentsInfo): recipient, subject,
            /// body, when and by whom. Distinct from the mail fields above, which
            /// are correspondence about the ORDER. Empty on every other type; the
            /// bodies travel with the row so the panel reveals them on click
            /// without a second round trip.</summary>
            public List<VAS_ActivityMailRow> Mails { get; set; }
        }

        /// <summary>An e-mail sent against the order (MailAttachment1).</summary>
        public class EmailData
        {
            public int       MailAttachment1_ID { get; set; }
            public string    Subject    { get; set; }   // Title
            public string    Body       { get; set; }   // TextMsg
            public string    MailTo     { get; set; }   // MailAddress
            public string    MailCc     { get; set; }   // MailAddressCc
            public string    MailBcc    { get; set; }   // MailAddressBcc
            public string    MailFrom   { get; set; }   // MailAddressFrom
            public bool      IsMailSent { get; set; }
            public string    SentBy     { get; set; }   // CreatedBy
            public DateTime? Created    { get; set; }
        }

        public class PurchaseOrderOverviewData
        {
            // Header / identity
            public int       C_Order_ID      { get; set; }
            public string    DocumentNo      { get; set; }
            public DateTime? DateOrdered     { get; set; }
            public DateTime? DatePromised    { get; set; }
            public string    DocStatus       { get; set; }
            public DateTime? Created         { get; set; }
            public int       C_BPartner_ID   { get; set; }
            public string    OrderDescription { get; set; }
            public string    POReference     { get; set; }
            public string    PriorityRule    { get; set; }   // C_Order.PriorityRule (1/3/5/7/9)
            public bool      Posted          { get; set; }   // C_Order.Posted = 'Y'
            public bool      IsDropShip      { get; set; }   // C_Order.IsDropShip = 'Y' (drop shipment)
            public bool      IsBudgetViolated         { get; set; }   // C_Order.IsBudgetViolated = 'Y'
            public decimal   MaxBudgetViolationAmount { get; set; }   // C_Order.MaxBudgetViolationAmount (acct currency)

            // Vendor
            public string    VendorName      { get; set; }
            public string    VendorAddress   { get; set; }
            public string    ContactName     { get; set; }
            public string    ContactPhone    { get; set; }
            public string    ContactEmail    { get; set; }
            /// <summary>Vendor e-mail address that seeds the Send Invoice
            /// recipient: the order's own contact address, falling back to any
            /// active contact of the vendor.</summary>
            public string    VendorEmail     { get; set; }

            // Meta
            public string    BuyerName       { get; set; }
            public string    CreatedByName   { get; set; }
            public string    PaymentTermName { get; set; }
            public string    PriceListName   { get; set; }
            public string    WarehouseName   { get; set; }   // Ship To
            public string    OrgName         { get; set; }   // Bill To

            // Currency
            public string    CurSymbol       { get; set; }
            public string    ISO_Code        { get; set; }
            public int       StdPrecision    { get; set; }

            // Totals
            public decimal   GrandTotal      { get; set; }
            public decimal   TotalLines      { get; set; }   // C_Order.TotalLines (raw)
            public decimal   SubTotal        { get; set; }   // net of tax = GrandTotal - TaxAmt
            public decimal   TaxAmt          { get; set; }   // SUM(C_OrderTax.TaxAmt)

            // Stat-strip aggregates
            /// <summary>Σ C_OrderLine.QtyEntered over item lines — the ordered
            /// quantity in the entered (selected) UOM, the scale the line rows
            /// show.</summary>
            public decimal   TotalQtyOrdered        { get; set; }
            /// <summary>Received quantity converted onto the same entered-UOM
            /// scale as <see cref="TotalQtyOrdered"/>.</summary>
            public decimal   TotalQtyDelivered      { get; set; }
            /// <summary>The unit both quantities are in, when every item line of
            /// the order shares one UOM; empty on a mixed-UOM order.</summary>
            public string    QtyUOMSymbol           { get; set; }
            /// <summary>Decimal places for the entered-UOM quantities (C_UOM.StdPrecision).</summary>
            public int       QtyPrecision           { get; set; }
            public decimal   TotalQtyInvoiced       { get; set; }
            public int       LineCount              { get; set; }
            public int       FullyReceivedLineCount { get; set; }
            public int       DeliverableLineCount   { get; set; }   // stockable item lines

            // Linked / origin documents (Generated From strip)
            public string    RefOrderDocNo        { get; set; }   // originating sales order
            public int       RefOrderId           { get; set; }   // C_Order.Ref_Order_ID
            public int       RequisitionLineCount { get; set; }
            public int       RequisitionId        { get; set; }   // first M_Requisition
            public string    RequisitionDocNo     { get; set; }
            public int       RequisitionCount     { get; set; }   // distinct requisitions
            public int       ContractMasterId     { get; set; }   // C_Order.VAS_ContractMaster_ID
            public string    ContractMasterNo     { get; set; }
            // MRP plan run the order was generated by (VAMRP_PlanRun_ID).
            public int       PlanRunId            { get; set; }
            public string    PlanRunNo            { get; set; }
            public int       PlanRunCount         { get; set; }   // distinct plan runs
            /// <summary>True when the requisition was reached through the RFQ
            /// (Requisition -> RFQ -> PO) rather than raised into the PO directly.</summary>
            public bool      IsRequisitionViaRfq  { get; set; }
            public int       RfqId                { get; set; }   // C_RfQResponse.C_RfQ_ID
            public string    RfqNo                { get; set; }
            public int       RfqCount             { get; set; }
            public int       ProjectId            { get; set; }   // via C_ProjectLine.C_OrderPO_ID
            public string    ProjectNo            { get; set; }   // C_Project.Value (else Name)
            public string    ProjectName          { get; set; }
            public int       ProjectCount         { get; set; }
            /// <summary>Blanket order this PO was released against. Read from the
            /// header reference (C_Order.C_Order_Blanket), falling back to the
            /// line-level one (C_OrderLine.C_OrderLine_Blanket_ID) that the copy
            /// path writes for every release document.</summary>
            public int       BlanketOrderId       { get; set; }
            public string    BlanketOrderNo       { get; set; }
            /// <summary>Distinct blanket orders the lines were released against;
            /// &gt; 1 when a single release draws on several. 0 / 1 for the header
            /// reference, which can only name one.</summary>
            public int       BlanketOrderCount    { get; set; }

            // 7-stage progress
            public bool      IsCompleted        { get; set; }
            public bool      IsWithVendor       { get; set; }
            public bool      IsExpectedDelivery { get; set; }
            public bool      IsPartialDelivered { get; set; }
            public bool      IsFullyDelivered   { get; set; }
            public bool      IsInvoiceRaised    { get; set; }
            public bool      IsPaymentDone      { get; set; }
            public int       CurrentStage       { get; set; }    // 1..7
            /// <summary>C_Order.VAS_IsEmailSent = 'Y' — the order was e-mailed to
            /// the vendor. Reported by the "With Vendor" stage as "Email Sent"
            /// against a true flag and "Pending" otherwise.</summary>
            public bool      IsEmailSent        { get; set; }

            // Per-stage action dates (progress stepper sub-line)
            public DateTime? OrderCompletedDate { get; set; }    // DocComplete workflow node
            public DateTime? LastReceiptDate    { get; set; }    // latest goods receipt
            public DateTime? LastInvoiceDate    { get; set; }    // latest vendor invoice
            public DateTime? LastPaymentDate    { get; set; }    // latest payment allocated

            // Collections
            public List<PurchaseOrderLineData> Lines     { get; set; }
            public List<NoteData>              Notes     { get; set; }
            public List<ActivityData>          Activity  { get; set; }
            public List<EmailData>             Emails    { get; set; }
            public List<HistoryData>           History   { get; set; }
            public List<DocumentData>          Documents { get; set; }

            // Landed cost (per-component list + section roll-ups)
            public List<LandedCostComponentData> LandedCostComponents { get; set; }
            public decimal ExpectedLandedCost     { get; set; }   // Σ expected
            public decimal ActualToDate           { get; set; }   // Σ actual (invoiced)
            public decimal OpenNotInvoiced        { get; set; }   // Σ expected still open
            public decimal LandedValue            { get; set; }   // goods value + landed cost
            public int     LandedComponentCount   { get; set; }
            public int     InvoicedComponentCount { get; set; }
        }
    }
}
