import { SellCtaLink } from "@/components/marketing/sell-cta-link";
import { MediaImage } from "@/components/ui/media-image";
import type { HomeSelling } from "@/lib/home-sections/types";
import { MARKETING_PAGE_SHELL } from "@/lib/marketing/chrome";
import { SELL_HOW_IT_WORKS_STEPS } from "@/lib/marketing/sell-how-it-works";
import { sellIntakeHref } from "@/lib/marketing/sell-intake";
import { MarketingGalleryTeamBand } from "@auction/marketing-ui/marketing-gallery-team-band";
import { ButtonLink } from "@auction/ui/lax/button-link";
import { buttonVariants } from "@auction/ui/lax/button-variants";
import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

const BODY =
  "Our specialists value paintings, prints, design and collections for free, and tell you which sale suits the work.";

/** What each picture is called while it loads or when it cannot. */
const IMAGE_LABEL: Record<HomeSelling["source"], string> = {
  sold: "Work sold at lax bid",
  comingUp: "Coming up at lax bid",
  staff: "Works at lax bid",
  placeholder: "Works at lax bid",
};

function Works({ selling }: { selling: HomeSelling }) {
  const { imageUrls, source, caption } = selling;
  if (imageUrls.length === 0) {
    return (
      <MediaImage
        src={null}
        alt=""
        label="Works at lax bid"
        className="absolute inset-0 size-full"
      />
    );
  }
  if (source === "staff") {
    return (
      <MediaImage
        src={imageUrls[0] ?? null}
        alt=""
        label={IMAGE_LABEL.staff}
        className="absolute inset-0 size-full"
        imgClassName="object-cover"
        sizes="(max-width: 768px) 100vw, 40vw"
      />
    );
  }
  return (
    <div className="absolute inset-0 flex flex-col bg-lax-paper">
      <div className="flex min-h-0 flex-1 items-center justify-center gap-4 p-7 md:gap-7 md:p-12">
        {imageUrls.map((url) => (
          <div key={url} className="relative h-full min-w-0 flex-1">
            <MediaImage
              src={url}
              alt=""
              label={IMAGE_LABEL[source]}
              className="absolute inset-0 size-full"
              imgClassName="object-contain"
              sizes="(max-width: 768px) 40vw, 20vw"
            />
          </div>
        ))}
      </div>
      {caption ? (
        <p className="m-0 px-7 pb-5 text-center font-body text-xs leading-4 text-lax-muted md:px-12 md:pb-7">
          {caption}
        </p>
      ) : null}
    </div>
  );
}

/** The family gallery-team band, saying how selling works and when consignments close. */
export function HomeSellingBand({ selling }: { selling: HomeSelling }) {
  return (
    <section id="selling" className="pt-16 md:pt-24">
      <div className={MARKETING_PAGE_SHELL}>
        <MarketingGalleryTeamBand
          eyebrow="Selling with lax bid"
          eyebrowTone="neutral"
          steps={SELL_HOW_IT_WORKS_STEPS}
          title="Thinking of selling?"
          body={BODY}
          {...(selling.deadlineNote ? { note: selling.deadlineNote } : {})}
          media={<Works selling={selling} />}
          actions={
            <>
              <SellCtaLink
                href={sellIntakeHref()}
                source="home_consign"
                className={cn(buttonVariants({ variant: "primary" }), "max-md:w-full")}
              >
                Request a valuation
              </SellCtaLink>
              <ButtonLink Link={Link} href="/sell" variant="secondary" className="max-md:w-full">
                How selling works
              </ButtonLink>
            </>
          }
        />
      </div>
    </section>
  );
}
