import { legalEntityFor } from "@/lib/brand";
/** @vitest-environment jsdom */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PressMediaKitBlock } from "./press-media-kit-block";

describe("PressMediaKitBlock", () => {
  it("names the registered office once, with a single full stop before the press line", () => {
    const { container } = render(<PressMediaKitBlock />);
    const text = container.textContent ?? "";
    expect(text).toContain(`Registered office: ${legalEntityFor("bid").name}, `);
    expect(text).toContain("United Kingdom. Press enquiries:");
    expect(text).not.toContain("..");
  });
});
