import { MediaPlaceholder as Old } from "@auction/ui/components/media-placeholder";
import { PLACEHOLDER_LABELS as OldLabels } from "@auction/ui/components/media-placeholder-labels";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PLACEHOLDER_LABELS } from "./media-placeholder-labels.js";
import { MediaPlaceholder } from "./media-placeholder.js";

describe("media placeholder at its marketing home", () => {
  it("is the same component and labels as the @auction/ui path", () => {
    expect(MediaPlaceholder).toBe(Old);
    expect(PLACEHOLDER_LABELS).toBe(OldLabels);
  });

  it("renders identical markup from both paths", () => {
    const render = (C: typeof Old) =>
      renderToString(
        <>
          <C label={PLACEHOLDER_LABELS.lot} aspect={[4, 5]} />
          <C monogram="AB" shape="circle" tone="dark" />
          <C decorative loading />
        </>,
      );
    expect(render(MediaPlaceholder)).toBe(render(Old));
  });
});
