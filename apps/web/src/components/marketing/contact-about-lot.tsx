import { NO_IMAGE_LABEL } from "@/components/lot-page/lot-media/lot-media-parts";
import { MediaImage } from "@/components/ui/media-image";
import type { AboutLot } from "@/lib/contact/contact-dispatcher";
import { Surface } from "@auction/ui/lax/surface";
import { TextLink } from "@auction/ui/lax/text-link";
import Link from "next/link";

/** "Lot 12 · Title", or the title alone for a lot without a number. */
export function aboutLotHeading(lot: Pick<AboutLot, "lotNumber" | "title">): string {
  return lot.lotNumber === null ? lot.title : `Lot ${lot.lotNumber} · ${lot.title}`;
}

/**
 * The quiet card above the message that says which work the enquiry is about. The link under it
 * drops the work, and the form is then the general contact form.
 */
export function ContactAboutLot({ lot, onRemove }: { lot: AboutLot; onRemove: () => void }) {
  const heading = aboutLotHeading(lot);
  return (
    <section aria-labelledby="contact-about-heading" data-testid="contact-about-lot">
      <h3 id="contact-about-heading" className="mb-2 text-lax-12 font-medium text-lax-muted">
        About
      </h3>
      <Surface variant="quiet" padding="sm" className="flex items-start gap-3">
        <div className="size-16 shrink-0 overflow-hidden rounded-md">
          {/* alt: duplicate of card title */}
          <MediaImage
            src={lot.picturePath}
            alt=""
            label={NO_IMAGE_LABEL}
            placeholderTitle={lot.title}
            sizes="64px"
            imgClassName="object-cover"
          />
        </div>
        <div className="grid min-w-0 gap-0.5 text-lax-ui">
          <p className="m-0 font-medium text-lax-ink [overflow-wrap:anywhere]">{heading}</p>
          {lot.artistName ? (
            <p className="m-0 text-lax-muted [overflow-wrap:anywhere]">{lot.artistName}</p>
          ) : null}
          {lot.saleTitle ? (
            <p className="m-0 text-lax-muted [overflow-wrap:anywhere]">{lot.saleTitle}</p>
          ) : null}
          <TextLink
            href="/contact"
            Link={Link}
            className="mt-1 w-fit text-lax-13"
            onClick={(event) => {
              event.preventDefault();
              onRemove();
            }}
          >
            Not about this work?
          </TextLink>
        </div>
      </Surface>
    </section>
  );
}
