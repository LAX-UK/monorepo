// @vitest-environment jsdom
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StaffCatalogueImageProvider } from "../artworks/staff-catalogue-image-provider.client";
import { EditorialImageField } from "./editorial-image-field.client";

vi.mock("@auction/staff-ui", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@auction/staff-ui")>()),
  useStaffCan: () => true,
}));

const origins = { shop: "https://test-shop.lax.bid", art: "https://test-art.lax.bid" };

function renderField(value: string | null) {
  return render(
    <StaffCatalogueImageProvider origins={origins}>
      <EditorialImageField
        name="cover"
        label="Cover"
        kind={"editorial" as never}
        value={value}
        onChange={() => {}}
      />
    </StaffCatalogueImageProvider>,
  );
}

describe("EditorialImageField", () => {
  it("shows the hatched placeholder when the stored image has no address", () => {
    const { container } = renderField("media/key-without-address");
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("Image placeholder pattern");
    expect(container.textContent).toContain("Image set");
  });

  it("shows the hatched placeholder when the picture fails to load", () => {
    const { container } = renderField("https://lax-media.example/cover.webp");
    const img = container.querySelector("img");
    expect(img).not.toBeNull();
    if (img) fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("Image placeholder pattern");
  });
});
