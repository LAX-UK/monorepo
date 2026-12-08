import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FocalPointPicker } from "./focal-point-picker.js";

describe("FocalPointPicker picture", () => {
  it("shows the hatch, not a broken image, when the picture cannot load", () => {
    const { container } = render(
      <FocalPointPicker
        src="/gone.jpg"
        ratio={1}
        value={{ x: 0.5, y: 0.5 }}
        onValueChange={() => {}}
        label="Focal point"
      />,
    );
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("svg pattern")).not.toBeNull();
  });
});
