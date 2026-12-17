"use client";

import * as React from "react";
import { BusyMark } from "./busy-mark.js";
import { Button, type ButtonProps } from "./button.js";

export type BusyButtonProps = Omit<ButtonProps, "busy" | "loading"> & {
  /** Shows the busy mark and `aria-busy`. Unlike `Button loading`, the press still reaches `onClick`. */
  busy?: boolean;
};

/**
 * `Button` with a `busy` state that keeps `onClick`: for a trigger that is busy because it is
 * open or working (a Popover or Dialog trigger, whose click must still toggle it). It is its own
 * module so the `Button` every page loads does not carry it. Everything else is `Button`'s.
 */
export const BusyButton = React.forwardRef<HTMLButtonElement, BusyButtonProps>(
  ({ busy = false, icon, ...props }, ref) => (
    <Button
      ref={ref}
      icon={busy ? <BusyMark /> : icon}
      {...(busy ? { "aria-busy": true, "data-busy": "" } : {})}
      {...props}
    />
  ),
);
BusyButton.displayName = "BusyButton";
