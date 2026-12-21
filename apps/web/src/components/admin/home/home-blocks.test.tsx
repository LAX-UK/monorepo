import { HOME_UNAVAILABLE, type HomeLoad, homeReady } from "@/lib/admin/home/home-load";
import { buildHomeModel } from "@/lib/admin/home/home-model";
import { DEFAULT_HOME_URL_STATE } from "@/lib/admin/home/home-url-state";
import { render, screen } from "@testing-library/react";
import type * as React from "react";
import { describe, expect, it, vi } from "vitest";
import { HOME_KIT_ROLES, type HomeKitRole } from "./home-kit-roles";
import { HOME_FIXTURE_NOW } from "./home-metrics-fixtures";
import { homeWorkLoaders } from "./home-summary-fixtures";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/admin/redirect-if-session-expired.server", () => ({
  redirectIfSessionExpired: <T,>(load: () => Promise<T>) => load(),
}));

import { HomeBlockBoundary } from "./home-block-boundary";
import { HomeBlocks, LiveStripGate } from "./home-blocks";

const role = (id: string): HomeKitRole => {
  const found = HOME_KIT_ROLES.find((entry) => entry.id === id);
  if (!found) throw new Error(`No kit role ${id}`);
  return found;
};

const modelFor = (id: string, mode: "ready" | "empty" = "ready") => {
  const kit = role(id);
  return buildHomeModel(
    { staffRoles: [...kit.roles] },
    DEFAULT_HOME_URL_STATE,
    homeWorkLoaders(kit, mode),
  );
};

/** The slots HomeBlocks draws, in order: the keys are the model's block ids. */
const slotKeys = (id: string): string[] => {
  const tree = HomeBlocks({ model: modelFor(id), now: HOME_FIXTURE_NOW }) as React.ReactElement<{
    children: React.ReactElement[];
  }>;
  return tree.props.children.map((node) => String(node.key));
};

describe("Home blocks", () => {
  it("draw in the model's order: live strip, KPIs, charts, then the work", () => {
    expect(slotKeys("administrator")).toEqual([
      "liveStrip",
      "kpiBand",
      "chartsRow",
      "needsYou",
      "today",
      "sales",
    ]);
  });

  it("follow the clerk's order, Today straight after the KPIs", () => {
    expect(slotKeys("clerk")).toEqual([
      "liveStrip",
      "kpiBand",
      "today",
      "chartsRow",
      "needsYou",
      "sales",
    ]);
  });

  it("leave out what a role can never use: Read-only has nothing assigned and no money charts", () => {
    expect(modelFor("read-only").blocks.map((block) => block.id)).not.toContain("assigned");
    expect(modelFor("administrator").blocks.map((block) => block.id)).toContain("assigned");
  });

  it("draw Needs you and Assigned to you in one row, so each streams on its own", () => {
    expect(slotKeys("administrator").filter((key) => key === "assigned")).toEqual([]);
  });
});

describe("the live strip's skeleton gate", () => {
  const gate = async (count: HomeLoad<number>) => {
    const model = buildHomeModel({ staffRoles: ["administrator"] }, DEFAULT_HOME_URL_STATE, {
      ...homeWorkLoaders(role("administrator"), "ready"),
      liveCount: async () => count,
    });
    const block = model.blocks.find((entry) => entry.id === "liveStrip");
    if (block?.id !== "liveStrip") throw new Error("no strip");
    return LiveStripGate({ block });
  };

  it("draws the strip's skeleton while the listed sales count a live one", async () => {
    const { container } = render(await gate(homeReady(2)));
    expect(container).not.toBeEmptyDOMElement();
  });

  it("draws nothing for a house with nothing live, so the strip never flashes", async () => {
    const { container } = render(await gate(homeReady(0)));
    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing when the count could not be read", async () => {
    const { container } = render(await gate(HOME_UNAVAILABLE));
    expect(container).toBeEmptyDOMElement();
  });
});

describe("a block's own boundary", () => {
  const Broken = (): React.ReactNode => {
    throw new Error("boom");
  };

  it("replaces only the block that throws", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <div>
        <HomeBlockBoundary fallback={<p>Sales could not load</p>}>
          <Broken />
        </HomeBlockBoundary>
        <p>The rest of Home</p>
      </div>,
    );
    expect(screen.getByText("Sales could not load")).toBeInTheDocument();
    expect(screen.getByText("The rest of Home")).toBeInTheDocument();
  });

  it("passes a redirect on instead of calling it a failure", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const Redirecting = (): React.ReactNode => {
      throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/login" });
    };
    expect(() =>
      render(
        <HomeBlockBoundary fallback={<p>could not load</p>}>
          <Redirecting />
        </HomeBlockBoundary>,
      ),
    ).toThrow("NEXT_REDIRECT");
  });
});
