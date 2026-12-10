import { MarketingPageTitle } from "@auction/marketing-ui";
import Link from "next/link";
import type { ReactNode } from "react";

function Label({ children }: { children: ReactNode }) {
  return <p className="px-4 py-3 font-body text-xs text-on-surface-variant md:px-10">{children}</p>;
}

const CRUMB = (
  <nav aria-label="Breadcrumb" className="flex gap-2">
    <Link href="/dev">Home</Link>
    <span>/</span>
    <span>Sell</span>
  </nav>
);

const ACTIONS = (
  <>
    <Link
      href="/dev"
      className="inline-flex min-h-11 items-center rounded-md border border-transparent bg-white px-6 font-body text-sm font-medium text-[#191919]"
    >
      Sell a work
    </Link>
    <Link
      href="/dev"
      className="inline-flex min-h-11 items-center rounded-md border border-white/70 px-6 font-body text-sm font-medium text-white"
    >
      Talk to a specialist
    </Link>
  </>
);

/** Every look and state of the page title, for the review screenshots. Temporary. */
export function TitleLooksDemo() {
  return (
    <div className="bg-background pb-16">
      <Label>1 Photo, with breadcrumb, actions and credit</Label>
      <MarketingPageTitle
        variant="photo"
        title="Sell with lax"
        subtitle="Free valuations from our specialists, and no obligation to sell."
        breadcrumb={CRUMB}
        actions={ACTIONS}
        image={{ src: "/demo/a.jpg", color: "#4a5a3a" }}
        credit={{ text: "Lot 1 · Venice, from the Porch · Sold for £162,500", href: "/dev" }}
      />
      <Label>2 Photo, long title</Label>
      <MarketingPageTitle
        variant="photo"
        title="Estates, collections and corporate disposals handled by one specialist"
        subtitle="One specialist from first visit to final payment."
        image={{ src: "/demo/a.jpg" }}
      />
      <Label>3 Object, whole on the mat with credit</Label>
      <MarketingPageTitle
        variant="object"
        title="Sculpture"
        subtitle="Bronze, marble and installation, from the nineteenth century to now."
        breadcrumb={CRUMB}
        meta={["6 lots on sale now · Next sale opens Tue 26 Jan 2027"]}
        image={{ src: "/demo/obj.jpg", alt: "A bronze figure on a plinth" }}
        credit={{ text: "Lot 4 · The Age of Bronze · Sold for £120,000", href: "/dev" }}
      />
      <Label>4 Photo, picture fails to load (404): plain title</Label>
      <MarketingPageTitle
        variant="photo"
        title="Private sales"
        subtitle="Buy or sell a work in confidence, away from a public sale."
        image={{ src: "/demo/missing.jpg" }}
        credit={{ text: "Lot 9 · Should not show", href: "/dev" }}
      />
      <Label>5 Object, picture fails to load (404): plain title</Label>
      <MarketingPageTitle
        variant="object"
        title="Watches and clocks"
        subtitle="Wristwatches, pocket watches and clocks."
        image={{ src: "/demo/missing.jpg" }}
        credit={{ text: "Lot 9 · Should not show", href: "/dev" }}
      />
      <Label>6 Photo, no picture chosen: plain title</Label>
      <MarketingPageTitle variant="photo" title="How to buy" image={{ src: "" }} />
      <Label>7 Plain, start-aligned, with breadcrumb (data pages)</Label>
      <MarketingPageTitle title="Auctions" align="start" density="compact" breadcrumb={CRUMB} />
      <Label>8 Plain, centred</Label>
      <MarketingPageTitle title="Contact" subtitle="We reply within one working day." />
    </div>
  );
}
