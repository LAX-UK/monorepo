import { SalesSignInLine } from "@/components/sections/sales/sales-sign-in-line";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("SalesSignInLine", () => {
  it("is one line inviting a visitor to register or sign in", () => {
    render(<SalesSignInLine />);
    expect(screen.getByRole("link", { name: "Register" })).toHaveAttribute("href", "/register");
    expect(screen.getByRole("link", { name: "sign in" })).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });
});
