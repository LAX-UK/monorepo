import type { Database } from "@auction/db";
import {
  shopArtwork,
  shopCertificate,
  shopEdition,
  shopEditionEvent,
  shopEditionFacts,
  shopOrder,
  shopOrderLine,
  shopParty,
  shopPayoutLedger,
  shopPayoutRefundAdjustment,
  shopRefund,
} from "@auction/db/schema";
import type { AdminEditionFacts } from "@auction/shop-contracts";
import { ShopDomainError } from "@auction/shop-domain";
import { and, eq, inArray } from "drizzle-orm";
import type pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { editionFactsInput } from "../../application/edition-runs/edition-run-input.js";
import { createEditionRunServices } from "../../application/edition-runs/edition-run-services.js";
import { createPrintFulfilmentServices } from "../../application/print-fulfilment/print-fulfilment-services.js";
import { integrationSuffix, requireDefined } from "../../test-support/shop-fixtures.js";
import {
  createShopDb,
  hasShopIntegrationDb,
  setupShopIntegrationPools,
} from "../../test-support/shop-integration-setup.js";
import { createDrizzleArtistCatalogueWriter } from "../drizzle-artist-catalogue.writer.js";
import { createDrizzleArtworkCatalogueWriter } from "../drizzle-artwork-catalogue.writer.js";
import { createDrizzleOrderRepository } from "../drizzle-order.repository.js";
import { completeShopCheckoutSession } from "../drizzle-payment-event.processor.js";
import { createDrizzleSaleAuthorityWriter } from "../drizzle-sale-authority.writer.js";
import { createDrizzleShopUnitOfWork } from "../drizzle-shop-transaction-effects.js";
import { createDrizzleStaffNameReader } from "../drizzle-staff-name.reader.js";
import { createDrizzleEditionRunUnitOfWork } from "../edition-runs/drizzle-edition-run.unit-of-work.js";
import { reconcileRefundAdjustments } from "../refund-adjustments.js";
import { reserveEditionsForCheckoutOrder } from "../shop-checkout-reservation.js";
import { createShopDomainEventPublisher } from "../shop-domain-event-publisher.js";
import { createDrizzlePackLineStore } from "./drizzle-pack-line.store.js";
import {
  createDrizzlePickListReader,
  createDrizzlePrintFulfilmentUnitOfWork,
} from "./drizzle-print-fulfilment.unit-of-work.js";
import { createDrizzlePrintSwapStore } from "./drizzle-print-swap.store.js";
import { linesAwaitingPackConfirmation } from "./packing-gate.js";

const ACTOR = "print-fulfilment-it-staff";
const key = () => `idem-${integrationSuffix("pf")}`;
const resolveMediaUrl = (value: string | null | undefined) => (value ? `/${value}` : null);

const PAPER_CERTIFICATE_FACTS = {
  numbering: "on_print",
  signature: { kind: "hand_signed", medium: "pencil", place: "front_lower_margin" },
  certificate: {
    kind: "included",
    issuer: "artist",
    form: "paper",
    arrives: { kind: "with_print" },
    numberedToMatch: true,
  },
} as const;

