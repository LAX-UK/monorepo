import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { FLOOR_EXTRA_MS, closeAccess, floorMs, openAccess, withFloor } from "./access.mjs";
import { discoverAddress } from "./address.mjs";
import { ApiError, createFirewallClient, isRetryable } from "./firewall-client.mjs";
import { booleanInput, exportEnv } from "./github.mjs";
import { BOOTSTRAP_ENV_NAME, bootstrapEnvValue, prepareAccess } from "./prepare.mjs";
import { isIPv4, planAdd, planRemoval, sameAddress } from "./rules.mjs";

const ADDR = "203.0.113.7";
const APP = { uuid: "u-app", type: "app", value: "app-1" };
const OTHER = { uuid: "u-other", type: "ip_addr", value: "198.51.100.9" };
const EGRESS = { uuid: "u-egress", type: "ip_addr", value: "10.114.0.5" };

function timing() {
  const sleeps = [];
  return { sleeps, sleep: async (ms) => sleeps.push(ms), random: () => 0, settleMs: 1000 };
}

/** In-memory replace-all API. `onPut` simulates a concurrent writer; `fail` injects errors. */
function fakeApi(initial, { onPut, fail } = {}) {
  let rules = initial === null ? null : initial.map((rule) => ({ ...rule }));
  let counter = 0;
  const calls = { gets: 0, puts: [] };
  const client = {
    async getRules() {
      calls.gets += 1;
      fail?.("get", calls);
      return rules === null ? null : rules.map((rule) => ({ ...rule }));
    },
    async putRules(_id, next) {
      calls.puts.push(next);
      fail?.("put", calls);
      rules = next.map((rule) => ({ uuid: rule.uuid ?? `u-new-${++counter}`, ...rule }));
      onPut?.(calls.puts.length, {
        set: (value) => {
          rules = value;
        },
        get: () => rules,
      });
    },
  };
  return { client, calls, current: () => rules };
}

describe("rules", () => {
  it("validates IPv4 strictly", () => {
    assert.equal(isIPv4("203.0.113.7"), true);
    for (const bad of ["01.2.3.4", "256.1.1.1", "1.2.3", "2001:db8::1", "1.2.3.4/32", ""]) {
      assert.equal(isIPv4(bad), false, bad);
    }
  });
  it("treats x and x/32 as the same address", () => {
    assert.equal(sameAddress(`${ADDR}/32`, ADDR), true);
    assert.equal(sameAddress(ADDR, `${ADDR}/32`), true);
    assert.equal(sameAddress("203.0.113.8", ADDR), false);
  });
});

