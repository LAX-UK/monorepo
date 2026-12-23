import { randomUUID } from "node:crypto";
import { standardBuyerPremiumBands } from "@auction/validators";
/**
 * Demo top-up: adds what a live demo needs on top of an environment that already has the base
 * demo seed (or real review data), without removing or resetting anything.
 *
 * - People: a demo collector, Northbank Gallery's owner and buyer agent, a rival bidder, one Bid
 *   staff sign-in per role and the LAX Admin staff sign-ins. Found by email; created only when
 *   missing.
 * - Bid: a live online sale, a saleroom sale, an upcoming sale and two finished sales, with lots,
 *   bids, registrations, watched lots, purchases (due, overdue and paid), Northbank's
 *   consignments in every stage and its payouts (due and paid).
 *
 * Idempotent: every row has a fixed id (or a natural key) and is inserted with
 * `on conflict do nothing`. Sales and lots also refresh their dates, so running it again moves
 * the live sale back to "live". It never deletes or truncates.
 */
import { hashPassword } from "@better-auth/utils/password";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgDatabase } from "drizzle-orm/pg-core";
import * as schema from "../../schema/index.js";
import { insertSeedInvoices, penceToPounds, priceHammer } from "../shared/seed-invoice.js";
import { recordSeededPaymentsCaptured } from "../shared/seed-payment-captured.js";
import { SEED_BUYER_PREMIUM_TERMS } from "../shared/terms.js";
import { DEMO_ARTIST_LIST } from "./demo-artists.js";
import {
  ART,
  type DemoActors,
  type DemoCatalogue,
  SELLER_COMMISSION_RATE,
  buildDemoCatalogue,
} from "./demo-topup-catalogue.js";
import {
  BASE_EMAILS,
  BASE_ENTITY_SLUGS,
  DEMO_IDS,
  DEMO_PEOPLE,
  type DemoPerson,
} from "./demo-topup-ids.js";

/** A database or a transaction on it. */
export type Db = PgDatabase<NodePgQueryResultHKT, typeof schema>;

const DAY = 86_400_000;
/** The seed's own lot photographs, as a Postgres array: a lot showing only these has not been edited. */
const seedPhotographs = sql`ARRAY[${sql.join(
  ART.map((url) => sql`${url}`),
  sql`, `,
)}]::text[]`;
const money = (pounds: number) => pounds.toFixed(2);

/**
 * What the buyer pays for a hammer price, and LAX's commission on it. A payout's header and line
 * use the same two figures as the payment, so a payout's totals equal its lines added up. The
 * amount paid is the invoice's total, worked out by the application's calculator.
 */
const paidFor = (hammer: number) => priceHammer(hammer).totalPence / 100;
const commissionOn = (hammer: number) => paidFor(hammer) * SELLER_COMMISSION_RATE;

export type DemoTopUpResult = {
  created: string[];
  existing: string[];
  catalogue: { sales: number; lots: number; bids: number; payments: number; submissions: number };
};

/**
 * `password` is what the people it creates sign in with; the CLI picks it with the seed target
 * guard (the local password on a local database only).
 */
export async function runDemoTopUp(
  db: Db,
  now: number,
  /** From `seedAccountPassword`; there is no default, so no caller gets the local password by accident. */
  password: string,
): Promise<DemoTopUpResult> {
  const people = await ensurePeople(db, now, password);
  const base = await loadBase(db);
  const actors: DemoActors = {
    collectorUserId: people.ids.collector,
    collectorEntityId: personalEntityOf(DEMO_PEOPLE.collector),
    rivalUserId: people.ids.rivalBidder,
    rivalEntityId: personalEntityOf(DEMO_PEOPLE.rivalBidder),
    northbankBuyerUserId: people.ids.northbankBuyer,
    northbankId: base.northbankId,
    consignorUserId: base.userIds.consignor,
    laxStockId: base.laxStockId,
  };
  await ensureNorthbankTeam(db, now, base, people.ids);

  const catalogue = buildDemoCatalogue(now, actors);
  await writeCatalogue(db, catalogue, base);

  return {
    created: people.created,
    existing: people.existing,
    catalogue: {
      sales: catalogue.sales.length,
      lots: catalogue.lots.length,
      bids: catalogue.bids.length,
      payments: catalogue.payments.length,
      submissions: catalogue.submissions.length,
    },
  };
}

