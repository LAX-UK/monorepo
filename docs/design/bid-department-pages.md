# lax bid department pages

Buy-side pages at `/departments/<slug>`, one per department in `packages/domain/src/departments.ts`.
Jewellery and handbags stay hidden by default (the `hidden` flag in `sell-departments.ts`): no page,
not in the sitemap, and the Home tile keeps its catalogue search link.

## Page order

1. **Title** (`MarketingPageTitle`, `DepartmentPageTitle`) with breadcrumbs inside it.
2. **Filter row** (`DepartmentFilterRow`): status as segmented links with counts (On sale, Upcoming,
   Past), the "Closing in 24 hours" pill (on sale only) and the sort. Every choice is a link; the
   state lives in the address (`?status=past&sort=hammerDesc&ending=24h&offset=24`), and the
   defaults are left out. A filtered address is `noindex`; the canonical is always the plain page.
3. **Lots** (`DepartmentLots`): the existing lot grid and pagination. States: lots, none on sale
   (kit `EmptyState` linking to upcoming auctions), none matching a filter (clear link), load
   failure (error state, never shown as an empty department).
4. **Recently sold**: one row of four sold lots with pictures; left out below four.
5. **Gallery team band** (`DepartmentSellBand`) linking to the selling page: the department's
   `landing` (`/sell/watches`, `/sell/motor-cars`, `/sell/prints`) or the submit form with the
   department chosen (`departmentSellHref`).

## Cover

`departmentCover` feeds the shared cover resolver (`resolvePageCover`): department picture
(`categories.hero_image_key`), then the latest sold lot with a picture (object look, credited),
then a plain title. The look follows the department's display style: wall departments get the
photo cover (the header turns transparent through `BidHeroSignal`; `bidRouteMayHaveHero` allows
`/departments/*`), the others the object cover. There is no staff pick for a department yet:
`page_cover` only holds sell, about and private sales.

## Addresses

- Home tiles link to `/departments/<slug>` (links only).
- `/search?categoryId=<id>` with no search words permanently redirects to the department page,
  carrying status, sort, ending and offset (`departmentBrowseRedirect`, run in the search page).
  A real search, or a hidden department, is left alone.
- `/results?view=lots&categoryId=…` is the results archive, not a department browse; unchanged.
- The footer has no department browse links; its "Departments" link is the selling anchor and is
  unchanged.
- The sitemap lists `/departments/<slug>` for every browsable department.

## Modules

`lib/departments/`: `department-pages` (paths, hidden rule, sell link), `department-listing`
(address state), `department-cover`, `department-browse-redirect`, `load-department-page`
(server reads). `components/marketing/department/`: one component per section above.
