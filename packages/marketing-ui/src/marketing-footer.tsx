import { MARKETING_PAGE_GUTTER_X } from "@auction/branding";
import { cn } from "@auction/ui";
import type { ReactNode } from "react";
import {
  MARKETING_FOOTER_LINK_CLASS,
  MARKETING_FOOTER_LIST_CLASS,
} from "./marketing-footer-link.js";
import { FOOTER_HEADING_CLASS, MarketingFooterSection } from "./marketing-footer-section.js";

export type MarketingFooterColumn = {
  id: string;
  title: string;
  links: ReadonlyArray<{ label: string; href: string }>;
  /**
   * A ready-made list that replaces `links`, for a column whose links depend on the visitor and so
   * are drawn in the browser. Give it the same `ul` markup as the default list
   * (`MARKETING_FOOTER_LIST_CLASS`, links in `MARKETING_FOOTER_LINK_CLASS`).
   */
  list?: ReactNode;
  /** Non-link status line after the links (e.g. "Sign-in status unavailable"). */
  note?: string;
};

export type MarketingFooterLink = { label: string; href: string };

export type MarketingFooterProps = {
  logo: ReactNode;
  columns: ReadonlyArray<MarketingFooterColumn>;
  socials?: ReactNode;
  copyright: ReactNode;
  className?: string;
  headingId?: string;
  /**
   * Defaults to a plain anchor; storefronts pass Next.js `Link`, drawn with
   * `MARKETING_FOOTER_LINK_CLASS` so every footer link looks and behaves the same.
   */
  renderLink?: (link: MarketingFooterLink) => ReactNode;
};

/**
 * One desktop row: the columns plus the Connect column when socials are present. Seven columns are
 * a full row only from 1280px; below that they wrap onto a second row.
 */
const DESKTOP_GRID_COLUMNS: Record<number, string> = {
  1: "lg:grid-cols-1",
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "lg:grid-cols-5",
  6: "lg:grid-cols-6",
  7: "lg:grid-cols-4 xl:grid-cols-7",
};

export function MarketingFooter({
  logo,
  columns,
  socials,
  copyright,
  className,
  headingId = "marketing-footer-heading",
  renderLink,
}: MarketingFooterProps) {
  return (
    <footer
      className={cn("w-full bg-lax-footer-bg [--color-on-surface:var(--lax-footer-fg)]", className)}
      aria-labelledby={headingId}
    >
      <h2 id={headingId} className="sr-only">
        Site footer
      </h2>
      <div
        className={cn(
          "mx-auto flex max-w-[var(--container-max,90rem)] flex-col gap-12 py-12",
          MARKETING_PAGE_GUTTER_X,
        )}
      >
        <div className="flex items-center">{logo}</div>
        <div
          className="h-px w-full max-w-[var(--container-inner,86rem)] bg-lax-footer-line"
          aria-hidden
        />
        <div
          className={cn(
            "grid max-w-[var(--container-inner,86rem)] grid-cols-1 gap-x-8 gap-y-0 sm:grid-cols-2 sm:gap-y-12 md:grid-cols-3",
            DESKTOP_GRID_COLUMNS[Math.min(columns.length + (socials ? 1 : 0), 7)],
          )}
        >
          {columns.map((column) => (
            <MarketingFooterSection
              key={column.id}
              headingId={`${headingId}-${column.id}`}
              title={column.title}
            >
              {column.list ?? (
                <ul className={MARKETING_FOOTER_LIST_CLASS}>
                  {column.links.map((link) => (
                    <li key={link.href}>
                      {renderLink ? (
                        renderLink(link)
                      ) : (
                        <a href={link.href} className={MARKETING_FOOTER_LINK_CLASS}>
                          {link.label}
                        </a>
                      )}
                    </li>
                  ))}
                  {column.note ? (
                    <li>
                      <span className="font-footer-links text-base leading-6 text-lax-footer-muted pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
                        {column.note}
                      </span>
                    </li>
                  ) : null}
                </ul>
              )}
            </MarketingFooterSection>
          ))}
          {socials ? (
            <div className="pt-8 sm:pt-0">
              <h3 className={FOOTER_HEADING_CLASS}>Connect</h3>
              <div className="mt-4">{socials}</div>
            </div>
          ) : null}
        </div>
        <div
          className="h-px w-full max-w-[var(--container-inner,86rem)] bg-lax-footer-line"
          aria-hidden
        />
        <p className="font-supporting text-sm text-lax-footer-muted">{copyright}</p>
      </div>
    </footer>
  );
}
