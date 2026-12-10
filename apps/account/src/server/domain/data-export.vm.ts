import { formatDate, formatDateTime, formatTime, isSameLondonDay } from "@/lib/format-date";
import {
  SUBJECT_EXPORT_PRODUCTS,
  SUBJECT_EXPORT_PRODUCT_INFO,
  type SubjectExportProduct,
  type SubjectExportView,
} from "@auction/identity-contracts";
import type { LaxAccountConfig } from "../config";

export const DEFAULT_DATA_EXPORT_SUBTITLE = "A copy of the information lax holds about you";

const LARGE_FILE_BYTES = 25_000_000;

export function formatDataExportSize(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  if (bytes >= 1_000_000) return `${Math.round(bytes / 1_000_000)} MB`;
  return `${Math.max(1, Math.round(bytes / 1_000))} KB`;
}

function downloadedLabel(count: number): string {
  if (count === 0) return "not downloaded yet";
  if (count === 1) return "downloaded once";
  return `downloaded ${count} times`;
}

/** A copy that is still marked ready but whose time is up is expired, whatever the worker has done. */
function effectiveStatus(view: SubjectExportView, now: Date): SubjectExportView["status"] {
  if (view.status === "ready" && view.expiresAt && new Date(view.expiresAt) <= now) {
    return "expired";
  }
  return view.status;
}

/** One line under the "Download your data" row on the Privacy page. */
export function buildDataExportRowSubtitle(view: SubjectExportView | null, now: Date): string {
  if (!view) return DEFAULT_DATA_EXPORT_SUBTITLE;
  const status = effectiveStatus(view, now);
  switch (status) {
    case "requested":
    case "collecting":
      return "Preparing, we'll email you";
    case "delayed":
    case "failed":
      return "Taking longer than usual";
    case "ready":
      return view.expiresAt
        ? `Ready until ${formatDate(view.expiresAt)}`
        : DEFAULT_DATA_EXPORT_SUBTITLE;
    case "expired":
    case "deleted": {
      const when = status === "deleted" ? view.deletedAt : view.expiresAt;
      if (!when) return DEFAULT_DATA_EXPORT_SUBTITLE;
      return `Last copy ${status === "deleted" ? "deleted" : "expired"} ${formatDate(when)}`;
    }
  }
}

export type DataExportProductVm = {
  product: SubjectExportProduct;
  name: string;
  state: "waiting" | "collecting" | "done" | "retrying";
  label: string;
};

const PROGRESS_LABEL: Record<DataExportProductVm["state"], string> = {
  waiting: "Waiting",
  collecting: "Collecting",
  done: "Done",
  retrying: "Trying again",
};

/**
 * The products a copy covers in this environment: lax account and lax bid always, and lax shop
 * and lax art when Account links to either (one Shop API answers for both). It is the rule the
 * product cards use, so the page never lists a product the environment does not run. The
 * worker's SUBJECT_EXPORT_PRODUCTS must name the same products.
 */
export function coveredDataExportProducts(
  config: Pick<LaxAccountConfig, "shopPublicUrl" | "laxArtPublicUrl">,
): SubjectExportProduct[] {
  const runsShop = Boolean(config.shopPublicUrl || config.laxArtPublicUrl);
  return SUBJECT_EXPORT_PRODUCTS.filter((product) => product !== "shop" || runsShop);
}

/** Each covered product, in a fixed order, whether or not Identity has reported on it yet. */
function productProgress(
  view: SubjectExportView,
  covered: readonly SubjectExportProduct[],
): DataExportProductVm[] {
  return covered.map((product) => {
    const state = view.products.find((entry) => entry.product === product)?.state ?? "waiting";
    return {
      product,
      name: SUBJECT_EXPORT_PRODUCT_INFO[product].name,
      state,
      label: PROGRESS_LABEL[state],
    };
  });
}

/**
 * What the Download your data page shows. Each kind is a different panel (wireframes A to F):
 *  - `unavailable`: Identity could not be asked, so nothing is known and nothing is offered;
 *  - `ready_to_request` (A): nothing is open, so one primary action;
 *  - `preparing` (C): the request is recorded; no new request until it ends;
 *  - `ready` (D): the copy can be downloaded or deleted;
 *  - `delayed` (E): a product has not answered; `dueOn` is the legal due date;
 *  - `expired` (F): the last copy is gone and a new one can be asked for.
 */
