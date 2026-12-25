import { coverHomeFacts } from "@/lib/admin/sale-cover/featured-lot-issues";
import {
  type FeaturedLotIssue,
  type FeaturedLotReport,
  featuredIssueLine,
  featuredLotReport,
  featuredSaleLineText,
} from "@/lib/admin/sale-cover/featured-lot-report";
import {
  HOME_HANG_MIN_WORKS,
  type HomeComposition,
} from "@/lib/home-sections/home-composition.types";
import { HOME_SECTION_LIMITS } from "@/lib/home-sections/limits";
import type { HomeSectionId, HomeState } from "@auction/domain";
import type { Lot, Sale } from "@auction/types";

// This file is pure: it reads a composition and says what is in it. It runs no builder, so the
// preview cannot disagree with the page. Staff-only: no public page imports it.

export type LotOrigin =
  | { kind: "featured"; rank: number }
  | {
      kind: "catalogue" | "balance" | "topByBid" | "coverPhoto" | "soldPrice";
    };

export type PreviewLot = {
  lotId: string;
  lotNumber: number | null;
  title: string;
  image: string | null;
  saleId: string;
  saleTitle: string;
  origin: LotOrigin;
};

/** A featured-lot issue, or `unchecked`: the by-id read of the sale's featured lots failed. */
export type PreviewIssue = FeaturedLotIssue | "unchecked";

export type MissingFeatured = {
  saleId: string;
  /** The sale's title, so a line reads whole for a sale the block does not list in its turns. */
  saleTitle: string;
  lotId: string;
  rank: number;
  reason:
    | { kind: "claimed"; by: "cover" | "wall" | "lots" }
    | { kind: "departmentCap"; department: string }
    | { kind: "rowTrim" }
    | { kind: "notReached"; limit: number }
    | { kind: "saleNotReached"; turn: number }
    | { kind: "cannotShow"; issue: PreviewIssue };
};

/** A sale named in a block, with where it stands in the turn order and the pins. */
export type PreviewSale = {
  saleId: string;
  title: string;
  turn?: number;
  pinned?: number;
  /** A sale past the pool's cut: it gets no turn, but its featured lots are explained. */
  behind?: boolean;
};

/** One row of a block that lists sales: a cover slide, an Also live row, a Coming up row. */
export type PreviewSaleRow = {
  saleId: string;
  /** A cover slide's number, from 1. */
  slide?: number;
  title: string;
  /** "Live", "Coming up", "Ended" plus what the row says of time. */
  line: string;
  /** The lead lot, for a cover slide. */
  lot: PreviewLot | null;
  /** Where a Coming up row's picture comes from. */
  picture: string | null;
};

export type SaleWarnings = {
  saleId: string;
  title: string;
  /** The sale-level sentence, then one line per featured lot that cannot show. */
  lines: string[];
};

export type PreviewBlockId = "cover" | "wall" | "alsoLive" | HomeSectionId;

export type PreviewBlock = {
  id: PreviewBlockId;
  /** The public heading, e.g. "Bid now". */
  heading: string;
  shown: boolean;
  /** "Shown · 3 sales"; "Not shown: nothing to show". Null for blocks that list rows. */
  summary: string | null;
  /** A muted line under the heading. */
  note: string | null;
  lots: PreviewLot[];
  saleRows: PreviewSaleRow[];
  sales: PreviewSale[];
  missing: MissingFeatured[];
  /** The warnings of each sale this block is the first to name. */
  warnings: SaleWarnings[];
};

export type HomePagePreview = {
  /** ISO time the composition was built for. */
  builtAt: string;
  state: HomeState;
  salesReadFailed: boolean;
  blocks: PreviewBlock[];
  /** Between seasons with no lot section: the page says so under the cover. */
  noLotSections: boolean;
};

export const HOME_STATE_LABEL: Record<HomeState, string> = {
  live: "Live",
  justEnded: "Just ended",
  upcoming: "Coming up",
  recentResults: "Recent results",
  betweenSeasons: "Between seasons",
};

export const FOR_YOU_LINE = "Shown to signed-in buyers, different for each person. Not previewed.";
export const NO_LOT_SECTIONS_LINE = "No lot sections show now. The home page is between seasons.";
export const SALES_NOT_READ_LINE =
  "Some sales could not be read, so the home page shows its plain cover. Try Refresh in a minute.";
