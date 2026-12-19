import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createRedisClient } from "@auction/observability/redis-client";
import type { SessionStore, StaffSessionRecord } from "../ports/session-store";

/** Marks a claimed sign-in settled only while it is still claimed (a sign-out may have ended it). */
const SETTLE_PENDING_LOGIN_SCRIPT = `
if redis.call('get', KEYS[1]) ~= 'claimed' then return 0 end
redis.call('set', KEYS[1], ARGV[1], 'KEEPTTL')
return 1
`;

/** Ends a pending sign-in whatever its stage and returns what it held before. */
const REVOKE_PENDING_LOGIN_SCRIPT = `
local previous = redis.call('get', KEYS[1])
redis.call('set', KEYS[1], 'revoked', 'EX', ARGV[1])
return previous
`;

/**
 * Rewrites a session and its indexes only while the session key still exists.
 *
 * Redis Cluster: the session, subject-index and sid-index keys hash to different slots, so this
 * script fails with CROSSSLOT on a cluster. It is correct on the single primary this runs on; if
 * the store moves to a cluster, give the three keys one hash tag (for example
 * `{session-id}`) before using it.
 */
const REPLACE_IF_LIVE_SCRIPT = `
if redis.call('exists', KEYS[1]) == 0 then return 0 end
redis.call('set', KEYS[1], ARGV[1], 'EX', ARGV[2])
redis.call('sadd', KEYS[2], ARGV[3])
redis.call('expire', KEYS[2], ARGV[2])
if KEYS[3] then redis.call('set', KEYS[3], ARGV[3], 'EX', ARGV[2]) end
return 1
`;

const SETTLED_PREFIX = "session:";

function deriveKey(raw: string): Buffer {
  return createHash("sha256").update(raw).digest();
}

function encryptJson(key: Buffer, value: StaffSessionRecord): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const payload = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, payload]).toString("base64url");
}

function decryptJson(key: Buffer, raw: string): StaffSessionRecord {
  const buf = Buffer.from(raw, "base64url");
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const data = buf.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const json = Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  return JSON.parse(json) as StaffSessionRecord;
}

