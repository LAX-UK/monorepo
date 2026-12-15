import { cn } from "@auction/ui";
import { InlineTextLink, type InlineTextLinkProps } from "@auction/ui/lax/inline-text-link";
import Link from "next/link";

export type ShopInlineLinkProps = Omit<InlineTextLinkProps, "Link"> & {
  /** Render a plain `<a>` instead of `next/link` (no client routing or prefetch). */
  plain?: boolean;
};

/** Hrefs next/link should not handle: other schemes (mailto:, tel:, https:) and protocol-relative URLs. */
const NON_ROUTE_HREF = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/**
 * A link set inside a sentence: the kit's underline, hover line and focus ring on `next/link`,
 * in Shop's link colour (`--color-link`, the product accent) rather than the sentence's own ink.
 *
 * Downloads, `mailto:`/`tel:`/external URLs and `plain` links render a plain anchor, so a route
 * handler (such as an invoice PDF) is never prefetched or client-routed.
 */
export function ShopInlineLink({ className, plain, ...props }: ShopInlineLinkProps) {
  const useAnchor = plain || props.download !== undefined || NON_ROUTE_HREF.test(props.href);
  return (
    <InlineTextLink
      {...(useAnchor ? {} : { Link })}
      className={cn("text-link", className)}
      {...props}
    />
  );
}
