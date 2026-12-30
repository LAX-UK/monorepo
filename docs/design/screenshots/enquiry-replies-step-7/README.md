# Enquiry staff replies: proof shots

Bid admin's reply composer (`apps/web/src/components/admin/enquiries/reply-composer.tsx`, with
`reply-draft-status.tsx`), drawn by the real component with sample data (names and addresses are
made up). Plan: `docs/design/enquiry-staff-replies.md`.

Regenerate: `LAX_SHOTS_CHROMIUM=<chromium> node scripts/dev/enquiry-replies-shots.mjs`
(after `pnpm install` and a build of the workspace packages the web app imports).

Files are `reply-<state>-<width>-<theme>.png`, for widths 1440 and 375 and themes light and dark.

| State | What it shows | Files |
| --- | --- | --- |
| `empty` | Composer with no text, no draft status, no one else writing | `reply-empty-{1440,375}-{light,dark}.png` |
| `saved` | Text typed, "Draft saved" under the box | `reply-saved-{1440,375}-{light,dark}.png` |
| `writing` | "Priya is writing a reply · saved 2 minutes ago" beside the label | `reply-writing-{1440,375}-{light,dark}.png` |
| `error` | Send failed (network): the notice with Try again, text kept | `reply-error-{1440,375}-{light,dark}.png` |

16 files in all.
