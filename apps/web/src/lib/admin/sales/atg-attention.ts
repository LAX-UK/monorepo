import { adminSaleDetailTabHref } from "@/lib/admin/catalog-route-helpers";
import { ATG_ATTENTION_KINDS, type AtgAttention, type AtgAttentionKind } from "@auction/domain";

/** The Sales list parameter that names one attention item; the server turns it into those sales. */
export const ATG_ATTENTION_PARAM = "atg_attention";

/** What the attention read returned: the counts, or that they could not be read. */
export type AtgAttentionRead =
  | { status: "ok"; attention: AtgAttention }
  | { status: "unavailable" };

/**
 * What each ATG attention item says, for one sale and for several, and the action it leads to.
 * The Sales list, the dashboard and the work inbox all say it this way.
 */
export const ATG_ATTENTION_COPY: Record<
  AtgAttentionKind,
  { one: string; many: string; action: string; chip: string }
> = {
  ready_to_close: {
    one: "sale has finished bidding on ATG",
    many: "sales have finished bidding on ATG",
    action: "Close on ATG",
    chip: "Finished bidding on ATG",
  },
  not_confirmed: {
    one: "ATG sale has not been checked for over an hour",
    many: "ATG sales have not been checked for over an hour",
    action: "Open ATG sync",
    chip: "Not checked for over an hour",
  },
  changed_on_atg: {
    one: "ATG sale has changed on ATG",
    many: "ATG sales have changed on ATG",
    action: "Open ATG sync",
    chip: "Changed on ATG",
  },
  no_lots_sent: {
    one: "ATG sale has no lots",
    many: "ATG sales have no lots",
    action: "Open ATG sync",
    chip: "No lots sent to ATG",
  },
};

export function parseAtgAttentionKind(value: unknown): AtgAttentionKind | undefined {
  return ATG_ATTENTION_KINDS.find((kind) => kind === value);
}

export function atgAttentionLabel(kind: AtgAttentionKind, count: number): string {
  const copy = ATG_ATTENTION_COPY[kind];
  return count === 1 ? copy.one : copy.many;
}

/** One sale links to its ATG tab; several link to the list of exactly those sales. */
export function atgAttentionHref(
  kind: AtgAttentionKind,
  saleIds: readonly string[],
  listHref: (kind: AtgAttentionKind) => string,
): string {
  const [only] = saleIds;
  return saleIds.length === 1 && only ? adminSaleDetailTabHref(only, "atg") : listHref(kind);
}

/** The kinds with something waiting, in the order the design names them. */
export function waitingAtgAttention(attention: AtgAttention) {
  return ATG_ATTENTION_KINDS.flatMap((kind) =>
    attention[kind].count > 0 ? [{ kind, ...attention[kind] }] : [],
  );
}
