import type { ZohoBooksConnectService, ZohoConnectionRegistry } from "@auction/finance-runtime";
import type { IUserRepository } from "@auction/persistence/interfaces";
import type {
  BooksConnectionStatusPayload,
  IBooksConnectionAdminService,
} from "../interfaces/admin-routes/admin-finance-routes.js";

/**
 * Finance › Accounting's Books connection: what is connected and to which legal entity, and the
 * staff actions that change it. The connect flow is `null` when the Books sign-in settings are
 * missing; the status then still lists what is connected, and nothing can be started.
 */
export class AdminBooksConnectionApplicationService implements IBooksConnectionAdminService {
  constructor(
    private readonly connect: ZohoBooksConnectService | null,
    private readonly registry: ZohoConnectionRegistry,
    private readonly users: Pick<IUserRepository, "findById">,
  ) {}

  async getStatus(): Promise<BooksConnectionStatusPayload> {
    const rows = await this.registry.list();
    const connections = await Promise.all(
      rows.map(async (row) => {
        const user = row.connectedByUserId
          ? await this.users.findById(row.connectedByUserId)
          : null;
        return {
          organizationId: row.organizationId,
          organizationName: row.organizationName,
          legalEntity: row.legalEntity,
          connectedBy: user ? { id: user.id, name: user.name } : null,
          connectedAt: row.connectedAt?.toISOString() ?? null,
          lastRefreshedAt: row.lastRefreshedAt?.toISOString() ?? null,
          status: row.status,
          lastRefreshErrorCode: row.lastRefreshErrorCode,
        };
      }),
    );
    return { configured: this.connect !== null, connections };
  }

  async buildConsentUrl(input: { userId: string; organizationId: string; entity: string }) {
    if (!this.connect) return { ok: false as const, code: "not_configured" as const };
    return this.connect.buildConsentUrl(input);
  }

  async completeOAuth(input: { userId: string; state: string; code: string }) {
    if (!this.connect) return { ok: false as const, code: "not_configured" as const };
    return this.connect.complete(input);
  }

  async disconnect(input: { organizationId: string }) {
    if (!this.connect) return { ok: false as const, code: "not_configured" as const };
    const result = await this.connect.disconnect(input.organizationId);
    return result.ok
      ? { ok: true as const }
      : { ok: false as const, code: "store_unavailable" as const };
  }
}
