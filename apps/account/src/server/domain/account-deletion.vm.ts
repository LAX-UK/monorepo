import { formatDate } from "@/lib/format-date";
import { LAX_PRODUCT_NAMES } from "@auction/branding/product-names";
import {
  ACCOUNT_DELETION_CONFIRMATION_PHRASE,
  ACCOUNT_DELETION_GRACE_DAYS,
  type AccountDeletionStatus,
  DELETION_HOLD_COPY,
  type DeletionBlocker,
  type DeletionEligibilityProduct,
  accountDeletionVerdict,
} from "@auction/identity-contracts";

const PRODUCT_LABELS: Record<DeletionEligibilityProduct, string> = {
  bid: LAX_PRODUCT_NAMES.bid,
  shop: `${LAX_PRODUCT_NAMES.shop} and ${LAX_PRODUCT_NAMES.art}`,
};

/** What a person signs in to in each product Identity reports on. */
const SIGN_IN_NAMES: Record<DeletionEligibilityProduct, readonly string[]> = {
  bid: [LAX_PRODUCT_NAMES.bid],
  shop: [LAX_PRODUCT_NAMES.shop, LAX_PRODUCT_NAMES.art],
};

/** The products Identity asked about, as "lax bid" or "lax bid, lax shop or lax art". */
function signInNames(reported: AccountDeletionStatus["products"]): string {
  const names = reported.flatMap((entry) => SIGN_IN_NAMES[entry.product]);
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
}

export type DeletionBlockerGroupVm = {
  product: DeletionEligibilityProduct;
  label: string;
  blockers: DeletionBlocker[];
};

/**
 * What the Delete your account page shows. Each kind is a different page, so the component
 * never has to infer one from missing fields:
 *  - `unavailable`: Identity could not be asked at all, so nothing is known;
 *  - `requested`: deletion is under way, and can be cancelled until `deleteOn`;
 *  - `blocked`: something is in the way; `unreachable` lists products that also could not be asked;
 *  - `check_failed`: nothing was named but a product could not be asked, so try again;
 *  - `eligible`: every product answered and none has anything in the way.
 */
export type DeletionPageVm =
  | { kind: "unavailable" }
  | { kind: "requested"; requestedOn: string; deleteOn: string }
  | {
      kind: "held";
      requestedOn: string;
      title: string;
      basis: string;
      reasonsIntro: string;
      reasons: DeletionBlocker[];
      recheck: string;
      resolution: string;
    }
  | { kind: "blocked"; groups: DeletionBlockerGroupVm[]; unreachable: string[] }
  | { kind: "check_failed"; unreachable: string[] }
  | { kind: "eligible"; phrase: string; consequences: string[] };

const DAY_MS = 24 * 60 * 60 * 1000;

export function buildDeletionPageVm(status: AccountDeletionStatus | null): DeletionPageVm {
  if (!status) return { kind: "unavailable" };
  const verdict = accountDeletionVerdict(status);
  const unreachable = status.products
    .filter((product) => product.state === "unavailable")
    .map((product) => PRODUCT_LABELS[product.product]);

  if (verdict === "requested" && status.requestedAt && status.hold) {
    return {
      kind: "held",
      requestedOn: formatDate(new Date(status.requestedAt)),
      title: DELETION_HOLD_COPY.title,
      basis: DELETION_HOLD_COPY.basis,
      reasonsIntro: DELETION_HOLD_COPY.reasonsIntro,
      reasons: status.hold.reasons,
      recheck: DELETION_HOLD_COPY.recheckDaily,
      resolution: DELETION_HOLD_COPY.resolution,
    };
  }
  if (verdict === "requested" && status.requestedAt) {
    const requested = new Date(status.requestedAt);
    return {
      kind: "requested",
      requestedOn: formatDate(requested),
      deleteOn: formatDate(new Date(requested.getTime() + ACCOUNT_DELETION_GRACE_DAYS * DAY_MS)),
    };
  }
  if (verdict === "blocked") {
    return {
      kind: "blocked",
      groups: status.products
        .filter((product) => product.state === "blocked")
        .map((product) => ({
          product: product.product,
          label: PRODUCT_LABELS[product.product],
          blockers: product.blockers,
        })),
      unreachable,
    };
  }
  if (verdict === "unavailable") return { kind: "check_failed", unreachable };
  return {
    kind: "eligible",
    phrase: ACCOUNT_DELETION_CONFIRMATION_PHRASE,
    consequences: [
      `We'll schedule your account for deletion. For ${ACCOUNT_DELETION_GRACE_DAYS} days you can cancel and keep everything.`,
      `After ${ACCOUNT_DELETION_GRACE_DAYS} days we permanently erase your name, email address, phone number, saved addresses and profile picture.`,
      "We also delete your password, any linked Google or Apple sign-in, your two-step verification and every device you're signed in on.",
      `You won't be able to sign in to ${signInNames(status.products)} with this account again.`,
      "We keep your orders, invoices and payments without your personal details, because the law and our accounting rules require us to.",
    ],
  };
}
