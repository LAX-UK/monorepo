import { cn } from "@auction/ui";
import { InlineTextLink, type InlineTextLinkProps } from "@auction/ui/lax/inline-text-link";
import Link from "next/link";

/**
 * A link set inside a sentence: the kit's underline, hover line and focus ring on `next/link`,
 * in Shop's link colour (`--color-link`, the product accent) rather than the sentence's own ink.
 */
export function ShopInlineLink({ className, ...props }: Omit<InlineTextLinkProps, "Link">) {
  return <InlineTextLink Link={Link} className={cn("text-link", className)} {...props} />;
}
