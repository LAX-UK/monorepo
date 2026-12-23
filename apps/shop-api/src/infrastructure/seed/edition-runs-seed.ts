import type { Database } from "@auction/db";
import { shopArtwork, shopEdition } from "@auction/db/schema";
import {
  DEFAULT_OPEN_RATIO,
  type EditionFacts,
  type EditionRunSpec,
  NO_OPEN_PRINTS,
  type OpenPeriodTotals,
  type ProofsKept,
  allocateOpenBatch,
  apportionOpenPrints,
  openRatioOf,
} from "@auction/shop-domain";
import { and, eq } from "drizzle-orm";
import type { ImportArtworkHandler } from "../../application/handlers/import-artwork.handler.js";
import { createDrizzleEditionFactsRepository } from "../drizzle-edition-facts.repository.js";
import { createDrizzleEditionRunRepository } from "../drizzle-edition-run.repository.js";
import { insertEditionRun } from "../insert-planned-editions.js";
import type { GrantSaleAuthorityFn } from "./edition-stock-seed.js";
import { grantSeedAuthorityForArtwork } from "./edition-stock-seed.js";

const SEED_CONFIRMED_BY = "seed:catalogue";
const SEED_CONFIRMED_AT = new Date("2026-10-28T09:00:00Z");

const NO_PROOFS: ProofsKept = { ap: 0, pp: 0, hc: 0, bat: 0 };

const confirmed = (facts: Omit<EditionFacts, "confirmed">): EditionFacts => ({
  ...facts,
  confirmed: { by: SEED_CONFIRMED_BY, at: SEED_CONFIRMED_AT },
});

const handSignedInPencil = {
  kind: "hand_signed",
  medium: "pencil",
  place: "front_lower_margin",
} as const;

const artistPaperWithPrint = {
  kind: "included",
  issuer: "artist",
  form: "paper",
  arrives: { kind: "with_print" },
  numberedToMatch: true,
} as const;

const UNSIGNED_UNNUMBERED = confirmed({
  numbering: "none",
  signature: { kind: "unsigned" },
  certificate: { kind: "none" },
});

/** Confirmed facts for runs the foundation catalogue already creates. */
const FACTS_FOR_EXISTING: ReadonlyArray<{ slug: string; facts: EditionFacts }> = [
  {
    slug: "harbor-print",
    facts: confirmed({
      numbering: "on_print",
      signature: handSignedInPencil,
      certificate: artistPaperWithPrint,
    }),
  },
  {
    slug: "vessel-study",
    facts: confirmed({
      numbering: "on_certificate",
      signature: { kind: "plate_signed" },
      // A publisher's certificate: a London Art Exchange one needs a recorded authority and the flag.
      certificate: {
        kind: "included",
        issuer: "publisher",
        form: "digital",
        arrives: { kind: "with_print" },
        numberedToMatch: true,
      },
    }),
  },
  { slug: "reed-study", facts: UNSIGNED_UNNUMBERED },
  {
    slug: "acceptance-stripe-print",
    facts: confirmed({
      numbering: "on_print",
      signature: { kind: "hand_signed", medium: "ink", place: "back" },
      certificate: { kind: "none" },
    }),
  },
];

type RunFixture = {
  slug: string;
  title: string;
  description: string;
  size: string;
  printPricePence: number;
  rarity: "limited_edition" | "open_edition";
  run: EditionRunSpec;
  proofsKept?: ProofsKept;
  facts: EditionFacts;
  /**
   * How an open run is put on sale: batches to add, in order, each apportioned by the run's ratio.
   * These runs have no sold original, so LAX holds the collector's part.
   */
  batches?: ReadonlyArray<{
    quantity: number;
    custodyStatus: "unprinted" | "stored";
    storageLocation?: string;
  }>;
};

const ARTIST = {
  artistSlug: "edition-runs-artist",
  artistDisplayName: "Ines Calder",
  artistDiscipline: "Printmaker",
} as const;

const HARBOUR_SLUG = "harbour-at-dusk";

/**
 * Runs beyond the LAX standard one, so test shows custom, open, proof and companion listings.
 * The proof and the companion link to Harbour at dusk, which must be created first.
 */
