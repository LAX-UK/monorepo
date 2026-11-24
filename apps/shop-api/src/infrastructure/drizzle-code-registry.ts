import type { Database } from "@auction/db";
import {
  artworkCodeRegistryArtist as artistTable,
  artworkRegister,
  artworkCodeRegistryCollection as collectionTable,
  artworkCodeRegistryMaker as makerTable,
} from "@auction/db/schema";
import type { ICodeRegistryStore } from "@auction/persistence/interfaces";
import { and, asc, eq, isNotNull, notExists, sql } from "drizzle-orm";
import type {
  CodeRegistryReads,
  CodeRegistryWritesFor,
} from "../application/ports/code-registry.ports.js";
import { shopPhaseDbSession } from "./drizzle-shop-transaction-effects.js";

/** The registries with when each entry was added, and the artists the register has with no code. */
export function createDrizzleCodeRegistryReads(db: Database): CodeRegistryReads {
  return {
    async registry() {
      const [artists, collections, makers] = await Promise.all([
        db
          .select({
            code: artistTable.code,
            zohoArtistId: artistTable.zohoArtistId,
            name: artistTable.name,
            addedAt: artistTable.addedAt,
          })
          .from(artistTable)
          .orderBy(asc(artistTable.code)),
        db
          .select({
            artistCode: collectionTable.artistCode,
            code: collectionTable.code,
            name: collectionTable.name,
            addedAt: collectionTable.addedAt,
          })
          .from(collectionTable)
          .orderBy(asc(collectionTable.artistCode), asc(collectionTable.code)),
        db
          .select({ code: makerTable.code, name: makerTable.name, addedAt: makerTable.addedAt })
          .from(makerTable)
          .orderBy(asc(makerTable.code)),
      ]);
      return { artists, collections, makers };
    },

    async uncodedArtists() {
      // One name per Zoho artist: the most common spelling on the register, then the first.
      const rows = await db
        .select({
          zohoArtistId: sql<string>`${artworkRegister.artistZohoId}`,
          name: sql<string>`mode() WITHIN GROUP (ORDER BY ${artworkRegister.artistName})`,
        })
        .from(artworkRegister)
        .where(
          and(
            isNotNull(artworkRegister.artistZohoId),
            notExists(
              db
                .select({ one: sql`1` })
                .from(artistTable)
                .where(eq(artistTable.zohoArtistId, artworkRegister.artistZohoId)),
            ),
          ),
        )
        .groupBy(artworkRegister.artistZohoId);
      return rows.sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
    },
  };
}

/** The persistence store on a connection or transaction; the container supplies it. */
export type CodeRegistryStoreOn = (session: Database) => ICodeRegistryStore;

/** The store on the unit of work's transaction, so an entry commits with its audit row. */
export const createDrizzleCodeRegistryWritesFor =
  (storeOn: CodeRegistryStoreOn): CodeRegistryWritesFor =>
  (tx) => {
    const session = shopPhaseDbSession(tx);
    const store = storeOn(session);
    return {
      read: () => store.read(),
      add: (entries, actor, at) => store.add(entries, actor, at),
      async registerArtistName(zohoArtistId) {
        const [row] = await session
          .select({ name: artworkRegister.artistName })
          .from(artworkRegister)
          .where(eq(artworkRegister.artistZohoId, zohoArtistId))
          .orderBy(asc(artworkRegister.artistName))
          .limit(1);
        return row?.name ?? null;
      },
    };
  };
