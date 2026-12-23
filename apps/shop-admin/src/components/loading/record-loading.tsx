import { DetailPageSkeleton, PageHeader, Skeleton } from "@auction/staff-ui/server";

/**
 * A LAX Admin record page while it loads, the `Suspense` fallback of its page: the breadcrumb line and the title as quiet bars (the
 * record's name is not known yet, and no other page's name is shown), then the kit's summary card
 * and section cards, with the rail beside them when the page has one. It is `DetailPage`'s own
 * loading shape, from the kit's `server` entry so it adds no client script to the route.
 *
 * It is drawn to the loaded page's layout, so the cards do not move when the page arrives
 * (docs/design/motion-coverage.md, MC7): `withMeta` for the facts line under the title,
 * `withActions` for the action row a phone shows under it, and `withTiles` for the summary tiles
 * a client's page opens with. Each page says which it has, and the loading screen's boxes are the
 * loaded page's, measured at 1440 and 375 (the header and the first card start at the same
 * height).
 */
export function RecordLoading({
  withRail = true,
  withSummary = false,
  railWidth = "fluid",
  withMeta = false,
  withActions = false,
  withTiles = false,
  metaWraps = false,
  plainBreadcrumbs = false,
}: {
  withRail?: boolean;
  withSummary?: boolean;
  /** "360px" for the order and lead pages, which set a fixed rail; a third of the row otherwise. */
  railWidth?: "fluid" | "360px";
  /** The facts line under the title (`PageHeader` `meta`). */
  withMeta?: boolean;
  /** The facts line takes two lines on a phone (its facts do not fit on one). */
  metaWraps?: boolean;
  /**
   * The breadcrumb line is the bare one (`PageHeader` breadcrumbs, 20px), as the order and lead
   * pages set it, not the one `DetailPage` gives a 32px row.
   */
  plainBreadcrumbs?: boolean;
  /** A page with actions: on a phone they sit in a row under the title (from `md` they are beside it). */
  withActions?: boolean;
  /** Four summary tiles, 2 by 2 on a phone and in a row from `md`, above the first card. */
  withTiles?: boolean;
}) {
  return (
    <>
      {/* Outside the busy element, so a screen reader announces it. */}
      <output className="sr-only">Loading</output>
      <div className="flex flex-col gap-6" aria-busy="true">
        <PageHeader
          renderHeading
          title={<Skeleton className="h-7 w-64 max-w-full" />}
          breadcrumbs={
            <div
              className={
                plainBreadcrumbs ? "flex h-5 items-center" : "flex min-h-control-sm items-center"
              }
            >
              <Skeleton className="h-3 w-40" />
            </div>
          }
          {...(withMeta ? { meta: <MetaLoading wraps={metaWraps} /> } : {})}
          {...(withActions
            ? { primaryAction: <Skeleton className="h-control-md w-40 md:hidden" /> }
            : {})}
        />
        {withTiles ? <SummaryTilesLoading /> : null}
        <DetailPageSkeleton
          busy={false}
          withRail={withRail}
          withSummary={withSummary}
          railWidth={railWidth}
        />
      </div>
    </>
  );
}

/**
 * The facts line under the title: a 20px line (the text's own), and a second on a phone when the
 * page's facts wrap there. `PageHeader` puts it in a wrapping row, so each line is a block.
 */
function MetaLoading({ wraps }: { wraps: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex h-5 items-center">
        <Skeleton className="h-4 w-48 max-w-full" />
      </div>
      {wraps ? (
        <div className="flex h-5 items-center md:hidden">
          <Skeleton className="h-4 w-32" />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The summary tiles of a client's page (`StatGrid`: one hairline card divided into four cells, 2 by 2
 * on a phone, in a row from `md`), as bars. Each cell is the final height: the label line and the
 * value line, and under the first value its hint, which wraps to a second line on a phone, so the
 * first card does not move when the page arrives.
 */
function SummaryTilesLoading() {
  return (
    <div
      aria-hidden
      className="grid grid-cols-2 gap-px overflow-hidden rounded-staff-lg border border-staff-line bg-staff-line-subtle md:grid-cols-4"
    >
      {[0, 1, 2, 3].map((cell) => (
        <div key={cell} className="flex flex-col gap-0.5 bg-staff-surface px-4 py-3">
          <div className="flex h-4 items-center">
            <Skeleton className="h-3 w-20" />
          </div>
          <div className="flex flex-col gap-0.5">
            <div className="flex h-7 items-center">
              <Skeleton className="h-5 w-24" />
            </div>
            {cell === 0 ? (
              <div className="flex flex-col">
                <div className="flex h-4 items-center">
                  <Skeleton className="h-3 w-full" />
                </div>
                <div className="flex h-4 items-center md:hidden">
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ))}
    </div>
  );
}
