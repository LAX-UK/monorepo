import { cn } from "../lib/utils.js";

/**
 * A card's header: the title at 16px/600 on the left and at most one text link on the right.
 * The card supplies the border; the header sits 16px from the top and 20px from the sides
 * (16px on a phone). The link shows only when it has both an address and a label.
 */
export function CardHeader({
  id,
  title,
  linkHref,
  linkLabel,
}: {
  /** Names the card: the card's `aria-labelledby` points here. */
  id: string;
  title: string;
  linkHref?: string;
  linkLabel?: string;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-4 pt-4 pb-3", "px-4 sm:px-5")}>
      <h2 id={id} className="font-headline text-base font-semibold text-on-surface">
        {title}
      </h2>
      {linkHref && linkLabel ? (
        <a
          href={linkHref}
          className="-my-2 inline-flex items-center rounded-sm py-2 text-sm font-medium text-on-surface underline underline-offset-[3px]"
        >
          {linkLabel}
        </a>
      ) : null}
    </div>
  );
}
