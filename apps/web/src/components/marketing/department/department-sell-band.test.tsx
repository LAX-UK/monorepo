import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DepartmentSellBand } from "./department-sell-band";

vi.mock("@/components/ui/media-image", () => ({ MediaImage: () => <img alt="" src="/x.jpg" /> }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

afterEach(cleanup);

describe("DepartmentSellBand", () => {
  it("links to the department's selling page", () => {
    render(
      <DepartmentSellBand noun="watches and clocks" sellHref="/sell/watches" imageKey={null} />,
    );
    expect(screen.getByRole("heading", { name: "Selling watches and clocks?" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Sell watches and clocks" }).getAttribute("href")).toBe(
      "/sell/watches",
    );
  });
});
