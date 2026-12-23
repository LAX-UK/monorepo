import { ChevronDown } from "lucide-react";
import { Children, cloneElement, isValidElement, useId } from "react";
import type * as React from "react";
import { cn } from "../lib/utils.js";

/*
 * Native `details` / `summary`, no script. A closed answer stays in the page, so find-in-page
 * (and a link to a fragment inside it) opens it with the browser's own behaviour, and the page
 * ships no client JavaScript for it. Every panel is `details[data-slot="disclosure"]`; the open
 * fade follows in a separate change (`::details-content` in motion.css), which will honour staff
 * density and reduced motion. Nothing here sets a transition.
 */

const FOCUS = "lax-focus lax-target";
const SUMMARY = `${FOCUS} flex min-h-lax-control-lg w-full cursor-pointer list-none items-center justify-between gap-4 rounded-lax-control py-3 text-left font-lax text-lax-14 font-medium text-lax-fg marker:content-none hover:text-lax-ink-hover [&::-webkit-details-marker]:hidden`;
const STATIC_ROW =
  "flex min-h-lax-control-lg w-full cursor-not-allowed items-center justify-between gap-4 py-3 text-left font-lax text-lax-14 font-medium text-lax-disabled-fg";
const CHEVRON =
  "pointer-events-none size-4 shrink-0 text-lax-muted transition-transform duration-lax-enter motion-reduce:transition-none group-open/d:rotate-180";
const PANEL = "pb-4 font-lax text-lax-14 text-lax-muted";
const FRAME = "rounded-lax-card border border-lax-line bg-lax-surface px-4";

type Heading = "h2" | "h3" | "h4" | "div";

function Title({ as: Tag, children }: { as: Heading | undefined; children: React.ReactNode }) {
  // A heading inside `summary` is allowed by the HTML spec; without one the title is plain text.
  if (!Tag) return <span className="min-w-0 flex-1">{children}</span>;
  return <Tag className="m-0 min-w-0 flex-1 text-inherit [font:inherit]">{children}</Tag>;
}

export type DisclosureProps = {
  /** The always-visible line that opens and closes the panel. */
  title: React.ReactNode;
  children: React.ReactNode;
  /** Open on first render (the `open` attribute). */
  defaultOpen?: boolean;
  /** Sets the open state and follows later changes of the prop; the reader can still toggle it. */
  open?: boolean;
  /** Called with the new state after the panel opens or closes. */
  onOpenChange?: (open: boolean) => void;
  /** Shows the title greyed out and not interactive. A disabled panel shows its body only if open. */
  disabled?: boolean;
  /** Draws the card frame around it. Without it the disclosure sits on the page. */
  framed?: boolean;
  /** Joins the title to a heading of this level inside the summary. Default: no heading. */
  headingAs?: Heading;
  /** Panels with the same name open one at a time. */
  name?: string;
  className?: string;
  /** Joined to the summary's classes (merged, so it can replace a kit class). */
  summaryClassName?: string;
  /** Joined to the panel's classes (merged, so it can replace a kit class). */
  panelClassName?: string;
  /** Joined to the chevron's classes (merged, so it can replace a kit class). */
  chevronClassName?: string;
  /** Leaves the trailing chevron out, for a title that draws its own (turn it with `group-open/d:`). */
  hideChevron?: boolean;
};

function Panel({
  title,
  children,
  open,
  onOpenChange,
  disabled,
  headingAs,
  name,
  className,
  summaryClassName,
  panelClassName,
  chevronClassName,
  hideChevron,
}: Omit<DisclosureProps, "defaultOpen" | "framed">) {
  if (disabled) {
    return (
      <div data-slot="disclosure-disabled" className={className}>
        <div className={STATIC_ROW}>
          <Title as={headingAs}>{title}</Title>
          {hideChevron ? null : (
            <ChevronDown
              aria-hidden
              className={cn(CHEVRON, "text-lax-disabled-fg", chevronClassName)}
            />
          )}
        </div>
        {open ? <div className={cn(PANEL, panelClassName)}>{children}</div> : null}
      </div>
    );
  }
  return (
    <details
      data-slot="disclosure"
      className={cn("group/d", className)}
      {...(open ? { open: true } : {})}
      {...(name ? { name } : {})}
      {...(onOpenChange
        ? {
            onToggle: (e: React.SyntheticEvent<HTMLDetailsElement>) =>
              onOpenChange(e.currentTarget.open),
          }
        : {})}
    >
      <summary data-slot="disclosure-summary" className={cn(SUMMARY, summaryClassName)}>
        <Title as={headingAs}>{title}</Title>
        {hideChevron ? null : <ChevronDown aria-hidden className={cn(CHEVRON, chevronClassName)} />}
      </summary>
      <div data-slot="disclosure-panel" className={cn(PANEL, panelClassName)}>
        {children}
      </div>
    </details>
  );
}

