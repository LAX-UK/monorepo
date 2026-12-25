import type {
  AdminSaleReadinessSourceRow,
  IAdminSaleLiveProgressReader,
  IAdminSaleReadinessReader,
  SaleLiveProgressRow,
} from "@auction/persistence/interfaces";
import {
  FINANCE_ACCESS,
  SALEROOM_ACCESS,
  type StaffRoles,
  type UserRole,
  adminRoutes,
  canOpenAdminLink,
  userHasAccessTo,
} from "@auction/types";
import {
  type AdminHomeSalesDto,
  type AdminSaleLiveProgressDto,
  type AdminSaleReadinessRowDto,
  HOME_ALL_DEPARTMENTS,
} from "@auction/validators";
import type { IMediaUrlResolver } from "../interfaces/media-url-resolver.js";

/**
 * The readiness rows with only the links this person can open: blockers they cannot act on are
 * left out, and a sale they cannot open in the sale pages opens in the saleroom console instead.
 *
 * Anyone who may open Home reads the rows (the Sales block is the house at a glance, View only
 * for Read-only staff), so what only running the room needs is left out for the rest: the console
 * link, the session state and the telephone line bookings.
 */
export function saleReadinessForViewer(
  rows: readonly AdminSaleReadinessRowDto[],
  role: UserRole,
  staffRoles: StaffRoles | undefined,
): AdminSaleReadinessRowDto[] {
  // Hammer so far is money: only `finance.read` gets it (the field is absent, never zero).
  const mayReadMoney = userHasAccessTo(role, staffRoles, FINANCE_ACCESS);
  const mayOperate = userHasAccessTo(role, staffRoles, SALEROOM_ACCESS);
  return rows.map((row) => {
    const openable = canOpenAdminLink(role, staffRoles, row.href);
    return {
      ...row,
      ...(row.live ? { live: withoutMoney(row.live, mayReadMoney) } : {}),
      blockers: row.blockers.filter(
        (blocker) =>
          canOpenAdminLink(role, staffRoles, blocker.href) &&
          (mayOperate || blocker.id !== "pending-telephone"),
      ),
      // Someone who can open neither the sale nor the console is left on the sale's own link.
      href: openable || !mayOperate ? row.href : adminRoutes.saleroom.console(row.saleId),
      ...(mayOperate
        ? {}
        : { consoleHref: null, sessionStatus: null, pendingTelephoneBookings: 0 }),
    };
  });
}

function withoutMoney(live: AdminSaleLiveProgressDto, mayReadMoney: boolean) {
  if (mayReadMoney) return live;
  const { hammerPence: _hammer, ...rest } = live;
  return rest;
}

/**
 * How a live sale is going. `lot` is the lot closing now, so it only appears once lots have begun
 * to close; until then the first closing time stands in for it. Hammer is left out until a lot sold.
 */
export function liveProgressOf(p: SaleLiveProgressRow | undefined): AdminSaleLiveProgressDto {
  const started = p !== undefined && p.lotsClosed > 0;
  return {
    firstLotClosesAt: !started && p?.nextLotClosesAt ? p.nextLotClosesAt.toISOString() : null,
    lot: started && p.nextLotNumber !== null ? { number: p.nextLotNumber, of: p.lotsTotal } : null,
    sold: started ? p.lotsSold : null,
    bids: p?.bids ?? 0,
    bidders: p?.bidders ?? 0,
    ...(started && p.lotsSold > 0 ? { hammerPence: p.hammerPence } : {}),
  };
}

/**
 * The readiness item for lots whose high estimate is above a tenth of their bid ceiling (bid limits
 * design, "UX copy › Staff settings"). One lot reads in the singular.
 */
export function estimateAboveCeilingLabel(count: number): string {
  return count === 1
    ? "1 lot has a high estimate above a tenth of its bid ceiling. Raise its ceiling before the sale."
    : `${count} lots have a high estimate above a tenth of their bid ceiling. Raise their ceiling before the sale.`;
}

const isUrl = (value: string) => /^(https?:)?\/\//.test(value) || value.startsWith("/");

/**
 * A sale ATG owns has its catalogue set up on ATG's side, so its lots are never LAX setup tasks:
 * no draft lots, photos or estimates to fix. Every other sale reads as it is.
 */
function withoutLotSetupOnAtg(row: AdminSaleReadinessSourceRow): AdminSaleReadinessSourceRow {
  if (!row.atgOwned) return row;
  return {
    ...row,
    lotsPublished: row.lotsTotal,
    lotsDraft: 0,
    lotsMissingPhotos: 0,
    lotsMissingEstimates: 0,
    lotsEstimateAboveCeiling: 0,
  };
}

export class AdminSaleReadinessService {
  constructor(
    private readonly reader: IAdminSaleReadinessReader,
    private readonly extras?: {
      liveProgress: IAdminSaleLiveProgressReader;
      media: Pick<IMediaUrlResolver, "resolveMany">;
    },
  ) {}

  /** The cover pictures as URLs, resolved in one batch; a sale with no cover has none. */
  private async coverUrls(keys: readonly (string | null)[]): Promise<(string | null)[]> {
    if (!this.extras) return keys.map(() => null);
    const present = keys.filter((key): key is string => key !== null);
    if (present.length === 0) return keys.map(() => null);
    const resolved = await this.extras.media.resolveMany(present);
    let next = 0;
    return keys.map((key) => {
      if (key === null) return null;
      const url = resolved[next++] ?? null;
      // The resolver hands a key back when it cannot sign it; a cover is a URL, never a key.
      return url !== null && url === key && !isUrl(key) ? null : url;
    });
  }

