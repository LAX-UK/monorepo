import { LOT_TEXT_LINK } from "@/components/lot-page/lot-text-link";
import { AddSaleToCalendarButton } from "@/components/sections/artwork/onsite/onsite-calendar-actions";
import type { LotDetailsView } from "@/lib/lot-page/lot-details";
import {
  BUYER_PREMIUM_CONDITIONS_HREF,
  CONDITIONS_OF_SALE_LABEL,
} from "@/lib/lot/buyer-premium-copy";
import { LOT_STORAGE_COPY } from "@/lib/lot/storage-copy";
import { FactList } from "@auction/ui/lax/fact-list";
import { MapPin } from "lucide-react";
import Link from "next/link";

type Props = {
  details: LotDetailsView;
  /** The premium in words, printed in the buying note; `null` hides it (a lot no longer for sale). */
  premiumTerms: string | null;
  /** The storage terms where the work waits, in words; `null` hides the section. */
  storageTerms: string | null;
};

/**
 * Below the fold: the cataloguer's note and the catalogue facts as one description list, and a
 * short note on buying. Sections with nothing to say are left out rather than shown empty.
 */
export function LotDetails({ details, premiumTerms, storageTerms }: Props) {
  const hasWork = details.about.length > 0 || details.facts.length > 0;
  const { viewing } = details;
  if (!hasWork && premiumTerms === null && storageTerms === null && !viewing) return null;
  return (
    <div className="mt-12 grid gap-10 border-t border-lax-line pt-10 lg:mt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
      {hasWork ? (
        <section aria-labelledby="lot-about-heading" className="min-w-0">
          <h2
            id="lot-about-heading"
            className="m-0 mb-3 font-lax-display text-lax-20 leading-7 font-semibold text-lax-fg"
          >
            About this work
          </h2>
          {details.about.map((paragraph) => (
            <p key={paragraph} className="m-0 mb-4 max-w-[64ch] text-lax-16 leading-6">
              {paragraph}
            </p>
          ))}
          <FactList
            className="mt-6"
            facts={details.facts.map((fact) => ({
              label: fact.label,
              value: fact.links ? (
                <>
                  {fact.text}
                  <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                    {fact.links.map((link) => (
                      <a
                        key={link.href}
                        href={link.href}
                        className={LOT_TEXT_LINK}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {link.label}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ))}
                  </span>
                </>
              ) : (
                fact.text
              ),
            }))}
          />
        </section>
      ) : null}
      {premiumTerms !== null || storageTerms !== null || viewing ? (
        <div className="flex min-w-0 flex-col gap-6 self-start">
          {premiumTerms !== null ? (
            <aside
              aria-labelledby="lot-buying-heading"
              className="rounded-lax-card border border-lax-line p-5"
            >
              <h2
                id="lot-buying-heading"
                className="m-0 mb-2 font-lax-display text-lax-16 leading-6 font-semibold"
              >
                Buying this work
              </h2>
              <p className="m-0 mb-3 text-lax-13 leading-5 text-lax-muted">
                Buyer&apos;s premium: {premiumTerms}. It is added to the hammer price. Delivery is
                quoted when you pay.
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                <Link href={BUYER_PREMIUM_CONDITIONS_HREF} className={LOT_TEXT_LINK}>
                  {CONDITIONS_OF_SALE_LABEL}
                </Link>
                <Link href="/faq" className={LOT_TEXT_LINK}>
                  How bidding works
                </Link>
                <Link href="/shipping" className={LOT_TEXT_LINK}>
                  Delivery
                </Link>
              </div>
            </aside>
          ) : null}
          {viewing ? (
            <aside
              aria-labelledby="lot-viewing-heading"
              className="rounded-lax-card border border-lax-line p-5"
            >
              <h2
                id="lot-viewing-heading"
                className="m-0 mb-2 font-lax-display text-lax-16 leading-6 font-semibold"
              >
                Viewing and the saleroom
              </h2>
              <p className="m-0 mb-3 text-lax-13 leading-5 text-lax-muted">
                {viewing.scheduleLine}
              </p>
              <p className="m-0 mb-4 flex gap-2 text-lax-13 leading-5">
                <MapPin aria-hidden className="mt-0.5 size-4 shrink-0 text-lax-muted" />
                <span>
                  {viewing.venueLines.map((line) => (
                    <span key={line} className="block">
                      {line}
                    </span>
                  ))}
                </span>
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <AddSaleToCalendarButton
                  sale={viewing.sale}
                  lotTitle={viewing.lotTitle}
                  locationLine={viewing.locationLine}
                  className="h-lax-control-sm px-3"
                />
                <a
                  href={viewing.directionsHref}
                  className={LOT_TEXT_LINK}
                  target="_blank"
                  rel="noreferrer"
                >
                  Directions
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
                <a href={viewing.requestViewingHref} className={LOT_TEXT_LINK}>
                  Request a viewing
                </a>
              </div>
            </aside>
          ) : null}
          {storageTerms !== null ? (
            <aside
              aria-labelledby="lot-storage-heading"
              className="rounded-lax-card border border-lax-line p-5"
            >
              <h2
                id="lot-storage-heading"
                className="m-0 mb-2 font-lax-display text-lax-16 leading-6 font-semibold"
              >
                {LOT_STORAGE_COPY.heading}
              </h2>
              <p className="m-0 mb-3 text-lax-13 leading-5 text-lax-muted">{storageTerms}</p>
              <Link href={LOT_STORAGE_COPY.policyHref} className={LOT_TEXT_LINK}>
                {LOT_STORAGE_COPY.policyLink}
              </Link>
            </aside>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
