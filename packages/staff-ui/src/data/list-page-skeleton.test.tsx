import { describe, expect, it } from "vitest";
import {
  ListPageSkeleton as LoadingListPageSkeleton,
  NeutralPageSkeleton as LoadingNeutralPageSkeleton,
} from "../loading/list-page-skeleton.js";
import { ListPageSkeleton, NeutralPageSkeleton } from "./list-page-skeleton.js";

// There is one list skeleton: the kit entry names the server component, it does not copy it. Its
// markup is held to `DataTable` and `MetricStrip` in `loading/list-page-skeleton.test.tsx`.
describe("the kit's list skeletons", () => {
  it("are the loading entry's own, not a second copy", () => {
    expect(ListPageSkeleton).toBe(LoadingListPageSkeleton);
    expect(NeutralPageSkeleton).toBe(LoadingNeutralPageSkeleton);
  });
});
