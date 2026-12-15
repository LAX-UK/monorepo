"use client";

import * as React from "react";
import { type ParsedPence, formatPenceAsPounds, parsePoundsToPence } from "../lib/money-parse.js";
import { cn } from "../lib/utils.js";
import { TextInput, type TextInputProps } from "./input.js";

export type MoneyInputProps = Omit<
  TextInputProps,
  "value" | "defaultValue" | "onChange" | "type" | "leading" | "inputMode"
> & {
  /** Whole pence, or null when empty or not yet a valid amount. */
  value: number | null;
  /**
   * Called on each edit with the pence, and the parse result, which tells an empty field from one
   * that does not read as an amount (an optional amount left empty is not an error).
   */
  onValueChange: (pence: number | null, parsed: ParsedPence) => void;
  /** Classes for the leading "£", e.g. a staff muted colour. */
  currencyClassName?: string;
};

/**
 * The one amount field (CSW-12): a leading "£", the decimal keypad on phones, and whole pence for
 * the form. Typing reads the way people write money, "5,000", "£5,000" or "5000.50", so a comma
 * never cuts an amount short. The text stays exactly as typed while the field has focus and is
 * tidied to two decimals on blur, so typing is never fought. Figures are tabular, so a column of
 * amounts lines up. It reads its label, hint and error from the surrounding `Field`.
 */
export const MoneyInput = React.forwardRef<HTMLInputElement, MoneyInputProps>(
  ({ value, onValueChange, onBlur, className, currencyClassName, ...props }, ref) => {
    const [text, setText] = React.useState(() => (value == null ? "" : formatPenceAsPounds(value)));
    const lastEmitted = React.useRef<number | null>(value);

    React.useEffect(() => {
      if (value === lastEmitted.current) return;
      lastEmitted.current = value;
      setText(value == null ? "" : formatPenceAsPounds(value));
    }, [value]);

    return (
      <TextInput
        ref={ref}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        leading={
          <span aria-hidden className={cn("text-lax-muted", currencyClassName)}>
            £
          </span>
        }
        className={cn("tabular-nums", className)}
        value={text}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          const parsed = parsePoundsToPence(next);
          const pence = parsed.ok ? parsed.pence : null;
          lastEmitted.current = pence;
          onValueChange(pence, parsed);
        }}
        onBlur={(event) => {
          const parsed = parsePoundsToPence(text);
          if (parsed.ok) setText(formatPenceAsPounds(parsed.pence));
          onBlur?.(event);
        }}
        {...props}
      />
    );
  },
);
MoneyInput.displayName = "MoneyInput";
