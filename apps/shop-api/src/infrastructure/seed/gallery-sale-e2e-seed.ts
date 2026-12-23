/**
 * The fixture prints listing and client for the gallery print sale browser gate in LAX Admin
 * (docs/design/zoho-catalogue-master.md, 2.3): one published listing whose LAX prints are on sale,
 * so the spec records a gallery sale with a client and one without, and one made-up client to
 * choose. Written through the stores shop-api uses (the artwork import and sale authority), so the
 * prints are allocated as at checkout.
 *
 * Idempotent: the listing is found by its import key and the client by its name; prints are
 * authorised again only up to the ones still unsold. The records are made up, so this runs only on
 * a hermetic local database (marked "local" and at a local address), such as the CI stack.
 */
import { type Database, type SeedTargetEnv, assertSeedTarget } from "@auction/db";
import { shopArtwork, shopParty } from "@auction/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { createDrizzleArtworkImportRepository } from "../drizzle-artwork-import.repository.js";
import { createDrizzleSaleAuthorityWriter } from "../drizzle-sale-authority.writer.js";
import { grantSeedAuthorityForArtwork } from "./edition-stock-seed.js";

export const GALLERY_SALE_E2E_SEED = "seed:gallery-sale";

/** The listing the spec searches the Print picker for. Unique to this seed. */
export const GALLERY_SALE_E2E_TITLE = "Gallery fixture print";
/** The client the spec searches the Client picker for. Made up. */
export const GALLERY_SALE_E2E_CLIENT = "Gallery Fixture Client";

const IMPORT_KEY = "e2e:gallery-sale:print";

export type GallerySaleE2eSeedResult = { artworkId: string; clientPartyId: string };

export async function seedGallerySaleE2eFixtures(
  db: Database,
  env: SeedTargetEnv,
): Promise<GallerySaleE2eSeedResult> {
  const target = await assertSeedTarget(db, GALLERY_SALE_E2E_SEED, env);
  if (!target.hermetic) {
    throw new Error(
      `[${GALLERY_SALE_E2E_SEED}] refusing to seed: the database is marked "${target.environment}", not a hermetic local one`,
    );
  }
  const [existing] = await db
    .select({ id: shopArtwork.id })
    .from(shopArtwork)
    .where(eq(shopArtwork.importKey, IMPORT_KEY))
    .limit(1);
  const artworkId =
    existing?.id ??
    (
      await createDrizzleArtworkImportRepository(db, "off").importArtwork({
        importKey: IMPORT_KEY,
        publishOnCreate: true,
        slug: "gallery-fixture-print",
        title: GALLERY_SALE_E2E_TITLE,
        description: "A made-up prints listing for the gallery sale browser gate.",
        primaryImageUrl: null,
        artistSlug: "gallery-fixture-artist",
        artistDisplayName: "Gallery Fixture Artist",
        eligibleForEditionAllocation: true,
        printPricePence: 45_000,
      })
    ).artworkId;
  const writer = createDrizzleSaleAuthorityWriter(db, "off");
  await grantSeedAuthorityForArtwork(db, writer.grantSaleAuthority.bind(writer), artworkId);

  const [client] = await db
    .select({ id: shopParty.id })
    .from(shopParty)
    .where(
      and(eq(shopParty.displayName, GALLERY_SALE_E2E_CLIENT), isNull(shopParty.identitySubjectId)),
    )
    .limit(1);
  const clientPartyId =
    client?.id ??
    requireRow(
      (
        await db
          .insert(shopParty)
          .values({ displayName: GALLERY_SALE_E2E_CLIENT, kind: "person" })
          .returning({ id: shopParty.id })
      )[0],
    ).id;
  return { artworkId, clientPartyId };
}

function requireRow<T>(row: T | undefined): T {
  if (!row) throw new Error(`[${GALLERY_SALE_E2E_SEED}] the insert returned no row`);
  return row;
}
