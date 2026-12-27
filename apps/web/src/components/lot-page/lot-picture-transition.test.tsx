/** @vitest-environment jsdom */
import { LotCard } from "@/components/lot-card/lot-card";
import { LotListRow } from "@/components/marketing/lot-list-row";
import { lotImageTransitionName } from "@/lib/view-transitions";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * The lot picture's page change, search side: a result's picture is a `<ViewTransition>` named for
 * the lot with `share="lax-morph"`, and the lot page's pictures (`LotTemplate`) take the same name,
 * so React pairs them for the one navigation. Nothing else takes part (`default="none"`).
 */

type Boundary = { name?: string; share?: string; default?: string };
const boundaries = vi.hoisted(() => [] as Boundary[]);

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  const ViewTransition = (props: Boundary & { children?: ReactNode }) => {
    const { children, ...rest } = props;
    boundaries.push(rest);
    return children;
  };
  return { ...actual, default: { ...actual, ViewTransition }, ViewTransition };
});

const NAME = lotImageTransitionName("lot-7");

describe("lot picture page change", () => {
  beforeEach(() => {
    boundaries.length = 0;
  });

  it("names a search card's picture, and shares it", () => {
    render(
      <LotCard
        href="/lot/a/lot-7"
        title="Harbour at Dusk"
        lotLabel="Lot 7"
        mediaStyle="wall"
        media={null}
        transitionName={NAME}
      />,
    );
    expect(boundaries).toEqual([{ name: NAME, share: "lax-morph", default: "none" }]);
  });

  it("names nothing on a card that is not a search result", () => {
    render(
      <LotCard
        href="/lot/a/lot-7"
        title="Harbour at Dusk"
        lotLabel="Lot 7"
        mediaStyle="wall"
        media={null}
      />,
    );
    expect(boundaries).toEqual([{ default: "none" }]);
  });

  it("names a search list row's picture, and shares it", () => {
    render(<LotListRow href="/lot/a/lot-7" lotId="lot-7" image={null} title="Harbour at Dusk" />);
    expect(boundaries).toEqual([{ name: NAME, share: "lax-morph", default: "none" }]);
  });
});
