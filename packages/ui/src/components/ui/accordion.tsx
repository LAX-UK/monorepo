"use client";

import { ChevronDownIcon } from "lucide-react";
import { Accordion as AccordionPrimitive } from "radix-ui";
import { useEffect } from "react";
import type * as React from "react";

import { cn } from "../../lib/utils.js";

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

function Accordion({ ...props }: React.ComponentProps<typeof AccordionPrimitive.Root>) {
  return <AccordionPrimitive.Root data-slot="accordion" {...props} />;
}

function AccordionItem({
  className,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Item>) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      className={cn("border-b last:border-b-0", className)}
      {...props}
    />
  );
}

type AccordionTriggerProps = React.ComponentProps<typeof AccordionPrimitive.Trigger> & {
  /**
   * What wraps the trigger. Defaults to a level 3 heading. Pass `div` when the trigger is a plain
   * control (for example "On this page") that should not appear in the page's heading outline, or
   * another heading level to follow the surrounding headings.
   */
  headingAs?: "h2" | "h3" | "h4" | "div";
};

function AccordionTrigger({
  className,
  children,
  headingAs: Heading = "h3",
  ...props
}: AccordionTriggerProps) {
  return (
    <AccordionPrimitive.Header asChild>
      <Heading className="flex">
        <AccordionPrimitive.Trigger
          data-slot="accordion-trigger"
          className={cn(
            "flex flex-1 items-start justify-between gap-4 rounded-md py-4 text-left text-sm font-medium outline-none hover:underline focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 [&[data-state=open]>svg]:rotate-180",
            className,
          )}
          {...props}
        >
          {children}
          <ChevronDownIcon className="pointer-events-none size-4 shrink-0 translate-y-0.5 text-muted-foreground transition-transform duration-lax-enter" />
        </AccordionPrimitive.Trigger>
      </Heading>
    </AccordionPrimitive.Header>
  );
}

function AccordionContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof AccordionPrimitive.Content>) {
  return (
    <AccordionPrimitive.Content
      data-slot="accordion-content"
      className="overflow-hidden text-sm data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down"
      {...useUntilFound(props)}
      {...props}
    >
      <div className={cn("pt-0 pb-4", className)}>{children}</div>
    </AccordionPrimitive.Content>
  );
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
