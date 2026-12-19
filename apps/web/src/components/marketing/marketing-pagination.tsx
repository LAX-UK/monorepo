import { Button } from "@auction/ui/lax/button";
import type { LinkProps } from "@auction/ui/lax/link";
import { Pagination } from "@auction/ui/lax/pagination";
import { TextLink } from "@auction/ui/lax/text-link";
import { cn } from "@auction/ui/lib/utils";
import { type ReactElement, type ReactNode, cloneElement, isValidElement } from "react";

export type MarketingPaginationPage = {
  page: number;
  href: string;
  current?: boolean;
};

type RenderLinkProps = {
  href: string;
  className?: string;
  children: ReactNode;
  "aria-current"?: "page";
};

export type MarketingPaginationProps = {
  "aria-label"?: string;
  className?: string;
  /** Previous link: pass a `null` href when there is no previous page. */
  prev: { label?: ReactNode; href: string | null };
  /** Next link: pass a `null` href when there is no next page. */
  next: { label?: ReactNode; href: string | null };
  /** The page links in the window around the current page; empty for a previous/next-only bar. */
  pages: readonly MarketingPaginationPage[];
  /** The last page, when it is not in the window. */
  trailingPage?: { page: number; href: string };
  /** Kept for callers: the kit row draws its own gaps. */
  showEllipsis?: boolean;
  /** The address of any page, for the first page the window leaves out. */
  getPageHref?: (page: number) => string;
  /** Renders a link (the router's `Link`); a plain `<a>` by default. */
  renderLink?: (props: RenderLinkProps) => ReactElement;
};

const formatPage = (page: number) => String(page).padStart(2, "0");

function defaultRenderLink({
  href,
  className,
  children,
  "aria-current": current,
}: RenderLinkProps) {
  return (
    <a href={href} className={className} aria-current={current}>
      {children}
    </a>
  );
}

/** A previous/next label that is plain text (the kit draws its own arrows); otherwise the default. */
function labelText(label: ReactNode, fallback: string): string {
  return typeof label === "string" ? label : fallback;
}

/**
 * Landmark pagination on the kit's `Pagination`: pages are real links (so each can be opened and
 * crawled), a step with nowhere to go is a disabled button, and the current page is
 * `aria-current="page"`. Numbers read "01". With no `pages` (a results bar that does not know the
 * total) only previous and next are drawn.
 */
export function MarketingPagination({
  "aria-label": ariaLabel = "Pagination",
  className,
  prev,
  next,
  pages,
  trailingPage,
  getPageHref,
  renderLink = defaultRenderLink,
}: MarketingPaginationProps) {
  const Link = ({
    href,
    className: linkClass,
    children,
    "aria-current": current,
    "aria-label": label,
  }: LinkProps) => {
    const link = renderLink({
      href,
      children,
      ...(linkClass ? { className: linkClass } : {}),
      ...(current === "page" ? { "aria-current": "page" as const } : {}),
    });
    return label && isValidElement(link)
      ? cloneElement(link as ReactElement<{ "aria-label"?: string }>, { "aria-label": label })
      : link;
  };

  if (pages.length === 0) {
    return (
      <nav aria-label={ariaLabel} className={cn(className)}>
        <ul className="flex items-center justify-center gap-6">
          {[
            { side: prev, text: labelText(prev.label, "Previous") },
            { side: next, text: labelText(next.label, "Next") },
          ].map(({ side, text }) => (
            <li key={text}>
              {side.href ? (
                <TextLink href={side.href} Link={Link}>
                  {text}
                </TextLink>
              ) : (
                <Button type="button" variant="ghost" disabled>
                  {text}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </nav>
    );
  }

  const current = pages.find((p) => p.current)?.page ?? pages[0]?.page ?? 1;
  const pageCount = Math.max(trailingPage?.page ?? 0, ...pages.map((p) => p.page));
  const known = new Map<number, string>(pages.map((p) => [p.page, p.href]));
  if (trailingPage) known.set(trailingPage.page, trailingPage.href);
  const hrefFor = (page: number): string | null => {
    if (page === current - 1 && !prev.href) return null;
    if (page === current - 1) return prev.href;
    if (page === current + 1 && !next.href) return null;
    if (page === current + 1) return next.href;
    return known.get(page) ?? (getPageHref ? getPageHref(page) : null);
  };

  return (
    <Pagination
      page={current}
      pageCount={pageCount}
      hrefFor={hrefFor}
      linkComponent={Link}
      formatPage={formatPage}
      previousLabel={labelText(prev.label, "Previous")}
      nextLabel={labelText(next.label, "Next")}
      label={ariaLabel}
      {...(className ? { className } : {})}
    />
  );
}
