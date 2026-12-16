"use client";

import * as React from "react";
import { cn } from "../lib/utils.js";
import { FieldError } from "./field.js";
import { Radio, RadioGroup } from "./radio-group.js";

export type RadioCardOption = {
  value: string;
  label: React.ReactNode;
  /** One line under the label saying what the choice means; read with the radio. */
  description?: React.ReactNode;
  /** Shown at the end of the card's first line, such as a price. */
  meta?: React.ReactNode;
  disabled?: boolean;
  /** Id for this option's radio, so an error summary can link to it; generated otherwise. */
  id?: string;
};

export type RadioCardGroupProps = {
  /** The group's name, read before the options: "Who is this account for?". */
  legend: string;
  /** Keeps the legend for assistive technology only, when a heading above already says it. */
  hideLegend?: boolean;
  value: string;
  onValueChange: (value: string) => void;
  options: readonly RadioCardOption[];
  /** Shown under the cards and announced; marks the group invalid. */
  error?: string | null | undefined;
  disabled?: boolean;
  /** Passed to the first option's radio, so a form can focus it or forward a ref. */
  inputRef?: React.Ref<HTMLButtonElement>;
  className?: string;
  /** Classes for each card, such as a column span. */
  optionClassName?: string;
};

/**
 * Each card is a `RadioOption`'s row on a bordered card: the lax `Radio`, a label that stretches
 * over the whole card (a tap anywhere chooses), and a description the radio reads as its own.
 * The chosen card has a 2px ink edge, the same as `PresetCards`, so it reads without colour. Use
 * it for a few choices that need a sentence each (account type, what happens to an unsold lot);
 * for a plain list of short options use `RadioGroup` with `RadioOption`s, and for settings on a
 * page use `PresetCards`.
 */
export function RadioCardGroup({
  legend,
  hideLegend = false,
  value,
  onValueChange,
  options,
  error,
  disabled,
  inputRef,
  className,
  optionClassName,
}: RadioCardGroupProps) {
  const groupId = React.useId();
  const legendId = `${groupId}-legend`;
  const errorId = error ? `${groupId}-error` : undefined;
  return (
    <fieldset
      data-slot="radio-card-group"
      {...(error ? { "data-invalid": "" } : {})}
      className={cn("min-w-0", className)}
    >
      <legend
        id={legendId}
        className={cn(hideLegend ? "sr-only" : "mb-2 text-lax-ui font-medium text-lax-fg")}
      >
        {legend}
      </legend>
      <RadioGroup
        value={value}
        onValueChange={onValueChange}
        aria-labelledby={legendId}
        {...(errorId ? { "aria-describedby": errorId } : {})}
        invalid={Boolean(error)}
        {...(disabled !== undefined ? { disabled } : {})}
        className="gap-3 in-data-[lax-density=client]:gap-3"
      >
        {options.map((option, index) => {
          const radioId = option.id ?? `${groupId}-${option.value}`;
          const descriptionId = option.description ? `${radioId}-description` : undefined;
          const blocked = Boolean(option.disabled || disabled);
          return (
            <div
              key={option.value}
              data-slot="radio-card"
              className={cn(
                "relative flex min-w-0 items-start gap-3 rounded-lax-card border bg-lax-surface p-4 transition-[border-color]",
                "border-lax-line-strong hover:border-lax-control-edge",
                "has-[[data-state=checked]]:border-lax-ink has-[[data-state=checked]]:shadow-[inset_0_0_0_1px_var(--lax-ink)]",
                "has-[:disabled]:border-lax-line has-[:disabled]:bg-lax-sunken has-[:disabled]:hover:border-lax-line",
                optionClassName,
              )}
            >
              <span className="relative z-10 flex h-5 shrink-0 items-center">
                <Radio
                  ref={index === 0 ? inputRef : undefined}
                  id={radioId}
                  value={option.value}
                  disabled={option.disabled}
                  {...(descriptionId ? { "aria-describedby": descriptionId } : {})}
                />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex items-baseline justify-between gap-3">
                  <label
                    htmlFor={radioId}
                    className={cn(
                      "radio-card__label min-w-0 text-lax-ui font-semibold",
                      // The label stretches over the whole card, so a tap anywhere chooses.
                      "after:absolute after:inset-0 after:rounded-lax-card",
                      blocked ? "cursor-not-allowed text-lax-muted" : "cursor-pointer text-lax-fg",
                    )}
                  >
                    {option.label}
                  </label>
                  {option.meta ? (
                    <span
                      className={cn(
                        "radio-card__meta shrink-0 text-lax-ui font-semibold tabular-nums",
                        blocked ? "text-lax-muted" : "text-lax-fg",
                      )}
                    >
                      {option.meta}
                    </span>
                  ) : null}
                </span>
                {option.description ? (
                  <span
                    id={descriptionId}
                    className="radio-card__description text-lax-12 text-lax-muted in-data-[lax-density=client]:text-lax-13"
                  >
                    {option.description}
                  </span>
                ) : null}
              </span>
            </div>
          );
        })}
      </RadioGroup>
      {error ? (
        <div className="mt-1.5">
          <FieldError id={errorId}>{error}</FieldError>
        </div>
      ) : null}
    </fieldset>
  );
}
