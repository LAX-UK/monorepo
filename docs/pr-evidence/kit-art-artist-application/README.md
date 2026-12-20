# lax art: artist application agreement checkbox and structured data price on the kit: evidence

## Component-level shots, not real pages

The seeded stack (Postgres, Redis, the API, the auth app and shop-api) is not available where this
was built, and the artist application and account pages need a signed-in artist. So these are
**component-level** shots: the real `ApplicationAgreementStep` rendered by lax art in `next dev`
on a temporary route (not committed) with fixture answers, inside lax art's real layout and
styles. Before is `origin/main`'s file, after is this branch's file, same server, same fixture.
Motion is off and the Next dev indicator is hidden. Files are named
`<before|after>-agreement-<state>-<width>-<theme>.png`, at 1440 and 375, light and dark.

| State | What it shows |
| --- | --- |
| `empty` | agreement unticked |
| `ticked` | agreement ticked |
| `error` | unticked with the "Agree to be contacted…" error |
| `focus` | keyboard focus on the checkbox |

Every pair differs, and only inside the 20×20px checkbox box (the changed pixels' bounding box is
the box, plus its focus ring in `focus`): 0.01–0.16% of the pixels. The rest of the step (summary
rows, label, link, error text, spacing) is the same. I opened each state at both widths and
compared them.

## What changed on screen

The checkbox moved from the older `Checkbox` to the kit `Checkbox`. Differences, all token snaps:

- corner radius 2px to the kit's 4px (`rounded-lax-badge`);
- the empty edge takes the kit control edge colour instead of `input-border`;
- the ticked fill takes the kit ink fill, a little softer than the old fill;
- no drop shadow;
- the empty box has the kit surface fill (faint in the dark theme);
- hovering the empty box darkens its edge, with a short transition.

The box is still 20px with a 14px tick: the row sets the kit's client density
(`data-lax-density="client"`), which is the kit's own 20px build, instead of overriding the size.
The shots were taken with a `size-5` override, before that change; the only difference from them is
the tick, which is now 14px as on main instead of 12px.

## Structured data

`schema.org` `Offer.price` is now `toDecimalAmount(printPricePence)` instead of
`(printPricePence / 100).toFixed(2)`. The full JSON-LD for a priced edition of the `artworkDetail` test fixture (`Warm Basket`) was
generated before and after at eight prices and compared: identical. Prices: 123450 → `"1234.50"`,
0 → `"0.00"`, 5 → `"0.05"`, 99 → `"0.99"`, 100 → `"1.00"`, 45000 → `"450.00"`,
1000000 → `"10000.00"`, 99999999 → `"999999.99"`: no grouping, no symbol.

Tests (`art-structured-data.test.ts`) pin those strings and compare the new output with the old
formula for every price from 0 to 250,000 pence. A rich-results test needs a public URL, so it was
not run; the output above is identical, so the result cannot differ.

## Left out, and why

See the pull request description. Nothing under it is changed on the page.
