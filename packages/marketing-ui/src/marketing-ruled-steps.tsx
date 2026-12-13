import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import Link from "next/link";
import type { ComponentType, ReactNode } from "react";

type RuledStepLinkProps = { href: string; className?: string; children: ReactNode };

export type MarketingRuledStep = {
  title: string;
  /** One or two short lines. */
  body: string;
  /** An optional single text link under the body. */
  link?: { label: string; href: string };
};

export type MarketingRuledStepsProps = {
  /** Two to four steps read best; more wrap onto further rows of four. */
  steps: readonly MarketingRuledStep[];
  /** The step headings' level, one below the section's own heading. */
  headingLevel?: 2 | 3 | 4;
  /** Names the list for assistive technology, e.g. "How it works". */
  "aria-label"?: string;
  linkAs?: ComponentType<RuledStepLinkProps>;
  className?: string;
  "data-testid"?: string;
};

/** Desktop column count: three or four, or two when there are only two steps. */
export function ruledStepsColumns(count: number): 2 | 3 | 4 {
  if (count >= 4) return 4;
  return count === 3 ? 3 : 2;
}

/**
 * The vertical rule is a pseudo-element half a gap to the left of a step, shown on every step
 * that does not start a row. Tablet is two columns; the desktop count follows the step count.
 */
const COLUMN_LAYOUT = {
  2: "md:grid-cols-2 md:even:*:before:block",
  3: "md:grid-cols-2 lg:grid-cols-3 md:max-lg:even:*:before:block lg:[&>*:not(:nth-child(3n+1))]:before:block",
  4: "md:grid-cols-2 lg:grid-cols-4 md:max-lg:even:*:before:block lg:[&>*:not(:nth-child(4n+1))]:before:block",
} as const;

/**
 * Steps in ruled columns: a large numeral, a short heading and a line or two, separated by thin
 * vertical rules (`--lax-line`). No cards, borders or icons. Columns from `md` (two on a
 * tablet, three or four on a desktop); on a phone the steps stack with a horizontal rule between.
 *
 * An ordered list, so assistive technology counts the steps; the visual numeral is hidden from it.
 * A server component.
 */
export function MarketingRuledSteps({
  steps,
  headingLevel = 3,
  "aria-label": ariaLabel,
  linkAs: LinkComponent = Link,
  className,
  "data-testid": testId = "marketing-ruled-steps",
}: MarketingRuledStepsProps) {
  if (steps.length === 0) return null;
  const Heading = `h${headingLevel}` as const;
  return (
    <ol
      aria-label={ariaLabel}
      className={cn(
        "m-0 grid list-none grid-cols-1 gap-x-8 gap-y-8 p-0 md:gap-y-10",
        COLUMN_LAYOUT[ruledStepsColumns(steps.length)],
        className,
      )}
      data-testid={testId}
    >
      {steps.map((step, index) => (
        <li
          key={step.title}
          className={cn(
            "relative flex min-w-0 flex-col gap-3 border-t border-lax-line pt-8 first:border-t-0 first:pt-0",
            "md:border-t-0 md:pt-0",
            "before:absolute before:inset-y-0 before:-left-4 before:hidden before:w-px before:bg-lax-line before:content-['']",
          )}
        >
          <span
            aria-hidden
            className="font-lax-display text-lax-28 font-medium leading-none tabular-nums text-lax-muted"
          >
            {String(index + 1).padStart(2, "0")}
          </span>
          <Heading className="m-0 font-lax-display text-lax-18 font-semibold text-lax-fg">
            {step.title}
          </Heading>
          <p className="m-0 max-w-[36ch] font-lax text-lax-14 text-lax-muted">{step.body}</p>
          {step.link ? (
            <LinkComponent
              href={step.link.href}
              className={cn(
                "w-fit rounded-sm font-lax text-lax-14 font-medium text-lax-fg underline underline-offset-4 hover:decoration-2",
                FOCUS_RING,
              )}
            >
              {step.link.label}
            </LinkComponent>
          ) : null}
        </li>
      ))}
    </ol>
  );
}
