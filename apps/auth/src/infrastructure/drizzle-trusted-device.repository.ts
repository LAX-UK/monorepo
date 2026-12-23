import type { IdentityDatabase } from "@auction/identity-db";
import { verification } from "@auction/identity-db/schema";
import { and, eq, like } from "drizzle-orm";
import type {
  ITrustedDeviceRepository,
  IdentityOperationTransaction,
} from "../services/identity-operations.ports.js";
import { identityOperationDb } from "./drizzle-identity-unit-of-work.js";

/**
 * Better Auth keeps one `verification` row per trusted browser: an identifier starting with this
 * prefix and the person's id as its value. This relies on identifiers being stored as written
 * (Better Auth's default); `storeIdentifier: "hashed"` would make this delete nothing, so it must
 * not be turned on without changing this. The capped-renewal test reads the stored rows by the
 * same prefix, so it shows what Better Auth writes.
 */
const TRUST_IDENTIFIER_PREFIX = "trust-device-";

/**
 * Ends the trust of every browser a person trusted. Runs inside the caller's transaction when it
 * has one, so the trust ends in the same commit as the change that needs it.
 */
export async function revokeTrustedDevices(
  db: Pick<IdentityDatabase, "delete">,
  userId: string,
): Promise<number> {
  const rows = await db
    .delete(verification)
    .where(
      and(
        eq(verification.value, userId),
        like(verification.identifier, `${TRUST_IDENTIFIER_PREFIX}%`),
      ),
    )
    .returning({ id: verification.id });
  return rows.length;
}

export class DrizzleTrustedDeviceRepository implements ITrustedDeviceRepository {
  constructor(private readonly db: IdentityDatabase) {}

  revokeAll(transaction: IdentityOperationTransaction | null, userId: string): Promise<number> {
    return revokeTrustedDevices(identityOperationDb(this.db, transaction), userId);
  }
}
