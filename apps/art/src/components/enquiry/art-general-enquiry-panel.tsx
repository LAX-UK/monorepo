import { ArtGeneralEnquirySheet } from "@/components/enquiry/art-general-enquiry-sheet.client";
import type { ArtViewerState } from "@/lib/art-viewer-state";
import { toArtEnquiryContact } from "@/lib/enquiry/art-enquiry-contact";
import type { ArtGeneralEnquiryTopic } from "@/lib/enquiry/general-enquiry-topics";
import { SITE_SUPPORT_EMAIL } from "@auction/branding";
import { EmailLink } from "@auction/marketing-ui";
import { Notice } from "@auction/ui/lax/notice";

type Props = {
  viewer: ArtViewerState;
  defaultTopic?: ArtGeneralEnquiryTopic;
  contextSlug?: string | null;
  contextLabel?: string | null;
  triggerLabel?: string;
  triggerVariant?: "primary" | "secondary";
  triggerClassName?: string;
};

/** Guests can write to the gallery without an account; signed-in visitors get their details prefilled. */
export function ArtGeneralEnquiryPanel({
  viewer,
  defaultTopic,
  contextSlug,
  contextLabel,
  triggerLabel,
  triggerVariant,
  triggerClassName,
}: Props) {
  switch (viewer.kind) {
    case "authenticated":
    case "guest":
      return (
        <ArtGeneralEnquirySheet
          contact={toArtEnquiryContact(viewer)}
          {...(defaultTopic ? { defaultTopic } : {})}
          {...(contextSlug ? { contextSlug } : {})}
          {...(contextLabel ? { contextLabel } : {})}
          {...(triggerLabel ? { triggerLabel } : {})}
          {...(triggerVariant ? { triggerVariant } : {})}
          {...(triggerClassName ? { triggerClassName } : {})}
          viewerKind={viewer.kind}
        />
      );
    case "disabled":
      return <Notice tone="warning" title={viewer.message} />;
    case "unavailable":
      return (
        <Notice
          tone="warning"
          title={
            <>
              {viewer.message} You can also email{" "}
              <EmailLink
                address={SITE_SUPPORT_EMAIL}
                className="art-focus-ring font-medium underline underline-offset-2"
              />
              .
            </>
          }
        />
      );
  }
}
