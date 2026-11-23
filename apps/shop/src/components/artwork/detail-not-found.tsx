import { ArtworkDetailState } from "@/components/artwork/artwork-detail-state";
import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import Link from "next/link";

/**
 * The not-found copy for Shop's archive pages, in the family's 404 voice ("We can’t find that
 * artist", as Bid says it) with a way to browse the full list (CSW-62).
 */
export const DETAIL_NOT_FOUND_COPY = {
  artist: {
    title: "We can’t find that artist",
    description: "They may have moved or no longer be shown. Try the full list of artists.",
    browse: { href: "/artists", label: "Browse artists" },
  },
  category: {
    title: "We can’t find that category",
    description: "It may have moved or no longer be shown. Try the full list of categories.",
    browse: { href: "/categories", label: "Browse categories" },
  },
} as const;

export type DetailNotFoundKind = keyof typeof DETAIL_NOT_FOUND_COPY;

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
        <Link href={copy.browse.href} className={cn("shop-inline-link", FOCUS_RING)}>
          {copy.browse.label}
        </Link>
      }
    />
  );
}
