import type { Auth } from "@auction/auth";
import type { Database } from "@auction/db";
import { user } from "@auction/db/schema";
import { eq } from "drizzle-orm";
import type {
  SsoAccount,
  SsoAccountReader,
  SsoSessionReader,
  SsoSessionTerminator,
} from "./sso-ports.js";

/** Session lookups and sign-out through Better Auth, so cookie handling stays in one place. */
export class BetterAuthSsoSessions implements SsoSessionReader, SsoSessionTerminator {
  constructor(private readonly auth: Pick<Auth, "api">) {}

  async currentUserId(headers: Headers): Promise<string | null> {
    // Read the session row, not the 5-minute cookie cache: a revoked session must not get a token.
    const session = await this.auth.api.getSession({
      headers,
      query: { disableCookieCache: true },
    });
    return session?.user?.id ?? null;
  }

  async signOut(headers: Headers): Promise<string[]> {
    const res = await this.auth.api.signOut({ headers, asResponse: true });
    return res.headers.getSetCookie();
  }
}

export class DrizzleSsoAccountReader implements SsoAccountReader {
  constructor(private readonly db: Database) {}

  async findById(userId: string): Promise<SsoAccount | null> {
    const [row] = await this.db
      .select({
        id: user.id,
        email: user.email,
        emailVerified: user.emailVerified,
        firstName: user.firstName,
        lastName: user.lastName,
        mobile: user.mobile,
        mobileCountry: user.mobileCountry,
        phoneNumber: user.phoneNumber,
        phoneNumberVerified: user.phoneNumberVerified,
        role: user.role,
        staffRole: user.staffRole,
        suspendedAt: user.suspendedAt,
        deletionRequestedAt: user.deletionRequestedAt,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    if (!row) return null;
    const { suspendedAt, deletionRequestedAt, role, staffRole, ...profile } = row;
    return {
      ...profile,
      suspended: suspendedAt != null,
      staff: role !== "client" || staffRole != null,
      deletionRequested: deletionRequestedAt != null,
    };
  }
}
