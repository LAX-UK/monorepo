import { ChevronRight, ExternalLinkIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/utils.js";
import { type LinkComponent, PlainLink } from "./link.js";
import { textLinkClass } from "./styles.js";

export type TextLinkProps = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  /** The app's link component (e.g. `next/link`); a plain anchor when left out. */
  Link?: LinkComponent | React.ElementType;
  /** Adds the 16px chevron that marks a list's "View all". */
  chevron?: boolean;
  prefetch?: boolean;
  /** Opens in a new tab: adds the external icon and a spoken note, and sets `target` and `rel`. */
  external?: boolean;
};

/**
 * The LAX text link: ink and underlined (`textLinkClass`), for running text, "View all" and
 * inline actions. Safe to render from a server component. Anchor attributes pass through.
 */
export function TextLink({
  href,
  Link = PlainLink,
  chevron = false,
  className,
  children,
  prefetch,
  external = false,
  ...anchor
}: TextLinkProps) {
  const Component = Link as React.ElementType;
  return (
    <Component
      href={href}
      className={cn(textLinkClass, className)}
      {...(prefetch === undefined ? {} : { prefetch })}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      {...anchor}
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">{children}</span>
      {external ? (
        <>
          <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden />
          <span className="sr-only"> (opens in a new tab)</span>
        </>
      ) : null}
      {chevron ? <ChevronRight aria-hidden /> : null}
    </Component>
  );
}
