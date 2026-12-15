import { cn } from "@auction/ui/lib/utils";
import { type ReactNode, useId } from "react";

/**
 * The reading column: one 65ch measure, centred, so the text shares an axis with the centred
 * page title. Full width (with the page gutters) on a phone, where 65ch is wider than the screen.
 */
export const INFO_READING_COLUMN = "mx-auto w-full max-w-[65ch]";

/** The kit's prose heading scale (the legal pages' section heading), not the display scale. */
const PROSE_HEADING =
  "font-headline text-[1.375rem] font-semibold leading-[1.3] tracking-[-0.01em] text-on-surface";

type Props = {
  title: string;
  /** Anchor for links into the section (`/about#registration`). */
  id?: string;
  children: ReactNode;
  /** `prose` (default) sets the section in the centred reading column; `wide` lets a grid or cards use the width. */
  layout?: "prose" | "wide";
  className?: string;
};

/** One titled section of an information page: a kit section heading over its content. */
export function InfoSection({ title, id, children, layout = "prose", className }: Props) {
  const headingId = useId();
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn("scroll-mt-28", layout === "prose" && INFO_READING_COLUMN, className)}
    >
      <h2 id={headingId} className={PROSE_HEADING}>
        {title}
      </h2>
      <div className="mt-4 flex flex-col gap-4 font-body text-base leading-7 text-on-surface-variant">
        {children}
      </div>
    </section>
  );
}
