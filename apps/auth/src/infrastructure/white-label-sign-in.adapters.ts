import type { createAuth } from "@auction/auth";
import { signOutRequest } from "../lib/issuer-sign-out-request.js";
import type { BrowserSignOutService } from "../services/browser-sign-out.service.js";
import type { IIdentitySubjectRepository } from "../services/identity-operations.ports.js";
import { IDENTIFY_ONLY } from "../services/session-read-query.js";
import type {
  WhiteLabelBrowserSignOut,
  WhiteLabelSession,
  WhiteLabelSessionReader,
  WhiteLabelSubject,
  WhiteLabelSubjectReader,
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
      usable:
        subject.identityDisabledAt == null &&
        subject.mergedIntoSubjectId == null &&
        security?.deletionRequestedAt == null,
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