const FIXTURES: readonly RunFixture[] = [
  {
    slug: HARBOUR_SLUG,
    title: "Harbour at dusk",
    description: "Fishing boats at rest as the light goes, printed from the artist's original.",
    size: "60 × 45 cm",
    printPricePence: 42_000,
    rarity: "limited_edition",
    run: { type: "lax_standard" },
    proofsKept: { ap: 3, pp: 0, hc: 0, bat: 1 },
    facts: confirmed({
      numbering: "on_print",
      signature: handSignedInPencil,
      certificate: artistPaperWithPrint,
    }),
  },
  {
    slug: "composition-1964",
    title: "Composition 1964",
    description: "A posthumous edition from the artist's estate, stamped rather than signed.",
    size: "70 × 50 cm",
    printPricePence: 36_000,
    rarity: "limited_edition",
    run: {
      type: "custom_limited",
      size: 40,
      allocation: { buyer: 0, artist: 30, lax: 10 },
      linkedToOriginal: false,
    },
    facts: confirmed({
      numbering: "on_print",
      signature: { kind: "estate_stamped" },
      certificate: {
        kind: "included",
        issuer: "publisher",
        form: "paper",
        arrives: { kind: "separately", withinWeeks: 4 },
        numberedToMatch: true,
      },
    }),
  },
  {
    slug: "shoreline-estate",
    title: "Shoreline, estate edition",
    description: "A small estate edition, signed by the estate on the back of each print.",
    size: "50 × 40 cm",
    printPricePence: 28_000,
    rarity: "limited_edition",
    run: {
      type: "custom_limited",
      size: 12,
      allocation: { buyer: 0, artist: 8, lax: 4 },
      linkedToOriginal: false,
    },
    facts: confirmed({
      numbering: "on_print",
      signature: { kind: "estate_signed", place: "back" },
      certificate: {
        kind: "included",
        issuer: "publisher",
        form: "paper",
        arrives: { kind: "with_print" },
        numberedToMatch: true,
      },
    }),
  },
  {
    slug: "night-garden",
    title: "Night garden",
    description: "An open edition print with no limit on the number made.",
    size: "40 × 30 cm",
    printPricePence: 9_500,
    rarity: "open_edition",
    // The default 10 / 10 / 4, with no original sold: LAX holds the collector's part.
    run: { type: "open", ratio: DEFAULT_OPEN_RATIO },
    facts: UNSIGNED_UNNUMBERED,
    batches: [
      // 20 prints: 9 / 8 / 3, the collector's 9 held by LAX.
      { quantity: 20, custodyStatus: "stored", storageLocation: "Plan chest B, drawer 3" },
      // 10 more, apportioned with the first 20: 4 / 4 / 2, for 13 / 12 / 5 after 30.
      { quantity: 10, custodyStatus: "unprinted" },
    ],
  },
  {
    slug: "harbour-at-dusk-artists-proof",
    title: "Harbour at dusk (artist's proof)",
    description: "Three artist's proofs of Harbour at dusk, kept outside the edition.",
    size: "60 × 45 cm",
    printPricePence: 65_000,
    rarity: "limited_edition",
    run: {
      type: "proof",
      proofType: "ap",
      size: 3,
      owner: "artist",
      mainRunId: "",
      proofsKeptOnMain: 3,
    },
    facts: confirmed({
      numbering: "on_print",
      signature: handSignedInPencil,
      certificate: artistPaperWithPrint,
    }),
  },
  {
    slug: "harbour-at-dusk-unsigned",
    title: "Harbour at dusk, unsigned",
    description: "The same image as an unsigned open edition.",
    size: "60 × 45 cm",
    printPricePence: 9_500,
    rarity: "open_edition",
    run: {
      type: "companion",
      mainRunId: "",
      // A run from before the collector share: 50 % artist, read as 0 / 50 / 50.
      run: { type: "open", ratio: { buyer: 0, artist: 50, lax: 50 } },
    },
    facts: UNSIGNED_UNNUMBERED,
    batches: [{ quantity: 10, custodyStatus: "unprinted" }],
  },
];

/** Gives each print in storage the short code printed on its stock label, such as NG0001. */
async function labelStoredPrints(db: Database, artworkId: string, slug: string): Promise<void> {
  const prefix = slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase())
    .join("");
  const stored = await db
    .select({ id: shopEdition.id, stockRef: shopEdition.stockRef })
    .from(shopEdition)
    .where(and(eq(shopEdition.artworkId, artworkId), eq(shopEdition.custodyStatus, "stored")));
  for (const print of stored) {
    await db
      .update(shopEdition)
      .set({ labelCode: `${prefix}${String(print.stockRef).padStart(4, "0")}` })
      .where(eq(shopEdition.id, print.id));
  }
}

