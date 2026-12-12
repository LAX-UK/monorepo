# lax bid information pages leave the legal rail

Status: built. Branch `feat/bid-info-pages`.

## In short

Only legal documents keep the policy rail and "Last updated": Terms, Privacy, Cookies, Shipping and the Legal hub. Every other information page now has a title and sections in the page gutters, with no rail.

| Page | Title | Then |
| --- | --- | --- |
| About (`/about`) | cover, or plain title | short intro, then sections |
| Private sales (`/sell/private-sales`) | cover, or plain title | what a private sale is, enquiry beside it |
| How to buy (`/buy`) | plain, centred, with breadcrumbs | three steps, fees, client services, "Ready to bid?" |
| Contact (`/contact`) | plain, centred, with breadcrumbs | team band with direct lines, then the form, then other ways to write |
| Press (`/press`) | plain, centred, with breadcrumbs | same coverage, photos and media kit as before |
| FAQ (`/faq`) | plain, centred, with breadcrumbs | jump links to each group, then the questions |

URLs, metadata and structured data are unchanged.

## Titles

All six use the shared `MarketingPageTitle` through `InfoPageTitle`.

- **Plain**: centred, with the breadcrumb trail above. This is lax art's How to buy and Contact look.
- **Cover** (About, Private sales): the picture comes from the page-pictures cover resolver (`resolvePageCover`). The staff pick decides the picture and its look; a sold lot it credits shows as a line linking to the lot. With no pick, or a picture that cannot load, the page shows the plain title. It never shows a hatched band.
  - **Photo**: 500px on a computer, 320px on a phone, a 40% scrim, no blur. The header is transparent over it through the hero-presence signal (`/about` and `/sell/private-sales` may have a hero, like `/`).
  - **Object**: the whole picture on the paper mat beside the title.

Loading and the cover read never block the page: `loadPageCover` returns the plain title if the read fails.

## How to buy

Explanation first, then the action.

1. Three short steps: create an account, place a bid, pay and collect.
2. "Buyer's premium and costs" as its own section. It used to sit inside step 5 of seven.
3. The shared gallery team band, titled "Client services", with phone, email, address and hours.
4. "Ready to bid?", which used to come before the explanation.

## Contact

The team band comes first under the title, with the shared icons for phone, email, address and hours. The enquiry form is below it. Support and press emails, the registered office and the links to Notifications, Shipping and FAQ stay, under "More ways to reach us".

## About

The wording is kept as it was. The editorial layout is a cover, the two intro paragraphs, then Positioning, Registration, Our team and Location. The "Our foundation" and "Development of lax bid" sections (company history) are left out. New editorial copy waits for the owner.

## Code

- `components/marketing/info/`: `InfoPage` (header offset, gutters, no rail), `InfoPageTitle`, `InfoSection`, `BidGalleryTeamBand`, `InfoPageLoadingShell`.
- `lib/page-covers/`: `loadPageCover` (reads `/page-covers` and the credited lot) and `toPageTitleCover` (pure).
- `marketing-ui`: `MarketingPageTitle` marks an under-header photo with `data-cover-under-header`, so the header draws transparent before scripts run. Two subpaths are exported: `marketing-page-title` and `marketing-gallery-contact-details`.

## Not changed

- `/sell` and the other sell pages, and `sell-tailored-landing-page`.
- Product names stay lower case in copy ("lax bid").
- Motion is CSS only; the sections no longer use the scroll reveal.
