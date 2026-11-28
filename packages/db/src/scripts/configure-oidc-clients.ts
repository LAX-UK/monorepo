import { pathToFileURL } from "node:url";
import { REGISTERED_OIDC_CLIENTS } from "@auction/identity-contracts";
import { eq, notInArray } from "drizzle-orm";
import { closeDb, createDb } from "../client.js";
import { oauthApplication } from "../schema/index.js";
import { planOidcClientRegistrations } from "./oidc-client-registration.js";

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL_AUTH ?? process.env.DATABASE_URL_OWNER;
  if (!url) throw new Error("DATABASE_URL_AUTH or DATABASE_URL_OWNER is required");

  // Every row is decided first, so a missing secret stops the run before anything is written.
  const plan = planOidcClientRegistrations(process.env);
  const db = createDb(url);
  try {
    for (const registration of plan.registrations) {
      const { kind, ...row } = registration;
      const now = new Date();
      const [existing] = await db
        .select({ id: oauthApplication.id })
        .from(oauthApplication)
        .where(eq(oauthApplication.clientId, row.clientId))
        .limit(1);

      if (existing) {
        await db
          .update(oauthApplication)
          .set({
            name: row.name,
            clientSecret: row.clientSecret,
            redirectUrls: row.redirectUrls,
            type: row.type,
            disabled: row.disabled,
            backchannelLogoutUri: row.backchannelLogoutUri,
            backchannelLogoutSessionRequired: row.backchannelLogoutSessionRequired,
            metadata: row.metadata,
            updatedAt: now,
          })
          .where(eq(oauthApplication.id, existing.id));
      } else {
        await db
          .insert(oauthApplication)
          .values({ ...row, id: row.clientId, createdAt: now, updatedAt: now });
      }

      console.log(
        `configured OIDC client ${row.clientId} (${kind}${row.disabled ? ", disabled" : ""})`,
      );
    }

    // A full-registry run is authoritative. Disable orphaned clients instead of
    // deleting them so token/audit history remains intact. Scoped runs must not
    // affect clients outside OIDC_CLIENT_IDS.
    if (plan.fullRegistry) {
      const registeredIds = Object.values(REGISTERED_OIDC_CLIENTS).map((client) => client.clientId);
      const orphaned = await db
        .select({ clientId: oauthApplication.clientId })
        .from(oauthApplication)
        .where(notInArray(oauthApplication.clientId, registeredIds));
      if (orphaned.length > 0 && process.env.OIDC_DISABLE_UNREGISTERED !== "true") {
        throw new Error(
          `Unregistered OIDC clients require explicit retirement: ${orphaned
            .map((row) => row.clientId)
            .join(", ")}. Re-run with OIDC_DISABLE_UNREGISTERED=true after review.`,
        );
      }
      if (orphaned.length > 0) {
        await db
          .update(oauthApplication)
          .set({ disabled: true, updatedAt: new Date() })
          .where(notInArray(oauthApplication.clientId, registeredIds));
      }
    }
  } finally {
    await closeDb(db);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
