import type { Database } from "@auction/db";
import { zohoBooksConnection as connection } from "@auction/db/schema";
import { asc, eq, sql } from "drizzle-orm";
import type {
  ZohoConnectionRecord,
  ZohoConnectionRegistry,
  ZohoConnectionSummary,
} from "./zoho-connection-registry.js";

/**
 * The API's view of `zoho_books_connection`. The API role writes the sealed columns and may not
 * read them, so nothing here selects one and there is no `returning` of a token.
 */
export class DrizzleZohoConnectionRegistry implements ZohoConnectionRegistry {
  constructor(private readonly db: Database) {}

  async connect(record: ZohoConnectionRecord): Promise<void> {
    const { organizationId, organizationName, legalEntity, connectedByUserId, refreshTokenSealed } =
      record;
    // SQL naming only the columns the API role may insert (an ORM insert lists every column, `id`
    // included). Values are bound parameters; `excluded` is not used because it would need SELECT
    // on the sealed column, which the API role does not have.
    await this.db.execute(sql`
      insert into zoho_books_connection
        (organization_id, refresh_token_sealed, organization_name, legal_entity,
         connected_by_user_id, connected_at)
      values
        (${organizationId}, ${refreshTokenSealed}, ${organizationName}, ${legalEntity},
         ${connectedByUserId}, now())
      on conflict (organization_id) do update set
        refresh_token_sealed = ${refreshTokenSealed},
        access_token_sealed = null,
        access_token_expires_at = null,
        connection_status = 'healthy',
        last_refresh_error_code = null,
        organization_name = ${organizationName},
        legal_entity = ${legalEntity},
        connected_by_user_id = ${connectedByUserId},
        connected_at = now(),
        row_version = zoho_books_connection.row_version + 1,
        updated_at = now()`);
  }

  async list(): Promise<readonly ZohoConnectionSummary[]> {
    const rows = await this.db
      .select({
        organizationId: connection.organizationId,
        organizationName: connection.organizationName,
        legalEntity: connection.legalEntity,
        connectedByUserId: connection.connectedByUserId,
        connectedAt: connection.connectedAt,
        lastRefreshedAt: connection.lastRefreshedAt,
        status: connection.connectionStatus,
        lastRefreshErrorCode: connection.lastRefreshErrorCode,
      })
      .from(connection)
      .orderBy(asc(connection.organizationId));
    return rows.map((row) => ({
      ...row,
      legalEntity:
        row.legalEntity === "london_auction_xchange" || row.legalEntity === "london_art_exchange"
          ? row.legalEntity
          : null,
    }));
  }

  async disconnect(organizationId: string): Promise<boolean> {
    const removed = await this.db
      .delete(connection)
      .where(eq(connection.organizationId, organizationId))
      .returning({ organizationId: connection.organizationId });
    return removed.length > 0;
  }
}
