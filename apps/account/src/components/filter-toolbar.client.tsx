"use client";

import {
  type FilterChange,
  type FilterFieldVm,
  type FilterSearchVm,
  activeFilterChips,
  filterHref,
} from "@/lib/filter-query";
import { type AppliedFilter, FilterChip, FilterSheet, ListToolbar } from "@auction/ui/lax";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

/** A filter row needs a non-empty value, so "any" is stood for by this word. */
const ANY = "__any";
const SEARCH_DELAY_MS = 400;

export type FilterToolbarProps = {
  /** The page's own path; filters are written to its query string. */
  action: string;
  /** What is being filtered, as a plural: "works", "money entries". Used in the panel title. */
  noun: string;
  search?: FilterSearchVm;
  fields: readonly FilterFieldVm[];
  /** How many rows match now, and how many exist before any filter. */
  shown: number;
  total: number;
  /** Replaces "Showing 3 of 12 works" when the rows are not one per work, as with grouped copies. */
  countText?: string;
};

/**
 * One group of choices per filter, "Any" first, as kit filter rows. Choosing applies at once, so
 * the results behind the sheet are already right when it closes.
 */
export function FilterPanelFields({
  fields,
  onChoose,
}: {
  fields: readonly FilterFieldVm[];
  onChoose: (name: string, value: string) => void;
}) {
  return (
    <>
      {fields
        .filter((field) => field.options.length > 0)
        .map((field) => {
          return (
            <fieldset key={field.name} className="flex min-w-0 flex-col gap-2">
              <legend className="mb-2 text-lax-14 font-semibold text-lax-fg">{field.label}</legend>
              {[{ value: ANY, label: "Any" }, ...field.options].map((option) => (
                <FilterChip
                  key={option.value}
                  layout="row"
                  selected={(field.value || ANY) === option.value}
                  onClick={() => onChoose(field.name, option.value === ANY ? "" : option.value)}
                >
                  {option.label}
                </FilterChip>
              ))}
            </fieldset>
          );
        })}
    </>
  );
}

/** The applied filters in the kit chips' shape, one per filter that is set, named by its group. */
export function appliedFilters(fields: readonly FilterFieldVm[]): AppliedFilter[] {
  return activeFilterChips(fields).map((chip) => ({
    id: chip.name,
    label: `${chip.group}: ${chip.text}`,
  }));
}

/**
 * Search, a Filter button and the filters applied, on the kit list toolbar. The Filter button
 * opens the kit filter sheet: on the right on a wide screen and from the bottom on a phone. The
 * state is the URL query, so choosing something navigates in place: the server page re-renders
 * with the new results, Back steps through the choices, and nothing reloads.
 */
export function FilterToolbar({
  action,
  noun,
  search,
  fields,
  shown,
  total,
  countText: customCountText,
}: FilterToolbarProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const root = useRef<HTMLDivElement>(null);

  const [draft, setDraft] = useState(search?.value ?? "");
  const searchValue = search?.value ?? "";
  const hasSearchBox = search !== undefined;
  // The search text this toolbar last put in the URL, so the box is not rewound to it while the
  // person keeps typing.
  const sent = useRef(searchValue);

  // Back, or a chip, changes the URL's search text from outside; the box follows it.
  useEffect(() => {
    if (searchValue !== sent.current) setDraft(searchValue);
    sent.current = searchValue;
  }, [searchValue]);

  function go(change: FilterChange, mode: "push" | "replace" = "push") {
    if (change.kind === "search") sent.current = change.value.trim();
    const href = filterHref(action, fields, search, change);
    startTransition(() => {
      if (mode === "replace") router.replace(href, { scroll: false });
      else router.push(href, { scroll: false });
    });
  }
  const goRef = useRef(go);
  goRef.current = go;

  // Typing searches after a short pause, replacing the history entry so Back is not buried in
  // one entry per keystroke.
  useEffect(() => {
    if (!hasSearchBox || draft.trim() === sent.current) return;
    const timer = setTimeout(
      () => goRef.current({ kind: "search", value: draft }, "replace"),
      SEARCH_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [draft, hasSearchBox]);

  const activeCount = fields.filter((field) => field.value).length;
  const countText = customCountText ?? `Showing ${shown} of ${total} ${noun}`;

  function clearAll() {
    setDraft("");
    go({ kind: "clear" });
    // The chips that held focus are about to disappear, so keep it somewhere that stays.
    root.current?.querySelector<HTMLElement>('button[aria-haspopup="dialog"]')?.focus();
  }

  const toolbar = (
    <ListToolbar
      {...(search
        ? {
            search: {
              value: draft,
              onValueChange: setDraft,
              placeholder: search.placeholder,
              label: search.label,
            },
          }
        : {})}
      filter={{ count: activeCount, open, onOpenChange: setOpen }}
      chips={{
        filters: appliedFilters(fields),
        onRemove: (name) => go({ kind: "field", name, value: "" }),
        onClearAll: clearAll,
      }}
    />
  );

  return (
    <div ref={root} className="flex flex-col gap-3">
      {search ? (
        // biome-ignore lint/a11y/useSemanticElements: a form with role="search" is the standard search landmark.
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            go({ kind: "search", value: draft });
          }}
        >
          {toolbar}
        </form>
      ) : (
        toolbar
      )}
      <FilterSheet
        open={open}
        onOpenChange={setOpen}
        resultCount={shown}
        onApply={() => undefined}
        onClear={() => {
          setDraft("");
          go({ kind: "clear" });
        }}
      >
        <FilterPanelFields
          fields={fields}
          onChoose={(name, value) => go({ kind: "field", name, value })}
        />
      </FilterSheet>
      <output aria-busy={pending} className="block text-lax-14 text-lax-muted">
        {pending ? "Updating results…" : countText}
      </output>
    </div>
  );
}
