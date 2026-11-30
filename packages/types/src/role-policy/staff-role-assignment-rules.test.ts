import { describe, expect, it } from "vitest";
import { userStaffRoles } from "../user.js";
import {
  FORBIDDEN_STAFF_ROLE_COMBINATIONS,
  accountCountsAsStaff,
  checkStaffRoleAssignment,
  checkStaffRoleSet,
  forbiddenStaffRoleCombination,
  isForbiddenStaffRoleCombination,
  mayChangeOwnStaffRoles,
  mayModerateStaffAccounts,
} from "./staff-role-assignment-rules.js";
import type { StaffRoleAssignment } from "./staff-role-assignment.js";

const NOW = new Date("2026-10-28T12:00:00Z");
const HOUR = 3_600_000;
const at = (offsetHours: number) => new Date(NOW.getTime() + offsetHours * HOUR);
const ROSTER = { otherActiveAdministrators: 1 };

function held(role: StaffRoleAssignment["role"], startsAt = at(-1), endsAt: Date | null = null) {
  return { role, startsAt, endsAt };
}

function assign(role: StaffRoleAssignment["role"], startsAt = NOW, endsAt: Date | null = null) {
  return { kind: "assign" as const, role, startsAt, endsAt };
}

describe("forbidden combinations", () => {
  it("keeps the administrator and read-only roles alone", () => {
    for (const other of userStaffRoles) {
      if (other !== "administrator") {
        expect(isForbiddenStaffRoleCombination("administrator", other)).toBe(true);
      }
      if (other !== "read_only") {
        expect(isForbiddenStaffRoleCombination(other, "read_only")).toBe(true);
      }
    }
  });

  it("separates finance and compliance in both directions", () => {
    expect(isForbiddenStaffRoleCombination("finance", "compliance")).toBe(true);
    expect(isForbiddenStaffRoleCombination("compliance", "finance")).toBe(true);
  });

  it("allows other pairs", () => {
    expect(isForbiddenStaffRoleCombination("specialist", "client_services")).toBe(false);
    expect(isForbiddenStaffRoleCombination("finance", "sales_manager")).toBe(false);
  });

  it("allows the four roles that replace Operations together", () => {
    const replacement = ["sales_manager", "cataloguer", "client_services", "fulfilment"] as const;
    for (const a of replacement) {
      for (const b of replacement) expect(isForbiddenStaffRoleCombination(a, b)).toBe(false);
    }
  });

  it("explains every rule", () => {
    for (const rule of FORBIDDEN_STAFF_ROLE_COMBINATIONS)
      expect(rule.why.length).toBeGreaterThan(0);
  });
});

describe("checkStaffRoleAssignment: assign", () => {
  it("accepts a first role and a compatible second role", () => {
    expect(checkStaffRoleAssignment([], assign("specialist"), NOW, ROSTER)).toEqual({ ok: true });
    expect(
      checkStaffRoleAssignment([held("specialist")], assign("client_services"), NOW, ROSTER),
    ).toEqual({ ok: true });
  });

  it("refuses a role already held in the same period", () => {
    expect(
      checkStaffRoleAssignment([held("specialist")], assign("specialist"), NOW, ROSTER),
    ).toEqual({ ok: false, reason: "duplicate" });
  });

  it("allows the same role again once the earlier one has ended", () => {
    expect(
      checkStaffRoleAssignment(
        [held("specialist", at(-9), at(-1))],
        assign("specialist"),
        NOW,
        ROSTER,
      ),
    ).toEqual({ ok: true });
  });

  it("refuses a forbidden combination and names the role in the way", () => {
    expect(checkStaffRoleAssignment([held("finance")], assign("compliance"), NOW, ROSTER)).toEqual({
      ok: false,
      reason: "forbidden_combination",
      conflictingRole: "finance",
    });
    expect(
      checkStaffRoleAssignment([held("administrator")], assign("specialist"), NOW, ROSTER),
    ).toEqual({
      ok: false,
      reason: "forbidden_combination",
      conflictingRole: "administrator",
    });
    expect(
      checkStaffRoleAssignment([held("specialist")], assign("read_only"), NOW, ROSTER),
    ).toEqual({ ok: false, reason: "forbidden_combination", conflictingRole: "specialist" });
  });

  it("refuses a forbidden combination that only overlaps later", () => {
    expect(
      checkStaffRoleAssignment(
        [held("finance", at(5), null)],
        assign("compliance", NOW, at(10)),
        NOW,
        ROSTER,
      ),
    ).toMatchObject({ ok: false, reason: "forbidden_combination" });
  });

  it("allows a forbidden pair in periods that do not overlap", () => {
    expect(
      checkStaffRoleAssignment(
        [held("finance", at(-1), at(2))],
        assign("compliance", at(2), null),
        NOW,
        ROSTER,
      ),
    ).toEqual({ ok: true });
  });

  it("refuses a period that ends before it starts or is already over", () => {
    expect(checkStaffRoleAssignment([], assign("specialist", NOW, at(-1)), NOW, ROSTER)).toEqual({
      ok: false,
      reason: "invalid_period",
    });
    expect(checkStaffRoleAssignment([], assign("specialist", at(-5), at(-1)), NOW, ROSTER)).toEqual(
      { ok: false, reason: "invalid_period" },
    );
  });
});

