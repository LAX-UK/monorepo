import type { createAuth } from "@auction/auth";
import { signOutRequest } from "../lib/issuer-sign-out-request.js";
import type { BrowserSignOutService } from "../services/browser-sign-out.service.js";
import type { IIdentitySubjectRepository } from "../services/identity-operations.ports.js";
import type { OidcRpSessionRepository } from "../services/oidc-session-coordinator.js";
import { IDENTIFY_ONLY } from "../services/session-read-query.js";
import type { TwoFactorRequirementReader } from "../services/two-factor-requirement.service.js";
import type {
  WhiteLabelAssuranceFacts,
  WhiteLabelAssuranceReader,
  WhiteLabelBrowserSignOut,
  WhiteLabelSession,
  WhiteLabelSessionReader,
  WhiteLabelSubject,
  WhiteLabelSubjectReader,
  WhiteLabelSubjectStatus,
} from "../services/white-label-sign-in/white-label-sign-in.ports.js";

type Auth = Pick<ReturnType<typeof createAuth>, "api">;

/**
 * Reads the session row itself: the cookie cache can still name a session revoked in the last
 * few minutes, and that must not get a token. The read never renews the record.
 */
export class BetterAuthWhiteLabelSessions implements WhiteLabelSessionReader {
  constructor(private readonly auth: Auth) {}

  async current(headers: Headers): Promise<WhiteLabelSession | null> {
    const session = await this.auth.api.getSession({
      headers,
      query: { ...IDENTIFY_ONLY, disableCookieCache: true },
    });
    const subjectId = session?.user?.id;
    const sessionId = session?.session?.id;
    return subjectId && sessionId ? { subjectId, sessionId } : null;
  }
}

/** Disabled or merged outranks a pending deletion: that is the account's own state. */
function subjectStatus(
  subject: { identityDisabledAt: unknown; mergedIntoSubjectId: unknown },
  security: { deletionRequestedAt: unknown } | null | undefined,
): WhiteLabelSubjectStatus {
  if (subject.identityDisabledAt != null || subject.mergedIntoSubjectId != null) return "unusable";
  return security?.deletionRequestedAt != null ? "deleting" : "usable";
}

/** Identity's own record: email, its confirmation, and whether the account may be used. */
export class IdentityWhiteLabelSubjects implements WhiteLabelSubjectReader {
  constructor(
    private readonly subjects: Pick<IIdentitySubjectRepository, "findById" | "readSecurityStatus">,
  ) {}

  async find(subjectId: string): Promise<WhiteLabelSubject | null> {
    const [subject, security] = await Promise.all([
      this.subjects.findById(subjectId),
      this.subjects.readSecurityStatus(subjectId),
    ]);
    if (!subject) return null;
    return {
      email: subject.email,
      emailVerified: subject.emailVerified,
      status: subjectStatus(subject, security),
    };
  }
}

/**
 * The facts the sign-in policy needs, read the same way the issuer's two-step gate reads them:
 * the person's two-step requirement and this sign-in's own two-step evidence.
 */
export class IdentityWhiteLabelAssurance implements WhiteLabelAssuranceReader {
  constructor(
    private readonly options: {
      isStaff(subjectId: string): Promise<boolean>;
      readRequirement: TwoFactorRequirementReader;
      sessions: Pick<OidcRpSessionRepository, "findIdentitySession">;
    },
  ) {}

  async read(session: WhiteLabelSession): Promise<WhiteLabelAssuranceFacts> {
    const [isStaff, requirement, evidence] = await Promise.all([
      this.options.isStaff(session.subjectId),
      this.options.readRequirement(session.subjectId),
      this.options.sessions.findIdentitySession(session.sessionId),
    ]);
    return {
      isStaff,
      twoStepRequired: requirement.required,
      twoStepCompleted:
        evidence !== null &&
        evidence.subjectId === session.subjectId &&
        evidence.mfaCompletedAt !== null,
    };
  }
}

/** The same sign-out a product's end-session runs: products told first, then the record. */
export class BrowserWhiteLabelSignOut implements WhiteLabelBrowserSignOut {
  constructor(
    private readonly options: {
      signOut: Pick<BrowserSignOutService, "end">;
      authHandler(request: Request): Promise<Response>;
      /** The issuer's own sign-out URL, from configuration. */
      signOutUrl: string;
    },
  ) {}

  async end(headers: Headers, session: WhiteLabelSession) {
    const { signOutUrl } = this.options;
    const response = await this.options.signOut.end(session, () =>
      this.options.authHandler(signOutRequest(new Request(signOutUrl, { headers }), signOutUrl)),
    );
    return { ok: response.ok, setCookies: response.headers.getSetCookie() };
  }
}
