import type { Database } from "@auction/db";
import {
  shopArtist,
  shopArtwork,
  shopDocument,
  shopEdition,
  shopOriginalSale,
  shopPayoutLedger,
} from "@auction/db/schema";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import {
  assertOriginalSaleCanAssign,
  assertOriginalSaleCanIssueInvoice,
  assertOriginalSaleCanMarkPaid,
  computePayoutDueAt,
} from "@auction/shop-domain";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { withAdminIdempotency } from "../../application/admin/with-admin-idempotency.js";
import type {
  InvoiceGateway,
  OriginalSalePaymentGateway,
} from "../../application/ports/invoice.gateway.js";
import {
  type OriginalOfferRegister,
  noOriginalOfferRegister,
} from "../../application/ports/original-offer-register.js";
import type {
  CompleteOriginalSalePaidCommand,
  OriginalSaleWriter,
} from "../../application/ports/original-sale.writer.js";
import type { ShopUnitOfWorkFactory } from "../../application/ports/shop-unit-of-work.js";
import { ShopApiError, notFound } from "../../errors/shop-api-error.js";
import { readShopBooksMode } from "../drizzle-order-invoice-books.reader.js";
import {
  createDrizzleShopUnitOfWork,
  shopPhaseDbSession,
} from "../drizzle-shop-transaction-effects.js";
import { transferHeldPrintsToCollector } from "../edition-runs/collector-transfer.js";
import {
  type ShopDomainEventPublisherMode,
  createShopDomainEventPublisher,
} from "../shop-domain-event-publisher.js";
import {
  type UnappliedMoneyLookup,
  recordUnappliedShopPayment,
} from "../shop-unapplied-payment.js";