export const WALL_NOTE =
  "Featured lots lead the wall only when 2 or more can hang. This wall uses the top lots by bid.";

const ORIGIN_SUFFIX: Record<Exclude<LotOrigin["kind"], "featured">, string> = {
  catalogue: "catalogue order",
  balance: "picked for department balance",
  topByBid: "top lot by bid",
  coverPhoto: "cover photograph",
  soldPrice: "sold price",
};

/** "Winter Evening · featured #2", one label per lot from the closed list. */
export function originLabel(saleTitle: string, origin: LotOrigin): string {
  return origin.kind === "featured"
    ? `${saleTitle} · featured #${origin.rank}`
    : `${saleTitle} · ${ORIGIN_SUFFIX[origin.kind]}`;
}

/** "Lot 12 · Harbour at First Light", or the title alone for a lot with no number. */
export function lotLine(lot: Pick<PreviewLot, "lotNumber" | "title">): string {
  return lot.lotNumber === null ? lot.title : `Lot ${lot.lotNumber} · ${lot.title}`;
}

const ISSUE_REASON: Record<PreviewIssue, string> = {
  unchecked: "could not be checked; Refresh",
  notInSale: "not on the public browse read (removed, not published, or closed)",
  withdrawn: "withdrawn",
  closed: "closed",
  notPublished: "not published yet",
  noPhoto: "no photo",
};

const ORDINAL: Record<number, string> = { 5: "5th", 6: "6th", 7: "7th", 8: "8th", 9: "9th" };
function ordinal(n: number): string {
  return ORDINAL[n] ?? `${n}th`;
}

/**
 * The preview reads the public page's lots only, so a featured lot it cannot find may have left
 * the sale or may be unpublished. It says so, where the Cover tab (which reads every lot) can say
 * which.
 */
function previewIssueLine(issue: PreviewIssue): string {
  if (issue === "unchecked") return "Could not be checked; Refresh.";
  return issue === "notInSale"
    ? "Not on the public browse read (removed, not published, or closed)."
    : featuredIssueLine(issue);
}

/**
 * A featured lot the read did not return is `notInSale` only when the read worked. When the read
 * of the sale's featured lots failed, nothing is known about it, so the preview says so.
 */
function issueOf(ctx: Context, saleId: string, issue: FeaturedLotIssue): PreviewIssue {
  return issue === "notInSale" && ctx.composition.trace.reads.featuredReadFailed.has(saleId)
    ? "unchecked"
    : issue;
}

/** The sentence for a featured lot that did not appear, in the words staff read. */
export function missingLine(missing: MissingFeatured): string {
  const saleTitle = missing.saleTitle;
  const featured = `Featured #${missing.rank}`;
  const { reason } = missing;
  switch (reason.kind) {
    case "claimed":
      return reason.by === "lots"
        ? `${featured} is in another lots section`
        : `${featured} is on the ${reason.by}`;
    case "departmentCap":
      return `${featured} was left out to keep departments balanced (${HOME_SECTION_LIMITS.lotPool.perDepartment} ${reason.department} already shown)`;
    case "rowTrim":
      return `${featured} was left out to make whole rows of ${HOME_SECTION_LIMITS.lotPool.row}`;
    case "notReached":
      return `${featured} was not reached: this section holds at most ${reason.limit} lots`;
    case "saleNotReached":
      return `${saleTitle} is ${ordinal(reason.turn)} in turn order; only the first ${HOME_SECTION_LIMITS.lotPool.sales} sales give lots.`;
    case "cannotShow":
      return `${featured} cannot show: ${ISSUE_REASON[reason.issue]}`;
  }
}

function saleStatusLabel(sale: Sale): string {
  if (sale.status === "active") return "Live";
  if (sale.status === "scheduled") return "Coming up";
  return "Ended";
}

type Context = {
  composition: HomeComposition;
  saleById: ReadonlyMap<string, Sale>;
  lotById: ReadonlyMap<string, Lot>;
  reports: Map<string, FeaturedLotReport>;
  hangable: Map<string, number>;
};