export function personalEntityOf(person: DemoPerson): string {
  if (!person.personalEntityId) throw new Error(`[demo-topup] ${person.email} has no account`);
  return person.personalEntityId;
}

// ─── People ────────────────────────────────────────────────────────────────────

export type PeopleIds = Record<keyof typeof DEMO_PEOPLE, string>;

export async function ensurePeople(db: Db, now: number, password: string) {
  const passwordHash = await hashPassword(password);
  const ids = {} as PeopleIds;
  const created: string[] = [];
  const existing: string[] = [];
  for (const [key, person] of Object.entries(DEMO_PEOPLE) as [keyof PeopleIds, DemoPerson][]) {
    const result = await ensurePerson(db, person, passwordHash, now);
    ids[key] = result.id;
    (result.created ? created : existing).push(person.email);
  }
  return { ids, created, existing };
}

/** Finds the person by email, or creates them (with their staff role) when they are missing. */
export async function ensurePerson(
  db: Db,
  person: DemoPerson,
  passwordHash: string,
  now: number,
): Promise<{ id: string; created: boolean }> {
  const [found] = await db
    .select({ id: schema.user.id })
    .from(schema.user)
    .where(sql`lower(${schema.user.email}) = ${person.email}`)
    .limit(1);
  const created = !found;
  if (created) await createPerson(db, person, passwordHash, now);
  const id = found?.id ?? person.userId;
  if (person.bidStaffRole) {
    await db
      .insert(schema.staffRoleAssignment)
      .values({
        userId: id,
        role: person.bidStaffRole,
        startsAt: new Date(now - 60 * DAY),
        reason: "demo seed",
      })
      .onConflictDoNothing();
  }
  return { id, created };
}

async function createPerson(db: Db, person: DemoPerson, passwordHash: string, now: number) {
  const name = `${person.firstName} ${person.lastName}`;
  const joined = new Date(now - 90 * DAY);
  const isClient = person.personalEntityId !== null;
  await db.transaction(async (tx) => {
    await tx.insert(schema.user).values({
      id: person.userId,
      name,
      email: person.email,
      emailVerified: true,
      createdAt: joined,
      updatedAt: joined,
    });
    await tx.insert(schema.account).values({
      id: randomUUID(),
      accountId: person.userId,
      providerId: "credential",
      userId: person.userId,
      password: passwordHash,
      createdAt: joined,
      updatedAt: joined,
    });
    await tx.insert(schema.bidUserProfile).values({
      userId: person.userId,
      role: person.bidStaffRole ? "staff" : "client",
      staffRole: person.bidStaffRole,
      kycStatus: isClient ? "approved" : "unverified",
      kycVerifiedAt: isClient ? new Date(now - 80 * DAY) : null,
      signupPersona: isClient ? "individual" : null,
      firstName: person.firstName,
      lastName: person.lastName,
      termsAcceptedAt: joined,
      termsVersion: "demo",
      categoryInterestsOnboardingCompletedAt: joined,
      hasSeenActingContextTooltip: true,
      createdAt: joined,
      updatedAt: joined,
    });
    await tx
      .insert(schema.bidIdentityDirectory)
      .values({
        subjectId: person.userId,
        email: person.email,
        name,
        emailVerified: true,
        identityCreatedAt: joined,
        lastEventId: 0,
      })
      .onConflictDoNothing();
    if (person.personalEntityId) {
      await tx.insert(schema.legalEntity).values({
        id: person.personalEntityId,
        displayName: name,
        legalName: name,
        slug: `${person.firstName}-${person.lastName}-demo`.toLowerCase(),
        kind: "individual",
        subkind: "private_collector",
        createdByUserId: person.userId,
        status: "approved",
        statusChangedAt: joined,
        createdAt: joined,
        updatedAt: joined,
      });
      await tx.insert(schema.legalEntityMember).values({
        legalEntityId: person.personalEntityId,
        userId: person.userId,
        role: "owner",
        isPrimaryAdmin: true,
        acceptedAt: joined,
        createdAt: joined,
      });
      await tx
        .update(schema.bidUserProfile)
        .set({ lastActingLegalEntityId: person.personalEntityId })
        .where(eq(schema.bidUserProfile.userId, person.userId));
    }
  });
}

