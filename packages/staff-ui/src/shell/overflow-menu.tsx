"use client";

import type { LinkComponent } from "@auction/ui/lax";
import type { LucideIcon } from "lucide-react";
import { Ellipsis } from "lucide-react";
import * as React from "react";
import { type StaffPermission, usePermittedItems } from "../access/staff-access.js";
import { useTableSelectionActive } from "../data/bulk-action-bar.js";
import { StaffButton } from "../primitives/button.js";
import {
  StaffMenu,
  StaffMenuContent,
  StaffMenuItem,
  StaffMenuNote,
  StaffMenuSeparator,
  StaffMenuTrigger,
} from "../primitives/menu.js";

export type OverflowAction = {
  id: string;
  label: string;
  icon?: LucideIcon;
  href?: string;
  onSelect?: () => void;
  tone?: "default" | "danger";
  disabled?: boolean;
  /** Disables the action and says why: "Refunds open once payment settles". */
  disabledReason?: string;
  /** Its keyboard shortcut, shown right-aligned: "e". */
  shortcut?: string;
  /** What the action needs; left out for people who may never take it. */
  requires?: StaffPermission;
  /**
   * Shows the action disabled, in a group of its own at the end of the menu with every other
   * action that has the same note. The note is printed once above the group and each item is
   * described by it, so the reason is read once on screen and with every item for a screen reader.
   */
  disabledNote?: string;
  /** Draws the icon after the label (an external link). */
  iconEnd?: boolean;
  /** Starts a new group: a separator is drawn before it, unless it is first. */
  separatorBefore?: boolean;
};

/** The actions that share one disabled note, in the order they were given. */
function groupByNote(actions: readonly OverflowAction[]): Array<[string, OverflowAction[]]> {
  const groups = new Map<string, OverflowAction[]>();
  for (const action of actions) {
    if (!action.disabledNote) continue;
    groups.set(action.disabledNote, [...(groups.get(action.disabledNote) ?? []), action]);
  }
  return [...groups];
}

/**
 * "More actions" for a page, a row or a panel: secondary and destructive actions out of the way
 * of the primary one. Destructive actions are listed last, after a separator. Inside a table
 * with rows selected, a row's menu steps aside so only the bulk actions are on offer.
 */
export function OverflowMenu({
  actions,
  label = "More actions",
  Link,
  size = "icon-md",
}: {
  actions: readonly OverflowAction[];
  label?: string;
  Link?: LinkComponent;
  size?: "icon-xs" | "icon-sm" | "icon-md";
}) {
  const selectionActive = useTableSelectionActive();
  const noteId = React.useId();
  const permitted = usePermittedItems(actions);
  if (permitted.length === 0) return null;
  const plain = permitted.filter((action) => !action.disabledNote);
  const regular = plain.filter((action) => action.tone !== "danger");
  const danger = plain.filter((action) => action.tone === "danger");
  const noted = groupByNote(permitted);
  const render = (action: OverflowAction, describedBy?: string) => {
    const Icon = action.icon;
    const content = (
      <>
        {Icon && !action.iconEnd ? <Icon aria-hidden /> : null}
        {action.label}
        {Icon && action.iconEnd ? <Icon aria-hidden /> : null}
      </>
    );
    if (action.href && Link) {
      return (
        <StaffMenuItem
          key={action.id}
          asChild
          disabled={Boolean(action.disabled || action.disabledReason)}
        >
          <Link href={action.href}>{content}</Link>
        </StaffMenuItem>
      );
    }
    return (
      <StaffMenuItem
        key={action.id}
        tone={describedBy ? "default" : (action.tone ?? "default")}
        disabled={Boolean(action.disabled || describedBy)}
        {...(describedBy ? { "aria-describedby": describedBy } : {})}
        {...(action.disabledReason ? { disabledReason: action.disabledReason } : {})}
        {...(action.shortcut ? { shortcut: action.shortcut } : {})}
        {...(action.onSelect ? { onSelect: action.onSelect } : {})}
      >
        {content}
      </StaffMenuItem>
    );
  };
  const variant = size === "icon-md" ? "secondary" : "ghost";
  if (selectionActive) {
    return (
      <StaffButton
        variant={variant}
        size={size}
        aria-label={label}
        disabledReason="Clear the selection to use this row's actions"
      >
        <Ellipsis aria-hidden />
      </StaffButton>
    );
  }
  return (
    <StaffMenu>
      <StaffMenuTrigger asChild>
        <StaffButton variant={variant} size={size} aria-label={label}>
          <Ellipsis aria-hidden />
        </StaffButton>
      </StaffMenuTrigger>
      <StaffMenuContent>
        {regular.map((action, index) => (
          <React.Fragment key={action.id}>
            {action.separatorBefore && index > 0 ? <StaffMenuSeparator /> : null}
            {render(action)}
          </React.Fragment>
        ))}
        {regular.length > 0 && danger.length > 0 ? <StaffMenuSeparator /> : null}
        {danger.map((action) => (
          <React.Fragment key={action.id}>{render(action)}</React.Fragment>
        ))}
        {noted.map(([note, group], index) => {
          const id = `${noteId}-note-${index}`;
          return (
            <React.Fragment key={note}>
              {plain.length > 0 || index > 0 ? <StaffMenuSeparator /> : null}
              <StaffMenuNote id={id}>{note}</StaffMenuNote>
              {group.map((action) => render(action, id))}
            </React.Fragment>
          );
        })}
      </StaffMenuContent>
    </StaffMenu>
  );
}