async function assignOriginalSaleInTransaction(
  tx: Database,
  input: {
    originalSaleId: string;
    domainEventMode: ShopDomainEventPublisherMode;
    offers: OriginalOfferRegister;
  },
): Promise<void> {
  const [sale] = await tx
    .select({
      id: shopOriginalSale.id,
      status: shopOriginalSale.status,
      artworkId: shopOriginalSale.artworkId,
      buyerPartyId: shopOriginalSale.buyerPartyId,
      salePricePence: shopOriginalSale.salePricePence,
    })
    .from(shopOriginalSale)
    .where(eq(shopOriginalSale.id, input.originalSaleId))
    .limit(1);
  if (!sale) {
    throw notFound("Original sale");
  }
  assertOriginalSaleCanAssign(sale.status);

  // Lock the original and the runs made from it before anything reads their prints: the same
  // shop_artwork row lock Add prints takes on a run and Create prints takes on the original before
  // they create prints, in id order like every multi-artwork lock. A batch added at the same moment
  // then either commits first (and its held prints are read below, in a later statement) or waits
  // and finds this sale assigned (and gives the collector their prints directly).
  await tx
    .select({ id: shopArtwork.id })
    .from(shopArtwork)
    .where(
      or(
        eq(shopArtwork.id, sale.artworkId),
        eq(shopArtwork.sourceOriginalArtworkId, sale.artworkId),
      ),
    )
    .orderBy(asc(shopArtwork.id))
    .for("update");

  const [artwork] = await tx
    .select({
      id: shopArtwork.id,
      artistId: shopArtwork.artistId,
      zohoProductId: shopArtwork.zohoProductId,
      salesChannel: shopArtwork.salesChannel,
      runKind: shopArtwork.runKind,
    })
    .from(shopArtwork)
    .where(eq(shopArtwork.id, sale.artworkId))
    .limit(1);
  if (!artwork) {
    throw notFound("Artwork");
  }

  const [artist] = await tx
    .select({ partyId: shopArtist.partyId })
    .from(shopArtist)
    .where(eq(shopArtist.id, artwork.artistId))
    .limit(1);
  if (!artist?.partyId) {
    throw new ShopApiError(SHOP_API_ERROR_CODES.INTERNAL, "Artist party missing for payout", 500);
  }

  // The buyer's prints sit on the runs made from this original (linked by
  // source_original_artwork_id), or on the original's own row in data from before the Shop and
  // lax.art split. Every buyer print not already given to someone else goes to the buyer.
  const runsOfOriginal = await tx
    .select({ id: shopArtwork.id })
    .from(shopArtwork)
    .where(eq(shopArtwork.sourceOriginalArtworkId, sale.artworkId))
    .orderBy(asc(shopArtwork.id))
    // A new statement, so a run that Create prints committed while this waited for the original
    // is read (and locked) too.
    .for("update");
  const buyerEntitlements = await tx
    .select({ id: shopEdition.id })
    .from(shopEdition)
    .where(
      and(
        inArray(shopEdition.artworkId, [sale.artworkId, ...runsOfOriginal.map((run) => run.id)]),
        eq(shopEdition.allocation, "original_buyer_entitlement"),
        or(isNull(shopEdition.ownerPartyId), eq(shopEdition.ownerPartyId, sale.buyerPartyId)),
      ),
    )
    .orderBy(asc(shopEdition.artworkId), asc(shopEdition.stockRef));

  if (buyerEntitlements.length > 0) {
    await tx
      .update(shopEdition)
      .set({
        ownerPartyId: sale.buyerPartyId,
        listingStatus: "not_authorised",
      })
      .where(
        inArray(
          shopEdition.id,
          buyerEntitlements.map((row) => row.id),
        ),
      );
  }

  // Open editions made from this original: the prints held for the collector while it was
  // unsold become the buyer's now, except those LAX already sold (they stay LAX's).
  await transferHeldPrintsToCollector(tx, {
    originalSaleId: sale.id,
    originalArtworkId: sale.artworkId,
    buyerPartyId: sale.buyerPartyId,
    runArtworkIds: runsOfOriginal.map((run) => run.id),
    domainEventMode: input.domainEventMode,
  });

  await tx
    .update(shopArtwork)
    .set({ saleState: "sold", updatedAt: new Date() })
    .where(eq(shopArtwork.id, sale.artworkId));
  await input.offers.recordSold(tx, artwork, "system");

  const payoutDueAt = computePayoutDueAt(new Date());
  await tx.insert(shopPayoutLedger).values({
    originalSaleId: sale.id,
    ownerPartyId: artist.partyId,
    grossPence: sale.salePricePence,
    deductionsPence: 0,
    netPence: sale.salePricePence,
    payoutDueAt,
    source: "original_sale",
    payeeKind: "artist",
    status: "due",
    blockedReason: null,
  });

  const documentKey = `original-sales/${sale.id}/purchase-invoice-placeholder.pdf`;
  await tx.insert(shopDocument).values({
    partyId: sale.buyerPartyId,
    kind: "purchase_invoice",
    objectKey: documentKey,
    visibility: "client",
  });

  await tx
    .update(shopOriginalSale)
    .set({ status: "assigned", updatedAt: new Date() })
    .where(eq(shopOriginalSale.id, sale.id));
}

