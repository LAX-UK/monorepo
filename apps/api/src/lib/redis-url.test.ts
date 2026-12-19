import { describe, expect, it } from "vitest";
import { connectionOptionsFromRedisUrl } from "./redis-url.js";

describe("connectionOptionsFromRedisUrl", () => {
  it("applies the shared keepalive default", () => {
    expect(connectionOptionsFromRedisUrl("redis://h:6380").keepAlive).toBe(30_000);
  });

  it("keeps TLS, credentials, db and port alongside keepalive", () => {
    expect(connectionOptionsFromRedisUrl("rediss://user:p%40ss@cache.example:6380/2")).toEqual({
      host: "cache.example",
      port: 6380,
      username: "user",
      password: "p@ss",
      db: 2,
      tls: {},
      keepAlive: 30_000,
    });
  });

  it("uses the default port for a bare host", () => {
    expect(connectionOptionsFromRedisUrl("redis://h")).toMatchObject({
      host: "h",
      port: 6379,
      keepAlive: 30_000,
    });
  });
});
