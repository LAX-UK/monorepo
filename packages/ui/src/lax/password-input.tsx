"use client";

import { Eye, EyeOff } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { useField } from "./field.js";
import { TextInput, type TextInputProps } from "./input.js";

export type PasswordInputProps = Omit<TextInputProps, "type" | "trailing" | "boxClassName"> & {
  /**
   * Classes for the wrapper that holds the field box and the Caps Lock line (width, margins).
   * Unlike `TextInput`, it does not reach the field box itself, which keeps the kit's look and
   * makes room for the reveal button; `className` still styles the input.
   */
  boxClassName?: string;
};

/**
 * The one password field (CSW-21): the boxed field with its own show and hide button, so each
 * password on a form is revealed on its own. The button is 44px wide and the field's full height,
 * which is 44px on a phone or touch screen. It keeps one name ("Show password") and its pressed
 * state says whether the password is showing, as the hosted sign-in toggle does (WAI-ARIA button
 * pattern); only the icon changes. While Caps Lock is on, a line under the field says so, in a
 * polite live region so it is announced as it appears, and the field points to it. It reads its label, hint and error from the
 * surrounding `Field`, like every other lax control.
 */
export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ onKeyDown, onBlur, autoComplete = "current-password", boxClassName, ...props }, ref) => {
    const [visible, setVisible] = React.useState(false);
    const [capsLock, setCapsLock] = React.useState(false);
    const capsId = React.useId();
    const field = useField();
    const describedBy =
      [props["aria-describedby"] ?? field?.describedBy, capsLock ? capsId : null]
        .filter(Boolean)
        .join(" ") || undefined;

    return (
      <div className={cn("flex w-full min-w-0 flex-col", boxClassName)}>
        <TextInput
          ref={ref}
          {...props}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          boxClassName="pr-0"
          {...(describedBy ? { "aria-describedby": describedBy } : {})}
          onKeyDown={(event) => {
            setCapsLock(event.getModifierState?.("CapsLock") ?? false);
            onKeyDown?.(event);
          }}
          onBlur={(event) => {
            setCapsLock(false);
            onBlur?.(event);
          }}
          trailing={
            <button
              type="button"
              className="lax-focus lax-target inline-flex h-full w-11 shrink-0 cursor-pointer items-center justify-center rounded-r-lax-control text-lax-muted transition-colors hover:text-lax-fg disabled:cursor-not-allowed disabled:text-lax-disabled-fg"
              aria-label="Show password"
              aria-pressed={visible}
              disabled={props.disabled ?? field?.disabled}
              onClick={() => setVisible((shown) => !shown)}
            >
              {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            </button>
          }
        />
        {/* Always mounted, so screen readers hear the line when it appears; empty, it takes no space. */}
        <output className="block">
          {capsLock ? (
            <span id={capsId} className="mt-1 block font-lax text-lax-12 text-lax-muted">
              Caps Lock is on
            </span>
          ) : null}
        </output>
      </div>
    );
  },
);
PasswordInput.displayName = "PasswordInput";