export function createDrizzleOriginalSaleWriter(deps: {
  db: Database;
  uow: ShopUnitOfWorkFactory;
  invoiceGateway: InvoiceGateway;
  /** Stripe Payment Links, for an original whose invoice Books issues. */
  payments?: OriginalSalePaymentGateway;
  domainEventMode: ShopDomainEventPublisherMode;
  /** One place at a time for originals; omitted where no register is wired. */
  offers?: OriginalOfferRegister;
}): OriginalSaleWriter {
  const { db, uow, invoiceGateway, domainEventMode } = deps;
  const offers = deps.offers ?? noOriginalOfferRegister;

  return {
    async createReservation(command) {
      return db.transaction(async (tx) => {
        const [row] = await (tx as Database)
          .insert(shopOriginalSale)
          .values({
            artworkId: command.artworkId,
            buyerPartyId: command.buyerPartyId,
            salePricePence: command.salePricePence,
            recordedBySubjectId: command.actorSubjectId,
            status: "reserved",
            ...(command.salesChannel ? { salesChannel: command.salesChannel } : {}),
            ...(command.reservationExpiresAt
              ? { reservationExpiresAt: new Date(command.reservationExpiresAt) }
              : {}),
          })
          .returning({ id: shopOriginalSale.id });
        if (!row) {
          throw new Error("Failed to create original sale reservation");
        }
        const events = createShopDomainEventPublisher(domainEventMode);
        await events.insertInTransaction(tx as Database, {
          aggregateType: "shop_original_sale",
          aggregateId: row.id,
          eventType: "shop.original_sale.reserved",
          producer: "shop-api",
          payload: {
            schemaVersion: 1,
            originalSaleId: row.id,
            artworkId: command.artworkId,
          },
        });
        return { originalSaleId: row.id, status: "reserved" as const };
      });
    },

    async issueInvoice(command) {
      return uow.run(async (tx) =>
        withAdminIdempotency({
          tx,
          commandType: "original_sale.issue_invoice",
          idempotencyKey: command.idempotencyKey,
          actorSubjectId: command.actorSubjectId,
          requestPayload: command,
          run: async () => {
            const session = shopPhaseDbSession(tx);
            const [sale] = await session
              .select({
                id: shopOriginalSale.id,
                status: shopOriginalSale.status,
                salePricePence: shopOriginalSale.salePricePence,
                artworkId: shopOriginalSale.artworkId,
              })
              .from(shopOriginalSale)
              .where(eq(shopOriginalSale.id, command.originalSaleId))
              .limit(1);
            if (!sale) {
              throw notFound("Original sale");
            }
            assertOriginalSaleCanIssueInvoice(sale.status);

            const [artwork] = await session
              .select({ title: shopArtwork.title })
              .from(shopArtwork)
              .where(eq(shopArtwork.id, sale.artworkId))
              .limit(1);

            const description = `Original artwork: ${artwork?.title ?? sale.artworkId}`;
            // Decision F17: once the Shop switch aims at Books live, Books issues the invoice (under
            // a LAX-INV- number, once paid) and Stripe only takes the payment. Never both. In dry
            // run and the test organisation Books emails no one, so the buyer keeps their Stripe
            // Invoice exactly as with Books off: a rehearsal never changes what a buyer receives.
            if ((await readShopBooksMode(session)) === "live") {
              if (!deps.payments) {
                throw new ShopApiError(
                  SHOP_API_ERROR_CODES.INTERNAL,
                  "Stripe payments are not configured for originals invoiced in Books",
                  501,
                );
              }
              const link = await deps.payments.createOriginalSalePaymentLink({
                originalSaleId: sale.id,
                description,
                amountPence: sale.salePricePence,
                currency: "gbp",
              });
              await session
                .update(shopOriginalSale)
                .set({
                  status: "invoiced",
                  invoiceIssuer: "books",
                  stripePaymentLinkId: link.paymentLinkId,
                  // Books' contact and invoice email go to whom staff confirmed, not the account.
                  invoiceRecipientEmail: command.buyerEmail,
                  invoiceRecipientName: command.buyerName?.trim() || null,
                  updatedAt: new Date(),
                })
                .where(eq(shopOriginalSale.id, sale.id));
              return {
                originalSaleId: sale.id,
                status: "invoiced" as const,
                invoiceIssuer: "books" as const,
                stripeInvoiceId: null,
                hostedInvoiceUrl: link.url,
              };
            }

            const invoice = await invoiceGateway.createAndFinalizeOriginalSaleInvoice({
              originalSaleId: sale.id,
              buyerEmail: command.buyerEmail,
              buyerName: command.buyerName,
              description,
              amountPence: sale.salePricePence,
              currency: "gbp",
              metadata: {
                shop_original_sale_id: sale.id,
                shop_domain: "lax_art",
              },
            });

            await session
              .update(shopOriginalSale)
              .set({
                status: "invoiced",
                stripeInvoiceId: invoice.stripeInvoiceId,
                updatedAt: new Date(),
              })
              .where(eq(shopOriginalSale.id, sale.id));

            return {
              originalSaleId: sale.id,
              status: "invoiced" as const,
              invoiceIssuer: "stripe" as const,
              stripeInvoiceId: invoice.stripeInvoiceId,
              hostedInvoiceUrl: invoice.hostedInvoiceUrl,
            };
          },
        }),
      );
    },

    async completePaidAndAssign(command) {
      return db.transaction(async (tx) => {
        const dbTx = tx as Database;
        const [sale] = await dbTx
          .select({
            id: shopOriginalSale.id,
            status: shopOriginalSale.status,
            stripeInvoiceId: shopOriginalSale.stripeInvoiceId,
            invoiceIssuer: shopOriginalSale.invoiceIssuer,
            stripePaymentLinkId: shopOriginalSale.stripePaymentLinkId,
            stripeCheckoutSessionId: shopOriginalSale.stripeCheckoutSessionId,
            salePricePence: shopOriginalSale.salePricePence,
          })
          .from(shopOriginalSale)
          .where(eq(shopOriginalSale.id, command.originalSaleId))
          .for("update")
          .limit(1);
        if (!sale) {
          return { originalSaleId: command.originalSaleId, status: "assigned" as const };
        }
        if (sale.status === "assigned") {
          // A Books sale knows the payment that paid it: only that one is a replay. Any other
          // paid session is a second payment, for finance (the caller records it).
          if (
            sale.invoiceIssuer === "books" &&
            (!("checkoutSessionId" in command) ||
              command.checkoutSessionId !== sale.stripeCheckoutSessionId)
          ) {
            throw new OriginalSaleAlreadyPaidError(sale.id);
          }
          return { originalSaleId: sale.id, status: "assigned" as const };
        }
        assertPaidAsIssued(sale, command);
        assertOriginalSaleCanMarkPaid(sale.status);

        // Setting paid_at gives a Books sale its LAX-INV- number (the database's trigger).
        await dbTx
          .update(shopOriginalSale)
          .set({
            status: "paid",
            paidAt: command.paidAt,
            ...("checkoutSessionId" in command
              ? {
                  stripeCheckoutSessionId: command.checkoutSessionId,
                  stripePaymentIntentId: command.paymentIntentId,
                }
              : {}),
            updatedAt: command.paidAt,
          })
          .where(eq(shopOriginalSale.id, sale.id));
        if (sale.invoiceIssuer === "books") {
          // For the books: references only, in this transaction, so a paid original is never
          // missed and one that rolls back is never booked.
          await createShopDomainEventPublisher(domainEventMode).insertInTransaction(dbTx, {
            aggregateType: "shop_original_sale",
            aggregateId: sale.id,
            eventType: "shop.accounting.original_sale_paid",
            producer: "shop-api",
            payload: {
              schemaVersion: 1,
              originalSaleId: sale.id,
              paidAt: command.paidAt.toISOString(),
            },
          });
        }

        await assignOriginalSaleInTransaction(dbTx, {
          originalSaleId: sale.id,
          domainEventMode,
          offers,
        });

        return { originalSaleId: sale.id, status: "assigned" as const };
      });
    },
  };
}

