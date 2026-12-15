import { ArtEditorialLink } from "@/components/editorial/art-editorial-link";
import { cn } from "@auction/ui";
import { InlineTextLink } from "@auction/ui/lax/inline-text-link";
import { textLinkInlineClass } from "@auction/ui/lax/styles";
import type { ReactNode } from "react";

export const CONTACT_LINK = `${textLinkInlineClass} text-on-surface`;

/** Email then phone as `mailto:` / `tel:` links, each only when known. */
export function contactLinkLines({
  phone,
  email,
}: {
  phone: string | null;
  email: string | null;
}): ReactNode[] {
  return [
    ...(email
      ? [
          <ArtEditorialLink
            key="email"
            href={`mailto:${email}`}
            className={cn(CONTACT_LINK, "break-all")}
          >
            {email}
          </ArtEditorialLink>,
        ]
      : []),
    ...(phone
      ? [
          <InlineTextLink
            key="phone"
            href={`tel:${phone.replace(/\s+/g, "")}`}
            className="text-on-surface"
          >
            {phone}
          </InlineTextLink>,
        ]
      : []),
  ];
}