/**
 * Confirms the facts of the demo runs and adds custom, open, proof and companion runs. Every
 * step skips what is already there, so it is safe to run again.
 */
export async function seedEditionRuns(
  importArtwork: ImportArtworkHandler,
  db: Database,
  grantSaleAuthority?: GrantSaleAuthorityFn,
): Promise<void> {
  const runs = createDrizzleEditionRunRepository(db);
  const facts = createDrizzleEditionFactsRepository(db);

  const idOfSlug = async (slug: string): Promise<string | null> => {
    const [row] = await db
      .select({ id: shopArtwork.id })
      .from(shopArtwork)
      .where(eq(shopArtwork.slug, slug))
      .limit(1);
    return row?.id ?? null;
  };

  for (const { slug, facts: value } of FACTS_FOR_EXISTING) {
    const artworkId = await idOfSlug(slug);
    if (artworkId && !(await facts.getFacts(artworkId))) await facts.saveFacts(artworkId, value);
  }

  const mainRunId = new Map<string, string>();
  for (const fixture of FIXTURES) {
    const { artworkId, created } = await importArtwork({
      importKey: `seed:shop:edition-run:${fixture.slug}`,
      publishOnCreate: true,
      slug: fixture.slug,
      title: fixture.title,
      description: fixture.description,
      primaryImageUrl: "/shop/home/artwork-warm-basket.webp",
      dimensions: fixture.size,
      medium: "Giclée print on archival paper",
      yearCreated: 2024,
      saleState: "for_sale",
      ...ARTIST,
      eligibleForEditionAllocation: true,
      printPricePence: fixture.printPricePence,
      objectType: "print",
      rarity: fixture.rarity,
    });
    mainRunId.set(fixture.slug, artworkId);
    if (!created) continue;

    const spec: EditionRunSpec =
      fixture.run.type === "proof" || fixture.run.type === "companion"
        ? { ...fixture.run, mainRunId: mainRunId.get(HARBOUR_SLUG) ?? "" }
        : fixture.run;
    if (spec.type !== "lax_standard") {
      // The import made the LAX standard run; none of its prints has been offered or sold yet.
      await db.delete(shopEdition).where(eq(shopEdition.artworkId, artworkId));
      const [{ artistId } = { artistId: "" }] = await db
        .select({ artistId: shopArtwork.artistId })
        .from(shopArtwork)
        .where(eq(shopArtwork.id, artworkId));
      await insertEditionRun(db, { artworkId, artistId, run: spec });
    }
    await runs.saveRun(artworkId, { spec, proofsKept: fixture.proofsKept ?? NO_PROOFS });

    const ratio = openRatioOf(spec);
    let totals: OpenPeriodTotals = { ...NO_OPEN_PRINTS };
    for (const { quantity, ...batch } of fixture.batches ?? []) {
      if (!ratio) throw new Error(`${fixture.slug}: only an open run takes stock batches`);
      const apportioned = apportionOpenPrints(ratio, totals, quantity);
      totals = apportioned.totals;
      const counts = allocateOpenBatch(apportioned.parts, { known: false });
      await runs.addStockBatch({
        artworkId,
        ratioPeriod: 0,
        buyerCount: counts.buyer,
        artistCount: counts.artist,
        laxCount: counts.lax,
        heldForBuyerCount: counts.heldForBuyer,
        buyerPartyId: null,
        ...batch,
        addedBySubjectId: SEED_CONFIRMED_BY,
      });
    }
    await labelStoredPrints(db, artworkId, fixture.slug);
    if (grantSaleAuthority) {
      // Open, proof and companion prints are offered by every owner, by stock reference.
      const owners =
        spec.type === "lax_standard" || spec.type === "custom_limited" ? "lax" : "every_owner";
      await grantSeedAuthorityForArtwork(db, grantSaleAuthority, artworkId, { owners });
    }
  }

  for (const fixture of FIXTURES) {
    const artworkId = mainRunId.get(fixture.slug);
    if (artworkId && !(await facts.getFacts(artworkId)))
      await facts.saveFacts(artworkId, fixture.facts);
  }
}
