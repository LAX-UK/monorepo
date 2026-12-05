import { type Database, lotNotDeleted } from "@auction/db";
import {
  absenteeBid,
  bid,
  bidInvoice,
  bidUserProfile,
  lot,
  payment,
  sale,
  saleRegistration,
  telephoneBidBooking,
} from "@auction/db/schema";
import { and, desc, eq, inArray, max, ne, sql } from "drizzle-orm";
import type {
  ILotViewerFactsReader,
  LotViewerFactsQuery,
  LotViewerRawFacts,
} from "../interfaces/lot-viewer-facts.reader.js";

type TelephoneState = LotViewerRawFacts["telephone"];
type TelephoneLine = { state: TelephoneState; bookingId: string | null };

/** A line the clerk has confirmed (or is already calling on) is booked; until then it is a request. */
function telephoneStateOf(
  status: "requested" | "confirmed" | "in_progress" | "completed" | "cancelled",
): TelephoneState {
  if (status === "cancelled") return "none";
  return status === "requested" ? "requested" : "booked";
}

const TELEPHONE_RANK: Readonly<Record<TelephoneState, number>> = {
  none: 0,
  requested: 1,
  booked: 2,
};

/** Booked outranks requested when an account holds both. */
function strongerTelephone(a: TelephoneLine, b: TelephoneLine): TelephoneLine {
  return TELEPHONE_RANK[b.state] > TELEPHONE_RANK[a.state] ? b : a;
}

const money = (value: string | null | undefined): string | null => (value == null ? null : value);

function greater(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return Number.parseFloat(a) >= Number.parseFloat(b) ? a : b;
}

/**
 * One account's standing on a set of lots, in one query per fact (lots, the account's bids,
 * its scheduled absentee bids, its registrations, its invoices), never one per lot.
 */
export class DrizzleLotViewerFactsReader implements ILotViewerFactsReader {
  constructor(private readonly db: Database) {}

