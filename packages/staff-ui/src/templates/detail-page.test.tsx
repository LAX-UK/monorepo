import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DetailColumns, DetailPage } from "./detail-page.js";

describe("DetailPage heading", () => {
  it("wraps a plain title in the page's one h1", () => {
    render(<DetailPage title="Autumn sale">Body</DetailPage>);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Autumn sale" })).toBeInTheDocument();
  });

  it("lets a title that renders its own h1 stay the only one", () => {
    render(
      <DetailPage
        renderHeading
        title={
          <span>
            <h1>Ada Lovelace</h1>
            <button type="button">Rename client</button>
          </span>
        }
      >
        Body
      </DetailPage>,
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Rename client" })).toBeInTheDocument();
  });
});

describe("DetailColumns rail placement", () => {
  it("keeps the rail after the main column by default", () => {
    render(<DetailColumns rail={<p>Facts</p>}>Thread</DetailColumns>);
    expect(screen.getByRole("complementary", { name: "Activity" }).className).not.toContain(
      "order-first",
    );
  });

  it("puts the rail first on narrow screens when asked, named for what it holds", () => {
    render(
      <DetailColumns rail={<p>Facts</p>} railLabel="Consignment facts" railPlacement="before">
        Thread
      </DetailColumns>,
    );
    const rail = screen.getByRole("complementary", { name: "Consignment facts" });
    expect(rail.className).toContain("order-first");
    expect(rail.className).toContain("xl:order-none");
  });
});

describe("DetailPage reference", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("shows the record's reference beside the title with a copy button", () => {
    const { container } = render(
      <DetailPage
        title="Order for Ada Lovelace"
        reference={{ value: "LAX-10432", label: "Order ID" }}
      >
        Body
      </DetailPage>,
    );
    const heading = screen.getByRole("heading", { level: 1, name: "Order for Ada Lovelace" });
    const row = heading.parentElement as HTMLElement;
    expect(row).toHaveTextContent("LAX-10432");
    expect(row.contains(screen.getByRole("button", { name: "Copy order ID" }))).toBe(true);
    // Beside the title it uses the interface face, not monospace (Montserrat and Outfit only).
    const value = container.querySelector("[data-staff-truncate]") as HTMLElement;
    expect(value.className).toContain("font-staff");
    expect(value.className).not.toContain("font-mono");
    // The title stays the page's one heading; the reference is not part of its name.
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  });

  it("sits between the title and the status badges", () => {
    render(
      <DetailPage
        title="Autumn sale"
        reference={{ value: "SALE-204", label: "Sale ID" }}
        status={<span>Live</span>}
      >
        Body
      </DetailPage>,
    );
    const heading = screen.getByRole("heading", { level: 1 });
    const children = Array.from((heading.parentElement as HTMLElement).children);
    const order = children.map((child) => child.textContent);
    expect(order).toEqual(["Autumn sale", "SALE-204", "Live"]);
  });

  it("copies the exact reference and announces it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(
      <DetailPage title="Order" reference={{ value: "LAX-10432", label: "Order ID" }}>
        Body
      </DetailPage>,
    );
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy order ID" }));
    });
    expect(writeText).toHaveBeenCalledWith("LAX-10432");
    expect(await screen.findByText("Order ID copied")).toBeInTheDocument();
  });

  it("is left out for a viewer with no access", () => {
    render(
      <DetailPage
        title="Order"
        access="denied"
        resource="Orders"
        reference={{ value: "LAX-10432", label: "Order ID" }}
      >
        Body
      </DetailPage>,
    );
    expect(screen.queryByText("LAX-10432")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copy order ID" })).not.toBeInTheDocument();
  });

  it("still shows while the record loads and when it fails, so staff can quote it", () => {
    const { rerender } = render(
      <DetailPage title="Order" loading reference={{ value: "LAX-10432", label: "Order ID" }} />,
    );
    expect(screen.getByRole("button", { name: "Copy order ID" })).toBeInTheDocument();
    rerender(
      <DetailPage
        title="Order"
        reference={{ value: "LAX-10432", label: "Order ID" }}
        error={{ description: "The server did not answer.", onRetry: () => {} }}
      />,
    );
    expect(screen.getByRole("button", { name: "Copy order ID" })).toBeInTheDocument();
  });

  it("shows nothing extra without a reference", () => {
    render(<DetailPage title="Order">Body</DetailPage>);
    expect(screen.queryByRole("button", { name: /^Copy/ })).not.toBeInTheDocument();
  });

  it.each([
    ["full access", {}],
    ["read-only", { access: "read-only" as const, roleLabel: "Finance" }],
  ])("has no axe violations with a reference (%s)", async (_name, over) => {
    const axe = (await import("axe-core")).default;
    const { container } = render(
      <DetailPage
        title="Order for Ada Lovelace"
        reference={{ value: "LAX-10432", label: "Order ID" }}
        status={<span>Paid</span>}
        {...over}
      >
        <p>Body</p>
      </DetailPage>,
    );
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      // jsdom does not lay out or paint, so contrast is checked in the browser captures.
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });
});
