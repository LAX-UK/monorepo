import "server-only";

import { marketingGranted } from "@/lib/analytics/consent/categories";
import {
  CONSENT_COOKIE_NAME,
  type ConsentSnapshot,
  parseConsentCookie,
} from "@/lib/analytics/consent/cookie";
import { type MetaClickIds, metaConsentHeaders } from "@/lib/analytics/meta-consent-headers";
import { BID_API_AUDIENCE } from "@/lib/bff/config.server";
import { readBidSessionIdFromStore } from "@/lib/bff/session-cookie.server";
import { BidBffTokenService } from "@/lib/bff/token-service.server";
import { BearerUnavailableError } from "@/lib/data/http/bearer-unavailable-error";
import { getServerSessionUser } from "@/lib/data/http/session.server";
import { deriveSsrOriginFromHeaders } from "@/lib/data/http/ssr-origin";
import {
  getActingLegalEntityHeader,
  viewSessionCookieForRequest,
} from "@/lib/legal-entity/acting-context.server";
import { cookies, headers as nextHeaders } from "next/headers";

export type { HeaderBag } from "@/lib/data/http/ssr-origin";
export { deriveSsrOriginFromHeaders } from "@/lib/data/http/ssr-origin";

export type HeaderDecorator = (headers: Headers) => void | Promise<void>;

/** Builds outbound API request headers for SSR (DIP). */
export interface IServerRequestHeaders {
  build(init?: HeadersInit): Promise<Headers>;
}

export class ComposableServerRequestHeaders implements IServerRequestHeaders {
  constructor(private readonly decorators: HeaderDecorator[]) {}

  async build(init?: HeadersInit): Promise<Headers> {
    const headers = new Headers(init);
    for (const decorator of this.decorators) {
      await decorator(headers);
    }
    return headers;
  }
}

export async function deriveSsrOrigin(): Promise<string> {
  const h = await nextHeaders();
  return deriveSsrOriginFromHeaders({
    get: (name) => h.get(name),
  });
}

/** Longest a request waits for the session's API token before it is treated as unavailable. */
const DEFAULT_TOKEN_WAIT_MS = 4_000;

export type BearerOptions = {
  /** A token the API just refused (see `sendWithSsrKeyRetry`): it is replaced, never added again. */
  rejected?: string;
  /**
   * Fail with {@link BearerUnavailableError} instead of sending the request without a token, for
   * calls that only make sense as the signed-in person.
   */
  required?: boolean;
  /** Longest wait for the token when it is required. */
  tokenWaitMs?: number;
  /** Told how the token read went, for diagnostics. */
  observe?: (read: { tokenSent: boolean; tokenWaitMs: number }) => void;
};

function withDeadline<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new BearerUnavailableError("token_timeout")), ms);
  });
  return Promise.race([work, deadline]).finally(() => clearTimeout(timer));
}

/**
 * Adds the session's cached resource token. Unless {@link BearerOptions.required}, a failure
 * leaves the request anonymous (the API remains the authorization boundary) and is logged.
 */
export function withBidApiBearer(options: BearerOptions = {}): HeaderDecorator {
  return async (headers) => {
    const startedAt = Date.now();
    const report = (tokenSent: boolean) =>
      options.observe?.({ tokenSent, tokenWaitMs: Date.now() - startedAt });
    const sessionId = readBidSessionIdFromStore(await cookies());
    if (!sessionId) {
      report(false);
      if (options.required) throw new BearerUnavailableError("no_session");
      return;
    }
    try {
      const tokens = new BidBffTokenService();
      const scopes = "bid.read bid.write";
      const read =
        options.rejected === undefined
          ? tokens.resourceToken(sessionId, BID_API_AUDIENCE, scopes)
          : tokens.resourceToken(sessionId, BID_API_AUDIENCE, scopes, {
              replacing: options.rejected,
            });
      const resource = options.required
        ? await withDeadline(read, options.tokenWaitMs ?? DEFAULT_TOKEN_WAIT_MS)
        : await read;
      headers.set("Authorization", `Bearer ${resource.token}`);
      report(true);
    } catch (error) {
      report(false);
      console.warn("[api-token] could not get the session's API token", {
        error: error instanceof Error ? error.name : "unknown",
        tokenWaitMs: Date.now() - startedAt,
      });
      if (options.required) {
        throw error instanceof BearerUnavailableError
          ? error
          : new BearerUnavailableError("token_error", { cause: error });
      }
    }
  };
}

