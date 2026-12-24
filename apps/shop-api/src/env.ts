import { DEV_ALERT_LINK_SECRET, isUsableAlertLinkSecret } from "@auction/alerts";
import { PRINT_CATALOGUE_MASTERS } from "@auction/artwork-register-contracts";
import { legalEntityFor } from "@auction/branding";
import { STAFF_STEP_UP_MAX_AGE_SECONDS } from "@auction/identity-contracts";
import { parseFinancialYearEnd } from "@auction/shop-domain";
import { allowsLiveStripeKeys, stripeTestModeKeyIssues } from "@auction/stripe-connect";
import { ZOHO_MIRROR_MODES } from "@auction/types";
import { z } from "zod";

type AppEnv = "production" | "test" | "development";

const APP_ENVS: readonly AppEnv[] = ["production", "test", "development"];

/**
 * APP_ENV as it was set, or undefined when it is unset. A value that is set but is not one of
 * production/test/development is refused rather than replaced, so a typo on a deployed host
 * cannot silently switch off the test-stack checks.
 */
function explicitAppEnv(source: NodeJS.ProcessEnv): AppEnv | undefined {
  const raw = source.APP_ENV;
  if (raw === undefined || raw === "") return undefined;
  if ((APP_ENVS as readonly string[]).includes(raw)) return raw as AppEnv;
  throw new Error(`APP_ENV must be one of ${APP_ENVS.join(", ")} (got "${raw}")`);
}

function resolveAppEnv(source: NodeJS.ProcessEnv): AppEnv {
  const explicit = explicitAppEnv(source);
  if (explicit) return explicit;
  return (source.NODE_ENV ?? "development") === "production" ? "production" : "development";
}

