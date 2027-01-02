import { legalEntityFor } from "@auction/branding";
import {
  DEFAULT_DELIVERY_REGIONS,
  DEFAULT_EXPORT_RESTRICTED_COUNTRIES,
  DEFAULT_OPEN_RATIO,
  NO_OPEN_PRINTS,
  apportionOpenPrints,
} from "@auction/shop-domain";
import { createArtistApplicantService } from "./application/artist-applications/artist-applicant.service.js";
import { createArtistApplicationRateLimiters } from "./application/artist-applications/artist-application-rate-limits.js";
import { createArtistApplicationReviewService } from "./application/artist-applications/artist-application-review.service.js";
import { ArtworkRegisterReviewService } from "./application/artwork-register/artwork-register-review.service.js";
import { RestrictedMaterialClearanceService } from "./application/artwork-register/restricted-material-clearance.service.js";
import { SoldAttentionReviewService } from "./application/artwork-register/sold-attention-review.service.js";
import { ZohoSyncHealthService } from "./application/artwork-register/zoho-sync-health.service.js";
import { createDeliveryQuoteStaffService } from "./application/delivery-quote-staff/delivery-quote-staff.service.js";
import type { DeliveryRegionsState } from "./application/delivery-regions/delivery-regions.ports.js";
import { createDeliveryRegionsService } from "./application/delivery-regions/delivery-regions.service.js";
import { createEnquiryInboxService } from "./application/enquiry-inbox.service.js";
import {
  createEditionAlertRateLimiter,
  createEnquiryRateLimiter,
  createReleaseAlertRateLimiter,
} from "./application/enquiry-rate-limit.js";
import { createEditionFramingService } from "./application/framing/edition-framing.service.js";
import { createFramingService } from "./application/framing/framing.service.js";
import { GuestErasureService } from "./application/guest-erasure/guest-erasure.service.js";
import { HOME_COVER_MIN_WIDTH } from "./application/home-cover/home-cover.rules.js";
import { createHomeFeaturesService } from "./application/home-features/home-features.service.js";
import { LeadsService } from "./application/leads/leads.service.js";
import { createProductionTaskService } from "./application/production-task.service.js";
import { createSavedViewService } from "./application/saved-view.service.js";
import { ZohoMirrorStatusService } from "./application/zoho-mirror/zoho-mirror-status.service.js";
import type { ShopApiAppDeps } from "./container.js";
import { createInMemoryFixedWindowCounter } from "./infrastructure/in-memory-fixed-window-counter.js";
import type { EnquiryIdentityDirectory } from "./routes/v1/enquiry-admission.js";
import { createInMemoryArtistApplications } from "./test-support/in-memory-artist-applications.js";
import { createInMemoryPrintPartyStore } from "./test-support/in-memory-print-parties.js";
import { createInMemorySavedViewRepository } from "./test-support/in-memory-saved-view-repository.js";
import { createStubEnquiryInboxRepository } from "./test-support/stub-enquiry-inbox-repository.js";
import { createStubProductionTaskRepository } from "./test-support/stub-production-task-repository.js";

/** The account every signed-in test sender resolves to; no real person's details. */
export const TEST_ENQUIRY_IDENTITIES = {
  identityOf: async () => ({ name: "Account Holder", email: "holder@example.com" }),
} satisfies EnquiryIdentityDirectory;

/** The delivery settings as migration 0328 seeds them, for tests that do not touch the database. */
export function testDeliveryRegionsState(): DeliveryRegionsState {
  return {
    regions: [...DEFAULT_DELIVERY_REGIONS],
    restrictedCountries: [...DEFAULT_EXPORT_RESTRICTED_COUNTRIES],
  };
}

function unstubbed(name: string) {
  return async (): Promise<never> => {
    throw new Error(`${name} is not stubbed`);
  };
}

/** What the stub gallery sale writer answers: a print Reserved for the buyer. */
const GALLERY_SALE_RESULT = {
  orderId: "00000000-0000-4000-8000-000000000041",
  orderReference: "LAX-S-10041",
  status: "reserved" as const,
  printLabel: null,
  editionNumber: 7,
};

