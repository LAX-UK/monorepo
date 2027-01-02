import type { WrapItem } from "@/components/layout/account-switcher/account-switcher-list";
import { DropdownMenuItem } from "@auction/ui/lax/menu-primitives";
import { cn } from "@auction/ui/lib/utils";
import type { ReactElement } from "react";

const ITEM_CLASS = "block cursor-pointer rounded-md p-0";

/**
 * Each row of the account dropdown becomes a Radix item, so arrow keys and typeahead work. A row
 * that asks to `keepOpen` (choosing an account) holds the menu open, so "Switching…" and a
 * failure with "Try again" stay in view instead of vanishing with the menu.
 *
 * The item only appends its classes to the row's, so the row's are merged into the item's as well:
 * wherever the two disagree the row's wins. A row states its own highlighted fill with
 * `data-[highlighted]:`, which only a menu item ever matches.
 */
export const asDropdownItem: WrapItem = (row, options) => (
  <DropdownMenuItem
    asChild
    className={cn(ITEM_CLASS, (row as ReactElement<{ className?: string }>).props.className)}
    {...(options?.keepOpen ? { onSelect: (event: Event) => event.preventDefault() } : {})}
  >
    {row}
  </DropdownMenuItem>
);
