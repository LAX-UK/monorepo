import type { SubjectExportProduct } from "@auction/identity-contracts";
import { z } from "zod";

/**
 * The products the worker can be told to collect, as named in SUBJECT_EXPORT_PRODUCTS. LAX
 * Account belongs to Identity and is always collected, so it is not listed. Shop's API answers
 * for LAX Shop and lax.art, so there is no separate `art` value.
 */
export const SUBJECT_EXPORT_LISTED_PRODUCTS = ["bid", "shop"] as const satisfies readonly Exclude<
  SubjectExportProduct,
  "account"
>[];

export type SubjectExportListedProduct = (typeof SUBJECT_EXPORT_LISTED_PRODUCTS)[number];

/** Settings every copy needs, whichever products it covers. Set together or not at all. */
export const SUBJECT_EXPORT_SHARED_SETTINGS = [
  "IDENTITY_INTERNAL_BASE_URL",
  "SUBJECT_EXPORT_MACHINE_CLIENT_ID",
  "SUBJECT_EXPORT_MACHINE_CLIENT_SECRET",
  "IDENTITY_SUBJECT_EXPORT_CLIENT_ID",
  "IDENTITY_SUBJECT_EXPORT_CLIENT_SECRET",
  "SUBJECT_EXPORT_BUCKET",
  "SUBJECT_EXPORT_REGION",
  "SUBJECT_EXPORT_WRITE_ACCESS_KEY_ID",
  "SUBJECT_EXPORT_WRITE_SECRET_ACCESS_KEY",
] as const;

/**
 * Settings a listed product needs on top of the shared ones. Bid's address is
 * API_INTERNAL_BASE_URL, which always has a value.
 */
export const SUBJECT_EXPORT_PRODUCT_SETTINGS: Readonly<
  Record<SubjectExportListedProduct, readonly string[]>
> = {
  bid: [],
  shop: ["SHOP_API_INTERNAL_BASE_URL"],
};

/** Products every deployed environment runs, so a deployed list must name them. */
export const SUBJECT_EXPORT_ALWAYS_RUN: readonly SubjectExportListedProduct[] = ["bid"];

/** `SUBJECT_EXPORT_PRODUCTS` as a schema: a comma list of listed products, trimmed and without repeats. */
export const subjectExportProductsSchema = z.preprocess(
  (val) => {
    if (val === undefined || val === null || val === "") return undefined;
    if (typeof val !== "string") return val;
    return val
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  },
  z
    .array(z.enum(SUBJECT_EXPORT_LISTED_PRODUCTS))
    .min(1, "must name at least one product")
    .transform((list) => [...new Set(list)])
    .optional(),
);

type SettingsInput = Readonly<Record<string, unknown>> & {
  APP_ENV: "production" | "test" | "development";
  SUBJECT_EXPORT_PRODUCTS?: readonly SubjectExportListedProduct[] | undefined;
};

/**
 * The products a configured worker collects from besides LAX Account. A deployed worker must
 * name them; on a developer machine an unset list means every product, as before.
 */
export function listedSubjectExportProducts(
  e: Pick<SettingsInput, "SUBJECT_EXPORT_PRODUCTS">,
): readonly SubjectExportListedProduct[] {
  return e.SUBJECT_EXPORT_PRODUCTS ?? SUBJECT_EXPORT_LISTED_PRODUCTS;
}

/**
 * Why the "Download my data" settings cannot start the worker, if they cannot. With none of the
 * shared settings set the feature is off and nothing else is checked. Once it is on:
 *  - every shared setting is needed;
 *  - outside APP_ENV=development the product list is needed, so each environment states which
 *    products its copies cover;
 *  - each listed product's own settings are needed, and only a listed product's;
 *  - outside APP_ENV=development the list must name every product the environment runs: Bid
 *    always, and any product whose own settings are set. A copy that silently leaves out a
 *    product the person used would be an incomplete answer.
 */
export function subjectExportSettingIssues(e: SettingsInput): string[] {
  const shared = SUBJECT_EXPORT_SHARED_SETTINGS.filter((key) => Boolean(e[key]));
  if (shared.length === 0) return [];
  const issues: string[] = [];
  if (shared.length < SUBJECT_EXPORT_SHARED_SETTINGS.length) {
    issues.push(
      `Download my data needs all of ${SUBJECT_EXPORT_SHARED_SETTINGS.join(", ")} (SUBJECT_EXPORT_ENDPOINT is optional); set them together or not at all`,
    );
  }
  const deployed = e.APP_ENV !== "development";
  if (!e.SUBJECT_EXPORT_PRODUCTS && deployed) {
    issues.push(
      `SUBJECT_EXPORT_PRODUCTS is required when Download my data is set up outside APP_ENV=development: list the products this environment runs (${SUBJECT_EXPORT_LISTED_PRODUCTS.join(", ")}), so each copy covers exactly those`,
    );
  }
  const listed = listedSubjectExportProducts(e);
  for (const product of listed) {
    const missing = SUBJECT_EXPORT_PRODUCT_SETTINGS[product].filter((key) => !e[key]);
    if (missing.length > 0) {
      issues.push(
        `Download my data collects from ${product}, so it needs ${missing.join(", ")}; set it or take ${product} out of SUBJECT_EXPORT_PRODUCTS`,
      );
    }
  }
  if (deployed && e.SUBJECT_EXPORT_PRODUCTS) {
    for (const product of SUBJECT_EXPORT_LISTED_PRODUCTS) {
      if (listed.includes(product)) continue;
      const own = SUBJECT_EXPORT_PRODUCT_SETTINGS[product].filter((key) => Boolean(e[key]));
      if (SUBJECT_EXPORT_ALWAYS_RUN.includes(product)) {
        issues.push(
          `SUBJECT_EXPORT_PRODUCTS must list ${product} outside APP_ENV=development: every environment runs it`,
        );
      } else if (own.length > 0) {
        issues.push(
          `${own.join(", ")} is set, so this environment runs ${product}; list ${product} in SUBJECT_EXPORT_PRODUCTS so each copy includes it`,
        );
      }
    }
  }
  return issues;
}
