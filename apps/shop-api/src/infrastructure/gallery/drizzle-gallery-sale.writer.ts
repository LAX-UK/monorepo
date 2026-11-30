import { randomUUID } from "node:crypto";
import type { Database } from "@auction/db";
import {
  shopArtwork,
  shopGallerySale,
  shopOrder,
  shopOrderLine,
  shopParty,
} from "@auction/db/schema";
import { SHOP_API_ERROR_CODES } from "@auction/shop-contracts";
import {
  GALLERY_WALK_IN_BUYER_NAME,
  type VatPolicy,
  checkGalleryPayment,
  galleryOrderSubject,
  galleryReservationNeedsClient,
  gallerySaleStatus,
} from "@auction/shop-domain";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import type {
  GallerySaleResult,
  GallerySaleWriter,
  PayGallerySaleCommand,
} from "../../application/ports/gallery-sale.writer.js";
import { ShopApiError, notFound } from "../../errors/shop-api-error.js";
import { assertFramingChoice } from "../drizzle-basket.repository.js";
import {
  PaidTransitionRefused,
  markOrderPaidInTransaction,
  releaseReservedEditionsForOrder,
} from "../drizzle-payment-event.processor.js";
import { insertShopAdminAudit } from "../shop-admin-audit.js";
import {
  lockArtworksForReservation,
  reserveEditionsForCheckoutOrder,
} from "../shop-checkout-reservation.js";
import {
  type ShopDomainEventPublisherMode,
  createShopDomainEventPublisher,
} from "../shop-domain-event-publisher.js";
import { findOrCreateBuyerParty } from "../shop-party.js";

/**
 * How long a Reserved gallery print stays reserved on its row. The order awaiting payment holds the
 * print whatever this says (an expired reservation is sellable only once no unpaid order holds it),
 * so it never goes back on sale by itself: staff record the payment or cancel the sale.
 */
const GALLERY_RESERVATION_DAYS = 90;

const CAPABILITY = "order.write";

function validation(message: string): ShopApiError {
  return new ShopApiError(SHOP_API_ERROR_CODES.VALIDATION, message, 400);
}

function conflict(message: string): ShopApiError {
  return new ShopApiError(SHOP_API_ERROR_CODES.CONFLICT, message, 409);
}

/** The payment, checked by the shared rule; every problem is told in staff's words. */
function checkedPayment(input: {
  paymentMethod: string | null;
  paymentReference: string | null;
}) {
  const checked = checkGalleryPayment(input);
  if (checked.ok) return checked;
  const problem = checked.problems[0];
  if (problem?.field === "paymentMethod") throw validation("Choose how the buyer paid");
  if (problem?.code === "too_long") throw validation("The payment reference is too long");
  throw validation("Enter the payment reference");
}

/** The sale's print line: the edition LAX allocated, its number and label. */
async function readSale(tx: Database, orderId: string): Promise<GallerySaleResult> {
  const [row] = await tx
    .select({
      orderId: shopOrder.id,
      reference: shopOrder.reference,
      paidInFullAt: shopGallerySale.paidInFullAt,
      cancelledAt: shopGallerySale.cancelledAt,
    })
    .from(shopGallerySale)
    .innerJoin(shopOrder, eq(shopOrder.id, shopGallerySale.orderId))
    .where(eq(shopGallerySale.orderId, orderId))
    .limit(1);
  if (!row) throw notFound("Gallery sale");
  const [line] = await tx
    .select({ editionNumber: shopOrderLine.editionNumber, printLabel: shopOrderLine.printLabel })
    .from(shopOrderLine)
    .where(and(eq(shopOrderLine.orderId, orderId), isNotNull(shopOrderLine.editionId)))
    .orderBy(asc(shopOrderLine.createdAt))
    .limit(1);
  return {
    orderId: row.orderId,
    orderReference: row.reference,
    status: gallerySaleStatus(row),
    editionNumber: line?.editionNumber ?? null,
    printLabel: line?.printLabel ?? null,
  };
}