  async listReadiness(limit: number): Promise<AdminSaleReadinessRowDto[]> {
    return this.toRows(await this.reader.listUpcomingAndLiveSales(limit));
  }

  /**
   * The Sales block of Home: the chosen department's sales (all of them under "all"), at most
   * `limit`, with every department's count of live and coming-up sales, so the filter covers them
   * all and not only the rows drawn.
   */
  async listHomeSales(limit: number, department: string): Promise<AdminHomeSalesDto> {
    const filter = department === HOME_ALL_DEPARTMENTS ? undefined : department;
    // One counting read serves the total, the live count and the department chips.
    const [sources, counted] = await Promise.all([
      this.reader.listUpcomingAndLiveSales(limit, filter),
      this.reader.countListedSales(),
    ]);
    const counts = counted.departments;
    const departments = counts
      .flatMap(({ department: slug, count }) => (slug && count > 0 ? [{ slug, count }] : []))
      .sort((a, b) => a.slug.localeCompare(b.slug, "en-GB"));
    return {
      items: await this.toRows(sources),
      total: counts.reduce((sum, entry) => sum + entry.count, 0),
      live: counted.live,
      departments,
    };
  }

  /**
   * How many listed sales are live: one grouped count, no rows, no covers, no progress. Home's
   * live strip reads it first so a house with nothing live never sees the strip's skeleton.
   */
  async countLiveSales(): Promise<number> {
    return (await this.reader.countListedSales()).live;
  }

  private async toRows(rows: AdminSaleReadinessSourceRow[]): Promise<AdminSaleReadinessRowDto[]> {
    const now = Date.now();
    // One grouped read for all the live sales, never one per sale.
    const liveIds = rows.filter((r) => r.staffBucket === "live").map((r) => r.saleId);
    const progress = this.extras
      ? await this.extras.liveProgress.readProgress(liveIds)
      : new Map<string, SaleLiveProgressRow>();
    const covers = await this.coverUrls(rows.map((r) => r.coverKey));

    return rows.map((source, index) => {
      const row = withoutLotSetupOnAtg(source);
      const daysToStart =
        row.startTime != null
          ? Math.ceil((row.startTime.getTime() - now) / (24 * 60 * 60 * 1000))
          : null;

      const blockers: AdminSaleReadinessRowDto["blockers"] = [];

      if (row.lotsDraft > 0) {
        blockers.push({
          id: "draft-lots",
          label: `${row.lotsDraft} draft lot${row.lotsDraft === 1 ? "" : "s"}`,
          count: row.lotsDraft,
          href: adminRoutes.sale.lots(row.saleId),
        });
      }
      if (row.lotsMissingPhotos > 0) {
        blockers.push({
          id: "missing-photos",
          label: `${row.lotsMissingPhotos} missing photos`,
          count: row.lotsMissingPhotos,
          href: adminRoutes.sale.lots(row.saleId),
        });
      }
      if (row.lotsMissingEstimates > 0) {
        blockers.push({
          id: "missing-estimates",
          label: `${row.lotsMissingEstimates} missing estimates`,
          count: row.lotsMissingEstimates,
          href: adminRoutes.sale.lots(row.saleId),
        });
      }
      if (row.lotsEstimateAboveCeiling > 0) {
        blockers.push({
          id: "estimate-above-ceiling",
          label: estimateAboveCeilingLabel(row.lotsEstimateAboveCeiling),
          count: row.lotsEstimateAboveCeiling,
          href: adminRoutes.sale.lots(row.saleId),
        });
      }
      if (row.pendingRegistrations > 0) {
        blockers.push({
          id: "pending-registrations",
          label: `${row.pendingRegistrations} pending registration${row.pendingRegistrations === 1 ? "" : "s"}`,
          count: row.pendingRegistrations,
          href: adminRoutes.sale.registrations(row.saleId, "pending"),
        });
      }
      if (row.pendingTelephoneBookings > 0) {
        blockers.push({
          id: "pending-telephone",
          label: `${row.pendingTelephoneBookings} telephone booking${row.pendingTelephoneBookings === 1 ? "" : "s"}`,
          count: row.pendingTelephoneBookings,
          href: adminRoutes.sale.telephoneBookings(row.saleId, "requested"),
        });
      }

      const isLive = row.staffBucket === "live";
      const isOnsite = row.deliveryMode === "onsite" || row.deliveryMode === "hybrid";

      return {
        saleId: row.saleId,
        title: row.title,
        status: row.status,
        deliveryMode: row.deliveryMode,
        runsOn: row.atgOwned ? ("atg" as const) : ("lax" as const),
        startTime: row.startTime?.toISOString() ?? null,
        closesAt: row.endTime?.toISOString() ?? null,
        department: row.department,
        coverUrl: covers[index] ?? null,
        live: isLive ? liveProgressOf(progress.get(row.saleId)) : null,
        daysToStart,
        lotsTotal: row.lotsTotal,
        lotsPublished: row.lotsPublished,
        lotsDraft: row.lotsDraft,
        lotsMissingPhotos: row.lotsMissingPhotos,
        lotsMissingEstimates: row.lotsMissingEstimates,
        lotsEstimateAboveCeiling: row.lotsEstimateAboveCeiling,
        pendingRegistrations: row.pendingRegistrations,
        pendingTelephoneBookings: row.pendingTelephoneBookings,
        sessionStatus: row.sessionStatus,
        blockers,
        href: adminRoutes.sale.detail(row.saleId),
        consoleHref:
          isLive && isOnsite && !row.atgOwned ? adminRoutes.saleroom.console(row.saleId) : null,
      };
    });
  }
}