export const shopApiEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(3011),
  DATABASE_URL_SHOP: z.string().min(1),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  METRICS_TOKEN: z.string().optional(),
  SENTRY_DSN_SHOP_API: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().url().optional(),
  ),
  /** Where LAX Account lives; the "manage your alerts" link in alert emails goes there. */
  LAX_ACCOUNT_PUBLIC_ORIGIN: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().url().optional(),
  ),
  SHOP_API_PUBLIC_BASE_URL: z.string().url().default("http://localhost:3011"),
  SHOP_STOREFRONT_URL: z.string().url().default("http://localhost:3020"),
  LAX_ART_PUBLIC_URL: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().url().optional(),
  ),
  /**
   * Legal entity that owns Shop and lax.art records in the cross-product portfolio (LAX Shop
   * and lax.art are both London Art Exchange Ltd). Override it only if the company changes.
   */
  LAX_ART_LEGAL_NAME: z.string().min(1).default(legalEntityFor("art").name),
  OIDC_ISSUER_URL: z.string().url().default("http://localhost:3001"),
  OIDC_INTERNAL_BASE_URL: z.string().url().optional(),
  SHOP_API_BFF_TOKEN: z.string().min(32).optional(),
  /**
   * The Identity machine client. Identity calls `/internal/identity/...` with it (account
   * deletion asks what the person has in flight). With either unset those routes answer 503.
   */
  IDENTITY_MACHINE_CLIENT_ID: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(1).optional(),
  ),
  IDENTITY_MACHINE_CLIENT_SECRET: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(32).optional(),
  ),
  /**
   * Moving originals between lax.art and LAX Bid: LAX Bid's API address and the credential pair
   * both products hold. Without them the move answers that it is not set up; nothing else changes.
   */
  BID_API_INTERNAL_URL: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().url().optional(),
  ),
  /**
   * Who masters the print catalogue fields of LAX Shop's prints listings (design
   * zoho-catalogue-master 4.3 step 3, the freeze). `lax` (default): Shop Admin edits them as
   * today. `zoho`: Shop Admin refuses edits to them with 409 managed_in_zoho; only the worker's
   * Zoho print catalogue apply changes them. Set back to `lax` by the revert.
   */
  PRINT_CATALOGUE_MASTER: z.enum(PRINT_CATALOGUE_MASTERS).default("lax"),
  INVENTORY_MACHINE_CLIENT_ID: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(1).optional(),
  ),
  INVENTORY_MACHINE_CLIENT_SECRET: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(32).optional(),
  ),
  /**
   * Credentials for the "download my data" routes only (scope `subject_export`), separate from the
   * pair above so a leaked eligibility credential cannot read personal data. With either unset
   * those routes answer 503.
   */
  IDENTITY_SUBJECT_EXPORT_CLIENT_ID: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(1).optional(),
  ),
  IDENTITY_SUBJECT_EXPORT_CLIENT_SECRET: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(32).optional(),
  ),
  /** Shares enquiry rate-limit counters across instances; without it each instance counts alone. */
  REDIS_URL: z.preprocess((val) => (val === "" ? undefined : val), z.string().url().optional()),
  STRIPE_SECRET_KEY: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(1).optional(),
  ),
  STRIPE_WEBHOOK_SECRET: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(1).optional(),
  ),
  STRIPE_PUBLISHABLE_KEY: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(1).optional(),
  ),
  /** Connect endpoint secret (events from connected accounts, e.g. `account.updated`). */
  STRIPE_SHOP_CONNECT_WEBHOOK_SECRET: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(1).optional(),
  ),
  /**
   * Stripe platform that `STRIPE_SECRET_KEY` belongs to (D38). Keying rows by platform stops
   * connected accounts from one platform being reused on another.
   */
  STRIPE_SHOP_CONNECT_PLATFORM_KEY: z.enum(["lax_art", "bid_sandbox"]).default("bid_sandbox"),
  SHOP_CONNECT_TRANSFERS_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SHOP_SCHEDULER_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  SHOP_SCHEDULER_INTERVAL_MS: z.coerce.number().int().min(5_000).default(60_000),
  /**
   * LAX Shop and lax.art email alerts. `off` sends no digest; `dry_run` records matches and logs
   * each digest without sending; `on` sends the 08:00 London digest. Confirmation emails and back
   * in stock notices are not held back by this switch.
   */
  ALERTS_SEND_MODE: z.enum(["off", "dry_run", "on"]).default("off"),
  /**
   * The worker's Zoho mirror modes, read here only to word LAX Admin's "Mirrored to Zoho" badge
   * (an order reads "Zoho mirroring is off" when the fulfilment mirror is off). Set them to the
   * worker's values. Unset, the badge says only what the delivery ledger shows. An artwork's LAX
   * listing deliveries read `ZOHO_ARTWORK_LISTING_MODE`, its Status writeback's the writeback mode.
   */
  ZOHO_FULFILMENT_MIRROR_MODE: z.enum(ZOHO_MIRROR_MODES).optional(),
  ZOHO_ARTWORK_WRITEBACK_MODE: z.enum(ZOHO_MIRROR_MODES).optional(),
  ZOHO_ARTWORK_LISTING_MODE: z.enum(ZOHO_MIRROR_MODES).optional(),
  /**
   * Turns on the Shop and lax.art alert retention prune. Off (the default) it runs as a dry run:
   * it logs what it would remove and deletes nothing. Read like the worker's flags: `1`, `true`,
   * `yes` and `on` turn it on; anything else leaves it off.
   */
  ALERT_RETENTION_PURGE_ENABLED: z.preprocess(
    (value) =>
      typeof value === "boolean"
        ? value
        : typeof value === "string" &&
          ["1", "true", "yes", "on"].includes(value.trim().toLowerCase()),
    z.boolean(),
  ),
  /** Signs the confirm and stop links in alert emails. Not shared with LAX Bid. */
  ALERT_LINK_SECRET: z.string().min(16).default(DEV_ALERT_LINK_SECRET),
  ALERT_LINK_KEY_ID: z.string().min(1).max(32).default("k1"),
  ALERT_LINK_PREVIOUS_SECRET: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(16).optional(),
  ),
  ALERT_LINK_PREVIOUS_KEY_ID: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(1).max(32).optional(),
  ),
  /**
   * The last day of London Art Exchange Ltd's financial year, as "MM-DD". The kept invoice name
   * and address of an erased guest are purged six years after the end of the financial year the
   * invoice falls in. Defaults to 30 September, the company's accounting reference date.
   */
  SHOP_FINANCIAL_YEAR_END: z
    .string()
    .default("09-30")
    .transform((value, ctx) => {
      const parsed = parseFinancialYearEnd(value);
      if (!parsed) {
        ctx.addIssue({
          code: "custom",
          message: "SHOP_FINANCIAL_YEAR_END must be MM-DD, e.g. 09-30",
        });
        return z.NEVER;
      }
      return parsed;
    }),
  SHOP_ENQUIRY_NOTIFICATION_EMAIL: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().email().optional(),
  ),
  SHOP_OPS_ALERT_EMAIL: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().email().optional(),
  ),
  /**
   * London Art Exchange Ltd's VAT registration number, printed on Shop invoices. Until it is set
   * the document is titled "Invoice", not "VAT invoice", because a VAT invoice must carry one.
   */
  SHOP_VAT_REGISTRATION_NUMBER: z.preprocess(
    (val) => (typeof val === "string" && val.trim() === "" ? undefined : val),
    z.string().trim().min(4).max(20).optional(),
  ),
  /**
   * In production, refuse to start without the Stripe secret key and webhook secret. Set false
   * while the storefronts are private: shop-api then starts without them, as long as every
   * Stripe-dependent flag (STRIPE_DEPENDENT_FLAGS) is off, and checkout, refunds and Connect
   * payouts stay unavailable (checkout answers 503) until they are configured.
   */
  SHOP_REQUIRE_STRIPE: z
    .enum(["true", "false"])
    .default("true")
    .transform((value) => value === "true"),
  SHOP_FAKE_CHECKOUT_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  DOMAIN_EVENT_PUBLISH_VALIDATE: z.enum(["off", "observe", "enforce"]).default("observe"),
  /**
   * Requests one client address may make a minute. Unset keeps the default of 120. LAX Admin makes
   * every call from one address, so a browser check that walks every staff page raises it.
   */
  SHOP_API_RATE_LIMIT_PER_MINUTE: z.preprocess(
    (val) => (val === "" || val === undefined ? undefined : Number(val)),
    z.number().int().min(1).max(100_000).optional(),
  ),
  SHOP_ADMIN_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SHOP_PORTAL_OWNERSHIP_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SHOP_PAYOUTS_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SHOP_THIRD_PARTY_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SHOP_ORIGINALS_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /**
   * Gallery print sales (design: docs/design/zoho-catalogue-master.md, 2.3): staff record a print
   * sold in the gallery from LAX Admin's "Record a sale made outside the shop" dialog. Off until
   * the owners switch it on; the dialog then offers "Sold by LAX in the gallery".
   */
  SHOP_GALLERY_SALES_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /**
   * Whether London Art Exchange Ltd issues digital certificates of authenticity in LAX Account, on
   * the artist's written authority. Off until the legal position is confirmed: with it off, such
   * certificates wait on the "to send" list instead of being issued.
   */
  SHOP_LAX_CERTIFICATES_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /**
   * Charging delivery outside the UK at a region's fixed rate. Off until the accountant confirms
   * how VAT applies to exports (zero-rating): with it off, a fixed-rate region is asked for as a
   * delivery quote like any other, and nothing outside the UK is paid for at checkout. Delivery
   * quote requests, which charge nothing, are always on. Leave it off in production.
   */
  SHOP_EXPORT_PAYMENT_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /** Working days a guest's quote request holds the print, within 1 to 3 (a signed-in buyer's is 3). */
  SHOP_GUEST_QUOTE_HOLD_WORKING_DAYS: z
    .string()
    .default("1")
    .refine((value) => /^[1-3]$/.test(value), {
      message: "SHOP_GUEST_QUOTE_HOLD_WORKING_DAYS must be 1, 2 or 3",
    })
    .transform((value) => Number(value)),
  SHOP_MERCHANDISE_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /**
   * Framing on editions: the options an edition offers appear on its page and in the basket. Off
   * until orders price framing; with it off, no edition shows framing and no basket takes it.
   */
  SHOP_FRAMING_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /**
   * GAP-49 express checkout: Apple Pay, Google Pay and Link through Stripe's Express Checkout
   * Element on Checkout Sessions in Elements mode. Off by default; with it off the express routes
   * refuse and no express order is made. Mirrors the Shop's own SHOP_EXPRESS_CHECKOUT.
   */
  SHOP_EXPRESS_CHECKOUT: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /**
   * Copies of one edition a single order may hold, shown to shoppers as "Limit N per order".
   * "none" leaves only the stock as the limit.
   */
  SHOP_EDITION_ORDER_LIMIT: z
    .string()
    .default("2")
    .refine((value) => value === "none" || /^[1-9]\d?$/.test(value), {
      message: 'SHOP_EDITION_ORDER_LIMIT must be "none" or a whole number from 1 to 24',
    })
    .transform((value) => (value === "none" ? null : Math.min(Number(value), 24))),
  SHOP_EDITORIAL_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /** lax.art endpoint that drops cached editorial reads, e.g. https://lax.art/api/revalidate. */
  ART_REVALIDATE_URL: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().url().optional(),
  ),
  /** Shared with lax.art, which authenticates `ART_REVALIDATE_URL` calls by this value. */
  ART_REVALIDATE_SECRET: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(32).optional(),
  ),
  /** lax.shop endpoint that drops cached catalogue reads, e.g. https://shop.lax.example/api/revalidate. */
  SHOP_REVALIDATE_URL: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().url().optional(),
  ),
  /** Shared with lax.shop, which authenticates `SHOP_REVALIDATE_URL` calls by this value. */
  SHOP_REVALIDATE_SECRET: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(32).optional(),
  ),
  /** HMAC secret for draft preview tokens (defaults to SHOP_API_BFF_TOKEN in non-production). */
  SHOP_EDITORIAL_PREVIEW_SECRET: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().min(32).optional(),
  ),
  SHOP_VAT_STANDARD_RATE_BP: z.preprocess(
    (val) => (val === "" || val === undefined ? undefined : Number(val)),
    z.number().int().min(0).max(10_000).optional(),
  ),
  SHOP_CANCELLATION_DAYS_AFTER_POSSESSION: z.preprocess(
    (val) => (val === "" || val === undefined ? undefined : Number(val)),
    z.number().int().min(0).max(365).optional(),
  ),
  SHOP_PERSONALISED_GOODS_CANCELLATION_EXEMPT: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  /** Max seconds since OIDC `auth_time` for finance admin mutations (D31). */
  SHOP_ADMIN_FINANCE_MAX_AUTH_AGE_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(86_400)
    .default(STAFF_STEP_UP_MAX_AGE_SECONDS),
  SHOP_OPS_FINANCE_CLI_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  SHOP_OPS_DUAL_CONTROL_PENCE: z.coerce.number().int().min(0).default(500_000),
  S3_BUCKET: z.preprocess((val) => (val === "" ? undefined : val), z.string().optional()),
  S3_REGION: z.preprocess((val) => (val === "" ? undefined : val), z.string().optional()),
  S3_ENDPOINT: z.preprocess((val) => (val === "" ? undefined : val), z.string().url().optional()),
  S3_ACCESS_KEY_ID: z.preprocess((val) => (val === "" ? undefined : val), z.string().optional()),
  S3_SECRET_ACCESS_KEY: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().optional(),
  ),
  /** Public CDN base for shop media keys (no trailing slash). */
  SHOP_MEDIA_PUBLIC_BASE_URL: z.preprocess(
    (val) => (val === "" ? undefined : val),
    z.string().url().optional(),
  ),
});

