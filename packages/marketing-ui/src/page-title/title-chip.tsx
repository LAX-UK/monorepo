import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

export type MarketingPageTitleChip = {
  label: string;
  /** Omit for a static tag. */
  href?: string;
};

/**
 * The outlined tag's own classes. They are the kit badge's outline look, written out here because
 * the badge pulls the whole Radix package into every page that shows a title (a server component
 * importing it makes each Radix component a client module of the page).
 */
const CHIP_BASE =
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap border";

/** A small outlined tag under the title. On a picture it takes the band's own colour. */
export function TitleChip({ chip, onMedia }: { chip: MarketingPageTitleChip; onMedia: boolean }) {
  const className = cn(
    CHIP_BASE,
    "h-8 rounded-[4px] bg-transparent px-4 font-body text-xs font-normal leading-[18px]",
    onMedia
      ? "border-[color-mix(in_srgb,currentColor_70%,transparent)] text-inherit"
      : "border-outline-variant text-on-surface",
  );
  if (!chip.href) {
    return (
      <span data-slot="badge" data-variant="outline" className={className}>
        {chip.label}
      </span>
    );
  }
  return (
    <Link
      href={chip.href}
      data-slot="badge"
      data-variant="outline"
      className={cn(
        className,
        // 32px chip per Figma; the pseudo-element extends the hit area to 44px.
        "relative overflow-visible after:absolute after:-inset-y-1.5 after:inset-x-0 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
      )}
    >
      {chip.label}
    </Link>
  );
}
