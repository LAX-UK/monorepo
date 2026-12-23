import { describe, expect, it } from "vitest";
import {
  type LaxAuctionsUse,
  NO_LAX_AUCTIONS_USE,
  isEmptyLaxAuctionsUse,
  mergeLaxAuctionsUse,
  recordLaxAuctionsJoined,
  recordLaxAuctionsSignIn,
} from "./lax-auctions-use.js";

const d = (iso: string) => new Date(iso);
const T1 = d("2027-01-11T09:00:00Z");
const T2 = d("2027-01-12T09:00:00Z");
const T3 = d("2027-01-13T09:00:00Z");

describe("recordLaxAuctionsSignIn", () => {
  it("sets first and last together on the first sign-in", () => {
    expect(recordLaxAuctionsSignIn(null, T2)).toEqual({
      joinedAt: null,
      firstSignedInAt: T2,
      lastSignedInAt: T2,
    });
  });

  it("keeps the earliest as first and the latest as last, in any order", () => {
    for (const order of [
      [T1, T2, T3],
      [T3, T2, T1],
      [T2, T3, T1],
      [T2, T1, T3],
    ]) {
      const use = order.reduce<LaxAuctionsUse | null>(
        (acc, at) => recordLaxAuctionsSignIn(acc, at),
        null,
      );
      expect(use?.firstSignedInAt).toEqual(T1);
      expect(use?.lastSignedInAt).toEqual(T3);
    }
  });

  it("is idempotent for the same time and leaves joined alone", () => {
    const once = recordLaxAuctionsJoined(recordLaxAuctionsSignIn(null, T2), T1);
    expect(recordLaxAuctionsSignIn(once, T2)).toEqual(once);
  });
});

describe("recordLaxAuctionsJoined", () => {
  it("is set once and never moves", () => {
    const first = recordLaxAuctionsJoined(null, T2);
    expect(recordLaxAuctionsJoined(first, T1).joinedAt).toEqual(T2);
    expect(recordLaxAuctionsJoined(first, T3).joinedAt).toEqual(T2);
  });

  it("states no sign-in", () => {
    const use = recordLaxAuctionsJoined(null, T1);
    expect(use.firstSignedInAt).toBeNull();
    expect(use.lastSignedInAt).toBeNull();
    expect(isEmptyLaxAuctionsUse(use)).toBe(false);
  });
});

describe("mergeLaxAuctionsUse", () => {
  const earlierAccount = d("2020-01-01T00:00:00Z");
  const laterAccount = d("2025-01-01T00:00:00Z");

  it("takes the earlier first, the later last, and joined from the account created first", () => {
    const retired = {
      use: { joinedAt: T1, firstSignedInAt: T1, lastSignedInAt: T2 },
      accountCreatedAt: earlierAccount,
    };
    const surviving = {
      use: { joinedAt: T3, firstSignedInAt: T2, lastSignedInAt: T3 },
      accountCreatedAt: laterAccount,
    };
    expect(mergeLaxAuctionsUse(surviving, retired)).toEqual({
      joinedAt: T1,
      firstSignedInAt: T1,
      lastSignedInAt: T3,
    });
  });

  it("keeps the surviving account's joined when it was created first", () => {
    const surviving = {
      use: { joinedAt: T1, firstSignedInAt: null, lastSignedInAt: null },
      accountCreatedAt: earlierAccount,
    };
    const retired = {
      use: { joinedAt: T3, firstSignedInAt: T3, lastSignedInAt: T3 },
      accountCreatedAt: laterAccount,
    };
    expect(mergeLaxAuctionsUse(surviving, retired)?.joinedAt).toEqual(T1);
  });

  it("merges with a side that has no record, and returns null when neither has one", () => {
    const only = {
      use: { joinedAt: null, firstSignedInAt: T1, lastSignedInAt: T1 },
      accountCreatedAt: laterAccount,
    };
    expect(mergeLaxAuctionsUse({ use: null, accountCreatedAt: earlierAccount }, only)).toEqual(
      only.use,
    );
    expect(
      mergeLaxAuctionsUse(
        { use: null, accountCreatedAt: earlierAccount },
        { use: NO_LAX_AUCTIONS_USE, accountCreatedAt: laterAccount },
      ),
    ).toBeNull();
  });
});
