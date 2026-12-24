import type { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../schema/index.js";
import { DEMO_SEED_NOW } from "./demo-seed-clock.js";

/**
 * Three made-up clients for the LAX Auctions facts, for a test site where nobody has signed in to
 * LAX Auctions: one who joined there and signed in, an existing account that signed in, and one
 * who joined there but never finished. They are existing demo people (no accounts are added, so
 * the client counts the visual baselines capture stay as they are); only the use rows are new.
 *
 * Dates sit shortly before the demo clock. Set `LAX_AUCTIONS_RECORDING_FROM` to a day before
 * 2026-08-10 in the API and worker settings to see them: Bid admin shows nothing LAX Auctions
 * until that day is set.
 */
const DAY = 86_400_000;
const ago = (days: number, hours = 0) =>
  new Date(DEMO_SEED_NOW.getTime() - days * DAY + hours * 3_600_000);

/** The demo people the three rows belong to (ids from the legacy demo seed). */
export const LAX_AUCTIONS_FIXTURE_SUBJECTS = {
  joinedAndSignedIn: "90000000-0000-4000-8000-000000000004",
  existingSignedIn: "90000000-0000-4000-8000-000000000003",
  joinedNotFinished: "90000000-0000-4000-8000-000000000010",
} as const;

export const LAX_AUCTIONS_FIXTURE: ReadonlyArray<typeof schema.laxAuctionsUse.$inferInsert> = [
  {
    subjectId: LAX_AUCTIONS_FIXTURE_SUBJECTS.joinedAndSignedIn,
    joinedAt: ago(6, 2),
    firstSignedInAt: ago(6, 2.1),
    lastSignedInAt: ago(1),
  },
  {
    subjectId: LAX_AUCTIONS_FIXTURE_SUBJECTS.existingSignedIn,
    joinedAt: null,
    firstSignedInAt: ago(3),
    lastSignedInAt: ago(3),
  },
  {
    subjectId: LAX_AUCTIONS_FIXTURE_SUBJECTS.joinedNotFinished,
    joinedAt: ago(2),
    firstSignedInAt: null,
    lastSignedInAt: null,
  },
];

type Db = ReturnType<typeof drizzle<typeof schema>>;

/** Idempotent: running the seed again leaves the three rows as they are. */
export async function seedLaxAuctionsFixture(db: Db): Promise<void> {
  await db
    .insert(schema.laxAuctionsUse)
    .values([...LAX_AUCTIONS_FIXTURE])
    .onConflictDoNothing();
  console.log("  LAX Auctions fixture: 3 clients (joined and signed in, existing, not finished)");
}
