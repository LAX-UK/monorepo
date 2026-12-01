"use client";

import type { ReactNode } from "react";
import { filterChipClass } from "../../lax/filter-chip-class.js";
import { FilterChip } from "../../lax/filter-chip.js";
import { cn } from "../../lib/utils.js";
import { ScrollRow } from "./scroll-row.js";

export type FilterRowLinkItem = {
  id: string;
  label: ReactNode;
  href: string;
  active?: boolean;
  badge?: ReactNode;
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
      <ScrollRow className="-mx-1 flex gap-2 px-1 pb-0.5 sm:flex-wrap sm:overflow-visible">
        {props.mode === "link"
          ? props.items.map((item) => {
              const classNameChip = cn(filterChipClass({ selected: item.active }), "gap-2");
              const content = (
                <>
                  <span>{item.label}</span>
                  {item.badge !== undefined ? (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px]",
                        item.active
                          ? "bg-primary text-on-primary"
                          : "bg-surface-container-high text-on-surface-variant",
                      )}
                    >
                      {item.badge}
                    </span>
                  ) : null}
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
      </ScrollRow>
    </fieldset>
  );
}
