import { MediaImage } from "@/components/ui/media-image";
import { bidGalleryDetails } from "@/lib/marketing/bid-gallery-contact";
import { MarketingGalleryTeamBand } from "@auction/marketing-ui/marketing-gallery-team-band";
import type { ReactNode } from "react";

/** The view of the gallery every LAX product shows in its team band. */
const GALLERY_IMAGE = "/images/gallery-team/gallery.webp";

type Props = {
  eyebrow: string;
  title: string;
  body: string;
  /** The page's own buttons, as in the shared band. */
  actions: ReactNode;
  /** Who replies and how soon. */
  note?: string;
};

/**
 * The shared "talk to the team" band, with lax bid's client-services lines (phone, email, address
 * and hours). The eyebrow stays in the text colour, as on the home page: navy is for controls.
 */
export function BidGalleryTeamBand({ eyebrow, title, body, actions, note }: Props) {
  return (
    <MarketingGalleryTeamBand
      eyebrow={eyebrow}
      eyebrowTone="neutral"
      title={title}
      body={body}
      {...(note ? { note } : {})}
      details={bidGalleryDetails()}
      data-testid="bid-gallery-team-band"
      media={
        <MediaImage
          src={GALLERY_IMAGE}
          alt=""
          label="The gallery"
          className="absolute inset-0 size-full"
          imgClassName="object-cover"
          sizes="(max-width: 768px) 100vw, 40vw"
        />
      }
      actions={actions}
    />
  );
}
