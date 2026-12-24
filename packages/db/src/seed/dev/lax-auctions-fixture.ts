import { LONDON_TIME_ZONE, startOfWeek } from "@auction/datetime";
import { inArray } from "drizzle-orm";
import type { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../schema/index.js";

/**
 * Three made-up clients for the LAX Auctions facts, for a test site where nobody has signed in to
 * LAX Auctions: one who joined there and signed in, an existing account that signed in, and one
 * who joined there but never finished. They are existing demo people (no accounts are added, so
 * the client counts the visual baselines capture stay as they are); only the use rows are new.
 *
 * The sign-ins are dated from the moment the seed runs, inside the current London week (and so
 * the current month), so the overview's week and month counts and the Clients list's "This week"
 * range show them. The joined fact takes the person's own account creation date, as the real
 * record does. Set `LAX_AUCTIONS_RECORDING_FROM` in the API and worker settings to a day before
 * the seed ran: Bid admin shows nothing LAX Auctions until that day is set.
 */
const HOUR = 3_600_000;

/** The demo people the three rows belong to (ids from the legacy demo seed). */
export const LAX_AUCTIONS_FIXTURE_SUBJECTS = {
  joinedAndSignedIn: "90000000-0000-4000-8000-000000000004",
  existingSignedIn: "90000000-0000-4000-8000-000000000003",
  joinedNotFinished: "90000000-0000-4000-8000-000000000010",
} as const;

type Row = typeof schema.laxAuctionsUse.$inferInsert;

/**
 * The three rows for a seed run at `now`. `createdAt` is each person's account creation time.
 * A sign-in sits `hoursAgo` before `now`, held inside the current London week and never before
 * the account existed or after `now`.
 */
export function buildLaxAuctionsFixture(
  now: Date,
  createdAt: Readonly<Record<string, Date>>,
): Row[] {
  const weekStart = startOfWeek(now, LONDON_TIME_ZONE).getTime();
  const signInAt = (subjectId: string, hoursAgo: number) => {
    const earliest = Math.max(weekStart, createdAt[subjectId]?.getTime() ?? weekStart);
    return new Date(Math.min(now.getTime(), Math.max(earliest, now.getTime() - hoursAgo * HOUR)));
  };
  const { joinedAndSignedIn, existingSignedIn, joinedNotFinished } = LAX_AUCTIONS_FIXTURE_SUBJECTS;
  return [
    {
      subjectId: joinedAndSignedIn,
      joinedAt: createdAt[joinedAndSignedIn] ?? null,
      firstSignedInAt: signInAt(joinedAndSignedIn, 30),
      lastSignedInAt: signInAt(joinedAndSignedIn, 2),
    },
    {
      subjectId: existingSignedIn,
      joinedAt: null,
      firstSignedInAt: signInAt(existingSignedIn, 20),
      lastSignedInAt: signInAt(existingSignedIn, 20),
    },
    {
      subjectId: joinedNotFinished,
      joinedAt: createdAt[joinedNotFinished] ?? null,
      firstSignedInAt: null,
      lastSignedInAt: null,
    },
  ];
}

type Db = ReturnType<typeof drizzle<typeof schema>>;

/** Idempotent: running the seed again leaves the rows it already wrote as they are. */
export async function seedLaxAuctionsFixture(db: Db, now: Date = new Date()): Promise<void> {
  const people = await db
    .select({
      subjectId: schema.bidIdentityDirectory.subjectId,
      createdAt: schema.bidIdentityDirectory.identityCreatedAt,
    })
    .from(schema.bidIdentityDirectory)
    .where(
      inArray(schema.bidIdentityDirectory.subjectId, Object.values(LAX_AUCTIONS_FIXTURE_SUBJECTS)),
    );
  const createdAt = Object.fromEntries(people.map((p) => [p.subjectId, p.createdAt]));
  const rows = buildLaxAuctionsFixture(now, createdAt).filter((row) => row.subjectId in createdAt);
  if (rows.length > 0) {
    await db.insert(schema.laxAuctionsUse).values(rows).onConflictDoNothing();
  }
  console.log(
    `  LAX Auctions fixture: ${rows.length} of 3 clients (joined and signed in, existing, not finished)`,
  );
}