function featuredRankOf(sale: Sale | undefined, lotId: string): number | undefined {
  const index = (sale?.featuredLotIds ?? []).indexOf(lotId);
  return index < 0 ? undefined : index + 1;
}

/** One sale's featured-lot report over the lots the home page read for it. */
function reportFor(ctx: Context, saleId: string): FeaturedLotReport | null {
  const cached = ctx.reports.get(saleId);
  if (cached) return cached;
  const sale = ctx.saleById.get(saleId);
  const lots = ctx.composition.trace.reads.lots.get(saleId);
  if (!sale || !lots) return null;
  const featured = sale.featuredLotIds ?? [];
  // The home page reads every featured lot of an open sale by id, besides the sale's first lots,
  // so a featured lot missing from the read has left the sale or is not public: `notInSale`.
  const facts = coverHomeFacts(sale, lots);
  const report = featuredLotReport(sale.status, facts, featured);
  ctx.reports.set(saleId, report);
  ctx.hangable.set(saleId, featured.filter((id) => facts.lots[id]?.canHang).length);
  return report;
}

function previewLot(ctx: Context, lot: Lot, origin: LotOrigin): PreviewLot {
  const sale = ctx.saleById.get(lot.saleId ?? "");
  return {
    lotId: lot.id,
    lotNumber: lot.lotNumber,
    title: lot.title,
    image: lot.images[0] ?? null,
    saleId: lot.saleId ?? "",
    saleTitle: sale?.title ?? "",
    origin,
  };
}

/** The origin of a lot on the cover, the wall or a sale picture: featured, else the fallback. */
function placeOrigin(
  ctx: Context,
  lot: Lot,
  options: { featuredLeads: boolean; fallback: "topByBid" | "soldPrice" },
): LotOrigin {
  const sale = ctx.saleById.get(lot.saleId ?? "");
  const rank = featuredRankOf(sale, lot.id);
  if (rank !== undefined && options.featuredLeads) return { kind: "featured", rank };
  if (sale?.coverSlotAssets?.default?.lotId === lot.id) return { kind: "coverPhoto" };
  return { kind: options.fallback };
}

function fallbackFor(sale: Sale | undefined): "topByBid" | "soldPrice" {
  return sale?.status === "ended" ? "soldPrice" : "topByBid";
}

function saleOf(ctx: Context, saleId: string): PreviewSale {
  return { saleId, title: ctx.saleById.get(saleId)?.title ?? "" };
}

/** Why each featured lot of a sale is not among `shown`, in featured order. */
function missingFor(
  ctx: Context,
  saleId: string,
  shown: ReadonlySet<string>,
  where: "wall" | "lots",
): MissingFeatured[] {
  const sale = ctx.saleById.get(saleId);
  const report = reportFor(ctx, saleId);
  if (!sale || !report) return [];
  const { trace } = ctx.composition;
  const out: MissingFeatured[] = [];
  for (const check of report.lots) {
    if (shown.has(check.lotId)) continue;
    const base = { saleId, saleTitle: sale.title, lotId: check.lotId, rank: check.rank };
    const first = check.issues[0];
    if (first) {
      out.push({ ...base, reason: { kind: "cannotShow", issue: issueOf(ctx, saleId, first) } });
      continue;
    }
    const claimed = trace.claimedBy.get(check.lotId);
    if (claimed === "hero") {
      out.push({ ...base, reason: { kind: "claimed", by: "cover" } });
    } else if (claimed === "hang" && where === "lots") {
      out.push({ ...base, reason: { kind: "claimed", by: "wall" } });
    } else if (claimed === "notable" || (claimed === "rail" && where === "wall")) {
      out.push({ ...base, reason: { kind: "claimed", by: "lots" } });
    } else if (where === "lots") {
      const left = trace.pool?.leftOut.find((entry) => entry.lotId === check.lotId);
      if (!left) continue;
      const { reason } = left;
      if (reason.kind === "departmentCap") {
        out.push({ ...base, reason: { kind: "departmentCap", department: reason.department } });
      } else if (reason.kind === "notReached") {
        out.push({
          ...base,
          reason: { kind: "notReached", limit: HOME_SECTION_LIMITS.lotPool.max },
        });
      } else {
        out.push({ ...base, reason: { kind: "rowTrim" } });
      }
    }
  }
  return out;
}

