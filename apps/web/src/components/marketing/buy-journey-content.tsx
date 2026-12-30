import type { MarketingProcessStep } from "@/components/marketing/marketing-process-steps";
import { BID_DOCUMENT_NAMES } from "@/lib/legal/bid-document-names";
import { MARKETING_PROSE_LINK } from "@/lib/marketing/chrome";
import { Gavel, Truck, UserPlus } from "lucide-react";
import Link from "next/link";

/** How buying works, in three steps. What it costs is its own section (`BuyFeesSection`). */
export const BUY_JOURNEY_STEPS: readonly MarketingProcessStep[] = [
  {
    id: "register",
    title: "Create an account",
    icon: UserPlus,
    description: (
      <>
        You must be 18 or over and agree to our{" "}
        <Link href="/terms" className={MARKETING_PROSE_LINK}>
          {BID_DOCUMENT_NAMES.terms}
        </Link>
        . An identity check may be needed as your bidding grows; complete it when prompted so you
        are ready when a sale opens. Buyer agents are approved for each sale before they bid.
      </>
    ),
  },
  {
    id: "bid",
    title: "Place a bid",
    icon: Gavel,
    description: (
      <>
        Browse{" "}
        <Link href="/sales" className={MARKETING_PROSE_LINK}>
          upcoming auctions
        </Link>{" "}
        and read the lot page: estimates, condition notes and timing. Bid on the website. Sales in
        the room are bid by paddle; ask for an absentee or telephone bid on the website. The{" "}
        <Link href="/faq" className={MARKETING_PROSE_LINK}>
          FAQ
        </Link>{" "}
        covers the differences between formats.
      </>
    ),
  },
  {
    id: "pay-and-collect",
    title: "Pay and collect",
    icon: Truck,
    description: (
      <>
        After the sale we send an invoice with payment instructions. Shipping and collection are
        arranged once it is paid; read{" "}
        <Link href="/shipping" className={MARKETING_PROSE_LINK}>
          shipping and logistics
        </Link>{" "}
        first if delivery timing matters.
      </>
    ),
  },
];
