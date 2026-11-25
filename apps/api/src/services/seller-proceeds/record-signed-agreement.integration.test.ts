import { randomUUID } from "node:crypto";
import { type Database, createDb } from "@auction/db";
import {
  bidInvoice,
  bidInvoiceLine,
  consignmentAgreement,
  domainEvent,
  itemSubmission,
  legalEntity,
  lot,
  payment,
  saleSellerTerms,
  uploadObject,
} from "@auction/db/schema";
import {
  DrizzleSaleSellerTermsStore,
  DrizzleSignedAgreementWriter,
  DrizzleStaffLotSellerProceedsReader,
  DrizzleTransactionRunner,
  DrizzleUploadObjectReader,
} from "@auction/persistence/repositories";
import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { seedIdentityUserFixtures } from "../../testing/identity-user-fixtures.js";
import { DomainEventSink } from "../domain-event-sink.js";
import { DomainEventPublisher } from "../domain-event.publisher.js";
import { RecordSignedAgreementService } from "./record-signed-agreement.service.js";
import { SellerProceedsError } from "./seller-proceeds-errors.js";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/**
 * Recording a signed agreement against a real database: the recorded row meets the table's
 * checks, the held sale is priced again by the calculator and leaves the held state, the audit
 * event is stored, and a sale that is not held keeps its figures. Rolled back.
 */
