"use client";

import { CircleAlert } from "lucide-react";
import * as React from "react";
import { cn } from "../lib/utils.js";
import { useRaisedRef } from "./raised.js";

export type ErrorSummaryItem = {
  /** The id of the invalid control, so the line can move focus to it. */
  fieldId: string;
  /** The same sentence the field shows under itself. */
  message: string;
};

export type ErrorSummaryProps = {
  errors: readonly ErrorSummaryItem[];
  title?: string;
  /**
   * Changes once per failed submit (a submit counter, 0 before the first submit). Focus moves to
   * the summary only when the key changes, so errors that clear while the person fixes fields
   * never pull focus away. Keep the summary mounted: it renders nothing without errors and
   * remembers the last key. Without a key, focus follows the summary appearing.
   */
  focusKey?: string | number;
  className?: string;
};

/**
 * Focuses the control with this id and brings its label into view, so the question shows with it.
 * False when it cannot (the link then follows its hash).
 */
function focusControl(fieldId: string): boolean {
  const control = document.getElementById(fieldId);
  if (!control) return false;
  const label = document.querySelector(`label[for="${CSS.escape(fieldId)}"]`);
  control.focus({ preventScroll: true });
  (label ?? control).scrollIntoView?.({ block: "center" });
  return document.activeElement === control;
}

/**
 * What to fix after a failed submit, at the top of the form: the danger notice with one link per
 * invalid field. It takes focus on each failed submit, so keyboard and screen reader users land on
 * it, and each line moves focus to its field. Messages match the inline errors word for word.
 */
export const ErrorSummary = React.forwardRef<HTMLDivElement, ErrorSummaryProps>(
  function ErrorSummary(
    { errors, title = "There is a problem", focusKey, className },
    forwardedRef,
  ) {
    const ref = React.useRef<HTMLDivElement | null>(null);
    const focusedFor = React.useRef<unknown>(Symbol("never focused"));
    const titleId = React.useId();
    const visible = errors.length > 0;

    const raise = useRaisedRef<HTMLDivElement>();
    const setRef = React.useCallback(
      (element: HTMLDivElement | null) => {
        ref.current = element;
        raise(element);
      },
      [raise],
    );

    React.useImperativeHandle(forwardedRef, () => ref.current as HTMLDivElement);

    // The field error lines the summary lists fade with it. `Field` itself carries no motion code
    // (it ships on every page, Home included), so the form-level summary marks the lines: only
    // those that join the list after the first render, which an action raised. A field error
    // present at load, or in the summary's first render, is left alone. The ids are remembered in
    // a ref, so StrictMode's second layout pass sees nothing new.
    const listed = React.useRef<ReadonlySet<string> | null>(null);
    React.useLayoutEffect(() => {
      const now = new Set(errors.map((error) => error.fieldId));
      const before = listed.current;
      listed.current = now;
      if (!before) return;
      for (const fieldId of now) {
        if (!before.has(fieldId)) {
          document.getElementById(`${fieldId}-error`)?.setAttribute("data-lax-raised", "");
        }
      }
    }, [errors]);

    React.useEffect(() => {
      if (!visible || focusKey === 0) return;
      if (focusKey !== undefined) {
        if (focusedFor.current === focusKey) return;
        focusedFor.current = focusKey;
      }
      ref.current?.focus();
      ref.current?.scrollIntoView?.({ block: "start" });
    }, [visible, focusKey]);

    if (!visible) return null;
    return (
      <div
        ref={setRef}
        role="alert"
        tabIndex={-1}
        aria-labelledby={titleId}
        data-tone="danger"
        className={cn("lax-focus lax-error-summary", className)}
      >
        <CircleAlert aria-hidden className="lax-error-summary__icon" strokeWidth={1.75} />
        <div className="min-w-0">
          <p id={titleId} className="lax-error-summary__title">
            {title}
          </p>
          <ul className="lax-error-summary__list">
            {errors.map((error) => (
              <li key={error.fieldId}>
                <a
                  href={`#${error.fieldId}`}
                  onClick={(event) => {
                    if (focusControl(error.fieldId)) event.preventDefault();
                  }}
                  className="lax-focus lax-error-summary__link"
                >
                  {error.message}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    );
  },
);
