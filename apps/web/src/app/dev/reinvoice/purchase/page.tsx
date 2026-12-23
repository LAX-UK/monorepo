import { DashboardPage } from "@/components/dashboard/dashboard-page";
import { PurchaseDetail } from "@/components/dashboard/purchases/purchase-detail";
import { isCoverFixtureReviewAvailable } from "@/lib/marketing-cover/cover-fixture-review";
import { purchaseInvoiceCard, replacedInvoiceCard } from "@/lib/purchases/purchase-invoice-card.vm";
import type { PurchaseCardVm } from "@/lib/purchases/purchases.vm";
import { metadataForPrivate } from "@/lib/seo/metadata-factory";
import type { PurchaseInvoiceCard } from "@auction/types";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

export const metadata: Metadata = metadataForPrivate(
  "Purchase after a re-invoice",
  "The buyer's purchase page for a sale that was invoiced again, on fixture data.",
);

const LOT_ID = "6f0b52f2-6e0a-4f58-9bd9-1f6c1a1f7a10";
const NEW_DOC = "dddddddd-0000-4000-8000-000000000001";
const OLD_CREDIT = "dddddddd-0000-4000-8000-000000000009";
const NOW = new Date("2026-12-23T10:00:00Z");

/** What the API answers for the new invoice once Books issued it: it replaces the cancelled one. */
const BOOKS_CARD: PurchaseInvoiceCard = {
  state: "issued",
  invoiceNumber: "LAX-B-2026-0500",
  issuedAt: "2026-12-22T10:20:00.000Z",
  invoiceDocumentId: NEW_DOC,
  cancelledAt: null,
  totalPence: 1_144_000,
  cancelledAfterDefault: false,
  creditNotes: [],
  paidWith: "card",
  replaces: {
    number: "LAX-B-2026-0412",
    cancelledAt: "2026-10-20T10:00:00.000Z",
    creditNotes: [
      {
        documentId: OLD_CREDIT,
        number: "CN-0007",
        grossPence: 1_144_000,
        issuedAt: "2026-10-20T10:30:00.000Z",
        kind: "default",
      },
    ],
  },
};

const CARD: PurchaseCardVm = {
  lotId: LOT_ID,
  detailHref: `/purchases/${LOT_ID}`,
  lotHref: `/lots/${LOT_ID}`,
  image: null,
  title: "The Winter Study",
  lotLabel: "Lot 12",
  saleId: "sale-1",
  saleTitle: "Autumn Evening Sale",
  wonBy: null,
  tab: "in-progress",
  state: "choose-delivery",
  badge: { label: "Paid", tone: "success", shape: "dot" },
  statusLabel: "Paid",
  statusNote: "Choose how you would like it delivered",
  dueMoment: null,
  amountLabel: "total paid",
  amount: "£11,440.00",
  informed: false,
  payable: null,
  dueAt: 0,
  wonAt: 0,
  steps: [
    { id: "won", label: "Won at auction", date: "10 Oct", progress: "done" },
    { id: "payment", label: "Pay the invoice", date: "Paid 22 Dec", progress: "done" },
    { id: "delivery", label: "Delivery", date: null, progress: "current" },
    { id: "delivered", label: "Received", date: null, progress: "upcoming" },
  ],
  breakdown: [
    { label: "Hammer price", value: "£10,000.00" },
    { label: "Buyer's premium", value: "£1,440.00" },
  ],
  primaryAction: null,
  invoiceHref: null,
  problemHref: null,
  collectBy: null,
  collection: null,
};

/**
 * The buyer's purchase page for a sale that was invoiced again after a buyer default: the new
 * invoice, paid, with the cancelled one listed under it as replaced and credited, from the same
 * view models the real page builds. Development and test runs only: a production build answers
 * 404 unless started with `COVER_FIXTURE_REVIEW=1`. Nothing here reaches the API.
 */
export default function ReinvoicePurchaseFixturePage() {
  if (!isCoverFixtureReviewAvailable(process.env.NODE_ENV, process.env.COVER_FIXTURE_REVIEW))
    notFound();
  return (
    <main className="min-h-dvh bg-surface px-4 py-8 text-on-surface md:px-10">
      <div className="mx-auto max-w-[72rem]">
        <DashboardPage>
          <PurchaseDetail
            card={CARD}
            subtitle="Lot 12 · Autumn Evening Sale"
            panel={null}
            problem={null}
            shipperEmail="hello@lax.bid"
            invoiceCard={purchaseInvoiceCard({
              lotId: LOT_ID,
              card: BOOKS_CARD,
              laxInvoiceHref: null,
              now: NOW,
            })}
            replacedInvoice={replacedInvoiceCard({ lotId: LOT_ID, card: BOOKS_CARD, now: NOW })}
          />
        </DashboardPage>
      </div>
    </main>
  );
}
