/**
 * The LAX-side records the Zoho sandbox's test artworks need, so staff can walk the From Zoho flow
 * end to end on the TEST environment (test-shop-admin.lax.bid) without attaching a real artist:
 *
 * - Three lax.art artists, "Ada Rowe (test)", "Ben Ilsley (test)" and "Cleo Marsh (test)", with the
 *   Zoho artist codes the sandbox's stock codes use (AR, BI, CM), so "Offer on lax.art" finds them.
 *   Invented names, no portrait, no personal data; they are not placed on either home page.
 * - The places an artwork can be (gallery floor, storeroom, framer, in transit), so "Move..." has
 *   somewhere to move to. Stock locations are names only (`artwork_location`); there are no types.
 * - One test consignor, a client party (kind "gallery") named "Test consignor (Zoho sandbox)",
 *   which staff can pick in "Set consignor". Each sandbox original already in the register with no
 *   consignor yet is set to it (prints have no consignor). Consignors are kept in LAX (`artwork_consignor_link`), not read
 *   from Zoho, so nothing needs setting in the Zoho sandbox for them.
 *
 * Runs on a database marked "test" or "local" (the demo seed mark, migration 0398), never on
 * production: `assertSeedTarget` refuses a production environment or host and any unmarked
 * database before anything is written. It never calls Zoho.
 *
 * Idempotent and gentle with staff work: parties and artists have fixed ids and are written once;
 * a location is found by name (ignoring case, like the unique rule) before one is added, and one
 * staff retired is left retired; an artwork's consignor is set only while it has none, so a
 * consignor staff chose is kept. A Zoho artist code another artist already holds is left with that
 * artist and reported, never moved. Sandbox artworks the Zoho sync has not brought in yet are
 * reported; run the seed again after the sync to set their consignor.
 */
import { type Database, type SeedTargetEnv, assertSeedTarget } from "@auction/db";
import { shopArtist, shopParty } from "@auction/db/schema";
import type {
  IArtworkRegisterRepository,
  IConsignorAgreementStore,
  IStockLocationStore,
} from "@auction/persistence/interfaces";
import { eq, or } from "drizzle-orm";

export const ZOHO_SANDBOX_TEST_SEED = "seed:zoho-sandbox-test";

/** Who the seeded locations and consignor links are by, as the history shows it. */
const ACTOR = `system:${ZOHO_SANDBOX_TEST_SEED}`;

const TEST_ARTIST_BIO =
  "Test artist for the Zoho sandbox walk-through on the TEST environment. Not a real person.";

/** The sandbox's artists, by the Zoho artist code in their stock codes. Fixed ids. */
export const ZOHO_SANDBOX_TEST_ARTISTS = [
  {
    code: "AR",
    name: "Ada Rowe (test)",
    slug: "ada-rowe-test",
    discipline: "Painter",
    partyId: "5a0d7e57-0000-4000-8000-00000000ab01",
    artistId: "5a0d7e57-0000-4000-8000-00000000ab11",
  },
  {
    code: "BI",
    name: "Ben Ilsley (test)",
    slug: "ben-ilsley-test",
    discipline: "Painter",
    partyId: "5a0d7e57-0000-4000-8000-00000000ab02",
    artistId: "5a0d7e57-0000-4000-8000-00000000ab12",
  },
  {
    code: "CM",
    name: "Cleo Marsh (test)",
    slug: "cleo-marsh-test",
    discipline: "Printmaker",
    partyId: "5a0d7e57-0000-4000-8000-00000000ab03",
    artistId: "5a0d7e57-0000-4000-8000-00000000ab13",
  },
] as const;

/** Where an artwork can be. Plain names, as staff would add them under From Zoho, Locations. */
export const ZOHO_SANDBOX_TEST_LOCATIONS = [
  { name: "Gallery floor", note: "On show in the gallery" },
  { name: "Storeroom", note: "Stored on site, not on show" },
  { name: "At the framer", note: "Out for framing or reframing" },
  { name: "In transit", note: "On its way between places" },
] as const;

/** The test consignor: a client party staff can pick in "Set consignor". Fixed id. */
export const ZOHO_SANDBOX_TEST_CONSIGNOR = {
  partyId: "5a0d7e57-0000-4000-8000-00000000ac01",
  name: "Test consignor (Zoho sandbox)",
} as const;