// ─── What the top-up builds on ─────────────────────────────────────────────────

export type Base = {
  northbankId: string;
  laxStockId: string;
  venueId: string | null;
  categoryIdBySlug: Map<string, string>;
  userIds: Record<keyof typeof BASE_EMAILS, string>;
};

export async function loadBase(db: Db): Promise<Base> {
  const entities = await db
    .select({ id: schema.legalEntity.id, slug: schema.legalEntity.slug })
    .from(schema.legalEntity)
    .where(inArray(schema.legalEntity.slug, Object.values(BASE_ENTITY_SLUGS)));
  const entityId = (slug: string) => {
    const row = entities.find((e) => e.slug === slug);
    if (!row) throw new Error(`[demo-topup] needs the base demo seed: no account "${slug}"`);
    return row.id;
  };

  const users = await db
    .select({ id: schema.user.id, email: schema.user.email })
    .from(schema.user)
    .where(inArray(sql`lower(${schema.user.email})`, Object.values(BASE_EMAILS)));
  const userIds = {} as Base["userIds"];
  for (const [key, email] of Object.entries(BASE_EMAILS) as [keyof Base["userIds"], string][]) {
    const row = users.find((u) => u.email.toLowerCase() === email);
    if (!row) throw new Error(`[demo-topup] needs the base demo seed: no user ${email}`);
    userIds[key] = row.id;
  }

  const [venue] = await db
    .select({ id: schema.venue.id })
    .from(schema.venue)
    .where(eq(schema.venue.status, "active"))
    .limit(1);
  const categories = await db
    .select({ id: schema.category.id, slug: schema.category.slug })
    .from(schema.category);

  return {
    northbankId: entityId(BASE_ENTITY_SLUGS.northbank),
    laxStockId: entityId(BASE_ENTITY_SLUGS.laxStock),
    venueId: venue?.id ?? null,
    categoryIdBySlug: new Map(categories.map((c) => [c.slug, c.id])),
    userIds,
  };
}

// ─── Northbank Gallery's team ──────────────────────────────────────────────────

export async function ensureNorthbankTeam(db: Db, now: number, base: Base, ids: PeopleIds) {
  const members: [string, "owner" | "buyer_agent", number][] = [
    [ids.northbankOwner, "owner", 1],
    [ids.northbankBuyer, "buyer_agent", 2],
  ];
  for (const [userId, role, n] of members) {
    const [active] = await db
      .select({ id: schema.legalEntityMember.id })
      .from(schema.legalEntityMember)
      .where(
        and(
          eq(schema.legalEntityMember.legalEntityId, base.northbankId),
          eq(schema.legalEntityMember.userId, userId),
          isNull(schema.legalEntityMember.removedAt),
        ),
      )
      .limit(1);
    if (active) continue;
    await db
      .insert(schema.legalEntityMember)
      .values({
        id: DEMO_IDS.member(n),
        legalEntityId: base.northbankId,
        userId,
        role,
        invitedByUserId: base.userIds.galleryAdmin,
        invitedAt: new Date(now - (70 - n) * DAY),
        acceptedAt: new Date(now - (69 - n) * DAY),
        createdAt: new Date(now - (70 - n) * DAY),
      })
      .onConflictDoNothing();
  }

  await db
    .insert(schema.buyerAgentAuthorisation)
    .values({
      id: DEMO_IDS.authorisation(1),
      legalEntityId: base.northbankId,
      userId: ids.northbankBuyer,
      saleId: null,
      bidLimit: money(10_000),
      validFrom: new Date(now - 60 * DAY),
      validUntil: null,
      status: "active",
      createdByUserId: ids.northbankOwner,
    })
    .onConflictDoNothing();

  // Northbank's members open their workspace on Northbank rather than another account.
  await db
    .update(schema.bidUserProfile)
    .set({ lastActingLegalEntityId: base.northbankId, hasSeenActingContextTooltip: true })
    .where(
      inArray(schema.bidUserProfile.userId, [
        ids.northbankOwner,
        ids.northbankBuyer,
        base.userIds.galleryAdmin,
        base.userIds.galleryFinance,
        base.userIds.consignor,
        base.userIds.viewer,
      ]),
    );
}

