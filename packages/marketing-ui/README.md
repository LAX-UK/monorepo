# @auction/marketing-ui

Shared marketing patterns for the LAX family (`Marketing*` components). Server components unless
a file starts with `"use client"`. Colours, type and spacing come from tokens only.

## MarketingRuledSteps

Steps in ruled columns: a large display numeral (01, 02, 03), a short heading, one or two lines
of body text and an optional single text link. No cards, borders around steps or icons.

```tsx
<MarketingRuledSteps
  aria-label="How it works"
  steps={[
    { title: "Enquire", body: "Tell us which work interests you." },
    { title: "Reserve", body: "We hold it for you.", link: { label: "How holds work", href: "/holds" } },
    { title: "Collect", body: "Pick up or have it delivered." },
  ]}
/>
```

- **Layout:** from 768px two columns; from 1024px three or four (by step count), separated by
  thin vertical rules (`--lax-line`). On a phone the steps stack with a horizontal rule between.
- **Markup:** an `ol`/`li`; the visual numeral is `aria-hidden`, so the list supplies the count.
  Step headings are `h3` by default; pass `headingLevel` to fit the page outline.
- **Type:** kit scale (`text-lax-28` numeral, `text-lax-18` heading, `text-lax-14` body), Montserrat
  (`font-lax-display`) for numerals and titles.
- **Review:** `/dev/kit/client` (kit-only page: development and the test site, never production) shows 3- and 4-step examples; check 1440,
  768 and 375px in light and dark.
