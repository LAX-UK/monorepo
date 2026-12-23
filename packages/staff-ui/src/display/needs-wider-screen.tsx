import { Notice } from "@auction/ui/lax";
import type * as React from "react";

/** The narrowest screen the desktop-only tools work on: the `lg` breakpoint. */
export const NEEDS_WIDER_SCREEN_MIN_PX = 1024;

/**
 * A desktop-only tool on a narrow screen (MOB-2). Below 1024px it says so in a Notice, "Live
 * clerking needs a screen at least 1024px wide.", and shows `narrow` (a read-only view, or
 * nothing) instead of a broken layout. From 1024px it shows the tool. The switch is CSS only, so
 * the server and the browser render the same page and nothing flashes.
 */
export function NeedsWiderScreen({
  tool,
  description = "Open this page on a larger screen to use it.",
  narrow,
  children,
}: {
  /** What needs the room, in sentence case: "Live clerking", "Importing artworks". */
  tool: string;
  /** What to do instead, or what still works here. */
  description?: React.ReactNode;
  /** What a narrow screen shows under the notice, such as a read-only view. */
  narrow?: React.ReactNode;
  /** The tool itself, shown from 1024px. */
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="flex flex-col gap-6 lg:hidden" data-staff-narrow-screen="">
        <Notice
          tone="info"
          title={`${tool} needs a screen at least ${NEEDS_WIDER_SCREEN_MIN_PX}px wide.`}
        >
          {description}
        </Notice>
        {narrow}
      </div>
      <div className="hidden flex-col gap-6 lg:flex">{children}</div>
    </>
  );
}
