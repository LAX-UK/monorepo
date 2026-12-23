import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  ListPageSkeleton as ServerListPageSkeleton,
  NeutralPageSkeleton as ServerNeutralPageSkeleton,
} from "../loading/list-page-skeleton.js";
import { ListPageSkeleton, NeutralPageSkeleton } from "./list-page-skeleton.js";

// There is one list skeleton. The kit's client entry draws the server component's markup and
// passes every prop through; the markup itself is held to `DataTable` and `MetricStrip` in
// `loading/list-page-skeleton.test.tsx`.
describe("the kit's client list skeletons", () => {
  it.each([
    [{}],
    [{ toolbar: false }],
    [{ views: false, controls: ["display"] as const }],
    [{ metrics: 3, action: "New hold", selectable: true }],
    [{ footnote: "Quoted above 80 cm.", density: "compact" as const }],
    [{ phoneRow: { lines: 3 as const, avatar: true } }],
  ])("draw what the server one draws %j", (props) => {
    const columns = ["A", { header: "B", width: "120px", numeric: true }];
    expect(
      render(<ListPageSkeleton title="T" description="D" columns={columns} {...props} />).container
        .innerHTML,
    ).toBe(
      render(<ServerListPageSkeleton title="T" description="D" columns={columns} {...props} />)
        .container.innerHTML,
    );
  });

  it("NeutralPageSkeleton draws what the server one draws", () => {
    expect(render(<NeutralPageSkeleton />).container.innerHTML).toBe(
      render(<ServerNeutralPageSkeleton />).container.innerHTML,
    );
  });
});
