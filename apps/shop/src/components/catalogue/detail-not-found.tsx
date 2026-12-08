import { DETAIL_NOT_FOUND_COPY, type DetailNotFoundKind } from "@/content/catalogue-not-found-copy";
import { MarketingDetailShell, MarketingNotFound } from "@auction/marketing-ui";
import Link from "next/link";

/** An artist or category address that matches nothing: says so and links to the full list. */
export function DetailNotFound({ kind }: { kind: DetailNotFoundKind }) {
  const copy = DETAIL_NOT_FOUND_COPY[kind];
  return (
    <MarketingDetailShell wrapChildren={false}>
      <MarketingNotFound
        Link={Link}
        illustration="ticket"
        title={copy.title}
        description={copy.description}
        links={[copy.browse, { href: "/artworks", label: "Browse editions" }]}
      />
    </MarketingDetailShell>
  );
}
