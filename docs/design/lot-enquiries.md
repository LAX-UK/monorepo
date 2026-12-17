# Lot enquiries: the enquiry knows which lot it is about

Status: proposed, for owner approval. Priority 0, aimed at the next release.

## 1. The problem

A lot that ends **Not sold** shows **Enquire about this work** on its lot page. The button opens the
plain contact form (`/contact`). Nothing about the lot travels with it:

- the link carries no lot (`apps/web/src/components/lot-page/lot-action-area.tsx`);
- the form records **Sent from** as the page the form was posted from, which is `/contact` itself
  (`apps/web/src/lib/contact/contact-request.server.ts`);
- an enquiry has three kinds (`general`, `private_sale_sell`, `private_sale_buy`) and none has a
  place for a lot (`packages/validators/src/marketing-enquiry.ts`, `marketing_enquiry`).

So staff in Bid admin › Enquiries see a general enquiry with only the client's words. If the client
did not name the work, staff cannot tell which lot they mean. Enquiries already sent cannot be
linked afterwards.

## 2. What changes, in one line each

| # | Decision | Recommended |
|---|---|---|
| LE1 | Enquiry kind | New intent **`lot`**, its own schema, not a field on `general` |
| LE2 | What the lot page sends | `/contact?lot=<lotId>`; the server, not the link, loads the lot |
| LE3 | What is stored | `lot_id` (uuid, FK `lot.id`, `on delete set null`) plus a **snapshot**: lot number, title, artist, sale title, sale id, estimate low/high (minor units, currency), picture path, taken when the enquiry is sent |
| LE4 | Which lots may be enquired about | Only a lot whose page shows **Enquire** today (ended, not sold, public sale). Any other lot id is ignored and the form falls back to a general enquiry. No error shown to the client |
| LE5 | Client form | Same contact form. Above the message, a quiet **About** card: picture, `Lot 12 · Title`, artist, sale. A text link **Not about this work?** removes it (general enquiry). Topic preset to **Buying**; message box empty with the hint "Ask about condition, price or viewing." |
| LE6 | Staff enquiry page | New **Lot** section first, above Message: picture, lot number and title (link to the Bid admin lot), artist, sale (link to the Bid admin sale), estimate, lot state now (still unsold / since sold / withdrawn), and a **View on lax bid** link |
| LE7 | Staff list | The enquiry row's subject reads `Lot 12 · Title` for lot enquiries; a **Lot** filter on the intent filter |
| LE8 | Routing | Department from the sale's department, so the right specialist sees it (same as private sale sell) |
| LE9 | Confirmation email / receipt | Names the work: "Your enquiry about Lot 12, Title". Same template, one extra line |
| LE10 | Snapshot vs live | Show the snapshot as sent; show the live state only as the "now" line, so a later edit or deletion never changes what the client asked about |
| LE11 | Sent from | Recorded as the lot page path (`/lot/<slug>/<id>`), not `/contact` |
| LE12 | Existing enquiries | Not backfilled: there is nothing to backfill from. They keep showing as general |

## 3. Client view (lax bid, `/contact?lot=…`)

```
Contact us
────────────────────────────────────────
About
┌──────┐  Lot 12 · Untitled (Blue)
│ pic  │  Jane Doe
└──────┘  Modern and Post-War Art
          Not about this work?
────────────────────────────────────────
Topic     [Buying ▾]
Name      [            ]
Email     [            ]
Message   [Ask about condition, price or viewing.]
          [ Send enquiry ]
```

- The card uses the kit `Card` (quiet, no border emphasis), picture 64px with the hatched
  placeholder when there is none; light, dark and 375px as every page.
- Errors follow the form rule (2+ fields: summary + inline). Nothing new.
- A bad or stale `lot` value never blocks the form (LE4).

## 4. Staff view (Bid admin › Enquiries › one enquiry)

```
Lot                                         [View on lax bid ↗]
┌──────┐  Lot 12 · Untitled (Blue)  → admin lot
│ pic  │  Jane Doe · Modern and Post-War Art → admin sale
└──────┘  Estimate £2,000–£3,000
          Now: Not sold            (or: Sold on 20 Dec · Withdrawn)
Message
…
Client
…  Sent from  /lot/untitled-blue/…
```

Staff read the lot first, so they can answer without searching. The list row shows the lot in
its subject (LE7).

## 5. Build, smallest safe steps

1. **Data + intake** (api, validators, db): migration adding `lot` to the intent check, a
   `marketing_enquiry_lot` table (enquiry id PK, lot id, snapshot columns), the `lot` schema, the
   intake route loading the lot server-side (LE4) and writing the snapshot in the same transaction,
   department from the sale (LE8), receipt line (LE9). Tests: valid lot, wrong-state lot falls back,
   unknown id falls back, snapshot written, rate limit unchanged. Grants for `worker_app` probed.
2. **Client form** (web): lot page link `?lot=`, contact page reads it server-side, About card,
   "Not about this work?", topic preset, Sent from = lot path (LE11). Screenshots light/dark/375.
   Home JS unchanged (the lot page and contact page are not Home).
3. **Staff page + list** (web, Bid admin): Lot section (LE6, LE10), list subject + filter (LE7).
   Screenshots light/dark/375.

Each PR: independent review (1 is a public intake change: security review), green CI, screenshots
opened, merged to main and checked on test with a real enquiry from a Not sold lot.

## 6. Release

Release is rebuilt from main, never cherry-picked. When the three PRs are on main and checked on
test, the release summary lists everything main carries beyond the live release (not only this
change), the migration, and the rollback. The push to release waits for the owner's go.

## 7. Open questions, with the recommended answer

- **Q1. Should a signed-in client's account show their lot enquiries?** Recommended: not now;
  enquiries are not in the lax account today. Revisit with the enquiries-in-account work.
- **Q2. Lots still in a live or upcoming sale ("Ask a question")?** Recommended: not in this
  change. The lot page does not offer enquiry there today; adding it is a separate design.
