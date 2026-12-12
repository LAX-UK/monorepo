import { DisplayHeading } from "@auction/ui/components/typography";
import { cn } from "@auction/ui/lib/utils";
import { type ReactNode, useId } from "react";

type Props = {
  title: string;
  /** Anchor for links into the section (`/about#registration`). */
  id?: string;
  children: ReactNode;
  /** `prose` (default) sets text at a readable measure; `wide` lets a grid or cards use the width. */
  layout?: "prose" | "wide";
  className?: string;
};

/** One titled section of an information page: a kit section heading over its content. */
export function InfoSection({ title, id, children, layout = "prose", className }: Props) {
  const headingId = useId();
  return (
    <section id={id} aria-labelledby={headingId} className={cn("scroll-mt-28", className)}>
      <DisplayHeading as="h2" id={headingId} size="section" className="text-on-surface">
        {title}
      </DisplayHeading>
      <div
        className={cn(
          "mt-4 flex flex-col gap-4 font-body text-base leading-7 text-on-surface-variant",
          layout === "prose" && "max-w-[65ch]",
        )}
      >
        {children}
      </div>
    </section>
  );
}