export function withOrigin(deriveOrigin: () => Promise<string> = deriveSsrOrigin): HeaderDecorator {
  return async (headers) => {
    if (!headers.has("Origin")) {
      headers.set("Origin", await deriveOrigin());
    }
  };
}

export function withActingLegalEntity(): HeaderDecorator {
  return async (headers) => {
    const user = await getServerSessionUser();
    // Nobody is signed in, so there are no accounts to look up (and nothing to fail or log).
    if (!user) return;
    const acting = await getActingLegalEntityHeader(user.role ?? null, user.staffRoles);
    for (const [k, v] of Object.entries(acting)) {
      if (!headers.has(k)) headers.set(k, v);
    }
  };
}

/** Carries the staff "view as client" session cookie (that cookie only) to the API, which validates it. */
export function withViewSessionCookie(): HeaderDecorator {
  return async (headers) => {
    // From the same cookie value as the acting header, so a duplicated cookie is resolved once.
    const cookie = await viewSessionCookieForRequest();
    if (cookie) headers.set("Cookie", cookie);
  };
}

export function withConsent(
  snapshot: ConsentSnapshot | null,
  clickIds: MetaClickIds = {},
): HeaderDecorator {
  return (headers) => {
    if (!snapshot) return;
    headers.set("x-lax-consent-marketing", marketingGranted(snapshot) ? "1" : "0");
    headers.set("x-lax-consent-analytics", snapshot.analytics ? "1" : "0");
    for (const [name, value] of Object.entries(metaConsentHeaders(snapshot, clickIds))) {
      headers.set(name, value);
    }
  };
}

export function withConsentFromCookie(): HeaderDecorator {
  return async (headers) => {
    const jar = await cookies();
    const raw = jar.get(CONSENT_COOKIE_NAME)?.value;
    const snapshot = raw ? parseConsentCookie(raw) : null;
    withConsent(snapshot, {
      fbp: jar.get("_fbp")?.value,
      fbc: jar.get("_fbc")?.value,
    })(headers);
  };
}

export type BuildAuthedSsrHeadersOptions = {
  skipActingLegalEntityHeader?: boolean;
  /** When set, skips reading consent from cookies. */
  consent?: ConsentSnapshot | null;
  init?: HeadersInit;
  /** A Bearer token the API refused; the headers carry its replacement. */
  rejectedBearer?: string;
  /** See {@link BearerOptions}. */
  requireBearer?: boolean;
  observeBearer?: BearerOptions["observe"];
};

/** Resource Bearer + Origin (+ optional acting LE + consent) for authenticated SSR API calls. */
export async function buildAuthedSsrHeaders(
  options: BuildAuthedSsrHeadersOptions = {},
): Promise<Headers> {
  // The view session travels on every API call, whether or not the acting header is sent: the API
  // uses it only with a matching entity and validates the actor and expiry itself.
  const decorators: HeaderDecorator[] = [
    withBidApiBearer({
      ...(options.rejectedBearer !== undefined ? { rejected: options.rejectedBearer } : {}),
      ...(options.requireBearer ? { required: true } : {}),
      ...(options.observeBearer ? { observe: options.observeBearer } : {}),
    }),
    withOrigin(),
    withViewSessionCookie(),
  ];
  if (options.consent !== undefined) {
    decorators.push(withConsent(options.consent));
  } else {
    decorators.push(withConsentFromCookie());
  }
  if (!options.skipActingLegalEntityHeader) {
    decorators.push(withActingLegalEntity());
  }
  return new ComposableServerRequestHeaders(decorators).build(options.init);
}

/** Cookie + Origin only (no acting LE). */
export async function buildBaseSsrHeaders(init?: HeadersInit): Promise<Headers> {
  const opts: BuildAuthedSsrHeadersOptions = {
    skipActingLegalEntityHeader: true,
    consent: null,
  };
  if (init !== undefined) opts.init = init;
  return buildAuthedSsrHeaders(opts);
}
