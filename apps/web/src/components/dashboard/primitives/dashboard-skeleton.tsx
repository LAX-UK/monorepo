import { PageSkeleton, type PageSkeletonVariant } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";

type DashboardSkeletonVariant =
  | "dashboard"
  | "list"
  | "listWithToolbar"
  | "grid"
  | "checkout"
  | "portfolio";

const toPageVariant = (v: DashboardSkeletonVariant): PageSkeletonVariant => {
  if (v === "list" || v === "listWithToolbar") return "table";
  if (v === "grid") return "grid";
  if (v === "checkout") return "detail";
  return "dashboard";
};

const outerClass: Record<DashboardSkeletonVariant, string> = {
  dashboard: "min-h-[20rem]",
  list: "min-h-[12rem]",
  listWithToolbar: "min-h-[16rem]",
  grid: "min-h-[16rem]",
  checkout: "min-h-[24rem]",
  portfolio: "min-h-[20rem]",
};

const CARD = "rounded-xl border border-lax-line bg-lax-surface";
const TOOLBAR = "rounded-2xl border border-lax-line-strong/15 bg-lax-surface/90 p-4 shadow-sm";

function PortfolioSkeleton() {
  return (
    <PageSkeleton>
      <div className="space-y-8">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(["a", "b", "c"] as const).map((id) => (
            <Skeleton key={id} className={`h-28 ${CARD}`} />
          ))}
        </div>
        <div data-testid="dashboard-skeleton-toolbar" className={TOOLBAR}>
          <div className="flex gap-2">
            <Skeleton className="h-11 min-w-0 flex-1 rounded-md" />
            <Skeleton className="h-11 w-24 rounded-md" />
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(["one", "two", "three"] as const).map((id) => (
            <Skeleton key={id} className={`h-48 ${CARD}`} />
          ))}
        </div>
      </div>
    </PageSkeleton>
  );
}

function ListWithToolbarSkeleton() {
  return (
    <PageSkeleton>
      <div className="space-y-4">
        <div data-testid="dashboard-skeleton-toolbar" className={TOOLBAR}>
          <div className="flex gap-2">
            <Skeleton className="h-11 min-w-0 flex-1 rounded-md" />
            <Skeleton className="h-11 w-24 rounded-md" />
            <Skeleton className="h-11 w-24 rounded-md" />
          </div>
        </div>
        <div className="space-y-3">
          {(["one", "two", "three", "four", "five"] as const).map((rowId) => (
            <Skeleton key={rowId} className={`h-20 ${CARD}`} />
          ))}
        </div>
      </div>
    </PageSkeleton>
  );
}

export function DashboardSkeleton({
  variant = "dashboard",
}: { variant?: DashboardSkeletonVariant }) {
  if (variant === "listWithToolbar") {
    return (
      <div className={outerClass.listWithToolbar}>
        <ListWithToolbarSkeleton />
      </div>
    );
  }

  if (variant === "portfolio") {
    return (
      <div className={outerClass.portfolio}>
        <PortfolioSkeleton />
      </div>
    );
  }

  return (
    <div className={outerClass[variant]}>
      <PageSkeleton
        variant={toPageVariant(variant)}
        {...(variant === "checkout" ? { label: "Loading checkout" } : {})}
      />
    </div>
  );
}
