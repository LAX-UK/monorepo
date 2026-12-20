// @vitest-environment jsdom
import { act } from "react";
import { type Root, createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArtEnquiryForm } from "./art-enquiry-form.client";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
const action = vi.fn();

async function render(props: Partial<Parameters<typeof ArtEnquiryForm>[0]> = {}) {
  await act(async () => {
    root.render(
      <ArtEnquiryForm
        action={action}
        pending={false}
        contact={{ name: "", email: "", phone: "" }}
        serverErrors={{}}
        messageRequired
        messageMaxLength={2000}
        {...props}
      />,
    );
  });
}

const field = (name: string) =>
  host.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLTextAreaElement;

async function type(name: string, value: string) {
  const el = field(name);
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto.prototype, "value")?.set?.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submit() {
  await act(async () => {
    (host.querySelector("form") as HTMLFormElement).requestSubmit();
  });
}

beforeEach(() => {
  action.mockReset();
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("ArtEnquiryForm", () => {
  it("prefills the contact details and keeps them editable", async () => {
    await render({ contact: { name: "Iris Calder", email: "iris@example.com", phone: "0207" } });
    expect(field("name").value).toBe("Iris Calder");
    expect(field("email").value).toBe("iris@example.com");
    expect(field("contactPhone").value).toBe("0207");
    await type("name", "Iris C");
    expect(field("name").value).toBe("Iris C");
  });

  it("does not post an empty form and tells the visitor what to fix", async () => {
    await render();
    await submit();
    expect(action).not.toHaveBeenCalled();
    expect(host.textContent).toContain("Enter a message.");
    for (const name of ["name", "email"]) {
      expect(field(name).getAttribute("aria-invalid")).toBe("true");
    }
  });

  it("shows a summary linked to the invalid fields and moves focus to it on a failed submit", async () => {
    await render();
    await submit();
    const summary = [...host.querySelectorAll<HTMLElement>('[role="alert"]')].find((el) =>
      /There is a problem/.test(
        document.getElementById(el.getAttribute("aria-labelledby") ?? "")?.textContent ?? "",
      ),
    ) as HTMLElement;
    expect(summary).not.toBeNull();
    expect(document.activeElement).toBe(summary);
    const links = [...summary.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toEqual([field("name"), field("email"), field("message")].map((f) => `#${f.id}`));
    expect(field("name").getAttribute("aria-describedby")).toContain(`${field("name").id}-error`);
  });

  it("does not post an invalid email", async () => {
    await render();
    await type("name", "Iris Calder");
    await type("email", "not-an-email");
    await type("message", "Is this still available?");
    await submit();
    expect(action).not.toHaveBeenCalled();
    expect(field("email").getAttribute("aria-invalid")).toBe("true");
  });

  it("posts the details once the checks pass", async () => {
    await render();
    await type("name", "Iris Calder");
    await type("email", "iris@example.com");
    await type("message", "Is this still available?");
    await submit();
    expect(action).toHaveBeenCalledTimes(1);
    const data = action.mock.calls[0]?.[0] as FormData;
    expect(data.get("name")).toBe("Iris Calder");
    expect(data.get("email")).toBe("iris@example.com");
    expect(data.get("message")).toBe("Is this still available?");
    expect(data.get("website")).toBe("");
  });

  it("lets the message stay empty when it is optional", async () => {
    await render({ messageRequired: false });
    await type("name", "Iris Calder");
    await type("email", "iris@example.com");
    await submit();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("shows the errors the server sent back", async () => {
    await render({ serverErrors: { email: "That email address was refused." } });
    expect(host.textContent).toContain("That email address was refused.");
  });

  it("disables the button while sending", async () => {
    await render({ pending: true });
    const button = host.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.textContent).toContain("Sending");
  });

  describe("signed in", () => {
    const account = {
      name: "Iris Calder",
      email: "iris@example.com",
      phone: "",
      signOutHref: "/logout",
    };

    it("shows who it is sending as instead of the name and email fields", async () => {
      await render({ contact: account });
      const group = host.querySelector("fieldset") as HTMLFieldSetElement;
      expect(group.textContent).toContain("Sending as");
      expect(group.textContent).toContain("Iris Calder");
      expect(group.textContent).toContain("iris@example.com");
      expect(host.querySelector('input[type="email"]')).toBeNull();
      expect(host.querySelector('input[type="text"][name="name"]')).toBeNull();
      expect(host.textContent).not.toContain("Email");
    });

    it("posts the account's details and sends without asking for them", async () => {
      await render({ contact: account });
      await type("message", "Is this still available?");
      await submit();
      expect(action).toHaveBeenCalledTimes(1);
      const data = action.mock.calls[0]?.[0] as FormData;
      expect(data.get("name")).toBe("Iris Calder");
      expect(data.get("email")).toBe("iris@example.com");
    });

    it("still asks for a name when the account has none, and shows only the email", async () => {
      await render({ contact: { ...account, name: "  " } });
      const group = host.querySelector("fieldset") as HTMLFieldSetElement;
      expect(group.textContent).toContain("iris@example.com");
      expect(group.textContent).not.toContain("·");
      expect(host.querySelector('input[type="email"]')).toBeNull();
      expect(field("name")).not.toBeNull();
      await type("message", "Hello");
      await submit();
      expect(action).not.toHaveBeenCalled();
      expect(field("name").getAttribute("aria-invalid")).toBe("true");
      await type("name", "Iris C");
      await submit();
      const data = action.mock.calls[0]?.[0] as FormData;
      expect(data.get("name")).toBe("Iris C");
      expect(data.get("email")).toBe("iris@example.com");
    });

    it("signs out by posting to the account's sign-out address", async () => {
      await render({ contact: account });
      const submitSpy = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
      const button = host.querySelector("fieldset button") as HTMLButtonElement;
      await act(async () => button.click());
      const posted = submitSpy.mock.contexts.at(-1) as HTMLFormElement;
      expect(posted.method).toBe("post");
      expect(posted.getAttribute("action")).toBe("/logout");
      submitSpy.mockRestore();
      posted.remove();
    });
  });

  it("keeps the name and email fields for a visitor", async () => {
    await render();
    expect(host.querySelector("fieldset")).toBeNull();
    expect(field("name")).not.toBeNull();
    expect(host.querySelector('input[type="email"]')).not.toBeNull();
  });
});
