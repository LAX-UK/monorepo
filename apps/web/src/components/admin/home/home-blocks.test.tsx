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
const redirectMock = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ redirect: redirectMock }));
vi.mock("@/lib/admin/admin-return-path.server", () => ({
  resolveAdminReturnPath: async () => "/admin",
}));

import { AdminSessionExpiredError } from "@/lib/data/http/admin-session-expired";
import { HomeBlockBoundary } from "./home-block-boundary";
import { BlockFailed, HomeBlocks, LiveStripGate } from "./home-blocks";

const noRefresh = async () => ({ status: "gone" as const });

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
  const tree = HomeBlocks({
    model: modelFor(id),
    now: HOME_FIXTURE_NOW,
    refresh: noRefresh,
  }) as React.ReactElement<{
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

  it("clears a failure when the page is asked for again, so Try again works", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let broken = true;
    const Flaky = (): React.ReactNode => {
      if (broken) throw new Error("boom");
      return <p>Sales are here</p>;
    };
    const page = (key: number) => (
      <HomeBlockBoundary resetKey={key} fallback={<p>Sales could not load</p>}>
        <Flaky />
      </HomeBlockBoundary>
    );
    const { rerender } = render(page(1));
    expect(screen.getByText("Sales could not load")).toBeInTheDocument();
    // The same request again keeps what it has.
    rerender(page(1));
    expect(screen.getByText("Sales could not load")).toBeInTheDocument();
    // A new request (Try again is a link to the same URL) draws the block afresh.
    broken = false;
    rerender(page(2));
    expect(screen.getByText("Sales are here")).toBeInTheDocument();
  });

  it("logs a real failure but not a redirect", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const Broken = (): React.ReactNode => {
      throw new Error("boom");
    };
    render(
      <HomeBlockBoundary fallback={<p>could not load</p>}>
        <Broken />
      </HomeBlockBoundary>,
    );
    expect(log.mock.calls.some(([first]) => first === "Home block failed")).toBe(true);
    log.mockClear();
    const Redirecting = (): React.ReactNode => {
      throw Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/x" });
    };
    expect(() =>
      render(
        <HomeBlockBoundary fallback={<p>could not load</p>}>
          <Redirecting />
        </HomeBlockBoundary>,
      ),
    ).toThrow();
    expect(log.mock.calls.some(([first]) => first === "Home block failed")).toBe(false);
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

describe("an ended session inside a block", () => {
  it("redirects to sign in instead of falling back to the block's failure", async () => {
    redirectMock.mockImplementation((to: string) => {
      throw Object.assign(new Error("NEXT_REDIRECT"), { digest: `NEXT_REDIRECT;replace;${to}` });
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const model = buildHomeModel({ staffRoles: ["administrator"] }, DEFAULT_HOME_URL_STATE, {
      ...homeWorkLoaders(role("administrator"), "ready"),
      sales: async () => {
        throw new AdminSessionExpiredError();
      },
    });
    const tree = HomeBlocks({
      model,
      now: HOME_FIXTURE_NOW,
      refresh: noRefresh,
    }) as React.ReactElement<{
      children: React.ReactElement[];
    }>;
    // Each slot is a refresh zone around the block's frame, whose child is the block's Streamed
    // element; run it the way React would.
    const zone = tree.props.children.find((node) => node.key === "sales") as React.ReactElement<{
      children: React.ReactElement<{
        children: React.ReactElement<object, (props: object) => Promise<React.ReactNode>>;
      }>;
    }>;
    const streamed = zone.props.children.props.children;
    await expect(streamed.type(streamed.props)).rejects.toMatchObject({
      digest: expect.stringContaining("NEXT_REDIRECT"),
    });
    expect(redirectMock).toHaveBeenCalledTimes(1);
  });
});

describe("a failed block", () => {
  const failed = (id: string, block: string) => {
    const model = modelFor(id);
    const found = model.blocks.find((entry) => entry.id === block);
    if (!found) throw new Error(`no ${block}`);
    return render(
      <BlockFailed
        block={found}
        now={HOME_FIXTURE_NOW}
        departmentFilter={model.departmentFilter}
      />,
    );
  };

  it.each([
    ["needsYou", "Needs you could not load", "Works"],
    ["assigned", "Assigned to you could not load", "Works"],
    ["sales", "Sales could not load", "sales list"],
  ])("%s says what the copy table says and offers its list", (block, title, list) => {
    failed("administrator", block);
    expect(screen.getByText(title)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: list })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toBeInTheDocument();
  });

  it("keeps the band's tiles and the charts' cards, each with Try again", () => {
    failed("administrator", "kpiBand");
    expect(screen.getAllByRole("link", { name: "Try again" }).length).toBeGreaterThan(1);
  });
});
