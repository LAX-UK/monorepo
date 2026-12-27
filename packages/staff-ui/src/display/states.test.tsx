import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AccessDeniedState, NotFoundState, Section } from "./states.js";

describe("AccessDeniedState", () => {
  it("names the resource and the one role that can open it", () => {
    render(<AccessDeniedState page="Payments" openedBy="Finance" />);
    expect(
      screen.getByRole("heading", { name: "You don’t have access to Payments" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Payments is open to the Finance role. Ask an admin on your team if you need it.",
      ),
    ).toBeInTheDocument();
  });

  it("puts the missing permission first, then who to ask", () => {
    render(<AccessDeniedState page="Artworks" reason="Opening artworks needs catalogue access." />);
    expect(
      screen.getByText(
        "Opening artworks needs catalogue access. Ask an admin on your team if you need it.",
      ),
    ).toBeInTheDocument();
  });

  it("lists several roles in plain English", () => {
    render(
      <AccessDeniedState page="Lots" openedBy={["Cataloguer", "Sales manager", "Operations"]} />,
    );
    expect(
      screen.getByText(
        "Lots is open to the Cataloguer, Sales manager and Operations roles. Ask an admin on your team if you need it.",
      ),
    ).toBeInTheDocument();
  });

  it("starts its sentence with a capital, even for a resource passed in lower case", () => {
    render(<AccessDeniedState page="enquiries" openedBy="Sales" />);
    expect(
      screen.getByText(
        "Enquiries is open to the Sales role. Ask an admin on your team if you need it.",
      ),
    ).toBeInTheDocument();
  });

  it("takes the same props as the public kit: page, openedBy and actions", () => {
    render(
      <AccessDeniedState
        page="Payments"
        openedBy={["Finance", "Operations"]}
        actions={<a href="/admin">Back</a>}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "You don’t have access to Payments" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Payments is open to the Finance and Operations roles. Ask an admin on your team if you need it.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back" })).toBeInTheDocument();
  });

  it("takes one role as a string in openedBy", () => {
    render(<AccessDeniedState page="Payments" openedBy="Finance" />);
    expect(
      screen.getByText(
        "Payments is open to the Finance role. Ask an admin on your team if you need it.",
      ),
    ).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const axe = (await import("axe-core")).default;
    const { container } = render(
      <AccessDeniedState page="Payments" openedBy={["Finance", "Operations"]} />,
    );
    const results = await axe.run(container, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);
  });

  it("can be the page heading and offer a way on", () => {
    render(
      <AccessDeniedState
        page="Staff"
        headingLevel="h1"
        actions={<a href="/admin/finance">Back to your overview</a>}
      />,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Staff");
    expect(screen.getByRole("link", { name: "Back to your overview" })).toBeInTheDocument();
    expect(screen.getByText("Ask an admin on your team if you need it.")).toBeInTheDocument();
  });
});

describe("NotFoundState", () => {
  it("can be the page heading", () => {
    render(<NotFoundState headingLevel="h1" title="This page doesn’t exist" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("This page doesn’t exist");
  });
});

describe("Section", () => {
  it("puts a status beside the title, outside the heading, and keeps the heading as it was", () => {
    render(
      <Section title="Re-offer" status={<span>Waiting for seller</span>}>
        <p>Body</p>
      </Section>,
    );
    const heading = screen.getByRole("heading", { level: 2, name: "Re-offer" });
    expect(heading).toHaveClass("font-staff", "text-staff-md", "font-semibold", "text-staff-fg");
    expect(heading.parentElement).toHaveTextContent("Waiting for seller");
  });

  it("draws no status slot content when there is none", () => {
    render(
      <Section title="Notes">
        <p>Body</p>
      </Section>,
    );
    expect(screen.getByRole("heading", { level: 2 }).parentElement?.childElementCount).toBe(1);
  });
});
