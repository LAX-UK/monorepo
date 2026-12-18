"use client";

import { MoreHorizontal } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/utils.js";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "./menu.js";

export type InlineActionMenuItem =
  | {
      type: "item";
      label: string;
      onSelect: () => void;
      /** Drawn before the label. */
      icon?: React.ReactNode;
      disabled?: boolean;
      /** Says why the item is disabled, on a line under its label; it also disables the item. */
      disabledReason?: string;
      /** Red, for an action that removes or ends something; put it last, after a separator. */
      destructive?: boolean;
    }
  | { type: "separator" };

export type InlineActionMenuProps = {
  items: readonly InlineActionMenuItem[];
  /** The trigger's accessible name: "Actions for Watercolour, 1962". */
  label: string;
  className?: string;
};

/**
 * The "more" button at the end of a row, opening a short list of actions on that row. A preset
 * on `Menu`: an icon button at least 44px square (the row's tap target) that opens a menu,
 * right-aligned to it. Choosing an item closes the menu, then runs the item on the next frame, so a
 * dialog it opens takes focus cleanly and hands it back to this button when it closes.
 */
export function InlineActionMenu({ items, label, className }: InlineActionMenuProps) {
  return (
    <Menu>
      <MenuTrigger asChild>
        <button
          type="button"
          data-slot="inline-action-menu-trigger"
          aria-label={label}
          className={cn(
            "inline-grid size-lax-control-lg shrink-0 place-items-center rounded-lax-control border border-transparent text-lax-muted transition-colors",
            "hover:bg-lax-hover hover:text-lax-fg data-[state=open]:bg-lax-hover data-[state=open]:text-lax-fg",
            "lax-focus [&_svg]:size-5",
            className,
          )}
        >
          <MoreHorizontal aria-hidden />
        </button>
      </MenuTrigger>
      <MenuContent align="end" data-slot="inline-action-menu-content">
        {items.map((item, index) =>
          item.type === "separator" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: separators have no identity; the list is fixed per render
            <MenuSeparator key={`separator-${index}`} />
          ) : (
            <MenuItem
              key={`item-${item.label}-${index}`}
              tone={item.destructive ? "danger" : "default"}
              {...(item.disabled ? { disabled: true } : {})}
              {...(item.disabledReason ? { disabledReason: item.disabledReason } : {})}
              onSelect={() => {
                requestAnimationFrame(item.onSelect);
              }}
            >
              {item.icon}
              {item.label}
            </MenuItem>
          ),
        )}
      </MenuContent>
    </Menu>
  );
}
