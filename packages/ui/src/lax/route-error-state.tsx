"use client";

import type { LaxBrandProduct } from "@auction/branding";
import type * as React from "react";
import { useEffect, useRef } from "react";
import { ButtonLink } from "./button-link.js";
import { Button } from "./button.js";
import { EmptyState } from "./empty-state.js";
import { ERROR_STATE_COPY, errorReferenceLine, homePageLinkLabel } from "./error-copy.js";

type RouteError = Error & { digest?: string };

/** One of the two ways out of a route error, for a product that draws its own buttons. */
export type RouteErrorAction =
  | { kind: "retry"; priority: "primary"; label: string; onClick: () => void }
  | { kind: "home"; priority: "secondary"; label: string; href: string };

export type RouteErrorStateProps = {
  /** What the route's `error.tsx` was given. Its `digest` becomes the reference line. */
  error: RouteError;
  /** The route's `reset`; "Try again" re-renders the segment. */
  reset: () => void;
  /** The product the page belongs to. It names the way home ("Go to the LAX Shop home page"). */
  product: LaxBrandProduct;
  /**
   * Sends the error to the app's error reporting (e.g. the app's `useReportRouteError` body),
   * once per error. An inline function is fine: a new callback on a re-render does not report the
   * same error again.
   */
  report?: (error: RouteError) => void;
  /** Where the way home goes. The product's home page by default. */
  homeHref?: string;
  /** Replaces the way home's label, for a product whose home is not a home page ("Go to my account"). */
  homeLabel?: string;
  /** The app's link component (e.g. `next/link`); a plain anchor when left out. */
  Link?: React.ElementType;
  /** Replaces "Something went wrong", for a failure the page can name. */
  title?: string;
  /**
   * Replaces the standard sentence, e.g. the error message in development. It wraps anywhere, so a
   * long unbroken token (a stack trace path) cannot push a phone screen sideways.
   */
  description?: React.ReactNode;
  /**
   * h1 by default: the state stands in for the page, so the h1 takes focus when it appears and
   * the screen reader reads it from there. h2 or h3 when it replaces one section of a page that
   * keeps its own h1: the page keeps focus, and the state is announced politely instead.
   */
  headingLevel?: "h1" | "h2" | "h3";
  /** Draws the actions with the product's own buttons. The kit's lax buttons when left out. */
  renderAction?: (action: RouteErrorAction) => React.ReactNode;
  className?: string;
};

function defaultAction(action: RouteErrorAction, Link: React.ElementType | undefined) {
  if (action.kind === "retry") {
    return (
      <Button variant="primary" onClick={action.onClick}>
        {action.label}
      </Button>
    );
  }
  return (
    <ButtonLink href={action.href} variant="secondary" {...(Link ? { Link } : {})}>
      {action.label}
    </ButtonLink>
  );
}

/** Reports each error once, even with an inline callback or React's development double effect. */
function useReportOnce(error: RouteError, report: RouteErrorStateProps["report"]) {
  const reportRef = useRef(report);
  const reportedRef = useRef<RouteError | null>(null);
  useEffect(() => {
    reportRef.current = report;
  });
  useEffect(() => {
    if (reportedRef.current === error) return;
    reportedRef.current = error;
    reportRef.current?.(error);
  }, [error]);
}

/**
 * A client route that failed to render, in one wording for every client product (IDS-34):
 * "Something went wrong", the shared sentence, "Try again" and the way home, and a small
 * "Reference {digest}" line support can match to a log (CSW-51). The error is reported through
 * `report` so no route forgets to (CSW-50).
 *
 * One announcement rule (CSW-52): a full-page error (h1) moves focus to its heading, which
 * the screen reader then reads; a section error (h2, h3) is a polite status, so it never
 * interrupts. Neither is an assertive alert.
 */
export function RouteErrorState({
  error,
  reset,
  product,
  report,
  homeHref = "/",
  homeLabel,
  Link,
  title = ERROR_STATE_COPY.error.title,
  description = ERROR_STATE_COPY.error.description,
  headingLevel = "h1",
  renderAction,
  className,
}: RouteErrorStateProps) {
  useReportOnce(error, report);

  const isPage = headingLevel === "h1";
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isPage) return;
    const heading = rootRef.current?.querySelector<HTMLElement>("h1");
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }, [isPage]);

  const draw = renderAction ?? ((action: RouteErrorAction) => defaultAction(action, Link));
  const digest = error.digest?.trim();

  return (
    <div ref={rootRef} data-route-error role={isPage ? undefined : "status"} className={className}>
      <EmptyState
        layout={isPage ? "page" : "inline"}
        illustration="askew"
        headingLevel={headingLevel}
        title={title}
        description={
          <>
            <span className="[overflow-wrap:anywhere]">{description}</span>
            {digest ? (
              <span data-route-error-reference className="mt-2 block text-lax-12 leading-5">
                {errorReferenceLine(digest)}
              </span>
            ) : null}
          </>
        }
        actions={
          <>
            {draw({
              kind: "retry",
              priority: "primary",
              label: ERROR_STATE_COPY.retry,
              onClick: () => reset(),
            })}
            {draw({
              kind: "home",
              priority: "secondary",
              label: homeLabel ?? homePageLinkLabel(product),
              href: homeHref,
            })}
          </>
        }
        className="[&_h1]:outline-none"
      />
    </div>
  );
}
