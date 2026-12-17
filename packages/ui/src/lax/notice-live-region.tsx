"use client";

import * as React from "react";
import { cn } from "../lib/utils.js";

/**
 * The live region behind `NoticeLive`. It marks what arrives after it mounted with
 * `data-lax-raised` (the fade in motion.css); what it holds in its first render is never marked.
 */
export function NoticeLive({
  assertive = false,
  className,
  children,
}: {
  assertive?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const seen = React.useRef<WeakSet<Element> | null>(null);
  // After every commit, in the commit and before the first style: what is new is marked.
  React.useLayoutEffect(() => {
    const region = ref.current;
    if (!region) return;
    const known = seen.current;
    seen.current ??= new WeakSet();
    for (const child of region.children) {
      if (known && !known.has(child)) child.setAttribute("data-lax-raised", "");
      seen.current.add(child);
    }
  });
  // A child that appears by its own state change leaves this component alone.
  React.useEffect(() => {
    const region = ref.current;
    if (!region) return;
    const observer = new MutationObserver((records) => {
      for (const { addedNodes } of records)
        for (const node of addedNodes)
          if (node instanceof HTMLElement && !seen.current?.has(node)) {
            seen.current?.add(node);
            node.setAttribute("data-lax-raised", "");
          }
    });
    observer.observe(region, { childList: true });
    return () => observer.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      role={assertive ? "alert" : "status"}
      aria-live={assertive ? "assertive" : "polite"}
      aria-atomic="true"
      data-lax-live
      className={cn("empty:hidden", className)}
    >
      {children}
    </div>
  );
}
