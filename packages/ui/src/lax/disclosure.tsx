"use client";

import { ChevronDown } from "lucide-react";
import { Accordion as AccordionPrimitive, Collapsible as CollapsiblePrimitive } from "radix-ui";
import type * as React from "react";
import { cn } from "../lib/utils.js";

/*
 * Both parts carry the `data-slot` names the kit's disclosure motion keys on (motion.css, the
 * "Disclosures" block): `collapsible-*` for a single Disclosure and `accordion-*` for a group.
 * The panel's own element holds the content and the fade runs on its children, so the content
 * sits in one wrapper `div`. Nothing here sets a transition; the stylesheet does, and honours
 * staff density and reduced motion.
 */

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

const TRIGGER =
  "lax-focus lax-target flex min-h-lax-control-lg w-full items-center justify-between gap-4 rounded-lax-control py-3 text-left font-lax text-lax-14 font-medium text-lax-fg hover:text-lax-ink-hover disabled:cursor-not-allowed disabled:text-lax-disabled-fg [&[data-state=open]>svg]:rotate-180";
const CHEVRON =
  "pointer-events-none size-4 shrink-0 text-lax-muted transition-transform duration-lax-enter motion-reduce:transition-none";
const PANEL = "pb-4 font-lax text-lax-14 text-lax-muted";
const FRAME = "rounded-lax-card border border-lax-line bg-lax-surface px-4";

export type DisclosureProps = {
  /** The always-visible line that opens and closes the panel. */
  title: React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  /** Draws the card frame around it. Without it the disclosure sits on the page. */
  framed?: boolean;
  className?: string;
};

/**
 * One panel that opens and closes: optional detail, "show more", a terms block. For several
 * panels that belong together (an FAQ) use `DisclosureGroup`. The trigger is a button with
 * `aria-expanded`; the closed panel stays in the page, hidden until found, so page search opens it.
 */
export function Disclosure({
  title,
  children,
  defaultOpen,
  open,
  onOpenChange,
  disabled,
  framed = false,
  className,
}: DisclosureProps) {
  return (
    <CollapsiblePrimitive.Root
      data-slot="collapsible"
      {...(defaultOpen !== undefined ? { defaultOpen } : {})}
      {...(open !== undefined ? { open } : {})}
      {...(onOpenChange ? { onOpenChange } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
      className={cn(framed && FRAME, className)}
    >
      <CollapsiblePrimitive.Trigger data-slot="collapsible-trigger" className={TRIGGER}>
        {title}
        <ChevronDown aria-hidden className={CHEVRON} />
      </CollapsiblePrimitive.Trigger>
      <CollapsiblePrimitive.Content data-slot="collapsible-content" {...untilFound({})}>
        <div className={PANEL}>{children}</div>
      </CollapsiblePrimitive.Content>
    </CollapsiblePrimitive.Root>
  );
}

export type DisclosureGroupProps = (
  | {
      type?: "single";
      value?: string;
      defaultValue?: string;
      onValueChange?: (value: string) => void;
      /** Lets the open item be closed again. Defaults to true. */
      collapsible?: boolean;
    }
  | {
      type: "multiple";
      value?: string[];
      defaultValue?: string[];
      onValueChange?: (value: string[]) => void;
    }
) & {
  /** Draws one card frame around the group. */
  framed?: boolean;
  className?: string;
  children: React.ReactNode;
};

/** Several disclosures that belong together, one open at a time (`single`) or any number (`multiple`). */
export function DisclosureGroup({
  framed = false,
  className,
  children,
  ...root
}: DisclosureGroupProps) {
  const props = { ...root, type: root.type ?? "single" } as React.ComponentProps<
    typeof AccordionPrimitive.Root
  >;
  if (props.type === "single" && !("collapsible" in root)) props.collapsible = true;
  return (
    <AccordionPrimitive.Root
      data-slot="accordion"
      {...props}
      className={cn(framed && FRAME, className)}
    >
      {children}
    </AccordionPrimitive.Root>
  );
}

export type DisclosureItemProps = {
  value: string;
  title: React.ReactNode;
  children: React.ReactNode;
  /** The heading the title sits in. `div` when it should not join the page outline. */
  headingAs?: "h2" | "h3" | "h4" | "div";
  disabled?: boolean;
  className?: string;
};

/** One item of a `DisclosureGroup`; the title is a heading wrapping the trigger button. */
export function DisclosureItem({
  value,
  title,
  children,
  headingAs: Heading = "h3",
  disabled,
  className,
}: DisclosureItemProps) {
  return (
    <AccordionPrimitive.Item
      data-slot="accordion-item"
      value={value}
      {...(disabled !== undefined ? { disabled } : {})}
      className={cn("border-b border-lax-line last:border-b-0", className)}
    >
      <AccordionPrimitive.Header asChild>
        <Heading className="flex">
          <AccordionPrimitive.Trigger data-slot="accordion-trigger" className={TRIGGER}>
            {title}
            <ChevronDown aria-hidden className={CHEVRON} />
          </AccordionPrimitive.Trigger>
        </Heading>
      </AccordionPrimitive.Header>
      <AccordionPrimitive.Content data-slot="accordion-content" {...untilFound({})}>
        <div className={PANEL}>{children}</div>
      </AccordionPrimitive.Content>
    </AccordionPrimitive.Item>
  );
}
