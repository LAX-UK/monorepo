import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import type { ReactNode } from "react";
import type { MarketingFooterLink } from "./marketing-footer.js";

export type MarketingCompactFooterProps = {
  /** Who runs the product, e.g. `productCopyrightLine("bid")`. */
  copyright: ReactNode;
  /** Privacy, Terms, Cookie settings, Help: in that order where the product has them. */
  links: ReadonlyArray<MarketingFooterLink>;
  /** Defaults to a plain anchor; products pass their `Link` or a cookie settings button. */
  renderLink?: (link: MarketingFooterLink, className: string) => ReactNode;
  /** Names the links' landmark. */
  label?: string;
  className?: string;
};

/** A compact footer link: always underlined, and a 44px row, as on the sign-in pages. */
export const MARKETING_COMPACT_FOOTER_LINK_CLASS = cn(
  "inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 hover:text-on-surface",
  FOCUS_RING,
);

/**
 * The footer for pages with no room for the full one (a workspace, a task or sign-in): the
 * copyright line, then the legal and help links. It draws as LAX Account's sign-in footer and the
 * hosted sign-in footer do, so every compact footer in the family is the same (UX audit IDS-37).
 */
export function MarketingCompactFooter({
  copyright,
  links,
  renderLink,
  label = "Legal and help",
  className,
}: MarketingCompactFooterProps) {
  return (
    <footer
      className={cn(
        "flex flex-wrap items-center gap-x-6 gap-y-2 pt-4 pb-8 text-xs text-on-surface-variant",
        className,
      )}
    >
      <p className="m-0">{copyright}</p>
      {links.length > 0 ? (
        <nav aria-label={label}>
          <ul className="m-0 flex list-none flex-wrap gap-x-6 gap-y-0 p-0">
            {links.map((link) => (
              <li key={link.href}>
                {renderLink ? (
                  renderLink(link, MARKETING_COMPACT_FOOTER_LINK_CLASS)
                ) : (
                  <a href={link.href} className={MARKETING_COMPACT_FOOTER_LINK_CLASS}>
                    {link.label}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </footer>
  );
}
