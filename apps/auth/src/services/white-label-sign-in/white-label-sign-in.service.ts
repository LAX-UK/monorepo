import { AUCTIONS_PLATFORM_TEXT_MAX } from "@auction/identity-contracts";
import { buildAtgSsoClaims } from "./white-label-sign-in.claims.js";
import type { AtgSsoConfig } from "./white-label-sign-in.config.js";
import { parseAllowedLogoutUrl, parseAuthoriseParams } from "./white-label-sign-in.params.js";
import type {
  Clock,
  WhiteLabelBidderReader,
  WhiteLabelBrowserSignOut,
  WhiteLabelSessionReader,
  WhiteLabelSubjectReader,
  WhiteLabelTokenSigner,
} from "./white-label-sign-in.ports.js";
import {
  type BidContinueReason,
  bidContinueUrl,
  bidSuspendedUrl,
  platformSignInUrl,
} from "./white-label-sign-in.redirects.js";

/** What happened, for logs and metrics. Never carries the token. */
export type AuthoriseStep = BidContinueReason | "suspended" | "token_issued";

export type AuthoriseOutcome =
  | { kind: "rejected"; reason: "tenant" | "redirect_url" | "return_url" }
  | { kind: "unavailable" }
  | { kind: "redirect"; location: string; step: AuthoriseStep; subjectId?: string };

export type LogoutOutcome =
  | { kind: "rejected" }
  | { kind: "failed" }
  | { kind: "redirect"; location: string; setCookies: string[] };

export type WhiteLabelSignInDeps = {
  config: AtgSsoConfig;
  sessions: WhiteLabelSessionReader;
  subjects: WhiteLabelSubjectReader;
  bidders: WhiteLabelBidderReader;
  signer: WhiteLabelTokenSigner;
  signOut: WhiteLabelBrowserSignOut;
  now: Clock;
};

function isPlatformEmail(email: string): boolean {
  return email.length > 0 && email.length <= AUCTIONS_PLATFORM_TEXT_MAX;
}

/**
 * Signs a LAX user in to the white-label auction site. Identity decides who the person is and
 * whether their email is confirmed; Bid supplies the bidder details. Anything short of a
 * complete, confirmed, usable account goes to Bid's continue page with the reason.
 */
export class WhiteLabelSignInService {
  constructor(private readonly deps: WhiteLabelSignInDeps) {}

  async authorise(
    query: Record<string, string | undefined>,
    headers: Headers,
  ): Promise<AuthoriseOutcome> {
    const { config } = this.deps;
    const parsed = parseAuthoriseParams(query, config);
    if (!parsed.ok) return { kind: "rejected", reason: parsed.reason };
    const { params } = parsed;
    const toBid = (step: BidContinueReason, subjectId?: string): AuthoriseOutcome => ({
      kind: "redirect",
      step,
      location: bidContinueUrl(config, params, step),
      ...(subjectId ? { subjectId } : {}),
    });

    const session = await this.deps.sessions.current(headers);
    const subject = session ? await this.deps.subjects.find(session.subjectId) : null;
    if (!session || !subject) return toBid("sign_in");
    const { subjectId } = session;
    if (!subject.usable) return toBid("unavailable", subjectId);
    // The platform matches people by email, so it only ever gets a confirmed one.
    if (!subject.emailVerified) return toBid("email_unverified", subjectId);
    const email = subject.email.trim();
    if (!isPlatformEmail(email)) return toBid("email_unusable", subjectId);

    let bidder: Awaited<ReturnType<WhiteLabelBidderReader["read"]>>;
    try {
      bidder = await this.deps.bidders.read(subjectId);
    } catch {
      return { kind: "unavailable" };
    }
    if (bidder.status === "suspended") {
      return { kind: "redirect", step: "suspended", subjectId, location: bidSuspendedUrl(config) };
    }
    if (bidder.status === "details_required") return toBid("details", subjectId);

    const jwt = this.deps.signer.sign(
      buildAtgSsoClaims({ email, bidder, config, nowMs: this.deps.now() }),
    );
    return {
      kind: "redirect",
      step: "token_issued",
      subjectId,
      location: platformSignInUrl(config, params, jwt),
    };
  }

  /**
   * A plain GET, as the platform's sign-out redirect requires. The return address is checked
   * before anything happens, and only the parsed URL is used.
   */
  async logout(
    query: Record<string, string | undefined>,
    headers: Headers,
  ): Promise<LogoutOutcome> {
    const target = parseAllowedLogoutUrl(query.redirectUrl, this.deps.config);
    if (!target) return { kind: "rejected" };
    const session = await this.deps.sessions.current(headers);
    if (!session) return { kind: "redirect", location: target.href, setCookies: [] };
    const ended = await this.deps.signOut.end(headers, session);
    if (!ended.ok) return { kind: "failed" };
    return { kind: "redirect", location: target.href, setCookies: ended.setCookies };
  }
}
