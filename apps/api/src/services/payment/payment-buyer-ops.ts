import { type EntityActor, buyerPaymentAuthority } from "@auction/domain";
import type { PaymentRecord } from "@auction/persistence/interfaces";
import type { Lot, PaymentStatus } from "@auction/types";
import { type Result, err, ok } from "neverthrow";
import { type AuthzError, LotError } from "../../lib/errors.js";
import { type MyPaymentRowDTO, presentMyPayments } from "../payment-me-presenter.js";
import { revokeOpenStripeCheckoutForPayment } from "./checkout-orchestrator.js";
import type { PaymentServiceDeps } from "./payment-service-types.js";

export { createPendingForWinner } from "./create-pending-for-winner.pipeline.js";

export async function listForBuyer(
  deps: PaymentServiceDeps,
  buyerId: string,
): Promise<PaymentRecord[]> {
  return deps.payments.listByBuyerId(buyerId);
}

/**
 * Who is looking at the list, when it shows invoices. Only the two list routes that show them pass
 * one; every other caller (amounts owed, the dashboard) leaves invoices unread.
 */
export type BuyerInvoiceViewer = {
  userId: string;
  /** The viewer's active membership of the account being listed, or null (the personal list). */
  membership: EntityActor | null;
};

export type BuyerPaymentListOptions = { status?: PaymentStatus; invoices?: BuyerInvoiceViewer };

/** Buyer dashboard: list, optional status filter, lot hydration, presentation. */
export async function listMyPaymentsForBuyerApi(
  deps: PaymentServiceDeps,
  userId: string,
  options: BuyerPaymentListOptions,
): Promise<{ data: MyPaymentRowDTO[] }> {
  return presentBuyerPayments(deps, await listForBuyer(deps, userId), options);
}

/**
 * Payments billed to an organisation, for members who may read its finances. Unlike
 * {@link listMyPaymentsForBuyerApi} this follows the buyer entity, so a finance member sees
 * invoices for lots that a colleague won on the organisation's behalf.
 */
export async function listEntityPaymentsForBuyerApi(
  deps: PaymentServiceDeps,
  legalEntityId: string,
  options: BuyerPaymentListOptions,
): Promise<{ data: MyPaymentRowDTO[] }> {
  const payments = await deps.payments.listByBuyerLegalEntityId(legalEntityId);
  return presentBuyerPayments(deps, payments, options);
}

async function presentBuyerPayments(
  deps: PaymentServiceDeps,
  all: PaymentRecord[],
  options: BuyerPaymentListOptions,
): Promise<{ data: MyPaymentRowDTO[] }> {
  const filtered = options.status ? all.filter((p) => p.status === options.status) : all;
  const lotIds = Array.from(new Set(filtered.map((p) => p.lotId)));
  const lots = await Promise.all(lotIds.map((id) => deps.lots.findById(id)));
  const lotById = new Map<string, NonNullable<(typeof lots)[number]>>();
  for (const lot of lots) {
    if (lot) lotById.set(lot.id, lot);
  }
  const sellerArchivedByEntityId = new Map<string, boolean>();
  if (deps.legalEntityRepository) {
    const legalEntityRepository = deps.legalEntityRepository;
    const sellerIds = Array.from(
      new Set(
        filtered
          .map((p) => p.sellerLegalEntityId)
          .filter((id): id is string => typeof id === "string" && id.length > 0),
      ),
    );
    await Promise.all(
      sellerIds.map(async (id) => {
        const entity = await legalEntityRepository.findById(id);
        if (entity) sellerArchivedByEntityId.set(id, entity.status === "archived");
      }),
    );
  }
  // Invoices are read only for the lists that show them, in one batch, and offered for download
  // only to a member who may take them (the payer rule, as for the purchase page).
  const viewer = options.invoices;
  const invoiceCopies =
    viewer && deps.buyerInvoiceCopies
      ? await deps.buyerInvoiceCopies.forPayments(filtered)
      : undefined;
  const mayDownloadInvoice = invoiceCopies?.size
    ? await payerRuleFor(deps, filtered, viewer)
    : undefined;
  const data = await presentMyPayments(filtered, lotById, deps.mediaUrlResolver, {
    ...(invoiceCopies ? { invoiceCopies } : {}),
    ...(mayDownloadInvoice ? { mayDownloadInvoice } : {}),
    paymentTierPolicy: deps.paymentTierPolicy,
    sellerArchivedByEntityId,
    settlementCompliance: deps.settlementCompliance,
  });
  return { data };
}

/**
 * The payer rule for a list: the same rule as the purchase page's invoice download
 * (`buyerPaymentAuthority`): the individual buyer for their own purchase, and for an
 * organisation's only a member who moves its money (`entity.finance.write`). An account whose
 * kind cannot be read is refused.
 */
