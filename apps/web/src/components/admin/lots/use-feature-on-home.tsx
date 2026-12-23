"use client";

import {
  type FeaturedLotOutcome,
  adminFeatureLotAction,
  adminUnfeatureLotAction,
} from "@/lib/actions/admin-sale-cover";
import type { ActionResult } from "@/lib/forms/form-result";
import { notify } from "@/lib/ui/notify";
import { type OverflowAction, StatusBadge, toastUndo } from "@auction/staff-ui";
import { FEATURED_LOTS_FULL, SALE_FEATURED_LOTS_MAX, type SaleStatus } from "@auction/types";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";

/** A sale only matters to the home page while it can still be on it. */
const FEATURABLE_SALE_STATUSES: readonly SaleStatus[] = ["draft", "scheduled", "active"];

/** What the hook needs to know about a lot, from a list row or the lot page. */
export type FeatureOnHomeTarget = {
  lotId: string;
  lotNumber: number | null;
  title: string;
  /** How many photos the lot has: with none it cannot show on the home page. */
  photos: number;
  /** The lot's sale; null for a lot in no sale. */
  sale: { id: string; title: string; status: SaleStatus } | null;
  /** The lot's place in its sale's featured lots (1 is first), as stored; null when not featured. */
  featuredRank: number | null;
  /** How many lots the sale features, stale ids included: it is full at 12. */
  saleFeaturedCount: number;
};

/** A lot on a sale's own page, where the sale's featured list is at hand. */
export function featureTargetInSale(
  lot: { id: string; lotNumber: number | null; title: string; images: readonly string[] },
  sale: NonNullable<FeatureOnHomeTarget["sale"]>,
  featuredLotIds: readonly string[] = [],
): FeatureOnHomeTarget {
  const index = featuredLotIds.indexOf(lot.id);
  return {
    lotId: lot.id,
    lotNumber: lot.lotNumber,
    title: lot.title,
    photos: lot.images.length,
    sale,
    featuredRank: index < 0 ? null : index + 1,
    saleFeaturedCount: featuredLotIds.length,
  };
}

/** One change in flight, or just saved and waiting for the page to catch up. */
type Change = {
  saleId: string;
  /** What the badge shows now: the place the lot will have, or null once it is off the list. */
  rank: number | null;
  /** How much this change moves its sale's featured count: +1, -1. */
  delta: number;
  busy: boolean;
  /** Which change this is, so a late clean-up never clears a newer one for the same lot. */
  token: number;
};

type Direction = "feature" | "unfeature";

const lotLabel = (target: FeatureOnHomeTarget) =>
  target.lotNumber !== null ? `Lot ${target.lotNumber}` : target.title;

/** Why a featured lot will not show yet, as the Cover tab says it; empty when nothing blocks it. */
function cannotShowNote(target: FeatureOnHomeTarget): string {
  return target.photos === 0 ? " It will not show on the home page until it has a photo." : "";
}

/** A server sentence read after a colon: "was not featured: the list is full". */
function lowerFirst(text: string): string {
  const [first = "", second = ""] = text;
  if (first === "" || first !== first.toUpperCase() || first === first.toLowerCase()) return text;
  // Keep an acronym or a name in capitals ("API error").
  if (second !== "" && second === second.toUpperCase() && second !== second.toLowerCase()) {
    return text;
  }
  return first.toLowerCase() + text.slice(1);
}

/** The refusal as a person reads it, after "Lot 12 was not featured:". */
function refusalReason(
  result: Extract<ActionResult<unknown>, { ok: false }>,
  saleTitle: string,
): { reason: string; reload: boolean } {
  if (result.errorCode === "featured_lots_invalid") {
    return { reason: FEATURED_LOTS_FULL, reload: false };
  }
  if (result.errorCode === "featured_lots_changed") {
    return {
      reason: "the featured lots changed while you were saving. Try again.",
      reload: true,
    };
  }
  if (result.errorCode === "lot_not_in_sale") {
    return { reason: `it is no longer in ${saleTitle}.`, reload: false };
  }
  return { reason: lowerFirst(result.error), reload: false };
}

/**
 * Featuring a lot on the home page from where staff already work: the lots list, a sale's Lots tab
 * and the lot page. It returns the row-menu item, the "Featured #n" badge text and, through the
 * actions it runs, the toasts. The rules are the Cover tab's own (one list per sale, at most 12,
 * the `SALES_ACCESS` right); the surfaces hold none of their own.
 *
 * A change shows at once and is put back if the server refuses. A saved change stays on screen
 * until the page has re-read the sale, so the badge never flickers back.
 */
