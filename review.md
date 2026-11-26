Verdict: READY to merge. No P0/P1/P2 findings; three P3 notes below, none blocking.

# Review of PR #1767: switch a person's page sections in place

Reviewed at branch fix/client-payments-tab-stall. CI: every required check passes (`gh pr checks 1767`, browser-gates 26m, ci-result pass).

## What was checked

1. Back and Forward. Next 15.5 patches `history.pushState` (app-router.js, `copyNextJsInternalHistoryState` plus `applyUrlFromHistoryPushReplace`). A `pushState(null, "", href)` call gets `__NA` and the current tree, and an ACTION_RESTORE then updates `canonicalUrl`, so `useSearchParams` in the shell follows. On popstate the entry has `__NA`, so Next dispatches a traverse from cache with no reload and no fetch, and the visible tab follows the URL. `router.refresh()` (person actions) refetches the new `?tab=` URL. Server actions and later `Link` navigations see a consistent canonical URL. The history stack is the same as before, because `NextLink` also pushed.
2. Server rendering. `buildAdminClientDetailTabs` builds every tab from one `loadAdminClientDetail` bundle. The shell receives every tab's `content` as props and shows the one in `?tab=`. No tab loads data on navigation. Page weight does not change, because the RSC payload already carried every section. Each switch now saves a full page render of about 35 KB. The staff page has a single tab, so `TabNav` is not rendered there and this change does not touch it.
3. Accessibility. `TabNav` is a nav of links with `aria-current`, not ARIA tabs, so arrow keys are not expected. Enter on the link and on the "More" menu item (Radix calls `click()`) both take the plain-click path. Focus stays on the link, the same as with a soft navigation. Title and route announcements are unchanged, because the title does not change on `?tab=` either way. Modified and middle clicks go to the browser, which the unit tests cover.
4. Audit logging. The client detail load writes no view or audit event (the only "Opening this record is logged" copy is on data requests), so nothing depended on a request per tab.
5. Reuse. The kit's `TabNav` takes a `Link` component, and this PR supplies one, which is the right extension point. Nothing in staff-ui does this already. `queue-panel.ts` uses the same `pushState` idea inline.

## P3 notes (not blocking)

- apps/web/src/components/admin/staff/in-page-tab-link.tsx:6 `isPlainClick` does not check `target` or `download` in `rest`. Scenario: a future caller passes `target="_blank"`, and a plain click switches in place instead of opening a new tab. Fix: return false when `event.currentTarget.target` is set to something other than `_self`, or when `download` is set.
- apps/web/src/components/admin/people-detail-shell.tsx:242. Before this PR, each tab click re-rendered the page on the server, so Payments and Bids came back fresh. Now they show data as of page load. Scenario: staff leave a client open, a payment lands, they switch to Payments and see the old list until they refresh. That is acceptable for a record page, but worth a line in the component doc. Fix if wanted: call `router.refresh()` when the page has been open for more than N minutes, or put an "as of" time on the panel.
- A tab clicked before the first RSC stream finishes could still render a section chunk that is not yet fulfilled, inside the restore transition. This is a much smaller window than before. No action needed now.

## Design

There is no visual change, and the tabs, copy, spacing and states are the same. No approved design page covers this behaviour-only fix.

## Screenshots

Not taken. The Mac had about 14 GB of 15 GB swap in use, so running web, the API and the DB locally was not safe. The visual is unchanged (same `TabNav`), and browser-gates passed in CI.

## Same React bug elsewhere

Any App Router transition whose payload streams a lazy chunk can lose the ping. The busiest navigations of this kind are:
- staff: RecordPager next and previous (`router.push` in people-detail-shell.tsx:173), list row opens (list-return plus row-link), and the sale and lot detail `TabNav`s that use `NextLink`
- bidder: lot to lot within a sale, saleroom catalogue paging and filters, and the account tab bar

A blanket guard is not warranted now, because those navigations need the server. Recommended next steps:
1. A follow-up to move to the next Next.js patch that bundles a newer React canary.
2. Run `--repeat-each` on the pager and lot-to-lot journeys to measure exposure.
3. Use `InPageTabLink` on any other `TabNav` whose page already renders every section.
