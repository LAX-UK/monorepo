import { cn } from "@auction/ui/lib/utils";
import Link from "next/link";

/** Says where a cover picture comes from, e.g. the lot it shows. A link when it has an address. */
export type MarketingPageTitleCredit = {
  text: string;
  href?: string;
};

const PLACEMENT = {
  /** Over the bottom corner of a photo band. */
  photo:
    "absolute inset-x-4 bottom-4 text-center text-[color:var(--color-hero-foreground,#fff)] md:inset-x-auto md:right-10 md:bottom-[18px] md:text-right",
  /** Under the object on its mat. */
  object: "text-center text-on-surface-variant md:text-right",
} as const;

/**
 * Small type on a photograph has only the 40% hero scrim behind it, which leaves white on a pale
 * picture near 2.9:1. A local 30% black behind the words alone lifts it past 4.5:1 and leaves the
 * picture's own scrim as it is.
 */
const PHOTO_TEXT_SCRIM = "rounded-sm bg-black/30 px-2 py-0.5 [box-decoration-break:clone]";

export function TitleCredit({
  credit,
  placement,
}: {
  credit: MarketingPageTitleCredit;
  placement: keyof typeof PLACEMENT;
}) {
  const Tag = placement === "object" ? "figcaption" : "p";
  const words = credit.href ? (
    <Link
      href={credit.href}
      className="underline underline-offset-[3px] hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
    >
      {credit.text}
    </Link>
  ) : (
    credit.text
  );
  return (
    <Tag data-title-credit="" className={cn("font-body text-xs leading-5", PLACEMENT[placement])}>
      {placement === "photo" ? <span className={PHOTO_TEXT_SCRIM}>{words}</span> : words}
    </Tag>
  );
}
