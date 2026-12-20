import type { ReactNode } from "react";

/**
 * The tile a QR code sits on. Scanners need dark modules on a light ground with a quiet margin, so
 * the tile is white in the dark theme too: `data-lax-scheme="light"` fixes the scheme here, and
 * `bg-lax-surface` then resolves to `#ffffff`. The code's own modules and background are written
 * into its SVG (`#000000` on `#FFFFFF`), so they never follow the theme.
 */
export function QrTile({ children }: { children: ReactNode }) {
  return (
    <div
      data-lax-scheme="light"
      className="flex justify-center rounded-staff-lg border border-staff-line bg-lax-surface p-5"
    >
      {children}
    </div>
  );
}
