import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { RecordImage } from "./record-image.js";

describe("RecordImage", () => {
  it("letterboxes the picture in the 4:3 frame, named by its alt text", () => {
    const { container } = render(<RecordImage src="/a.jpg" alt="Thames portrait" />);
    expect(screen.getByRole("img", { name: "Thames portrait" })).toHaveAttribute("src", "/a.jpg");
    expect(screen.getByRole("img", { name: "Thames portrait" })).toHaveAttribute(
      "loading",
      "eager",
    );
    expect(container.firstElementChild).toHaveClass("aspect-[4/3]", "border", "rounded-staff-md");
  });

  it("shows the hatch, with no label or icon, in the same frame when there is no picture", () => {
    const { container } = render(<RecordImage src={null} alt="Thames portrait" />);
    expect(screen.getByRole("img", { name: "No picture yet" })).toBeInTheDocument();
    expect(container.firstElementChild).toHaveClass("aspect-[4/3]", "border", "rounded-staff-md");
    expect(container.querySelector("svg.lucide")).toBeNull();
    expect(container.querySelector("img[src]")).toBeNull();
  });

  it("swaps a picture that cannot load for the hatch", () => {
    const { container } = render(<RecordImage src="/gone.jpg" alt="Thames portrait" />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(screen.getByRole("img", { name: "No picture yet" })).toBeInTheDocument();
    expect(container.querySelector("img[src]")).toBeNull();
  });

  it("swaps a picture that failed before hydration for the hatch", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "complete");
    Object.defineProperty(HTMLImageElement.prototype, "complete", {
      configurable: true,
      get: () => true,
    });
    try {
      render(<RecordImage src="/gone.jpg" alt="Thames portrait" />);
      expect(screen.getByRole("img", { name: "No picture yet" })).toBeInTheDocument();
    } finally {
      if (original) Object.defineProperty(HTMLImageElement.prototype, "complete", original);
    }
  });

  it("lets a caller reshape the frame", () => {
    const { container } = render(<RecordImage src={null} alt="" className="aspect-square" />);
    expect(container.firstElementChild).toHaveClass("aspect-square");
    expect(container.firstElementChild).not.toHaveClass("aspect-[4/3]");
  });
});