async function payerRuleFor(
  deps: PaymentServiceDeps,
  rows: PaymentRecord[],
  viewer: BuyerInvoiceViewer | undefined,
): Promise<((row: PaymentRecord, lot: Lot | undefined) => boolean) | undefined> {
  if (!viewer || !deps.legalEntityRepository) return undefined;
  const ids = [
    ...new Set(rows.map((p) => p.buyerLegalEntityId).filter((id): id is string => !!id)),
  ];
  const kindById = new Map(
    (await deps.legalEntityRepository.findByIds(ids)).map((entity) => [entity.id, entity.kind]),
  );
  return (row, lot) => {
    const kind = row.buyerLegalEntityId ? kindById.get(row.buyerLegalEntityId) : undefined;
    if (!kind || !lot) return false;
    return buyerPaymentAuthority({
      payerUserId: viewer.userId,
      lot: { winnerId: lot.winnerId ?? null, buyerAccountKind: kind },
      membership: viewer.membership,
    }).allowed;
  };
}

/**
 * Pre-flight read-only compliance gate for buyer surfaces. Surfaces an active
 * AML hold or an open (pending) Source-of-Funds case without creating a
 * payment row and without any side effects (no SoF case creation, no events) —
 * safe to call from GET handlers on every checkout/portfolio load.
 */
export async function getBuyerComplianceGateStatus(
  deps: PaymentServiceDeps,
  userId: string,
): Promise<{ status: "clear" | "aml_hold" | "source_of_funds_required" }> {
  if (!deps.settlementCompliance) return { status: "clear" };
  const decision = await deps.settlementCompliance.peek(userId);
  if (decision.hold) {
    const reason = decision.reason;
    if (reason === "aml_hold" || reason === "source_of_funds_required") {
      return { status: reason };
    }
  }
  return { status: "clear" };
}

/** Buyer abandons an unpaid pending invoice (e.g. relinquishes the win). */
export async function cancelPendingAsBuyer(
  deps: PaymentServiceDeps,
  buyerId: string,
  paymentId: string,
): Promise<Result<void, AuthzError | LotError>> {
  const p = await deps.payments.findById(paymentId);
  // Someone else's payment reads exactly like a missing one, so its existence is not confirmed.
  if (!p || p.paidByUserId !== buyerId) return err(new LotError("Payment not found", 404));
  if (p.status !== "pending") {
    return err(new LotError("Only pending payments can be cancelled", 409));
  }
  if (p.paymentGroupId) {
    return err(new LotError("This invoice is part of a payment that is in progress", 409));
  }
  if (!deps.transactionRunner) {
    return err(new LotError("Payment cancellation is not configured", 500));
  }
  const { transactionRunner, domainEventSink } = deps;
  // The cancel only applies while the invoice is still pending and on its own: a payment captured
  // or put into a "Pay several" group since the read above is left as it is. The audit event is
  // written in the same transaction as the status.
  const cancelled = await transactionRunner.runInTransaction(async (tx) => {
    const applied = await deps.payments.applyCancelledInTransaction(tx, paymentId, {
      from: ["pending"],
      requireUngrouped: true,
    });
    if (!applied) return false;
    await domainEventSink?.withTx(tx).publish({
      aggregateType: "payment",
      aggregateId: paymentId,
      eventType: "payment.cancelled",
      payload: {
        lotId: p.lotId,
        buyerUserId: buyerId,
        reason: "buyer_abandoned",
      },
      actorUserId: buyerId,
      actingLegalEntityId: p.buyerLegalEntityId ?? null,
    });
    return true;
  });
  if (!cancelled) {
    return err(new LotError("This payment has changed and can no longer be cancelled", 409));
  }
  // The checkout is closed once the invoice is cancelled, so it is never closed for an invoice that
  // stays payable. A buyer who completes it in the moment between the two meets a cancelled
  // invoice: the capture is blocked, the event is recorded, and staff reinstate or refund the
  // money (see the blocked-capture handling), so it is never silently kept.
  await revokeOpenStripeCheckoutForPayment(deps.checkoutOrchestratorDeps, paymentId);
  return ok(undefined);
}

/** A work won for an organisation. `hammerPrice` is present only for members who may see money. */
export type EntityWonLotDTO = {
  lotId: string;
  saleId: string | null;
  lotNumber: number | null;
  title: string;
  imageUrl: string | null;
  endedAt: string;
  hammerPrice?: string;
};

/**
 * Lots won for an organisation, whichever member placed the winning bid, newest first.
 * Members without finance access still see the works, just not what was paid.
 */
export async function listEntityWonLots(
  deps: PaymentServiceDeps,
  legalEntityId: string,
  options: { limit: number; offset: number; includeHammerPrice: boolean },
): Promise<{ data: EntityWonLotDTO[] }> {
  const lots = await deps.lots.list({
    buyerLegalEntityId: legalEntityId,
    statuses: ["ended"],
    sort: "endedDesc",
    resolveImages: false,
    limit: options.limit,
    offset: options.offset,
  });
  const data = await Promise.all(
    lots.map(async (lot): Promise<EntityWonLotDTO> => {
      const firstImage = lot.images[0];
      const imageUrl = firstImage
        ? deps.mediaUrlResolver
          ? ((await deps.mediaUrlResolver.resolveMany([firstImage]))[0] ?? null)
          : firstImage
        : null;
      return {
        lotId: lot.id,
        saleId: lot.saleId,
        lotNumber: lot.lotNumber,
        title: lot.title,
        imageUrl,
        endedAt: lot.endTime.toISOString(),
        ...(options.includeHammerPrice ? { hammerPrice: lot.currentPrice } : {}),
      };
    }),
  );
  return { data };
}
