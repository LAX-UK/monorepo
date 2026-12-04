import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { closeAccess, openAccess } from "./access.mjs";
import { discoverAddress } from "./address.mjs";
import { ApiError, createFirewallClient } from "./firewall-client.mjs";
import { planAdd, planRemoval } from "./rules.mjs";

const ADDR = "203.0.113.7";
const APP = { uuid: "u-app", type: "app", value: "app-1" };
const OTHER = { uuid: "u-other", type: "ip_addr", value: "198.51.100.9" };
const noWait = { sleep: async () => {}, random: () => 0, settleMs: 0 };

/** In-memory replace-all API. `onPut` can simulate a concurrent writer. */
function fakeApi(initial, { onPut, getError } = {}) {
  let rules = initial.map((rule) => ({ ...rule }));
  let counter = 0;
  const puts = [];
  const client = {
    async getRules() {
      if (getError) throw getError;
      return rules === null ? null : rules.map((rule) => ({ ...rule }));
    },
    async putRules(_id, next) {
      puts.push(next);
      rules = next.map((rule) => ({ uuid: rule.uuid ?? `u-new-${++counter}`, ...rule }));
      onPut?.(puts.length, {
        set: (value) => {
          rules = value;
        },
        get: () => rules,
      });
    },
  };
  return { client, puts, current: () => rules };
}

describe("planAdd", () => {
  it("does nothing when nothing restricts the cluster", () => {
    assert.deepEqual(planAdd([], ADDR), { action: "skip" });
  });
  it("refuses a non-empty set without the app rule", () => {
    assert.equal(planAdd([OTHER], ADDR).action, "refuse");
  });
  it("is a no-op when the address is already there, with or without /32", () => {
    assert.equal(planAdd([APP, { type: "ip_addr", value: `${ADDR}/32` }], ADDR).action, "present");
  });
  it("appends this run's address and keeps the others", () => {
    const plan = planAdd([APP, OTHER], ADDR);
    assert.deepEqual(plan.next, [APP, OTHER, { type: "ip_addr", value: ADDR }]);
  });
});

describe("planRemoval", () => {
  it("removes only own uuids and own-address rules", () => {
    const own = { uuid: "u-mine", type: "ip_addr", value: ADDR };
    const plan = planRemoval([APP, OTHER, own], { uuids: ["u-mine"], addresses: [ADDR] });
    assert.deepEqual(plan.next, [APP, OTHER]);
  });
  it("never removes other rules, even other address rules", () => {
    assert.equal(
      planRemoval([APP, OTHER], { uuids: ["u-gone"], addresses: [ADDR] }).action,
      "none",
    );
  });
  it("refuses rather than produce an empty list", () => {
    const own = { uuid: "u-mine", type: "ip_addr", value: ADDR };
    assert.equal(planRemoval([own], { uuids: ["u-mine"], addresses: [ADDR] }).action, "refuse");
  });
});

describe("openAccess", () => {
  it("writes nothing for an empty rule set", async () => {
    const api = fakeApi([]);
    const uuids = await openAccess({
      client: api.client,
      clusterId: "c",
      address: ADDR,
      ...noWait,
    });
    assert.deepEqual(uuids, []);
    assert.equal(api.puts.length, 0);
  });

  it("adds the rule, verifies it and returns its uuid", async () => {
    const api = fakeApi([APP]);
    const uuids = await openAccess({
      client: api.client,
      clusterId: "c",
      address: ADDR,
      ...noWait,
    });
    assert.equal(uuids.length, 1);
    assert.equal(api.puts.length, 1);
    assert.deepEqual(
      api.current().map((rule) => rule.type),
      ["app", "ip_addr"],
    );
  });

  it("retries when a concurrent writer drops the rule", async () => {
    const api = fakeApi([APP], {
      onPut: (n, db) => {
        if (n === 1) db.set([{ ...APP }]);
      },
    });
    const uuids = await openAccess({
      client: api.client,
      clusterId: "c",
      address: ADDR,
      ...noWait,
    });
    assert.equal(api.puts.length, 2);
    assert.equal(uuids.length, 1);
  });

  it("fails after the attempts are used up", async () => {
    const api = fakeApi([APP], { onPut: (_n, db) => db.set([{ ...APP }]) });
    await assert.rejects(
      openAccess({ client: api.client, clusterId: "c", address: ADDR, attempts: 2, ...noWait }),
    );
    assert.equal(api.puts.length, 2);
  });

  it("fails without writing when the app rule is missing", async () => {
    const api = fakeApi([OTHER]);
    await assert.rejects(
      openAccess({ client: api.client, clusterId: "c", address: ADDR, ...noWait }),
    );
    assert.equal(api.puts.length, 0);
  });

  it("surfaces API errors", async () => {
    const api = fakeApi([APP], { getError: new ApiError(500) });
    await assert.rejects(
      openAccess({ client: api.client, clusterId: "c", address: ADDR, ...noWait }),
    );
  });
});

