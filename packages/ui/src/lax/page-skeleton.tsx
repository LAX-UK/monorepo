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
  /**
   * Columns of the `grid` variant below the `sm` breakpoint. One by default; a catalogue that
   * keeps two cards across on a phone passes 2.
   */
  baseColumns?: 1 | 2;
  className?: string;
  /**
   * The page's own shape, drawn from `Skeleton` and laid out as the page will be (a settings page
   * of sections and rows, say). It replaces the layout of `variant`; the status, the label and the
   * hidden placeholders stay the same, so a page announces its loading once whatever it draws.
   */
  children?: React.ReactNode;
};

const CARDS = ["a", "b", "c", "d", "e", "f"] as const;
const FIGURES = ["a", "b", "c", "d"] as const;
const FIELDS = ["a", "b", "c"] as const;

/** A panel, a card or a picture: a placeholder with the card radius. */
function Panel({ className }: { className: string }) {
  return <Skeleton className={cn("rounded-lax-card", className)} />;
}

/** A work's place: the still paper mat, with the pulsing shape of a print inside it. */
function Mat({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("block overflow-hidden rounded-lax-menu bg-lax-paper p-[12%]", className)}
    >
      <Panel className="size-full" />
    </span>
  );
}

function Toolbar() {
  return (
    <div className="flex gap-3">
      {FIELDS.map((key) => (
        <Panel key={key} className="h-lax-control-md w-32" />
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

const LAYOUT: Record<
  PageSkeletonVariant,
  (props: { toolbar: boolean; baseColumns: 1 | 2 }) => React.ReactNode
> = {
  grid: ({ toolbar, baseColumns }) => (
    <div className="space-y-8">
      <Title />
      {toolbar ? <Toolbar /> : null}
      <div
        className={cn(
          "grid gap-6 sm:grid-cols-2 lg:grid-cols-3",
          baseColumns === 2 ? "grid-cols-2" : "grid-cols-1",
        )}
      >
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
      <Panel className="h-12 w-full" />
      <Panel className="h-64 w-full" />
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
          <Panel className="h-32 w-full" />
          <Panel className="h-32 w-full" />
        </div>
      </div>
    </div>
  ),
  split: () => (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-7">
        <Skeleton className="h-8 w-56 max-w-full" />
        {FIELDS.map((key) => (
          <Panel key={key} className="h-24 w-full" />
        ))}
      </div>
      <div className="space-y-4 lg:col-span-5">
        <Panel className="h-40 w-full" />
        <Panel className="h-24 w-full" />
        <Skeleton className="h-lax-control-lg w-full rounded-lax-control" />
      </div>
    </div>
  ),
  dashboard: () => (
    <div className="space-y-8">
      <Title />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {FIGURES.map((key) => (
          <Panel key={key} className="h-28" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <Skeleton className="h-6 w-40" />
          <Panel className="h-48 w-full" />
          <Panel className="h-48 w-full" />
        </div>
        <div className="space-y-4 lg:col-span-4">
          <Panel className="h-56 w-full" />
          <Panel className="h-56 w-full" />
        </div>
      </div>
    </div>
  ),
};

/**
 * What a page looks like while it loads, at the size of what will replace it so nothing moves.
 * It is one busy status that reads `label`; the placeholders are hidden from assistive technology
 * and pulse as `Skeleton` does.
 */
export function PageSkeleton({
  variant = "grid",
  label = "Loading",
  toolbar = false,
  baseColumns = 1,
  className,
  children,
}: PageSkeletonProps) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: <output> holds phrasing content only, and the layout is block content
    <div
      role="status"
      aria-busy="true"
      data-variant={children ? "custom" : variant}
      className={className}
    >
      <span className="sr-only">{label}</span>
      <div aria-hidden>{children ?? LAYOUT[variant]({ toolbar, baseColumns })}</div>
    </div>
  );
}
