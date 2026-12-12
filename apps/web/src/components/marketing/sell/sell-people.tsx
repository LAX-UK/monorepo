import { MediaImage } from "@/components/ui/media-image";
import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { SPECIALIST_RESPONSE_PROMISE } from "@/lib/marketing/sell-flow-copy";
import { sellContactHref } from "@/lib/marketing/sell-intake";
import { SELL_SECTION_IDS, SELL_TALK_LABEL } from "@/lib/marketing/sell-landing";
import { GALLERY_CONTACT } from "@auction/branding";
import { marketingGalleryContactDetails } from "@auction/marketing-ui/marketing-gallery-contact-details";
import { MarketingGalleryTeamBand } from "@auction/marketing-ui/marketing-gallery-team-band";
import { buttonVariants } from "@auction/ui/lax/button-variants";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

type Props = {
  /** Kind of enquiry "Talk to a specialist" opens. */
  contactType?: Parameters<typeof sellContactHref>[0] | undefined;
};

/**
 * The people behind the sale: the shared gallery team band, titled "Our specialists", with the
 * gallery's phone, email, address and hours. It names no one: the team is the desk, not a person.
 */
export function SellPeople({ contactType }: Props) {
  return (
    <section id={SELL_SECTION_IDS.specialists} className="py-8 md:py-12">
      <div className={MARKETING_PAGE_SHELL}>
        <MarketingGalleryTeamBand
          eyebrow="Selling with LAX Bid"
          eyebrowTone="neutral"
          title="Our specialists"
          body="They value your work for free, tell you which sale suits it and look after it until the buyer has paid."
          note={SPECIALIST_RESPONSE_PROMISE}
          details={marketingGalleryContactDetails(GALLERY_CONTACT)}
          data-testid="sell-people"
          media={
            <MediaImage
              src={null}
              alt=""
              label="LAX Bid gallery"
              className="absolute inset-0 size-full"
            />
          }
          actions={
            <Link
              href={sellContactHref(contactType)}
              className={cn(buttonVariants({ variant: "secondary" }), "max-md:w-full")}
            >
              {SELL_TALK_LABEL}
            </Link>
          }
        />
      </div>
    </section>
  );
}
