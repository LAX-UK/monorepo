"use client";

import { Collapsible as CollapsiblePrimitive } from "radix-ui";
import { useEffect } from "react";
import type * as React from "react";

// until-found:start
// until-found: rationale in docs/engineering/until-found.md (same block in 3 files, a test keeps them equal)
const P = '[data-slot="accordion-content"],[data-slot="collapsible-content"]';
const sync = (p: Element) => {
  const h = p as HTMLElement;
  if (h.dataset.state === "open") return h.removeAttribute("hidden");
  h.setAttribute("hidden", "until-found");
  h.style.display = "none";
  h.getClientRects();
  h.style.display = "";
};
const install = () => {
  const w = window as { __uf?: 1 };
  for (const p of document.querySelectorAll(`:is(${P})[data-state=open][hidden=until-found]`))
    p.removeAttribute("hidden");
  if (w.__uf) return;
  w.__uf = 1;
  document.querySelectorAll(P).forEach(sync);
  new MutationObserver((m) => {
    for (const r of m) if ((r.target as Element).matches(P)) sync(r.target as Element);
  }).observe(document, { subtree: true, attributeFilter: ["data-state"] });
  addEventListener(
    "beforematch",
    (e) =>
      document.querySelector<HTMLElement>(`[aria-controls="${(e.target as Element).id}"]`)?.click(),
    true,
  );
};
const useUntilFound = (own: { forceMount?: boolean | undefined }) => {
  useEffect(install, []);
  // `HIDDEN`: React writes `hidden` as a bare boolean; the keyword needs this spelling.
  return own.forceMount
    ? {}
    : {
        forceMount: true as const,
        HIDDEN: "until-found",
        ...(process.env.NODE_ENV !== "production" && { suppressHydrationWarning: true }),
      };
};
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
      {...useUntilFound(props)}
      {...props}
    />
  );
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