describe.skipIf(!HAS_DB)("recording a signed agreement (integration)", () => {
  it("records the agreement, releases the held sale and keeps the audit entry", async () => {
    // biome-ignore lint/style/noNonNullAssertion: gated by HAS_DB
    const db = createDb(process.env.DATABASE_URL!);
    const rollback = new Error("rollback_test_tx");
    const tag = randomUUID().slice(0, 8);
    const staffId = `record-staff-${tag}`;
    const buyerId = `record-buyer-${tag}`;
    const seller = randomUUID();
    const buyer = randomUUID();
    const now = new Date();
    try {
      await db.transaction(async (tx) => {
        const conn = tx as unknown as Database;
        await seedIdentityUserFixtures(
          tx,
          [staffId, buyerId].map((id) => ({ id, name: id, email: `${id}@integration.test` })),
        );
        for (const [id, name] of [
          [seller, "Fixture Gallery Ltd"],
          [buyer, "Fixture Buyer"],
        ] as const) {
          await tx.insert(legalEntity).values({
            id,
            displayName: name,
            kind: "organisation",
            subkind: "gallery",
            primaryCountry: "GB",
            createdByUserId: staffId,
          } as typeof legalEntity.$inferInsert);
        }
        const lotId = randomUUID();
        await tx.insert(lot).values({
          id: lotId,
          title: `Record ${tag}`,
          images: [],
          auctionType: "english",
          startingPrice: "100.00",
          currentPrice: "6200.00",
          minBidIncrement: "10.00",
          startTime: new Date(Date.now() - 10 * 86_400_000),
          endTime: new Date(Date.now() - 2 * 86_400_000),
          status: "ended",
          sellerLegalEntityId: seller,
          winnerId: buyerId,
          buyerLegalEntityId: buyer,
        });
        const submissionId = randomUUID();
        await tx.insert(itemSubmission).values({
          id: submissionId,
          legalEntityId: seller,
          title: "Consigned work",
          convertedLotId: lotId,
        });
        const [invoice] = await tx
          .insert(bidInvoice)
          .values({
            lotId,
            buyerLegalEntityId: buyer,
            sellerLegalEntityId: seller,
            totalPence: 775_000,
            raisedAt: now,
            dueAt: new Date(Date.now() + 86_400_000),
          })
          .returning({ id: bidInvoice.id });
        if (!invoice) throw new Error("invoice not stored");
        await tx.insert(bidInvoiceLine).values([
          {
            invoiceId: invoice.id,
            position: 1,
            kind: "hammer",
            label: "Hammer",
            amountPence: 620_000,
          },
          {
            invoiceId: invoice.id,
            position: 2,
            kind: "buyers_premium",
            label: "Buyer's premium",
            ratePercent: "25.000",
            amountPence: 155_000,
          },
        ]);
        const [paid] = await tx
          .insert(payment)
          .values({
            lotId,
            buyerId,
            buyerLegalEntityId: buyer,
            sellerLegalEntityId: seller,
            amount: "7750.00",
            platformFee: "0.00",
            status: "captured",
            stripeChargeId: `ch_${lotId}`,
            invoiceId: invoice.id,
          })
          .returning({ id: payment.id });
        if (!paid) throw new Error("payment not stored");
        const [held] = await tx
          .insert(saleSellerTerms)
          .values({
            paymentId: paid.id,
            lotId,
            sellerLegalEntityId: seller,
            hammerPence: 620_000,
            premiumPence: 155_000,
            ruleVersion: "agreement_hammer_v1",
            basis: "held",
            heldReason: "no_agreement",
          })
          .returning({ id: saleSellerTerms.id });
        if (!held) throw new Error("terms not stored");
        const [pdf] = await tx
          .insert(uploadObject)
          .values({
            ownerUserId: staffId,
            kind: "signed_consignment_agreement",
            key: `uploads/test/consignment-agreements/${tag}.pdf`,
            declaredContentType: "application/pdf",
            declaredByteSize: 120_000,
            actualContentType: "application/pdf",
            actualByteSize: 120_000,
            status: "active",
            expiresAt: new Date(Date.now() + 86_400_000),
          })
          .returning({ id: uploadObject.id });
        if (!pdf) throw new Error("upload not stored");
        const [correctedPdf] = await tx
          .insert(uploadObject)
          .values({
            ownerUserId: staffId,
            kind: "signed_consignment_agreement",
            key: `uploads/test/consignment-agreements/${tag}-corrected.pdf`,
            declaredContentType: "application/pdf",
            declaredByteSize: 120_000,
            actualContentType: "application/pdf",
            actualByteSize: 120_000,
            status: "active",
            expiresAt: new Date(Date.now() + 86_400_000),
          })
          .returning({ id: uploadObject.id });
        if (!correctedPdf) throw new Error("upload not stored");
        // From here on every statement is checked against api_app's grants, as in production.
        await tx.execute(sql`set local role api_app`);

        const runner = new DrizzleTransactionRunner(conn);
        const sink = new DomainEventSink(new DomainEventPublisher(), conn);
        const reader = new DrizzleStaffLotSellerProceedsReader(conn);
        const service = new RecordSignedAgreementService({
          reader,
          uploads: new DrizzleUploadObjectReader(conn),
          today: () => "2026-11-13",
          unitOfWork: (work) =>
            runner.runInTransaction((inner) =>
              work({
                facts: new DrizzleStaffLotSellerProceedsReader(inner as unknown as Database),
                agreements: new DrizzleSignedAgreementWriter(inner),
                sellerTerms: new DrizzleSaleSellerTermsStore(inner as unknown as Database),
                events: sink.withTx(inner),
              }),
            ),
        });

        const command = {
          lotId,
          commissionPercent: "12",
          signedOn: "2026-10-03",
          uploadObjectId: pdf.id,
          reason: "Signed on paper at the gallery",
          replace: false,
          actor: { userId: staffId, isAdministrator: false },
        };
        const result = await service.record(command);
        expect(result).toMatchObject({
          releasedSellerTermsId: held.id,
          sellerNetPence: 530_720,
          sale: { kind: "released" },
        });

        const [agreement] = await tx
          .select()
          .from(consignmentAgreement)
          .where(eq(consignmentAgreement.submissionId, submissionId));
        expect(agreement).toMatchObject({
          source: "recorded",
          commissionPercent: "12.00",
          signedDocumentId: pdf.id,
          recordReason: "Signed on paper at the gallery",
          recordedByUserId: staffId,
          legalEntityId: seller,
        });

        const [terms] = await tx
          .select()
          .from(saleSellerTerms)
          .where(eq(saleSellerTerms.id, held.id));
        expect(terms).toMatchObject({
          basis: "agreement",
          source: "agreement_recorded",
          agreementId: agreement?.id,
          commissionBps: 1200,
          commissionPence: 74_400,
          commissionVatPence: 14_880,
          sellerNetPence: 530_720,
        });

        const events = await tx
          .select()
          .from(domainEvent)
          .where(
            and(
              eq(domainEvent.aggregateId, lotId),
              eq(domainEvent.eventType, "lot.seller_agreement_recorded"),
            ),
          );
        expect(events).toHaveLength(1);
        expect(events[0]?.actorUserId).toBe(staffId);

        // Recording again by accident is refused; the sale is no longer held either way.
        const again = await service.record(command).catch((e: unknown) => e);
        expect(again).toBeInstanceOf(SellerProceedsError);
        expect((again as SellerProceedsError).code).toBe("agreement_on_record");

        // An Administrator's correction is the agreement's next version: the priced sale keeps
        // pointing at version 1, its figures and its signed PDF; version 2 is now current.
        const correction = await service.record({
          ...command,
          commissionPercent: "15",
          uploadObjectId: correctedPdf.id,
          replace: true,
          actor: { userId: staffId, isAdministrator: true },
        });
        expect(correction.agreementId).not.toBe(agreement?.id);
        const [kept] = await tx
          .select()
          .from(saleSellerTerms)
          .where(eq(saleSellerTerms.id, held.id));
        expect(kept).toMatchObject({ commissionBps: 1200, agreementId: agreement?.id });
        const versions = await tx
          .select()
          .from(consignmentAgreement)
          .where(eq(consignmentAgreement.submissionId, submissionId))
          .orderBy(consignmentAgreement.version);
        expect(versions).toHaveLength(2);
        expect(versions[0]).toMatchObject({
          id: agreement?.id,
          version: 1,
          commissionPercent: "12.00",
          signedDocumentId: pdf.id,
          supersededBy: correction.agreementId,
        });
        expect(versions[0]?.supersededAt).toBeInstanceOf(Date);
        expect(versions[1]).toMatchObject({
          id: correction.agreementId,
          version: 2,
          commissionPercent: "15.00",
          signedDocumentId: correctedPdf.id,
          replacesAgreementId: agreement?.id,
          supersededAt: null,
        });
        // A further correction supersedes the current version, never the one already superseded.
        const recorded = await service.record({
          ...command,
          commissionPercent: "18",
          uploadObjectId: correctedPdf.id,
          replace: true,
          actor: { userId: staffId, isAdministrator: true },
        });
        const [second] = await tx
          .select()
          .from(consignmentAgreement)
          .where(eq(consignmentAgreement.id, correction.agreementId));
        expect(second?.supersededBy).toBe(recorded.agreementId);
        const [third] = await tx
          .select()
          .from(consignmentAgreement)
          .where(eq(consignmentAgreement.id, recorded.agreementId));
        expect(third).toMatchObject({ version: 3, commissionPercent: "18.00", supersededAt: null });

        // Staff see the version the sale was priced on, superseded, with its own PDF.
        const after = await reader.forLot(lotId);
        expect(after?.agreement).toMatchObject({
          id: agreement?.id,
          version: 1,
          signedDocumentId: pdf.id,
          pricedOnEarlierVersion: true,
        });

        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  });
});
