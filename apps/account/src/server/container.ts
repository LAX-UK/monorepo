import type { TokenEndpoint } from "@auction/identity-rp";
import { type AccountCookiePolicy, accountCookiePolicy } from "../lib/session-cookie";
import { completeAccountLogin } from "./application/complete-account-login";
import { startAccountLogin } from "./application/start-account-login";
import { createVisitorSignInGuard } from "./application/visitor-sign-in-guard";
import type { LaxAccountConfig } from "./config";
import { loadLaxAccountConfig } from "./config";
import { buildOfferedProductHrefs } from "./domain/account-products.vm";
import { type OfferedProducts, resolveOfferedProducts } from "./domain/offered-products";
import { createAccountTokenEndpoint } from "./infrastructure/account-token-endpoint";
import { createExchangeResourceTokenProvider } from "./infrastructure/exchange-resource-token-provider";
import { createIssuerAccountIdentityGateway } from "./infrastructure/issuer-account-identity-gateway";
import { createIssuerDataExportGateway } from "./infrastructure/issuer-data-export-gateway";
import { createIssuerSecurityFactsReader } from "./infrastructure/issuer-security-facts-reader";
import { createMemorySessionStore } from "./infrastructure/memory-session-store";
import { createProductAlertPreferencesGateway } from "./infrastructure/product-alert-preferences-gateway";
import { createProductPortfolioGateway } from "./infrastructure/product-portfolio-gateway";
import { createRedisSessionStore } from "./infrastructure/redis-session-store";
import { createShopSellingGateway } from "./infrastructure/shop-selling-gateway";
import {
  createMemoryVisitorLimitStore,
  createRedisBackedVisitorLimitStore,
} from "./infrastructure/visitor-limit-store";
import type { AccountIdentityGateway } from "./ports/account-identity-gateway";
import type { AlertPreferencesGateway } from "./ports/alert-preferences-gateway";
import type { DataExportGateway } from "./ports/data-export-gateway";
import type { PortfolioGateway } from "./ports/portfolio-gateway";
import type { SecurityFactsReader } from "./ports/security-facts-reader";
import type { SellingGateway } from "./ports/selling-gateway";
import type { SessionStore } from "./ports/session-store";

export type LaxAccountContainer = {
  config: LaxAccountConfig;
  /** The products live in this environment, resolved once from the explicit setting. */
  offered: OfferedProducts;
  /** The home page of each offered product, for copy that links a product's first mention. */
  productHrefs: ReturnType<typeof buildOfferedProductHrefs>;
  cookies: AccountCookiePolicy;
  sessions: SessionStore;
  /** Per-visitor budgets for the sign-in routes. */
  visitorSignIn: ReturnType<typeof createVisitorSignInGuard>;
  tokenEndpoint: TokenEndpoint;
  securityFacts: SecurityFactsReader;
  identity: AccountIdentityGateway;
  dataExports: DataExportGateway;
  portfolio: PortfolioGateway;
  selling: SellingGateway;
  alerts: AlertPreferencesGateway;
  startAccountLogin: typeof startAccountLogin;
  completeAccountLogin: typeof completeAccountLogin;
};

const PORTFOLIO_TOKEN_EXCHANGE_TIMEOUT_MS = 3_000;

let cached: LaxAccountContainer | null = null;

function createSessionStore(config: LaxAccountConfig): SessionStore {
  if (config.NODE_ENV === "test") return createMemorySessionStore();
  return createRedisSessionStore({
    redisUrl: config.redisUrl,
    encryptionKey: config.sessionEncryptionKey,
  });
}

export function createLaxAccountContainer(config: LaxAccountConfig): LaxAccountContainer {
  const offered = resolveOfferedProducts(config.offeredProducts);
  const sessions = createSessionStore(config);
  const tokens = createExchangeResourceTokenProvider({
    // A shorter limit than sign-in's: a slow issuer must not stall a page that reads products.
    tokenEndpoint: createAccountTokenEndpoint(config, PORTFOLIO_TOKEN_EXCHANGE_TIMEOUT_MS),
    sessions,
    sessionTtlSeconds: config.sessionTtlSeconds,
  });
  return {
    config,
    offered,
    productHrefs: buildOfferedProductHrefs(config, offered.products),
    cookies: accountCookiePolicy(config.publicOrigin),
    sessions,
    visitorSignIn: createVisitorSignInGuard(
      config.NODE_ENV === "test"
        ? createMemoryVisitorLimitStore()
        : createRedisBackedVisitorLimitStore(config.redisUrl),
    ),
    tokenEndpoint: createAccountTokenEndpoint(config),
    securityFacts: createIssuerSecurityFactsReader(config),
    identity: createIssuerAccountIdentityGateway(config),
    dataExports: createIssuerDataExportGateway(config),
    portfolio: createProductPortfolioGateway({
      offered: offered.sources,
      apiUrls: {
        ...(config.bidApiUrl ? { bid: config.bidApiUrl } : {}),
        ...(offered.sources.includes("shop") && config.shopApiUrl
          ? { shop: config.shopApiUrl }
          : {}),
      },
      tokens,
    }),
    // Shop not offered means no API to ask: its reads answer "off".
    selling: createShopSellingGateway({
      apiUrl: offered.sources.includes("shop") ? config.shopApiUrl : undefined,
      tokens,
    }),
    alerts: createProductAlertPreferencesGateway({
      offered: offered.sources,
      apiUrls: {
        ...(config.bidApiUrl ? { bid: config.bidApiUrl } : {}),
        ...(offered.sources.includes("shop") && config.shopApiUrl
          ? { shop: config.shopApiUrl }
          : {}),
      },
      tokens,
    }),
    startAccountLogin,
    completeAccountLogin,
  };
}

export function getLaxAccountContainer(): LaxAccountContainer {
  if (!cached) cached = createLaxAccountContainer(loadLaxAccountConfig());
  return cached;
}
