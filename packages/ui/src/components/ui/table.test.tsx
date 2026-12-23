import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./table.js";

async function axeViolations(container: Element) {
  const axe = (await import("axe-core")).default;
  const results = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    // jsdom does not lay out or paint, so contrast is checked in the browser.
    rules: { "color-contrast": { enabled: false } },
  });
  return results.violations.map((violation) => `${violation.id}: ${violation.help}`);
}

function Rows() {
  return (
    <>
      <TableHeader>
        <TableRow>
          <TableHead>Work</TableHead>
          <TableHead>Price</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell>Harbour at Dawn</TableCell>
          <TableCell>£1,200</TableCell>
        </TableRow>
      </TableBody>
    </>
  );
}

describe("Table scroll region (CSW-84)", () => {
  it("is focusable and named by the caption, so a keyboard can scroll a wide table", () => {
    render(
      <Table>
        <TableCaption>Your works, newest first</TableCaption>
        <Rows />
      </Table>,
    );
    const region = screen.getByRole("region", { name: "Your works, newest first" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(region.className).toContain("overflow-auto");
    expect(region.className).toContain("focus-visible:outline-2");
    expect(screen.getByRole("table", { name: "Your works, newest first" })).toBeInTheDocument();
  });

  it("keeps the region named when the caption carries its own id", () => {
    render(
      <Table>
        <TableCaption id="works-caption">Your works, newest first</TableCaption>
        <Rows />
      </Table>,
    );
    const region = screen.getByRole("region", { name: "Your works, newest first" });
    expect(region).toHaveAttribute("aria-labelledby", "works-caption");
    expect(document.getElementById("works-caption")?.tagName).toBe("CAPTION");
  });

  it("takes the table's aria-label when there is no caption", () => {
    render(
      <Table aria-label="Sales">
        <Rows />
      </Table>,
    );
    expect(screen.getByRole("region", { name: "Sales" })).toHaveAttribute("tabindex", "0");
  });

  it("stays focusable without a name, but is not an unnamed region", () => {
    const { container } = render(
      <Table>
        <Rows />
      </Table>,
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper).toHaveAttribute("tabindex", "0");
    expect(wrapper.tagName).toBe("DIV");
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("leaves scrolling to the parent when asked", () => {
    const { container } = render(
      <Table scrollContainer={false} aria-label="Lots">
        <Rows />
      </Table>,
    );
    expect(container.firstElementChild?.tagName).toBe("TABLE");
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <Table>
        <TableCaption>Your works, newest first</TableCaption>
        <Rows />
      </Table>,
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
