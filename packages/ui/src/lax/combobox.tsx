"use client";

import { Command as CommandPrimitive } from "cmdk";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { fieldRequiredAttributes } from "./field-required.js";
import { useField } from "./field.js";
import { Popover, PopoverContent, PopoverTrigger } from "./popover.js";
import { fieldBox } from "./styles.js";

export type ComboboxOption = {
  value: string;
  label: string;
  /** Extra words the search matches besides the label: a country's dial code or alias. */
  keywords?: string;
  /** The trigger shows this instead of the label when `compact` (the dial code "+44"). */
  shortLabel?: string;
  disabled?: boolean;
};

export type ComboboxProps = {
  /** The chosen option's value; "" when nothing is chosen. */
  value: string;
  onValueChange: (value: string) => void;
  options: readonly ComboboxOption[];
  /** Shown on the trigger while nothing is chosen. */
  placeholder?: string;
  searchPlaceholder?: string;
  /** Said when the search matches nothing. */
  emptyLabel?: string;
  /** Names the search box and the list for assistive technology; defaults to the placeholder. */
  searchLabel?: string;
  /** A bare trigger (text and chevron, no box) for a control that sits inside another. */
  compact?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  onBlur?: React.FocusEventHandler<HTMLButtonElement>;
  id?: string;
  className?: string;
  /** Classes for the open panel; by default as wide as the trigger (320px when compact). */
  contentClassName?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
  "aria-busy"?: boolean;
};

/**
 * Choose one of many by searching: a country, a category. A button that names the current choice
 * opens a panel with a search box and a list; typing filters it, arrows move through it, Enter
 * chooses and Escape closes, returning focus to the button. The button keeps the field's
 * height, edge, error and focus ring, and reads its label, hint and error from a surrounding
 * `Field`. For five options or fewer use `SelectMenu` or `NativeSelect`: search earns its place
 * with a longer list.
 */
export function Combobox({
  value,
  onValueChange,
  options,
  placeholder = "Select…",
  searchPlaceholder = "Search…",
  emptyLabel = "No results",
  searchLabel,
  compact = false,
  disabled,
  invalid,
  onBlur,
  id,
  className,
  contentClassName,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
  "aria-busy": ariaBusy,
}: ComboboxProps) {
  const field = useField();
  const [open, setOpen] = React.useState(false);
  const contentId = React.useId();
  const selected = options.find((option) => option.value === value);
  const isInvalid = invalid ?? field?.invalid ?? false;
  const isDisabled = disabled ?? field?.disabled ?? false;
  const describedBy = ariaDescribedBy ?? field?.describedBy;
  const triggerLabel =
    compact && selected?.shortLabel ? selected.shortLabel : (selected?.label ?? placeholder);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id ?? field?.controlId}
          data-slot="combobox-trigger"
          // biome-ignore lint/a11y/useSemanticElements: a searchable list in a popover; a native select cannot host a search box
          role="combobox"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={open ? contentId : undefined}
          aria-label={ariaLabel}
          aria-invalid={isInvalid || undefined}
          aria-busy={ariaBusy}
          {...(describedBy ? { "aria-describedby": describedBy } : {})}
          {...fieldRequiredAttributes(field, undefined)}
          disabled={isDisabled}
          onBlur={onBlur}
          className={cn(
            compact
              ? "lax-focus inline-flex shrink-0 items-center gap-1 rounded-lax-control font-lax text-lax-field text-lax-fg disabled:cursor-not-allowed disabled:text-lax-disabled-fg [&_svg]:size-3.5 [&_svg]:text-lax-subtle"
              : cn(
                  fieldBox,
                  "lax-target h-lax-control-md cursor-pointer justify-between text-left text-lax-field",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lax-focus",
                  "aria-[invalid=true]:border-lax-danger disabled:cursor-not-allowed disabled:border-lax-line disabled:bg-lax-sunken disabled:text-lax-disabled-fg",
                ),
            className,
          )}
        >
          <span className={cn("min-w-0 truncate", !selected && "text-lax-subtle")}>
            {triggerLabel}
          </span>
          <ChevronsUpDown aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent
        id={contentId}
        align="start"
        aria-label={searchLabel ?? placeholder}
        className={cn(
          "overflow-hidden p-0",
          contentClassName ??
            (compact
              ? "w-[min(20rem,calc(100vw-2rem))]"
              : "w-[max(var(--radix-popover-trigger-width),14rem)]"),
        )}
      >
        <CommandPrimitive
          data-slot="combobox"
          label={searchLabel ?? placeholder}
          className="flex flex-col"
        >
          <div className="flex items-center gap-2 border-b border-lax-line px-3 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-lax-subtle">
            <Search aria-hidden />
            <CommandPrimitive.Input
              data-slot="combobox-input"
              placeholder={searchPlaceholder}
              className="h-lax-control-lg min-w-0 flex-1 bg-transparent font-lax text-lax-field text-lax-fg outline-none placeholder:text-lax-subtle"
            />
          </div>
          <CommandPrimitive.List
            data-lenis-prevent
            className="max-h-64 overflow-y-auto overscroll-contain p-1"
          >
            <CommandPrimitive.Empty className="px-3 py-6 text-center text-lax-ui text-lax-muted">
              {emptyLabel}
            </CommandPrimitive.Empty>
            {options.map((option) => (
              <CommandPrimitive.Item
                key={option.value}
                data-slot="combobox-item"
                value={`${option.label} ${option.keywords ?? ""}`.trim()}
                {...(option.disabled ? { disabled: true } : {})}
                onSelect={() => {
                  onValueChange(option.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex min-h-lax-control-md cursor-pointer items-center gap-2 rounded-lax-control px-2 py-1.5 font-lax text-lax-ui text-lax-fg",
                  "in-data-[lax-density=client]:px-3",
                  "data-[selected=true]:bg-lax-hover",
                  "data-[disabled=true]:cursor-not-allowed data-[disabled=true]:text-lax-disabled-fg",
                )}
              >
                <Check
                  aria-hidden
                  className={cn(
                    "size-4 shrink-0 text-lax-ink",
                    option.value === value ? "opacity-100" : "opacity-0",
                  )}
                />
                <span className="min-w-0 flex-1 break-words">{option.label}</span>
              </CommandPrimitive.Item>
            ))}
          </CommandPrimitive.List>
        </CommandPrimitive>
      </PopoverContent>
    </Popover>
  );
}
