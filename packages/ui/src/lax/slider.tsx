"use client";

import { Slider as SliderPrimitive } from "radix-ui";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { useField } from "./field.js";

export type SliderProps = Omit<
  React.ComponentPropsWithoutRef<typeof SliderPrimitive.Root>,
  "aria-label" | "aria-labelledby"
> & {
  /**
   * Names each thumb: one string for a single value, or one per thumb for a range
   * (`["Lowest price", "Highest price"]`). Radix names the thumbs, not the root. Inside a `Field`
   * a single thumb is named by the field's label and this can be left out.
   */
  thumbLabel?: string | readonly string[];
  /** Says a value in words for assistive technology ("£1,200"); the number is read otherwise. */
  getValueText?: (value: number) => string;
  invalid?: boolean;
};

/**
 * Choose a number, or a range of two, by dragging or with the arrow keys (Home and End go to
 * the ends, Page Up and Down take bigger steps). The row is 44px tall, so a finger finds the
 * track, and each thumb has a larger invisible target than its 20px circle. It reads its label,
 * hint and error from the surrounding `Field`. A slider has no text entry: when the exact
 * figure matters, pair it with a field.
 */
export const Slider = React.forwardRef<React.ElementRef<typeof SliderPrimitive.Root>, SliderProps>(
  (
    {
      className,
      defaultValue,
      value,
      min = 0,
      max = 100,
      thumbLabel,
      getValueText,
      invalid,
      disabled,
      onValueChange,
      ...props
    },
    ref,
  ) => {
    const field = useField();
    const [inner, setInner] = React.useState<number[]>(() => defaultValue ?? [min]);
    const current = value ?? inner;
    const thumbCount = current.length;
    const isInvalid = invalid ?? field?.invalid ?? false;
    const isDisabled = disabled ?? field?.disabled ?? false;
    const labels = typeof thumbLabel === "string" ? [thumbLabel] : thumbLabel;
    const describedBy = props["aria-describedby"] ?? field?.describedBy;
    return (
      <SliderPrimitive.Root
        ref={ref}
        data-slot="slider"
        {...(isInvalid ? { "data-invalid": "" } : {})}
        {...(value !== undefined ? { value } : {})}
        {...(defaultValue !== undefined ? { defaultValue } : {})}
        min={min}
        max={max}
        onValueChange={(next) => {
          setInner(next);
          onValueChange?.(next);
        }}
        disabled={isDisabled}
        className={cn(
          "group/slider relative flex min-h-lax-control-lg w-full touch-none items-center select-none",
          "data-[disabled]:cursor-not-allowed",
          className,
        )}
        {...props}
      >
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-lax-line-strong group-data-[invalid]/slider:bg-lax-danger-bg group-data-[disabled]/slider:bg-lax-line"
        >
          <SliderPrimitive.Range
            data-slot="slider-range"
            className="absolute h-full bg-lax-ink group-data-[invalid]/slider:bg-lax-danger group-data-[disabled]/slider:bg-lax-disabled-fg"
          />
        </SliderPrimitive.Track>
        {Array.from({ length: thumbCount }, (_, index) => {
          const label = labels?.[index];
          return (
            <SliderPrimitive.Thumb
              key={`thumb-${String(index)}`}
              data-slot="slider-thumb"
              {...(label
                ? { "aria-label": label }
                : thumbCount === 1 && field
                  ? { "aria-labelledby": field.labelId }
                  : {})}
              {...(isInvalid ? { "aria-invalid": true } : {})}
              {...(describedBy ? { "aria-describedby": describedBy } : {})}
              {...(getValueText
                ? {
                    "aria-valuetext": getValueText(current[index] ?? min),
                  }
                : {})}
              className={cn(
                "relative block size-5 rounded-full border-2 border-lax-ink bg-lax-surface shadow-lax-xs transition-[border-color]",
                // A 44px target around the 20px circle, without changing what is drawn.
                "after:absolute after:-inset-3 after:content-['']",
                "hover:border-lax-ink-hover lax-focus",
                "group-data-[invalid]/slider:border-lax-danger",
                "data-[disabled]:pointer-events-none data-[disabled]:border-lax-disabled-fg data-[disabled]:bg-lax-sunken",
              )}
            />
          );
        })}
      </SliderPrimitive.Root>
    );
  },
);
Slider.displayName = "Slider";
