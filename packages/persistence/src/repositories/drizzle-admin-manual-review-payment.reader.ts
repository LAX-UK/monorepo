import type { Database } from "@auction/db";
import { bidIdentityDirectory, legalEntity, lot, payment, paymentRefund } from "@auction/db/schema";
import { invoiceHoldsMoney, paymentRefundLeftPence } from "@auction/domain";
import { desc, eq, sql } from "drizzle-orm";
import type { IAdminManualReviewPaymentReader } from "../interfaces/admin-manual-review-payment.reader.js";
import type { ManualReviewPaymentBaseRow } from "../interfaces/admin-read-models.js";
import { decimalToPence } from "./lot-reoffer.mappers.js";

export class DrizzleAdminManualReviewPaymentReader implements IAdminManualReviewPaymentReader {
  constructor(private readonly db: Database) {}

  async listManualReviewPaymentRows(): Promise<ManualReviewPaymentBaseRow[]> {
    const rows = await this.db
      .select({
        paymentId: payment.id,
        lotId: payment.lotId,
        lotTitle: lot.title,
        lotNumber: lot.lotNumber,
        winnerUserId: payment.buyerId,
        winnerEmail: sql<string>`coalesce(${bidIdentityDirectory.email}, '[deleted]')`,
        sellerLegalEntityId: payment.sellerLegalEntityId,
        sellerDisplayName: legalEntity.displayName,
        sellerStatus: legalEntity.status,
        sellerArchivedAt: legalEntity.statusChangedAt,
        amount: payment.amount,
        stripeChargeId: payment.stripeChargeId,
        transferReceivedPence: payment.transferReceivedPence,
        heldMoneyReceivedAt: payment.heldMoneyReceivedAt,
        refundedPence: sql<string>`coalesce((select sum(${paymentRefund.amountPence}) from ${paymentRefund} where ${paymentRefund.paymentId} = ${payment.id} and ${paymentRefund.currency} = 'GBP'), 0)::text`,
        refundedOtherCurrency: sql<boolean>`exists (select 1 from ${paymentRefund} where ${paymentRefund.paymentId} = ${payment.id} and ${paymentRefund.currency} <> 'GBP')`,
        createdAt: payment.createdAt,
      })
      .from(payment)
      .innerJoin(lot, eq(payment.lotId, lot.id))
      .innerJoin(legalEntity, eq(payment.sellerLegalEntityId, legalEntity.id))
      .leftJoin(bidIdentityDirectory, eq(payment.buyerId, bidIdentityDirectory.subjectId))
      .where(sql`${payment.status} = 'requires_manual_review'`)
      .orderBy(desc(payment.createdAt))
      .limit(100);
    return rows.map(
      ({
        stripeChargeId,
        transferReceivedPence,
        heldMoneyReceivedAt,
        refundedPence,
        refundedOtherCurrency,
        ...row
      }) => ({
        ...row,
        moneyHeld: invoiceHoldsMoney({
          stripeChargeId,
          transferReceivedPence,
          heldMoneyReceivedAt,
        }),
        // Another currency on the record cannot be subtracted from pounds: nothing is offered.
        refundablePence: refundedOtherCurrency
          ? 0
          : paymentRefundLeftPence(
              {
                status: "requires_manual_review",
                stripeChargeId,
                transferReceivedPence,
                heldMoneyReceivedAt,
              },
              decimalToPence(String(row.amount)),
              Number(refundedPence),
            ),
      }),
    );
  }

  async countManualReviewPayments(): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(payment)
      .where(sql`${payment.status} = 'requires_manual_review'`);
    return row?.n ?? 0;
  }
}
