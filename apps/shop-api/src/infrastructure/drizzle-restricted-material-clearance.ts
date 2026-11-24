import type { Database } from "@auction/db";
import { DrizzleArtworkRegisterRepository } from "@auction/persistence/repositories";
import type { RestrictedMaterialClearanceScope } from "../application/artwork-register/restricted-material-clearance.service.js";
import type { SoldAttentionAudit } from "../application/ports/sold-attention.ports.js";
import { insertShopAdminAudit } from "./shop-admin-audit.js";

/**
 * One transaction for a restricted-material clearance and its staff audit row: a clearance never
 * stands without its audit, and a failed audit leaves no clearance (PR 5 review nit 16). The
 * register's own transaction nests inside as a savepoint.
 */
export function createRestrictedMaterialClearanceTransaction(
  db: Database,
  auditFor: (session: Database) => SoldAttentionAudit = (session) => (row) =>
    insertShopAdminAudit(session, row),
): <T>(work: (scope: RestrictedMaterialClearanceScope) => Promise<T>) => Promise<T> {
  return (work) =>
    db.transaction((tx) => {
      const session = tx as unknown as Database;
      return work({
        register: new DrizzleArtworkRegisterRepository(session),
        audit: auditFor(session),
      });
    });
}
