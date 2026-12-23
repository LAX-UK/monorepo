"use client";

import { ExternalLink } from "lucide-react";
import type * as React from "react";
import { cn } from "../lib/cn.js";
import { StaffButtonLink } from "../primitives/button-link.js";
import { StaffButton } from "../primitives/button.js";
import { StaffTooltip, StaffTooltipProvider } from "../primitives/menu.js";
import { CopyButton } from "./copy-button.js";
import { Section } from "./states.js";

/** The one name for the button that opens a record in Zoho CRM. "Edit in Zoho" is not used. */
export const OPEN_IN_ZOHO_LABEL = "Open in Zoho";
/** The mark on a value Zoho owns, everywhere it is shown. */
export const FROM_ZOHO_SOURCE = "From Zoho";
/** Shown in place of a value, or the button, when Zoho has no record or value yet. */
export const NOT_IN_ZOHO_YET = "Not in Zoho yet";
/** The button's tooltip: staff without a Zoho seat still see it; Zoho's sign-in tells them. */
export const OPEN_IN_ZOHO_HINT = "Opens the record in Zoho CRM (needs a Zoho login)";

/**
 * Where the button is:
 * - `loading`: the record's link is still being read. Drawn disabled at its full size.
 * - `ready`: the Zoho record's page.
 * - `not_in_zoho`: no Zoho record yet. The button is not drawn; the section says "Not in Zoho yet".
 * - `no_link`: there is a record but its page address cannot be built (no CRM address set). The
 *   record id is shown with a copy button instead, so staff can find it in Zoho.
 */
export type OpenInZohoState =
  | { kind: "loading" }
  | { kind: "ready"; href: string }
  | { kind: "not_in_zoho" }
  | { kind: "no_link"; recordId: string };

/** The state from what the page knows: the record id, the address built from it, and loading. */
export function openInZohoState(input: {
  recordId: string | null | undefined;
  href: string | null | undefined;
  loading?: boolean;
}): OpenInZohoState {
  if (input.loading) return { kind: "loading" };
  const recordId = input.recordId?.trim();
  if (!recordId) return { kind: "not_in_zoho" };
  return input.href ? { kind: "ready", href: input.href } : { kind: "no_link", recordId };
}

/**
 * "Open in Zoho": the secondary button with the external-link icon that opens the Zoho record in a
 * new tab. Every Zoho-owned value in LAX is changed there, so the button sits beside them. While
 * the link loads the button is drawn disabled at its full size (no layout shift); with no Zoho
 * record it is not drawn; when the address cannot be built, the record id and a copy button take
 * its place.
 */
export function OpenInZohoButton({
  state,
  size = "md",
  className,
}: {
  state: OpenInZohoState;
  size?: "sm" | "md";
  className?: string;
}) {
  if (state.kind === "not_in_zoho") return null;
  if (state.kind === "no_link") {
    return (
      <span
        className={cn(
          "inline-flex min-w-0 items-center gap-1 text-staff-sm text-staff-muted",
          className,
        )}
      >
        <span className="whitespace-nowrap">Zoho record</span>
        <span className="truncate font-mono text-staff-fg tabular-nums">{state.recordId}</span>
        <CopyButton value={state.recordId} label="Zoho record ID" />
      </span>
    );
  }
  if (state.kind === "loading") {
    return (
      // The button's own loading state: a spinner in place of the icon at the full width, busy,
      // and presses ignored; the hidden word tells a screen reader why nothing happens yet.
      <StaffButton
        variant="secondary"
        size={size}
        icon={<ExternalLink aria-hidden />}
        loading
        {...(className ? { className } : {})}
      >
        {OPEN_IN_ZOHO_LABEL}
        <span className="sr-only"> (loading)</span>
      </StaffButton>
    );
  }
  return (
    <StaffTooltipProvider>
      <StaffTooltip label={OPEN_IN_ZOHO_HINT} multiline>
        <StaffButtonLink
          href={state.href}
          target="_blank"
          rel="noopener noreferrer"
          variant="secondary"
          size={size}
          icon={<ExternalLink aria-hidden />}
          {...(className ? { className } : {})}
        >
          {OPEN_IN_ZOHO_LABEL}
          <span className="sr-only"> (opens in a new tab)</span>
        </StaffButtonLink>
      </StaffTooltip>
    </StaffTooltipProvider>
  );
}

/**
 * The section of a record page that holds the values Zoho owns: "Catalogue", "Edited in Zoho and
 * kept up to date here.", and "Open in Zoho" in its header. With no Zoho record yet the header
 * says "Not in Zoho yet" where the button would be. Put `SourcedField`s in it.
 */
export function FromZohoSection({
  zoho,
  title = "Catalogue",
  description = "Edited in Zoho and kept up to date here.",
  id,
  children,
}: {
  zoho: OpenInZohoState;
  title?: string;
  description?: React.ReactNode;
  id?: string;
  children: React.ReactNode;
}) {
  return (
    <Section
      title={title}
      description={description}
      {...(id ? { id } : {})}
      action={
        zoho.kind === "not_in_zoho" ? (
          <span className="text-staff-sm text-staff-muted">{NOT_IN_ZOHO_YET}</span>
        ) : (
          <OpenInZohoButton state={zoho} size="sm" />
        )
      }
    >
      {children}
    </Section>
  );
}