/**
 * One panel that opens and closes: optional detail, "show more", a terms block. For several
 * panels that belong together (an FAQ) use `DisclosureGroup`. It is a native `details` with a
 * `summary`: the closed panel stays in the page and page search opens it.
 */
export function Disclosure({
  title,
  children,
  defaultOpen,
  open,
  onOpenChange,
  disabled,
  framed = false,
  headingAs,
  name,
  className,
  summaryClassName,
  panelClassName,
  chevronClassName,
  hideChevron,
}: DisclosureProps) {
  return (
    <Panel
      title={title}
      open={open ?? defaultOpen ?? false}
      {...(onOpenChange ? { onOpenChange } : {})}
      {...(disabled !== undefined ? { disabled } : {})}
      {...(headingAs ? { headingAs } : {})}
      {...(name ? { name } : {})}
      {...(summaryClassName ? { summaryClassName } : {})}
      {...(panelClassName ? { panelClassName } : {})}
      {...(chevronClassName ? { chevronClassName } : {})}
      {...(hideChevron ? { hideChevron } : {})}
      className={cn(framed && FRAME, className)}
    >
      {children}
    </Panel>
  );
}

export type DisclosureGroupProps = (
  | {
      /** One open at a time: the items share a `name`, so opening one closes the others. */
      type?: "single";
      /** The item open on first render. */
      defaultValue?: string;
    }
  | {
      /** Any number open. */
      type: "multiple";
      /** The items open on first render. */
      defaultValue?: string[];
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
  const name = useId();
  const type = root.type ?? "single";
  const opened = new Set(
    Array.isArray(root.defaultValue)
      ? root.defaultValue
      : root.defaultValue
        ? [root.defaultValue]
        : [],
  );
  return (
    <div data-slot="disclosure-group" className={cn(framed && FRAME, className)}>
      {Children.map(children, (child) => {
        if (!isValidElement<DisclosureItemProps>(child) || child.type !== DisclosureItem)
          return child;
        return cloneElement(child, {
          ...(type === "single" ? { name } : {}),
          defaultOpen: opened.has(child.props.value),
        });
      })}
    </div>
  );
}

export type DisclosureItemProps = {
  value: string;
  title: React.ReactNode;
  children: React.ReactNode;
  /**
   * A heading the title sits in, inside the summary. Leave it out for an FAQ: the section's own
   * heading is the outline and a question is a control, not a heading.
   */
  headingAs?: Heading;
  disabled?: boolean;
  className?: string;
  summaryClassName?: string;
  panelClassName?: string;
  chevronClassName?: string;
  hideChevron?: boolean;
  /** Set by `DisclosureGroup`. */
  name?: string;
  /** Set by `DisclosureGroup`. */
  defaultOpen?: boolean;
};

/**
 * One item of a `DisclosureGroup`. The group sets `name` and `defaultOpen` on its direct children
 * only: an item inside a wrapper element or a fragment is not reached, so it gets no shared name
 * (it will not close its siblings) and ignores the group's `defaultValue`. Keep items as direct
 * children of the group.
 */
export function DisclosureItem({
  title,
  children,
  headingAs,
  disabled,
  className,
  summaryClassName,
  panelClassName,
  chevronClassName,
  hideChevron,
  name,
  defaultOpen,
}: DisclosureItemProps) {
  return (
    <Panel
      title={title}
      open={defaultOpen ?? false}
      {...(disabled !== undefined ? { disabled } : {})}
      {...(headingAs ? { headingAs } : {})}
      {...(name ? { name } : {})}
      {...(summaryClassName ? { summaryClassName } : {})}
      {...(panelClassName ? { panelClassName } : {})}
      {...(chevronClassName ? { chevronClassName } : {})}
      {...(hideChevron ? { hideChevron } : {})}
      className={cn("border-b border-lax-line last:border-b-0", className)}
    >
      {children}
    </Panel>
  );
}
