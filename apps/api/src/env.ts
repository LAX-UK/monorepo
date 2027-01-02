import { assertNoArtOrganisationOutsideProduction } from "@auction/accounting-zoho-books";
import { DEV_ALERT_LINK_SECRET, isUsableAlertLinkSecret } from "@auction/alerts";
import { legalEntityFor } from "@auction/branding";
import { resolveStrictBidEligibilityRollout } from "@auction/domain";
import {
  DEFAULT_CLOUDFLARE_PROXY_CIDRS,
  DEFAULT_TRUSTED_PROXY_CIDRS,
  normalizeServerClientIpToken,
  parseCidrList,
} from "@auction/http-headers/client-ip";
import { STAFF_STEP_UP_MAX_AGE_SECONDS, parseAuthDekKey } from "@auction/identity-contracts";
import { stripeTestModeKeyIssues } from "@auction/stripe-connect";
import { parseOptionalBooleanFlag } from "@auction/validators";
import { z } from "zod";

/** Docker Compose uses `VAR=` for unset substitutions, which is `""`, not missing. */
function emptyToUndefined(val: unknown): unknown {
  if (val === "" || val === null) return undefined;
  return val;
}

/** An address staff open from the screens: https, or http on this machine while developing. */
function httpsUrl() {
  return z
    .string()
    .url()
    .refine(
      (url) =>
        url.startsWith("https://") || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(url),
      "must be an https address (http only for localhost)",
    );
}