function stockCodes(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}-${String(i + 1).padStart(4, "0")}`);
}

/** The stock codes of the artworks the Zoho sandbox sends. */
export const ZOHO_SANDBOX_TEST_STOCK_CODES: readonly string[] = [
  ...stockCodes("LAX-ORI-AR-PC-26", 6),
  ...stockCodes("LAX-ORI-BI-PC-26", 4),
  ...stockCodes("LAX-ORI-CM-PC-26", 3),
  ...stockCodes("LAX-PRI-AR-PC-26", 1),
];

/** The stores on a connection or transaction; the script makes them. */
export type ZohoSandboxTestStoresOn = (session: Database) => {
  register: Pick<IArtworkRegisterRepository, "findByStockCode">;
  locations: Pick<IStockLocationStore, "listLocations" | "addLocation">;
  consignors: Pick<IConsignorAgreementStore, "currentConsignors" | "setConsignor">;
};

export type ZohoSandboxTestSeedResult = {
  environment: string;
  /** Artist id by Zoho artist code; null when another artist holds the code (see `skipped`). */
  artists: Record<string, string | null>;
  locations: Record<string, string>;
  consignorPartyId: string;
  /**
   * Sandbox originals whose consignor is the test consignor, set by this or an earlier run.
   * Prints (LAX-PRI-...) have no consignor.
   */
  consigned: string[];
  /** Sandbox stock codes not in the register yet (the Zoho sync has not brought them in). */
  awaitingSync: string[];
  /** What this run wrote; empty on a second run. */
  created: string[];
  /** What was left alone, and why. */
  skipped: string[];
};

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

async function seedArtist(
  tx: Tx,
  artist: (typeof ZOHO_SANDBOX_TEST_ARTISTS)[number],
  created: string[],
  skipped: string[],
): Promise<string | null> {
  const holders = await tx
    .select({ id: shopArtist.id, slug: shopArtist.slug, code: shopArtist.zohoArtistCode })
    .from(shopArtist)
    .where(or(eq(shopArtist.zohoArtistCode, artist.code), eq(shopArtist.slug, artist.slug)));
  const byCode = holders.find((row) => row.code === artist.code);
  const bySlug = holders.find((row) => row.slug === artist.slug);
  if (byCode && byCode.slug !== artist.slug) {
    skipped.push(
      `artist:${artist.code}: Zoho artist code ${artist.code} is already held by the artist "${byCode.slug}"; left with them`,
    );
    return null;
  }
  if (bySlug) {
    if (bySlug.code === null) {
      await tx
        .update(shopArtist)
        .set({ zohoArtistCode: artist.code })
        .where(eq(shopArtist.id, bySlug.id));
      created.push(`artist:${artist.code}:code`);
    } else if (bySlug.code !== artist.code) {
      skipped.push(
        `artist:${artist.code}: the artist "${artist.slug}" now uses Zoho artist code ${bySlug.code}; left as staff set it`,
      );
      return null;
    }
    return bySlug.id;
  }
  await tx
    .insert(shopParty)
    .values({ id: artist.partyId, displayName: artist.name, kind: "artist" })
    .onConflictDoNothing({ target: shopParty.id });
  await tx.insert(shopArtist).values({
    id: artist.artistId,
    partyId: artist.partyId,
    slug: artist.slug,
    discipline: artist.discipline,
    shortBio: TEST_ARTIST_BIO,
    zohoArtistCode: artist.code,
  });
  created.push(`artist:${artist.code}`);
  return artist.artistId;
}

export async function seedZohoSandboxTestFixtures(
  db: Database,
  env: SeedTargetEnv,
  storesOn: ZohoSandboxTestStoresOn,
  now: Date = new Date(),
): Promise<ZohoSandboxTestSeedResult> {
  // Refuses production, and any database without the test or local mark, before any write.
  const target = await assertSeedTarget(db, ZOHO_SANDBOX_TEST_SEED, env);
  // One transaction: the stores' own transactions become savepoints, so a failed run leaves
  // nothing half written.
  return db.transaction(async (tx) => {
    const { register, locations: store, consignors } = storesOn(tx as unknown as Database);
    const created: string[] = [];
    const skipped: string[] = [];

    const artists: Record<string, string | null> = {};
    for (const artist of ZOHO_SANDBOX_TEST_ARTISTS) {
      artists[artist.code] = await seedArtist(tx, artist, created, skipped);
    }

    const existing = await store.listLocations({ includeRetired: true });
    const locations: Record<string, string> = {};
    for (const place of ZOHO_SANDBOX_TEST_LOCATIONS) {
      const found = existing.find((row) => row.name.toLowerCase() === place.name.toLowerCase());
      if (found) {
        locations[place.name] = found.id;
        if (found.status === "retired") {
          skipped.push(`location:${place.name}: retired by staff; left retired`);
        }
        continue;
      }
      const added = await store.addLocation({
        name: place.name,
        note: place.note,
        actor: ACTOR,
        now,
      });
      if (!added.ok) throw new Error(`[${ZOHO_SANDBOX_TEST_SEED}] ${place.name}: ${added.reason}`);
      locations[place.name] = added.location.id;
      created.push(`location:${place.name}`);
    }

    const consignor = ZOHO_SANDBOX_TEST_CONSIGNOR;
    const party = await tx
      .insert(shopParty)
      .values({ id: consignor.partyId, displayName: consignor.name, kind: "gallery" })
      .onConflictDoNothing({ target: shopParty.id })
      .returning({ id: shopParty.id });
    if (party.length > 0) created.push("consignor");

    const consigned: string[] = [];
    const awaitingSync: string[] = [];
    const registerIds = new Map<string, string>();
    for (const code of ZOHO_SANDBOX_TEST_STOCK_CODES) {
      const entry = await register.findByStockCode(code);
      if (!entry) awaitingSync.push(code);
      // Only originals have a consignor (shop-api refuses one on a print).
      else if (entry.kind === "original") registerIds.set(code, entry.id);
    }
    const current = await consignors.currentConsignors([...registerIds.values()]);
    for (const [code, registerId] of registerIds) {
      const link = current.get(registerId);
      if (link) {
        if (link.consignor.kind === "client" && link.consignor.partyId === consignor.partyId) {
          consigned.push(code);
        } else skipped.push(`consignor:${code}: staff already set its consignor; kept`);
        continue;
      }
      const set = await consignors.setConsignor({
        registerId,
        consignor: { kind: "client", partyId: consignor.partyId },
        reason: null,
        expectedCurrentId: null,
        actor: ACTOR,
        now,
      });
      if (!set.ok) {
        // Someone set it meanwhile, or the record went: theirs wins, the next run reports it.
        skipped.push(`consignor:${code}: ${set.reason}`);
        continue;
      }
      consigned.push(code);
      created.push(`consignor:${code}`);
    }

    return {
      environment: target.environment,
      artists,
      locations,
      consignorPartyId: consignor.partyId,
      consigned,
      awaitingSync,
      created,
      skipped,
    };
  });
}
