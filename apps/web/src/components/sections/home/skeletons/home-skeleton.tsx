import { MarketingHangSkeleton } from "@auction/marketing-ui/hang/marketing-hang-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";

/** The page frame Home renders its sections in (`app/(marketing)/(home)/page.tsx`). */
export const HOME_PAGE_FRAME = "bg-page-bg pt-[var(--header-height)]";

/**
 * Home while it loads, in the shape of Home: the cover, the hang, then the sections, each block at
 * the size of what replaces it, so nothing moves when the page streams in. It is both the route's
 * loading screen and the page's own Suspense fallback. Every block is the shared skeleton
 * (`.lax-skeleton`): nothing shows for the first 150ms, then an opacity pulse.
 */
export function HomeSkeleton() {
  return (
    <div aria-hidden className="flex flex-col">
      <div className="lax-skeleton h-[340px] w-full bg-surface-container-low md:h-[640px] min-[1600px]:h-[720px]" />
      {/* Phones: the cover's text block sits under the picture (cover-slide: px-4 pb-8 pt-5). */}
      <div className="flex flex-col px-4 pb-8 pt-5 md:hidden">
        <Skeleton className="mb-4 h-5 w-40 rounded-sm" />
        <Skeleton className="h-9 w-full rounded-sm" />
        <Skeleton className="mt-2 h-9 w-2/3 rounded-sm" />
        <Skeleton className="mt-3 h-[22px] w-4/5 rounded-sm" />
        <Skeleton className="mt-6 h-lax-control-lg w-full rounded-lg" />
        {/* The common Home slide's text link (min-h-11) above the pager (mt-4). */}
        <Skeleton className="mt-4 h-11 w-32 rounded-sm" />
      </div>
      <MarketingHangSkeleton />
      <div className="mx-auto w-full max-w-[var(--container-inner,1376px)] px-4 py-12 md:px-6 lg:px-10">
        <Skeleton className="mb-8 h-10 w-64" />
        {/* HomeDepartments: square tiles on the mat with a caption; a rail on phones, a grid from md. */}
        <div className="-mx-4 flex gap-3 overflow-hidden px-4 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:px-0 lg:grid-cols-6">
          {["a", "b", "c", "d", "e", "f"].map((slot) => (
            <div
              key={slot}
              className="w-[38vw] max-w-44 shrink-0 md:w-auto md:max-w-none md:min-w-0"
            >
              <div className="marketing-work-mat aspect-square w-full rounded-lg" />
              <Skeleton className="mt-3 h-6 w-3/4 rounded-sm" />
            </div>
          ))}
        </div>
      </div>
      <div className="mx-auto w-full max-w-[var(--container-inner,1376px)] px-4 pt-10 md:px-6 lg:px-10">
        <div className="mb-8 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <Skeleton className="h-[60px] w-[min(100%,420px)] rounded-sm" />
          <div className="flex flex-wrap gap-4">
            <Skeleton className="h-8 w-48 rounded-lg" />
            <Skeleton className="h-6 w-24 rounded-sm" />
          </div>
        </div>
        <Skeleton className="mb-8 h-12 w-full rounded-lg border border-border-hairline" />
        <div className="flex flex-col gap-8">
          {["a", "b"].map((slot) => (
            <div key={slot} className="flex flex-row gap-6">
              <Skeleton className="h-[150px] w-[220px] shrink-0 rounded-sm" />
              <div className="flex min-w-0 flex-1 flex-col gap-4 pt-1">
                <Skeleton className="h-4 w-full max-w-md rounded-sm" />
                <Skeleton className="h-5 w-full max-w-sm rounded-sm" />
                <Skeleton className="h-4 w-24 rounded-sm" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="mx-auto w-full max-w-[var(--container-inner,1376px)] px-4 pt-10 md:px-6 lg:px-10">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-[60px] w-[min(100%,360px)] rounded-sm" />
            <Skeleton className="h-9 w-[min(100%,520px)] rounded-sm" />
          </div>
          <Skeleton className="h-6 w-28 rounded-sm" />
        </div>
        <div className="flex gap-4 overflow-hidden pb-2">
          {["e1", "e2", "e3"].map((slot) => (
            <div key={slot} className="flex w-[280px] shrink-0 flex-col gap-4">
              <Skeleton className="h-[340px] w-full rounded-sm" />
              <Skeleton className="h-6 w-full rounded-sm" />
              <Skeleton className="h-4 w-[70%] rounded-sm" />
              <Skeleton className="h-10 w-full rounded-sm" />
            </div>
          ))}
        </div>
      </div>
      <div className="mx-auto w-full max-w-[var(--container-inner,1376px)] px-4 pt-16 md:px-6 md:pt-24 lg:px-10">
        {/* The selling band: a media panel (5fr) beside the text (7fr), as MarketingGalleryTeamBand. */}
        <div className="grid overflow-hidden rounded-lax-card bg-surface-container-low md:grid-cols-[5fr_7fr]">
          <div className="min-h-56 w-full bg-surface-container md:min-h-[22rem]" />
          <div className="flex flex-col justify-center gap-4 p-6 sm:p-10 lg:p-14">
            <Skeleton className="h-12 w-[min(100%,340px)] rounded-sm bg-surface-container-high" />
            <Skeleton className="h-24 w-full rounded-sm bg-surface-container-high" />
            <Skeleton className="h-12 w-56 rounded-sm bg-surface-container-high" />
          </div>
        </div>
      </div>
    </div>
  );
}
