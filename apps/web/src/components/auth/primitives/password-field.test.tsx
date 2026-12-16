import { RHFPasswordField } from "@/components/auth/primitives/password-field";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

type Values = { newPassword: string; confirmPassword: string };

function Harness({ onValid }: { onValid: (values: Values) => void }) {
  const form = useForm<Values>({
    defaultValues: { newPassword: "", confirmPassword: "" },
    resolver: async (values) =>
      values.newPassword.length >= 8
        ? { values, errors: {} }
        : {
            values: {},
            errors: {
              newPassword: { type: "min", message: "Use at least 8 characters." },
            },
          },
  });
  return (
    <form onSubmit={form.handleSubmit(onValid)} noValidate>
      <RHFPasswordField
        control={form.control}
        name="newPassword"
        label="Password"
        autoComplete="new-password"
      />
      <RHFPasswordField control={form.control} name="confirmPassword" label="Confirm password" />
      <button type="submit">Save</button>
    </form>
  );
}

describe("RHFPasswordField", () => {
  it("keeps each password masked, labelled and on the right autocomplete token", () => {
    render(<Harness onValid={vi.fn()} />);
    const password = screen.getByLabelText("Password");
    const confirm = screen.getByLabelText("Confirm password");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    expect(confirm).toHaveAttribute("type", "password");
    expect(confirm).toHaveAttribute("autocomplete", "current-password");
  });

  it("reveals one password at a time without touching the other", () => {
    render(<Harness onValid={vi.fn()} />);
    const [first] = screen.getAllByRole("button", { name: "Show password" });
    fireEvent.click(first as HTMLElement);
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    expect(screen.getByLabelText("Confirm password")).toHaveAttribute("type", "password");
  });

  it("passes what was typed to the form and shows a failed check under the field, announced", async () => {
    const onValid = vi.fn();
    render(<Harness onValid={onValid} />);
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "short" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Use at least 8 characters.");
    const field = screen.getByLabelText("Password");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription("Use at least 8 characters.");
    expect(onValid).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: "long enough pw" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onValid).toHaveBeenCalledOnce());
    expect(onValid.mock.calls[0]?.[0]).toMatchObject({ newPassword: "long enough pw" });
  });
});
