import type { CategoryNode } from "@auction/types";
import { describe, expect, it } from "vitest";
import { departmentNamesById } from "./department-names";

const node = (id: string, name: string, children: CategoryNode[] = []) =>
  ({ id, name, children }) as CategoryNode;

describe("departmentNamesById", () => {
  it("names every category after its top-level department", () => {
    const names = departmentNamesById([
      node("watches", "Watches", [node("rolex", "Rolex", [node("daytona", "Daytona")])]),
      node("art", "Fine art"),
    ]);
    expect(names.get("watches")).toBe("Watches");
    expect(names.get("rolex")).toBe("Watches");
    expect(names.get("daytona")).toBe("Watches");
    expect(names.get("art")).toBe("Fine art");
    expect(names.get("unknown")).toBeUndefined();
  });
});
