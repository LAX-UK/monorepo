import {
  type AuctionsBidderProfile,
  type AuctionsSignInReason,
  isAuctionsPlatformEmail,
} from "@auction/identity-contracts";
import { buildAtgSsoClaims } from "./white-label-sign-in.claims.js";
import type { AtgSsoConfig } from "./white-label-sign-in.config.js";
import { parseAllowedLogoutUrl, parseAuthoriseParams } from "./white-label-sign-in.params.js";
import { decideWhiteLabelAssurance } from "./white-label-sign-in.policy.js";
import {
  type Clock,
  type WhiteLabelAssuranceReader,
  type WhiteLabelBidderReader,
  type WhiteLabelBidderUnavailableCause,
  WhiteLabelBidderUnavailableError,
  type WhiteLabelBrowserSignOut,
  type WhiteLabelSessionReader,
  type WhiteLabelSignInRecorder,
  type WhiteLabelSubjectReader,
  type WhiteLabelSubjectStatus,
  type WhiteLabelTokenSigner,
} from "./white-label-sign-in.ports.js";
import {
  bidContinueUrl,
  bidSignOutFailedUrl,
  bidSuspendedUrl,
  platformSignInUrl,
} from "./white-label-sign-in.redirects.js";

/** What happened, for logs and metrics. Never carries the token. */
export type AuthoriseStep = AuctionsSignInReason | "suspended" | "token_issued";

export type AuthoriseOutcome =
  | { kind: "rejected"; reason: "tenant" | "redirect_url" | "return_url" }
  | {
      kind: "unavailable";
      cause: WhiteLabelBidderUnavailableCause | "unknown";
      status?: number;
      /** Bid's page that says so and offers to try again. */
      location: string;
    }
  | { kind: "redirect"; location: string; step: AuthoriseStep; subjectId?: string };

export type LogoutOutcome =
  | { kind: "rejected" }
  /** `location` is Bid's page that says so and offers to try again. */
  | { kind: "failed"; location: string }
  | { kind: "redirect"; location: string; setCookies: string[] };

/** The reason Bid's page gives for each way an account can be unusable. */
const UNUSABLE_REASON: Record<Exclude<WhiteLabelSubjectStatus, "usable">, AuctionsSignInReason> = {
  unusable: "account_unusable",
  deleting: "account_deleting",
};

export type WhiteLabelSignInDeps = {
  config: AtgSsoConfig;
  sessions: WhiteLabelSessionReader;
  subjects: WhiteLabelSubjectReader;
  assurance: WhiteLabelAssuranceReader;
  bidders: WhiteLabelBidderReader;
  signer: WhiteLabelTokenSigner;
  /** Told once per issued token; never awaited. */
  recorder: WhiteLabelSignInRecorder;
  signOut: WhiteLabelBrowserSignOut;
  now: Clock;
};

/**
 * Signs a LAX user in to the white-label auction site. Identity decides who the person is,
 * whether their email is confirmed and whether this sign-in meets the policy; Bid supplies the
 * bidder details. Anything short of that goes to Bid's continue page with the reason.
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
    const toBid = (reason: AuctionsSignInReason, subjectId?: string): AuthoriseOutcome => ({
      kind: "redirect",
      step: reason,
      location: bidContinueUrl(config, params, reason),
      ...(subjectId ? { subjectId } : {}),
    });

    const session = await this.deps.sessions.current(headers);
    const subject = session ? await this.deps.subjects.find(session.subjectId) : null;
    if (!session || !subject) return toBid("sign_in");
    const { subjectId } = session;
    if (subject.status !== "usable") return toBid(UNUSABLE_REASON[subject.status], subjectId);
    // The platform matches people by email, so it only ever gets a confirmed one.
    if (!subject.emailVerified) return toBid("email_unverified", subjectId);
    const email = subject.email.trim();
    if (!isAuctionsPlatformEmail(email)) return toBid("email_unusable", subjectId);

    const assurance = decideWhiteLabelAssurance(await this.deps.assurance.read(session));
    if (assurance !== "allow") return toBid(assurance, subjectId);

    let bidder: AuctionsBidderProfile;
    try {
      bidder = await this.deps.bidders.read(subjectId);
    } catch (error) {
      const location = bidContinueUrl(config, params, "service_unavailable");
      return error instanceof WhiteLabelBidderUnavailableError
        ? {
            kind: "unavailable",
            cause: error.code,
            location,
            ...(error.status !== undefined ? { status: error.status } : {}),
          }
        : { kind: "unavailable", cause: "unknown", location };
    }
    if (bidder.status === "suspended") {
      return { kind: "redirect", step: "suspended", subjectId, location: bidSuspendedUrl(config) };
    }
    if (bidder.status === "details_required") return toBid("details", subjectId);

    const jwt = this.deps.signer.sign(
      buildAtgSsoClaims({ email, bidder, config, nowMs: this.deps.now() }),
    );
    const location = platformSignInUrl(config, params, jwt);
    this.recordSignIn(subjectId);
    return { kind: "redirect", step: "token_issued", subjectId, location };
  }

  /** The recorder promises never to throw; this keeps a faulty one from failing a sign-in. */
  private recordSignIn(subjectId: string): void {
    try {
      this.deps.recorder.record(subjectId);
    } catch {
      // Recording is best effort and must never affect the person signing in.
    }
  }

  /**
   * A plain GET, as the platform's sign-out redirect requires, so a cross-site page could sign a
   * person out (nothing more). The return address is checked before anything happens, and only
   * the parsed URL is used.
   */
  async logout(
    query: Record<string, string | undefined>,
    headers: Headers,
  ): Promise<LogoutOutcome> {
    const target = parseAllowedLogoutUrl(query.redirectUrl, this.deps.config);
    if (!target) return { kind: "rejected" };
    const session = await this.deps.sessions.current(headers);
    const ended = session ? await this.deps.signOut.end(headers, session) : null;
    if (ended && !ended.ok) {
      return { kind: "failed", location: bidSignOutFailedUrl(this.deps.config, target) };
    }
    return {
      kind: "redirect",
      location: target.href,
      // Bid's acting-account cookie is host-only on lax.bid, so this host can't clear it. It is
      // not a credential: Bid's server checks decide what a signed-in person may act as.
      setCookies: ended?.setCookies ?? [],
    };
  }
}
