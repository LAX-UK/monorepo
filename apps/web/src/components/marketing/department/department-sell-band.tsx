import { MediaImage } from "@/components/ui/media-image";
import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { MarketingGalleryTeamBand } from "@auction/marketing-ui/marketing-gallery-team-band";
import { ButtonLink } from "@auction/ui/lax/button-link";
import Link from "next/link";

type Props = {
  /** Lower case, for running text: "watches and clocks". */
  noun: string;
  /** The department's selling page (or the submit form with the department chosen). */
  sellHref: string;
  /** A picture of a work in the department, when there is one; decorative. */
  imageKey: string | null;
};

/** The shared gallery-team band, pointing a visitor with something to sell to this department's page. */
export function DepartmentSellBand({ noun, sellHref, imageKey }: Props) {
  return (
    <section className="pt-16 md:pt-24" aria-label="Selling">
      <div className={MARKETING_PAGE_SHELL}>
        <MarketingGalleryTeamBand
          eyebrow="Selling"
          eyebrowTone="neutral"
          title={`Selling ${noun}?`}
          body={`Our specialists value and sell ${noun}. See how selling works for this department, or send us what you have.`}
          media={
            imageKey ? (
              <MediaImage
                src={imageKey}
                alt=""
                label="Lot artwork"
                className="absolute inset-0 size-full"
                imgClassName="object-contain"
                sizes="(max-width: 768px) 100vw, 40vw"
              />
            ) : null
          }
          actions={
            <ButtonLink href={sellHref} Link={Link} variant="primary" className="max-md:w-full">
              Sell {noun}
            </ButtonLink>
          }
        />
      </div>
    </section>
  );
}
