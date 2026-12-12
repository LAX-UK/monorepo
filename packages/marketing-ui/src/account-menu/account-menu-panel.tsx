"use client";

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@auction/ui/components/dropdown-menu";
import Link from "next/link";
import { Fragment, type ReactNode, isValidElement, useRef } from "react";
import {
  type AccountMenuEntry,
  type AccountMenuInput,
  type AccountMenuLink,
  type AccountMenuSection,
  type AccountMenuSlotName,
  accountMenuIdentityLines,
  buildAccountMenuSections,
  insertAccountMenuSlots,
} from "./account-menu-model.js";

export const ACCOUNT_MENU_ROW =
  "min-h-11 cursor-pointer font-label text-sm font-medium text-on-surface";

export type AccountMenuPanelProps = AccountMenuInput & {
  /**
   * Content for a named slot, drawn where `ACCOUNT_MENU_SLOT_POSITIONS` puts it. It is menu
   * content, so it is made of `DropdownMenuItem` rows.
   */
  slots?: Partial<Record<AccountMenuSlotName, ReactNode>>;
  /** Called when a row is chosen, e.g. to close a surrounding drawer. */
  onNavigate?: () => void;
};

/** One link row; the one place an account menu draws a link, internal or external. */
export function AccountMenuLinkRow({
  link,
  onNavigate,
}: {
  link: AccountMenuLink;
  onNavigate: (() => void) | undefined;
}) {
  const navigate = onNavigate ? { onClick: onNavigate } : {};
  return (
    <DropdownMenuItem asChild className={ACCOUNT_MENU_ROW}>
      {link.external ? (
        <a href={link.href} rel="noopener noreferrer" {...navigate}>
          {link.label}
        </a>
      ) : (
        <Link href={link.href} {...navigate}>
          {link.label}
        </Link>
      )}
    </DropdownMenuItem>
  );
}

function Identity({ section }: { section: Extract<AccountMenuSection, { id: "identity" }> }) {
  const { primary, secondary } = accountMenuIdentityLines(section);
  return (
    <DropdownMenuGroup aria-label="Signed in as" className="px-3 py-2">
      <p className="m-0 truncate font-body text-sm font-medium text-on-surface">{primary}</p>
      {secondary ? (
        <p className="m-0 mt-0.5 truncate font-body text-xs text-on-surface-variant">{secondary}</p>
      ) : null}
    </DropdownMenuGroup>
  );
}

/** A section with nothing in it is not drawn, so there is no empty group or double rule. */
function isDrawn(entry: AccountMenuEntry): boolean {
  return entry.id === "product" || entry.id === "directory" ? entry.links.length > 0 : true;
}

/**
 * The rows inside the account dropdown for a signed-in person: who you are, this product's pages,
 * lax account, Sign out, each group set off by one rule. Render it inside `DropdownMenuContent`.
 */
export function AccountMenuPanel({ slots, onNavigate, ...input }: AccountMenuPanelProps) {
  const signOutFormRef = useRef<HTMLFormElement>(null);
  const slotNames = (Object.keys(slots ?? {}) as AccountMenuSlotName[]).filter((name) =>
    isValidElement(slots?.[name]),
  );
  const entries = insertAccountMenuSlots(buildAccountMenuSections(input), slotNames).filter(
    isDrawn,
  );

  return (
    <>
      <form ref={signOutFormRef} action={input.logoutHref} method="post" hidden />
      {entries.map((entry, index) => (
        <Fragment key={entry.id === "slot" ? `slot-${entry.slot}` : entry.id}>
          {index > 0 ? <DropdownMenuSeparator /> : null}
          {entry.id === "identity" ? <Identity section={entry} /> : null}
          {entry.id === "slot" ? (
            <DropdownMenuGroup>{slots?.[entry.slot]}</DropdownMenuGroup>
          ) : null}
          {entry.id === "product" ? (
            <DropdownMenuGroup>
              {entry.links.map((link, index) => (
                <AccountMenuLinkRow
                  key={`${link.href}-${index}`}
                  link={link}
                  onNavigate={onNavigate}
                />
              ))}
            </DropdownMenuGroup>
          ) : null}
          {entry.id === "directory" ? (
            <DropdownMenuGroup>
              <DropdownMenuLabel className="px-3 py-1.5 font-label text-xs font-medium text-on-surface-variant">
                {entry.label}
              </DropdownMenuLabel>
              {entry.links.map((link, index) => (
                <AccountMenuLinkRow
                  key={`${link.href}-${index}`}
                  link={link}
                  onNavigate={onNavigate}
                />
              ))}
            </DropdownMenuGroup>
          ) : null}
          {entry.id === "lax-account" ? (
            <DropdownMenuGroup>
              <AccountMenuLinkRow link={entry.link} onNavigate={onNavigate} />
            </DropdownMenuGroup>
          ) : null}
          {entry.id === "sign-out" ? (
            <DropdownMenuGroup>
              <DropdownMenuItem
                className={ACCOUNT_MENU_ROW}
                onSelect={(event) => {
                  event.preventDefault();
                  signOutFormRef.current?.requestSubmit();
                }}
              >
                {entry.label}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          ) : null}
        </Fragment>
      ))}
    </>
  );
}
