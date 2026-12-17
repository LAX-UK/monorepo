# A3 status badges — after, re-review (PR #2160, head bb495a515)

Isolated render, same approach as `shots/2026-12-17-a3-badges`: esbuild bundle of the real presenters and `StatusBadge`/`MappedStatusBadge` from kit/a3-status-badges bb495a515, apps/web `globals.css` through Tailwind (`@tailwindcss/postcss`), Chromium via Playwright, DPR 2, reduced motion. Dark = `.dark` + `data-lax-scheme="dark"` + `color-scheme`.

Rows: client and staff telephone booking (requested ring, confirmed info, in progress live, completed check, cancelled alert), linked bids (Winning success, Outbid warning), lot status on the sale board and in the global list, sale media / document visibility (Draft ring, Published, Public info, Staff only + lock), delivery modes and auction types (neutral + kind icon through `icon`), and the live badge (plain and over an image, as in home upcoming sales).

Reviewer notes: every state is distinct and dark mode is readable. Global "Scheduled" is still an info dot while the sale board's "Not started" is a ring. "Staff only" and "Sealed bid" share the same neutral + lock look, but they appear in different contexts.
