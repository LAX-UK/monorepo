import { DashboardPage } from "@/components/dashboard/dashboard-page";
import { AccountLoadError } from "@/components/dashboard/primitives/account-load-error";
import { DELIVERY_ANCHOR, PurchaseDetail } from "@/components/dashboard/purchases/purchase-detail";
import { AccountRestoreHop } from "@/components/layout/account-switcher/account-restore-hop";
import { SetMobileShellTitle } from "@/components/layout/set-mobile-shell-title";
import { WorkspacePageNoAccess } from "@/components/organisations/workspace-page-no-access";
import { SITE_CONTACT_EMAIL } from "@/lib/brand";
import { buyingPageView } from "@/lib/buying/buying-pages";
import { ACCOUNT_LOAD_ERROR } from "@/lib/dashboard/dashboard-copy";
import { getServerDataContainer } from "@/lib/data/container.server";
import {
  getServerCollectionOffer,
  getServerPurchaseProblem,
} from "@/lib/data/http/account-buying.server";
import { openRecordInItsAccount } from "@/lib/legal-entity/open-record-in-account.server";
import { CLIENT_ROUTES } from "@/lib/navigation/client-routes";
import { loadDeliveryAddresses } from "@/lib/purchases/delivery-addresses.server";
import { deliveryPanel } from "@/lib/purchases/purchase-delivery.vm";
import { parsePaidLots, purchaseHandover } from "@/lib/purchases/purchase-handover";
import {
  purchaseInvoiceCard,
  replacedInvoiceCard,
  withBooksRefund,
} from "@/lib/purchases/purchase-invoice-card.vm";
import { getServerPurchaseInvoiceCard } from "@/lib/purchases/purchase-invoice.server";
import { purchaseProblemPanel } from "@/lib/purchases/purchase-problem";
import { loadPurchaseSources } from "@/lib/purchases/purchase-sources.server";
import { purchaseSubtitle } from "@/lib/purchases/purchase-subtitle";
import { purchaseCard } from "@/lib/purchases/purchases.vm";
import { reofferBoughtOn } from "@/lib/reoffer/bidder-reoffer.server";
import { requireRecordId } from "@/lib/routing/record-id";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Purchase" };

/** Delivery stages that show where and how to collect. */
const COLLECTION_STAGES = new Set(["awaiting_payment", "choose", "preparing", "ready_to_collect"]);

type PageProps = {
  params: Promise<{ lotId: string }>;
  searchParams: Promise<{ paid?: string | string[] }>;
};

/**
 * One purchase: where it stands, what was paid, how it is delivered and its documents. It reads
 * the same sources as the list, so the two never disagree, and only the account's members who
 * follow its purchases open it.
 */
export default async function PurchaseDetailPage({ params, searchParams }: PageProps) {
  const { lotId } = await params;
  // A link cut short is not a purchase: say so, never ask the account service about it.
  requireRecordId(lotId);
  const paidLots = parsePaidLots((await searchParams).paid);
  const scope = await (await getServerDataContainer()).buying.scope();
  const view = buyingPageView(scope, "purchases");
  if (view.kind === "forbidden") {
    return (
      <>
        <SetMobileShellTitle title={view.label} />
        <WorkspacePageNoAccess
          label={view.label}
          openedBy={view.openedBy}
          next={CLIENT_ROUTES.purchases}
        />
      </>
    );
  }
  // Read alongside the purchase: a lot bought by accepting an offer after the auction was not
  // won at its sale. The read never throws; a failure only leaves the plain subtitle.
  const [sources, boughtOn] = await Promise.all([loadPurchaseSources(), reofferBoughtOn(lotId)]);
  // A read that failed says so and offers Try again; it never claims the purchase doesn't exist.
  if (!sources) {
    return (
      <DashboardPage>
        <SetMobileShellTitle title="Purchase" />
        <AccountLoadError {...ACCOUNT_LOAD_ERROR.purchase} headingLevel="h1" />
      </DashboardPage>
    );
  }
  const row = sources.rows.find((candidate) => candidate.lot.id === lotId);
  if (!row) {
    // Won in another account of this person: open it there. Otherwise it is not theirs to see.
    const opened = await openRecordInItsAccount({
      kind: "purchase",
      id: lotId,
      actingId: scope.account.id,
      next: `${CLIENT_ROUTES.purchases}/${lotId}`,
    });
    if (opened.kind === "hop") return <AccountRestoreHop href={opened.href} />;
    notFound();
  }
  const listed = purchaseCard(row, sources);
  const facts = sources.factsByLot?.[lotId] ?? null;
  const organisation = scope.account.kind === "organisation" ? scope.account : null;
  const collection =
    organisation && facts && COLLECTION_STAGES.has(facts.delivery.stage)
      ? await getServerCollectionOffer(organisation.id, lotId).catch(() => null)
      : null;
  // Only a payer choosing delivery picks an address, so only they need the list.
  const { addresses, context: addressContext } =
    facts?.paymentRole === "payer" &&
    (facts.delivery.stage === "awaiting_payment" || facts.delivery.stage === "choose")
      ? await loadDeliveryAddresses(organisation)
      : { addresses: [], context: null };
  const panel = facts
    ? deliveryPanel({
        facts,
        collection,
        addresses,
        addressContext,
        payerTeam: organisation ? `${organisation.name}'s finance team` : "The account's payer",
      })
    : null;
  // Only a member who may download the invoice asks where Books' invoice stands.
  const books = listed.invoiceHref ? await getServerPurchaseInvoiceCard(lotId) : null;
  // Refunded in full through Books' credit notes: the page says "Refunded", never "Paid".
  const card = withBooksRefund(listed, books);
  const invoiceCard = purchaseInvoiceCard({
    lotId,
    card: books,
    laxInvoiceHref: card.invoiceHref,
    now: new Date(),
  });
  const accountId = scope.account.id;
  const reported =
    accountId && card.problemHref
      ? await getServerPurchaseProblem(accountId, lotId).catch(() => null)
      : null;
  return (
    <DashboardPage>
      <SetMobileShellTitle title={card.title} />
      <PurchaseDetail
        card={card}
        subtitle={purchaseSubtitle({
          lotLabel: card.lotLabel,
          saleTitle: card.saleTitle,
          endedAt: row.lot.endTime,
          boughtOn,
          buyer: card.wonBy,
        })}
        panel={panel}
        problem={reported ? purchaseProblemPanel(reported) : null}
        handover={purchaseHandover({
          paidLots,
          state: card.state,
          canChooseDelivery: panel?.kind === "choose",
          deliveryAnchor: DELIVERY_ANCHOR,
        })}
        shipperEmail={collection?.kind === "email" ? collection.email : SITE_CONTACT_EMAIL}
        invoiceCard={invoiceCard}
        replacedInvoice={replacedInvoiceCard({ lotId, card: books, now: new Date() })}
      />
    </DashboardPage>
  );
}
