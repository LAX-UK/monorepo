import {
  ACCESS_TOKEN_TTL_SECONDS,
  type LaxResourceId,
  type ProductScope,
  REGISTERED_OIDC_CLIENTS,
  REGISTERED_OIDC_CLIENT_IDS,
  type RegisteredOidcClientId,
  findLaxResourceByUri,
} from "@auction/identity-contracts";

export const TOKEN_EXCHANGE_GRANT_TYPE = "urn:ietf:params:oauth:grant-type:token-exchange" as const;
export const ACCESS_TOKEN_TYPE = "urn:ietf:params:oauth:token-type:access_token" as const;
export const ID_TOKEN_TYPE = "urn:ietf:params:oauth:token-type:id_token" as const;
export const JWT_TOKEN_TYPE = "urn:ietf:params:oauth:token-type:jwt" as const;

export type TokenExchangeErrorCode =
  | "invalid_request"
  | "invalid_client"
  | "invalid_scope"
  | "invalid_target"
  | "server_error";

/** Why a refusal is worth telling apart in metrics, beyond its OAuth code. */
export type TokenExchangeRefusalReason = "session_ended";

export class TokenExchangeError extends Error {
  constructor(
    readonly code: TokenExchangeErrorCode,
    message: string,
    readonly reason?: TokenExchangeRefusalReason,
  ) {
    super(message);
    this.name = "TokenExchangeError";
  }
}

export type VerifiedSubjectToken = {
  subject: string;
  sid?: string;
  acr?: string;
  authTime?: number;
};

export type TokenExchangePorts = {
  verifySubjectToken(input: {
    token: string;
    tokenType: typeof ACCESS_TOKEN_TYPE | typeof ID_TOKEN_TYPE | typeof JWT_TOKEN_TYPE;
    expectedAudience: RegisteredOidcClientId;
  }): Promise<VerifiedSubjectToken | null>;
  isSubjectActive(subject: string): Promise<boolean>;
  /** True while the sign-in `sid` names is still live and belongs to `subject`. */
  isSessionLive(input: { sid: string; subject: string }): Promise<boolean>;
  signAccessToken(input: {
    subject: string;
    sid?: string;
    audience: LaxResourceId;
    scopes: readonly ProductScope[];
    acr?: string;
    authTime?: number;
  }): Promise<string>;
};

export type TokenExchangeResult = {
  access_token: string;
  issued_token_type: typeof ACCESS_TOKEN_TYPE;
  token_type: "Bearer";
  expires_in: typeof ACCESS_TOKEN_TTL_SECONDS;
  scope?: string;
};

export function resolveTokenExchangePolicy(input: {
  clientId: RegisteredOidcClientId;
  resource: string;
  scope?: string | undefined;
}): { audience: LaxResourceId; scopes: ProductScope[] } {
  const client = REGISTERED_OIDC_CLIENTS[input.clientId];
  const resource = findLaxResourceByUri(input.resource);
  if (!resource || !client.allowedResources.includes(resource.id)) {
    throw new TokenExchangeError("invalid_target", "The requested resource is not allowed");
  }

  const requested = (input.scope ?? "").split(/\s+/).filter(Boolean) as ProductScope[];
  if (requested.length === 0) {
    throw new TokenExchangeError("invalid_scope", "At least one product scope is required");
  }
  if (new Set(requested).size !== requested.length) {
    throw new TokenExchangeError("invalid_scope", "The requested scope contains duplicates");
  }
  if (
    requested.some(
      (scope) => !resource.allowedScopes.includes(scope) || !client.allowedScopes.includes(scope),
    )
  ) {
    throw new TokenExchangeError("invalid_scope", "The requested scope is not allowed");
  }
  return { audience: resource.id, scopes: requested };
}

/**
 * Browser products always hold tokens issued with a sign-in (`sid`), so a token without one is
 * not one of theirs and is refused. Other clients (staff admin, art, shop, mobile) may still
 * present one; those are counted through `onSessionlessToken` so they can be tightened later.
 */
const SESSION_BOUND_CLIENTS: ReadonlySet<RegisteredOidcClientId> = new Set([
  REGISTERED_OIDC_CLIENT_IDS.LAX_BID_WEB,
  REGISTERED_OIDC_CLIENT_IDS.LAX_ACCOUNT_WEB,
]);

export class TokenExchangeService {
  constructor(
    private readonly ports: TokenExchangePorts,
    private readonly options: {
      onSessionlessToken?: (clientId: RegisteredOidcClientId) => void;
    } = {},
  ) {}

  async exchange(input: {
    clientId: RegisteredOidcClientId;
    subjectToken: string;
    subjectTokenType: string;
    resource: string;
    scope?: string | undefined;
  }): Promise<TokenExchangeResult> {
    if (
      input.subjectTokenType !== ACCESS_TOKEN_TYPE &&
      input.subjectTokenType !== ID_TOKEN_TYPE &&
      input.subjectTokenType !== JWT_TOKEN_TYPE
    ) {
      throw new TokenExchangeError("invalid_request", "Unsupported subject_token_type");
    }

    const policy = resolveTokenExchangePolicy(input);
    const verified = await this.ports.verifySubjectToken({
      token: input.subjectToken,
      tokenType: input.subjectTokenType,
      expectedAudience: input.clientId,
    });
    if (!verified || !(await this.ports.isSubjectActive(verified.subject))) {
      throw new TokenExchangeError("invalid_request", "The subject token is invalid");
    }
    // A token outlives the sign-in it came from; do not mint from one that has signed out.
    if (verified.sid) {
      if (!(await this.ports.isSessionLive({ sid: verified.sid, subject: verified.subject }))) {
        throw new TokenExchangeError(
          "invalid_request",
          "The subject token is invalid",
          "session_ended",
        );
      }
    } else if (SESSION_BOUND_CLIENTS.has(input.clientId)) {
      throw new TokenExchangeError(
        "invalid_request",
        "The subject token is invalid",
        "session_ended",
      );
    } else {
      this.options.onSessionlessToken?.(input.clientId);
    }

    const accessToken = await this.ports.signAccessToken({
      subject: verified.subject,
      ...(verified.sid ? { sid: verified.sid } : {}),
      ...(verified.acr ? { acr: verified.acr } : {}),
      ...(verified.authTime !== undefined ? { authTime: verified.authTime } : {}),
      audience: policy.audience,
      scopes: policy.scopes,
    });
    return {
      access_token: accessToken,
      issued_token_type: ACCESS_TOKEN_TYPE,
      token_type: "Bearer",
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      ...(policy.scopes.length > 0 ? { scope: policy.scopes.join(" ") } : {}),
    };
  }
}
