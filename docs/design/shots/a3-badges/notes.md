# A3 status badges — before/after (PR #2160)

Isolated render (esbuild bundle of the real presenters/components + apps/web `globals.css` through Tailwind, Chromium via Playwright, DPR 2). `before-*` = origin/main 28b486aa, `after-*` = kit/a3-status-badges 5f4ca9ca. Widths 1440/375, light/dark (`data-lax-scheme` + `.dark` + `color-scheme`).

What actually changes on screen in the app:
- Client telephone booking badge (`/bids/telephone/<id>`, participation gate): solid navy `Badge secondary` → neutral grey kit badge with ring cue. Linked bids: Winning black pill → success tint + check; Outbid navy → neutral ring.
- `LiveBadge` → `StatusBadge tone="neutral" live` (lot status, home upcoming sales): pixel-identical (LiveBadge already wraps the kit badge).

Rendered here but with **no renderer in the app** (presenter output only, shown for review): lot dot status, staff telephone booking, media/document dot presenters, delivery modes and auction types (before = old pills, after = `MappedStatusBadge` with the new maps).
Sale card statuses (SaleLifecycleBadge) are not touched by the PR; shown for reference.