describe("planAdd", () => {
  it("does nothing when nothing restricts the cluster", () => {
    assert.deepEqual(planAdd([], ADDR), { action: "skip" });
  });
  it("refuses a non-empty set without the app rule", () => {
    assert.equal(planAdd([OTHER], ADDR).action, "refuse");
  });
  it("accepts the app's private egress address in place of the app rule", () => {
    for (const value of [
      "10.114.0.5",
      "10.0.0.1/32",
      "172.16.0.0",
      "172.31.255.255",
      "192.168.0.0",
      "192.168.1.2/32",
    ]) {
      const egress = { type: "ip_addr", value };
      assert.deepEqual(
        planAdd([egress], ADDR).next,
        [egress, { type: "ip_addr", value: ADDR }],
        value,
      );
    }
  });
  it("does not count a private range, a public address or another rule type as admitting the app", () => {
    for (const rule of [
      { type: "ip_addr", value: "10.114.0.0/20" },
      { type: "ip_addr", value: "10.114.0.5/31" },
      { type: "ip_addr", value: "010.0.0.1" },
      { type: "ip_addr", value: "9.255.255.255" },
      { type: "ip_addr", value: "11.0.0.1" },
      { type: "ip_addr", value: "172.15.255.255" },
      { type: "ip_addr", value: "172.32.0.1" },
      { type: "ip_addr", value: "192.167.1.1" },
      { type: "ip_addr", value: "192.169.0.1" },
      { type: "k8s", value: "10.114.0.5" },
    ]) {
      assert.equal(planAdd([rule], ADDR).action, "refuse", JSON.stringify(rule));
    }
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
  const own = { uuid: "u-mine", type: "ip_addr", value: `${ADDR}/32` };
  it("removes only rules for this run's address, with or without /32", () => {
    assert.deepEqual(planRemoval([APP, OTHER, own], { addresses: [ADDR] }).next, [APP, OTHER]);
  });
  it("never removes other rules, even other address rules", () => {
    assert.equal(planRemoval([APP, OTHER], { addresses: [ADDR] }).action, "none");
  });
  it("refuses rather than produce an empty list", () => {
    assert.equal(planRemoval([own], { addresses: [ADDR] }).action, "refuse");
  });
  it("leaves the private egress rule when removing this run's address", () => {
    assert.deepEqual(planRemoval([EGRESS, own], { addresses: [ADDR] }), {
      action: "write",
      next: [EGRESS],
    });
  });
});

describe("openAccess: every path has the same shape", () => {
  const cases = [
    ["empty list (skip)", [], 0],
    ["already present", [APP, { type: "ip_addr", value: ADDR }], 0],
    ["add", [APP], 1],
    ["add next to the private egress rule", [EGRESS], 1],
    ["missing cluster (no-op)", null, 0],
  ];
  for (const [name, initial, puts] of cases) {
    it(`${name}: waits, re-reads, and writes ${puts} time(s)`, async () => {
      const api = fakeApi(initial);
      const t = timing();
      await openAccess({ client: api.client, clusterId: "c", address: ADDR, ...t });
      assert.equal(api.calls.puts.length, puts);
      assert.equal(api.calls.gets, 3 - puts);
      assert.deepEqual(t.sleeps, [1000]);
    });
  }

  it("a refusal also waits and re-reads before failing, without writing", async () => {
    const api = fakeApi([OTHER]);
    const t = timing();
    await assert.rejects(openAccess({ client: api.client, clusterId: "c", address: ADDR, ...t }));
    assert.equal(api.calls.puts.length, 0);
    assert.equal(api.calls.gets, 3);
    assert.deepEqual(t.sleeps, [1000]);
  });

  it("never writes an empty list for an empty cluster", async () => {
    const api = fakeApi([]);
    await openAccess({ client: api.client, clusterId: "c", address: ADDR, ...timing() });
    assert.deepEqual(api.calls.puts, []);
  });

  it("retries when a concurrent writer drops the rule", async () => {
    const api = fakeApi([APP], { onPut: (n, db) => n === 1 && db.set([{ ...APP }]) });
    await openAccess({ client: api.client, clusterId: "c", address: ADDR, ...timing() });
    assert.equal(api.calls.puts.length, 2);
    assert.ok(api.current().some((rule) => rule.value === ADDR));
  });

  it("keeps another writer's rule when it retries a lost update", async () => {
    const theirs = { uuid: "u-theirs", type: "ip_addr", value: "198.51.100.77" };
    const api = fakeApi([APP], { onPut: (n, db) => n === 1 && db.set([{ ...APP }, theirs]) });
    await openAccess({ client: api.client, clusterId: "c", address: ADDR, ...timing() });
    const values = api.current().map((rule) => rule.value);
    assert.deepEqual(values.sort(), [ADDR, "198.51.100.77", "app-1"].sort());
  });

  it("fails after the attempts are used up", async () => {
    const api = fakeApi([APP], { onPut: (_n, db) => db.set([{ ...APP }]) });
    await assert.rejects(
      openAccess({ client: api.client, clusterId: "c", address: ADDR, attempts: 2, ...timing() }),
    );
    assert.equal(api.calls.puts.length, 2);
  });

  it("retries transient API failures inside the attempt budget", async () => {
    const api = fakeApi([APP], {
      fail: (op, calls) => {
        if (op === "get" && calls.gets === 1) throw new ApiError(503);
      },
    });
    await openAccess({ client: api.client, clusterId: "c", address: ADDR, ...timing() });
    assert.equal(api.calls.puts.length, 1);
  });

  it("does not retry non-transient API errors", async () => {
    const api = fakeApi([APP], {
      fail: (op) => {
        if (op === "get") throw new ApiError(401);
      },
    });
    await assert.rejects(
      openAccess({ client: api.client, clusterId: "c", address: ADDR, ...timing() }),
    );
    assert.equal(api.calls.gets, 1);
  });

  it("gives up on persistent transient errors", async () => {
    const api = fakeApi([APP], {
      fail: (op) => {
        if (op === "get") throw new ApiError(429);
      },
    });
    await assert.rejects(
      openAccess({ client: api.client, clusterId: "c", address: ADDR, attempts: 2, ...timing() }),
    );
    assert.equal(api.calls.gets, 2);
  });
});

describe("every path makes the same number of requests", () => {
  const total = (api) => api.calls.gets + api.calls.puts.length;
  const open = (initial) => {
    const api = fakeApi(initial);
    return openAccess({ client: api.client, clusterId: "c", address: ADDR, ...timing() }).then(
      () => api,
      () => api,
    );
  };
  const close = (initial) => {
    const api = fakeApi(initial);
    return closeAccess({ client: api.client, clusterId: "c", addresses: [ADDR], ...timing() }).then(
      () => api,
      () => api,
    );
  };
  const own = { uuid: "u-mine", type: "ip_addr", value: ADDR };

  it("open: writing, skipping, present, missing cluster and refused all make three requests", async () => {
    for (const initial of [[APP], [], [APP, { type: "ip_addr", value: ADDR }], [OTHER], null]) {
      assert.equal(total(await open(initial)), 3, JSON.stringify(initial));
    }
  });

  it("close: writing, nothing to remove, missing cluster and refused all make three", async () => {
    for (const initial of [[APP, own], [APP, OTHER], null, [own]]) {
      assert.equal(total(await close(initial)), 3, JSON.stringify(initial));
    }
  });
});

describe("closeAccess: every path has the same shape", () => {
  const own = { uuid: "u-mine", type: "ip_addr", value: ADDR };
  const cases = [
    ["removes the rule", [APP, OTHER, own], 1],
    ["rule already gone", [APP, OTHER], 0],
    ["cluster gone", null, 0],
  ];
  for (const [name, initial, puts] of cases) {
    it(`${name}: waits, re-reads, and writes ${puts} time(s)`, async () => {
      const api = fakeApi(initial);
      const t = timing();
      await closeAccess({ client: api.client, clusterId: "c", addresses: [ADDR], ...t });
      assert.equal(api.calls.puts.length, puts);
      assert.equal(api.calls.gets, 3 - puts);
      assert.deepEqual(t.sleeps, [1000]);
    });
  }

  it("removes only this run's rule", async () => {
    const api = fakeApi([APP, OTHER, own]);
    await closeAccess({ client: api.client, clusterId: "c", addresses: [ADDR], ...timing() });
    assert.deepEqual(
      api.current().map((rule) => rule.uuid),
      ["u-app", "u-other"],
    );
  });

  it("removes a rule for this address that something else created", async () => {
    const bootstrap = { uuid: "u-boot", type: "ip_addr", value: `${ADDR}/32` };
    const api = fakeApi([APP, bootstrap]);
    await closeAccess({ client: api.client, clusterId: "c", addresses: [ADDR], ...timing() });
    assert.deepEqual(
      api.current().map((rule) => rule.uuid),
      ["u-app"],
    );
  });

  it("never writes an empty list", async () => {
    const api = fakeApi([own]);
    await assert.rejects(
      closeAccess({ client: api.client, clusterId: "c", addresses: [ADDR], ...timing() }),
    );
    assert.equal(api.calls.puts.length, 0);
    assert.equal(api.calls.gets, 3);
  });

  it("retries when a stale write brings the rule back", async () => {
    const api = fakeApi([APP, own], {
      onPut: (n, db) => n === 1 && db.set([{ ...APP }, { ...own }]),
    });
    await closeAccess({ client: api.client, clusterId: "c", addresses: [ADDR], ...timing() });
    assert.equal(api.calls.puts.length, 2);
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
      addresses: [ADDR, "203.0.113.8"],
      ...timing(),
    });
    assert.deepEqual(
      api.current().map((rule) => rule.uuid),
      ["u-app"],
    );
  });

  it("surfaces API errors", async () => {
    const api = fakeApi([APP, own], {
      fail: (op) => {
        if (op === "get") throw new ApiError(401);
      },
    });
    await assert.rejects(
      closeAccess({ client: api.client, clusterId: "c", addresses: [ADDR], ...timing() }),
    );
  });
});

