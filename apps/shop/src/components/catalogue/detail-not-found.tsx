import { ArtworkDetailState } from "@/components/artwork/artwork-detail-state";
import { DETAIL_NOT_FOUND_COPY, type DetailNotFoundKind } from "@/content/catalogue-not-found-copy";
import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import Link from "next/link";

/** An artist or category address that matches nothing: says so and links to the full list. */
export function DetailNotFound({ kind }: { kind: DetailNotFoundKind }) {
  const copy = DETAIL_NOT_FOUND_COPY[kind];
  return (
    <ArtworkDetailState
      illustration="ticket"
      eyebrow="Not found"
      title={copy.title}
      description={copy.description}
      actions={
        <Link
          href={copy.browse.href}
          className={cn("shop-inline-link shop-detail__action", FOCUS_RING)}
        >
          {copy.browse.label}
        </Link>
      }
    />
  );
}
