import { ALL_LIVE_DOMAIN_EVENT_TYPES, eventCompanyOf } from "@auction/types";
import { describe, expect, it } from "vitest";
import { auditActionOptions } from "./audit/audit-action-options";
import { domainEventLabel, hasDomainEventLabel } from "./domain-event-labels";

describe("domainEventLabel", () => {
  it("maps staff-facing codes to sentences", () => {
    expect(domainEventLabel("auth.two_factor_reset_by_staff")).toBe(
      "Two-step verification reset by staff",
    );
    expect(domainEventLabel("lot.withdrawal_declined")).toBe("Withdrawal declined");
  });

  it("has a written label for every event the platform emits", () => {
    const missing = ALL_LIVE_DOMAIN_EVENT_TYPES.filter((type) => !hasDomainEventLabel(type));
    expect(missing).toEqual([]);
  });

  it("registers and labels the staff Connect audit events", () => {
    for (const type of [
      "legal_entity.stripe_connect_onboarding_link_created",
      "legal_entity.stripe_connect_sync_requested",
    ]) {
      expect(ALL_LIVE_DOMAIN_EVENT_TYPES).toContain(type);
      expect(hasDomainEventLabel(type)).toBe(true);
      expect(auditActionOptions().some((option) => option.value === type)).toBe(true);
    }
  });

  it("falls back to a sentence, never the raw code", () => {
    expect(domainEventLabel("shop.widget.polished_by_hand")).toBe("Widget polished by hand");
    expect(domainEventLabel("mystery")).toBe("Mystery");
    expect(domainEventLabel("new_thing.happened_today")).toBe("Happened today");
  });

  it("keeps labels in sentence case", () => {
    for (const type of ALL_LIVE_DOMAIN_EVENT_TYPES) {
      expect(domainEventLabel(type)).toMatch(/^[A-Z]/);
      expect(domainEventLabel(type)).not.toContain("_");
    }
  });
});

describe("auditActionOptions", () => {
  it("offers each event Bid admin can show once, sorted by label", () => {
    const options = auditActionOptions();
    const shown = ALL_LIVE_DOMAIN_EVENT_TYPES.filter(
      (type) => eventCompanyOf(type) !== "london_art_exchange",
    );
    expect(options.map((option) => option.value).sort()).toEqual([...new Set(shown)].sort());
    const labels = options.map((option) => option.label);
    expect(labels).toEqual([...labels].sort((a, b) => a.localeCompare(b)));
  });
});