// ─── Sales, lots and what follows from them ────────────────────────────────────

/** Registers the demo artists the lots point at. An artist already there is left as it is. */
async function writeArtists(db: Db, wanted: Set<string | null>) {
  const rows = DEMO_ARTIST_LIST.filter((a) => wanted.has(a.id)).map((a) => ({
    id: a.id,
    slug: a.slug,
    displayName: a.displayName,
    kind: a.kind,
    nationality: a.nationality,
    countryCode: a.countryCode,
    birthYear: a.birthYear ?? null,
    deathYear: a.deathYear ?? null,
    foundedYear: a.foundedYear ?? null,
    verified: true,
    status: "approved" as const,
  }));
  if (rows.length > 0) await db.insert(schema.artistProfile).values(rows).onConflictDoNothing();
}

/**
 * A room session only runs while its sale is active. When a re-seed sets a sale back to anything
 * else, the session left over from an earlier run is ended the way closing the room ends it, so
 * the sale does not keep showing a live room. Nothing is deleted; an ended session is untouched.
 */
async function endOpenRoomSessions(db: Db, saleId: string) {
  await db
    .update(schema.saleroomSession)
    .set({ status: "ended", endedAt: new Date(), currentLotId: null, updatedAt: new Date() })
    .where(
      and(
        eq(schema.saleroomSession.saleId, saleId),
        inArray(schema.saleroomSession.status, ["pending", "live", "paused"]),
      ),
    );
}

