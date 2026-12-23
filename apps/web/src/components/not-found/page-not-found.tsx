import { MediaPlaceholder } from "@/components/ui/media-placeholder";
import { MarketingNotFound } from "@auction/marketing-ui/marketing-not-found";
import Link from "next/link";
import { NOT_FOUND_COPY, type NotFoundKind } from "./not-found-copy";

/**
 * Bid's not-found page: the family layout, with Bid's words and routes. The shell owns the page's
 * main landmark, so this is a section of it with the page's h1. Under the public site's fixed
 * header it clears the header; elsewhere (`belowSiteHeader={false}`) it starts at the top.
 */
export function PageNotFound({
  kind,
  belowSiteHeader = true,
}: {
  kind: NotFoundKind;
  belowSiteHeader?: boolean;
}) {
  const copy = NOT_FOUND_COPY[kind];
  return (
    <MarketingNotFound
      {...(belowSiteHeader ? { className: "pt-[var(--header-height)]" } : {})}
      Link={Link}
      illustration={copy.illustration}
      title={copy.title}
      description={copy.description}
      links={copy.links}
      {...(kind === "lot"
        ? { plate: <MediaPlaceholder label="Lot not found" tone="auto" fill /> }
        : {})}
      {...(copy.search
        ? {
            search: {
              action: "/search",
              label: "Search by artist, title or sale",
            },
          }
        : {})}
    />
  );
}
