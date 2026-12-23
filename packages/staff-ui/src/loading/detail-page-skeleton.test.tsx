import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DetailPageSkeleton as ClientSkeleton } from "../templates/detail-page.js";
import { DetailPageSkeleton } from "./detail-page-skeleton.js";

describe("the loading entry's DetailPageSkeleton", () => {
  it.each([
    [{}],
    [{ withRail: false }],
    [{ withSummary: true }],
    [{ withRail: false, withSummary: true }],
  ])("draws what the client DetailPageSkeleton draws %j", (props) => {
    expect(render(<DetailPageSkeleton {...props} />).container.innerHTML).toBe(
      render(<ClientSkeleton {...props} />).container.innerHTML,
    );
  });
});
