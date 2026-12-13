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
    "absolute inset-x-4 bottom-4 text-center text-[color:var(--color-hero-foreground,#fff)]/85 md:inset-x-auto md:right-10 md:bottom-[18px] md:text-right",
  /** Under the object on its mat. */
  object: "text-center text-on-surface-variant md:text-right",
} as const;

export function TitleCredit({
  credit,
  placement,
}: {
  credit: MarketingPageTitleCredit;
  placement: keyof typeof PLACEMENT;
}) {
  const Tag = placement === "object" ? "figcaption" : "p";
  return (
    <Tag data-title-credit="" className={cn("font-body text-xs leading-5", PLACEMENT[placement])}>
      {credit.href ? (
        <Link
          href={credit.href}
          className="underline underline-offset-[3px] hover:no-underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
        >
          {credit.text}
        </Link>
      ) : (
        credit.text
      )}
    </Tag>
  );
}