export async function writeCatalogue(db: Db, catalogue: DemoCatalogue, base: Base) {
  const category = (slug: string) => base.categoryIdBySlug.get(slug) ?? null;

  for (const sale of catalogue.sales) {
    const dates = {
      status: sale.status,
      startTime: sale.startTime,
      endTime: sale.endTime,
      previewStartTime: sale.previewStartTime,
      updatedAt: new Date(),
    };
    await db
      .insert(schema.sale)
      .values({
        id: sale.id,
        title: sale.title,
        description: sale.description,
        coverImages: [sale.coverImage],
        deliveryMode: sale.deliveryMode,
        allowOnlineBidsBeforeGoLive: sale.deliveryMode === "hybrid",
        buyerPremiumRate: "0.1500",
        buyerPremiumTiers: standardBuyerPremiumBands(),
        terms: `${SEED_BUYER_PREMIUM_TERMS} Payment is due within 7 days.`,
        createdByLegalEntityId: base.laxStockId,
        ...(sale.streamUrl ? { streamUrl: sale.streamUrl } : {}),
        venueId: sale.atVenue ? base.venueId : null,
        ...(sale.atVenue
          ? {
              locationName: "LAX Mayfair Saleroom",
              locationCity: "London",
              locationCountry: "GB",
            }
          : {}),
        ...dates,
      })
      .onConflictDoUpdate({ target: schema.sale.id, set: dates });
    if (sale.status !== "active") await endOpenRoomSessions(db, sale.id);
    const categoryId = category(sale.categorySlug);
    if (categoryId) {
      const linked = await db
        .select({ one: sql<number>`1` })
        .from(schema.saleCategories)
        .where(eq(schema.saleCategories.saleId, sale.id))
        .limit(1);
      if (linked.length === 0) {
        await db.insert(schema.saleCategories).values({ saleId: sale.id, categoryId });
      }
    }
  }

  await writeArtists(db, new Set(catalogue.lots.map((l) => l.artistId)));

  for (const lot of catalogue.lots) {
    const dates = { status: lot.status, startTime: lot.startTime, endTime: lot.endTime };
    await db
      .insert(schema.lot)
      .values({
        id: lot.id,
        saleId: lot.saleId,
        lotNumber: lot.lotNumber,
        title: lot.title,
        description: lot.description,
        medium: lot.medium,
        dimensions: lot.dimensions,
        images: [lot.image],
        auctionType: "english",
        startingPrice: money(lot.startingPrice),
        reservePrice: money(lot.reservePrice),
        currentPrice: money(lot.currentPrice),
        minBidIncrement: money(lot.minBidIncrement),
        sellerLegalEntityId: lot.sellerEntityId,
        artistId: lot.artistId,
        winnerId: lot.winnerUserId,
        buyerLegalEntityId: lot.buyerEntityId,
        marketingDetails: {
          estimate: { low: money(lot.estimateLow), high: money(lot.estimateHigh), currency: "GBP" },
          imageAlts: [lot.title],
        },
        ...dates,
      })
      .onConflictDoUpdate({
        target: schema.lot.id,
        // Fills a missing artist on a lot from an earlier run; one set since is left alone. A
        // photograph from the seed's own set is corrected to the seed's choice; one staff
        // replaced is kept.
        set: {
          ...dates,
          images: sql`case when ${schema.lot.images} <@ ${seedPhotographs} then excluded.images else ${schema.lot.images} end`,
          artistId: sql`coalesce(${schema.lot.artistId}, excluded.artist_id)`,
        },
      });
    const categoryId = category(lot.categorySlug);
    if (categoryId) {
      const linked = await db
        .select({ one: sql<number>`1` })
        .from(schema.lotCategories)
        .where(eq(schema.lotCategories.lotId, lot.id))
        .limit(1);
      if (linked.length === 0) {
        await db.insert(schema.lotCategories).values({ lotId: lot.id, categoryId });
      }
    }
  }

  if (catalogue.bids.length > 0) {
    await db
      .insert(schema.bid)
      .values(
        catalogue.bids.map((bid) => ({
          id: bid.id,
          lotId: bid.lotId,
          bidderId: bid.bidderUserId,
          subjectId: bid.bidderUserId,
          buyerLegalEntityId: bid.buyerEntityId,
          amount: money(bid.amount),
          isWinning: bid.isWinning,
          isAutoBid: false,
          placedVia: "web",
          createdAt: bid.createdAt,
        })),
      )
      .onConflictDoNothing();
  }

  if (catalogue.registrations.length > 0) {
    await db
      .insert(schema.saleRegistration)
      .values(
        catalogue.registrations.map((r) => ({
          id: r.id,
          saleId: r.saleId,
          userId: r.userId,
          buyerLegalEntityId: r.buyerEntityId,
          status: "approved" as const,
          requestedAt: r.requestedAt,
          decidedAt: r.requestedAt,
          decidedByUserId: base.userIds.admin,
        })),
      )
      .onConflictDoNothing();
  }

  if (catalogue.watches.length > 0) {
    await db
      .insert(schema.watchlist)
      .values(
        catalogue.watches.map((w) => ({
          id: w.id,
          userId: w.userId,
          lotId: w.lotId,
          createdAt: w.createdAt,
        })),
      )
      .onConflictDoNothing();
  }

  if (catalogue.payments.length > 0) {
    // Each payment is settled against a stored invoice with its lines; the invoices go first.
    await insertSeedInvoices(
      db,
      catalogue.payments.map((p) => ({
        lotId: p.lotId,
        buyerLegalEntityId: p.buyerEntityId,
        sellerLegalEntityId: p.sellerEntityId,
        invoice: p.invoice,
      })),
    );
    if (catalogue.paymentGroups.length > 0) {
      await db
        .insert(schema.paymentGroup)
        .values(
          catalogue.paymentGroups.map((g) => ({
            id: g.id,
            buyerLegalEntityId: g.buyerEntityId,
            createdByUserId: g.createdByUserId,
            status: "processing",
            totalAmount: penceToPounds(g.totalPence),
            checkoutRail: "gb_bank_transfer",
            createdAt: g.createdAt,
            updatedAt: g.createdAt,
          })),
        )
        .onConflictDoNothing();
    }
    await db
      .insert(schema.payment)
      .values(
        catalogue.payments.map((p) => ({
          id: p.id,
          lotId: p.lotId,
          buyerId: p.buyerUserId,
          buyerLegalEntityId: p.buyerEntityId,
          sellerLegalEntityId: p.sellerEntityId,
          amount: penceToPounds(p.invoice.totalPence),
          platformFee: money(commissionOn(p.hammer)),
          stripePaymentIntentId: p.status === "captured" ? `pi_demo_${p.id.slice(-6)}` : null,
          status: p.status,
          paymentGroupId: p.paymentGroupId,
          invoiceId: p.invoice.id,
          createdAt: p.createdAt,
        })),
      )
      .onConflictDoNothing();
    // A captured payment has its capture event, which its payout's hold counts from.
    await recordSeededPaymentsCaptured(
      db,
      catalogue.payments
        .filter((p) => p.status === "captured")
        .map((p) => ({
          id: p.id,
          lotId: p.lotId,
          buyerId: p.buyerUserId,
          amount: penceToPounds(p.invoice.totalPence),
          sellerLegalEntityId: p.sellerEntityId,
          stripePaymentIntentId: `pi_demo_${p.id.slice(-6)}`,
          capturedAt: p.createdAt,
        })),
    );
  }

  if (catalogue.fulfilments.length > 0) {
    await db
      .insert(schema.lotFulfilment)
      .values(
        catalogue.fulfilments.map((f) => ({
          id: f.id,
          lotId: f.lotId,
          paymentId: f.paymentId,
          status: f.status,
          fulfilmentMethod: "shipping" as const,
          shippingCarrier: "LAX Fine Art Logistics",
          trackingNumber: `LAX${f.id.slice(-6)}`,
          releaseApprovedByUserId: base.userIds.admin,
          releaseApprovedAt: f.updatedAt,
          createdAt: f.updatedAt,
          updatedAt: f.updatedAt,
        })),
      )
      .onConflictDoNothing();
  }

  for (const payout of catalogue.payouts) {
    if (payout.status === "scheduled") {
      // A seller has one open payout: when an earlier step of the seed already opened theirs, the
      // due payout is that one and nothing more is added.
      const open = await db
        .select({ id: schema.payout.id })
        .from(schema.payout)
        .where(
          and(
            eq(schema.payout.legalEntityId, payout.legalEntityId),
            eq(schema.payout.status, "scheduled"),
          ),
        )
        .limit(1);
      if (open[0] && open[0].id !== payout.id) continue;
    }
    const settled = paidFor(payout.hammer);
    const fee = commissionOn(payout.hammer);
    await db
      .insert(schema.payout)
      .values({
        id: payout.id,
        legalEntityId: payout.legalEntityId,
        periodStart: payout.periodStart,
        periodEnd: payout.periodEnd,
        grossAmount: money(settled),
        platformFee: money(fee),
        stripeFee: money(0),
        netAmount: money(settled - fee),
        status: payout.status,
        stripeTransferId: payout.status === "paid" ? `tr_demo_${payout.id.slice(-6)}` : null,
        processedAt: payout.processedAt,
        createdAt: payout.periodEnd,
      })
      .onConflictDoNothing();
    await db
      .insert(schema.payoutLine)
      .values({
        id: payout.lineId,
        payoutId: payout.id,
        paymentId: payout.paymentId,
        amount: money(settled),
        kind: "sale",
        createdAt: payout.periodEnd,
      })
      .onConflictDoNothing();
  }

  if (catalogue.submissions.length > 0) {
    await db
      .insert(schema.itemSubmission)
      .values(
        catalogue.submissions.map((s) => ({
          id: s.id,
          legalEntityId: s.legalEntityId,
          submittedByUserId: s.submittedByUserId,
          title: s.title,
          description: s.description,
          medium: s.medium || null,
          dimensions: s.dimensions || null,
          yearOfWork: s.yearOfWork || null,
          images: [s.image],
          isSigned: true,
          askingPrice: money(s.askingPrice),
          status: s.status,
          convertedLotId: s.convertedLotId,
          changesRequestedNote: s.changesRequestedNote,
          changesRequestedAt: s.changesRequestedNote ? s.updatedAt : null,
          reviewedBy: s.status === "draft" || s.status === "submitted" ? null : base.userIds.admin,
          reviewedAt: s.status === "draft" || s.status === "submitted" ? null : s.updatedAt,
          createdAt: s.createdAt,
          updatedAt: s.updatedAt,
        })),
      )
      .onConflictDoNothing();
  }
  const paintings = category("paintings");
  if (paintings) {
    for (const s of catalogue.submissions) {
      const linked = await db
        .select({ one: sql<number>`1` })
        .from(schema.submissionCategories)
        .where(eq(schema.submissionCategories.submissionId, s.id))
        .limit(1);
      if (linked.length === 0) {
        await db
          .insert(schema.submissionCategories)
          .values({ submissionId: s.id, categoryId: paintings });
      }
    }
  }
}
