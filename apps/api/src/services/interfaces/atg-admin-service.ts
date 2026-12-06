import type { AtgAttention } from "@auction/domain";
import type {
  AtgIntegrationStatus,
  AtgLotSellingSummary,
  AtgSaleAction,
  AtgSaleSellingSummary,
  AtgSaleSettings,
  AtgSaleSyncView,
  AtgSyncJobState,
} from "@auction/types";

export type AtgAdminError = {
  status: 404 | 409 | 422 | 429 | 503;
  code:
    | "atg_disabled"
    | "sale_not_found"
    | "not_linked"
    | "lot_not_linked"
    | "atg_closed"
    | "sale_cancelled"
    | "sale_on_lax"
    | "atg_settings_locked"
    | "atg_auction_type_unavailable"
    | "public_confirmation_required"
    | "invalid_white_label_url"
    | "poll_throttled"
    | "queue_unavailable";
  message: string;
};

export type AtgEnqueueResult = { ok: true; jobId: string } | { ok: false; error: AtgAdminError };

export type AtgSaleSettingsInput = AtgSaleSettings & {
  /** Must be true to move a sale from private testing to the public marketplace. */
  confirmPublic: boolean;
};

export type AtgSettingsResult =
  | {
      ok: true;
      settings: AtgSaleSettings;
      /** Push queued so ATG gets the change; null when not linked, ATG is off, or Redis failed. */
      pushJobId: string | null;
    }
  | { ok: false; error: AtgAdminError };

export type AtgSaleLinkResult =
  | { ok: true; whiteLabelUrl: string | null }
  | { ok: false; error: AtgAdminError };

export type AtgSaleroomLinkResult =
  | { ok: true; saleroomUrl: string | null }
  | { ok: false; error: AtgAdminError };

/** Staff-facing ATG operations. Writes ATG traffic only by enqueueing worker jobs. */
export interface IAtgAdminService {
  status(): AtgIntegrationStatus;
  getSale(saleId: string): Promise<AtgSaleSyncView | null>;
  /** Where each sale sells, keyed by sale id. Works while ATG sync is off. */
  getSaleSellingSummaries(saleIds: string[]): Promise<Record<string, AtgSaleSellingSummary>>;
  /** The sales that run on ATG and wait on staff, counted by what they wait for. */
  getAttention(): Promise<AtgAttention>;
  /** Where each lot sells, keyed by lot id. Works while ATG sync is off. */
  getLotSellingSummaries(lotIds: string[]): Promise<Record<string, AtgLotSellingSummary>>;
  /** Queues a sync action, or a fresh check of ATG (`poll`), for one sale; recorded against the actor. */
  enqueueSaleAction(
    saleId: string,
    action: AtgSaleAction,
    actorUserId: string,
  ): Promise<AtgEnqueueResult>;
  enqueueLotDelete(lotId: string): Promise<AtgEnqueueResult>;
  getJobState(jobId: string): Promise<AtgSyncJobState | null>;
  updateSaleSettings(
    saleId: string,
    input: AtgSaleSettingsInput,
    actorUserId: string,
  ): Promise<AtgSettingsResult>;
  /**
   * Saves the sale's page on LAX Auctions; null clears it. Setting a link is refused for a sale
   * lax.bid runs and for a cancelled sale (409); clearing is allowed in every state. An address
   * off the White Label host is refused (422).
   */
  updateSaleLink(
    saleId: string,
    whiteLabelUrl: string | null,
    actorUserId: string,
  ): Promise<AtgSaleLinkResult>;
  /** Saves the sale's the-saleroom page (already validated), or clears it with null. */
  updateSaleroomLink(
    saleId: string,
    url: string | null,
    actorUserId: string,
  ): Promise<AtgSaleroomLinkResult>;
}
