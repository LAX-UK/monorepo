"use client";

import { ChevronDownIcon } from "lucide-react";
import { Accordion as AccordionPrimitive } from "radix-ui";
import type * as React from "react";

import { cn } from "../../lib/utils.js";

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
      {...untilFound(props)}
      {...props}
    >
      <div className={cn("pt-0 pb-4", className)}>{children}</div>
    </AccordionPrimitive.Content>
  );
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
