// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { UnderlineInput } from "./input";

describe("UnderlineInput", () => {
  it("renders a labelled text input with the headline type", () => {
    render(<UnderlineInput aria-label="Headline" defaultValue="Hello" />);
    const input = screen.getByRole("textbox", { name: "Headline" });
    expect(input).toHaveValue("Hello");
    expect(input.className).toContain("font-headline");
  });
});
