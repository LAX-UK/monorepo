"use client";

import { DensityTweakSection, ThemeTweakSection } from "@/components/layout/tweaks-popover";

/**
 * The "Display settings" block of the shell user menu for roles other than client: density, then
 * dark mode. It is its own module, passed to `ShellUserMenu` as `displaySettings`, so a shell that
 * never shows it (the client shell) does not bundle the density radio group.
 */
export function ShellDisplaySettings() {
  return (
    <div className="border-b border-shell-stroke px-4 py-4">
      <p className="mb-3 font-label text-xs font-semibold text-on-surface">Display settings</p>
      <div className="flex flex-col gap-5">
        <DensityTweakSection />
        <ThemeTweakSection />
      </div>
    </div>
  );
}