  async load(query: LotViewerFactsQuery): Promise<LotViewerRawFacts[]> {
    const lotIds = [...new Set(query.lotIds)];
    if (lotIds.length === 0) return [];
    const { userId, legalEntityId } = query;
    const inRoom = query.includeInRoom === true;

    const lots = await this.db
      .select({
        id: lot.id,
        saleId: lot.saleId,
        saleDeliveryMode: sale.deliveryMode,
        status: lot.status,
        auctionType: lot.auctionType,
        currentPrice: lot.currentPrice,
        startingPrice: lot.startingPrice,
        minBidIncrement: lot.minBidIncrement,
        winnerId: lot.winnerId,
        buyerLegalEntityId: lot.buyerLegalEntityId,
      })
      .from(lot)
      .leftJoin(sale, eq(sale.id, lot.saleId))
      .where(and(inArray(lot.id, lotIds), lotNotDeleted()));
    if (lots.length === 0) return [];
    const foundIds = lots.map((row) => row.id);
    const saleIds = [...new Set(lots.flatMap((row) => (row.saleId ? [row.saleId] : [])))];

    const [bids, absentees, registrations, payments, bookings, profile, ownAbsentees] =
      await Promise.all([
        this.db
          .select({
            lotId: bid.lotId,
            highest: max(bid.amount),
            ceiling: max(bid.maxAutoBidAmount),
            leading: sql<boolean>`bool_or(${bid.isWinning})`,
          })
          .from(bid)
          .where(and(inArray(bid.lotId, foundIds), eq(bid.buyerLegalEntityId, legalEntityId)))
          .groupBy(bid.lotId),
        this.db
          .select({ lotId: absenteeBid.lotId, ceiling: max(absenteeBid.maxAmount) })
          .from(absenteeBid)
          .where(
            and(
              inArray(absenteeBid.lotId, foundIds),
              eq(absenteeBid.buyerLegalEntityId, legalEntityId),
              eq(absenteeBid.status, "scheduled"),
            ),
          )
          .groupBy(absenteeBid.lotId),
        saleIds.length === 0
          ? Promise.resolve(
              [] as {
                saleId: string;
                status: LotViewerRawFacts["registration"];
                origin: LotViewerRawFacts["registrationOrigin"];
                paddleNumber: number | null;
              }[],
            )
          : this.db
              .select({
                saleId: saleRegistration.saleId,
                status: saleRegistration.status,
                origin: saleRegistration.origin,
                paddleNumber: saleRegistration.paddleNumber,
              })
              .from(saleRegistration)
              .where(
                and(
                  inArray(saleRegistration.saleId, saleIds),
                  eq(saleRegistration.userId, userId),
                  eq(saleRegistration.buyerLegalEntityId, legalEntityId),
                ),
              ),
        this.db
          .select({
            id: payment.id,
            lotId: payment.lotId,
            status: payment.status,
            raisedAt: payment.createdAt,
            dueAt: bidInvoice.dueAt,
          })
          .from(payment)
          .leftJoin(bidInvoice, eq(bidInvoice.id, payment.invoiceId))
          .where(
            and(inArray(payment.lotId, foundIds), eq(payment.buyerLegalEntityId, legalEntityId)),
          )
          .orderBy(desc(payment.createdAt)),
        // Only the viewer's own lines: the person and the account they are acting for.
        saleIds.length === 0 || !inRoom
          ? Promise.resolve(
              [] as {
                id: string;
                saleId: string;
                lotIds: string[];
                status: "requested" | "confirmed" | "in_progress" | "completed" | "cancelled";
              }[],
            )
          : this.db
              .select({
                id: telephoneBidBooking.id,
                saleId: telephoneBidBooking.saleId,
                lotIds: telephoneBidBooking.lotIds,
                status: telephoneBidBooking.status,
              })
              .from(telephoneBidBooking)
              .where(
                and(
                  inArray(telephoneBidBooking.saleId, saleIds),
                  eq(telephoneBidBooking.userId, userId),
                  eq(telephoneBidBooking.buyerLegalEntityId, legalEntityId),
                  ne(telephoneBidBooking.status, "cancelled"),
                ),
              ),
        inRoom
          ? this.db
              .select({ kycStatus: bidUserProfile.kycStatus })
              .from(bidUserProfile)
              .where(eq(bidUserProfile.userId, userId))
              .limit(1)
          : Promise.resolve([] as { kycStatus: string | null }[]),
        // The person's own maximum: a colleague on the same account does not see it as theirs.
        inRoom
          ? this.db
              .select({ lotId: absenteeBid.lotId, ceiling: max(absenteeBid.maxAmount) })
              .from(absenteeBid)
              .where(
                and(
                  inArray(absenteeBid.lotId, foundIds),
                  eq(absenteeBid.userId, userId),
                  eq(absenteeBid.buyerLegalEntityId, legalEntityId),
                  eq(absenteeBid.status, "scheduled"),
                ),
              )
              .groupBy(absenteeBid.lotId)
          : Promise.resolve([] as { lotId: string; ceiling: string | null }[]),
      ]);

    const bidByLot = new Map(bids.map((row) => [row.lotId, row]));
    const absenteeByLot = new Map(absentees.map((row) => [row.lotId, row.ceiling]));
    const ownAbsenteeByLot = new Map(ownAbsentees.map((row) => [row.lotId, row.ceiling]));
    const registrationBySale = new Map(registrations.map((row) => [row.saleId, row]));
    const identityVerified = profile[0]?.kycStatus === "approved";
    // A booking with no lots is for the whole sale.
    const telephoneFor = (lotId: string, saleId: string | null): TelephoneLine => {
      let line: TelephoneLine = { state: "none", bookingId: null };
      for (const row of bookings) {
        if (row.saleId !== saleId) continue;
        if (row.lotIds.length > 0 && !row.lotIds.includes(lotId)) continue;
        line = strongerTelephone(line, { state: telephoneStateOf(row.status), bookingId: row.id });
      }
      return line;
    };
    const paymentByLot = new Map<string, LotViewerRawFacts["payment"]>();
    for (const row of payments) {
      if (!paymentByLot.has(row.lotId)) {
        paymentByLot.set(row.lotId, {
          id: row.id,
          status: row.status,
          raisedAt: row.raisedAt,
          dueAt: row.dueAt,
        });
      }
    }

    return lots.map((row) => {
      const mine = bidByLot.get(row.id);
      const phone = telephoneFor(row.id, row.saleId);
      const registrationOf = row.saleId ? registrationBySale.get(row.saleId) : undefined;
      const wonByAccount =
        row.status === "ended" &&
        (row.buyerLegalEntityId === legalEntityId ||
          (row.buyerLegalEntityId === null && row.winnerId === userId));
      return {
        lotId: row.id,
        saleId: row.saleId,
        saleDeliveryMode: row.saleDeliveryMode,
        lotStatus: row.status,
        auctionType: row.auctionType,
        currentPrice: row.currentPrice,
        startingPrice: row.startingPrice,
        minBidIncrement: row.minBidIncrement,
        registration: registrationOf?.status ?? null,
        registrationOrigin: registrationOf?.origin ?? null,
        paddleNumber: registrationOf?.paddleNumber ?? null,
        identityVerified,
        absenteeMax: money(ownAbsenteeByLot.get(row.id)),
        telephone: phone.state,
        telephoneBookingId: phone.bookingId,
        leading: Boolean(mine?.leading) && row.status !== "ended",
        won: wonByAccount,
        hasBid: mine !== undefined,
        highestBid: money(mine?.highest),
        maxBid: greater(money(mine?.ceiling), money(absenteeByLot.get(row.id))),
        payment: wonByAccount ? (paymentByLot.get(row.id) ?? null) : null,
      };
    });
  }
}
