import { describe, expect, it } from "vitest";
import { recordCommandSearch } from "./record-search.client";

const Icon = () => null;
const ICONS = { orders: Icon } as unknown as Parameters<typeof recordCommandSearch>[1];
const RECORD = {
  id: "orders:o1",
  group: "Orders",
  icon: "orders" as const,
  label: "LAX-S-1",
  hint: "",
  href: "/orders/o1",
};

describe("recordCommandSearch", () => {
  it("gives each record its kind's icon and leaves out an empty hint", async () => {
    const search = recordCommandSearch(
      async () => ({ records: [RECORD], incomplete: true }),
      ICONS,
    );

    await expect(search("lax")).resolves.toEqual([
      { id: "orders:o1", group: "Orders", label: "LAX-S-1", href: "/orders/o1", icon: Icon },
    ]);
  });

  it("fails when nothing was found but something was not searched", async () => {
    const search = recordCommandSearch(async () => ({ records: [], incomplete: true }), ICONS);

    await expect(search("lax")).rejects.toThrow("Record search unavailable");
  });

  it("answers with nothing when every list was searched", async () => {
    const search = recordCommandSearch(async () => ({ records: [], incomplete: false }), ICONS);

    await expect(search("lax")).resolves.toEqual([]);
  });
});
