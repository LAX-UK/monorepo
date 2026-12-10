import type * as React from "react";
import { cn } from "../lib/utils.js";
import { type LinkComponent, PlainLink } from "./link.js";
import { textLinkInlineClass } from "./styles.js";

export type InlineTextLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  /** The app's link component (e.g. `next/link`); a plain anchor when left out. */
  Link?: LinkComponent | React.ElementType;
};

/**
 * A link set inside a sentence (`textLinkInlineClass`): the kit's underline, hover line and focus
 * ring, with the sentence's own size, weight and colour, wrapping as plain inline text. For a
 * stand-alone link or "View all", use `TextLink`. Safe to render from a server component.
 */
export function InlineTextLink({
  href,
  Link = PlainLink,
  className,
  children,
  ...anchor
}: InlineTextLinkProps) {
  const Component = Link as React.ElementType;
  return (
    <Component href={href} className={cn(textLinkInlineClass, className)} {...anchor}>
      {children}
    </Component>
  );
}