describe("withFloor", () => {
  const clock = (steps) => {
    let t = 0;
    const sleeps = [];
    return {
      now: () => t,
      sleeps,
      sleep: async (ms) => sleeps.push(ms),
      advance: (ms) => {
        t += ms;
      },
      steps,
    };
  };

  it("uses a floor of the settle time plus a fixed margin", () => {
    assert.equal(floorMs(3000), 3000 + FLOOR_EXTRA_MS);
  });

  it("pads a fast step up to the floor", async () => {
    const c = clock();
    await withFloor(async () => c.advance(1500), { floor: 7000, now: c.now, sleep: c.sleep });
    assert.deepEqual(c.sleeps, [5500]);
  });

  it("does not pad a step that already took longer", async () => {
    const c = clock();
    await withFloor(async () => c.advance(9000), { floor: 7000, now: c.now, sleep: c.sleep });
    assert.deepEqual(c.sleeps, []);
  });

  it("pads a failing step too, then rethrows", async () => {
    const c = clock();
    await assert.rejects(
      withFloor(
        async () => {
          c.advance(1000);
          throw new Error("x");
        },
        { floor: 7000, now: c.now, sleep: c.sleep },
      ),
      /x/,
    );
    assert.deepEqual(c.sleeps, [6000]);
  });
});