describe("closeAccess", () => {
  const own = { uuid: "u-mine", type: "ip_addr", value: ADDR };

  it("removes only this run's rule", async () => {
    const api = fakeApi([APP, OTHER, own]);
    await closeAccess({
      client: api.client,
      clusterId: "c",
      uuids: ["u-mine"],
      addresses: [ADDR],
      ...noWait,
    });
    assert.deepEqual(
      api.current().map((rule) => rule.uuid),
      ["u-app", "u-other"],
    );
  });

  it("succeeds without writing when the rule is already gone", async () => {
    const api = fakeApi([APP, OTHER]);
    await closeAccess({
      client: api.client,
      clusterId: "c",
      uuids: ["u-mine"],
      addresses: [ADDR],
      ...noWait,
    });
    assert.equal(api.puts.length, 0);
  });

  it("succeeds when the cluster no longer exists", async () => {
    const api = fakeApi([]);
    const client = { getRules: async () => null, putRules: api.client.putRules };
    await closeAccess({ client, clusterId: "c", uuids: ["u-mine"], addresses: [ADDR], ...noWait });
    assert.equal(api.puts.length, 0);
  });

  it("never writes an empty list", async () => {
    const api = fakeApi([own]);
    await assert.rejects(
      closeAccess({
        client: api.client,
        clusterId: "c",
        uuids: ["u-mine"],
        addresses: [ADDR],
        ...noWait,
      }),
    );
    assert.equal(api.puts.length, 0);
  });

  it("retries when a stale write brings the rule back", async () => {
    const api = fakeApi([APP, own], {
      onPut: (n, db) => {
        if (n === 1) db.set([{ ...APP }, { ...own }]);
      },
    });
    await closeAccess({
      client: api.client,
      clusterId: "c",
      uuids: ["u-mine"],
      addresses: [ADDR],
      ...noWait,
    });
    assert.equal(api.puts.length, 2);
    assert.deepEqual(
      api.current().map((rule) => rule.uuid),
      ["u-app"],
    );
  });

  it("removes both addresses when the runner address changed", async () => {
    const second = { uuid: "u-two", type: "ip_addr", value: "203.0.113.8" };
    const api = fakeApi([APP, own, second]);
    await closeAccess({
      client: api.client,
      clusterId: "c",
      uuids: [],
      addresses: [ADDR, "203.0.113.8"],
      ...noWait,
    });
    assert.deepEqual(
      api.current().map((rule) => rule.uuid),
      ["u-app"],
    );
  });

  it("surfaces API errors", async () => {
    const api = fakeApi([APP, own], { getError: new ApiError(500) });
    await assert.rejects(
      closeAccess({
        client: api.client,
        clusterId: "c",
        uuids: ["u-mine"],
        addresses: [ADDR],
        ...noWait,
      }),
    );
  });
});

describe("firewall client", () => {
  it("refuses an empty write", async () => {
    const client = createFirewallClient({ token: "t", fetchImpl: async () => ({ ok: true }) });
    await assert.rejects(client.putRules("c", []));
  });

  it("treats 404 as a missing cluster and other failures as errors", async () => {
    const make = (status) =>
      createFirewallClient({ token: "t", fetchImpl: async () => ({ ok: status < 300, status }) });
    assert.equal(await make(404).getRules("c"), null);
    await assert.rejects(make(500).getRules("c"), ApiError);
  });
});

describe("discoverAddress", () => {
  const reply =
    (text, ok = true) =>
    async () => ({ ok, text: async () => text });

  it("returns the address when both services agree", async () => {
    assert.equal(await discoverAddress(reply(`${ADDR}\n`), ["a", "b"]), ADDR);
  });
  it("rejects disagreement, non-IPv4 answers and service failures", async () => {
    let n = 0;
    const differing = async () => ({
      ok: true,
      text: async () => (n++ === 0 ? ADDR : "203.0.113.8"),
    });
    await assert.rejects(discoverAddress(differing, ["a", "b"]));
    await assert.rejects(discoverAddress(reply("2001:db8::1"), ["a", "b"]));
    await assert.rejects(discoverAddress(reply("", false), ["a", "b"]));
  });
});