/**
 * The money guards: Stripe's payment must be the one the sale was issued with. A Stripe Invoice
 * sale is paid by its own invoice; a Books sale only through its own Payment Link, for exactly
 * the stored price in pounds. Anything else is refused (409) and nothing moves.
 */
function assertPaidAsIssued(
  sale: {
    invoiceIssuer: "stripe" | "books";
    stripeInvoiceId: string | null;
    stripePaymentLinkId: string | null;
    salePricePence: number;
  },
  command: CompleteOriginalSalePaidCommand,
): void {
  const refuse = (message: string) => new ShopApiError(SHOP_API_ERROR_CODES.CONFLICT, message, 409);
  if (sale.invoiceIssuer === "stripe") {
    if (!("stripeInvoiceId" in command)) throw refuse("Original sale is invoiced by Stripe");
    if (sale.stripeInvoiceId && sale.stripeInvoiceId !== command.stripeInvoiceId) {
      throw refuse("Invoice id does not match original sale");
    }
    return;
  }
  if (!("paymentLinkId" in command) || command.paymentLinkId !== sale.stripePaymentLinkId) {
    throw refuse("Payment link does not match original sale");
  }
  if (command.currency !== "gbp" || command.amountPence !== sale.salePricePence) {
    throw refuse("Payment amount does not match original sale");
  }
}

