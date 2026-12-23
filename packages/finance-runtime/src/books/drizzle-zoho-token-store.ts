import type { StoredZohoTokens, ZohoTokenStore } from "@auction/accounting-zoho-books";
import type { Database } from "@auction/db";
import { zohoBooksConnection as connection } from "@auction/db/schema";
import { and, eq, sql } from "drizzle-orm";

/**
 * `ZohoTokenStore` over `zoho_books_connection`. It holds sealed values only: the table's CHECKs
 * refuse anything that is not an envelope, and nothing here opens one. `version` is the row's
 * `row_version`, which every write increments, so a write that follows a read applies only if no
 * other write (a reconnect, another worker's refresh, a reauth flag) came between. The worker role
 * may not read `id`, so no statement here selects or returns it.
 */
export class DrizzleZohoTokenStore implements ZohoTokenStore {
  constructor(private readonly db: Database) {}

  async load(organizationId: string): Promise<StoredZohoTokens | null> {
    const [row] = await this.db
      .select({
        rowVersion: connection.rowVersion,
        refreshTokenSealed: connection.refreshTokenSealed,
        accessTokenSealed: connection.accessTokenSealed,
        accessTokenExpiresAt: connection.accessTokenExpiresAt,
        status: connection.connectionStatus,
      })
      .from(connection)
      .where(eq(connection.organizationId, organizationId))
      .limit(1);
    if (!row) return null;
    return {
      version: String(row.rowVersion),
      refreshTokenSealed: row.refreshTokenSealed,
      accessTokenSealed: row.accessTokenSealed,
      accessTokenExpiresAtMs: row.accessTokenExpiresAt?.getTime() ?? null,
      status: row.status,
    };
  }

  async saveConnection(organizationId: string, refreshTokenSealed: string): Promise<void> {
    // Written as SQL naming only the columns the worker role may insert: an ORM insert lists every
    // column, `id` included, and so needs privileges the role deliberately lacks. Values are bound
    // parameters, and `excluded` is not used because it would need SELECT on the sealed column.
    await this.db.execute(sql`
      insert into zoho_books_connection (organization_id, refresh_token_sealed)
      values (${organizationId}, ${refreshTokenSealed})
      on conflict (organization_id) do update set
        refresh_token_sealed = ${refreshTokenSealed},
        access_token_sealed = null,
        access_token_expires_at = null,
        connection_status = 'healthy',
        last_refresh_error_code = null,
        row_version = zoho_books_connection.row_version + 1,
        updated_at = now()`);
  }

  async saveRefreshed(
    organizationId: string,
    expectedVersion: string,
    tokens: {
      readonly accessTokenSealed: string;
      readonly accessTokenExpiresAtMs: number;
      readonly refreshTokenSealed?: string;
    },
  ): Promise<boolean> {
    const version = parseVersion(expectedVersion);
    if (version === null) return false;
    const applied = await this.db
      .update(connection)
      .set({
        accessTokenSealed: tokens.accessTokenSealed,
        accessTokenExpiresAt: new Date(tokens.accessTokenExpiresAtMs),
        ...(tokens.refreshTokenSealed === undefined
          ? {}
          : { refreshTokenSealed: tokens.refreshTokenSealed }),
        connectionStatus: "healthy",
        lastRefreshErrorCode: null,
        lastRefreshedAt: sql`now()`,
        rowVersion: sql`${connection.rowVersion} + 1`,
        updatedAt: sql`now()`,
      })
      .where(and(eq(connection.organizationId, organizationId), eq(connection.rowVersion, version)))
      .returning({ organizationId: connection.organizationId });
    return applied.length === 1;
  }

  async markNeedsReauth(
    organizationId: string,
    expectedVersion: string,
    errorCode: string,
  ): Promise<boolean> {
    const version = parseVersion(expectedVersion);
    if (version === null) return false;
    const applied = await this.db
      .update(connection)
      .set({
        connectionStatus: "needs_reauth",
        lastRefreshErrorCode: errorCode,
        rowVersion: sql`${connection.rowVersion} + 1`,
        updatedAt: sql`now()`,
      })
      .where(and(eq(connection.organizationId, organizationId), eq(connection.rowVersion, version)))
      .returning({ organizationId: connection.organizationId });
    return applied.length === 1;
  }
}

function parseVersion(version: string): number | null {
  const parsed = Number(version);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}
