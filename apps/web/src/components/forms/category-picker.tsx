"use client";

import { HydrationDeferred } from "@/components/layout/hydration-deferred";
import { useSplitOverlayOpen } from "@/hooks/use-split-overlay-open";
import type { CategoryNode } from "@auction/types";
import {
  BottomSheet,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetTitle,
  BottomSheetTrigger,
} from "@auction/ui/components/bottom-sheet";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@auction/ui/components/command";
import { fieldVariantBoxed } from "@auction/ui/components/field-variant";
import { Popover, PopoverContent, PopoverTrigger } from "@auction/ui/components/popover";
import { Button } from "@auction/ui/lax/button";
import { cn } from "@auction/ui/lib/utils";
import { Check } from "lucide-react";
import { type ComponentPropsWithoutRef, forwardRef, useMemo, useState } from "react";

type FlatCategory = CategoryNode & {
  depth: number;
  path: string;
};

/** The boxed field look (the kit Input) on a button: same edge, height, type and focus. */
const TRIGGER_CLASS = cn(
  fieldVariantBoxed,
  "h-auto min-h-9 w-full justify-start px-3 in-data-[lax-density=client]:px-3 py-1.5 text-left font-body text-base font-normal text-on-surface normal-case tracking-normal hover:bg-surface-container-lowest md:text-sm",
);