export function createMinimalShopApiTestDeps(
  overrides: Partial<ShopApiAppDeps> = {},
): ShopApiAppDeps {
  const artistApplications = createInMemoryArtistApplications();
  const clock = { now: () => new Date() };
  return {
    env: {
      NODE_ENV: "test",
      PORT: 3011,
      DATABASE_URL_SHOP: "postgresql://shop:shop@localhost:5432/auction",
      PRINT_CATALOGUE_MASTER: "lax",
      SHOP_EDITION_ORDER_LIMIT: 2,
      SHOP_EXPORT_PAYMENT_ENABLED: false,
      SHOP_GUEST_QUOTE_HOLD_WORKING_DAYS: 1,
      LOG_LEVEL: "error",
      SHOP_API_PUBLIC_BASE_URL: "http://localhost:3011",
      SHOP_STOREFRONT_URL: "http://localhost:3020",
      LAX_ART_LEGAL_NAME: legalEntityFor("art").name,
      OIDC_ISSUER_URL: "http://localhost:3001",
      SHOP_SCHEDULER_ENABLED: false,
      SHOP_SCHEDULER_INTERVAL_MS: 60_000,
      ALERTS_SEND_MODE: "off",
      ALERT_RETENTION_PURGE_ENABLED: false,
      ALERT_LINK_SECRET: "test-alert-link-secret-not-for-production", // gitleaks:allow
      ALERT_LINK_KEY_ID: "k1",
      SHOP_REQUIRE_STRIPE: true,
      SHOP_FAKE_CHECKOUT_ENABLED: false,
      DOMAIN_EVENT_PUBLISH_VALIDATE: "off",
      SHOP_ADMIN_ENABLED: false,
      SHOP_PORTAL_OWNERSHIP_ENABLED: false,
      SHOP_PAYOUTS_ENABLED: false,
      SHOP_THIRD_PARTY_ENABLED: false,
      SHOP_ORIGINALS_ENABLED: false,
      SHOP_GALLERY_SALES_ENABLED: false,
      SHOP_MERCHANDISE_ENABLED: false,
      SHOP_FRAMING_ENABLED: false,
      SHOP_EXPRESS_CHECKOUT: false,
      SHOP_LAX_CERTIFICATES_ENABLED: false,
      SHOP_EDITORIAL_ENABLED: false,
      SHOP_PERSONALISED_GOODS_CANCELLATION_EXEMPT: false,
      SHOP_ADMIN_FINANCE_MAX_AUTH_AGE_SECONDS: 900,
      SHOP_OPS_FINANCE_CLI_ENABLED: false,
      SHOP_OPS_DUAL_CONTROL_PENCE: 500_000,
      STRIPE_SHOP_CONNECT_PLATFORM_KEY: "bid_sandbox",
      SHOP_CONNECT_TRANSFERS_ENABLED: false,
      SHOP_FINANCIAL_YEAR_END: { month: 9, day: 30 },
    },
    auth: {
      jwksUrl: "http://localhost:3001/.well-known/jwks.json",
      issuer: "http://localhost:3001",
      bffToken: "test-bff-token-minimum-32-characters-long",
    },
    identityDeletion: {
      eligibility: { listBlockers: async () => [] },
      machine: { clientId: undefined, clientSecret: undefined },
    },
    inventory: {
      reopen: {
        reopen: async () => ({
          ok: true as const,
          data: { artworkId: "00000000-0000-4000-8000-000000000001", reopened: false },
        }),
      },
      lookup: { findByZohoProductIds: async () => [] },
      qcReady: { markPassed: async () => "unmatched" as const },
      printCatalogue: {
        apply: async () => ({
          outcome: "unchanged" as const,
          listingArtworkId: null,
          changed: [],
          refusal: null,
        }),
      },
      printCatalogueMaster: "lax",
      machine: { clientId: undefined, clientSecret: undefined },
    },
    identitySubjectExport: {
      exports: {
        manifest: async () => ({ product: "shop" as const, categories: [] }),
        page: async () => ({ records: [], nextCursor: null }),
      },
      machine: { clientId: undefined, clientSecret: undefined },
    },
    stripeWebhook: {
      webhookSecret: undefined,
      verifyWebhook: () => {
        throw new Error("Invalid signature");
      },
      parseCheckoutSessionCompleted: () => null,
      parseCheckoutSessionExpired: () => null,
      parseCheckoutSessionAsyncPaymentFailed: () => null,
      completeCheckout: async () => "processed" as const,
      expireCheckout: async () => "processed" as const,
      failCheckout: async () => "processed" as const,
      recordCurrencyViolation: async () => "processed" as const,
      dispatchWebhook: async () => ({ kind: "ignored" as const }),
    },
    commerce: {
      merchandiseEnabled: false,
      framingEnabled: false,
      editionOrderLimit: 2,
      getBasket: async () => null,
      upsertBasketLine: async () => {
        throw new Error("not implemented");
      },
      removeBasketLine: async () => {
        throw new Error("not implemented");
      },
      setBasketLineFraming: async () => {
        throw new Error("not implemented");
      },
      mergeBaskets: async () => {
        throw new Error("not implemented");
      },
      checkoutOrder: async () => {
        throw new Error("not implemented");
      },
      resumeCheckoutOrder: async () => {
        throw new Error("not implemented");
      },
      cancelCheckoutOrder: async () => undefined,
      acceptDeliveryQuote: async () => {
        throw new Error("not implemented");
      },
      requestDeliveryQuote: async () => {
        throw new Error("not implemented");
      },
      listOrders: async () => ({ items: [] }),
      getOrder: async () => null,
      getCustomerProfile: async () => ({ name: null, email: null }),
      invoiceIssuer: { supplier: legalEntityFor("shop"), vatNumber: null },
    },
    health: {
      checkConnectivity: async () => undefined,
      checkCatalogueSchema: async () => undefined,
    },
    catalogue: {
      listPublicArtworks: async () => ({ items: [] }),
      getPublicArtwork: async () => null,
      listArtworkObjectTypeFacets: async () => [],
      countArtworkFacets: async () => ({
        availability: { available: 0, soldOut: 0 },
        categories: [],
        artists: [],
        priceBands: [],
        sizes: [],
        orientations: [],
        framing: [],
        techniques: [],
        objectTypes: [],
        saleStates: [],
      }),
      listPublicCategories: async () => ({ items: [] }),
      deliveryRegions: { read: async () => testDeliveryRegionsState() },
      homeCover: { read: async () => ({ cover: null }) },
      getPublicCategory: async () => null,
      listPublicArtists: async () => ({ items: [] }),
      getPublicArtist: async () => null,
    },
    framing: {
      framingEnabled: false,
      reader: {
        read: async () => new Map(),
        readBySlug: async () => null,
        options: async () => new Map(),
      },
    },
    merchandise: {
      listPublicMerchandiseProducts: async () => ({ items: [] }),
      getPublicMerchandiseProduct: async () => null,
    },
    artistApplicant: createArtistApplicantService({
      uow: artistApplications.uow,
      uploads: artistApplications.uploads,
      rateLimiters: createArtistApplicationRateLimiters(createInMemoryFixedWindowCounter()),
      clock,
    }),
    interest: {
      registerArtworkInterest: async () => ({ status: "registered" as const, reference: "E-2041" }),
      getArtworkInterest: async () => ({ subscribed: false }),
      enquiryRateLimiter: createEnquiryRateLimiter(createInMemoryFixedWindowCounter()),
      enquiryIdentities: TEST_ENQUIRY_IDENTITIES,
      editionAlerts: {
        register: async () => "registered" as const,
        listForSubject: async () => [],
        cancelForSubject: async () => "not_found" as const,
        previewUnsubscribe: async () => null,
        unsubscribe: async () => null,
        engineStopToken: async () => null,
      },
      editionAlertRateLimiter: createEditionAlertRateLimiter(createInMemoryFixedWindowCounter()),
      releaseAlerts: {
        subscribeGuest: async () => "check_email" as const,
        subscribeAccount: async () => "subscribed" as const,
        isSubscribed: async () => false,
        stopAccount: async () => undefined,
        confirm: async () => "invalid" as const,
        previewUnsubscribe: async () => null,
        unsubscribe: async () => false,
      },
      releaseAlertRateLimiter: createReleaseAlertRateLimiter(createInMemoryFixedWindowCounter()),
      accountEmailAlerts: {
        view: async () => ({ topics: [], waitingEditions: 0 }),
        setTopic: async () => null,
      },
    },
    staffReader: {
      findActiveByIdentitySubject: async () => null,
      brokerCanAccessClientParty: async () => false,
    },
    admin: {
      featureFlags: {
        read: () => ({
          payouts: false,
          thirdPartySales: false,
          originalSales: false,
          merchandise: false,
          gallerySales: false,
        }),
      },
      stepUpMaxAuthAgeSeconds: 900,
      health: {
        checkConnectivity: async () => undefined,
        checkCatalogueSchema: async () => undefined,
      },
      importArtwork: async () => ({
        artworkId: "00000000-0000-4000-8000-000000000001",
        created: true,
        editionCount: 0,
      }),
      grantSaleAuthority: async () => ({
        grantId: "00000000-0000-4000-8000-000000000002",
        artworkId: "00000000-0000-4000-8000-000000000001",
        ownerPartyId: "00000000-0000-4000-8000-000000000003",
        authorisedCount: 0,
        editionNumbersAuthorised: [],
        editionNumbersRevoked: [],
      }),
      getSaleAuthorityRequest: async () => ({
        requestId: "00000000-0000-4000-8000-000000000004",
        artworkId: "00000000-0000-4000-8000-000000000001",
        ownerPartyId: "00000000-0000-4000-8000-000000000003",
        requestedCount: 1,
        status: "pending",
      }),
      rejectSaleAuthorityRequest: async () => ({
        requestId: "00000000-0000-4000-8000-000000000004",
        status: "rejected" as const,
      }),
      artistApplicationReview: createArtistApplicationReviewService({
        uow: artistApplications.uow,
        queue: {
          list: async () => ({
            items: [],
            nextCursor: null,
            counts: { all: 0, new: 0, in_review: 0, waiting: 0, decided: 0 },
          }),
          getDetail: async () => null,
          countNew: async () => 0,
        },
        reviewers: { list: async () => [], canReview: async () => false },
        clock,
      }),
      productionTasks: createProductionTaskService({
        repository: createStubProductionTaskRepository(),
        staffReader: {
          findActiveByIdentitySubject: async () => null,
          brokerCanAccessClientParty: async () => false,
        },
      }),
      savedViews: createSavedViewService({ repository: createInMemorySavedViewRepository() }),
      releaseAlertSummary: { counts: async () => ({ confirmed: 0, awaitingConfirmation: 0 }) },
      releaseAlertSends: {
        list: async () => ({ items: [], nextCursor: null }),
        find: async () => null,
      },
      printParties: createInMemoryPrintPartyStore(),
      leads: new LeadsService({
        list: async () => ({
          rows: [],
          counts: { all: 0, ordered: 0, abandoned_checkout: 0, enquired: 0, joined: 0 },
        }),
        get: async () => null,
      }),
      soldAttention: new SoldAttentionReviewService({
        queue: {
          listOpen: async () => [],
          override: async () => ({ ok: false, reason: "not_found" }),
          markDealtWith: async () => ({ ok: false, reason: "not_found" }),
        },
        lots: { numbersFor: async () => new Map() },
      }),
      restrictedMaterial: new RestrictedMaterialClearanceService({
        register: { clearRestrictedMaterial: async () => ({ ok: false, reason: "not_found" }) },
      }),
      zohoSyncHealth: createTestZohoSyncHealth(),
      zohoMirror: new ZohoMirrorStatusService({
        ledger: {
          read: async (_entity, ids) => ({
            consumer: "zoho_fulfilment",
            deliveries: new Map(ids.map((id) => [id, []])),
          }),
        },
        orders: { paidOf: async () => new Map() },
        modes: { order: null, artwork: null },
      }),
      artworkRegister: new ArtworkRegisterReviewService({
        catalogueChanges: { changesFor: async () => [] },
        queue: {
          listHeld: async () => ({ entries: [], total: 0 }),
          listOpenConflicts: async () => ({ items: [], total: 0 }),
          listConflictsFor: async () => [],
          countHeld: async () => 0,
          countOpenConflicts: async () => 0,
          listHeldArtists: async () => [],
        },
        overview: {
          listAll: async () => ({ rows: [], total: 0 }),
          listArtists: async () => [],
          countPlaces: async () => ({
            not_offered: 0,
            draft_lax_art: 0,
            lax_art: 0,
            bid_sale: 0,
            private_sale: 0,
            withdrawn: 0,
            sold: 0,
          }),
          countConsignors: async () => ({ none: 0, lax: 0, clients: [] }),
        },
        register: { findById: async () => null, listEvents: async () => [] },
        resolver: {
          resolveConflict: async () => ({ ok: false, reason: "not_found" }),
          isStockCodeIssuedByLax: async () => false,
        },
        runs: { latestNightlyRun: async () => null },
        listingRuns: { latestRun: async () => null, countFailedDeliveries: async () => 0 },
        staffNames: { namesFor: async () => new Map() },
        listings: { findByZohoProductId: async () => null, findZohoProductId: async () => null },
        auction: {
          assessRegister: async () => {
            throw new Error("assessRegister is not stubbed");
          },
        },
      }),
      catalogueChange: {
        update: async () => {
          throw new Error("catalogueChange.update is not stubbed");
        },
      },
      offerOnLaxArt: {
        assess: async () => {
          throw new Error("offerOnLaxArt.assess is not stubbed");
        },
        offer: async () => {
          throw new Error("offerOnLaxArt.offer is not stubbed");
        },
      },
      zohoLink: {
        count: async () => ({ unlinked: 0 }),
        report: unstubbed("zohoLink.report"),
        preview: unstubbed("zohoLink.preview"),
        search: unstubbed("zohoLink.search"),
        link: unstubbed("zohoLink.link"),
        linkBulk: unstubbed("zohoLink.linkBulk"),
        unlink: unstubbed("zohoLink.unlink"),
        settings: async () => ({ blockUnlinkedPublish: false }),
        updateSettings: unstubbed("zohoLink.updateSettings"),
      },
      accountingQueue: {
        list: unstubbed("accountingQueue.list"),
        tryAgain: unstubbed("accountingQueue.tryAgain"),
        bookToday: unstubbed("accountingQueue.bookToday"),
        release: unstubbed("accountingQueue.release"),
      },
      accountingBooksStatus: { read: unstubbed("accountingBooksStatus.read") },
      stockLocations: {
        listLocations: async () => ({ items: [] }),
        artworkLocation: unstubbed("stockLocations.artworkLocation"),
        addLocation: unstubbed("stockLocations.addLocation"),
        updateLocation: unstubbed("stockLocations.updateLocation"),
        retireLocation: unstubbed("stockLocations.retireLocation"),
        restoreLocation: unstubbed("stockLocations.restoreLocation"),
        moveArtworks: unstubbed("stockLocations.moveArtworks"),
      },
      codeRegistry: {
        read: async () => ({ artists: [], collections: [], makers: [], uncodedArtists: [] }),
        addArtist: unstubbed("codeRegistry.addArtist"),
        addCollection: unstubbed("codeRegistry.addCollection"),
        addMaker: unstubbed("codeRegistry.addMaker"),
      },
      consignorAgreements: {
        list: unstubbed("consignorAgreements.list"),
        createFileUpload: unstubbed("consignorAgreements.createFileUpload"),
        fileLink: unstubbed("consignorAgreements.fileLink"),
        add: unstubbed("consignorAgreements.add"),
        replace: unstubbed("consignorAgreements.replace"),
        retire: unstubbed("consignorAgreements.retire"),
      },
      artworkConsignors: {
        get: unstubbed("artworkConsignors.get"),
        set: unstubbed("artworkConsignors.set"),
      },
      guestErasure: new GuestErasureService({
        read: async () => null,
        withLockedGuest: async () => null,
      }),
      enquiryInbox: createEnquiryInboxService({
        repository: createStubEnquiryInboxRepository(),
        staffReader: {
          findActiveByIdentitySubject: async () => null,
          brokerCanAccessClientParty: async () => false,
        },
      }),
      adminRead: {
        artworks: {
          listArtworks: async () => ({
            items: [],
            nextCursor: null,
            counts: { live: 0, draft: 0, sold_out: 0, archived: 0 },
          }),
          getArtwork: async () => null,
        },
        orders: {
          listOrders: async () => ({ items: [], nextCursor: null, counts: {} }),
          getOrderDetail: async () => {
            throw new Error("not implemented in test deps");
          },
          readOrderDailyTotals: async () => ({ paid: new Map(), placed: new Map() }),
        },
        fulfilment: { listFulfilment: async () => ({ items: [], nextCursor: null, counts: {} }) },
        payouts: {
          listPayouts: async () => ({ items: [], nextCursor: null, counts: {} }),
          getPayoutRefundReview: async () => {
            throw new Error("not implemented in test deps");
          },
        },
        sales: {
          listStockHolds: async () => ({ items: [], nextCursor: null, counts: {} }),
          listThirdPartySales: async () => ({ items: [], nextCursor: null, counts: {} }),
          listOriginalSales: async () => ({ items: [], nextCursor: null, counts: {} }),
        },
        parties: {
          listClientParties: async () => ({ items: [], nextCursor: null, counts: {} }),
          listArtists: async () => ({
            items: [],
            nextCursor: null,
            counts: { active: 0, archived: 0 },
          }),
          getClientDetail: async () => {
            throw new Error("not implemented in test deps");
          },
          getArtistDetail: async () => {
            throw new Error("not implemented in test deps");
          },
        },
        saleAuthorityRequests: {
          listRequests: async () => ({ items: [], nextCursor: null, counts: {} }),
          getRequestById: async () => ({
            requestId: "00000000-0000-4000-8000-000000000004",
            artworkId: "00000000-0000-4000-8000-000000000001",
            ownerPartyId: "00000000-0000-4000-8000-000000000003",
            requestedCount: 1,
            status: "pending",
          }),
        },
        staff: { listStaffMembers: async () => ({ items: [], nextCursor: null, counts: {} }) },
        catalogue: {
          listMerchandiseProducts: async () => ({ items: [], nextCursor: null, counts: {} }),
          getMerchandiseProduct: async () => null,
        },
        overview: {
          readOverviewKpis: async (keys) => Object.fromEntries(keys.map((key) => [key, 0])),
          listLowStockRuns: async () => [],
        },
        lookups: {
          searchParties: async () => [],
          searchArtworks: async () => [],
          searchEditions: async () => [],
        },
        compliance: {
          listAuditEntries: async () => ({ items: [], nextCursor: null }),
          readAuditFacets: async () => ({ actions: [], targetTypes: [], actors: [] }),
          listDisputes: async () => ({ items: [], nextCursor: null, counts: {} }),
          readEffectiveSettings: async () => ({
            cancellationDaysAfterPossession: null,
            personalisedGoodsCancellationExempt: false,
            vatStandardRateBp: null,
            payoutsEnabled: false,
            merchandiseEnabled: false,
            originalsEnabled: false,
            thirdPartyEnabled: false,
          }),
        },
      },
      staffReader: {
        findActiveByIdentitySubject: async () => null,
        brokerCanAccessClientParty: async () => false,
      },
      listFramingDue: async () => ({ items: [] }),
      updateFramingTask: async () => {
        throw new Error("not implemented");
      },
      createProductionTask: async () => ({
        taskId: "00000000-0000-4000-8000-000000000010",
        status: "queued" as const,
      }),
      updateFulfilment: async () => ({
        fulfilmentId: "00000000-0000-4000-8000-000000000011",
        status: "pending_production",
      }),
      recordPossession: async () => ({
        fulfilmentId: "00000000-0000-4000-8000-000000000011",
        status: "delivered",
      }),
      cancelAfterPossession: async () => ({
        framingRefundPence: 0,
        returnId: "00000000-0000-4000-8000-000000000013",
        refundId: "00000000-0000-4000-8000-000000000014",
        status: "requested" as const,
      }),
      createStockHold: async () => ({
        holdId: "00000000-0000-4000-8000-000000000014",
        status: "active" as const,
      }),
      adjustMerchandiseStock: async () => ({
        variantId: "00000000-0000-4000-8000-000000000018",
        onHand: 10,
      }),
      createMerchandiseProduct: async () => ({
        productId: "00000000-0000-4000-8000-000000000019",
        variantId: "00000000-0000-4000-8000-000000000018",
        slug: "test-product",
      }),
      inventoryMoves: {
        assess: async () => {
          throw new Error("inventoryMoves.assess is not stubbed");
        },
        assessRegister: async () => {
          throw new Error("inventoryMoves.assessRegister is not stubbed");
        },
        listSales: async () => ({ connected: true, sales: [] }),
        offerAtAuction: async () => {
          throw new Error("inventoryMoves.offerAtAuction is not stubbed");
        },
        offerRegisterAtAuction: async () => {
          throw new Error("inventoryMoves.offerRegisterAtAuction is not stubbed");
        },
      },
      merchandiseCatalogue: {
        updateProduct: async () => ({ version: "2026-01-01T00:00:00.000Z" }),
        setProductArchived: async () => ({ version: "2026-01-01T00:00:00.000Z" }),
        addVariant: async () => ({ variantId: "00000000-0000-4000-8000-000000000018" }),
        updateVariant: async () => ({ variantId: "00000000-0000-4000-8000-000000000018" }),
        setVariantArchived: async () => ({ variantId: "00000000-0000-4000-8000-000000000018" }),
      },
      artworkCatalogue: {
        createArtwork: async () => ({
          artworkId: "00000000-0000-4000-8000-000000000021",
          slug: "test-artwork",
          version: "2026-01-01T00:00:00.000Z",
          refreshesArt: false,
        }),
        updateArtwork: async () => ({ version: "2026-01-01T00:00:00.000Z", refreshesArt: false }),
        setPrice: async () => ({ version: "2026-01-01T00:00:00.000Z", refreshesArt: false }),
        setVisibility: async () => ({
          version: "2026-01-01T00:00:00.000Z",
          state: "live" as const,
          refreshesArt: false,
        }),
        applyBulkVisibility: async (input) => ({
          results: input.artworkIds.map((artworkId) => ({
            artworkId,
            outcome: "changed" as const,
          })),
          refreshesArt: false,
        }),
      },
      editionRuns: {
        setApart: {
          setApart: async () => ({
            artworkId: "00000000-0000-4000-8000-000000000002",
            slug: "print-no-3",
            version: "2026-01-01T00:00:00.000Z",
          }),
          returnToRun: async () => ({
            artworkId: "00000000-0000-4000-8000-000000000001",
            version: "2026-01-01T00:00:00.000Z",
          }),
        },
        printsFromOriginal: {
          recordIn: async () => ({
            artworkId: "00000000-0000-4000-8000-000000000001",
            slug: "prints",
            version: "2026-01-01T00:00:00.000Z",
            editionCount: 0,
          }),
          create: async () => ({
            artworkId: "00000000-0000-4000-8000-000000000001",
            slug: "prints",
            version: "2026-01-01T00:00:00.000Z",
            editionCount: 0,
          }),
        },
        runs: {
          record: async () => 0,
          replace: async () => ({ version: "2026-01-01T00:00:00.000Z" }),
        },
        facts: {
          apply: async () => "2026-01-01T00:00:00.000Z",
          save: async (input) => ({
            factsVersion: "2026-01-01T00:00:00.000Z",
            confirmed: input.confirmed,
          }),
          correct: async () => ({
            factsVersion: "2026-01-01T00:00:00.000Z",
            confirmed: true,
            affectedOrders: 0,
          }),
          setForRuns: async (input) => ({
            results: input.artworkIds.map((artworkId) => ({
              artworkId,
              outcome: "changed" as const,
            })),
          }),
        },
        stock: {
          apply: async () => ({
            batchId: "",
            firstStockRef: 1,
            quantity: 0,
            buyerCount: 0,
            artistCount: 0,
            laxCount: 0,
            heldForBuyerCount: 0,
            laxPrintsOnSale: 0,
          }),
          // No collector here: the collector's part (10 / 10 / 4 from an empty run) is held by LAX.
          add: async (input) => {
            const { parts } = apportionOpenPrints(
              DEFAULT_OPEN_RATIO,
              NO_OPEN_PRINTS,
              input.batch.quantity,
            );
            return {
              batchId: "00000000-0000-4000-8000-000000000030",
              firstStockRef: 1,
              quantity: input.batch.quantity,
              buyerCount: 0,
              artistCount: parts.artist,
              laxCount: parts.lax + parts.buyer,
              heldForBuyerCount: parts.buyer,
              laxPrintsOnSale: parts.buyer + parts.lax,
            };
          },
        },
        listings: {
          createProofListing: async () => ({
            artworkId: "00000000-0000-4000-8000-000000000031",
            slug: "test-artwork-artists-proof",
            version: "2026-01-01T00:00:00.000Z",
          }),
          createCompanionListing: async (input) => ({
            artworkId: "00000000-0000-4000-8000-000000000032",
            slug: input.slug,
            version: "2026-01-01T00:00:00.000Z",
          }),
        },
      },
      printFulfilment: {
        pickAndPack: {
          forOrder: async (orderId) => ({ orderId, lines: [] }),
        },
        confirm: {
          confirm: async () => ({
            outcome: "confirmed" as const,
            label: "7/24",
            certificate: {
              status: "none" as const,
              certificateId: null,
              note: null,
              issuedAt: null,
            },
          }),
        },
        swap: {
          swap: async () => ({
            label: "9/24",
            previousLabel: "7/24",
            payoutMoved: false,
            buyerNotified: false,
          }),
        },
        certificates: {
          listToSend: async () => ({ items: [] }),
          markSent: async () => ({ issuedAt: "2026-01-01T00:00:00.000Z" }),
          approveHorsCommerce: async () => ({
            approvedAt: "2026-01-01T00:00:00.000Z",
            approvedBy: "staff-1",
          }),
        },
      },
      artistCatalogue: {
        createArtist: async () => ({
          artistId: "00000000-0000-4000-8000-000000000020",
          slug: "test-artist",
        }),
        setArtistArchived: async (input) => ({
          artistId: input.artistId,
          archived: input.archived,
          refreshesArt: false,
        }),
      },
      artCache: { invalidateEditorial: async () => {}, invalidateCatalogue: async () => {} },
      deliveryRegions: createDeliveryRegionsService({
        uow: { run: () => Promise.reject(new Error("No delivery regions store in this test")) },
        reader: { read: async () => testDeliveryRegionsState() },
        clock: { now: () => new Date() },
      }),
      deliveryQuotes: createDeliveryQuoteStaffService({
        uow: { run: () => Promise.reject(new Error("No delivery quote store in this test")) },
        reader: { list: async () => [], waitingCount: async () => 0 },
        orders: { release: async () => {} },
        clock: { now: () => new Date() },
      }),
      exportPaymentEnabled: false,
      homeCover: {
        read: async () => ({ cover: null, minimumWidth: HOME_COVER_MIN_WIDTH }),
        searchPictures: async () => ({ items: [] }),
        save: () => Promise.reject(new Error("No home cover store in this test")),
        clear: () => Promise.reject(new Error("No home cover store in this test")),
      },
      homeFeatures: createHomeFeaturesService({
        uow: { run: () => Promise.reject(new Error("No featured lists store in this test")) },
        lists: {
          list: async () => ({
            featured_prints: [],
            featured_artists: [],
            featured_categories: [],
          }),
          searchCandidates: async () => [],
        },
        clock: { now: () => new Date() },
      }),
      editionFraming: createEditionFramingService({
        uow: { run: () => Promise.reject(new Error("No edition framing store in this test")) },
      }),
      framing: createFramingService({
        uow: { run: () => Promise.reject(new Error("No framing catalogue store in this test")) },
        lists: { list: async () => ({ items: [] }) },
      }),
      requestRefund: async () => ({
        refundId: "00000000-0000-4000-8000-000000000012",
        framingRefundPence: 0,
        status: "pending" as const,
      }),
      retryRefund: async () => ({
        refundId: "00000000-0000-4000-8000-000000000012",
        status: "pending" as const,
      }),
      retryCheckoutCleanup: async () => ({
        orderId: "00000000-0000-4000-8000-000000000013",
        status: "pending_payment" as const,
      }),
      markRefundSettledOutside: async () => ({
        refundId: "00000000-0000-4000-8000-000000000012",
        status: "succeeded" as const,
      }),
      markRefundReplaced: async () => ({
        refundId: "00000000-0000-4000-8000-000000000012",
        status: "cancelled" as const,
      }),
      reviewPayoutRefund: async () => ({
        payoutId: "00000000-0000-4000-8000-000000000016",
        status: "due",
        refundedPence: 0,
        netPence: 0,
        cancelled: false,
        owedBack: false,
        held: false,
      }),
      advanceReturn: async () => ({
        returnId: "00000000-0000-4000-8000-000000000013",
        status: "in_transit" as const,
      }),
      markPayoutPaid: async () => ({
        payoutId: "00000000-0000-4000-8000-000000000016",
        status: "paid" as const,
      }),
      saleFees: {
        approveFee: async () => ({
          feeId: "00000000-0000-4000-8000-000000000017",
          status: "approved" as const,
        }),
      },
      stockHolds: {
        releaseHold: async () => ({
          holdId: "00000000-0000-4000-8000-000000000013",
          status: "released",
        }),
      },
      thirdPartySales: {
        recordSale: async () => ({
          saleId: "00000000-0000-4000-8000-000000000014",
          status: "draft",
        }),
      },
      gallerySales: {
        recordSale: async () => GALLERY_SALE_RESULT,
        markPaidInFull: async () => ({
          ...GALLERY_SALE_RESULT,
          status: "sold",
          printLabel: "7/24",
        }),
        cancelReserved: async () => ({ ...GALLERY_SALE_RESULT, status: "cancelled" }),
      },
      originalSales: {
        createReservation: async () => ({
          originalSaleId: "00000000-0000-4000-8000-000000000015",
          status: "reserved",
        }),
        issueInvoice: async () => ({
          originalSaleId: "00000000-0000-4000-8000-000000000015",
          status: "invoiced" as const,
          invoiceIssuer: "stripe" as const,
          stripeInvoiceId: "in_test",
          hostedInvoiceUrl: null,
        }),
        completePaidAndAssign: async () => ({
          originalSaleId: "00000000-0000-4000-8000-000000000015",
          status: "assigned" as const,
        }),
      },
      linkArtistIdentity: async () => ({
        artistId: "00000000-0000-4000-8000-000000000020",
        identitySubjectId: "artist-subject",
      }),
      unlinkArtistIdentity: async () => ({
        artistId: "00000000-0000-4000-8000-000000000020",
      }),
      updateArtistSeo: async (artistId) => artistId === "00000000-0000-4000-8000-000000000020",
      shopMediaUpload: null,
    },
    payeeConnect: {
      getClientConfig: () => ({ publishableKey: null, connectConfigured: false }),
      getStatusForSubject: async () => ({
        accountLinked: false,
        chargesEnabled: false,
        payoutsEnabled: false,
        requirementsCurrentlyDue: [],
        disabledReason: null,
        ready: false,
      }),
      ensureAccountForSubject: async () => ({ stripeAccountId: "acct_test" }),
      createOnboardingLinkForSubject: async () => ({
        url: "https://connect.stripe.com/setup/test",
        expiresAt: new Date().toISOString(),
      }),
      createAccountSessionForSubject: async () => ({ clientSecret: "acct_sess_test" }),
    },
    stripeConnectWebhook: {
      webhookSecret: undefined,
      verifyWebhook: () => {
        throw new Error("Stripe Connect webhook not configured in tests");
      },
      syncAccount: async () => "ignored" as const,
    },
    editorial: null,
    portal: {
      artistApplications: { hasApplication: async () => false },
      portalOwnership: {
        listOwnedEditions: async () => [],
        listSaleAuthority: async () => [],
        createSaleAuthorityRequest: async () => ({
          requestId: "00000000-0000-4000-8000-000000000004",
          status: "pending" as const,
        }),
        listSaleAuthorityRequests: async () => [],
        withdrawSaleAuthorityRequest: async (_subject: string, requestId: string) => ({
          requestId,
          status: "cancelled" as const,
        }),
        listPayouts: async () => [],
        listDocuments: async () => [],
        listCollection: async () => [],
        listEnquiries: async () => [],
      },
      portalSales: {
        listSales: async () => [],
      },
      portalArtist: {
        getLinkedArtist: async () => null,
        listArtworks: async () => [],
        listSales: async () => [],
      },
      laxPortfolio: {
        getPortfolio: async () => ({ items: [], partial: true }),
        getMoney: async () => ({ entries: [], partial: true }),
      },
      portalFavorites: {
        listSavedArtworks: async () => [],
        saveArtwork: async () => "saved",
        unsaveArtwork: async () => "removed",
        listFollowedArtists: async () => [],
        followArtist: async () => "followed",
        unfollowArtist: async () => "removed",
      },
    },
    ...overrides,
  };
}

/** A Sync health service with nothing recorded: Zoho off, nothing queued, no drift. */
export function createTestZohoSyncHealth(
  overrides: Partial<ConstructorParameters<typeof ZohoSyncHealthService>[0]> = {},
): ZohoSyncHealthService {
  const none = async () => ({ rows: [], total: 0 });
  return new ZohoSyncHealthService({
    health: { read: async () => null },
    inboundRuns: { latestNightlyRun: async () => null },
    listingRuns: { latestRun: async () => null },
    outbound: { stats: async () => ({ depth: 0, oldestPendingAt: null, deadLettered: 0 }) },
    drift: {
      counts: async () => ({
        registerWithoutProduct: 0,
        productsWithoutRegister: 0,
        statusMismatches: 0,
      }),
      registerWithoutProduct: none,
      productsWithoutRegister: none,
      statusMismatches: none,
    },
    ...overrides,
  });
}
