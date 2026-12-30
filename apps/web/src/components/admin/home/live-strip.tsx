import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeLiveStripBlock } from "@/lib/admin/home/home-model";
import type { HomeLiveStripData } from "@/lib/admin/home/home-sales-data";
import { buildHomeHref } from "@/lib/admin/home/home-url-state";
import type { AdminSaleReadinessRow } from "@/lib/data/http/admin-sale-readiness.schema";
import {
  type LiveSale,
  LiveSaleBanner,
  formatCompactMoney,
  formatStaffTimeOrDateTime,
} from "@auction/staff-ui";
import type { LinkComponent } from "@auction/ui/lax/link";
import type * as React from "react";
import { departmentLabel } from "./home-format";
import { HomePageLink, HomeStateLink } from "./home-link";
import { HomeRetry } from "./home-retry";
import { LiveSaleStatus, LiveStripClock } from "./live-strip-clock";
import { ALL_SALES_HREF } from "./sales-block-model";

/** Where "N more live sales" goes for people with saleroom access. */
const SALEROOM_HREF = "/admin/saleroom";

/**
 * A sale that is live, as the kit's banner takes it. `closesFrom` is the bare time on the day of
 * `now` and the dated style on any other day. The hammer is passed on only when the viewer
 * may see money (H10) and only once a lot has sold (H7); without either it is absent, never £0.
 */
export function toLiveSale(
  row: AdminSaleReadinessRow,
  showHammer: boolean,
  now: Date,
): LiveSale | null {
  const live = row.live;
  if (!live) return null;
  const sold = live.sold ?? undefined;
  const closesFrom = live.firstLotClosesAt
    ? formatStaffTimeOrDateTime(live.firstLotClosesAt, now)
    : undefined;
  return {
    id: row.saleId,
    title: row.title,
    department: departmentLabel(row.department),
    cover: row.coverUrl,
    ...(live.firstLotClosesAt ? { firstLotClosesAt: live.firstLotClosesAt } : {}),
    ...(live.lot ? { lot: live.lot } : {}),
    status: (
      <LiveSaleStatus
        lot={live.lot ?? undefined}
        firstLotClosesAt={live.firstLotClosesAt ?? undefined}
        closesFrom={closesFrom}
      />
    ),
    ...(sold !== undefined ? { sold } : {}),
    bids: live.bids,
    bidders: live.bidders,
    ...(showHammer && sold !== undefined && sold > 0 && live.hammerPence !== undefined
      ? { hammer: formatCompactMoney(live.hammerPence) }
      : {}),
    ...(closesFrom ? { closesFrom } : {}),
    href: row.href,
    ...(row.consoleHref ? { consoleHref: row.consoleHref } : {}),
  };
}

export function toLiveSales(
  rows: readonly AdminSaleReadinessRow[],
  showHammer: boolean,
  now: Date,
): LiveSale[] {
  return rows.flatMap((row) => {
    const sale = toLiveSale(row, showHammer, now);
    return sale ? [sale] : [];
  });
}

export type LiveStripProps = {
  load: HomeLoad<HomeLiveStripData> | "loading";
  /** The full strip with Open console, or the one quiet line for people without saleroom access. */
  variant: "full" | "quiet";
  showHammer: boolean;
  now: Date;
  Link?: LinkComponent;
  retry?: React.ReactNode;
};

/**
 * Live now (H7): drawn only while a sale is live, up to three rows, busiest first. Every live row
 * is handed to the kit's banner, which sorts them and keeps the busiest three; "N more" counts
 * from the sales read's count of live sales (the same read the rows come from). People with saleroom access get Open console and the
 * saleroom link; everyone else gets one quiet line and the sales list, never a page they cannot
 * open. A failed read shows the kit's error at the strip's own height with Try again; a refusal
 * leaves the strip out.
 */
export function LiveStrip({
  load,
  variant,
  showHammer,
  now,
  Link = HomePageLink,
  retry,
}: LiveStripProps) {
  const full = variant === "full";
  const common = { now, Link, variant, canOpenConsole: full } as const;
  const links = { ...(full ? { saleroomHref: SALEROOM_HREF } : {}), salesHref: ALL_SALES_HREF };
  if (load === "loading") return <LiveSaleBanner sales={[]} state="loading" {...common} />;
  if (load.status === "forbidden") return null;
  if (load.status === "unavailable") {
    return (
      <LiveSaleBanner
        sales={[]}
        state="error"
        {...links}
        {...(retry ? { retry } : {})}
        {...common}
      />
    );
  }
  const sales = toLiveSales(load.data.rows, showHammer, now);
  // The strip's one clock: every row counts from it (H25).
  const closesAt = sales.flatMap((sale) =>
    !sale.lot && sale.firstLotClosesAt ? [sale.firstLotClosesAt] : [],
  );
  return (
    <LiveStripClock serverNowMs={now.getTime()} closesAt={closesAt}>
      <LiveSaleBanner sales={sales} totalLive={load.data.liveSales} {...links} {...common} />
    </LiveStripClock>
  );
}

/**
 * What the page shows while the strip's own read is on its way: the strip's final height, but only
 * when the sales read already counts a live sale. With none, or without knowing, nothing is drawn,
 * so a house with no live sale never sees a card appear and vanish.
 */
export function LiveStripSkeleton({
  variant,
  liveSales,
}: {
  variant: "full" | "quiet";
  /** The sales read's count of live sales. */
  liveSales: number | null | undefined;
}) {
  if (!liveSales || liveSales <= 0) return null;
  return <LiveStrip load="loading" variant={variant} showHammer={false} now={new Date()} />;
}

/** The streamed block: reads its own source, so it loads and fails on its own (H24). */
export async function LiveStripSection({
  block,
  now = new Date(),
  Link = HomePageLink,
  StateLink = HomeStateLink,
}: {
  block: HomeLiveStripBlock;
  now?: Date;
  Link?: LinkComponent;
  StateLink?: LinkComponent;
}) {
  const load = await block.load();
  return (
    <LiveStrip
      load={load}
      variant={block.variant}
      showHammer={block.showHammer}
      now={now}
      Link={Link}
      retry={<HomeRetry href={buildHomeHref(block.state)} StateLink={StateLink} />}
    />
  );
}
