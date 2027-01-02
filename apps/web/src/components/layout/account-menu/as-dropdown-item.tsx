import type { WrapItem } from "@/components/layout/account-switcher/account-switcher-list";
import { DropdownMenuItem } from "@auction/ui/lax/menu-primitives";
import { cn } from "@auction/ui/lib/utils";
import type { ReactElement } from "react";

const ITEM_CLASS = "block cursor-pointer rounded-md p-0";

/**
 * What a row's own classes need added inside a menu: its hover fill is also its fill while the
 * menu highlights it (`data-highlighted` is only ever set on a menu item), and its keyboard ring
 * needs a stated style, because every menu item is `outline-none`. Each class is written out so
 * the stylesheet includes it. Kept here, not on the rows, so the scripts every page starts with
 * do not carry it.
 */
const IN_MENU: Record<string, string> = {
  "focus-visible:outline": "focus-visible:outline-solid",
  "hover:bg-lax-hover": "data-[highlighted]:bg-lax-hover",
  "hover:bg-lax-selected": "data-[highlighted]:bg-lax-selected",
  "hover:bg-page-bg": "data-[highlighted]:bg-page-bg",
  "hover:bg-surface-container-low": "data-[highlighted]:bg-surface-container-low",
  "dark:hover:bg-surface-container-low": "dark:data-[highlighted]:bg-surface-container-low",
  "hover:bg-[color-mix(in_srgb,var(--color-product-accent)_13%,transparent)]":
    "data-[highlighted]:bg-[color-mix(in_srgb,var(--color-product-accent)_13%,transparent)]",
};

function inMenuClasses(rowClass = ""): string[] {
  return rowClass.split(" ").flatMap((name) => IN_MENU[name] ?? []);
}

/**
 * Each row of the account dropdown becomes a Radix item, so arrow keys and typeahead work. A row
 * that asks to `keepOpen` (choosing an account) holds the menu open, so "Switching…" and a
 * failure with "Try again" stay in view instead of vanishing with the menu.
 *
 * The item only appends its classes to the row's, so the row's are merged into the item's as well:
 * wherever the two disagree the row's wins.
 */
export const asDropdownItem: WrapItem = (row, options) => {
  const rowClass = (row as ReactElement<{ className?: string }>).props.className;
  return (
    <DropdownMenuItem
      asChild
      className={cn(ITEM_CLASS, rowClass, inMenuClasses(rowClass))}
      {...(options?.keepOpen ? { onSelect: (event: Event) => event.preventDefault() } : {})}
    >
      {row}
    </DropdownMenuItem>
  );
};