/** Locks a gallery sale's order for a change and refuses one that is no longer Reserved. */
async function lockReservedSale(tx: Database, orderId: string) {
  const [order] = await tx
    .select()
    .from(shopOrder)
    .where(eq(shopOrder.id, orderId))
    .for("update")
    .limit(1);
  const [sale] = await tx
    .select()
    .from(shopGallerySale)
    .where(eq(shopGallerySale.orderId, orderId))
    .limit(1);
  if (!order || !sale || order.salesChannel !== "gallery") throw notFound("Gallery sale");
  const status = gallerySaleStatus(sale);
  if (status === "sold") throw conflict("This sale is already paid in full");
  if (status === "cancelled" || order.status !== "pending_payment") {
    throw conflict("This sale was cancelled");
  }
  return { order, sale };
}

/**
 * Gallery print sales: a shop order on the `gallery` channel, made in the caller's transaction.
 * The print is allocated by checkout's own reservation (the same artwork lock, the same pick of
 * the next sellable print, the same VAT on the line), and payment in full goes through the one
 * paid transition, so the edition, invoice, `shop.order.paid` and the Zoho order mirror are an
 * online order's own.
 */
export function createDrizzleGallerySaleWriter(
  db: Database,
  options: { domainEventMode?: ShopDomainEventPublisherMode; vatPolicy?: VatPolicy | null } = {},
): GallerySaleWriter {
  const domainEventMode = options.domainEventMode ?? "off";
  const events = createShopDomainEventPublisher(domainEventMode);

  async function payInFull(
    tx: Database,
    input: {
      order: typeof shopOrder.$inferSelect;
      paymentMethod: PayGallerySaleCommand["paymentMethod"];
      paymentReference: string | null;
      actorSubjectId: string;
      buyerPartyId: string;
    },
  ): Promise<void> {
    const paidAt = new Date();
    try {
      await markOrderPaidInTransaction(tx, {
        order: input.order,
        paidAt,
        buyerPartyId: input.buyerPartyId,
        actorSubjectId: input.actorSubjectId,
        events,
        domainEventMode,
      });
    } catch (error) {
      if (error instanceof PaidTransitionRefused) {
        throw conflict(
          "The print is no longer reserved for this sale. Cancel the sale and record it again",
        );
      }
      throw error;
    }
    await tx
      .update(shopGallerySale)
      .set({
        paymentMethod: input.paymentMethod,
        paymentReference: input.paymentReference,
        paidInFullAt: paidAt,
        paidInFullBySubjectId: input.actorSubjectId,
        updatedAt: paidAt,
      })
      .where(eq(shopGallerySale.orderId, input.order.id));
  }

  return {
    async recordSale(command) {
      if (!Number.isInteger(command.unitPricePence) || command.unitPricePence <= 0) {
        throw validation("Enter what the buyer pays, in pounds");
      }
      if (galleryReservationNeedsClient(command)) {
        throw validation("Choose the client the print is reserved for, or record the full payment");
      }
      const payment =
        command.paidInFull || command.paymentMethod !== null
          ? checkedPayment(command)
          : { paymentMethod: null, paymentReference: null };

      const [artwork] = await db
        .select({
          id: shopArtwork.id,
          eligible: shopArtwork.eligibleForEditionAllocation,
        })
        .from(shopArtwork)
        .where(eq(shopArtwork.id, command.artworkId))
        .limit(1);
      if (!artwork) throw notFound("Prints listing");
      if (!artwork.eligible) throw validation("This artwork has no prints to sell");
      // A print sold framed only cannot leave the gallery unframed; frames come in a later change.
      await assertFramingChoice(db, artwork.id, null);

      const client = command.clientPartyId
        ? (
            await db
              .select({ id: shopParty.id, identitySubjectId: shopParty.identitySubjectId })
              .from(shopParty)
              .where(eq(shopParty.id, command.clientPartyId))
              .limit(1)
          )[0]
        : undefined;
      if (command.clientPartyId && !client) throw notFound("Client");

      // A client with a LAX account owns the order as an online buyer would, so it is in their
      // account. Anyone else is a gallery owner value nothing signs in as.
      const subject = client?.identitySubjectId ?? galleryOrderSubject(randomUUID());
      const buyerPartyId =
        client?.id ?? (await findOrCreateBuyerParty(db, subject, GALLERY_WALK_IN_BUYER_NAME));

      await lockArtworksForReservation(db, [artwork.id]);
      const [order] = await db
        .insert(shopOrder)
        .values({
          identitySubjectId: subject,
          buyerPartyId,
          fulfilment: command.fulfilment,
          merchandiseSubtotalPence: command.unitPricePence,
          framingSubtotalPence: 0,
          // Collected from the gallery: no delivery charge, so no VAT on one.
          fulfilmentSurchargePence: 0,
          fulfilmentVatPence: options.vatPolicy ? 0 : null,
          totalPence: command.unitPricePence,
          idempotencyKey: `gallery-sale:${randomUUID()}`,
          // Never swept: only staff end a gallery sale (paid in full, or cancelled).
          checkoutExpiresAt: null,
          salesChannel: "gallery",
        })
        .returning();
      if (!order) {
        throw new ShopApiError(SHOP_API_ERROR_CODES.INTERNAL, "Failed to create order", 500);
      }
      await reserveEditionsForCheckoutOrder(
        db,
        {
          orderId: order.id,
          reservedUntil: new Date(Date.now() + GALLERY_RESERVATION_DAYS * 24 * 60 * 60 * 1000),
          expandedLines: [{ artworkId: artwork.id, unitPricePence: command.unitPricePence }],
          vatPolicy: options.vatPolicy ?? null,
        },
        events,
      );
      await db.insert(shopGallerySale).values({
        orderId: order.id,
        paymentMethod: payment.paymentMethod,
        paymentReference: payment.paymentReference,
        clientPartyId: client?.id ?? null,
        recordedBySubjectId: command.actorSubjectId,
      });
      await insertShopAdminAudit(db, {
        actorSubjectId: command.actorSubjectId,
        capability: CAPABILITY,
        action: "record_gallery_sale",
        targetType: "shop_order",
        targetId: order.id,
        afterJson: {
          artworkId: artwork.id,
          unitPricePence: command.unitPricePence,
          clientPartyId: client?.id ?? null,
          paidInFull: command.paidInFull,
          paymentMethod: payment.paymentMethod,
          fulfilment: command.fulfilment,
        },
      });
      if (command.paidInFull && payment.paymentMethod) {
        await payInFull(db, {
          order,
          paymentMethod: payment.paymentMethod,
          paymentReference: payment.paymentReference,
          actorSubjectId: command.actorSubjectId,
          buyerPartyId,
        });
      }
      return readSale(db, order.id);
    },

    async markPaidInFull(command) {
      const payment = checkedPayment(command);
      const { order } = await lockReservedSale(db, command.orderId);
      if (!order.buyerPartyId) throw conflict("This sale has no buyer");
      await payInFull(db, {
        order,
        paymentMethod: payment.paymentMethod,
        paymentReference: payment.paymentReference,
        actorSubjectId: command.actorSubjectId,
        buyerPartyId: order.buyerPartyId,
      });
      await insertShopAdminAudit(db, {
        actorSubjectId: command.actorSubjectId,
        capability: CAPABILITY,
        action: "pay_gallery_sale",
        targetType: "shop_order",
        targetId: order.id,
        afterJson: { paymentMethod: payment.paymentMethod },
      });
      return readSale(db, order.id);
    },

    async cancelReserved(command) {
      const { order } = await lockReservedSale(db, command.orderId);
      const now = new Date();
      // Checkout's own release: the print goes back on sale, a collector's hold is settled, and
      // `shop.edition.released` is raised.
      await releaseReservedEditionsForOrder(db, order.id, events);
      await db
        .update(shopOrder)
        .set({ status: "cancelled", updatedAt: now })
        .where(eq(shopOrder.id, order.id));
      await db
        .update(shopGallerySale)
        .set({ cancelledAt: now, cancelledBySubjectId: command.actorSubjectId, updatedAt: now })
        .where(eq(shopGallerySale.orderId, order.id));
      await insertShopAdminAudit(db, {
        actorSubjectId: command.actorSubjectId,
        capability: CAPABILITY,
        action: "cancel_gallery_sale",
        targetType: "shop_order",
        targetId: order.id,
      });
      return readSale(db, order.id);
    },
  };
}