describe("firewall client", () => {
  const json =
    (body, status = 200) =>
    async () => ({ ok: status < 300, status, json: async () => body });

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

  it("throws when rules is not an array instead of reading it as empty", async () => {
    for (const body of [{}, { rules: null }, { rules: "x" }, null]) {
      const client = createFirewallClient({ token: "t", fetchImpl: json(body) });
      await assert.rejects(client.getRules("c"), ApiError);
    }
    const ok = createFirewallClient({ token: "t", fetchImpl: json({ rules: [] }) });
    assert.deepEqual(await ok.getRules("c"), []);
  });

  it("sends no-redirect and a timeout signal with every request", async () => {
    const seen = [];
    const fetchImpl = async (_url, init) => {
      seen.push(init);
      return { ok: true, status: 200, json: async () => ({ rules: [] }) };
    };
    const client = createFirewallClient({ token: "t", fetchImpl });
    await client.getRules("c");
    await client.putRules("c", [{ type: "app", value: "a" }]);
    for (const init of seen) {
      assert.equal(init.redirect, "error");
      assert.ok(init.signal instanceof AbortSignal);
    }
  });

  it("maps network failures to a retryable error", async () => {
    const client = createFirewallClient({
      token: "t",
      fetchImpl: async () => {
        throw new TypeError("boom");
      },
    });
    await assert.rejects(client.getRules("c"), (error) => isRetryable(error));
  });

  it("classifies retryable statuses", () => {
    for (const status of [0, 429, 500, 503]) assert.equal(isRetryable(new ApiError(status)), true);
    for (const status of [400, 401, 403, 404])
      assert.equal(isRetryable(new ApiError(status)), false);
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

  it("caps how much of a response it reads", async () => {
    const long = async () => ({ ok: true, text: async () => `${ADDR}${" ".repeat(200)}junk` });
    assert.equal(await discoverAddress(long, ["a", "b"]), ADDR);
    const huge = async () => ({ ok: true, text: async () => "1".repeat(1000) });
    await assert.rejects(discoverAddress(huge, ["a", "b"]));
  });

  it("asks without following redirects and with a timeout", async () => {
    const seen = [];
    const fetchImpl = async (_url, init) => {
      seen.push(init);
      return { ok: true, text: async () => ADDR };
    };
    await discoverAddress(fetchImpl, ["a", "b"]);
    for (const init of seen) {
      assert.equal(init.redirect, "error");
      assert.ok(init.signal instanceof AbortSignal);
    }
  });
});

describe("openAccess: missing cluster", () => {
  it("succeeds without writing, with the same single wait as an empty rule set", async () => {
    const api = fakeApi(null);
    const t = timing();
    await openAccess({ client: api.client, clusterId: "c", address: ADDR, ...t });
    assert.deepEqual(api.calls.puts, []);
    assert.equal(api.calls.gets, 3);
    assert.deepEqual(t.sleeps, [1000]);
  });
});

describe("terraform bootstrap address", () => {
  const paths = [
    ["skip", []],
    ["present", [APP, { type: "ip_addr", value: ADDR }]],
    ["add", [APP]],
    ["missing cluster", null],
  ];
  const run = async (initial, exportBootstrap) => {
    const api = fakeApi(initial);
    const events = [];
    await prepareAccess({
      client: api.client,
      clusterId: "c",
      attempts: 3,
      settleMs: 1000,
      exportBootstrap,
      discover: async () => ADDR,
      github: {
        mask: (value) => events.push(["mask", value]),
        saveState: (name, value) => events.push(["state", name, value]),
        exportEnv: (name, value) => events.push(["env", name, value]),
      },
      open: (args) => openAccess({ ...args, ...timing() }),
    });
    return events;
  };

  it("builds the Terraform list form", () => {
    assert.equal(BOOTSTRAP_ENV_NAME, "TF_VAR_bootstrap_trusted_ips");
    assert.equal(bootstrapEnvValue(ADDR), `["${ADDR}"]`);
  });

  for (const [name, initial] of paths) {
    it(`${name}: exports once, after masking, when enabled`, async () => {
      const events = await run(initial, true);
      assert.deepEqual(events, [
        ["mask", ADDR],
        ["state", "address", ADDR],
        ["env", "TF_VAR_bootstrap_trusted_ips", `["${ADDR}"]`],
      ]);
    });
    it(`${name}: exports nothing when not enabled`, async () => {
      const events = await run(initial, false);
      assert.deepEqual(
        events.filter(([kind]) => kind === "env"),
        [],
      );
    });
  }

  it("writes one NAME=value line to the job environment file", () => {
    const dir = mkdtempSync(join(tmpdir(), "env-"));
    const file = join(dir, "env");
    const before = process.env.GITHUB_ENV;
    try {
      writeFileSync(file, "");
      process.env.GITHUB_ENV = file;
      exportEnv(BOOTSTRAP_ENV_NAME, bootstrapEnvValue(ADDR));
      assert.equal(readFileSync(file, "utf8"), `TF_VAR_bootstrap_trusted_ips=["${ADDR}"]\n`);
      assert.throws(() => exportEnv("X", "a\nB=c"));
    } finally {
      if (before === undefined) Reflect.deleteProperty(process.env, "GITHUB_ENV");
      else process.env.GITHUB_ENV = before;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reads the input as a strict boolean", () => {
    const key = "INPUT_EXPORT-TERRAFORM-BOOTSTRAP";
    try {
      for (const [raw, expected] of [
        [undefined, false],
        ["", false],
        ["false", false],
        ["true", true],
        ["True", true],
      ]) {
        if (raw === undefined) Reflect.deleteProperty(process.env, key);
        else process.env[key] = raw;
        assert.equal(booleanInput("export-terraform-bootstrap", false), expected, String(raw));
      }
      process.env[key] = "yes";
      assert.throws(() => booleanInput("export-terraform-bootstrap", false));
    } finally {
      Reflect.deleteProperty(process.env, key);
    }
  });
});