type Props = {
  categories: CategoryNode[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  multiple?: boolean;
  /** Optional classes merged onto the trigger button (e.g. drawer field parity). */
  triggerClassName?: string;
  /** When true, omits extra vertical spacing and selected chips below the trigger. */
  compact?: boolean;
  /** The trigger's id: what the field label and an error summary link point at. */
  id?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-describedby"?: string;
};

/** The attributes that tie the trigger to its field's error and guidance text. */
type TriggerA11y = Pick<Props, "aria-invalid" | "aria-describedby">;

function flattenCategories(categories: CategoryNode[], parentPath = "", depth = 0): FlatCategory[] {
  return categories.flatMap((category) => {
    const path = parentPath ? `${parentPath} / ${category.name}` : category.name;
    return [{ ...category, path, depth }, ...flattenCategories(category.children, path, depth + 1)];
  });
}

function CategoryCommandList({
  flat,
  value,
  onToggle,
}: {
  flat: FlatCategory[];
  value: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <Command>
      <CommandInput placeholder="Search categories..." />
      <CommandList className="max-h-[min(50dvh,20rem)]">
        <CommandEmpty>No categories found.</CommandEmpty>
        <CommandGroup>
          {flat.map((category) => {
            const checked = value.includes(category.id);
            return (
              <CommandItem
                key={category.id}
                value={`${category.path} ${category.slug}`}
                onSelect={() => onToggle(category.id)}
                className="justify-between"
              >
                <span style={{ paddingLeft: `${category.depth * 0.75}rem` }}>{category.path}</span>
                {checked ? <Check className="size-4 text-primary" /> : null}
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </Command>
  );
}

/**
 * The field-shaped button that opens the list. It forwards its ref and every prop, because the
 * popover and the phone sheet open it through `asChild`: without them the click never reaches
 * the overlay and no category can be chosen.
 */
const CategoryPickerTrigger = forwardRef<
  HTMLButtonElement,
  ComponentPropsWithoutRef<"button"> & { selectedNames: string; selected: FlatCategory[] }
>(function CategoryPickerTrigger({ selectedNames, selected, className, ...props }, ref) {
  return (
    <Button
      ref={ref}
      type="button"
      variant="ghost"
      className={cn(TRIGGER_CLASS, className)}
      {...props}
    >
      <span className={selected.length ? "text-on-surface" : "text-on-surface-variant"}>
        {selectedNames}
      </span>
    </Button>
  );
});

function CategoryPickerOverlays({
  flat,
  value,
  toggle,
  open,
  onOpenChange,
  selectedNames,
  selected,
  triggerClassName,
  triggerId,
  triggerA11y,
}: {
  flat: FlatCategory[];
  value: string[];
  toggle: (id: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedNames: string;
  selected: FlatCategory[];
  triggerClassName?: string;
  triggerId?: string | undefined;
  triggerA11y: TriggerA11y;
}) {
  const list = <CategoryCommandList flat={flat} value={value} onToggle={toggle} />;
  const { mobile, desktop, isMd } = useSplitOverlayOpen(open, onOpenChange);
  const triggerProps = {
    selectedNames,
    selected,
    ...(triggerClassName ? { className: triggerClassName } : {}),
    ...triggerA11y,
  };
  // The two triggers are one control at different widths: only the one on screen takes the id.
  const idProps = (onScreen: boolean) => (onScreen && triggerId ? { id: triggerId } : {});

  return (
    <>
      <Popover {...desktop}>
        <PopoverTrigger asChild className="hidden md:inline-flex">
          <CategoryPickerTrigger {...triggerProps} {...idProps(isMd)} />
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="hidden w-[min(28rem,calc(100vw-2rem))] p-0 md:block"
        >
          {list}
        </PopoverContent>
      </Popover>

      <BottomSheet {...mobile}>
        <BottomSheetTrigger asChild className="md:hidden">
          <CategoryPickerTrigger {...triggerProps} {...idProps(!isMd)} />
        </BottomSheetTrigger>
        <BottomSheetContent
          overlayClassName="md:hidden"
          className="md:hidden max-h-[min(85dvh,36rem)]"
        >
          <BottomSheetHeader className="px-6 pt-2 text-left">
            <BottomSheetTitle className="font-headline text-lg">Categories</BottomSheetTitle>
          </BottomSheetHeader>
          <div className="px-6 pb-6">{list}</div>
        </BottomSheetContent>
      </BottomSheet>
    </>
  );
}

export function CategoryPicker({
  categories,
  value,
  onChange,
  placeholder = "Select categories",
  multiple = true,
  triggerClassName,
  compact = false,
  id,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
}: Props) {
  const [open, setOpen] = useState(false);
  const flat = useMemo(() => flattenCategories(categories), [categories]);
  const selected = flat.filter((category) => value.includes(category.id));
  const selectedNames: string =
    selected.length === 0
      ? placeholder
      : selected.length === 1
        ? (selected[0]?.path ?? placeholder)
        : `${selected[0]?.path ?? placeholder} + ${selected.length - 1} more`;

  const toggle = (id: string) => {
    if (!multiple) {
      onChange(value.includes(id) ? [] : [id]);
      setOpen(false);
      return;
    }
    if (value.includes(id)) {
      onChange(value.filter((categoryId) => categoryId !== id));
      return;
    }
    onChange([...value, id]);
  };

  const triggerA11y: TriggerA11y = {
    ...(ariaInvalid === undefined ? {} : { "aria-invalid": ariaInvalid }),
    ...(ariaDescribedBy ? { "aria-describedby": ariaDescribedBy } : {}),
  };

  // Before hydration both widths are in the page; the id sits on the desktop one only.
  const triggerFallback = (
    <>
      <CategoryPickerTrigger
        {...(id ? { id } : {})}
        {...triggerA11y}
        selectedNames={selectedNames}
        selected={selected}
        className={cn("hidden md:inline-flex", triggerClassName)}
      />
      <CategoryPickerTrigger
        {...triggerA11y}
        selectedNames={selectedNames}
        selected={selected}
        className={cn("md:hidden", triggerClassName)}
      />
    </>
  );

  const overlayProps = {
    flat,
    value,
    toggle,
    open,
    onOpenChange: setOpen,
    selectedNames,
    selected,
    triggerId: id,
    triggerA11y,
    ...(triggerClassName ? { triggerClassName } : {}),
  };

  return (
    <div className={compact ? "space-y-0" : "space-y-3"}>
      <HydrationDeferred fallback={triggerFallback}>
        <CategoryPickerOverlays {...overlayProps} />
      </HydrationDeferred>

      {!compact && selected.length ? (
        <div className="flex flex-wrap gap-2">
          {selected.map((category, index) => (
            <Button
              key={category.id}
              type="button"
              variant="secondary"
              size="sm"
              className="rounded-full"
              onClick={() => toggle(category.id)}
            >
              {index === 0 ? "Primary: " : ""}
              {category.path} x
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