describe.skipIf(!hasShopIntegrationDb)("packing numbered prints", { timeout: 90_000 }, () => {
  let shopPool: pg.Pool;
  let ownerPool: pg.Pool;
  let db: Database;

  beforeAll(async () => {
    ({ ownerPool, shopPool } = await setupShopIntegrationPools());
    db = createShopDb(shopPool);
  });

  afterAll(async () => {
    await shopPool.end();
    await ownerPool.end();
  });

  function setup(options: { laxCertificates?: boolean } = {}) {
    const uow = createDrizzleShopUnitOfWork(db, "off");
    const runs = createEditionRunServices({
      uow: createDrizzleEditionRunUnitOfWork(uow),
      clock: { now: () => new Date() },
      // Saving facts that name London Art Exchange as issuer; issuing is switched separately below.
      laxCertificatesEnabled: () => true,
    });
    const fulfilment = createPrintFulfilmentServices({
      uow: createDrizzlePrintFulfilmentUnitOfWork(uow),
      pickList: createDrizzlePickListReader(db),
      staffNames: createDrizzleStaffNameReader(db),
      certificateSettings: { laxCertificatesEnabled: () => options.laxCertificates ?? false },
      clock: { now: () => new Date() },
    });
    return {
      runs,
      fulfilment,
      writer: createDrizzleArtworkCatalogueWriter(uow, {
        resolveMediaUrl,
        editionRuns: runs.recorder,
        originalPrints: runs.originalPrintsRecorder,
        releaseAlerts: { recordPublished: async () => ({ queued: 0 }) },
      }),
      artists: createDrizzleArtistCatalogueWriter(uow),
      authority: createDrizzleSaleAuthorityWriter(db, "off"),
    };
  }

  /** A published run of 12: prints 1–8 the artist's, 9–12 LAX's, all on sale. */
  async function runOfTwelve(
    label: string,
    certificate: AdminEditionFacts["certificate"] = PAPER_CERTIFICATE_FACTS.certificate,
  ) {
    const { artists, writer, runs } = setup();
    const artist = await artists.createArtist({
      displayName: `Artist ${label}`,
      slug: `it-pf-artist-${integrationSuffix(label)}`,
      discipline: null,
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
    });
    const created = await writer.createArtwork({
      slug: `it-pf-${integrationSuffix(label)}`,
      title: `Packing ${label}`,
      artistId: artist.artistId,
      yearCreated: 2025,
      medium: "Giclée",
      dimensions: null,
      description: null,
      run: {
        spec: { type: "custom_limited", size: 12, allocation: { buyer: 0, artist: 8, lax: 4 } },
        proofsKept: { ap: 0, pp: 0, hc: 0, bat: 0 },
      },
      printPricePence: 42_000,
      saleState: "for_sale",
      salesChannel: "shop",
      images: [],
      seoTitle: null,
      seoDescription: null,
      canSetPrice: true,
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
    });
    await runs.facts.save({
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
      artworkId: created.artworkId,
      facts: editionFactsInput({ ...PAPER_CERTIFICATE_FACTS, certificate }),
      confirmed: true,
      expectedFactsVersion: null,
    });
    await db
      .update(shopArtwork)
      .set({ publishedAt: new Date() })
      .where(eq(shopArtwork.id, created.artworkId));
    await db
      .update(shopEdition)
      .set({ listingStatus: "authorised", saleAuthorisedAt: new Date() })
      .where(eq(shopEdition.artworkId, created.artworkId));
    return created.artworkId;
  }

  /** One buyer pays for the next print on sale; returns the order line. */
  async function buyNextPrint(artworkId: string) {
    const events = createShopDomainEventPublisher("off");
    const suffix = integrationSuffix("buy");
    const subject = `subject-${suffix}`;
    const [order] = await db
      .insert(shopOrder)
      .values({
        identitySubjectId: subject,
        fulfilment: "collect_brunswick",
        merchandiseSubtotalPence: 42_000,
        fulfilmentSurchargePence: 0,
        totalPence: 42_000,
        idempotencyKey: `idem-${suffix}`,
        status: "pending_payment",
        stripeCheckoutSessionId: `cs_test_${suffix}`,
      })
      .returning({ id: shopOrder.id });
    const orderId = requireDefined(order?.id, "order");
    await db.transaction((tx) =>
      reserveEditionsForCheckoutOrder(
        tx as unknown as Database,
        {
          orderId,
          reservedUntil: new Date(Date.now() + 60_000),
          expandedLines: [{ artworkId, unitPricePence: 42_000 }],
        },
        events,
      ),
    );
    await completeShopCheckoutSession(
      db,
      {
        eventId: `evt-${suffix}`,
        orderId,
        sessionId: `cs_test_${suffix}`,
        amountTotalPence: 42_000,
        paidAt: new Date(),
      },
      { domainEventMode: "off" },
    );
    const [line] = await db
      .select()
      .from(shopOrderLine)
      .where(eq(shopOrderLine.orderId, orderId))
      .limit(1);
    return { orderId, line: requireDefined(line, "line") };
  }

  const stockRefOf = async (editionId: string) =>
    requireDefined(
      (
        await db
          .select({ stockRef: shopEdition.stockRef })
          .from(shopEdition)
          .where(eq(shopEdition.id, editionId))
      )[0]?.stockRef,
      "stock ref",
    );

  it("confirms the print sold, records who and when, and issues the paper certificate once", async () => {
    const { fulfilment } = setup();
    const artworkId = await runOfTwelve("confirm");
    const { orderId, line } = await buyNextPrint(artworkId);
    expect(await linesAwaitingPackConfirmation(db, orderId)).toEqual([line.id]);

    const wrong = await fulfilment.confirm.confirm({
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
      orderLineId: line.id,
      scanned: { source: "typed_label", value: "12/12" },
    });
    expect(wrong.outcome).not.toBe("confirmed");
    expect(await linesAwaitingPackConfirmation(db, orderId)).toEqual([line.id]);

    const first = await fulfilment.confirm.confirm({
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
      orderLineId: line.id,
      scanned: { source: "typed_label", value: "1/12" },
    });
    expect(first).toMatchObject({
      outcome: "confirmed",
      label: "1/12",
      certificate: { status: "issued" },
    });
    // A repeated confirmation, under another key, changes nothing.
    await fulfilment.confirm.confirm({
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
      orderLineId: line.id,
      scanned: { source: "typed_label", value: "1/12" },
    });

    const [after] = await db.select().from(shopOrderLine).where(eq(shopOrderLine.id, line.id));
    expect(after).toMatchObject({ packConfirmedBy: ACTOR, printLabel: "1/12" });
    expect(after?.packConfirmedAt).toBeInstanceOf(Date);
    const certificates = await db
      .select()
      .from(shopCertificate)
      .where(eq(shopCertificate.editionId, line.editionId ?? ""));
    expect(certificates).toHaveLength(1);
    expect(certificates[0]).toMatchObject({ printLabel: "1/12", issuer: "artist", form: "paper" });
    expect(certificates[0]?.certificateReference).toMatch(/^LAX-C-[A-Z2-9]{8}$/);
    const events = await db
      .select({ kind: shopEditionEvent.kind })
      .from(shopEditionEvent)
      .where(eq(shopEditionEvent.editionId, line.editionId ?? ""));
    expect(events.map((e) => e.kind).sort()).toEqual(["certificate_issued", "pack_confirmed"]);
    expect(await linesAwaitingPackConfirmation(db, orderId)).toEqual([]);

    const list = await fulfilment.pickAndPack.forOrder(orderId);
    expect(list.lines[0]).toMatchObject({
      label: "1/12",
      numbered: true,
      certificate: { status: "issued" },
    });
  });

  it("never gives two orders the same replacement, or skips a free print, under concurrent swaps", async () => {
    const { fulfilment } = setup();
    const artworkId = await runOfTwelve("race");
    const bought = [];
    for (let i = 0; i < 4; i += 1) bought.push(await buyNextPrint(artworkId));
    expect(await Promise.all(bought.map((b) => stockRefOf(b.line.editionId ?? "")))).toEqual([
      1, 2, 3, 4,
    ]);

    const results = await Promise.allSettled(
      bought.map(({ line }) =>
        fulfilment.swap.swap({
          actorSubjectId: ACTOR,
          idempotencyKey: key(),
          orderLineId: line.id,
          toEditionId: undefined,
          reason: "Creased in the drawer",
          canSwapAcrossOwners: true,
        }),
      ),
    );
    expect(results.map((r) => r.status)).toEqual([
      "fulfilled",
      "fulfilled",
      "fulfilled",
      "fulfilled",
    ]);
    const lines = await db
      .select({ editionId: shopOrderLine.editionId })
      .from(shopOrderLine)
      .where(
        inArray(
          shopOrderLine.id,
          bought.map((b) => b.line.id),
        ),
      );
    const sent = await Promise.all(lines.map((l) => stockRefOf(l.editionId ?? "")));
    // The artist's own free prints go first, lowest first: 5, 6, 7, 8, each to one order.
    expect(sent.sort((a, b) => a - b)).toEqual([5, 6, 7, 8]);
    const withdrawn = await db
      .select({ stockRef: shopEdition.stockRef })
      .from(shopEdition)
      .where(and(eq(shopEdition.artworkId, artworkId), eq(shopEdition.listingStatus, "withdrawn")));
    expect(withdrawn.map((w) => w.stockRef).sort((a, b) => a - b)).toEqual([1, 2, 3, 4]);
    const sold = await db
      .select({ stockRef: shopEdition.stockRef })
      .from(shopEdition)
      .where(and(eq(shopEdition.artworkId, artworkId), eq(shopEdition.listingStatus, "sold")));
    expect(sold.map((s) => s.stockRef).sort((a, b) => a - b)).toEqual([5, 6, 7, 8]);
  });

  it("never swaps a print for one of another run, at the service or the store (Zoho review 4)", async () => {
    const { fulfilment } = setup();
    const artworkId = await runOfTwelve("own-run");
    const otherRun = await runOfTwelve("other-run");
    const { line } = await buyNextPrint(artworkId);
    const [foreign] = await db
      .select()
      .from(shopEdition)
      .where(and(eq(shopEdition.artworkId, otherRun), eq(shopEdition.listingStatus, "authorised")))
      .limit(1);
    const to = requireDefined(foreign, "other run's print");

    await expect(
      fulfilment.swap.swap({
        actorSubjectId: ACTOR,
        idempotencyKey: key(),
        orderLineId: line.id,
        toEditionId: to.id,
        reason: "Creased in the drawer",
        canSwapAcrossOwners: true,
      }),
    ).rejects.toThrow("That print is not part of this run");

    // The store refuses it too, whatever a caller passes.
    const packLine = requireDefined(
      await createDrizzlePackLineStore(db).lock(line.id),
      "pack line",
    );
    await expect(
      db.transaction((tx) =>
        createDrizzlePrintSwapStore(tx as unknown as Database).move({
          line: packLine,
          to: {
            editionId: to.id,
            stockRef: to.stockRef,
            editionNumber: to.editionNumber,
            proofNumber: to.proofNumber,
            labelCode: to.labelCode,
            ownerPartyId: to.ownerPartyId,
            saleAuthorisedAt: to.saleAuthorisedAt,
            freeToSell: true,
          },
          fromLabel: "1/12",
          toLabel: "1/12",
          reason: "Creased in the drawer",
          actorSubjectId: ACTOR,
        }),
      ),
    ).rejects.toThrow("A print can only be swapped for another print of its run");
    const [after] = await db
      .select({ editionId: shopOrderLine.editionId, artworkId: shopOrderLine.artworkId })
      .from(shopOrderLine)
      .where(eq(shopOrderLine.id, line.id));
    expect(after).toEqual({ editionId: line.editionId, artworkId });
    const [untouched] = await db
      .select({ listingStatus: shopEdition.listingStatus })
      .from(shopEdition)
      .where(eq(shopEdition.id, to.id));
    expect(untouched?.listingStatus).toBe("authorised");
  });

  it("stops at the last free print: more swaps than prints free exactly that many", async () => {
    const { fulfilment } = setup();
    const artworkId = await runOfTwelve("scarce");
    const bought = [];
    for (let i = 0; i < 4; i += 1) bought.push(await buyNextPrint(artworkId));
    // Leave three free prints (10, 11, 12): the artist's 5–8 and LAX's 9 are taken elsewhere.
    await db
      .update(shopEdition)
      .set({ listingStatus: "held" })
      .where(
        and(eq(shopEdition.artworkId, artworkId), inArray(shopEdition.stockRef, [5, 6, 7, 8, 9])),
      );
    const results = await Promise.allSettled(
      bought.map(({ line }) =>
        fulfilment.swap.swap({
          actorSubjectId: ACTOR,
          idempotencyKey: key(),
          orderLineId: line.id,
          toEditionId: undefined,
          reason: "Water damage",
          canSwapAcrossOwners: true,
        }),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    const refused = results.filter((r) => r.status === "rejected");
    expect(refused).toHaveLength(1);
    expect((refused[0] as PromiseRejectedResult).reason).toBeInstanceOf(ShopDomainError);
    const sold = await db
      .select({ stockRef: shopEdition.stockRef })
      .from(shopEdition)
      .where(and(eq(shopEdition.artworkId, artworkId), eq(shopEdition.listingStatus, "sold")));
    // The order that could not be moved keeps its print; the other three have 10, 11 and 12.
    expect(sold.map((s) => s.stockRef).sort((a, b) => a - b)).toHaveLength(4);
    expect(sold.filter((s) => s.stockRef >= 10)).toHaveLength(3);
  });

  it("moves the seller and the pending payout when an admin sends a print another party owns", async () => {
    const { fulfilment } = setup();
    const artworkId = await runOfTwelve("cross");
    const { line } = await buyNextPrint(artworkId);
    // Only LAX's prints are free.
    await db
      .update(shopEdition)
      .set({ listingStatus: "held" })
      .where(and(eq(shopEdition.artworkId, artworkId), eq(shopEdition.allocation, "artist")));

    const command = {
      actorSubjectId: ACTOR,
      orderLineId: line.id,
      toEditionId: undefined,
      reason: "Print 1 is missing",
    };
    await expect(
      fulfilment.swap.swap({
        ...command,
        idempotencyKey: key(),
        canSwapAcrossOwners: false,
      }),
    ).rejects.toMatchObject({ statusCode: 403 });
    const [stillArtist] = await db
      .select()
      .from(shopOrderLine)
      .where(eq(shopOrderLine.id, line.id));
    expect(stillArtist?.editionId).toBe(line.editionId);

    const [ledgerBefore] = await db
      .select()
      .from(shopPayoutLedger)
      .where(eq(shopPayoutLedger.orderLineId, line.id));
    expect(ledgerBefore?.status).toBe("pending_refund_period");

    const result = await fulfilment.swap.swap({
      ...command,
      idempotencyKey: key(),
      canSwapAcrossOwners: true,
    });
    expect(result).toMatchObject({ label: "9/12", previousLabel: "1/12", payoutMoved: true });
    const [moved] = await db.select().from(shopOrderLine).where(eq(shopOrderLine.id, line.id));
    const [lax] = await db.select().from(shopParty).where(eq(shopParty.kind, "lax"));
    expect(moved).toMatchObject({
      sellerPartyId: lax?.id,
      swappedFromEditionId: line.editionId,
      printLabel: "9/12",
      editionNumber: 9,
    });
    // LAX is its own seller, so there is no artist payout left to pay.
    const [ledgerAfter] = await db
      .select()
      .from(shopPayoutLedger)
      .where(eq(shopPayoutLedger.orderLineId, line.id));
    expect(ledgerAfter?.status).toBe("cancelled");
    const [setAside] = await db
      .select()
      .from(shopEdition)
      .where(eq(shopEdition.id, line.editionId ?? ""));
    expect(setAside).toMatchObject({
      listingStatus: "withdrawn",
      withdrawnReason: "Print 1 is missing",
    });
  });

  /** A refund of an item that has not gone through yet: it holds the artist's payout. */
  async function refundInProgress(line: { id: string; orderId: string }) {
    const [refund] = await db
      .insert(shopRefund)
      .values({
        orderId: line.orderId,
        orderLineId: line.id,
        amountPence: 5_000,
        status: "pending",
        purpose: "item",
        source: "admin",
        stripeRefundId: `re_${integrationSuffix("swap")}`,
        idempotencyKey: `swap-refund-${integrationSuffix("r")}`,
        requestedBySubjectId: ACTOR,
      })
      .returning({ id: shopRefund.id });
    const refundId = requireDefined(refund?.id, "refund");
    await db.transaction((tx) => reconcileRefundAdjustments(tx as unknown as Database, refundId));
    return refundId;
  }

  const adjustmentsOfRefund = (refundId: string) =>
    db
      .select({
        payoutId: shopPayoutRefundAdjustment.payoutId,
        status: shopPayoutRefundAdjustment.status,
      })
      .from(shopPayoutRefundAdjustment)
      .where(eq(shopPayoutRefundAdjustment.refundId, refundId));

  it("closes the refund review of a payout that a swap to a LAX-owned print cancels", async () => {
    const { fulfilment } = setup();
    const artworkId = await runOfTwelve("swap-refund-to-lax");
    const { line } = await buyNextPrint(artworkId);
    await db
      .update(shopEdition)
      .set({ listingStatus: "held" })
      .where(and(eq(shopEdition.artworkId, artworkId), eq(shopEdition.allocation, "artist")));
    const refundId = await refundInProgress(line);
    expect((await adjustmentsOfRefund(refundId)).map((row) => row.status)).toEqual([
      "waiting_for_refund",
    ]);

    await fulfilment.swap.swap({
      actorSubjectId: ACTOR,
      orderLineId: line.id,
      toEditionId: undefined,
      reason: "Print 1 is missing",
      idempotencyKey: key(),
      canSwapAcrossOwners: true,
    });

    expect((await adjustmentsOfRefund(refundId)).map((row) => row.status)).toEqual(["void"]);
    const [ledger] = await db
      .select()
      .from(shopPayoutLedger)
      .where(eq(shopPayoutLedger.orderLineId, line.id));
    expect(ledger?.status).toBe("cancelled");
  });

  it("keeps the refund review with the payout when a swap only changes the artist", async () => {
    const { fulfilment } = setup();
    const artworkId = await runOfTwelve("swap-refund-same-payout");
    const { line } = await buyNextPrint(artworkId);
    const refundId = await refundInProgress(line);
    const [before] = await adjustmentsOfRefund(refundId);

    await fulfilment.swap.swap({
      actorSubjectId: ACTOR,
      orderLineId: line.id,
      toEditionId: undefined,
      reason: "Print 1 is missing",
      idempotencyKey: key(),
      canSwapAcrossOwners: true,
    });

    expect(await adjustmentsOfRefund(refundId)).toEqual([before]);
  });

  it("issues a LAX certificate on the authority saved with the facts", async () => {
    const { fulfilment } = setup({ laxCertificates: true });
    const artworkId = await runOfTwelve("authority-saved", {
      kind: "included",
      issuer: "lax",
      form: "digital",
      arrives: { kind: "with_print" },
      numberedToMatch: true,
      authority: {
        givenBy: "artist",
        datedOn: "2026-09-12",
        reference: "Letter of 12 September 2026",
      },
    });
    const { line } = await buyNextPrint(artworkId);
    expect(
      await fulfilment.confirm.confirm({
        actorSubjectId: ACTOR,
        idempotencyKey: key(),
        orderLineId: line.id,
        scanned: { source: "typed_label", value: "1/12" },
      }),
    ).toMatchObject({ outcome: "confirmed", certificate: { status: "issued" } });
    const [facts] = await db
      .select()
      .from(shopEditionFacts)
      .where(eq(shopEditionFacts.artworkId, artworkId));
    expect(facts).toMatchObject({
      certificateAuthorityGivenBy: "artist",
      certificateAuthorityDatedOn: "2026-09-12",
      certificateAuthorityReference: "Letter of 12 September 2026",
      certificateAuthorityRecordedBy: ACTOR,
    });
    const [certificate] = await db
      .select()
      .from(shopCertificate)
      .where(eq(shopCertificate.editionId, line.editionId ?? ""));
    expect(certificate).toMatchObject({
      issuer: "lax",
      authorityReference: "Letter of 12 September 2026",
    });
  });

  it("holds a LAX certificate on facts saved before the authority was recorded, until a correction records it", async () => {
    const { fulfilment, runs } = setup({ laxCertificates: true });
    const artworkId = await runOfTwelve("authority");
    // Facts saved before authority was part of them: London Art Exchange as issuer, no record.
    await db
      .update(shopEditionFacts)
      .set({ certificateIssuer: "lax", certificateForm: "digital" })
      .where(eq(shopEditionFacts.artworkId, artworkId));
    const { orderId, line } = await buyNextPrint(artworkId);
    const confirm = () =>
      fulfilment.confirm.confirm({
        actorSubjectId: ACTOR,
        idempotencyKey: key(),
        orderLineId: line.id,
        scanned: { source: "typed_label", value: "1/12" },
      });
    await expect(confirm()).rejects.toMatchObject({ statusCode: 409 });
    expect(await linesAwaitingPackConfirmation(db, orderId)).toEqual([line.id]);

    // Facts lock at the first sale, so a shop admin's correction records the authority.
    const [stored] = await db
      .select()
      .from(shopEditionFacts)
      .where(eq(shopEditionFacts.artworkId, artworkId));
    await runs.facts.correct({
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
      artworkId,
      facts: editionFactsInput({
        ...PAPER_CERTIFICATE_FACTS,
        certificate: {
          kind: "included",
          issuer: "lax",
          form: "digital",
          arrives: { kind: "with_print" },
          numberedToMatch: true,
          authority: {
            givenBy: "artist",
            datedOn: "2026-10-03",
            reference: "Letter of 3 October 2026",
          },
        },
      }),
      reason: "Record the artist's written authority",
      expectedFactsVersion: stored?.updatedAt.toISOString() ?? null,
    });
    const [facts] = await db
      .select()
      .from(shopEditionFacts)
      .where(eq(shopEditionFacts.artworkId, artworkId));
    expect(facts).toMatchObject({
      certificateAuthorityReference: "Letter of 3 October 2026",
      certificateAuthorityRecordedBy: ACTOR,
    });
    expect(await confirm()).toMatchObject({
      outcome: "confirmed",
      certificate: { status: "issued" },
    });
    const [certificate] = await db
      .select()
      .from(shopCertificate)
      .where(eq(shopCertificate.editionId, line.editionId ?? ""));
    expect(certificate).toMatchObject({
      issuer: "lax",
      authorityReference: "Letter of 3 October 2026",
      issuedBySubjectId: ACTOR,
    });
  });

  it("offers a hors commerce proof for sale only after a shop admin approves it", async () => {
    const { runs, fulfilment, authority } = setup();
    const mainId = await runOfTwelve("hc-main");
    await db
      .update(shopArtwork)
      .set({ proofsKeptHc: 1, primaryImageUrl: "it-pf/hc-main.jpg" })
      .where(eq(shopArtwork.id, mainId));
    const listing = await runs.listings.createProofListing({
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
      mainArtworkId: mainId,
      proofType: "hc",
      count: 1,
      owner: "lax",
      printPricePence: 30_000,
      horsCommerceApproved: true,
      canSetPrice: true,
      canApproveHorsCommerce: true,
    });
    const [approved] = await db
      .select()
      .from(shopArtwork)
      .where(eq(shopArtwork.id, listing.artworkId));
    expect(approved).toMatchObject({
      proofType: "hc",
      horsCommerceApprovedBySubjectId: ACTOR,
    });

    // Take the approval away, as for a listing carried over without one.
    await db
      .update(shopArtwork)
      .set({ horsCommerceApprovedAt: null, horsCommerceApprovedBySubjectId: null })
      .where(eq(shopArtwork.id, listing.artworkId));
    const [laxParty] = await db.select().from(shopParty).where(eq(shopParty.kind, "lax"));
    const grant = () =>
      authority.grantSaleAuthority({
        artworkId: listing.artworkId,
        ownerPartyId: requireDefined(laxParty?.id, "lax party"),
        authorisedCount: 1,
        evidenceNote: "one hors commerce proof",
        recordedBySubjectId: ACTOR,
      });
    await expect(grant()).rejects.toThrow(/shop admin approves/);
    await fulfilment.certificates.approveHorsCommerce({
      actorSubjectId: "shop-admin-subject",
      idempotencyKey: key(),
      artworkId: listing.artworkId,
    });
    expect((await grant()).authorisedCount).toBe(1);
  });

  it("keeps the facts the buyer paid under, so a later correction does not rewrite their order", async () => {
    const { runs } = setup();
    const artworkId = await runOfTwelve("snapshot");
    const { orderId, line } = await buyNextPrint(artworkId);
    expect(line.editionFactsSnapshot).toMatchObject({
      schemaVersion: 1,
      run: { type: "custom_limited", size: 12 },
      facts: { numbering: "on_print", signature: { kind: "hand_signed", medium: "pencil" } },
    });

    const [stored] = await db
      .select({ updatedAt: shopEditionFacts.updatedAt })
      .from(shopEditionFacts)
      .where(eq(shopEditionFacts.artworkId, artworkId));
    await runs.facts.correct({
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
      artworkId,
      facts: editionFactsInput({ ...PAPER_CERTIFICATE_FACTS, signature: { kind: "plate_signed" } }),
      reason: "The studio confirmed the signature is printed in the plate",
      expectedFactsVersion: requireDefined(stored, "facts").updatedAt.toISOString(),
    });

    const [order] = await db.select().from(shopOrder).where(eq(shopOrder.id, orderId));
    const record = await createDrizzleOrderRepository(db).getOrder(
      requireDefined(order, "order").identitySubjectId,
      orderId,
    );
    const described = requireDefined(record?.lines[0], "line");
    expect(described.editionSummary).toContain("Hand-signed");
    expect(described.editionSummary).toMatch(/^No\. \d+ of 12/);
    expect(described.editionInvoiceDetail).toContain("signed by hand");
  });

  it("refuses a second certificate for one print at the database", async () => {
    const { fulfilment } = setup();
    const artworkId = await runOfTwelve("unique");
    const { line } = await buyNextPrint(artworkId);
    await fulfilment.confirm.confirm({
      actorSubjectId: ACTOR,
      idempotencyKey: key(),
      orderLineId: line.id,
      scanned: { source: "typed_label", value: "1/12" },
    });
    await expect(
      db.insert(shopCertificate).values({ editionId: line.editionId ?? "", orderLineId: line.id }),
    ).rejects.toThrow();
  });
});
