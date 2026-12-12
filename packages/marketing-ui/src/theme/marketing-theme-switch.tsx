"use client";

import { FOCUS_RING } from "@auction/branding";
import { cn } from "@auction/ui";
import { Monitor, Moon, Sun } from "lucide-react";
import { type KeyboardEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  LAX_THEME_CHOICES,
  LAX_THEME_CHOICE_LABELS,
  type LaxThemeChoice,
  applyLaxThemeChoice,
  readLaxThemeChoice,
  stepLaxThemeChoice,
} from "./lax-theme-choice.js";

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
 * A slim light / dark / system switch: three radios in one group, the stored choice marked.
 * "System" forgets the choice and follows the device. One stop in the tab order; arrow keys move
 * the choice. It is not used by any header yet.
 */
export function MarketingThemeSwitch({ label = "Theme", className }: MarketingThemeSwitchProps) {
  // "system" until mounted so the server and first client render agree.
  const [choice, setChoice] = useState<LaxThemeChoice>("system");
  const refs = useRef<Partial<Record<LaxThemeChoice, HTMLButtonElement | null>>>({});

  useEffect(() => setChoice(readLaxThemeChoice()), []);

  const select = useCallback((next: LaxThemeChoice, focus = false) => {
    applyLaxThemeChoice(next);
    setChoice(next);
    if (focus) refs.current[next]?.focus();
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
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
        "inline-flex items-center gap-0.5 rounded-full border border-border-hairline bg-surface-container p-0.5",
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
              "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 font-label text-xs font-medium transition-colors duration-150 motion-reduce:transition-none",
              FOCUS_RING,
              checked
                ? "bg-on-surface text-surface"
                : "text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface",
            )}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden />
            {LAX_THEME_CHOICE_LABELS[value]}
          </button>
        );
      })}
    </div>
  );
}
