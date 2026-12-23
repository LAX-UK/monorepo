"use client";

import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import { Monitor, Moon, Sun } from "lucide-react";
import { type KeyboardEvent, useCallback, useRef } from "react";
import {
  LAX_THEME_CHOICES,
  LAX_THEME_CHOICE_LABELS,
  type LaxThemeChoice,
  stepLaxThemeChoice,
} from "./lax-theme-choice.js";
import { useLaxThemeChoice } from "./use-lax-theme-choice.js";

const CHOICE_ICONS = { light: Sun, dark: Moon, system: Monitor } as const;

const ARROW_STEP: Record<string, 1 | -1> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

export type MarketingThemeSwitchProps = {
  /** The group's accessible name. */
  label?: string;
  className?: string;
};

/**
 * A light / dark / match-device switch: three radios in one group, the stored choice marked.
 * "Match device" forgets the choice and follows the device, live. One stop in the tab order; arrow keys move
 * the choice, Home and End jump to the first and last. It is not used by any header yet.
 */
export function MarketingThemeSwitch({ label = "Theme", className }: MarketingThemeSwitchProps) {
  const [choice, setChoice] = useLaxThemeChoice();
  const refs = useRef<Partial<Record<LaxThemeChoice, HTMLButtonElement | null>>>({});

  const select = useCallback(
    (next: LaxThemeChoice, focus = false) => {
      setChoice(next);
      if (focus) refs.current[next]?.focus();
    },
    [setChoice],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const edge = event.key === "Home" ? 0 : LAX_THEME_CHOICES.length - 1;
      select(LAX_THEME_CHOICES[edge] ?? choice, true);
      return;
    }
    const step = ARROW_STEP[event.key];
    if (!step) return;
    event.preventDefault();
    select(stepLaxThemeChoice(choice, step), true);
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full border border-border-hairline bg-surface-container",
        className,
      )}
    >
      {LAX_THEME_CHOICES.map((value) => {
        const Icon = CHOICE_ICONS[value];
        const checked = value === choice;
        return (
          <button
            key={value}
            ref={(node) => {
              refs.current[value] = node;
            }}
            type="button"
            // biome-ignore lint/a11y/useSemanticElements: a segmented control needs the button's box; the group sets the roving tab stop and arrow keys.
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => select(value)}
            onKeyDown={onKeyDown}
            className={cn(
              "group inline-flex min-h-11 cursor-pointer items-center rounded-full px-0.5 font-label text-xs font-medium",
              FOCUS_RING,
            )}
          >
            <span
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full px-3 transition-colors duration-[var(--lax-motion-hover)] motion-reduce:transition-none",
                checked
                  ? "bg-on-surface text-surface"
                  : "text-on-surface-variant group-hover:bg-surface-container-high group-hover:text-on-surface",
              )}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden />
              {LAX_THEME_CHOICE_LABELS[value]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
