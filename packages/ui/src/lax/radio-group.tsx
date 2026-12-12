"use client";

import { RadioGroup as RadioGroupPrimitive } from "radix-ui";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { useField } from "./field.js";

/**
 * The box a radio shares with `Checkbox`: size, edge, focus ring and disabled look. It is kept
 * here, not imported from the checkbox module, so the checkbox stays untouched; a test holds the
 * two in step.
 */
export const RADIO_BOX_CLASS_FOR_TEST =
  "peer group inline-grid size-4 shrink-0 place-items-center border bg-lax-surface text-lax-on-ink " +
  "in-data-[lax-density=client]:size-5 " +
  "border-lax-control-edge hover:border-lax-control-edge-hover " +
  "transition-[background-color,border-color] " +
  "lax-focus " +
  "disabled:cursor-not-allowed disabled:border-lax-line disabled:bg-lax-sunken disabled:text-lax-disabled-fg";

export type RadioGroupLayout = "vertical" | "horizontal";

/** What a group tells its options: whether it is invalid or disabled. */
type GroupState = { invalid: boolean; disabled: boolean };
export const GroupStateContext = React.createContext<GroupState>({
  invalid: false,
  disabled: false,
});

/** Option rows carry their own padding (44px tall at the client density), so the gaps are small. */
const LAYOUT: Record<RadioGroupLayout, string> = {
  vertical: "grid gap-1 in-data-[lax-density=client]:gap-0",
  horizontal: "flex flex-wrap gap-x-6 gap-y-1 in-data-[lax-density=client]:gap-y-0",
};

export type RadioGroupProps = Omit<
  React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Root>,
  "orientation"
> & {
  /**
   * `vertical` stacks the options (the default); `horizontal` lays them in a row that wraps on a
   * narrow screen. Arrow keys move between options in both, as the radio pattern asks.
   */
  layout?: RadioGroupLayout;
  /** Marks the group invalid; inside a `Field` with an error it is set for you. */
  invalid?: boolean;
};

/**
 * A choose-one group: one tab stop, arrow keys move the choice (Radix roving focus), and the
 * group is named by its `Field` label, described by the field's hint and error, and marked
 * invalid when the field has an error. Without a `Field`, give it `aria-label` or
 * `aria-labelledby`. Put `RadioOption`s (`./radio-option`) inside, or bare `Radio`s with your own labels.
 */
export const RadioGroup = React.forwardRef<
  React.ElementRef<typeof RadioGroupPrimitive.Root>,
  RadioGroupProps
>(({ layout = "vertical", invalid, disabled, className, id, ...props }, ref) => {
  const field = useField();
  const isInvalid = invalid ?? field?.invalid ?? false;
  const isDisabled = disabled ?? field?.disabled ?? false;
  const named = props["aria-label"] !== undefined || props["aria-labelledby"] !== undefined;
  const describedBy = props["aria-describedby"] ?? field?.describedBy;
  const state = React.useMemo(
    () => ({ invalid: isInvalid, disabled: isDisabled }),
    [isInvalid, isDisabled],
  );
  return (
    <GroupStateContext.Provider value={state}>
      <RadioGroupPrimitive.Root
        ref={ref}
        id={id ?? field?.controlId}
        disabled={isDisabled}
        aria-orientation={layout}
        aria-invalid={isInvalid || undefined}
        {...(field && !named ? { "aria-labelledby": field.labelId } : {})}
        {...(describedBy ? { "aria-describedby": describedBy } : {})}
        {...(field?.required && props.required === undefined ? { "aria-required": true } : {})}
        className={cn(LAYOUT[layout], className)}
        {...props}
      />
    </GroupStateContext.Provider>
  );
});
RadioGroup.displayName = "RadioGroup";

export type RadioProps = React.ComponentPropsWithoutRef<typeof RadioGroupPrimitive.Item>;

/**
 * The radio button on its own, a sibling of `Checkbox`: the same 16px box (20px in the client
 * workspace), 3:1 control edge, focus ring and disabled look, round, with an ink edge and dot
 * when chosen. Name it with a label (`RadioOption` does) or `aria-label`. The visible circle is
 * not the touch target; `RadioOption` gives the row its 44px at the client density.
 */
export const Radio = React.forwardRef<
  React.ElementRef<typeof RadioGroupPrimitive.Item>,
  RadioProps
>(({ className, ...props }, ref) => {
  const { invalid } = React.useContext(GroupStateContext);
  return (
    <RadioGroupPrimitive.Item
      ref={ref}
      {...(invalid ? { "data-invalid": "" } : {})}
      className={cn(
        RADIO_BOX_CLASS_FOR_TEST,
        "rounded-full",
        "data-[state=checked]:border-lax-ink hover:data-[state=checked]:border-lax-ink-hover",
        "disabled:data-[state=checked]:border-lax-line",
        "data-invalid:data-[state=unchecked]:border-lax-danger data-invalid:data-[state=unchecked]:hover:border-lax-danger",
        className,
      )}
      {...props}
    >
      <RadioGroupPrimitive.Indicator className="block size-2 rounded-full bg-lax-ink in-data-[lax-density=client]:size-2.5 group-disabled:bg-lax-disabled-fg" />
    </RadioGroupPrimitive.Item>
  );
});
Radio.displayName = "Radio";