/** A Books sale that was already paid by another Checkout Session was paid again. */
export class OriginalSaleAlreadyPaidError extends Error {
  constructor(readonly originalSaleId: string) {
    super("Original sale was already paid by another payment");
    this.name = "OriginalSaleAlreadyPaidError";
  }
}

/**
 * A Stripe Checkout Session from an original's Payment Link was paid (Books issues its invoice).
 * The same session again is a replay. Another paid session for a sale already paid is money
 * nothing can take: it is recorded for finance (unapplied money, with its alert), never applied.
 */
export async function completeOriginalSaleFromPaymentLink(
  db: Database,
  input: {
    originalSaleId: string;
    paymentLinkId: string;
    checkoutSessionId: string;
    paymentIntentId: string | null;
    amountPence: number;
    currency: string;
    paidAt: Date;
    eventId: string;
    domainEventMode: ShopDomainEventPublisherMode;
    offers?: OriginalOfferRegister;
    unappliedMoney?: UnappliedMoneyLookup;
  },
): Promise<"processed" | "ignored" | "unapplied_recorded"> {
  const [sale] = await db
    .select({ id: shopOriginalSale.id })
    .from(shopOriginalSale)
    .where(eq(shopOriginalSale.id, input.originalSaleId))
    .limit(1);
  if (!sale) return "ignored";
  try {
    // Replays and concurrent deliveries are told apart under the sale's row lock.
    await createDrizzleOriginalSaleWriter({
      db,
      uow: createDrizzleShopUnitOfWork(db, input.domainEventMode),
      invoiceGateway: noInvoiceGateway,
      domainEventMode: input.domainEventMode,
      ...(input.offers ? { offers: input.offers } : {}),
    }).completePaidAndAssign({
      originalSaleId: sale.id,
      paymentLinkId: input.paymentLinkId,
      checkoutSessionId: input.checkoutSessionId,
      paymentIntentId: input.paymentIntentId,
      amountPence: input.amountPence,
      currency: input.currency,
      paidAt: input.paidAt,
    });
    return "processed";
  } catch (error) {
    if (!(error instanceof OriginalSaleAlreadyPaidError)) throw error;
    const unappliedMoney = input.unappliedMoney;
    if (!unappliedMoney) throw new Error("unapplied_money_reader_not_configured");
    await db.transaction(async (tx) => {
      await recordUnappliedShopPayment(
        tx as Database,
        createShopDomainEventPublisher(input.domainEventMode),
        unappliedMoney,
        {
          reason: "shop_original_paid_twice",
          order: null,
          originalSaleId: sale.id,
          sessionId: input.checkoutSessionId,
          paymentIntentId: input.paymentIntentId,
          amountPence: input.amountPence,
          eventId: input.eventId,
        },
      );
    });
    return "unapplied_recorded";
  }
}

const noInvoiceGateway: InvoiceGateway = {
  createAndFinalizeOriginalSaleInvoice: async () => {
    throw new Error("unexpected");
  },
};

export async function completeOriginalSaleFromStripeInvoice(
  db: Database,
  input: {
    stripeInvoiceId: string;
    paidAt: Date;
    domainEventMode: ShopDomainEventPublisherMode;
    offers?: OriginalOfferRegister;
  },
): Promise<"processed" | "ignored" | "duplicate"> {
  const [sale] = await db
    .select({ id: shopOriginalSale.id, status: shopOriginalSale.status })
    .from(shopOriginalSale)
    .where(eq(shopOriginalSale.stripeInvoiceId, input.stripeInvoiceId))
    .limit(1);
  if (!sale) {
    return "ignored";
  }
  if (sale.status === "assigned") {
    return "duplicate";
  }

  await createDrizzleOriginalSaleWriter({
    db,
    uow: createDrizzleShopUnitOfWork(db, input.domainEventMode),
    invoiceGateway: noInvoiceGateway,
    domainEventMode: input.domainEventMode,
    ...(input.offers ? { offers: input.offers } : {}),
  }).completePaidAndAssign({
    originalSaleId: sale.id,
    stripeInvoiceId: input.stripeInvoiceId,
    paidAt: input.paidAt,
  });
  return "processed";
}
