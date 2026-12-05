/**
 * What Bid keeps about a person's use of LAX Auctions: when their account was created during a
 * LAX Auctions sign-in, and the first and latest time LAX Account signed them in there. The rules
 * live here once; the SQL upsert mirrors them with `least` and `greatest`.
 */
export type LaxAuctionsUse = {
  /** Set once, when the account was created during a LAX Auctions sign-in. Never moves. */
  joinedAt: Date | null;
  /** The earliest sign-in seen. Set together with `lastSignedInAt`. */
  firstSignedInAt: Date | null;
  /** The latest sign-in seen. Set together with `firstSignedInAt`. */
  lastSignedInAt: Date | null;
};

export const NO_LAX_AUCTIONS_USE: LaxAuctionsUse = {
  joinedAt: null,
  firstSignedInAt: null,
  lastSignedInAt: null,
};

function earlier(a: Date | null, b: Date | null): Date | null {
  if (a === null) return b;
  if (b === null) return a;
  return a.getTime() <= b.getTime() ? a : b;
}

function later(a: Date | null, b: Date | null): Date | null {
  if (a === null) return b;
  if (b === null) return a;
  return a.getTime() >= b.getTime() ? a : b;
}

/** True when the record states nothing, so there is no row to keep. */
export function isEmptyLaxAuctionsUse(use: LaxAuctionsUse): boolean {
  return use.joinedAt === null && use.firstSignedInAt === null;
}

/** Folds one issued sign-in into the record: first keeps the earliest time, last the latest. */
export function recordLaxAuctionsSignIn(use: LaxAuctionsUse | null, at: Date): LaxAuctionsUse {
  const current = use ?? NO_LAX_AUCTIONS_USE;
  return {
    joinedAt: current.joinedAt,
    firstSignedInAt: earlier(current.firstSignedInAt, at),
    lastSignedInAt: later(current.lastSignedInAt, at),
  };
}

/** Records that the account was created during a LAX Auctions sign-in. The first time stays. */
export function recordLaxAuctionsJoined(
  use: LaxAuctionsUse | null,
  joinedAt: Date,
): LaxAuctionsUse {
  const current = use ?? NO_LAX_AUCTIONS_USE;
  return { ...current, joinedAt: current.joinedAt ?? joinedAt };
}

export type LaxAuctionsAccountUse = {
  use: LaxAuctionsUse | null;
  /** When the account itself was created. */
  accountCreatedAt: Date;
};

/**
 * Folds a retired account's record into the surviving one's: earliest first, latest last, and
 * "joined" follows whichever account was created first. Returns null when neither stated anything.
 */
export function mergeLaxAuctionsUse(
  surviving: LaxAuctionsAccountUse,
  retired: LaxAuctionsAccountUse,
): LaxAuctionsUse | null {
  const a = surviving.use ?? NO_LAX_AUCTIONS_USE;
  const b = retired.use ?? NO_LAX_AUCTIONS_USE;
  const retiredFirst = retired.accountCreatedAt.getTime() < surviving.accountCreatedAt.getTime();
  const merged: LaxAuctionsUse = {
    joinedAt: retiredFirst ? b.joinedAt : a.joinedAt,
    firstSignedInAt: earlier(a.firstSignedInAt, b.firstSignedInAt),
    lastSignedInAt: later(a.lastSignedInAt, b.lastSignedInAt),
  };
  return isEmptyLaxAuctionsUse(merged) ? null : merged;
}
