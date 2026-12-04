import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import { attachPoolErrorHandlers } from "./pool-errors.js";

class FakePool extends EventEmitter {}
class FakeClient extends EventEmitter {}

const asPool = (pool: FakePool) => pool as unknown as Parameters<typeof attachPoolErrorHandlers>[0];

describe("attachPoolErrorHandlers", () => {
  it("is what keeps an error on an idle client from being an uncaught exception", () => {
    const pool = new FakePool();
    // Without a listener, node throws on an 'error' event: this is what stopped the process.
    expect(() => pool.emit("error", new Error("terminating connection"))).toThrow();

    const report = vi.fn();
    attachPoolErrorHandlers(asPool(pool), report);

    expect(() => pool.emit("error", new Error("terminating connection"))).not.toThrow();
    expect(report).toHaveBeenCalledWith({ code: null, message: "terminating connection" }, "pool");
  });

  it("handles an error on a client that is checked out, once it has connected", () => {
    const pool = new FakePool();
    const report = vi.fn();
    attachPoolErrorHandlers(asPool(pool), report);
    const client = new FakeClient();
    pool.emit("connect", client);

    expect(() =>
      client.emit(
        "error",
        Object.assign(new Error("Connection terminated unexpectedly"), { code: "57P01" }),
      ),
    ).not.toThrow();

    expect(report).toHaveBeenCalledWith(
      { code: "57P01", message: "Connection terminated unexpectedly" },
      "client",
    );
  });

  it("reports the code and message only, never the connection or a query", () => {
    const pool = new FakePool();
    const report = vi.fn();
    attachPoolErrorHandlers(asPool(pool), report);

    pool.emit(
      "error",
      Object.assign(new Error("boom"), {
        connectionString: "postgres://u:p@h/db",
        query: "select 1",
      }),
    );

    expect(Object.keys(report.mock.calls[0]?.[0] ?? {}).sort()).toEqual(["code", "message"]);
  });

  it("reports an idle client's error once, though the pool and the client both hear it", () => {
    const pool = new FakePool();
    const report = vi.fn();
    attachPoolErrorHandlers(asPool(pool), report);
    const client = new FakeClient();
    pool.emit("connect", client);
    const error = new Error("terminating connection");

    pool.emit("error", error, client);
    client.emit("error", error);

    expect(report).toHaveBeenCalledOnce();
  });

  it("does not throw when the reporter does", () => {
    const pool = new FakePool();
    attachPoolErrorHandlers(asPool(pool), () => {
      throw new Error("log sink down");
    });
    const client = new FakeClient();
    pool.emit("connect", client);

    expect(() => pool.emit("error", new Error("x"))).not.toThrow();
    expect(() => client.emit("error", new Error("x"))).not.toThrow();
  });

  it("logs one structured line by default, without a connection string", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const pool = new FakePool();
      attachPoolErrorHandlers(asPool(pool));
      pool.emit("error", new Error("terminating connection due to administrator command"));
      const line = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(line).toEqual({
        event: "db_pool_error",
        source: "pool",
        code: null,
        message: "terminating connection due to administrator command",
      });
    } finally {
      log.mockRestore();
    }
  });
});
