"use client";

import type { StaffLinkComponent, StaffLinkProps } from "@auction/staff-ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type MouseEvent, createElement, useCallback, useMemo, useTransition } from "react";

/**
 * Navigation for a list whose state lives in the URL. Moves run in a transition, so `pending` is true
 * while the next state loads, for the controls that show it. The page's keyed `ListBoundary`
 * remounts on every query move, so the list's loading screen shows while the rows load (the table
 * does not keep its old rows). The links stay real links (middle-click and open-in-new-tab keep working).
 */
export function useListNavigation() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const navigate = useCallback(
    (href: string) => startTransition(() => router.push(href, { scroll: false })),
    [router],
  );
  const TransitionLink = useMemo<StaffLinkComponent>(() => {
    function ListLink({ href, onClick, children, ...rest }: StaffLinkProps) {
      return createElement(
        Link,
        {
          href,
          ...rest,
          onClick: (event: MouseEvent<HTMLAnchorElement>) => {
            onClick?.(event);
            const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
            if (event.defaultPrevented || event.button !== 0 || modified) return;
            event.preventDefault();
            navigate(href);
          },
        },
        children,
      );
    }
    return ListLink;
  }, [navigate]);
  return { pending, navigate, Link: TransitionLink };
}