/** `explained` holds the featured lots a "cannot show" line already names: each fact is said once. */
function warningsFor(
  ctx: Context,
  saleId: string,
  explained: ReadonlySet<string>,
): SaleWarnings | null {
  const sale = ctx.saleById.get(saleId);
  const report = reportFor(ctx, saleId);
  if (!sale || !report) return null;
  const lots = ctx.composition.trace.reads.lots.get(saleId) ?? [];
  const byId = new Map(lots.map((lot) => [lot.id, lot]));
  const lines = [
    ...(report.saleLine ? [featuredSaleLineText(report.saleLine)] : []),
    ...report.lots.flatMap((check) => {
      if (explained.has(`${saleId}:${check.lotId}`)) return [];
      const lot = byId.get(check.lotId);
      const label = lot ? lotLine(lot) : `Featured #${check.rank}`;
      return check.issues.map(
        (issue) => `${label}: ${previewIssueLine(issueOf(ctx, saleId, issue))}`,
      );
    }),
  ];
  return lines.length > 0 ? { saleId, title: sale.title, lines } : null;
}

const NOUN: Partial<Record<HomeSectionId, string>> = {
  recentResults: "sales",
  departments: "departments",
  artists: "artists",
  fromLaxAndPress: "items",
};
const HEADING: Partial<Record<HomeSectionId, string>> = {
  comingUp: "Coming up",
  recentResults: "Recent results",
  departments: "Departments",
  artists: "Artists",
  selling: "Selling",
  alerts: "Alerts",
  fromLaxAndPress: "From lax and the press",
  forYou: "For you",
};

function countOf(id: HomeSectionId, value: unknown): number | null {
  if (id === "recentResults") return (value as { rows: unknown[] }).rows.length;
  if (Array.isArray(value)) return value.length;
  return null;
}

function summaryLine(id: HomeSectionId, value: unknown): string {
  const count = countOf(id, value);
  const noun = NOUN[id];
  return count !== null && noun ? `Shown · ${count} ${noun}` : "Shown";
}

/**
 * What the home page shows now, and why, read from one composition. Blocks come in page order:
 * the cover, the wall or "Also live", then each section of the state's order.
 */
