import { MARKETING_CATALOG_PT, MARKETING_PAGE_SHELL } from "@auction/branding";
import { cn } from "@auction/ui";
import { PageSkeleton } from "@auction/ui/lax/page-skeleton";
import { Skeleton } from "@auction/ui/lax/skeleton";
import { MAIN_ID } from "@auction/ui/lax/skip-link";

const ROWS = ["a", "b", "c", "d"] as const;

function Bar({ className }: { className: string }) {
  return <Skeleton className={cn("shop-account-skeleton__bar", className)} />;
}

/** Account page skeleton: header, then order rows (list) or items and summary (detail). */
export function ShopAccountLoading({ variant }: { variant: "list" | "detail" }) {
  return (
    <main
      id={MAIN_ID}
      tabIndex={-1}
      className={cn(MARKETING_CATALOG_PT, "bg-page-bg pb-[var(--page-bottom-padding,3rem)]")}
    >
      <div className={cn(MARKETING_PAGE_SHELL, "shop-page py-8 lg:py-12")}>
        <PageSkeleton label="Loading">
          <div className="shop-account">
            <div className="shop-account__header">
              <div className="flex flex-col gap-3">
                <Bar className="shop-account-skeleton__crumb" />
                <Bar className="shop-account-skeleton__title" />
              </div>
            </div>
            {variant === "list" ? (
              <ul className="shop-account-skeleton__rows">
                {ROWS.map((key) => (
                  <li key={key} className="shop-account-skeleton__row">
                    <Bar className="shop-account-skeleton__thumb" />
                    <Bar className="shop-account-skeleton__text" />
                    <Bar className="shop-account-skeleton__pill" />
                  </li>
                ))}
              </ul>
            ) : (
              <div className="shop-order-page__grid">
                <div className="shop-order-page__main">
                  <div className="shop-order-panel">
                    {ROWS.map((key) => (
                      <div key={key} className="shop-account-skeleton__row">
                        <Bar className="shop-account-skeleton__dot" />
                        <Bar className="shop-account-skeleton__text" />
                      </div>
                    ))}
                  </div>
                  <div className="shop-order-panel">
                    <div className="shop-account-skeleton__row">
                      <Bar className="shop-account-skeleton__thumb" />
                      <Bar className="shop-account-skeleton__text" />
                    </div>
                  </div>
                </div>
                <div className="shop-order-page__side">
                  <div className="shop-order-panel">
                    <Bar className="shop-account-skeleton__pill" />
                    <Bar className="shop-account-skeleton__text" />
                    <Bar className="shop-account-skeleton__text" />
                  </div>
                </div>
              </div>
            )}
          </div>
        </PageSkeleton>
      </div>
    </main>
  );
}
