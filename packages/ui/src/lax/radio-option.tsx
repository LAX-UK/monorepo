"use client";

import type { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { GroupStateContext, Radio, type RadioProps } from "./radio-group.js";

export type RadioOptionProps = Omit<RadioProps, "children" | "aria-label" | "aria-labelledby"> & {
  label: React.ReactNode;
  /** One line under the label saying what the choice means; read with the radio. */
  description?: React.ReactNode;
};

/**
 * One choice as a row: the radio, its label (a click anywhere on the row chooses) and an optional description
 * that the radio reads as its own. A disabled option reads at full contrast in the muted colour,
 * never dimmed to nothing.
 */
export const RadioOption = React.forwardRef<
  React.ElementRef<typeof RadioGroupPrimitive.Item>,
  RadioOptionProps
>(({ label, description, id, disabled, className, ...props }, ref) => {
  const group = React.useContext(GroupStateContext);
  const autoId = React.useId();
  const radioId = id ?? `radio-${autoId}`;
  const descriptionId = description ? `${radioId}-description` : undefined;
  const blocked = Boolean(disabled) || group.disabled;
  const describedBy =
    [props["aria-describedby"], descriptionId].filter(Boolean).join(" ") || undefined;
  return (
    <div
      className={cn(
        "relative flex min-w-0 items-start gap-2.5 py-0.5 in-data-[lax-density=client]:gap-3 in-data-[lax-density=client]:py-3",
        className,
      )}
    >
      <span className="relative z-10 flex h-5 shrink-0 items-center">
        <Radio
          ref={ref}
          id={radioId}
          disabled={disabled}
          {...props}
          {...(describedBy ? { "aria-describedby": describedBy } : {})}
        />
      </span>
      <span className="flex min-w-0 max-w-prose flex-col">
        <label
          htmlFor={radioId}
          className={cn(
            // The label stretches over the whole row, so a tap anywhere on it chooses.
            "text-lax-ui font-medium after:absolute after:inset-0",
            blocked ? "cursor-not-allowed text-lax-muted" : "cursor-pointer text-lax-fg",
          )}
        >
          {label}
        </label>
        {description ? (
          <span
            id={descriptionId}
            className="text-lax-12 text-lax-muted in-data-[lax-density=client]:text-lax-13"
          >
            {description}
          </span>
        ) : null}
      </span>
    </div>
  );
});
RadioOption.displayName = "RadioOption";