export type ShopApiEnv = z.infer<typeof shopApiEnvSchema>;

const REQUIRED_STRIPE_KEYS = ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"] as const;

/**
 * Shop features that call Stripe themselves: payouts (Connect onboarding and webhooks), automatic
 * Connect transfers, and original sales (Stripe invoices). Checkout has no flag of its own; it is
 * governed by SHOP_REQUIRE_STRIPE, which production sets once the storefronts are public.
 */
export const STRIPE_DEPENDENT_FLAGS = [
  "SHOP_PAYOUTS_ENABLED",
  "SHOP_CONNECT_TRANSFERS_ENABLED",
  "SHOP_ORIGINALS_ENABLED",
  "SHOP_EXPRESS_CHECKOUT",
] as const;

/**
 * Production Stripe requirement. Stripe may be missing only when it is not required and every
 * Stripe-dependent feature is off; shop-api then starts with checkout, refunds and payouts disabled.
 */
function assertStripeConfigured(env: ShopApiEnv): void {
  const missing = REQUIRED_STRIPE_KEYS.filter((key) => !env[key]);
  if (missing.length === 0) return;
  const unset = missing.join(" and ");
  if (env.SHOP_REQUIRE_STRIPE) {
    throw new Error(`${unset} required in production (SHOP_REQUIRE_STRIPE=true)`);
  }
  const enabled = STRIPE_DEPENDENT_FLAGS.filter((flag) => env[flag]);
  if (enabled.length > 0) {
    throw new Error(`${enabled.join(", ")} need Stripe: set ${unset}, or turn them off`);
  }
  console.warn(
    `Stripe is not configured (${missing.join(", ")} unset): checkout, refunds and Connect payouts are disabled until it is.`,
  );
}