export type DataExportPageVm =
  | { kind: "unavailable" }
  | {
      kind: "ready_to_request";
      limited: string | null;
      /** The products a new copy would cover, for "What's included". */
      included: SubjectExportProduct[];
    }
  | {
      kind: "preparing";
      requestedAt: string;
      email: string | null;
      products: DataExportProductVm[];
      /** Every product has answered; the file is being put together, the last step before ready. */
      assembling: boolean;
    }
  | {
      kind: "ready";
      exportId: string;
      fileName: string;
      size: string;
      largeFile: boolean;
      preparedAt: string;
      availableUntil: string;
      downloads: string;
    }
  | { kind: "delayed"; dueOn: string; email: string | null; products: DataExportProductVm[] }
  | { kind: "expired"; message: string; limited: string | null };

/**
 * `retryAfter` is the rate-limit date only: null is "not rate-limited", and says nothing about an
 * open request, which `view` carries. The page never offers a new request while one is open.
 */
export type DataExportRead =
  | { status: "ok"; view: SubjectExportView | null; retryAfter?: string | null }
  | { status: "unavailable" };

/** The rate-limit message while the date is still ahead; null once it has passed or when absent. */
function limitedMessage(retryAfter: string | null | undefined, now: Date): string | null {
  if (!retryAfter || new Date(retryAfter) <= now) return null;
  return buildRateLimitedMessage(retryAfter);
}

/**
 * `covered` is what a copy includes here (see coveredDataExportProducts). A product outside it is
 * never listed, so progress cannot wait on a product that is not collected.
 */
export function buildDataExportPageVm(
  read: DataExportRead,
  now: Date,
  email: string | null = null,
  covered: readonly SubjectExportProduct[] = SUBJECT_EXPORT_PRODUCTS,
): DataExportPageVm {
  if (read.status === "unavailable") return { kind: "unavailable" };
  const view = read.view;
  const limited = limitedMessage(read.retryAfter, now);
  if (!view) return { kind: "ready_to_request", limited, included: [...covered] };
  const status = effectiveStatus(view, now);
  switch (status) {
    case "requested":
    case "collecting": {
      const requested = new Date(view.requestedAt);
      const products = productProgress(view, covered);
      return {
        kind: "preparing",
        requestedAt: isSameLondonDay(requested, now)
          ? `today at ${formatTime(requested)}`
          : formatDateTime(requested, now),
        email,
        products,
        assembling: products.every((entry) => entry.state === "done"),
      };
    }
    case "delayed":
    case "failed":
      return {
        kind: "delayed",
        dueOn: formatDate(view.dueAt),
        email,
        products: productProgress(view, covered),
      };
    case "ready": {
      if (!view.fileName || view.sizeBytes === null || !view.readyAt || !view.expiresAt) {
        // A copy marked ready with no file to show is not something to offer for download.
        return { kind: "unavailable" };
      }
      const prepared = new Date(view.readyAt);
      return {
        kind: "ready",
        exportId: view.id,
        fileName: view.fileName,
        size: formatDataExportSize(view.sizeBytes),
        largeFile: view.sizeBytes >= LARGE_FILE_BYTES,
        preparedAt: formatDateTime(prepared, now),
        availableUntil: formatDate(view.expiresAt),
        downloads: downloadedLabel(view.downloadCount),
      };
    }
    case "expired":
    case "deleted": {
      const prepared = view.readyAt ? new Date(view.readyAt) : null;
      const preparedOn = prepared ? `, prepared on ${formatDate(prepared)},` : "";
      if (status === "deleted" && view.deletedAt) {
        return {
          kind: "expired",
          message: `You deleted your last copy on ${formatDate(view.deletedAt)}. It has been removed.`,
          limited,
        };
      }
      return {
        kind: "expired",
        message: view.expiresAt
          ? `Your last copy${preparedOn} expired on ${formatDate(view.expiresAt)} and has been deleted.`
          : "Your last copy has expired and has been deleted.",
        limited,
      };
    }
  }
}

/** What the page says when four copies were asked for in 30 days, as Identity answers a request and as it reports on the page. */
export function buildRateLimitedMessage(retryAfter: string): string {
  return `You've asked for the most copies we can prepare in 30 days. You can ask again from ${formatDate(retryAfter)}.`;
}