export function explainHomePage(composition: HomeComposition, builtAt: Date): HomePagePreview {
  const { trace, cover, hang, alsoLive, sections, homeState } = composition;
  const { reads } = trace;
  const saleById = new Map(reads.sales.map((sale) => [sale.id, sale]));
  const lotById = new Map(
    [...reads.lots.values()].flatMap((lots) => lots.map((lot) => [lot.id, lot] as const)),
  );
  const ctx: Context = {
    composition,
    saleById,
    lotById,
    reports: new Map(),
    hangable: new Map(),
  };
  const blocks: PreviewBlock[] = [];
  const block = (partial: Partial<PreviewBlock> & Pick<PreviewBlock, "id" | "heading">) => {
    const next: PreviewBlock = {
      shown: true,
      summary: null,
      note: null,
      lots: [],
      saleRows: [],
      sales: [],
      missing: [],
      warnings: [],
      ...partial,
    };
    blocks.push(next);
    return next;
  };

  // Cover: one row per slide, with the lead lot.
  block({
    id: "cover",
    heading: "Cover",
    sales: reads.coverSaleIds.map((id) => saleOf(ctx, id)),
    saleRows: reads.coverSaleIds.flatMap((saleId, index) => {
      const sale = saleById.get(saleId);
      if (!sale) return [];
      const lead = cover.lots.find((lot) => lot.saleId === saleId);
      return [
        {
          saleId,
          slide: index + 1,
          title: sale.title,
          line: saleStatusLabel(sale),
          lot: lead
            ? previewLot(
                ctx,
                lead,
                placeOrigin(ctx, lead, { featuredLeads: true, fallback: fallbackFor(sale) }),
              )
            : null,
          picture: null,
        },
      ];
    }),
  });

  const leadSaleId = homeState.leadSaleId;
  if (hang) {
    const hangSale = hang.works[0] ? lotById.get(hang.works[0].lotId)?.saleId : undefined;
    const wallSaleId = hangSale ?? leadSaleId ?? undefined;
    const wallSale = wallSaleId ? saleById.get(wallSaleId) : undefined;
    if (wallSaleId) reportFor(ctx, wallSaleId);
    const hangable = wallSaleId ? (ctx.hangable.get(wallSaleId) ?? 0) : 0;
    const featuredLeads = hangable >= HOME_HANG_MIN_WORKS;
    const lots = hang.works.flatMap((work) => {
      const lot = lotById.get(work.lotId);
      if (!lot) return [];
      const sale = saleById.get(lot.saleId ?? "");
      return [
        previewLot(ctx, lot, placeOrigin(ctx, lot, { featuredLeads, fallback: fallbackFor(sale) })),
      ];
    });
    const onWall = new Set(lots.map((lot) => lot.lotId));
    block({
      id: "wall",
      heading: hang.title,
      lots,
      note: wallSale && !featuredLeads && hang.kind === "inSale" ? WALL_NOTE : null,
      sales: wallSaleId ? [saleOf(ctx, wallSaleId)] : [],
      missing:
        wallSaleId && hang.kind === "inSale" ? missingFor(ctx, wallSaleId, onWall, "wall") : [],
    });
  } else if (alsoLive) {
    block({
      id: "alsoLive",
      heading: "Also live",
      sales: alsoLive.rows.map((row) => saleOf(ctx, row.id)),
      saleRows: alsoLive.rows.map((row) => ({
        saleId: row.id,
        title: row.title,
        line: row.close?.text ?? row.roomLine ?? row.pill?.label ?? "Live",
        lot: null,
        picture: null,
      })),
    });
  }

  const pinnedRank = (saleId: string): number | undefined => {
    const index = reads.pinnedSaleIds.indexOf(saleId);
    return index < 0 ? undefined : index + 1;
  };

  for (const id of homeState.sections) {
    if (id === "forYou") {
      block({ id, heading: HEADING.forYou ?? "For you", summary: FOR_YOU_LINE });
      continue;
    }
    if (id === "bidNow" || id === "highlights") {
      const pool = sections[id];
      if (!pool) {
        block({
          id,
          heading: id === "bidNow" ? "Bid now" : "Highlights from coming sales",
          shown: false,
          summary: "Not shown: nothing to show",
        });
        continue;
      }
      const lots = pool.lots.flatMap((card) => {
        const lot = lotById.get(card.id);
        if (!lot) return [];
        const take = trace.pool?.taken.get(card.id);
        const sale = saleById.get(lot.saleId ?? "");
        // The pool's own trace says whether the pick was featured; the list is read only when the
        // lot has no trace.
        const rank = take ? take.featuredRank : featuredRankOf(sale, lot.id);
        const origin: LotOrigin =
          rank !== undefined
            ? { kind: "featured", rank }
            : take?.passedOverForBalance
              ? { kind: "balance" }
              : { kind: "catalogue" };
        return [previewLot(ctx, lot, origin)];
      });
      const shown = new Set(lots.map((lot) => lot.lotId));
      const ordered = homeState[id === "bidNow" ? "liveSaleIds" : "comingUpSaleIds"];
      // The turn order the pool used, then the sales behind the cut that hold featured lots.
      const inTurn = reads.poolSaleIds;
      const behind = ordered.filter((saleId) => !inTurn.includes(saleId));
      const sales = inTurn.map(
        (saleId, index): PreviewSale => ({
          ...saleOf(ctx, saleId),
          turn: index + 1,
          ...(pinnedRank(saleId) !== undefined ? { pinned: pinnedRank(saleId) as number } : {}),
        }),
      );
      const behindSales: PreviewSale[] = [];
      const behindMissing = behind.flatMap((saleId): MissingFeatured[] => {
        const sale = saleById.get(saleId);
        // The sale's own list is enough: the page may not have read this sale's lots at all.
        const firstId = sale?.featuredLotIds?.[0];
        if (!sale || !firstId) return [];
        const first = { lotId: firstId, rank: 1 };
        const turn = inTurn.length + behind.indexOf(saleId) + 1;
        // The sale joins the block so its title and its "Edit featured lots" link show.
        behindSales.push({ ...saleOf(ctx, saleId), turn, behind: true });
        return [
          {
            saleId,
            saleTitle: sale.title,
            lotId: first.lotId,
            rank: first.rank,
            reason: { kind: "saleNotReached", turn },
          },
        ];
      });
      const missing = [
        ...inTurn.flatMap((saleId) => missingFor(ctx, saleId, shown, "lots")),
        ...behindMissing,
      ];
      block({ id, heading: pool.heading, lots, sales: [...sales, ...behindSales], missing });
      continue;
    }
    if (id === "topLotsOfSale" || id === "notableResults") {
      const rail = sections[id];
      if (!rail) {
        block({
          id,
          heading: id === "topLotsOfSale" ? "Top lots of the sale" : "Notable results",
          shown: false,
          summary: "Not shown: nothing to show",
        });
        continue;
      }
      block({
        id,
        heading: rail.heading,
        lots: rail.lots.flatMap((card) => {
          const lot = lotById.get(card.id);
          return lot ? [previewLot(ctx, lot, { kind: "soldPrice" })] : [];
        }),
      });
      continue;
    }
    if (id === "comingUp") {
      const comingUp = sections.comingUp;
      if (!comingUp) {
        block({ id, heading: "Coming up", shown: false, summary: "Not shown: nothing to show" });
        continue;
      }
      block({
        id,
        heading: "Coming up",
        sales: comingUp.rows.map((row) => saleOf(ctx, row.id)),
        saleRows: comingUp.rows.map((row) => {
          const picture = row.picture;
          let source = "Picture: none yet, the row shows the placeholder.";
          if (picture.kind === "cover") source = "Picture: the sale's cover.";
          if (picture.kind === "lot") {
            const lot = lotById.get(picture.lotId);
            const sale = lot ? saleById.get(lot.saleId ?? "") : undefined;
            const rank = featuredRankOf(sale, picture.lotId);
            // A coming sale has no bids yet: its top lot is the one with the highest opening bid.
            source = `Picture: lead lot${lot ? `, ${lotLine(lot)}` : ""} (${rank !== undefined ? `featured #${rank}` : "highest opening bid"}).`;
          }
          return { saleId: row.id, title: row.title, line: row.when, lot: null, picture: source };
        }),
      });
      continue;
    }
    const value = sections[id as keyof typeof sections];
    block(
      value
        ? { id, heading: HEADING[id] ?? id, summary: summaryLine(id, value) }
        : { id, heading: HEADING[id] ?? id, shown: false, summary: "Not shown: nothing to show" },
    );
  }

  const lotBlocks: readonly PreviewBlockId[] = [
    "bidNow",
    "highlights",
    "topLotsOfSale",
    "comingUp",
    "notableResults",
  ];
  const noLotSections =
    homeState.state === "betweenSeasons" &&
    !blocks.some((entry) => lotBlocks.includes(entry.id) && entry.shown);

  // A fact is said once: a featured lot that cannot show, or is on the cover, is named in the
  // first block that lists it, and the warnings leave out the lots a block already explains.
  const said = new Set<string>();
  for (const entry of blocks) {
    entry.missing = entry.missing.filter((missing) => {
      const { reason } = missing;
      const once =
        reason.kind === "cannotShow" || (reason.kind === "claimed" && reason.by === "cover");
      if (!once) return true;
      const key = `${missing.saleId}:${missing.lotId}:${reason.kind}`;
      if (said.has(key)) return false;
      said.add(key);
      return true;
    });
  }
  const explained = new Set(
    blocks.flatMap((entry) =>
      entry.missing
        .filter((missing) => missing.reason.kind === "cannotShow")
        .map((missing) => `${missing.saleId}:${missing.lotId}`),
    ),
  );

  // Each sale's warnings sit under the first block that names it.
  const warned = new Set<string>();
  for (const entry of blocks) {
    for (const sale of entry.sales) {
      if (warned.has(sale.saleId)) continue;
      warned.add(sale.saleId);
      const warnings = warningsFor(ctx, sale.saleId, explained);
      if (warnings) entry.warnings.push(warnings);
    }
  }

  return {
    builtAt: builtAt.toISOString(),
    state: homeState.state,
    salesReadFailed: !composition.salesLoaded,
    blocks,
    noLotSections,
  };
}
