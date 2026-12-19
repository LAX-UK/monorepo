# BA2: Bid admin impersonation bar, paddle change and buyer-agent limit, screenshots

Real pages, before (`origin/main`) and after (this branch), captured with
`node scripts/real-page-shots.mjs --compare origin/main --scale 2` against a local stack seeded with
`db:seed:local` and `db:seed:demo-full`. Fixture data only. Files are named
`<before|after>-<screen>-<width>-<theme>.png`, at 1440 and 375, light and dark. The Next dev-tools
indicator, the query devtools button and the cookie banner are hidden. Captures are the viewport
of the page after the step described.

| Screen | What it shows |
| --- | --- |
| `admin-impersonation-short` | The bar for "Northbank Gallery". |
| `admin-impersonation-long` | The bar for "Harbour Fine Art Holdings Ltd" (a fixture name). Before, at 375 "View as client" and "End now" fall below the bar; after, the bar is as tall as its content. |
| `admin-impersonation-focus-view` | Keyboard focus (Tab) on "View as client". |
| `admin-impersonation-focus-end` | Keyboard focus (Tab) on "End now". |
| `admin-impersonation-end-confirm` | The end-impersonation confirmation (same words as before). |
| `admin-paddle-taken` | Assigning paddle 152, which another bidder holds in the sale. After, focus is on the number field and the refusal sits under it. |
| `admin-buyer-agent-invalid-limit` | The bid limit "5k". After, the field and the form show "Enter an amount in pounds" and nothing is sent. Before, the same input is accepted as no limit. |

Fixture set-up for the last three: a long entity name on one seeded organisation, paddle 152 held by
one registration of the hybrid sale "The November Room: Mayfair Live", and the seeded organisation
"Northbank Gallery" with two buyer agents. The capture steps are in `scripts/real-page-shots.mjs`.