/**
 * Only production may reach live Stripe. Unless APP_ENV is explicitly production, every key must
 * be a test-mode key and Connect must use the sandbox platform, never the live lax.art one (the
 * same rule as the Bid API and the worker). This reads APP_ENV as it was set, not the value
 * derived from NODE_ENV: a deployed test host with APP_ENV unset runs NODE_ENV=production too, so
 * an unset APP_ENV fails closed here.
 */
function assertStripeIsSandboxOutsideProduction(env: ShopApiEnv, appEnv: AppEnv | undefined): void {
  const issues = stripeTestModeKeyIssues(appEnv, [
    { name: "STRIPE_SECRET_KEY", kind: "secret", value: env.STRIPE_SECRET_KEY },
    { name: "STRIPE_PUBLISHABLE_KEY", kind: "publishable", value: env.STRIPE_PUBLISHABLE_KEY },
  ]);
  if (!allowsLiveStripeKeys(appEnv) && env.STRIPE_SHOP_CONNECT_PLATFORM_KEY !== "bid_sandbox") {
    issues.push({
      name: "STRIPE_SHOP_CONNECT_PLATFORM_KEY",
      message: "STRIPE_SHOP_CONNECT_PLATFORM_KEY must be bid_sandbox unless APP_ENV=production",
    });
  }
  if (issues.length > 0) throw new Error(issues.map((issue) => issue.message).join("; "));
}

