import { LEGAL_ENTITY_NAMES, type LegalEntity } from "@auction/accounting-domain";
import {
  ALL_LEGAL_ENTITIES,
  type ILegalEntityAccessPolicy,
  type StaffSurface,
  type ZohoBooksConnectService,
  type ZohoConnectionRegistry,
  mayAccess,
} from "@auction/finance-runtime";
import type { IUserRepository } from "@auction/persistence/interfaces";
import type { AppLogger } from "../../lib/logger.js";
import type {
  BooksConnectionStatusPayload,
  IBooksConnectionAdminService,
} from "../interfaces/admin-routes/admin-finance-routes.js";
import type { IBooksConnectionAuditTrail } from "./books-connection-audit-trail.js";

function entitiesNamed(entities: readonly LegalEntity[]) {
  return entities.map((legalEntity) => ({
    legalEntity,
    legalName: LEGAL_ENTITY_NAMES[legalEntity],
  }));
}

/**
 * The Books connections: what is connected and to which legal entity, and the staff actions that
 * change it. The connect flow is `null` when the Books sign-in settings are missing; the status
 * then still lists what is connected, and nothing can be started.
 *
 * Two reads. `getStatus` is the Accounting page's: only the rows of the companies this surface may
 * see, and no stored connection that belongs to no company. `getManagement` is Finance ›
 * Integrations › Zoho Books: every connection of both companies and the orphans, for the
 * `books_connection.manage` capability, which is the one thing that spans both companies.
 */
export class AdminBooksConnectionApplicationService implements IBooksConnectionAdminService {
  constructor(
    private readonly connect: ZohoBooksConnectService | null,
    private readonly registry: ZohoConnectionRegistry,
    private readonly users: Pick<IUserRepository, "findById">,
    private readonly audit: IBooksConnectionAuditTrail,
    private readonly access: ILegalEntityAccessPolicy,
    private readonly surface: StaffSurface,
    /** Reports an audit row that could not be written; the connection change itself stands. */
    private readonly onAuditFailure: (event: string, organizationId: string) => void = () => {},
    /** Records who removed which connection, and a removal that failed; ids only. */
    private readonly log: Pick<AppLogger, "info" | "error"> = { info: () => {}, error: () => {} },
  ) {}

  async getStatus(): Promise<BooksConnectionStatusPayload> {
    const all = await this.getManagement();
    return {
      configured: all.configured,
      entities: entitiesNamed(this.access.entitiesFor(this.surface)),
      connections: all.connections.filter(
        (row) => row.legalEntity !== null && mayAccess(this.access, this.surface, row.legalEntity),
      ),
    };
  }

  async getManagement(): Promise<BooksConnectionStatusPayload> {
    const rows = await this.registry.list();
    const perEntity = new Map<string, number>();
    for (const row of rows) {
      if (row.legalEntity)
        perEntity.set(row.legalEntity, (perEntity.get(row.legalEntity) ?? 0) + 1);
    }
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
          orphan: row.legalEntity === null || (perEntity.get(row.legalEntity) ?? 0) > 1,
        };
      }),
    );
    return {
      configured: this.connect !== null,
      entities: entitiesNamed(ALL_LEGAL_ENTITIES),
      connections,
    };
  }

  async buildConsentUrl(input: {
    userId: string;
    sessionId: string;
    organizationId: string;
    entity: string;
  }) {
    if (!this.connect) return { ok: false as const, code: "not_configured" as const };
    return this.connect.buildConsentUrl(input);
  }

  async completeOAuth(input: { userId: string; sessionId: string; state: string; code: string }) {
    if (!this.connect) return { ok: false as const, code: "not_configured" as const };
    const result = await this.connect.complete(input);
    if (!result.ok) return result;
    await this.record("books_connection.connected", result.organizationId, () =>
      this.audit.connected({
        actorUserId: input.userId,
        organizationId: result.organizationId,
        organizationName: result.organizationName,
        legalEntity: result.entity,
        replacedOrganizationIds: result.replacedOrganizationIds,
      }),
    );
    return {
      ok: true as const,
      organizationId: result.organizationId,
      organizationName: result.organizationName,
    };
  }

  /**
   * Goes through the registry, not the connect flow: removing a connection needs no Zoho sign-in
   * settings, so a leftover row can still be removed when Books is not configured.
   */
  async disconnect(input: { organizationId: string; actorUserId: string }) {
    const subject = { organizationId: input.organizationId, actorUserId: input.actorUserId };
    // Read before removing: afterwards the connection no longer says whose it was.
    const legalEntity = await this.legalEntityOf(input.organizationId);
    let removed: boolean;
    try {
      removed = await this.registry.disconnect(input.organizationId);
    } catch {
      this.log.error(subject, "books_connection.disconnect_failed");
      return { ok: false as const, code: "store_unavailable" as const };
    }
    if (removed) {
      this.log.info(subject, "books_connection.disconnected");
      await this.record("books_connection.disconnected", input.organizationId, () =>
        this.audit.disconnected({ ...subject, legalEntity }),
      );
    }
    return { ok: true as const };
  }

  /** Null when unknown: a store that cannot be listed must not stop a connection being removed. */
  private async legalEntityOf(organizationId: string): Promise<LegalEntity | null> {
    try {
      const rows = await this.registry.list();
      return rows.find((row) => row.organizationId === organizationId)?.legalEntity ?? null;
    } catch {
      return null;
    }
  }

  private async record(event: string, organizationId: string, write: () => Promise<void>) {
    try {
      await write();
    } catch {
      this.onAuditFailure(event, organizationId);
    }
  }
}
