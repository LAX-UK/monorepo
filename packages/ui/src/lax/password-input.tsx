"use client";

import { Eye, EyeOff } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { useField } from "./field.js";
import { TextInput, type TextInputProps } from "./input.js";

export type PasswordInputProps = Omit<TextInputProps, "type" | "trailing">;

/**
 * The one password field (CSW-21): the boxed field with its own show and hide button, so each
 * password on a form is revealed on its own. The button is 44px wide and the field's full height,
 * which is 44px on a phone or touch screen; it says what it will do ("Show password") and its
 * pressed state says whether the password is showing. While Caps Lock is on, a line under the
 * field says so and the field points to it. It reads its label, hint and error from the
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
      <div className={cn("flex w-full min-w-0 flex-col gap-1", boxClassName)}>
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
              className="lax-focus lax-target inline-flex h-full w-11 shrink-0 cursor-pointer items-center justify-center rounded-r-lax-control text-lax-muted transition-colors hover:text-lax-fg disabled:cursor-not-allowed"
              aria-label={visible ? "Hide password" : "Show password"}
              aria-pressed={visible}
              disabled={props.disabled ?? field?.disabled}
              onClick={() => setVisible((shown) => !shown)}
            >
              {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
            </button>
          }
        />
        {capsLock ? (
          <p id={capsId} className="m-0 font-lax text-lax-12 text-lax-muted">
            Caps Lock is on
          </p>
        ) : null}
      </div>
    );
  },
);
PasswordInput.displayName = "PasswordInput";
