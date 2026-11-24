import type { RegistryBackfillRow } from "@auction/artwork-register-contracts";
import type { Database } from "@auction/db";
import {
  artworkCodeRegistryArtist as artistTable,
  artworkRegister,
  artworkCodeRegistryCollection as collectionTable,
  artworkCodeRegistryMaker as makerTable,
} from "@auction/db/schema";
import type { ICodeRegistryStore } from "@auction/persistence/interfaces";
import { asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import type {
  CodeRegistryReads,
  CodeRegistryWritesFor,
  RegisterArtist,
} from "../application/ports/code-registry.ports.js";
import { shopPhaseDbSession } from "./drizzle-shop-transaction-effects.js";

/**
 * One name per Zoho artist, by one rule wherever LAX Admin shows or stores it: the register's most
 * common spelling, then the first alphabetically. The name an Administrator chooses in "Choose an
 * artist" is so the name stored, which can never be changed.
 */
async function registerArtistNames(session: Database, only?: string): Promise<RegisterArtist[]> {
  const spellings = session
    .select({
      zohoArtistId: artworkRegister.artistZohoId,
      name: artworkRegister.artistName,
      uses: sql<number>`count(*)`.as("uses"),
    })
    .from(artworkRegister)
    .where(
      only === undefined
        ? isNotNull(artworkRegister.artistZohoId)
        : eq(artworkRegister.artistZohoId, only),
    )
    .groupBy(artworkRegister.artistZohoId, artworkRegister.artistName)
    .as("spellings");
  const rows = await session
    .selectDistinctOn([spellings.zohoArtistId], {
      zohoArtistId: sql<string>`${spellings.zohoArtistId}`,
      name: spellings.name,
    })
    .from(spellings)
    .orderBy(spellings.zohoArtistId, desc(spellings.uses), asc(spellings.name));
  return rows.sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
}

/** Every stock code in the register with the artist it names (as the catalogue sync reads them). */
function registerCodes(session: Database): Promise<RegistryBackfillRow[]> {
  return session
    .select({
      stockCode: artworkRegister.stockCode,
      artistZohoId: artworkRegister.artistZohoId,
      artistName: artworkRegister.artistName,
    })
    .from(artworkRegister);
}

/** The registries with when each entry was added, the register's artists and its stock codes. */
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

    registerArtists: () => registerArtistNames(db),
    registerCodes: () => registerCodes(db),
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
        const [row] = await registerArtistNames(session, zohoArtistId);
        return row?.name ?? null;
      },
      registerCodes: () => registerCodes(session),
    };
  };
