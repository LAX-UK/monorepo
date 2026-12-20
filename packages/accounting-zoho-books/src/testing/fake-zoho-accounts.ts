import { createHash, randomBytes } from "node:crypto";
import type { TransportRequest, TransportResponse, ZohoTransport } from "../ports.js";

export interface FakeZohoAccountsOptions {
  readonly clientId: string;
  readonly clientSecret: string;
  readonly redirectUri: string;
  /** The Books organisations the person who authorises has access to. */
  readonly organisations: readonly { readonly organization_id: string; readonly name: string }[];
  /** Leave the refresh token out of the code exchange, as Zoho does without offline access. */
  readonly withholdRefreshToken?: boolean;
}

const ACCOUNTS_HOST = "accounts.zoho.eu";
const BOOKS_HOST = "books.zoho.eu";

/**
 * A stand-in for Zoho's EU accounts server and the Books organisations list, for testing the
 * connect flow without a network. It checks what the real one checks (client id and secret,
 * redirect URI, a code that is used once, a bearer token on the organisations call) and answers
 * with the real reply shapes, including HTTP 200 with `{"error": ...}`. A request to any other
 * host fails the test: nothing is ever sent anywhere else.
 */
export class FakeZohoAccountsHost implements ZohoTransport {
  readonly requests: TransportRequest[] = [];
  /** Every token the fake has handed out, so a test can search logs and storage for them. */
  readonly issuedAccessTokens: string[] = [];
  readonly issuedRefreshTokens: string[] = [];
  /** Each unused code, with the PKCE challenge it was granted for (if the request had one). */
  private readonly codes = new Map<string, string | null>();

  constructor(private readonly options: FakeZohoAccountsOptions) {}

  /**
   * What Zoho sends the browser back with after the person approves. Pass the consent URL's
   * `code_challenge` and the exchange then needs the matching `code_verifier`, as Zoho does.
   */
  grantCode(codeChallenge?: string | null): string {
    const code = `1000.${randomBytes(12).toString("hex")}.${randomBytes(12).toString("hex")}`;
    this.codes.set(code, codeChallenge ?? null);
    return code;
  }

  async send(request: TransportRequest): Promise<TransportResponse> {
    this.requests.push(request);
    const url = new URL(request.url);
    if (url.protocol !== "https:") throw new Error(`FakeZohoAccountsHost: not https ${url.host}`);
    if (url.hostname === ACCOUNTS_HOST && url.pathname === "/oauth/v2/token") {
      return this.exchange(request);
    }
    if (url.hostname === BOOKS_HOST && url.pathname === "/api/v3/organizations") {
      return this.organisations(request);
    }
    throw new Error(
      `FakeZohoAccountsHost: unexpected ${request.method} ${url.host}${url.pathname}`,
    );
  }

  private exchange(request: TransportRequest): TransportResponse {
    const form = new URLSearchParams(request.body ?? "");
    const { clientId, clientSecret, redirectUri, withholdRefreshToken } = this.options;
    if (
      request.method !== "POST" ||
      form.get("grant_type") !== "authorization_code" ||
      form.get("client_id") !== clientId ||
      form.get("client_secret") !== clientSecret ||
      form.get("redirect_uri") !== redirectUri
    ) {
      return reply(200, { error: "invalid_client" });
    }
    const code = form.get("code") ?? "";
    const challenge = this.codes.get(code);
    if (challenge === undefined) return reply(200, { error: "invalid_code" });
    this.codes.delete(code);
    if (
      challenge !== null &&
      createHash("sha256")
        .update(form.get("code_verifier") ?? "")
        .digest("base64url") !== challenge
    ) {
      return reply(200, { error: "invalid_code" });
    }
    const accessToken = `1000.${randomBytes(12).toString("hex")}.${randomBytes(12).toString("hex")}`;
    this.issuedAccessTokens.push(accessToken);
    const body: Record<string, unknown> = {
      access_token: accessToken,
      scope: "ZohoBooks.contacts.ALL",
      api_domain: "https://www.zohoapis.eu",
      token_type: "Bearer",
      expires_in: 3600,
    };
    if (!withholdRefreshToken) {
      const refreshToken = `1000.${randomBytes(12).toString("hex")}.${randomBytes(12).toString("hex")}`;
      this.issuedRefreshTokens.push(refreshToken);
      body.refresh_token = refreshToken;
    }
    return reply(200, body);
  }

  private organisations(request: TransportRequest): TransportResponse {
    const token = request.headers.authorization?.replace(/^Zoho-oauthtoken /, "");
    if (request.method !== "GET" || !token || !this.issuedAccessTokens.includes(token)) {
      return reply(401, { code: 57, message: "You are not authorized to perform this operation" });
    }
    return reply(200, { code: 0, message: "success", organizations: this.options.organisations });
  }
}

function reply(status: number, body: unknown): TransportResponse {
  return { status, headers: {}, body: JSON.stringify(body) };
}