describe("checkStaffRoleAssignment: remove", () => {
  const remove = (role: StaffRoleAssignment["role"]) => ({ kind: "remove" as const, role });

  it("removes a held role", () => {
    expect(
      checkStaffRoleAssignment([held("specialist")], remove("specialist"), NOW, ROSTER),
    ).toEqual({
      ok: true,
    });
  });

  it("refuses to remove a role the person does not hold", () => {
    expect(checkStaffRoleAssignment([], remove("specialist"), NOW, ROSTER)).toEqual({
      ok: false,
      reason: "not_assigned",
    });
    expect(
      checkStaffRoleAssignment(
        [held("specialist", at(-9), at(-1))],
        remove("specialist"),
        NOW,
        ROSTER,
      ),
    ).toEqual({ ok: false, reason: "not_assigned" });
  });

  it("never removes the last active administrator", () => {
    expect(
      checkStaffRoleAssignment([held("administrator")], remove("administrator"), NOW, {
        otherActiveAdministrators: 0,
      }),
    ).toEqual({ ok: false, reason: "last_administrator" });
    expect(
      checkStaffRoleAssignment([held("administrator")], remove("administrator"), NOW, {
        otherActiveAdministrators: 1,
      }),
    ).toEqual({ ok: true });
  });

  it("may withdraw an administrator role that has not started", () => {
    expect(
      checkStaffRoleAssignment([held("administrator", at(3))], remove("administrator"), NOW, {
        otherActiveAdministrators: 0,
      }),
    ).toEqual({ ok: true });
  });
});

describe("forbiddenStaffRoleCombination", () => {
  it("names the rule that keeps two roles apart, either way round", () => {
    expect(forbiddenStaffRoleCombination("compliance", "finance")?.role).toBe("finance");
    expect(forbiddenStaffRoleCombination("specialist", "read_only")?.role).toBe("read_only");
    expect(forbiddenStaffRoleCombination("specialist", "fulfilment")).toBeNull();
    expect(forbiddenStaffRoleCombination("finance", "finance")).toBeNull();
  });
});

describe("checkStaffRoleSet", () => {
  it("accepts compatible roles given together", () => {
    expect(checkStaffRoleSet(["sales_manager", "cataloguer", "fulfilment"])).toEqual({ ok: true });
    expect(checkStaffRoleSet([])).toEqual({ ok: true });
  });

  it("names the role that cannot join the ones before it", () => {
    expect(checkStaffRoleSet(["specialist", "finance", "compliance"])).toEqual({
      ok: false,
      reason: "forbidden_combination",
      role: "compliance",
      conflictingRole: "finance",
    });
    expect(checkStaffRoleSet(["administrator", "specialist"])).toEqual({
      ok: false,
      reason: "forbidden_combination",
      role: "specialist",
      conflictingRole: "administrator",
    });
  });

  it("refuses a role given twice", () => {
    expect(checkStaffRoleSet(["fulfilment", "fulfilment"])).toEqual({
      ok: false,
      reason: "duplicate",
      role: "fulfilment",
    });
  });

  it("refuses exactly the forbidden pairs", () => {
    for (const a of userStaffRoles) {
      for (const b of userStaffRoles) {
        if (a === b) continue;
        expect(checkStaffRoleSet([a, b]).ok).toBe(!isForbiddenStaffRoleCombination(a, b));
      }
    }
  });
});

describe("changing your own staff roles", () => {
  it("is allowed to an Administrator, alone or with other roles", () => {
    expect(mayChangeOwnStaffRoles(["administrator"])).toBe(true);
    expect(mayChangeOwnStaffRoles(["administrator", "finance"])).toBe(true);
  });

  it("is not allowed to anyone else, whatever else they may do with roles", () => {
    expect(mayChangeOwnStaffRoles([])).toBe(false);
    for (const role of userStaffRoles.filter((candidate) => candidate !== "administrator")) {
      expect(mayChangeOwnStaffRoles([role])).toBe(false);
    }
  });
});

describe("mayModerateStaffAccounts", () => {
  it("allows an administrator, alone or with other roles", () => {
    expect(mayModerateStaffAccounts(["administrator"])).toBe(true);
    expect(mayModerateStaffAccounts(["client_services", "administrator"])).toBe(true);
  });

  it("refuses every other role and no roles at all", () => {
    expect(mayModerateStaffAccounts(["client_services"])).toBe(false);
    expect(mayModerateStaffAccounts([])).toBe(false);
    expect(mayModerateStaffAccounts(undefined)).toBe(false);
  });
});

describe("accountCountsAsStaff", () => {
  const base = { role: "client", staffRoles: [], holdsLaxAdminRole: false };

  it("counts a staff role, a Bid staff role or a LAX Admin role", () => {
    expect(accountCountsAsStaff({ ...base, role: "staff" })).toBe(true);
    expect(accountCountsAsStaff({ ...base, staffRoles: ["finance"] })).toBe(true);
    expect(accountCountsAsStaff({ ...base, holdsLaxAdminRole: true })).toBe(true);
  });

  it("does not count a plain client", () => {
    expect(accountCountsAsStaff(base)).toBe(false);
  });
});
