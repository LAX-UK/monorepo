import type { ReactNode } from "react";
import { ListCard } from "./list-card.js";

/**
 * One group of a settings page: an h2 label, a `ListCard` of the rows and an optional note under
 * it. The section is named by its label (`aria-labelledby`), and the label's id is `${id}-heading`.
 * Rows are `li` elements.
 */
export function SettingsGroup({
  id,
  label,
  footer,
  children,
}: {
  id: string;
  label: string;
  /** A short note under the card. */
  footer?: ReactNode;
  /** The rows: `li` elements. */
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-4">
          <h2 id={`${id}-heading`} className="font-headline text-xl font-semibold text-on-surface">
            {label}
          </h2>
        </div>
      </div>
      <ListCard>{children}</ListCard>
      {footer ? <p className="text-xs text-on-surface-variant">{footer}</p> : null}
    </section>
  );
}
