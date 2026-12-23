"use client";

import { clientPart } from "@/components/layout/client-part";

/**
 * The search palette, loaded in the browser after the page is up. It is a client part, not a
 * `next/dynamic` import: every page draws it, so its code is fetched on every visit, and a fetch
 * that fails (the connection drops, or a redirect cancels it and the retry finds the browser
 * offline) threw to the page's error boundary and replaced the whole page, header included, with
 * "Something went wrong". Now a failed load is retried and never reaches the page; a palette
 * asked for before it arrives opens once it does.
 */
export const CommandPaletteLazy = clientPart(() =>
  import("@/components/layout/palette").then((mod) => mod.CommandPalette),
);
