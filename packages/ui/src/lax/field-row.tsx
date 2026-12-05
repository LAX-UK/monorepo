"use client";

import * as React from "react";
import { cn } from "../lib/utils.js";

export const FieldRowContext = React.createContext(false);

/** Whether the field is placed in a `FieldRow` (it then draws its parts on the row's grid). */
export function useInFieldRow(): boolean {
  return React.useContext(FieldRowContext);
}

export type FieldRowProps = {
  /** Columns once the row has room; narrower, the fields stack. Uneven spans: `sm:col-span-2` on a Field's `className`. */
  columns?: 2 | 3 | 4;
  /** The breakpoint where the columns begin; `base` keeps them at every width (a from/to pair). */
  from?: "base" | "sm" | "md" | "lg";
  /** Space between fields in Tailwind steps (2 = 8px, 3 = 12px, 4 = 16px, 5 = 20px, 6 = 24px). */
  gap?: 2 | 3 | 4 | 5 | 6;
  className?: string;
  children: React.ReactNode;
};

/**
 * Fields side by side. Put `Field`s directly inside: their labels, hints, controls and errors
 * share grid rows, so one field's hint or error never pushes its neighbour's control out of line
 * (see field-row.css). Use this, not a `grid-cols-*` wrapper, wherever fields share a row.
 */
export function FieldRow({
  columns = 2,
  from = "sm",
  gap = 4,
  className,
  children,
}: FieldRowProps) {
  return (
    <FieldRowContext.Provider value>
      <div className={cn("flow-root", className)}>
        <div
          data-from={from}
          className="lax-field-row"
          style={
            {
              "--lax-row-columns": columns,
              "--lax-row-gap": `${gap * 0.25}rem`,
            } as React.CSSProperties
          }
        >
          {children}
        </div>
      </div>
    </FieldRowContext.Provider>
  );
}