export function useFeatureOnHome({ canManage }: { canManage: boolean }) {
  const router = useRouter();
  const [changes, setChanges] = useState<Record<string, Change>>({});
  const changesRef = useRef(changes);
  changesRef.current = changes;
  const [settled, setSettled] = useState<{ lotId: string; token: number }[]>([]);
  const sequence = useRef(0);
  // The newest target seen for each lot, so an Undo reads the page as it is now, not as it was.
  const latestTargets = useRef<Record<string, FeatureOnHomeTarget>>({});
  const [refreshing, startRefresh] = useTransition();

  // Once the page has re-read the sale, what it shows is the stored list again.
  useEffect(() => {
    if (refreshing || settled.length === 0) return;
    setChanges((current) => {
      const next = { ...current };
      for (const { lotId, token } of settled) {
        // A newer change for the same lot (or one still in flight) is not this one's to clear.
        if (next[lotId]?.token === token && !next[lotId]?.busy) delete next[lotId];
      }
      return next;
    });
    setSettled([]);
  }, [refreshing, settled]);

  const saleCount = useCallback((target: FeatureOnHomeTarget) => {
    if (!target.sale) return 0;
    const saleId = target.sale.id;
    const inFlight = Object.values(changesRef.current)
      .filter((change) => change.saleId === saleId)
      .reduce((sum, change) => sum + change.delta, 0);
    return target.saleFeaturedCount + inFlight;
  }, []);

  const run = useCallback(
    async (target: FeatureOnHomeTarget, direction: Direction, undone = false): Promise<void> => {
      const { sale } = target;
      if (!sale) return;
      const label = lotLabel(target);
      const count = saleCount(target);
      const token = ++sequence.current;
      const previous = changesRef.current[target.lotId];
      setChanges((current) => ({
        ...current,
        [target.lotId]: {
          saleId: sale.id,
          rank: direction === "feature" ? count + 1 : null,
          delta: direction === "feature" ? 1 : -1,
          busy: true,
          token,
        },
      }));

      const result =
        direction === "feature"
          ? await adminFeatureLotAction(sale.id, target.lotId)
          : await adminUnfeatureLotAction(sale.id, target.lotId);

      if (!result.ok) {
        setChanges((current) => {
          const next = { ...current };
          if (next[target.lotId]?.token === token) {
            // Back to what was on screen before: an earlier saved change still waiting on the page.
            if (previous) next[target.lotId] = previous;
            else delete next[target.lotId];
          }
          return next;
        });
        // That earlier change may have lost its clean-up while this one ran (the refresh ended and
        // the token had moved on), so queue it again; the effect clears it once no refresh is pending.
        if (previous && !previous.busy) {
          setSettled((current) => [...current, { lotId: target.lotId, token: previous.token }]);
        }
        const verb = direction === "feature" ? "featured" : "removed";
        if (result.status === 403) {
          notify.error("Your role can't change featured lots.");
          return;
        }
        const { reason, reload } = refusalReason(result, sale.title);
        notify.error(`${label} was not ${verb}: ${reason}`, {
          ...(reload ? { action: { label: "Reload", onClick: () => router.refresh() } } : {}),
        });
        return;
      }

      const outcome: FeaturedLotOutcome = result.data ?? { rank: null };
      setChanges((current) => ({
        ...current,
        [target.lotId]: {
          saleId: sale.id,
          rank: outcome.rank,
          delta: direction === "feature" ? 1 : -1,
          busy: false,
          token,
        },
      }));
      setSettled((current) => [...current, { lotId: target.lotId, token }]);
      startRefresh(() => router.refresh());

      const place = outcome.rank !== null ? ` (#${outcome.rank})` : "";
      const note = cannotShowNote(target);
      const title =
        direction === "feature"
          ? `${label} featured in ${sale.title}${place}${note ? `.${note}` : ""}`
          : `${label} removed from ${sale.title}'s featured lots`;
      if (undone) {
        notify.success(title);
        return;
      }
      toastUndo({
        title,
        onUndo: () => {
          // Resolve the lot at undo time: the page may have re-read the sale since this toast.
          const latest = latestTargets.current[target.lotId] ?? target;
          void run(latest, direction === "feature" ? "unfeature" : "feature", true);
        },
      });
    },
    [router, saleCount],
  );

  /** The row-menu item for a lot; null where the action does not apply (and never offered without the right). */
  const itemFor = useCallback(
    (target: FeatureOnHomeTarget): OverflowAction | null => {
      const { sale } = target;
      latestTargets.current[target.lotId] = target;
      if (!canManage || !sale || !FEATURABLE_SALE_STATUSES.includes(sale.status)) return null;
      const change = changes[target.lotId];
      const rank = change ? change.rank : target.featuredRank;
      const busy = change?.busy === true;
      if (rank !== null) {
        return {
          id: "feature-on-home",
          label: "Remove from home",
          onSelect: () => void run(target, "unfeature"),
          ...(busy ? { disabled: true } : {}),
        };
      }
      return {
        id: "feature-on-home",
        label: "Feature on home",
        onSelect: () => void run(target, "feature"),
        ...(saleCount(target) >= SALE_FEATURED_LOTS_MAX
          ? { disabledReason: FEATURED_LOTS_FULL }
          : busy
            ? { disabled: true }
            : {}),
      };
    },
    [canManage, changes, run, saleCount],
  );

  /** "Featured #2" while the lot is featured in a sale that can still be on the home page. */
  const badgeFor = useCallback(
    (target: FeatureOnHomeTarget): string | null => {
      const { sale } = target;
      latestTargets.current[target.lotId] = target;
      if (!sale || !FEATURABLE_SALE_STATUSES.includes(sale.status)) return null;
      const change = changes[target.lotId];
      const rank = change ? change.rank : target.featuredRank;
      return rank === null ? null : `Featured #${rank}`;
    },
    [changes],
  );

  return { itemFor, badgeFor };
}

/**
 * The "Featured #2" tag. It states a fact about the lot, not a state of it, so it takes the
 * neutral tone. With `saleId` it links to the sale's featured lots.
 */
export function FeaturedOnHomeBadge({
  text,
  saleId,
  className,
}: {
  text: string;
  saleId?: string;
  className?: string;
}) {
  const badge = <StatusBadge tone="neutral">{text}</StatusBadge>;
  if (!saleId) return <span className={className}>{badge}</span>;
  return (
    <Link
      href={`/admin/sales/${saleId}/cover#featured-lots`}
      className={className}
      title="Open this sale's featured lots"
    >
      {badge}
    </Link>
  );
}
