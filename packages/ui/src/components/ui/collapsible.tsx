"use client";

import { Collapsible as CollapsiblePrimitive } from "radix-ui";
import type * as React from "react";

/*
 * until-found (kit panel helper, docs: packages/ui/src/lax/until-found.css). The same block is
 * written in accordion.tsx, collapsible.tsx and lax/disclosure.tsx and a test keeps them equal:
 * each file is bundled once per page chunk group, and a helper in a module of its own is copied
 * into every client chunk that holds any of them (a page with six client components paid it six
 * times). A closed panel keeps its content in the page HTML as `hidden="until-found"`; the
 * attribute follows `data-state` once live; `beforematch` (find-in-page opened it) presses the
 * panel's own trigger; closing drops the panel's style once so the MC3 fade plays on every open.
 * React writes `hidden` as a bare boolean, so the keyword goes in as `HIDDEN` (HTML lowercases it).
 */
// until-found:start
const UNTIL_FOUND = {
  forceMount: true,
  // Development only: React compares the attribute under its upper-case prop name.
  ...(process.env.NODE_ENV !== "production" && { suppressHydrationWarning: true }),
  HIDDEN: "until-found",
  ref: (panel: HTMLElement | null) => {
    if (!panel) return;
    const sync = () => {
      const open = panel.dataset.state === "open";
      if (open) panel.removeAttribute("hidden");
      else panel.setAttribute("hidden", "until-found");
      return open;
    };
    sync();
    new MutationObserver(() => {
      if (sync()) return;
      panel.style.display = "none";
      panel.getClientRects();
      panel.style.display = "";
    }).observe(panel, { attributeFilter: ["data-state"] });
    panel.addEventListener("beforematch", () =>
      document.querySelector<HTMLElement>(`[aria-controls="${panel.id}"]`)?.click(),
    );
  },
};

const untilFound = (own: { forceMount?: boolean | undefined }) =>
  own.forceMount ? {} : UNTIL_FOUND;
// until-found:end

function Collapsible({ ...props }: React.ComponentProps<typeof CollapsiblePrimitive.Root>) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />;
}

function CollapsibleTrigger({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleTrigger>) {
  return <CollapsiblePrimitive.CollapsibleTrigger data-slot="collapsible-trigger" {...props} />;
}

function CollapsibleContent({
  ...props
}: React.ComponentProps<typeof CollapsiblePrimitive.CollapsibleContent>) {
  return (
    <CollapsiblePrimitive.CollapsibleContent
      data-slot="collapsible-content"
      {...untilFound(props)}
      {...props}
    />
  );
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
