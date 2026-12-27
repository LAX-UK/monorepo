"use client";

import type { ReactNode } from "react";
import { Count } from "../../lax/count-badge.js";
import { filterChipClass } from "../../lax/filter-chip-class.js";
import { FilterChip } from "../../lax/filter-chip.js";
import { cn } from "../../lib/utils.js";
import { ScrollRowWithArrows } from "./scroll-row-arrows.js";

export type FilterRowLinkItem = {
  id: string;
  label: ReactNode;
  href: string;
  active?: boolean;
  /** How many results the choice holds; drawn as the kit count, as on the filter button. */
  badge?: number;
};

export type FilterRowToggleItem = {
  id: string;
  label: ReactNode;
  selected?: boolean;
  pending?: boolean;
  disabled?: boolean;
};

export type FilterRowProps =
  | {
      mode: "link";
      items: readonly FilterRowLinkItem[];
      label: string;
      className?: string;
      /** Optional link renderer (e.g. Next.js Link) */
      renderLink?: (props: {
        href: string;
        className: string;
        children: ReactNode;
        "aria-current"?: "page";
      }) => ReactNode;
    }
  | {
      mode: "toggle";
      items: readonly FilterRowToggleItem[];
      label: string;
      className?: string;
      onToggle?: (id: string) => void;
    };

/** Unified filter chip row — URL links or controlled toggles. */
export function FilterRow(props: FilterRowProps) {
  const { label, className } = props;

  return (
    <fieldset
      className={cn(
        "flex min-w-0 flex-col gap-2 border-0 p-0 sm:flex-row sm:flex-wrap sm:items-center",
        className,
      )}
    >
      <legend className="sr-only">{label}</legend>
      <ScrollRowWithArrows className="-mx-1 flex gap-2 px-1 pb-0.5 sm:flex-wrap sm:overflow-visible">
        {props.mode === "link"
          ? props.items.map((item) => {
              const classNameChip = cn(filterChipClass({ selected: item.active }), "gap-2");
              const content = (
                <>
                  <span>{item.label}</span>
                  {item.badge !== undefined ? <Count value={item.badge} tone="attention" /> : null}
                </>
              );

              if (props.renderLink) {
                return (
                  <span key={item.id} className="shrink-0">
                    {props.renderLink({
                      href: item.href,
                      className: classNameChip,
                      children: content,
                      ...(item.active ? { "aria-current": "page" as const } : {}),
                    })}
                  </span>
                );
              }

              return (
                <a
                  key={item.id}
                  href={item.href}
                  aria-current={item.active ? "page" : undefined}
                  className={classNameChip}
                >
                  {content}
                </a>
              );
            })
          : props.items.map((item) => (
              <FilterChip
                key={item.id}
                {...(item.selected !== undefined ? { selected: item.selected } : {})}
                {...(item.pending !== undefined ? { pending: item.pending } : {})}
                {...(item.disabled !== undefined ? { unavailable: item.disabled } : {})}
                className="shrink-0"
                onClick={() => props.onToggle?.(item.id)}
              >
                {item.label}
              </FilterChip>
            ))}
      </ScrollRowWithArrows>
    </fieldset>
  );
}
