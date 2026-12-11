import type * as React from "react";
import { cn } from "../lib/utils.js";
import { Skeleton } from "./skeleton.js";

/**
 * The shape of the page that is loading:
 *  - `grid`: a title, an optional toolbar and a grid of cards with a picture (a catalogue).
 *  - `table`: a title, an optional toolbar and a table (a list).
 *  - `detail`: a picture beside a column of text (one work, one lot, a checkout summary).
 *  - `split`: a main column and a narrower one, each a stack of panels (a form with its summary).
 *  - `dashboard`: a title, a row of figures and two columns of panels (a home screen).
 */
export type PageSkeletonVariant = "grid" | "table" | "detail" | "split" | "dashboard";

export type PageSkeletonProps = {
  variant?: PageSkeletonVariant;
  /** Names what is loading for assistive technology ("Loading artworks"). */
  label?: string;
  /** A row of controls under the title, for `grid` and `table`. */
  toolbar?: boolean;
  className?: string;
};

const CARDS = ["a", "b", "c", "d", "e", "f"] as const;
const FIGURES = ["a", "b", "c", "d"] as const;
const FIELDS = ["a", "b", "c"] as const;

/** A work's place: the still paper mat, with the pulsing shape of a print inside it. */
function Mat({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("block overflow-hidden rounded-lax-menu bg-lax-paper p-[12%]", className)}
    >
      <Skeleton shape="block" className="size-full" />
    </span>
  );
}

function Toolbar() {
  return (
    <div className="flex gap-3">
      {FIELDS.map((key) => (
        <Skeleton key={key} shape="block" className="h-lax-control-md w-32" />
      ))}
    </div>
  );
}

function Title() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-8 w-56 max-w-full" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
  );
}

const LAYOUT: Record<PageSkeletonVariant, (props: { toolbar: boolean }) => React.ReactNode> = {
  grid: ({ toolbar }) => (
    <div className="space-y-8">
      <Title />
      {toolbar ? <Toolbar /> : null}
      <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.map((key) => (
          <div key={key} className="space-y-3">
            <Mat className="aspect-[4/5] w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    </div>
  ),
  table: ({ toolbar }) => (
    <div className="space-y-4">
      <Title />
      {toolbar ? <Toolbar /> : null}
      <Skeleton shape="block" className="h-12 w-full" />
      <Skeleton shape="block" className="h-64 w-full" />
    </div>
  ),
  detail: () => (
    <div className="space-y-6">
      <Skeleton className="h-4 w-24" />
      <div className="flex flex-col gap-8 lg:flex-row lg:items-start">
        <Mat className="aspect-[4/5] w-full shrink-0 lg:w-1/2" />
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-9 w-3/4" />
          <Skeleton className="h-4 w-full max-w-lg" />
          <Skeleton shape="block" className="h-32 w-full" />
          <Skeleton shape="block" className="h-32 w-full" />
        </div>
      </div>
    </div>
  ),
  split: () => (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-7">
        <Skeleton className="h-8 w-56 max-w-full" />
        {FIELDS.map((key) => (
          <Skeleton key={key} shape="block" className="h-24 w-full" />
        ))}
      </div>
      <div className="space-y-4 lg:col-span-5">
        <Skeleton shape="block" className="h-40 w-full" />
        <Skeleton shape="block" className="h-24 w-full" />
        <Skeleton className="h-lax-control-lg w-full rounded-lax-control" />
      </div>
    </div>
  ),
  dashboard: () => (
    <div className="space-y-8">
      <Title />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FIGURES.map((key) => (
          <Skeleton key={key} shape="block" className="h-28" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Skeleton className="h-6 w-40" />
          <Skeleton shape="block" className="h-48 w-full" />
          <Skeleton shape="block" className="h-48 w-full" />
        </div>
        <div className="space-y-4 lg:col-span-4">
          <Skeleton shape="block" className="h-56 w-full" />
          <Skeleton shape="block" className="h-56 w-full" />
        </div>
      </div>
    </div>
  ),
};

/**
 * What a page looks like while it loads, at the size of what will replace it so nothing moves.
 * It is one busy status named by `label`; the placeholders inside are hidden from assistive
 * technology and pulse as `Skeleton` does.
 */
export function PageSkeleton({
  variant = "grid",
  label = "Loading",
  toolbar = false,
  className,
}: PageSkeletonProps) {
  return (
    <output
      aria-busy="true"
      aria-label={label}
      data-variant={variant}
      className={cn("block", className)}
    >
      {LAYOUT[variant]({ toolbar })}
    </output>
  );
}
