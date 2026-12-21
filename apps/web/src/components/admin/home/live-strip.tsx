import type { HomeLoad } from "@/lib/admin/home/home-load";
import type { HomeLiveStripBlock } from "@/lib/admin/home/home-model";
import type { AdminSaleReadinessRow } from "@/lib/data/http/admin-sale-readiness.schema";
import {
  type LiveSale,
  LiveSaleBanner,
  type StaffLinkComponent,
  formatCompactMoney,
  formatStaffTime,
} from "@auction/staff-ui";
import NextLink from "next/link";
import type * as React from "react";
import { WorkSectionRetry } from "./work-sections-retry";
import { WORK_SECTION_LIMITS, departmentLabel } from "./work-sections-shared";

/** Where "N more live sales" and the error's "saleroom" link go. */
const SALEROOM_HREF = "/admin/saleroom";

/**
 * A sale that is live, as the kit's banner takes it. The hammer is passed on only when the viewer
 * may see money (H10) and only once a lot has sold (H7); without either it is absent, never £0.
 */
export function toLiveSale(row: AdminSaleReadinessRow, showHammer: boolean): LiveSale | null {
  const live = row.live;
  if (!live) return null;
  const sold = live.sold ?? undefined;
  const closesFrom = live.firstLotClosesAt
    ? formatStaffTime(live.firstLotClosesAt, { zoneLabel: true })
    : undefined;
  return {
    id: row.saleId,
    title: row.title,
    department: departmentLabel(row.department),
    cover: row.coverUrl,
    ...(live.firstLotClosesAt ? { firstLotClosesAt: live.firstLotClosesAt } : {}),
    ...(live.lot ? { lot: live.lot } : {}),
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
): LiveSale[] {
  return rows.flatMap((row) => {
    const sale = toLiveSale(row, showHammer);
    return sale ? [sale] : [];
  });
}

export type LiveStripProps = {
  load: HomeLoad<readonly AdminSaleReadinessRow[]> | "loading";
  /** The full strip with Open console, or the one quiet line for people without saleroom access. */
  variant: "full" | "quiet";
  showHammer: boolean;
  now: Date;
  Link?: StaffLinkComponent;
  retry?: React.ReactNode;
};

/**
 * Live now (H7): drawn only while a sale is live, up to three rows, busiest first. People with
 * saleroom access get Open console; everyone else gets one quiet line. A failed read shows the
 * kit's error at the strip's own height with Try again; a refusal leaves the strip out.
 */
export function LiveStrip({
  load,
  variant,
  showHammer,
  now,
  Link = NextLink as unknown as StaffLinkComponent,
  retry,
}: LiveStripProps) {
  const common = { now, Link, variant, canOpenConsole: variant === "full" } as const;
  if (load === "loading") return <LiveSaleBanner sales={[]} state="loading" {...common} />;
  if (load.status === "forbidden") return null;
  if (load.status === "unavailable") {
    return (
      <LiveSaleBanner
        sales={[]}
        state="error"
        saleroomHref={SALEROOM_HREF}
        {...(retry ? { retry } : {})}
        {...common}
      />
    );
  }
  return (
    <LiveSaleBanner
      sales={toLiveSales(load.data, showHammer).slice(0, WORK_SECTION_LIMITS.live + 1)}
      saleroomHref={SALEROOM_HREF}
      {...common}
    />
  );
}

/** What the page shows while the strip's own read is on its way: the strip's final height. */
export function LiveStripSkeleton({ variant }: { variant: "full" | "quiet" }) {
  return <LiveStrip load="loading" variant={variant} showHammer={false} now={new Date()} />;
}

/** The streamed block: reads its own source, so it loads and fails on its own (H24). */
export async function LiveStripSection({
  block,
  now = new Date(),
}: {
  block: HomeLiveStripBlock;
  now?: Date;
}) {
  const load = await block.load();
  return (
    <LiveStrip
      load={load}
      variant={block.variant}
      showHammer={block.showHammer}
      now={now}
      retry={<WorkSectionRetry />}
    />
  );
}