function trimEmptyToUndefined(val: unknown): unknown {
  if (val === "" || val === null) return undefined;
  if (typeof val === "string") {
    let t = val.trim();
    if (t.length >= 2) {
      const first = t[0];
      const last = t[t.length - 1];
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
        t = t.slice(1, -1).trim();
      }
    }
    return t === "" ? undefined : t;
  }
  return val;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    /** Deployment environment for financial / ops validation. Decoupled from NODE_ENV so that the
     * test stack can run with NODE_ENV=production (Node.js optimisations) but sk_test_ keys. */
    APP_ENV: z.enum(["production", "test", "development"]).default("development"),
    PORT: z.coerce.number().default(3001),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().default("redis://127.0.0.1:6379"),
    /** API-owned HMAC secret for email-change and onsite-event pass tokens. */
    CHECK_IN_TOKEN_SECRET: z.string().min(16),
    API_PUBLIC_URL: z.string().url().default("http://localhost:3001"),
    OIDC_ISSUER_URL: z.string().url(),
    OIDC_INTERNAL_BASE_URL: z.string().url().optional(),
    /**
     * How recent a staff sign-in must be, in seconds, for a dangerous Bid admin action (refund,
     * payout, role change, erasure, KYC decision). The default is the shared staff window.
     */
    STAFF_STEP_UP_MAX_AGE_SECONDS: z.coerce
      .number()
      .int()
      .min(60)
      .max(3600)
      .default(STAFF_STEP_UP_MAX_AGE_SECONDS),
    /**
     * Where saved addresses come from. `identity` serves the LAX-wide address book (with the old
     * Bid table as a read fallback for addresses not yet copied); `legacy` is the rollback to the
     * Bid table alone. Switch to `identity` only after the backfill has run.
     */
    ADDRESS_BOOK_SOURCE: z.enum(["identity", "legacy"]).default("identity"),
    IDENTITY_MACHINE_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    IDENTITY_MACHINE_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /** Separate credentials for the subject-export routes, so the eligibility credential cannot read personal data. */
    IDENTITY_SUBJECT_EXPORT_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    IDENTITY_SUBJECT_EXPORT_CLIENT_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32).optional(),
    ),
    /**
     * Moving originals between lax.art and LAX Bid: LAX Shop's API address and the credential pair
     * both products hold. Without them the move answers that it is not set up; nothing else changes.
     */
    SHOP_API_INTERNAL_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    INVENTORY_MACHINE_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    INVENTORY_MACHINE_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /**
     * The staff-assisted email change's credential for Identity (scope `staff_email_change`),
     * separate from the lifecycle credential so neither can do the other's work. Without it the
     * change answers 502.
     */
    IDENTITY_STAFF_EMAIL_CHANGE_CLIENT_ID: z.preprocess(
      emptyToUndefined,
      z.string().min(1).optional(),
    ),
    IDENTITY_STAFF_EMAIL_CHANGE_CLIENT_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32).optional(),
    ),
    /**
     * The Data requests screen's credential for Identity (scope `data_requests.staff`), separate
     * from the lifecycle credential so neither can do the other's work. Without it the screen's
     * routes answer 503.
     */
    IDENTITY_DATA_REQUESTS_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    IDENTITY_DATA_REQUESTS_CLIENT_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32).optional(),
    ),
    WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
    /** Where LAX Account lives; the "manage your alerts" link in alert emails goes there. */
    LAX_ACCOUNT_PUBLIC_ORIGIN: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /** Where LAX Admin lives; links from the artwork register's messages to an artwork's record open there. */
    LAX_ADMIN_PUBLIC_ORIGIN: z.preprocess(emptyToUndefined, httpsUrl().optional()),
    /** The Zoho CRM record page, with `{module}` and `{recordId}` in it, for "Open in Zoho" links. */
    ZOHO_CRM_RECORD_URL_TEMPLATE: z.preprocess(
      emptyToUndefined,
      httpsUrl()
        .refine((url) => url.includes("{recordId}"), "must contain {recordId}")
        .optional(),
    ),
    /**
     * Legal entity that owns Bid records in the cross-product portfolio. Defaults to Bid's
     * operator from `legalEntityFor("bid")`; override it only if the company changes.
     */
    LAX_BID_LEGAL_NAME: z.string().min(1).default(legalEntityFor("bid").name),
    /** Comma-separated browser origins allowed for CORS (e.g. main web + event microsite). */
    WEB_ORIGINS: z.preprocess((val) => {
      let source = val;
      if (source === undefined || source === "" || source == null) {
        source = process.env.CORS_ALLOWED_ORIGINS;
      }
      if (source === undefined || source === "" || source == null) return undefined;
      if (typeof source !== "string") return undefined;
      const parts = source
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      return parts.length > 0 ? parts : undefined;
    }, z.array(z.string().url()).optional()),
    /** Extra origins allowed for verify-origin (SSR may send a different host than WEB_ORIGIN). */
    SSR_TRUSTED_ORIGINS: z.preprocess((val) => {
      if (val === undefined || val === "" || val == null) return undefined;
      if (typeof val !== "string") return undefined;
      const parts = val
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      return parts.length > 0 ? parts : undefined;
    }, z.array(z.string().url()).optional()),
    JWT_AUDIENCE: z.preprocess(emptyToUndefined, z.string().min(1).default("lax-bid-api")),
    /**
     * Temporary migration escape hatch. Remove after legacy-token traffic is
     * zero for 30 consecutive days; every acceptance emits telemetry.
     */
    ALLOW_LEGACY_LAX_API_AUDIENCE: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    /** Cloudflare Turnstile secret; when set, register + forgot-password require `turnstileToken`. */
    TURNSTILE_SECRET_KEY: z.preprocess(trimEmptyToUndefined, z.string().min(1).optional()),
    DATABASE_URL_API: z.preprocess(emptyToUndefined, z.string().optional()),
    /** ATG White Label sync: the API only enqueues `atg-sync` jobs; the worker calls ATG. */
    ATG_SYNC_ENABLED: z.preprocess(parseOptionalBooleanFlag, z.boolean().default(false)),
    /** The web app's sign-in-first switch, so emails say how to sign in only where it works. */
    ATG_SSO_LINKS_ENABLED: z.preprocess(parseOptionalBooleanFlag, z.boolean().default(false)),
    /**
     * The day LAX Auctions recording starts (an ISO date-time), the same value in the API and the
     * worker. Empty means not started: sign-ins and joined events are not recorded.
     */
    LAX_AUCTIONS_RECORDING_FROM: z.preprocess(
      emptyToUndefined,
      z.string().datetime({ offset: true }).optional(),
    ),
    /**
     * Charge an accepted courier quote in the same payment as the invoice it belongs to. Stays off
     * until operations confirm a quote may be charged before the lot is released and the
     * accountant confirms how VAT applies to delivery; until then delivery is paid separately.
     */
    DELIVERY_IN_PAYMENT_ENABLED: z.preprocess(parseOptionalBooleanFlag, z.boolean().default(false)),
    /**
     * Self-serve collection booking. Stays off until operations confirm the saleroom's hours and
     * capacity; until then buyers get the address, the hours and an email address to book by.
     */
    COLLECTION_SELF_SERVE_ENABLED: z.preprocess(
      parseOptionalBooleanFlag,
      z.boolean().default(false),
    ),
    /** Collections the saleroom can take per hour; self-serve needs a positive number. */
    COLLECTION_SLOT_CAPACITY_PER_HOUR: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).max(100).optional(),
    ),
    /** The saleroom's collection hours as published, for example "Monday to Friday, 10:00 to 17:00". */
    COLLECTION_HOURS: z.preprocess(trimEmptyToUndefined, z.string().max(200).optional()),
    /** Where buyers email to book a collection; defaults to the site contact address. */
    COLLECTION_BOOKING_EMAIL: z.preprocess(emptyToUndefined, z.string().email().optional()),
    /** White Label origin linked from the admin ATG tab and the public ATG sale pages. */
    ATG_WHITE_LABEL_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    VERIFY_ORIGIN: z.preprocess((val) => {
      if (val === undefined || val === "") return false;
      return val === "true" || val === true;
    }, z.boolean()),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
    SENTRY_DSN_API: z.preprocess(emptyToUndefined, z.string().url().optional()),
    EMAIL_PROVIDER: z.enum(["console", "postmark"]).default("console"),
    EMAIL_FROM: z.string().default("LAX <no-reply@mail.lax.bid>"),
    EMAIL_REPLY_TO: z.preprocess(emptyToUndefined, z.string().optional()),
    POSTMARK_SERVER_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
    POSTMARK_TRANSACTIONAL_STREAM: z.string().default("outbound"),
    POSTMARK_BROADCAST_STREAM: z.string().default("broadcast"),
    POSTMARK_WEBHOOK_BASIC_AUTH: z.preprocess(emptyToUndefined, z.string().optional()),
    /**
     * Shared secret the Zoho workflow sends in `X-LAX-Webhook-Secret` with each artwork notice.
     * Unset, the notice route answers 503 and nothing is stored.
     */
    ZOHO_ARTWORK_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /**
     * Whether an artwork notice must carry `modifiedTime`. `accept_missing` (the default, for the
     * transition) stores a notice without it under the per-minute key and logs a warning;
     * `required` answers 400. Set `required` once the live workflow sends it, then remove this.
     */
    ZOHO_ARTWORK_NOTICE_MODIFIED_TIME: z.preprocess(
      emptyToUndefined,
      z.enum(["accept_missing", "required"]).default("accept_missing"),
    ),
    /**
     * Requests a minute per client address on each Zoho notice route. A mass update in Zoho sends
     * one notice per record from a few Zoho addresses, and Zoho does not retry a 429.
     */
    ZOHO_NOTICE_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(60).max(100_000).default(600),
    /** Shared secret of the Zoho workflow that posts quality check notices; unset, the route answers 503. */
    ZOHO_QC_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /**
     * Shared secret of the Zoho workflow that posts print run notices (`LAX print notice`,
     * `POST /webhooks/zoho/print-products`). Its own secret, not the artworks one; unset, the route
     * answers 503 and nothing is stored.
     */
    ZOHO_PRINT_PRODUCTS_WEBHOOK_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32).optional(),
    ),
    /**
     * Zoho Books organisation settings (the worker's JSON). Read here only to link an issued
     * document to Books on Finance › Accounting; unset, the page shows Books numbers without links.
     */
    ZOHO_BOOKS_ORG_CONFIG: z.preprocess(emptyToUndefined, z.string().optional()),
    /**
     * The secret token set on the Zoho Books workflow webhook: the key its
     * `X-Zoho-Webhook-Signature` is an HMAC with. Unset, the Books notice route refuses every
     * notice (503) and stores nothing. Test organisation only while Books is in rehearsal.
     */
    ZOHO_BOOKS_NOTICE_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /**
     * Zoho Books sign-in (the connect flow on Finance › Accounting). All four must be set for
     * staff to connect an organisation; unset, the page says Books sign-in is not set up. The
     * client secret and the token key are never logged or returned.
     */
    ZOHO_BOOKS_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_BOOKS_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_BOOKS_TOKEN_DEK_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    /**
     * Seals the sending account numbers of bank payments (Finance › Bank refunds), the same
     * AES-256-GCM envelope as the token keys: 64 hex chars or base64 of 32 bytes, its own key.
     * Unset, recording or reading a sending account is refused (503) and nothing is stored in plain.
     */
    BANK_SOURCE_DEK_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    /** The web page Zoho sends the person back to, registered with the Zoho client (https, EU accounts). */
    ZOHO_BOOKS_REDIRECT_URI: z.preprocess(emptyToUndefined, z.string().url().optional()),
    ZOHO_BOOKS_API_BASE_URL: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_BOOKS_ACCOUNTS_BASE_URL: z.preprocess(emptyToUndefined, z.string().optional()),
    EMAIL_UNSUBSCRIBE_SECRET: z.string().min(16).default("dev-email-unsubscribe-secret"),
    /** Signs the confirm and stop links in alert emails. Separate from the account unsubscribe secret. */
    ALERT_LINK_SECRET: z.string().min(16).default(DEV_ALERT_LINK_SECRET),
    ALERT_LINK_KEY_ID: z.string().min(1).max(32).default("k1"),
    /** The key being retired during a rotation: still accepted for links already sent. */
    ALERT_LINK_PREVIOUS_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
    ALERT_LINK_PREVIOUS_KEY_ID: z.preprocess(
      emptyToUndefined,
      z.string().min(1).max(32).optional(),
    ),
    /** Until when links and routes of the first sale-alerts list still work (about 90 days). */
    ALERT_LEGACY_LINKS_UNTIL: z.coerce.date().default(new Date("2027-02-15T00:00:00Z")),
    WEBHOOK_EVENTS_ENQUEUE: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    /** Web Push (optional). When all three are set, server push is enabled. */
    VAPID_PUBLIC_KEY: z.string().optional(),
    VAPID_PRIVATE_KEY: z.string().optional(),
    VAPID_SUBJECT: z.string().optional(),
    ENABLE_WHATSAPP_CHANNEL: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    /** Directory under process.cwd() for local object storage. */
    STORAGE_LOCAL_ROOT: z.string().default("uploads"),
    S3_BUCKET: z.string().optional(),
    S3_REGION: z.string().optional(),
    S3_ENDPOINT: z.preprocess(emptyToUndefined, z.string().url().optional()),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    /** Public URL prefix for objects (e.g. https://cdn.example.com or R2 public bucket URL). */
    S3_PUBLIC_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /** public keeps CDN/object URLs; signed returns short-lived presigned GET URLs for owned keys. */
    STORAGE_READ_MODE: z.enum(["public", "signed"]).default("public"),
    SIGNED_GET_TTL_SEC: z.coerce.number().int().min(60).max(86_400).default(900),
    /** Short TTL for sensitive Source-of-Funds document downloads (staff, aml.review only). */
    SOF_DOWNLOAD_TTL_SEC: z.coerce.number().int().min(30).max(600).default(120),
    /** Row-count threshold: exports at or below this use sync HTTP stream; above enqueue async job. */
    EXPORT_SYNC_MAX_ROWS: z.coerce.number().int().min(100).max(50_000).default(5000),
    /** Pending/processing exports older than this are not deduped and are marked failed by purge job. */
    EXPORT_STALE_PROCESSING_MS: z.coerce
      .number()
      .int()
      .min(60_000)
      .max(86_400_000)
      .default(1_800_000),
    /** Xero OAuth app (optional). When set with secret + redirect, admins can connect Xero. */
    XERO_CLIENT_ID: z.string().optional(),
    XERO_CLIENT_SECRET: z.string().optional(),
    /** 32-byte key (64 hex chars or base64) that seals Xero OAuth tokens at rest. Required to connect Xero. */
    XERO_TOKEN_DEK_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Must match the web app callback route registered in the Xero developer portal (e.g. https://lax.bid/admin/integrations/xero/callback). */
    XERO_REDIRECT_URI: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /** Webhook signing key from Xero (optional until webhooks are configured). */
    XERO_WEBHOOK_KEY: z.string().optional(),
    /** When `inbox`, Xero invoice webhooks persist to `webhook_event` and enqueue worker processing. */
    XERO_WEBHOOK_INBOX_MODE: z.enum(["legacy", "inbox"]).default("legacy"),
    /** Chart of accounts revenue code for invoice line items (org-specific). */
    XERO_DEFAULT_REVENUE_ACCOUNT_CODE: z.string().min(1).default("200"),
    /** Xero tax type for line items (e.g. OUTPUT2, NONE). Org-specific. */
    XERO_DEFAULT_TAX_TYPE: z.string().min(1).default("NONE"),
    /** Days after invoice date for due date. */
    /**
     * When true, a Xero invoice failure blocks buyer checkout (503). When false (default),
     * checkout proceeds and the invoice is created later by the `retry-xero-invoice-creation`
     * cron — the payment is the source of truth, the ledger is eventually consistent.
     */
    XERO_INVOICE_BLOCKING: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    /** use one Xero Contact per buyer `legal_entity` (stored on `legal_entity.xero_contact_id`)
     * instead of creating contacts from winner email only.
     */
    XERO_USE_LEGAL_ENTITY_CONTACT: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    /** chart account for supplier bill line items (ACCPAY) created from paid payouts. */
    XERO_PAYOUT_BILL_ACCOUNT_CODE: z.string().min(1).default("400"),
    /** After OAuth, redirect browser here (web app), e.g. https://app.example.com/admin/integrations/xero */
    XERO_POST_CONNECT_WEB_REDIRECT: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /** Optional dev override: JSON POST webhook when EMAIL_PROVIDER is not postmark. */
    INVITE_EMAIL_WEBHOOK_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /** From header for synchronous API mail (onsite passes, membership invites). Defaults to EMAIL_FROM. */
    INVITE_EMAIL_FROM: z.preprocess(emptyToUndefined, z.string().min(3).optional()),
    /** Stripe secret key (sk_test_… / sk_live_…). Optional until KYC enabled. */
    STRIPE_SECRET_KEY: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    /** Stripe publishable key (pk_test_… / pk_live_…). Public for client SDK. */
    STRIPE_PUBLISHABLE_KEY: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    /** Veriff API key (X-AUTH-CLIENT). Optional until KYC enabled. */
    VERIFF_API_KEY: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    /** Veriff shared secret for webhook HMAC verification. */
    VERIFF_SHARED_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Veriff API base URL (sandbox and production use stationapi.veriff.com). */
    VERIFF_API_BASE_URL: z.preprocess(
      emptyToUndefined,
      z.string().url().default("https://stationapi.veriff.com"),
    ),
    /** When true, Twilio Verify credentials are required in production. */
    ENABLE_PHONE_VERIFICATION: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    TWILIO_ACCOUNT_SID: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    TWILIO_VERIFY_SERVICE_SID: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    TWILIO_API_KEY_SID: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    TWILIO_API_KEY_SECRET: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    /** Local/dev fallback when API key credentials are not configured. */
    TWILIO_AUTH_TOKEN: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    /** Stripe Connect webhook signing secret (whsec_…). */
    STRIPE_CONNECT_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Stripe Payments webhook signing secret (whsec_…) for disputes/refunds. */
    STRIPE_PAYMENTS_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Stripe Transfers webhook signing secret (whsec_…) for platform transfer events. */
    STRIPE_TRANSFERS_WEBHOOK_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Max amount (GBP major units) for card-only Stripe Checkout (default £10,000). */
    STRIPE_CARD_CHECKOUT_MAX: z.coerce.number().positive().default(10_000),
    /** Amounts at/above this (GBP major units) require finance manual review before checkout. */
    STRIPE_MANUAL_REVIEW_MIN: z.coerce.number().positive().default(500_000),
    /** Hard max online payment amount (GBP major units); Stripe card digit limit. */
    STRIPE_ABSOLUTE_MAX: z.coerce.number().positive().default(999_999.99),
    /** Xero bank account code for recording Stripe captures against ACCREC invoices. */
    XERO_PAYMENT_BANK_ACCOUNT_CODE: z.string().min(1).default("090"),
    /** Threshold (in major currency units, e.g. 1000.00 for £1000) at which KYC is required for buyer exposure. */
    KYC_THRESHOLD_AMOUNT: z.coerce.number().nonnegative().default(1000),
    /** ISO currency code for KYC threshold comparisons (e.g. GBP). */
    KYC_THRESHOLD_CURRENCY: z.string().min(3).max(3).default("GBP"),
    /** Hard self-service bid gate; defaults off in production and on elsewhere. */
    STRICT_BID_ELIGIBILITY_ENABLED: z.preprocess(parseOptionalBooleanFlag, z.boolean().optional()),
    /**
     * Source-of-Funds threshold (GBP major units). At/above this settlement value
     * (or when AML risk indicators are present) SoF evidence must be collected and
     * reviewed before settlement. CDD Section 6 mandates the EUR 10,000 equivalent;
     * the platform is GBP-only so this is a fixed GBP figure with no live FX.
     */
    SOF_THRESHOLD_AMOUNT: z.coerce.number().nonnegative().default(9000),
    /** ISO currency code for the SoF threshold (platform is GBP-only). */
    SOF_THRESHOLD_CURRENCY: z.string().min(3).max(3).default("GBP"),
    /**
     * Days an approved Source-of-Funds case clears future settlements before
     * event-driven re-validation (material exposure increase always re-triggers).
     */
    SOF_APPROVAL_VALIDITY_DAYS: z.coerce.number().int().positive().default(365),
    /**
     * Private sales. Every value is optional: while one is missing, the step that needs it stays
     * blocked on the deal rather than guessing. See `private-sale-policy.config.ts`.
     * Seller's commission for new deals, in basis points (1500 is 15%).
     */
    PRIVATE_SALE_COMMISSION_BPS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).max(10_000).optional(),
    ),
    /** Buyer's fee on new deals, in basis points. None unless set. */
    PRIVATE_SALE_BUYER_FEE_BPS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(0).max(10_000).optional(),
    ),
    /** The accountant's VAT treatments, as `code:Label` pairs separated by semicolons. */
    PRIVATE_SALE_VAT_TREATMENTS: z.preprocess(emptyToUndefined, z.string().optional()),
    /**
     * Days from the invoice to payment due. 7 is the suggested default until the owner decides;
     * the buyer is reminded before, on and after this deadline.
     */
    PRIVATE_SALE_PAYMENT_DUE_DAYS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(365).default(7),
    ),
    /**
     * Days from payment to collection due. 14 is the suggested default until the owner decides;
     * the buyer is reminded before, on and after this deadline.
     */
    PRIVATE_SALE_COLLECTION_DUE_DAYS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(365).default(14),
    ),
    /** The private sale terms version both sides accept. */
    PRIVATE_SALE_TERMS_VERSION: z.preprocess(emptyToUndefined, z.string().max(40).optional()),
    /** Years a private sale's record, with its enquiry, is kept after the deal ends; never under the 5 the money laundering rules require. */
    PRIVATE_SALE_RECORD_RETENTION_YEARS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(5).max(30).default(5),
    ),
    /**
     * Proxies whose forwarded client-address headers are believed (comma-separated CIDRs). A
     * request from any other peer is keyed on the peer itself.
     */
    API_TRUSTED_PROXY_CIDRS: z.preprocess(
      (val) =>
        parseCidrList(typeof val === "string" ? val : undefined, DEFAULT_TRUSTED_PROXY_CIDRS),
      z.array(z.string().min(1)),
    ),
    /** Cloudflare edge ranges; defaults to Cloudflare's published list. */
    API_TRUSTED_CLOUDFLARE_PROXY_CIDRS: z.preprocess(
      (val) =>
        parseCidrList(typeof val === "string" ? val : undefined, DEFAULT_CLOUDFLARE_PROXY_CIDRS),
      z.array(z.string().min(1)),
    ),
    /**
     * Shared with the web servers. When a request carries it in `x-lax-client-ip-token`, the
     * visitor address in `x-lax-client-ip` is used. Unset: that header is ignored.
     */
    API_SSR_CLIENT_IP_TOKEN: z.preprocess(
      (val) => (typeof val === "string" ? normalizeServerClientIpToken(val) : val),
      z.string().min(24).optional(),
    ),
    /**
     * TEMPORARY. When set, `GET /__diagnostics/client-address` reports which address ranges
     * requests arrive from (callers present this value in `x-lax-diagnostic-token`), and each
     * web-server call is logged with its raw peer address. Refused in production. Remove once the
     * trusted ranges are settled.
     */
    CLIENT_ADDRESS_DIAGNOSTIC_TOKEN: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /** Shared secret for worker → API internal cron routes (`X-Cron-Secret` header).
     * Optional until bulk jobs are enabled in deploy.
     */
    CRON_INTERNAL_SECRET: z.preprocess(emptyToUndefined, z.string().min(24).optional()),
    /**
     * The web app's cache purge route (`…/api/revalidate`) and its shared secret. Both set: an
     * accepted bid, a moved close time or an ended lot drops the cached public lot and sale reads
     * that show it. Either missing: nothing is sent.
     */
    WEB_REVALIDATE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    WEB_REVALIDATE_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /** When true, synchronous API/cron Xero accounting writes are disabled (projector owns outbound). */
    XERO_API_WRITES_DISABLED: z
      .preprocess((v) => v === "true" || v === true, z.boolean())
      .default(false),
    /** Publish-time domain event catalog validation: off | observe (log) | enforce (reject tx). */
    DOMAIN_EVENT_PUBLISH_VALIDATE: z.enum(["off", "observe", "enforce"]).default("off"),
    /** Who consumes lot-lifecycle BullMQ jobs and runs the periodic tick (default api for rollback). */
    LIFECYCLE_EXECUTION_OWNER: z.enum(["api", "worker"]).default("api"),
    ABSENTEE_REPLAY_OWNER: z.enum(["api_rollback", "worker"]).default("api_rollback"),
    FINANCE_CRON_EXECUTION_OWNER: z.enum(["api_rollback", "worker"]).default("api_rollback"),
    FINANCE_CRON_API_ROLLBACK: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(true),
    XERO_PROJECTOR_MODE: z.enum(["off", "shadow", "canary", "live"]).optional(),
    /** Mount Bull Board at /admin/system/job-queues (administrator only). Default false in production. */
    ENABLE_BULL_BOARD: z.preprocess((v) => {
      if (v === undefined || v === "") return undefined;
      return v === "true" || v === true;
    }, z.boolean().optional()),
    /**
     * Kill switch for the failed jobs screen: when false, retrying and discarding are refused
     * while the list stays readable. Operators turn it off during an incident.
     */
    FAILED_JOB_ACTIONS_ENABLED: z
      .preprocess(
        (v) => (v === undefined || v === "" ? true : v === "true" || v === true),
        z.boolean(),
      )
      .default(true),
    /** Days before `pending` buyer payments auto-expire (cron). */
    PAYMENT_PENDING_EXPIRE_DAYS: z.coerce.number().int().min(1).max(365).default(14),
    /** Days before in-flight `authorized` bank-transfer payments auto-expire (cron). */
    PAYMENT_AUTHORIZED_EXPIRE_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    /** Days of inactivity before a seller draft submission reminder is sent (cron). */
    SUBMISSION_DRAFT_REMINDER_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    /** Emergency: reject new bids with 503. */
    DISABLE_BIDDING: z.preprocess((v) => v === "true" || v === true, z.boolean()).default(false),
    /** Skip Stripe transfer initiation inside bulk payout settlement cron. */
    DISABLE_PAYOUT_SETTLEMENT: z
      .preprocess((v) => v === "true" || v === true, z.boolean())
      .default(false),
    /**
     * Allow the scheduled bulk payout run. Off by default: the internal run endpoint refuses with
     * `automatic_payouts_off` and sends nothing. Set it to the same value as the worker's.
     */
    PAYOUT_AUTOMATIC_SETTLEMENT_ENABLED: z
      .preprocess((v) => v === "true" || v === true, z.boolean())
      .default(false),
    /** When true, admin lot/sale inventory APIs reject new non-English `auction_type` values (DB enum unchanged). */
    ENGLISH_ONLY_AUCTIONS: z
      .preprocess((v) => v === "true" || v === true, z.boolean())
      .default(true),
    /**
     * What the server does with a large amount (bid limits design, "Shadow mode"). `shadow` logs
     * and counts what it would have asked and refuses nothing; `enforce` asks for a confirmation
     * token. The bid ceiling is enforced in both.
     */
    BID_LARGE_CONFIRM_MODE: z.enum(["shadow", "enforce"]).default("shadow"),
    /** Signs the large-bid confirmation tokens. Required for `enforce`; 32 characters or more. */
    BID_LARGE_CONFIRM_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /** Anti-sniping: extend end when bid arrives within this many ms of close. */
    ANTI_SNIPING_WINDOW_MS: z.coerce.number().int().positive().default(120_000),
    /** Anti-sniping: seconds added to lot endTime on extension. */
    ANTI_SNIPING_EXTENSION_MS: z.coerce.number().int().positive().default(30_000),
    /** Platform org entity stamped on staff-created sales (`created_by_legal_entity_id`). Falls back to DB lookup when unset. */
    PLATFORM_CATALOG_LEGAL_ENTITY_ID: z.preprocess(emptyToUndefined, z.string().uuid().optional()),
    /** Support inbox for money-path alerts and ops (required in production). */
    OPS_SUPPORT_EMAIL: z.preprocess(emptyToUndefined, z.string().email().optional()),
    /** Staff inbox for contact form enquiries; unset means no alert email (the work inbox still lists them). */
    BID_ENQUIRY_NOTIFICATION_EMAIL: z.preprocess(emptyToUndefined, z.string().email().optional()),
    /**
     * Receives sender replies to enquiry emails through the Postmark inbound webhook. Off by
     * default; needs the three variables below. See docs/integrations/postmark-inbound.md.
     */
    ENQUIRY_INBOUND_REPLIES_ENABLED: z.preprocess(
      parseOptionalBooleanFlag,
      z.boolean().default(false),
    ),
    /**
     * Lets staff answer an enquiry from Bid admin (docs/design/enquiry-staff-replies.md). Off by
     * default; the API refuses to start with it on while ENQUIRY_INBOUND_REPLIES_ENABLED is off,
     * or the client's answer would not come back to the thread.
     */
    ENQUIRY_STAFF_REPLIES_ENABLED: z.preprocess(
      parseOptionalBooleanFlag,
      z.boolean().default(false),
    ),
    /** The Postmark inbound address replies come to, e.g. `replies@<inbound domain>`; each thread's Reply-To adds a `+token`. */
    ENQUIRY_REPLY_TO_ADDRESS: z.preprocess(emptyToUndefined, z.string().email().optional()),
    /** Key for the per-thread reply token (an HMAC); 32 characters or more. */
    ENQUIRY_REPLY_TOKEN_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /**
     * The authserv-id of the receiving server's `Authentication-Results` header (RFC 8601), so a
     * DKIM pass aligned with the sender can file a reply. Unset: only an SPF pass can.
     */
    ENQUIRY_INBOUND_AUTHSERV_ID: z.preprocess(emptyToUndefined, z.string().max(255).optional()),
    /**
     * The domain of the `receiver=` in the `Received-SPF` header the receiving server adds; only
     * that header's SPF result is believed. Unset: Postmark's inbound domain.
     */
    ENQUIRY_INBOUND_SPF_RECEIVER: z.preprocess(emptyToUndefined, z.string().max(255).optional()),
    /** `user:password` Postmark sends as Basic Auth on the inbound webhook; separate from the delivery webhook's. */
    POSTMARK_INBOUND_WEBHOOK_BASIC_AUTH: z.preprocess(
      emptyToUndefined,
      z.string().min(16).includes(":").optional(),
    ),
    /** On-call / escalation inbox (required in production). */
    OPS_ONCALL_EMAIL: z.preprocess(emptyToUndefined, z.string().email().optional()),
    /** Server-side GTM tagging endpoint (e.g. https://gtm.lax.bid). Prod-only marketing events. */
    SGTM_ENDPOINT_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /** Meta Pixel ID for Conversions API. */
    META_PIXEL_ID: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    /** Meta Conversions API access token. */
    META_CAPI_ACCESS_TOKEN: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    /** Optional Meta test event code (Events Manager validation). */
    META_CAPI_TEST_EVENT_CODE: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    /** GA4 measurement ID for sGTM Measurement Protocol publisher. */
    GA4_MEASUREMENT_ID: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    /** When true (with full marketing events config), persist UTM snapshots and enrich CAPI events. */
    MARKETING_ATTRIBUTION_ENABLED: z.preprocess(trimEmptyToUndefined, z.string().optional()),
    /**
     * Carry the marketing choice made when a payment or identity check starts: `off` does
     * nothing, `record` writes and revokes the records, `send` also builds the
     * Purchase and CompleteRegistration conversions from them.
     */
    MARKETING_CONSENT_CARRY: z.preprocess(
      trimEmptyToUndefined,
      z.enum(["off", "record", "send"]).default("off"),
    ),
    /** Meta Graph API version for CAPI (default v21.0). */
    META_GRAPH_API_VERSION: z.preprocess(trimEmptyToUndefined, z.string().optional()),
  })
  .superRefine((e, ctx) => {
    // The Art organisation holds live sales: no Books setting outside production may name it.
    try {
      assertNoArtOrganisationOutsideProduction(
        e.APP_ENV,
        "ZOHO_BOOKS_ORG_CONFIG",
        e.ZOHO_BOOKS_ORG_CONFIG,
      );
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: error instanceof Error ? error.message : "protected Books organisation configured",
        path: ["ZOHO_BOOKS_ORG_CONFIG"],
      });
    }
    // The test site also runs NODE_ENV=production; only APP_ENV=test tells it apart from prod.
    if (e.CLIENT_ADDRESS_DIAGNOSTIC_TOKEN && e.NODE_ENV === "production" && e.APP_ENV !== "test") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "CLIENT_ADDRESS_DIAGNOSTIC_TOKEN must not be set unless APP_ENV=test or NODE_ENV is not production",
        path: ["CLIENT_ADDRESS_DIAGNOSTIC_TOKEN"],
      });
    }
    if (e.EMAIL_PROVIDER === "postmark" && !e.POSTMARK_SERVER_TOKEN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "POSTMARK_SERVER_TOKEN is required when EMAIL_PROVIDER=postmark",
      });
    }
    if (e.BID_LARGE_CONFIRM_MODE === "enforce" && !e.BID_LARGE_CONFIRM_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "BID_LARGE_CONFIRM_SECRET is required when BID_LARGE_CONFIRM_MODE=enforce",
        path: ["BID_LARGE_CONFIRM_SECRET"],
      });
    }
    if (e.ENQUIRY_STAFF_REPLIES_ENABLED && !e.ENQUIRY_INBOUND_REPLIES_ENABLED) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "ENQUIRY_INBOUND_REPLIES_ENABLED must be true when ENQUIRY_STAFF_REPLIES_ENABLED=true: otherwise the client's answer would not reach the enquiry thread",
        path: ["ENQUIRY_STAFF_REPLIES_ENABLED"],
      });
    }
    if (e.ENQUIRY_INBOUND_REPLIES_ENABLED) {
      for (const key of [
        "ENQUIRY_REPLY_TO_ADDRESS",
        "ENQUIRY_REPLY_TOKEN_SECRET",
        "POSTMARK_INBOUND_WEBHOOK_BASIC_AUTH",
      ] as const) {
        if (!e[key]) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `${key} is required when ENQUIRY_INBOUND_REPLIES_ENABLED=true`,
          });
        }
      }
    }
    if (e.NODE_ENV === "production") {
      if (!e.API_SSR_CLIENT_IP_TOKEN) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "API_SSR_CLIENT_IP_TOKEN is required in NODE_ENV=production (same value as the web servers): without it every server-side request is counted against the web server's address",
          path: ["API_SSR_CLIENT_IP_TOKEN"],
        });
      }
    }
    if (e.NODE_ENV === "production" && !e.POSTMARK_WEBHOOK_BASIC_AUTH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "POSTMARK_WEBHOOK_BASIC_AUTH is required when NODE_ENV=production",
      });
    }
    if (e.STORAGE_DRIVER === "s3") {
      if (!e.S3_BUCKET || !e.S3_REGION || !e.S3_ACCESS_KEY_ID || !e.S3_SECRET_ACCESS_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, and S3_SECRET_ACCESS_KEY are required when STORAGE_DRIVER=s3",
        });
      }
    }
    const appEnv = e.APP_ENV;

    if (e.BANK_SOURCE_DEK_KEY) {
      try {
        parseAuthDekKey(e.BANK_SOURCE_DEK_KEY);
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "BANK_SOURCE_DEK_KEY must be 64 hex chars or base64 of exactly 32 bytes",
          path: ["BANK_SOURCE_DEK_KEY"],
        });
      }
    }
    if (e.XERO_CLIENT_ID) {
      if (!e.XERO_TOKEN_DEK_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "XERO_TOKEN_DEK_KEY is required when XERO_CLIENT_ID is set: without it a token refresh could not be stored",
          path: ["XERO_TOKEN_DEK_KEY"],
        });
      } else {
        try {
          parseAuthDekKey(e.XERO_TOKEN_DEK_KEY);
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "XERO_TOKEN_DEK_KEY must be 64 hex chars or base64 of exactly 32 bytes",
            path: ["XERO_TOKEN_DEK_KEY"],
          });
        }
      }
    }
    const hasXeroId = Boolean(e.XERO_CLIENT_ID && e.XERO_CLIENT_ID.length > 0);
    const hasXeroSecret = Boolean(e.XERO_CLIENT_SECRET && e.XERO_CLIENT_SECRET.length > 0);
    const hasXeroRedirect = Boolean(e.XERO_REDIRECT_URI);
    if (hasXeroId || hasXeroSecret || hasXeroRedirect) {
      if (!hasXeroId || !hasXeroSecret || !hasXeroRedirect) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "XERO_CLIENT_ID, XERO_CLIENT_SECRET, and XERO_REDIRECT_URI must all be set together when enabling Xero OAuth",
        });
      }
      if (appEnv === "production" && !e.XERO_WEBHOOK_KEY) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "XERO_WEBHOOK_KEY is required in production when Xero OAuth is enabled",
          path: ["XERO_WEBHOOK_KEY"],
        });
      }
    }
    if (e.STRIPE_CARD_CHECKOUT_MAX >= e.STRIPE_MANUAL_REVIEW_MIN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "STRIPE_CARD_CHECKOUT_MAX must be less than STRIPE_MANUAL_REVIEW_MIN",
        path: ["STRIPE_CARD_CHECKOUT_MAX"],
      });
    }
    if (e.STRIPE_MANUAL_REVIEW_MIN > e.STRIPE_ABSOLUTE_MAX) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "STRIPE_MANUAL_REVIEW_MIN must not exceed STRIPE_ABSOLUTE_MAX",
        path: ["STRIPE_MANUAL_REVIEW_MIN"],
      });
    }
    // Stripe key format — enforced per deployment environment.
    // production: live keys required. test: test keys required (prevents accidental live key use).
    if (appEnv === "production") {
      const stripeSk = e.STRIPE_SECRET_KEY;
      if (!stripeSk || !stripeSk.startsWith("sk_live_")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "STRIPE_SECRET_KEY is required in production and must start with sk_live_",
          path: ["STRIPE_SECRET_KEY"],
        });
      }
      const stripePk = e.STRIPE_PUBLISHABLE_KEY;
      if (!stripePk || !stripePk.startsWith("pk_live_")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "STRIPE_PUBLISHABLE_KEY is required in production and must start with pk_live_",
          path: ["STRIPE_PUBLISHABLE_KEY"],
        });
      }
      for (const [key, val] of [
        ["STRIPE_CONNECT_WEBHOOK_SECRET", e.STRIPE_CONNECT_WEBHOOK_SECRET] as const,
        ["STRIPE_TRANSFERS_WEBHOOK_SECRET", e.STRIPE_TRANSFERS_WEBHOOK_SECRET] as const,
        ["STRIPE_PAYMENTS_WEBHOOK_SECRET", e.STRIPE_PAYMENTS_WEBHOOK_SECRET] as const,
      ]) {
        if (!val || !val.startsWith("whsec_")) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `${key} is required in production and must start with whsec_`,
            path: [key],
          });
        }
      }
      if (!e.VERIFF_API_KEY?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "VERIFF_API_KEY is required in production",
          path: ["VERIFF_API_KEY"],
        });
      }
      if (!e.VERIFF_SHARED_SECRET?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "VERIFF_SHARED_SECRET is required in production",
          path: ["VERIFF_SHARED_SECRET"],
        });
      }
      if (e.ENABLE_PHONE_VERIFICATION) {
        if (!e.TWILIO_ACCOUNT_SID?.trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "TWILIO_ACCOUNT_SID is required when ENABLE_PHONE_VERIFICATION=true",
            path: ["TWILIO_ACCOUNT_SID"],
          });
        }
        if (!e.TWILIO_VERIFY_SERVICE_SID?.trim()) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "TWILIO_VERIFY_SERVICE_SID is required when ENABLE_PHONE_VERIFICATION=true",
            path: ["TWILIO_VERIFY_SERVICE_SID"],
          });
        }
        const hasApiKey =
          Boolean(e.TWILIO_API_KEY_SID?.trim()) && Boolean(e.TWILIO_API_KEY_SECRET?.trim());
        const hasAuthToken = Boolean(e.TWILIO_AUTH_TOKEN?.trim());
        if (!hasApiKey && !hasAuthToken) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message:
              "TWILIO_API_KEY_SID + TWILIO_API_KEY_SECRET (or TWILIO_AUTH_TOKEN) required when ENABLE_PHONE_VERIFICATION=true",
            path: ["TWILIO_API_KEY_SID"],
          });
        }
      }
    }
    for (const issue of stripeTestModeKeyIssues(appEnv, [
      { name: "STRIPE_SECRET_KEY", kind: "secret", value: e.STRIPE_SECRET_KEY },
      { name: "STRIPE_PUBLISHABLE_KEY", kind: "publishable", value: e.STRIPE_PUBLISHABLE_KEY },
    ])) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue.message, path: [issue.name] });
    }

    if (appEnv === "production" && !isUsableAlertLinkSecret(e.ALERT_LINK_SECRET)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "ALERT_LINK_SECRET is required in production (min 32 characters, not the development default)",
        path: ["ALERT_LINK_SECRET"],
      });
    }
    if (Boolean(e.ALERT_LINK_PREVIOUS_SECRET) !== Boolean(e.ALERT_LINK_PREVIOUS_KEY_ID)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "ALERT_LINK_PREVIOUS_SECRET and ALERT_LINK_PREVIOUS_KEY_ID are set together",
        path: ["ALERT_LINK_PREVIOUS_KEY_ID"],
      });
    }

    // CRON secret required for all deployed environments (prevents misconfigured cron jobs).
    if (appEnv !== "development") {
      const cron = e.CRON_INTERNAL_SECRET;
      if (!cron || cron.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "CRON_INTERNAL_SECRET is required in deployed environments (min 32 characters, not the development default)",
          path: ["CRON_INTERNAL_SECRET"],
        });
      }
      if (!e.IDENTITY_MACHINE_CLIENT_ID || !e.IDENTITY_MACHINE_CLIENT_SECRET) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Identity machine client credentials are required in deployed environments",
          path: ["IDENTITY_MACHINE_CLIENT_ID"],
        });
      }
    }

    if (e.NODE_ENV === "production") {
      if (e.CHECK_IN_TOKEN_SECRET.length < 48) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "CHECK_IN_TOKEN_SECRET must be at least 48 characters in NODE_ENV=production",
          path: ["CHECK_IN_TOKEN_SECRET"],
        });
      }
      const originChecks: string[] = [e.WEB_ORIGIN, e.API_PUBLIC_URL];
      if (e.OIDC_ISSUER_URL) originChecks.push(e.OIDC_ISSUER_URL);
      for (const u of originChecks) {
        if (u.includes("localhost") || u.includes("127.0.0.1")) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `URL must not reference localhost/127.0.0.1 in NODE_ENV=production: ${u}`,
          });
        }
      }
      if (e.WEB_ORIGINS) {
        for (const u of e.WEB_ORIGINS) {
          if (u.includes("localhost") || u.includes("127.0.0.1")) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: `WEB_ORIGINS must not reference localhost in NODE_ENV=production: ${u}`,
              path: ["WEB_ORIGINS"],
            });
          }
        }
      }
    }

    if (appEnv === "production") {
      // Without it every request from the web servers (the Bid BFF included) is keyed on the
      // web server's address, so all visitors share one rate-limit bucket per path.
      if (!e.API_SSR_CLIENT_IP_TOKEN) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "API_SSR_CLIENT_IP_TOKEN is required in production (at least 24 characters, the same value as on web)",
          path: ["API_SSR_CLIENT_IP_TOKEN"],
        });
      }
      if (!e.TURNSTILE_SECRET_KEY?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "TURNSTILE_SECRET_KEY is required in production",
          path: ["TURNSTILE_SECRET_KEY"],
        });
      }
      if (!e.VERIFY_ORIGIN) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "VERIFY_ORIGIN must be true in production",
          path: ["VERIFY_ORIGIN"],
        });
      }
    }

    // Ops contacts required only in production (test stack uses debug channels).
    if (appEnv === "production") {
      if (!e.OPS_SUPPORT_EMAIL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "OPS_SUPPORT_EMAIL is required in production",
          path: ["OPS_SUPPORT_EMAIL"],
        });
      }
      if (!e.OPS_ONCALL_EMAIL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "OPS_ONCALL_EMAIL is required in production",
          path: ["OPS_ONCALL_EMAIL"],
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Exported for unit tests validating deployment env constraints. */
export { envSchema };

export function resolveStrictBidEligibilityEnabled(input: {
  APP_ENV: Env["APP_ENV"];
  STRICT_BID_ELIGIBILITY_ENABLED?: boolean | undefined;
}): boolean {
  return resolveStrictBidEligibilityRollout({
    appEnv: input.APP_ENV,
    enabled: input.STRICT_BID_ELIGIBILITY_ENABLED,
  });
}

export function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error(parsed.error.flatten());
    throw new Error("Invalid environment variables");
  }
  const env = parsed.data;
  return {
    ...env,
    ENABLE_BULL_BOARD: env.ENABLE_BULL_BOARD ?? env.APP_ENV !== "production",
    STRICT_BID_ELIGIBILITY_ENABLED: resolveStrictBidEligibilityEnabled(env),
  };
}
