"use client";

import {
  Radio,
  RadioGroup,
  type RadioGroupProps,
  type RadioProps,
} from "@auction/ui/lax/radio-group";
import { cn } from "../lib/cn.js";

/*
 * The staff radio, on the kit's radio. It lives apart from the checkbox and switch so a route
 * that has no radio does not load the radio module.
 */

export function StaffRadioGroup(props: RadioGroupProps) {
  return <RadioGroup {...props} />;
}

export function StaffRadio({ className, ...props }: RadioProps) {
  return (
    <Radio
      className={cn(
        "staff-hit",
        // A disabled choice keeps the control border (3:1), so a fixed set of options (a
        // published sale's premium) still reads as a set; the sunken fill says it cannot change.
        // The kit's checked+disabled rule would otherwise win for a chosen option.
        "disabled:border-lax-control-edge disabled:data-[state=checked]:border-lax-control-edge",
        className,
      )}
      {...props}
    />
  );
}
