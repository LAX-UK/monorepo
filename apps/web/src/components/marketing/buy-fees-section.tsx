import { InfoSection } from "@/components/marketing/info/info-section";
import { BID_DOCUMENT_NAMES } from "@/lib/legal/bid-document-names";
import { MARKETING_PROSE_LINK } from "@/lib/marketing/chrome";
import Link from "next/link";

/** What a buyer pays beyond the hammer price, pulled out of the steps so it is easy to find. */
export function BuyFeesSection() {
  return (
    <InfoSection title="Buyer's premium and costs" id="fees">
      <p>At checkout, winning bidders pay the hammer price plus buyer&apos;s premium.</p>
      <p>
        VAT, shipping, insurance and other charges may apply under our{" "}
        <Link href="/terms" className={MARKETING_PROSE_LINK}>
          {BID_DOCUMENT_NAMES.terms}
        </Link>{" "}
        and are invoiced separately.
      </p>
    </InfoSection>
  );
}
