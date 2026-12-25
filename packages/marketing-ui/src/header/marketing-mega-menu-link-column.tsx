import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import Link from "next/link";
import { useId } from "react";

/** The panel's link style, the same as the links the header bar draws itself. */
const COLUMN_LINK_CLASS = cn(
  "rounded-sm font-body text-sm font-medium text-brand-900 underline-offset-4 transition-colors hover:underline motion-reduce:transition-none dark:text-on-surface",
  FOCUS_RING,
);

export type MarketingMegaMenuLinkColumnProps = {
  /** The column's heading; it also names the list. */
  title: string;
  links: readonly { href: string; label: string }[];
};

/**
 * A titled column of panel links for a server-drawn `aside`, in the width of the panel's Browse
 * column. It has no client code. Its links carry `data-megamenu-link`, so the panel's one click
 * handler closes the menu for them and Up and Down step through them with the tiles. With no links
 * it draws nothing.
 */
export function MarketingMegaMenuLinkColumn({ title, links }: MarketingMegaMenuLinkColumnProps) {
  const headingId = useId();
  if (links.length === 0) return null;
  return (
    <div className="header-megamenu__browse" data-testid="mega-menu-link-column">
      <h3 id={headingId} className="font-label text-xs font-semibold text-on-surface-variant">
        {title}
      </h3>
      <ul
        aria-labelledby={headingId}
        className="flex w-[max-content] max-w-xl flex-col gap-3 self-start"
      >
        {links.map((link) => (
          <li key={`${link.label}-${link.href}`}>
            <Link href={link.href} data-megamenu-link className={COLUMN_LINK_CLASS}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
