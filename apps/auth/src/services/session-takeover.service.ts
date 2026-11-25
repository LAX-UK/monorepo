/** Most earlier names (sign-in ids) one record keeps; the oldest are dropped first. */
export const MAX_LINEAGE_PER_SESSION = 20;

/** A sign-in record, as far as taking over is concerned. */
export type SessionSnapshot = {
  id: string;
  userId: string;
  /** When the person first signed in on this browser: the record's own start if none was carried. */
  signedInAt: Date;
  /** Earlier ids this record already stands for. */
  previousSids: readonly string[];
  /** When each earlier id was taken over, so the oldest are the ones dropped past the cap. */
  previousCreatedAt?: Readonly<Record<string, Date>>;
};

export type NewSession = { id: string; userId: string; createdAt: Date };

export type TakeoverPlan = {
  /** The same person's records in this browser: deleted, remembered as earlier names. */
  sameSubject: SessionSnapshot[];
  /** Another person's records in this browser: ended, with a back-channel sign-out. */
  otherSubject: SessionSnapshot[];
  /** The original start of the sign-in, carried over to the new record. */
  signedInAt: Date;
};

/**
 * Decides what a new sign-in does to the records the same browser already had. Whose record it is
 * comes from the signed-in person on each record, never from the device marker.
 */
export function planTakeover(fresh: NewSession, prior: readonly SessionSnapshot[]): TakeoverPlan {
  const sameSubject = prior.filter((session) => session.userId === fresh.userId);
  const otherSubject = prior.filter((session) => session.userId !== fresh.userId);
  const signedInAt = sameSubject.reduce(
    (earliest, session) => (session.signedInAt < earliest ? session.signedInAt : earliest),
    fresh.createdAt,
  );
  return { sameSubject, otherSubject, signedInAt };
}

export type TakeoverWrite = TakeoverPlan & {
  newSessionId: string;
  userId: string;
  deviceHash: string | null;
  country: string | null;
  maxLineage: number;
  now: Date;
};

/** Reads a sign-in record as it stands, before something changes it. */
export interface SessionSnapshotReader {
  /** The record and the earlier ids it stands for, or null when it is gone or not found. */
  snapshotOf(sessionId: string): Promise<SessionSnapshot | null>;
}

export interface SessionTakeoverStore {
  findSession(sessionId: string): Promise<NewSession | null>;
  snapshot(sessionId: string): Promise<SessionSnapshot | null>;
  /**
   * Records still signed in, other than `excludeId`, that the new sign-in may replace: the
   * previous record the request's own session cookie named (whoever's it is), and records of
   * `userId` that carry the same device hash. Another person's record is matched by the marker
   * never: ending someone's sign-in takes the cookie that holds it.
   */
  findLive(input: {
    userId: string;
    previousSessionId: string | null;
    deviceHash: string | null;
    excludeId: string;
    now: Date;
  }): Promise<SessionSnapshot[]>;
  /** One transaction: remember, repoint, delete the old records and stamp the new one. */
  replace(write: TakeoverWrite): Promise<void>;
}

/**
 * Ends another person's relying-party sessions for records that are about to be deleted. The work
 * is `reserve`d (made durable) before the records go and `run` once they have, so a crash in
 * between cannot leave their products signed in.
 */
export interface EndedSessionNotifier {
  reserve(input: {
    userId: string;
    sessionIds: readonly string[];
  }): Promise<{ run(): Promise<void> }>;
}

/** Keeps a person within their cap of browsers once a new sign-in is recorded. */
export interface SessionCapEnforcer {
  enforce(input: { userId: string; keepSessionId: string }): Promise<number>;
}

/**
 * One rule for every sign-in that sets a new session cookie (password, email link, Google or
 * Apple, two-step, passkey, "Confirm it's you", switching account): the new record takes over what
 * the browser already had.
 *
 * - Same person: the old record is deleted and its id is kept as an earlier name of the new one,
 *   so a product that still holds the old id keeps working. The original sign-in time is carried.
 * - Different person: the old record the browser's own session cookie held is ended completely,
 *   with a back-channel sign-out for every id it stood for, so the previous person is signed out of
 *   every LAX product in this browser. A record found only through the device marker is left alone
 *   unless it is the same person's.
 * - Either way, the person is then held to their cap of browsers (see SessionCap).
 */
export class SessionTakeoverService {
  constructor(
    private readonly store: SessionTakeoverStore,
    private readonly ended: EndedSessionNotifier,
    private readonly cap: SessionCapEnforcer,
    private readonly now: () => Date = () => new Date(),
    private readonly onCapFailed?: (error: unknown, userId: string) => void,
  ) {}

  /**
   * `rotatedFrom` is a record the sign-in library deleted while making the new one (turning
   * two-step verification on or off swaps the record for a new one in the same request). It no
   * longer exists to be found, so the caller read it beforehand; it is replaced like any other
   * record of the same person, so the products that signed in through it keep resolving to the
   * new record.
   */
  async takeOver(input: {
    newSessionId: string;
    previousSessionId: string | null;
    deviceHash: string | null;
    country: string | null;
    rotatedFrom?: SessionSnapshot | null;
  }): Promise<void> {
    const fresh = await this.store.findSession(input.newSessionId);
    if (!fresh) return;
    const now = this.now();
    const found = await this.store.findLive({
      userId: fresh.userId,
      previousSessionId: input.previousSessionId,
      deviceHash: input.deviceHash,
      excludeId: fresh.id,
      now,
    });
    const { rotatedFrom } = input;
    const prior =
      rotatedFrom && rotatedFrom.id !== fresh.id && !found.some((s) => s.id === rotatedFrom.id)
        ? [...found, rotatedFrom]
        : found;
    const plan = planTakeover(fresh, prior);
    // Durable before the other person's records are deleted: once they are gone nothing else
    // remembers which products to sign out.
    const reservations = await Promise.all(
      groupByUser(plan.otherSubject).map(([userId, sessions]) =>
        this.ended.reserve({
          userId,
          sessionIds: sessions.flatMap((session) => [session.id, ...session.previousSids]),
        }),
      ),
    );
    await this.store.replace({
      ...plan,
      newSessionId: fresh.id,
      userId: fresh.userId,
      deviceHash: input.deviceHash,
      country: input.country,
      maxLineage: MAX_LINEAGE_PER_SESSION,
      now,
    });
    await Promise.all(reservations.map((reservation) => reservation.run()));
    // After the new record stands, so the count includes it and it is never the one ended.
    // The sign-in stands whether or not this succeeds. A failure is reported, and the sweep's
    // over-cap pass enforces the cap within a minute.
    try {
      await this.cap.enforce({ userId: fresh.userId, keepSessionId: fresh.id });
    } catch (error) {
      this.onCapFailed?.(error, fresh.userId);
    }
  }
}

function groupByUser(sessions: readonly SessionSnapshot[]): [string, SessionSnapshot[]][] {
  const byUser = new Map<string, SessionSnapshot[]>();
  for (const session of sessions) {
    byUser.set(session.userId, [...(byUser.get(session.userId) ?? []), session]);
  }
  return [...byUser];
}
