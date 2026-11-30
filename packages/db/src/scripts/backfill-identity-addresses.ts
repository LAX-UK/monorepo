/**
 * Idempotent: copies Bid addresses that the identity address book does not hold yet.
 *
 * Migration 0224 already copied every address whose country was an ISO code or a common United
 * Kingdom or United States spelling. This finishes the rest (any English country name), and
 * picks up addresses an older Bid release wrote to "user_address" between that migration and the
 * switch to the address book. It keeps each address id, never changes an address already copied,
 * and gives a default only to a person who has none of that kind. Addresses whose country cannot
 * be read are left in Bid's table.
 *
 * Always run the dry run first. It writes nothing and prints counts only; so does the apply.
 * Ids and country text are never printed.
 *
 *   DATABASE_URL=... pnpm --filter @auction/db db:backfill-identity-addresses -- --dry-run
 *   DATABASE_URL=... pnpm --filter @auction/db db:backfill-identity-addresses
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { createDb } from "../client.js";
import { user } from "../schema/auth.js";
import { identityAddress } from "../schema/identity-address.js";
import { userAddress } from "../schema/user-address.js";
import {
  backfillIdentityAddresses,
  formatBackfillSummary,
  parseBackfillArgs,
} from "./identity-address-backfill.js";

const options = parseBackfillArgs(process.argv.slice(2));
const db = createDb(process.env.DATABASE_URL ?? "");

async function main() {
  const rows = await db
    .select({ address: userAddress, name: user.name, email: user.email })
    .from(userAddress)
    .innerJoin(user, eq(user.id, userAddress.userId))
    .leftJoin(identityAddress, eq(identityAddress.id, userAddress.id))
    .where(isNull(identityAddress.id))
    .orderBy(userAddress.createdAt);

  const missing = rows.map((row) => ({
    ...row,
    id: row.address.id,
    userId: row.address.userId,
    country: row.address.country,
  }));

  const counts = await backfillIdentityAddresses(
    missing,
    options,
    async ({ address, name }, country) => {
      await db.transaction(async (tx) => {
        const hasDefault = async (column: "isDefaultShipping" | "isDefaultBilling") =>
          (
            await tx
              .select({ n: sql<number>`count(*)::int` })
              .from(identityAddress)
              .where(
                and(
                  eq(identityAddress.subjectId, address.userId),
                  eq(identityAddress[column], true),
                ),
              )
          )[0]?.n;
        await tx
          .insert(identityAddress)
          .values({
            id: address.id,
            subjectId: address.userId,
            label: address.label,
            recipientName: name.trim() || address.label,
            line1: address.line1,
            line2: address.line2,
            city: address.city,
            region: address.state,
            postcode: address.postalCode,
            country,
            isDefaultShipping:
              address.isDefault &&
              address.addressType !== "billing" &&
              !(await hasDefault("isDefaultShipping")),
            isDefaultBilling:
              address.isDefault &&
              address.addressType !== "shipping" &&
              !(await hasDefault("isDefaultBilling")),
            createdAt: address.createdAt,
            updatedAt: address.createdAt,
          })
          .onConflictDoNothing();
      });
    },
  );

  console.log(formatBackfillSummary(counts, options));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .then(() => process.exit(0));