export function loadShopApiEnv(source: NodeJS.ProcessEnv = process.env): ShopApiEnv {
  const normalized: NodeJS.ProcessEnv = { ...source };
  if (
    !normalized.DATABASE_URL_SHOP?.trim() &&
    normalized.DATABASE_URL?.trim() &&
    (normalized.NODE_ENV ?? "development") !== "production"
  ) {
    normalized.DATABASE_URL_SHOP = normalized.DATABASE_URL;
  }
  const parsed = shopApiEnvSchema.safeParse(normalized);
  if (!parsed.success) {
    console.error(parsed.error.flatten());
    throw new Error("Invalid Shop API environment variables");
  }
  if (Boolean(parsed.data.ART_REVALIDATE_URL) !== Boolean(parsed.data.ART_REVALIDATE_SECRET)) {
    throw new Error("ART_REVALIDATE_URL and ART_REVALIDATE_SECRET must be set together");
  }
  if (Boolean(parsed.data.SHOP_REVALIDATE_URL) !== Boolean(parsed.data.SHOP_REVALIDATE_SECRET)) {
    throw new Error("SHOP_REVALIDATE_URL and SHOP_REVALIDATE_SECRET must be set together");
  }
  assertStripeIsSandboxOutsideProduction(parsed.data, explicitAppEnv(normalized));
  if (parsed.data.NODE_ENV === "production") {
    if (!parsed.data.SHOP_API_BFF_TOKEN) {
      throw new Error("SHOP_API_BFF_TOKEN is required in production");
    }
    assertStripeConfigured(parsed.data);
    if (
      parsed.data.ALERTS_SEND_MODE !== "off" &&
      !isUsableAlertLinkSecret(parsed.data.ALERT_LINK_SECRET)
    ) {
      throw new Error("ALERT_LINK_SECRET (min 32 characters) is required when alerts are on");
    }
    if (parsed.data.SHOP_FAKE_CHECKOUT_ENABLED) {
      throw new Error("SHOP_FAKE_CHECKOUT_ENABLED must not be enabled in production");
    }
    if (parsed.data.SHOP_EDITORIAL_ENABLED && !parsed.data.SHOP_EDITORIAL_PREVIEW_SECRET) {
      throw new Error(
        "SHOP_EDITORIAL_PREVIEW_SECRET is required in production when SHOP_EDITORIAL_ENABLED=true",
      );
    }
    if (
      resolveAppEnv(normalized) === "production" &&
      parsed.data.SHOP_PAYOUTS_ENABLED &&
      parsed.data.STRIPE_SHOP_CONNECT_PLATFORM_KEY !== "lax_art"
    ) {
      throw new Error(
        "SHOP_PAYOUTS_ENABLED when APP_ENV=production requires STRIPE_SHOP_CONNECT_PLATFORM_KEY=lax_art",
      );
    }
  }
  return parsed.data;
}
