import { assertNoArtOrganisationOutsideProduction } from "@auction/accounting-zoho-books";
import { DEV_ALERT_LINK_SECRET, isUsableAlertLinkSecret } from "@auction/alerts";
import { LAX_PRODUCT_NAMES } from "@auction/branding";
import {
  DEFAULT_COLLECTION_HANDOVER_RETENTION_YEARS,
  MIN_COLLECTION_HANDOVER_RETENTION_YEARS,
  resolveStrictBidEligibilityRollout,
} from "@auction/domain";
import { parseAuthDekKey } from "@auction/identity-contracts";
import { stripeTestModeKeyIssues } from "@auction/stripe-connect";
import { parseOptionalBooleanFlag } from "@auction/validators";
import { z } from "zod";
import { zohoCrmAllowlistIssues } from "./integrations/zoho/zoho-crm-allowlist-rules.js";
import { zohoCrmNeedsSandboxOrg } from "./integrations/zoho/zoho-live-modes.js";
import {
  subjectExportProductsSchema,
  subjectExportSettingIssues,
} from "./subject-export/subject-export-settings.js";

function parseFromByProduct(val: unknown): unknown {
  if (val === "" || val === null || val === undefined) return undefined;
  if (typeof val !== "string") return val;
  try {
    return JSON.parse(val);
  } catch {
    return val;
  }
}

function emptyToUndefined(val: unknown): unknown {
  return val === "" || val === null ? undefined : val;
}

/** A Zoho field API name set in config; it goes into COQL, so nothing else is accepted. */
const zohoApiName = (fallback: string) =>
  z.preprocess(
    (val) => emptyToUndefined(val) ?? fallback,
    z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,99}$/, "must be a Zoho field API name"),
  );

/**
 * Default for COLLECTION_CAN_BOOK_EMAILS_FROM: a fixed date, never "now", so a restart does not
 * move the cut-off.
 */
export const DEFAULT_COLLECTION_CAN_BOOK_EMAILS_FROM = "2026-11-16T00:00:00Z";