export function createRedisSessionStore(input: {
  redisUrl: string;
  encryptionKey: string;
  keyPrefix?: string;
}): SessionStore {
  const redis = createRedisClient(input.redisUrl, {
    maxRetriesPerRequest: 1,
    connectTimeout: 3_000,
    lazyConnect: true,
  });
  const keyPrefix = input.keyPrefix ?? "lax-account:session:";
  const idxSidPrefix = "lax-account:idx:sid:";
  const idxSubPrefix = "lax-account:idx:sub:";
  const jtiPrefix = "lax-account:logout-jti:";
  const pendingLoginPrefix = "lax-account:pending-login:";
  const cryptoKey = deriveKey(input.encryptionKey);
  const locks = new Map<string, Promise<unknown>>();

  function readRecord(raw: string | null): StaffSessionRecord | null {
    if (!raw) return null;
    try {
      return decryptJson(cryptoKey, raw);
    } catch {
      return null;
    }
  }

  async function unindex(sessionId: string, record: StaffSessionRecord): Promise<void> {
    if (record.sid) {
      const sidKey = `${idxSidPrefix}${record.sid}`;
      if ((await redis.get(sidKey)) === sessionId) await redis.del(sidKey);
    }
    if (record.subject) await redis.srem(`${idxSubPrefix}${record.subject}`, sessionId);
  }

  async function deleteSession(sessionId: string): Promise<void> {
    const sessionKey = `${keyPrefix}${sessionId}`;
    const record = readRecord(await redis.get(sessionKey));
    await redis.del(sessionKey);
    if (record) await unindex(sessionId, record);
  }

  /** The state is a secret the browser holds; only its digest is stored. */
  function pendingLoginKey(state: string): string {
    return `${pendingLoginPrefix}${createHash("sha256").update(state).digest("base64url")}`;
  }

  return {
    async get(sessionId) {
      return readRecord(await redis.get(`${keyPrefix}${sessionId}`));
    },
    async save(sessionId, record, ttlSeconds) {
      const previous = readRecord(await redis.get(`${keyPrefix}${sessionId}`));
      if (previous) await unindex(sessionId, previous);
      const subjectKey = `${idxSubPrefix}${record.subject}`;
      const write = redis
        .multi()
        .set(`${keyPrefix}${sessionId}`, encryptJson(cryptoKey, record), "EX", ttlSeconds)
        .sadd(subjectKey, sessionId)
        .expire(subjectKey, ttlSeconds);
      if (record.sid) write.set(`${idxSidPrefix}${record.sid}`, sessionId, "EX", ttlSeconds);
      await write.exec();
    },
    async replaceIfLive(sessionId, record, ttlSeconds) {
      const sessionKey = `${keyPrefix}${sessionId}`;
      const previous = readRecord(await redis.get(sessionKey));
      if (!previous) return false;
      const keys = [sessionKey, `${idxSubPrefix}${record.subject}`];
      if (record.sid) keys.push(`${idxSidPrefix}${record.sid}`);
      const replaced = await redis.eval(
        REPLACE_IF_LIVE_SCRIPT,
        keys.length,
        ...keys,
        encryptJson(cryptoKey, record),
        String(ttlSeconds),
        sessionId,
      );
      if (replaced !== 1) return false;
      // Drop index entries the new record no longer owns (after the write, so a sign-out that
      // lands in between still finds them).
      if (previous.sid !== record.sid || previous.subject !== record.subject) {
        await unindex(sessionId, previous);
        await redis.sadd(`${idxSubPrefix}${record.subject}`, sessionId);
        if (record.sid)
          await redis.set(`${idxSidPrefix}${record.sid}`, sessionId, "EX", ttlSeconds);
      }
      return true;
    },
    async delete(sessionId) {
      await deleteSession(sessionId);
    },
    async invalidateBySidOrSubject(input) {
      if (input.sid) {
        const sessionId = await redis.get(`${idxSidPrefix}${input.sid}`);
        if (sessionId) await deleteSession(sessionId);
        return;
      }
      if (!input.sub) return;
      const subjectKey = `${idxSubPrefix}${input.sub}`;
      const sessionIds = await redis.smembers(subjectKey);
      for (const sessionId of sessionIds) await deleteSession(sessionId);
      await redis.del(subjectKey);
    },
    async claimBackchannelLogoutJti(jti, ttlSeconds) {
      const accepted = await redis.set(`${jtiPrefix}${jti}`, "1", "EX", ttlSeconds, "NX");
      return accepted === "OK";
    },
    async releaseBackchannelLogoutJti(jti) {
      await redis.del(`${jtiPrefix}${jti}`);
    },
    async claimPendingLogin(state, ttlSeconds) {
      const claimed = await redis.set(pendingLoginKey(state), "claimed", "EX", ttlSeconds, "NX");
      return claimed === "OK";
    },
    async isPendingLoginRevoked(state) {
      return (await redis.get(pendingLoginKey(state))) === "revoked";
    },
    async settlePendingLogin(state, sessionId) {
      const settled = await redis.eval(
        SETTLE_PENDING_LOGIN_SCRIPT,
        1,
        pendingLoginKey(state),
        `${SETTLED_PREFIX}${sessionId}`,
      );
      return settled === 1;
    },
    async revokePendingLogin(state, ttlSeconds) {
      const previous = await redis.eval(
        REVOKE_PENDING_LOGIN_SCRIPT,
        1,
        pendingLoginKey(state),
        String(ttlSeconds),
      );
      if (typeof previous === "string" && previous.startsWith(SETTLED_PREFIX)) {
        await deleteSession(previous.slice(SETTLED_PREFIX.length));
      }
    },
    async withRefreshLock(sessionId, fn) {
      const prior = locks.get(sessionId) ?? Promise.resolve();
      const next = prior.then(fn, fn);
      locks.set(
        sessionId,
        next.finally(() => {
          if (locks.get(sessionId) === next) locks.delete(sessionId);
        }),
      );
      return next as Promise<Awaited<ReturnType<typeof fn>>>;
    },
    async isReachable() {
      try {
        return (await redis.ping()) === "PONG";
      } catch {
        return false;
      }
    },
  };
}