export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
    /** Deployment environment for financial / ops validation — decoupled from NODE_ENV. */
    APP_ENV: z.enum(["production", "test", "development"]).default("development"),
    PORT: z.coerce.number().default(3004),
    DATABASE_URL: z.string().min(1),
    DATABASE_URL_WORKER: z.preprocess(emptyToUndefined, z.string().optional()),
    REDIS_URL: z.string().default("redis://127.0.0.1:6379"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
    SENTRY_DSN_WORKER: z.preprocess(emptyToUndefined, z.string().url().optional()),
    EMAIL_PROVIDER: z.enum(["console", "postmark"]).default("console"),
    EMAIL_FROM: z.string().default("LAX <no-reply@mail.lax.bid>"),
    /**
     * Each product's From address as JSON, e.g. `{"bid":"alerts@mail.lax.bid"}`. A bare address
     * is sent under the product's name ("LAX Bid <alerts@mail.lax.bid>"); a product without an
     * entry uses EMAIL_FROM.
     */
    EMAIL_FROM_BY_PRODUCT: z.preprocess(parseFromByProduct, z.record(z.string().min(3)).optional()),
    EMAIL_REPLY_TO: z.preprocess(emptyToUndefined, z.string().optional()),
    POSTMARK_SERVER_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
    POSTMARK_TRANSACTIONAL_STREAM: z.string().default("outbound"),
    POSTMARK_BROADCAST_STREAM: z.string().default("broadcast"),
    ZOHO_API_HOST: z.string().url().default("https://www.zohoapis.eu"),
    /** CRM-only API host (sandbox in test: https://sandbox.zohoapis.eu). */
    ZOHO_CRM_API_HOST: z.string().url().default("https://www.zohoapis.eu"),
    ZOHO_ACCOUNTS_HOST: z.string().url().default("https://accounts.zoho.eu"),
    ZOHO_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_REFRESH_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_CAMPAIGNS_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_CAMPAIGNS_LIST_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    /** ATG (GAP API) White Label sync. Off by default; see docs/integrations/atg.md. */
    ATG_SYNC_ENABLED: z.preprocess(parseOptionalBooleanFlag, z.boolean().default(false)),
    /**
     * The day LAX Auctions recording starts (an ISO date-time), the same value in the API and the
     * worker. Empty means not started: sign-ins and joined events are not recorded.
     */
    LAX_AUCTIONS_RECORDING_FROM: z.preprocess(
      emptyToUndefined,
      z.string().datetime({ offset: true }).optional(),
    ),
    ATG_API_BASE_URL: z.preprocess(
      emptyToUndefined,
      z.string().url().default("https://api.globalauctionplatform.com"),
    ),
    ATG_API_USERNAME: z.preprocess(emptyToUndefined, z.string().optional()),
    ATG_API_PASSWORD: z.preprocess(emptyToUndefined, z.string().optional()),
    ATG_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().uuid().optional()),
    ATG_PLATFORM_CODE: z.preprocess(emptyToUndefined, z.string().optional()),
    ATG_INCREMENT_SET_ID: z.preprocess(emptyToUndefined, z.string().uuid().optional()),
    ATG_DEFAULT_CATEGORY: z.preprocess(emptyToUndefined, z.string().optional()),
    ATG_ARTIST_PLACEMENT: z.preprocess(
      emptyToUndefined,
      z.enum(["title_prefix", "description", "title_and_description"]).default("description"),
    ),
    /** Must stay under the 5-minute worker readiness heartbeat window. */
    ATG_POLL_INTERVAL_MS: z.coerce.number().int().min(30_000).max(240_000).default(120_000),
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    STORAGE_LOCAL_ROOT: z.string().default("uploads"),
    S3_BUCKET: z.string().optional(),
    S3_REGION: z.string().optional(),
    S3_ENDPOINT: z.preprocess(emptyToUndefined, z.string().url().optional()),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    S3_PUBLIC_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /**
     * "Download my data". The worker asks Identity and the listed products for a person's data
     * and builds the ZIP, so it needs where each lives and one credential for each party. The
     * shared settings are set together or not at all; a product's own address is needed only
     * when that product is listed (see subject-export-settings.ts).
     */
    IDENTITY_INTERNAL_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /**
     * The products each copy is collected from besides LAX Account, as a comma list of `bid`
     * and `shop` (Shop's API answers for LAX Shop and lax.art). Required once the feature is set
     * up outside APP_ENV=development; unset on a developer machine means both.
     */
    SUBJECT_EXPORT_PRODUCTS: subjectExportProductsSchema,
    /** Shop's internal API, needed only when SUBJECT_EXPORT_PRODUCTS lists `shop`. */
    SHOP_API_INTERNAL_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /** Identity: OAuth client for the `subject_export` scope. Not the lifecycle client. */
    SUBJECT_EXPORT_MACHINE_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    SUBJECT_EXPORT_MACHINE_CLIENT_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32).optional(),
    ),
    /** Bid and Shop: the export client pair they check with the `subject_export` scope header. */
    IDENTITY_SUBJECT_EXPORT_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    IDENTITY_SUBJECT_EXPORT_CLIENT_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32).optional(),
    ),
    /** The private export bucket. The worker writes and deletes; Identity only signs reads. */
    SUBJECT_EXPORT_BUCKET: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    SUBJECT_EXPORT_REGION: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    SUBJECT_EXPORT_ENDPOINT: z.preprocess(emptyToUndefined, z.string().url().optional()),
    SUBJECT_EXPORT_WRITE_ACCESS_KEY_ID: z.preprocess(
      emptyToUndefined,
      z.string().min(1).optional(),
    ),
    SUBJECT_EXPORT_WRITE_SECRET_ACCESS_KEY: z.preprocess(
      emptyToUndefined,
      z.string().min(1).optional(),
    ),
    /** Footer contact on payout statement PDFs (defaults to EMAIL_REPLY_TO then EMAIL_FROM). */
    PAYOUT_STATEMENT_CONTACT_EMAIL: z.preprocess(emptyToUndefined, z.string().email().optional()),
    /** Base URL for server-side calls into the API (cron jobs). */
    API_INTERNAL_BASE_URL: z.string().url().default("http://127.0.0.1:3001"),
    /** Public API origin used to build persisted object URLs for local disk storage (must match API static upload mount). */
    API_PUBLIC_URL: z.string().url().default("http://127.0.0.1:3001"),
    /** Must match API `CRON_INTERNAL_SECRET` when bulk payout settlement is enabled. */
    CRON_INTERNAL_SECRET: z.preprocess(emptyToUndefined, z.string().min(24).optional()),
    /**
     * The web app's cache purge route (`https://…/api/revalidate`, an internal address where one
     * exists) and its shared secret. Both set: lot and sale changes drop the cached public pages
     * that show them. Either missing: nothing is sent and those pages expire on their own window.
     */
    WEB_REVALIDATE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    WEB_REVALIDATE_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /** Web app origin for constructing admin dashboard URLs in emails. */
    WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
    /** Where LAX Account lives; the "manage your alerts" link in alert emails goes there. */
    LAX_ACCOUNT_PUBLIC_ORIGIN: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /** Platform admin email for ops notifications (refunds, disputes, etc.). */
    ADMIN_EMAIL_ADDRESS: z.preprocess(emptyToUndefined, z.string().email().optional()),
    SGTM_ENDPOINT_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    META_PIXEL_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    META_CAPI_ACCESS_TOKEN: z.preprocess(emptyToUndefined, z.string().optional()),
    META_CAPI_TEST_EVENT_CODE: z.preprocess(emptyToUndefined, z.string().optional()),
    GA4_MEASUREMENT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    META_GRAPH_API_VERSION: z.preprocess(emptyToUndefined, z.string().optional()),
    MARKETING_EVENT_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
    /**
     * Turns on the KYC, AML and source-of-funds retention purge. Off (the default) it runs as a
     * dry run: it logs what it would purge and deletes nothing.
     */
    KYC_RETENTION_PURGE_ENABLED: z.preprocess(parseOptionalBooleanFlag, z.boolean().default(false)),
    /**
     * Turns on the Bid alert retention prune (stale sign-ups, stopped subscribers, old match and
     * digest logs). Off (the default) it runs as a dry run: it logs what it would remove and
     * deletes nothing.
     */
    ALERT_RETENTION_PURGE_ENABLED: z.preprocess(
      parseOptionalBooleanFlag,
      z.boolean().default(false),
    ),
    QR_SCAN_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(90),
    /**
     * The daily Failed jobs watch (08:00 London). It alerts when a kind of failure is new or gains
     * this many in the window, or Needs review as a whole gains the total; a kind that alerted is
     * quiet until it grows further or the repeat days pass. See docs/runbooks/monitoring-alerts.md.
     */
    FAILED_JOBS_ALERT_GROUP_GROWTH: z.coerce.number().int().min(1).max(10_000).default(10),
    FAILED_JOBS_ALERT_TOTAL_GROWTH: z.coerce.number().int().min(1).max(100_000).default(25),
    FAILED_JOBS_ALERT_WINDOW_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    FAILED_JOBS_ALERT_REPEAT_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    /** Optional ClamAV daemon for SoF document malware scanning. */
    CLAMAV_HOST: z.preprocess(emptyToUndefined, z.string().optional()),
    CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
    /** Optional ClamAV REST endpoint for SoF document malware scanning. */
    CLAMAV_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /**
     * The CRM sync. `off` does nothing; `dry_run` logs each allowlisted event and sends nothing;
     * `canary` and `live` are the same mode under two names: both send allowlisted events to Zoho,
     * run the held-deal release sweep, run the org check and need a sandbox org outside production.
     * A canary rollout is `live` with a short `ZOHO_CRM_ENABLED_EVENT_TYPES`, not a different mode.
     */
    ZOHO_CRM_SYNC_MODE: z.enum(["off", "dry_run", "canary", "live"]).default("off"),
    /**
     * Artworks coming in from Zoho Products. `off` does nothing; `dry_run` reads Zoho and records
     * what would be created, updated or left as a conflict without touching the register; `live`
     * applies it. Never `live` unless set on purpose.
     */
    ZOHO_ARTWORK_SYNC_MODE: z.enum(["off", "dry_run", "live"]).default("off"),
    /**
     * LAX-owned artwork state going out to Zoho Products (Status and stock code). `off` does
     * nothing; `dry_run` logs the update that would be sent without calling Zoho; `live` writes.
     * Needs the ZohoCRM.modules.products.UPDATE scope. Never `live` unless set on purpose.
     */
    ZOHO_ARTWORK_WRITEBACK_MODE: z.enum(["off", "dry_run", "live"]).default("off"),
    /**
     * The LAX listing on Zoho Products (where each original is today, with a link). `off` does
     * nothing; `dry_run` reads LAX, lax.art and Zoho and logs what it would change, and the
     * nightly pass reports it in LAX Admin; `live` writes. Never `live` unless set on purpose.
     */
    ZOHO_ARTWORK_LISTING_MODE: z.enum(["off", "dry_run", "live"]).default("off"),
    /**
     * The artwork's stock location on Zoho Products (`LAX_Location`). `off` does nothing and never
     * calls Zoho; `dry_run` reads LAX and Zoho and logs what it would change; `live` writes, and
     * only to the org the org check allows. Never `live` unless set on purpose.
     */
    ZOHO_ARTWORK_LOCATION_MODE: z.enum(["off", "dry_run", "live"]).default("off"),
    /**
     * Mirrors print groups and print orders from LAX to Zoho CRM, one way. `off` does
     * nothing and never calls Zoho; `dry_run` reads LAX and Zoho and logs what it would write;
     * `live` writes, and only to the org the org check allows. Never `live` unless set on purpose.
     */
    ZOHO_FULFILMENT_MIRROR_MODE: z.enum(["off", "dry_run", "live"]).default("off"),
    /**
     * The print group half of the fulfilment mirror (the `group` events: a listing's
     * Print_Products plan and its ledger). `follow` runs it in ZOHO_FULFILMENT_MIRROR_MODE, as
     * before. `dry_run` is the shadow of the Zoho catalogue cut-over (design zoho-catalogue-master
     * 4.3 step 3): it keeps hearing the events and logs, field by field, what it would have
     * written and what Zoho holds, and writes nothing, while the order half stays in its own mode.
     * Set at the freeze, before the catalogue migration's apply; back to `follow` on a revert.
     */
    ZOHO_PRINT_GROUP_MIRROR_MODE: z.enum(["follow", "dry_run"]).default("follow"),
    /**
     * Zoho's quality check passing on a printing or framing job moves the LAX print to "quality
     * check passed". `off` consumes notices and does nothing; `dry_run` reads Zoho and logs what it
     * would move; `live` moves it. Off until the owners add the order-reference field to the Zoho
     * job modules (ZOHO_FULFILMENT_ORDER_REF_FIELD). Reads Zoho only; never writes it.
     */
    ZOHO_QC_READY_MODE: z.enum(["off", "dry_run", "live"]).default("off"),
    /**
     * The catalogue-master inbound sync (originals on Products, print runs on Print_Products).
     * `off` consumes print notices and does nothing; `dry_run` reads Zoho and reports in LAX
     * Admin's Last check what LAX would create, update, hold or skip, and the stock codes it would
     * issue, writing nothing to Zoho or the catalogue. `live` applies Zoho's runs and originals to
     * LAX (the flip); it is refused unless ZOHO_PRINT_GROUP_MIRROR_MODE is `dry_run`.
     */
    ZOHO_PRINT_CATALOGUE_MODE: z.enum(["off", "dry_run", "live"]).default("off"),
    /**
     * Bid items on Products (zoho-catalogue-master PR 5): watches, jewellery and objects, by
     * `Item_Type`. `off` reads Products exactly as before (no new Zoho field is asked for, so an org
     * without them is unaffected). `dry_run` reads the Bid item fields and reports what LAX would
     * register and the LAX-OBJ codes it would issue, writing nothing. `live` registers them, issues
     * their codes, keeps their holds, and writes LAX_Consignor and LAX_Estimate; it needs
     * ZOHO_PRINT_CATALOGUE_MODE live (the same sync, lock and holds) and the same allow-list.
     */
    ZOHO_BID_ITEMS_MODE: z.enum(["off", "dry_run", "live"]).default("off"),
    /**
     * Zoho Print_Products record ids, comma-separated, for the canary of the later live switch.
     * In dry run it only marks which reported runs are on the list.
     */
    ZOHO_PRINT_CATALOGUE_ALLOWLIST: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .optional()
        .transform((value) =>
          (value ?? "")
            .split(",")
            .map((id) => id.trim())
            .filter((id) => id !== ""),
        )
        .pipe(z.array(z.string().regex(/^\d{5,25}$/, "Zoho record ids are digits"))),
    ),
    /**
     * The order mirror's catalogue-master step (design zoho-catalogue-master 4.4, PR 3c). `off`
     * leaves the order mirror as it was. `dry_run` also reads each sold print's run and logs what
     * it would write and which SKUs it would refuse, never changing how an order is delivered.
     * `live` keeps each run's LAX_First_Sale, LAX_Highest_Number_Allocated, LAX_Allocated_*,
     * Print_Sold and its Edition_Ledgers record (Held_For_Collector included) current, main and
     * companion runs alike, and refuses a SKU outside the run's Zoho offer. Live is refused unless
     * the fulfilment mirror and the catalogue sync are live for all runs (no allow-list), the group
     * mirror is in its shadow and the collector-share fields are on: step 10 of the cut-over.
     */
    ZOHO_ORDER_MIRROR_CATALOGUE_MODE: z.enum(["off", "dry_run", "live"]).default("off"),
    /** The org's daily Zoho CRM API credit allowance (Setup > Developer Space > APIs in Zoho). */
    ZOHO_CRM_DAILY_CREDIT_ALLOWANCE: z.coerce.number().int().positive().default(50_000),
    /**
     * Below this share of the daily allowance (Zoho's `X-API-CREDITS-REMAINING`), the catalogue's
     * incremental and nightly passes stop; notices are still handled.
     */
    ZOHO_CATALOGUE_CREDIT_FLOOR_PERCENT: z.coerce.number().int().min(0).max(100).default(20),
    /**
     * API name of the text field (unique) the owners add to Framing_Jobs and Dispatch_Fulfilments
     * for the LAX order reference; the order mirror finds its records by it.
     */
    ZOHO_FULFILMENT_ORDER_REF_FIELD: zohoApiName("LAX_Order_Ref"),
    /**
     * Whether the Zoho admin has added the collector share's fields (#1574 §5): Open_Ratio_Collector,
     * Open_Ratio_Artist and Open_Ratio_LAX on Print_Products, Held_For_Collector on
     * Edition_Ledgers. `off` neither reads nor writes them, so the print group mirror keeps working
     * before they exist; `on` mirrors an open run's ratio and its prints held for the collector.
     */
    ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS: z.enum(["off", "on"]).default("off"),
    /** API name of the text field the owners add to Framing_Jobs for the framing details. */
    ZOHO_FULFILMENT_FRAMING_SPEC_FIELD: zohoApiName("LAX_Framing_Spec"),
    /**
     * API name of the multi-line text field the owners add to Dispatch_Fulfilments for the prints
     * in the parcel: each one's SKU and edition label.
     */
    ZOHO_FULFILMENT_DISPATCH_PRINTS_FIELD: zohoApiName("LAX_Prints"),
    /**
     * Unsubscribes and hard bounces from Zoho Campaigns into LAX's own suppression list. `off`
     * does nothing and never calls Zoho; `dry_run` reads Zoho and logs what it would record;
     * `live` records it. Read-only towards Zoho in every mode.
     */
    ZOHO_CAMPAIGNS_SUPPRESSION_SYNC_MODE: z.enum(["off", "dry_run", "live"]).default("off"),
    /**
     * Zoho Books organisation settings (JSON, checked when the worker starts). Unset: the accounting
     * projector and sender are not built. Set: they run for products whose accounting switch aims
     * at Books, in rehearsal (dry run) and, for a mode with organisations bound in code, through the
     * real adapter. No setting here binds a mode: it writes only to organisations named in code.
     * The organisation each writing mode may reach is named in code, not here: `BOOKS_ORGANISATIONS`
     * (production, empty until the production step) and `BOOKS_TEST_DEPLOYMENT_ORGANISATIONS` (read
     * only when APP_ENV=test; it binds all three products to 20121345788 under `test_org`). An
     * organisation configured here that disagrees with the table in use stops the worker at start-up.
     */
    ZOHO_BOOKS_ORG_CONFIG: z.preprocess(emptyToUndefined, z.string().optional()),
    /**
     * The Books sign-in the worker sends and refreshes tokens with (the same client, key and base
     * URLs the API's connect flow holds). Only read for a writing mode bound to an organisation in
     * code; unset, that mode's documents are refused with `zoho_books_auth_client_not_configured`.
     * The base URLs are checked strictly (EU hosts, https) when the adapters are built.
     */
    ZOHO_BOOKS_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_BOOKS_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_BOOKS_TOKEN_DEK_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_BOOKS_API_BASE_URL: z.preprocess(emptyToUndefined, z.string().optional()),
    ZOHO_BOOKS_ACCOUNTS_BASE_URL: z.preprocess(emptyToUndefined, z.string().optional()),
    /** LAX Shop's API, for the inventory machine routes the listing reads lax.art through. */
    SHOP_API_INVENTORY_BASE_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /** The credential pair LAX Shop and LAX Bid hold for the inventory machine routes. */
    INVENTORY_MACHINE_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    INVENTORY_MACHINE_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().min(32).optional()),
    /** lax.art and LAX Admin public addresses, for the link on the Zoho Product. */
    LAX_ART_PUBLIC_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /**
     * The Shop storefront's public https address, for the link in a Shop invoice email (the same
     * value as the Shop API's SHOP_STOREFRONT_URL). No default: while it is unset or local, Shop
     * invoices issued live are not emailed (they wait; the worker raises the
     * `accounting_shop_invoice_email_refused` alert). Bid invoice emails are never held back by it.
     */
    SHOP_STOREFRONT_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    LAX_ADMIN_PUBLIC_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    /**
     * LAX Bid email alerts. `off` does nothing; `dry_run` records matches and logs each digest
     * without sending; `on` sends. Run the seed command before leaving `off`.
     */
    ALERTS_SEND_MODE: z.enum(["off", "dry_run", "on"]).default("off"),
    /** Signs the confirm and stop links in alert emails; the API verifies them. */
    ALERT_LINK_SECRET: z.string().min(16).default(DEV_ALERT_LINK_SECRET),
    ALERT_LINK_KEY_ID: z.string().min(1).max(32).default("k1"),
    ALERT_LINK_PREVIOUS_SECRET: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
    ALERT_LINK_PREVIOUS_KEY_ID: z.preprocess(
      emptyToUndefined,
      z.string().min(1).max(32).optional(),
    ),
    ZOHO_CRM_ENABLED_EVENT_TYPES: z.string().default(""),
    /** JSON array passed as Zoho upsert/update `trigger` (default `[]` suppresses workflows). */
    ZOHO_CRM_UPSERT_TRIGGER: z.string().default("[]"),
    ZOHO_CRM_EXPECTED_ORG_TYPE: z.preprocess(
      emptyToUndefined,
      z.enum(["sandbox", "production"]).optional(),
    ),
    ZOHO_CRM_AUCTION_PIPELINE: z.string().default(""),
    ZOHO_CRM_DEAL_STAGE_LOT_WON: z.string().default(""),
    ZOHO_CRM_DEAL_STAGE_PAYMENT_CAPTURED: z.string().default(""),
    ZOHO_CRM_DEAL_STAGE_PAYMENT_REFUNDED: z.string().default(""),
    ZOHO_CRM_DEAL_STAGE_SHOP_PAID: z.string().default(""),
    /**
     * Deal stage for a Bid item's consignment (zoho-catalogue-master PR 5): the Auction Consignment
     * deal named `<Client> — <CAT> — <LAX-OBJ code> — Auction Consignment — <YYYY-MM>`. Empty (the
     * default) sends no consignment deal.
     */
    ZOHO_CRM_DEAL_STAGE_AUCTION_CONSIGNMENT: z.string().default(""),
    /**
     * The stage an Auction Consignment deal moves to when its client no longer consigns the item
     * (LAX's own stock, or a client with no account). Required with the consignment stage when
     * `artwork_register.consignor_changed` is in ZOHO_CRM_ENABLED_EVENT_TYPES.
     */
    ZOHO_CRM_DEAL_STAGE_AUCTION_CONSIGNMENT_ENDED: z.string().default(""),
    /**
     * API name of the Deals picklist field (None, Partly refunded, Fully refunded) the worker keeps
     * current on every Bid and Shop refund. See docs/integrations/zoho.md.
     */
    ZOHO_CRM_DEAL_REFUND_STATUS_FIELD: zohoApiName("Refund_Status"),
    /** API name of the Deals currency field (GBP) holding what LAX has refunded on the deal so far. */
    ZOHO_CRM_DEAL_REFUNDED_SO_FAR_FIELD: zohoApiName("Refunded_So_Far"),
    SHOP_ZOHO_CATALOGUE_SYNC_ENABLED: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    SHOP_ZOHO_FINANCIALS_ENABLED: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    /** Lead Status a new website lead starts with; must exist in the org's Lead Status picklist. */
    ZOHO_CRM_LEAD_STATUS_NEW: z.string().trim().min(1).default("New (Unassigned)"),
    ZOHO_CRM_CURSOR_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(100),
    ZOHO_CRM_TICK_TIME_BUDGET_MS: z.coerce.number().int().min(100).max(120_000).default(2_000),
    XERO_PROJECTOR_MODE: z.enum(["off", "shadow", "canary", "live"]).default("off"),
    XERO_PROJECTOR_LIVE_OPERATIONS: z.string().default(""),
    DOMAIN_EVENT_PUBLISH_VALIDATE: z.enum(["off", "observe", "enforce"]).default("off"),
    LIFECYCLE_EXECUTION_OWNER: z.enum(["api", "worker"]).default("api"),
    ABSENTEE_REPLAY_OWNER: z.enum(["api_rollback", "worker"]).default("api_rollback"),
    FINANCE_CRON_EXECUTION_OWNER: z.enum(["api_rollback", "worker"]).default("api_rollback"),
    /**
     * Drain the notification outbox as soon as a time-critical notice (outbid, won, lost, ending
     * soon) commits, instead of only on the minute sweep. Set `false` to fall back to the sweep.
     */
    NOTIFICATION_OUTBOX_WAKE_ENABLED: z
      .preprocess(
        (v) => (v === undefined || v === "" ? true : v === "true" || v === true),
        z.boolean(),
      )
      .default(true),
    FINANCE_CRON_API_ROLLBACK: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(true),
    ENGLISH_ONLY_AUCTIONS: z
      .preprocess((v) => v === "true" || v === true, z.boolean())
      .default(true),
    VERIFF_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    VERIFF_SHARED_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    KYC_THRESHOLD_AMOUNT: z.coerce.number().nonnegative().default(1000),
    KYC_THRESHOLD_CURRENCY: z.string().min(3).max(3).default("GBP"),
    STRICT_BID_ELIGIBILITY_ENABLED: z.preprocess(parseOptionalBooleanFlag, z.boolean().optional()),
    XERO_API_WRITES_DISABLED: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    XERO_CLIENT_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    XERO_CLIENT_SECRET: z.preprocess(emptyToUndefined, z.string().optional()),
    /** Same key as the API: seals Xero OAuth tokens at rest. */
    XERO_TOKEN_DEK_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    XERO_REDIRECT_URI: z.preprocess(emptyToUndefined, z.string().url().optional()),
    XERO_DEFAULT_REVENUE_ACCOUNT_CODE: z.string().min(1).default("200"),
    XERO_DEFAULT_TAX_TYPE: z.string().min(1).default("NONE"),
    XERO_USE_LEGAL_ENTITY_CONTACT: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    XERO_PAYOUT_BILL_ACCOUNT_CODE: z.string().min(1).default("400"),
    XERO_PAYMENT_BANK_ACCOUNT_CODE: z.string().min(1).default("090"),
    STRIPE_SECRET_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    /**
     * Restricted, read-only Stripe keys for the daily Stripe fees and payouts job (Books, plan
     * flow 25), comma separated, one per Stripe account (Bid's, the Shop's). Each needs read access
     * to Balance, Balance transaction sources and Payouts and nothing else. Unset: the job reads
     * no Stripe account (the report still runs, with clearing not reconciled).
     */
    STRIPE_BOOKS_READ_KEYS: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(/^rk_(test|live)_[A-Za-z0-9]+(,rk_(test|live)_[A-Za-z0-9]+)*$/, {
          message: "restricted keys (rk_...) only, comma separated",
        })
        .optional(),
    ),
    STRIPE_CARD_CHECKOUT_MAX: z.coerce.number().positive().default(10_000),
    STRIPE_MANUAL_REVIEW_MIN: z.coerce.number().positive().default(500_000),
    STRIPE_ABSOLUTE_MAX: z.coerce.number().positive().default(999_999.99),
    /**
     * Source-of-funds threshold applied when an invoice is raised at lot end. Same names and
     * defaults as the API, so both processes hold the same buyers.
     */
    SOF_THRESHOLD_AMOUNT: z.coerce.number().nonnegative().default(9000),
    SOF_THRESHOLD_CURRENCY: z.string().min(3).max(3).default("GBP"),
    SOF_APPROVAL_VALIDITY_DAYS: z.coerce.number().int().positive().default(365),
    /** Years a private sale's record, with its enquiry, is kept after the deal ends; never under the 5 the money laundering rules require. */
    PRIVATE_SALE_RECORD_RETENTION_YEARS: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.coerce.number().int().min(5).max(30).default(5),
    ),
    /**
     * Years the record of who collected works (the collector's name and the kind of ID checked) is
     * kept after a hand-over when the person's account has been erased; never under 3.
     */
    COLLECTION_HANDOVER_RETENTION_YEARS: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.coerce
        .number()
        .int()
        .min(MIN_COLLECTION_HANDOVER_RETENTION_YEARS)
        .max(30)
        .default(DEFAULT_COLLECTION_HANDOVER_RETENTION_YEARS),
    ),
    /**
     * The sender of collection calendar invites: mail clients need an organizer to update or remove
     * the entry. Collection booking is a LAX Bid service, so the name defaults to Bid's.
     */
    COLLECTION_ORGANIZER_EMAIL: z.preprocess(
      emptyToUndefined,
      z.string().email().default("collections@lax.bid"),
    ),
    COLLECTION_ORGANIZER_NAME: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(1).max(100).default(LAX_PRODUCT_NAMES.bid),
    ),
    /**
     * Purchases paid before this (ISO date or date-time) are never sent the "you can book" email,
     * so the first sweep does not write to every buyer with a lot already in storage. Set it to
     * the production deploy date.
     */
    COLLECTION_CAN_BOOK_EMAILS_FROM: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .default(DEFAULT_COLLECTION_CAN_BOOK_EMAILS_FROM)
        .transform((value, ctx) => {
          const date = new Date(value);
          if (Number.isNaN(date.getTime())) {
            ctx.addIssue({ code: "custom", message: "must be an ISO date or date-time" });
            return z.NEVER;
          }
          return date;
        }),
    ),
    DISABLE_PAYOUT_SETTLEMENT: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    /**
     * Run the weekly bulk payout settlement by itself (Monday 09:00 UTC). Off by default: payouts
     * are sent only when staff choose to from the dashboard. Turning it off also removes a weekly
     * run registered earlier.
     */
    PAYOUT_AUTOMATIC_SETTLEMENT_ENABLED: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
    PAYMENT_PENDING_EXPIRE_DAYS: z.coerce.number().int().min(1).max(365).default(14),
    PAYMENT_AUTHORIZED_EXPIRE_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    WEBHOOK_EVENTS_PROCESS: z
      .preprocess((val) => val === "true" || val === true, z.boolean())
      .default(false),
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
    if (e.EMAIL_PROVIDER === "postmark" && !e.POSTMARK_SERVER_TOKEN) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "POSTMARK_SERVER_TOKEN is required when EMAIL_PROVIDER=postmark",
      });
    }
    if (e.ATG_SYNC_ENABLED) {
      const missing = (
        [
          "ATG_API_USERNAME",
          "ATG_API_PASSWORD",
          "ATG_PLATFORM_CODE",
          "ATG_INCREMENT_SET_ID",
          "ATG_DEFAULT_CATEGORY",
          "S3_PUBLIC_BASE_URL",
        ] as const
      ).filter((key) => !e[key]);
      if (missing.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${missing.join(", ")} required when ATG_SYNC_ENABLED=true`,
          path: ["ATG_SYNC_ENABLED"],
        });
      }
    }
    for (const message of subjectExportSettingIssues(e)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: ["SUBJECT_EXPORT_PRODUCTS"] });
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
    // CRON secret required for all deployed environments.
    if (e.APP_ENV !== "development") {
      const cron = e.CRON_INTERNAL_SECRET;
      if (!cron || cron.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "CRON_INTERNAL_SECRET is required in deployed environments (min 32 characters, not the development default)",
          path: ["CRON_INTERNAL_SECRET"],
        });
      }
      if (!e.DATABASE_URL_WORKER?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "DATABASE_URL_WORKER is required outside local development (worker_app role)",
          path: ["DATABASE_URL_WORKER"],
        });
      }
    }
    // Admin email required only in production (test stack uses debug channels).
    if (e.APP_ENV === "production") {
      if (!isUsableAlertLinkSecret(e.ALERT_LINK_SECRET)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "ALERT_LINK_SECRET is required in production (min 32 characters, not the development default)",
          path: ["ALERT_LINK_SECRET"],
        });
      }
      if (!e.ADMIN_EMAIL_ADDRESS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "ADMIN_EMAIL_ADDRESS is required in production for ops notifications",
          path: ["ADMIN_EMAIL_ADDRESS"],
        });
      }
      if (!e.DATABASE_URL_WORKER?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "DATABASE_URL_WORKER is required in production (worker_app role)",
          path: ["DATABASE_URL_WORKER"],
        });
      }
      if (!e.CLAMAV_URL && !e.CLAMAV_HOST) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "CLAMAV_URL or CLAMAV_HOST is required in production for Source-of-Funds malware scanning",
          path: ["CLAMAV_URL"],
        });
      }
    }
    for (const issue of stripeTestModeKeyIssues(e.APP_ENV, [
      { name: "STRIPE_SECRET_KEY", kind: "secret", value: e.STRIPE_SECRET_KEY },
      { name: "STRIPE_BOOKS_READ_KEYS", kind: "restricted", value: e.STRIPE_BOOKS_READ_KEYS },
    ])) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue.message, path: [issue.name] });
    }
    // Outside production (APP_ENV unset counts) the worker only acts on a Zoho CRM sandbox org;
    // the org check then confirms it at start. A CRM sync in `canary` counts exactly as `live`.
    if (zohoCrmNeedsSandboxOrg(e) && e.ZOHO_CRM_EXPECTED_ORG_TYPE !== "sandbox") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "ZOHO_CRM_EXPECTED_ORG_TYPE must be sandbox unless APP_ENV=production when a Zoho mode is live or canary",
        path: ["ZOHO_CRM_EXPECTED_ORG_TYPE"],
      });
    }
    if (
      e.ZOHO_ARTWORK_SYNC_MODE !== "off" &&
      (!e.ZOHO_CLIENT_ID || !e.ZOHO_CLIENT_SECRET || !e.ZOHO_REFRESH_TOKEN)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET and ZOHO_REFRESH_TOKEN are required when ZOHO_ARTWORK_SYNC_MODE is not off",
        path: ["ZOHO_ARTWORK_SYNC_MODE"],
      });
    }
    if (
      e.ZOHO_ARTWORK_SYNC_MODE === "live" &&
      e.APP_ENV === "production" &&
      e.STORAGE_DRIVER !== "s3"
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "STORAGE_DRIVER must be s3 in production when ZOHO_ARTWORK_SYNC_MODE is live, so Zoho pictures are stored where lax.art serves them from",
        path: ["STORAGE_DRIVER"],
      });
    }
    if (
      // dry_run reads Zoho too (the nightly Status pass), so it needs the OAuth trio like live.
      e.ZOHO_ARTWORK_WRITEBACK_MODE !== "off" &&
      (!e.ZOHO_CLIENT_ID || !e.ZOHO_CLIENT_SECRET || !e.ZOHO_REFRESH_TOKEN)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET and ZOHO_REFRESH_TOKEN are required when ZOHO_ARTWORK_WRITEBACK_MODE is not off",
        path: ["ZOHO_ARTWORK_WRITEBACK_MODE"],
      });
    }
    if (e.ZOHO_CAMPAIGNS_SUPPRESSION_SYNC_MODE !== "off") {
      const missing = (
        [
          "ZOHO_CLIENT_ID",
          "ZOHO_CLIENT_SECRET",
          "ZOHO_REFRESH_TOKEN",
          "ZOHO_CAMPAIGNS_LIST_KEY",
        ] as const
      ).filter((key) => !e[key]);
      if (missing.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${missing.join(", ")} required when ZOHO_CAMPAIGNS_SUPPRESSION_SYNC_MODE is not off`,
          path: ["ZOHO_CAMPAIGNS_SUPPRESSION_SYNC_MODE"],
        });
      }
    }
    if (e.ZOHO_ARTWORK_LISTING_MODE !== "off") {
      const listingSettings = [
        "ZOHO_CLIENT_ID",
        "ZOHO_CLIENT_SECRET",
        "ZOHO_REFRESH_TOKEN",
        "SHOP_API_INVENTORY_BASE_URL",
        "INVENTORY_MACHINE_CLIENT_ID",
        "INVENTORY_MACHINE_CLIENT_SECRET",
        "LAX_ART_PUBLIC_URL",
        "LAX_ADMIN_PUBLIC_URL",
      ] as const;
      const missing = listingSettings.filter((key) => !e[key]);
      if (missing.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${missing.join(", ")} required when ZOHO_ARTWORK_LISTING_MODE is not off`,
          path: ["ZOHO_ARTWORK_LISTING_MODE"],
        });
      }
    }
    if (
      e.ZOHO_ARTWORK_LOCATION_MODE !== "off" &&
      (!e.ZOHO_CLIENT_ID || !e.ZOHO_CLIENT_SECRET || !e.ZOHO_REFRESH_TOKEN)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET and ZOHO_REFRESH_TOKEN are required when ZOHO_ARTWORK_LOCATION_MODE is not off",
        path: ["ZOHO_ARTWORK_LOCATION_MODE"],
      });
    }
    if (e.ZOHO_FULFILMENT_MIRROR_MODE !== "off") {
      const fulfilmentSettings = [
        "ZOHO_CLIENT_ID",
        "ZOHO_CLIENT_SECRET",
        "ZOHO_REFRESH_TOKEN",
      ] as const;
      const missing = fulfilmentSettings.filter((key) => !e[key]);
      if (missing.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${missing.join(", ")} required when ZOHO_FULFILMENT_MIRROR_MODE is not off`,
          path: ["ZOHO_FULFILMENT_MIRROR_MODE"],
        });
      }
    }
    if (e.ZOHO_QC_READY_MODE !== "off") {
      const qcSettings = [
        "ZOHO_CLIENT_ID",
        "ZOHO_CLIENT_SECRET",
        "ZOHO_REFRESH_TOKEN",
        "SHOP_API_INVENTORY_BASE_URL",
        "INVENTORY_MACHINE_CLIENT_ID",
        "INVENTORY_MACHINE_CLIENT_SECRET",
      ] as const;
      const missing = qcSettings.filter((key) => !e[key]);
      if (missing.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${missing.join(", ")} required when ZOHO_QC_READY_MODE is not off`,
          path: ["ZOHO_QC_READY_MODE"],
        });
      }
      if (!e.WEBHOOK_EVENTS_PROCESS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "WEBHOOK_EVENTS_PROCESS must be true when ZOHO_QC_READY_MODE is not off, so the notices are processed",
          path: ["WEBHOOK_EVENTS_PROCESS"],
        });
      }
    }
    if (
      e.ZOHO_PRINT_CATALOGUE_MODE !== "off" &&
      (!e.ZOHO_CLIENT_ID || !e.ZOHO_CLIENT_SECRET || !e.ZOHO_REFRESH_TOKEN)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET and ZOHO_REFRESH_TOKEN are required when ZOHO_PRINT_CATALOGUE_MODE is not off",
        path: ["ZOHO_PRINT_CATALOGUE_MODE"],
      });
    }
    if (e.ZOHO_PRINT_CATALOGUE_MODE === "live") {
      // The flip (PR 3b): LAX Shop is changed over the inventory machine route, and the stock
      // codes LAX issues reach Zoho through the artwork write-back, which must be live too.
      const liveSettings = [
        "SHOP_API_INVENTORY_BASE_URL",
        "INVENTORY_MACHINE_CLIENT_ID",
        "INVENTORY_MACHINE_CLIENT_SECRET",
      ] as const;
      const missing = liveSettings.filter((key) => !e[key]);
      if (missing.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${missing.join(", ")} required when ZOHO_PRINT_CATALOGUE_MODE is live`,
          path: ["ZOHO_PRINT_CATALOGUE_MODE"],
        });
      }
      if (e.ZOHO_ARTWORK_WRITEBACK_MODE !== "live") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "ZOHO_ARTWORK_WRITEBACK_MODE must be live when ZOHO_PRINT_CATALOGUE_MODE is live, so the stock codes LAX issues are written back to Zoho",
          path: ["ZOHO_ARTWORK_WRITEBACK_MODE"],
        });
      }
      // One owner per field: while the print group mirror follows, it writes the Zoho-owned plan
      // fields (Total_Edition_Quantity, Collector_Allocation, ...) from LAX, and the live sync
      // applies the same fields from Zoho. Live is only safe once the mirror is in its shadow.
      if (e.ZOHO_PRINT_GROUP_MIRROR_MODE !== "dry_run") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "ZOHO_PRINT_GROUP_MIRROR_MODE must be dry_run when ZOHO_PRINT_CATALOGUE_MODE is live, so the group mirror and the catalogue sync never both write the Zoho-owned plan fields",
          path: ["ZOHO_PRINT_GROUP_MIRROR_MODE"],
        });
      }
    }
    if (e.ZOHO_BID_ITEMS_MODE === "dry_run" && e.ZOHO_PRINT_CATALOGUE_MODE === "off") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "ZOHO_PRINT_CATALOGUE_MODE must not be off when ZOHO_BID_ITEMS_MODE is dry_run: Bid items are read by the catalogue sync",
        path: ["ZOHO_BID_ITEMS_MODE"],
      });
    }
    if (e.ZOHO_BID_ITEMS_MODE === "live") {
      if (e.ZOHO_PRINT_CATALOGUE_MODE !== "live") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "ZOHO_PRINT_CATALOGUE_MODE must be live when ZOHO_BID_ITEMS_MODE is live: Bid items are applied by the catalogue sync, under its record lock and hold store",
          path: ["ZOHO_BID_ITEMS_MODE"],
        });
      }
      if (e.ZOHO_ARTWORK_LISTING_MODE !== "live") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "ZOHO_ARTWORK_LISTING_MODE must be live when ZOHO_BID_ITEMS_MODE is live, so LAX_Listing, LAX_Consignor and LAX_Estimate follow each Bid item",
          path: ["ZOHO_ARTWORK_LISTING_MODE"],
        });
      }
    }
    if (e.ZOHO_ORDER_MIRROR_CATALOGUE_MODE !== "off" && e.ZOHO_FULFILMENT_MIRROR_MODE === "off") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "ZOHO_FULFILMENT_MIRROR_MODE must not be off when ZOHO_ORDER_MIRROR_CATALOGUE_MODE is not off: the catalogue step is part of the order mirror",
        path: ["ZOHO_ORDER_MIRROR_CATALOGUE_MODE"],
      });
    }
    if (e.ZOHO_ORDER_MIRROR_CATALOGUE_MODE === "live") {
      // One owner per field: the run's sale facts and ledger have two LAX writers after the flip,
      // this step and the live catalogue sync's write-back, and they share one computation and one
      // lock. Before step 10 (canary or earlier) a run's Zoho offer may hold edits LAX has not
      // applied, and while the group mirror follows it writes the same ledger another way.
      const needs: [boolean, string, string][] = [
        [
          e.ZOHO_FULFILMENT_MIRROR_MODE === "live",
          "ZOHO_FULFILMENT_MIRROR_MODE",
          "ZOHO_FULFILMENT_MIRROR_MODE must be live when ZOHO_ORDER_MIRROR_CATALOGUE_MODE is live",
        ],
        [
          e.ZOHO_PRINT_CATALOGUE_MODE === "live",
          "ZOHO_PRINT_CATALOGUE_MODE",
          "ZOHO_PRINT_CATALOGUE_MODE must be live when ZOHO_ORDER_MIRROR_CATALOGUE_MODE is live, so every run's offer and ledger come from Zoho",
        ],
        [
          e.ZOHO_PRINT_CATALOGUE_ALLOWLIST.length === 0,
          "ZOHO_PRINT_CATALOGUE_ALLOWLIST",
          "ZOHO_PRINT_CATALOGUE_ALLOWLIST must be empty when ZOHO_ORDER_MIRROR_CATALOGUE_MODE is live: runs off the canary list may hold Zoho edits LAX has not applied",
        ],
        [
          e.ZOHO_PRINT_GROUP_MIRROR_MODE === "dry_run",
          "ZOHO_PRINT_GROUP_MIRROR_MODE",
          "ZOHO_PRINT_GROUP_MIRROR_MODE must be dry_run when ZOHO_ORDER_MIRROR_CATALOGUE_MODE is live, so the group mirror never writes the same ledger",
        ],
        [
          e.ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS === "on",
          "ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS",
          "ZOHO_FULFILMENT_COLLECTOR_SHARE_FIELDS must be on when ZOHO_ORDER_MIRROR_CATALOGUE_MODE is live, since Held_For_Collector is kept on every open run's ledger",
        ],
      ];
      for (const [ok, name, message] of needs) {
        if (!ok) ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [name] });
      }
    }
    if (e.ZOHO_PRINT_CATALOGUE_MODE !== "off" && !e.WEBHOOK_EVENTS_PROCESS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "WEBHOOK_EVENTS_PROCESS must be true when ZOHO_PRINT_CATALOGUE_MODE is not off, so the notices are processed",
        path: ["WEBHOOK_EVENTS_PROCESS"],
      });
    }
    if (e.ZOHO_ARTWORK_SYNC_MODE !== "off" && !e.WEBHOOK_EVENTS_PROCESS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "WEBHOOK_EVENTS_PROCESS must be true when ZOHO_ARTWORK_SYNC_MODE is not off, so the notices are processed",
        path: ["WEBHOOK_EVENTS_PROCESS"],
      });
    }
    if (e.ZOHO_CRM_DEAL_REFUND_STATUS_FIELD === e.ZOHO_CRM_DEAL_REFUNDED_SO_FAR_FIELD) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "ZOHO_CRM_DEAL_REFUND_STATUS_FIELD and ZOHO_CRM_DEAL_REFUNDED_SO_FAR_FIELD must name different Deal fields",
        path: ["ZOHO_CRM_DEAL_REFUNDED_SO_FAR_FIELD"],
      });
    }
    if (e.ZOHO_CRM_SYNC_MODE !== "off") {
      const enabled = e.ZOHO_CRM_ENABLED_EVENT_TYPES.split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      if (enabled.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            "ZOHO_CRM_ENABLED_EVENT_TYPES must list at least one event type when ZOHO_CRM_SYNC_MODE is not off",
          path: ["ZOHO_CRM_ENABLED_EVENT_TYPES"],
        });
      }
      for (const message of zohoCrmAllowlistIssues(e)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message,
          path: ["ZOHO_CRM_ENABLED_EVENT_TYPES"],
        });
      }
    }
  });

export type WorkerEnv = z.infer<typeof envSchema>;

export function loadWorkerEnv(): WorkerEnv {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    console.error(parsed.error.flatten());
    throw new Error("Invalid worker environment variables");
  }
  return {
    ...parsed.data,
    STRICT_BID_ELIGIBILITY_ENABLED: resolveStrictBidEligibilityRollout({
      appEnv: parsed.data.APP_ENV,
      enabled: parsed.data.STRICT_BID_ELIGIBILITY_ENABLED,
    }),
  };
}
