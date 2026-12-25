import type { StaffRoles } from "@auction/types";
import { Hono } from "hono";
import { describe, expect, it, vi } from "vitest";
import { attachAdminMarketingEnquiryRoutes } from "./marketing-enquiries.routes.js";

const ID = "00000000-0000-4000-8000-000000000004";

function createApp(staffRoles: StaffRoles | undefined) {
  const marketingEnquiries = {
    list: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    detail: vi.fn().mockResolvedValue({ id: ID, status: "new" }),
    update: vi.fn().mockResolvedValue({ ok: true, enquiry: { id: ID, status: "in_progress" } }),
    history: vi.fn().mockResolvedValue([]),
    attachmentLink: vi.fn().mockResolvedValue({
      url: "https://signed.example/f",
      kind: "image",
      contentType: "image/jpeg",
      expiresInSec: 60,
    }),
    markHandled: vi.fn().mockResolvedValue({ ok: true, enquiry: { id: ID, status: "closed" } }),
  };
  const enquiryConversion = {
    convert: vi.fn().mockResolvedValue({ ok: true, reference: "PS-0012" }),
  };
  const enquiryRouting = {
    rules: vi.fn().mockResolvedValue([]),
    assignees: vi.fn().mockResolvedValue([{ id: "u1", name: "Sofia Okafor" }]),
    replace: vi.fn().mockResolvedValue({ ok: true, rules: [] }),
  };
  const app = new Hono<{
    Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
  }>();
  app.use("*", async (c, next) => {
    c.set("userId", "staff-1");
    c.set("userRole", "staff");
    c.set("userStaffRoles", staffRoles);
    await next();
  });
  attachAdminMarketingEnquiryRoutes(
    app as never,
    {
      admin: { marketingEnquiries, enquiryRouting, enquiryConversion },
    } as never,
  );
  return { app, marketingEnquiries, enquiryRouting, enquiryConversion };
}

const json = (body: unknown) => ({
  method: "PATCH",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

describe("who the desk is told is asking", () => {
  it.each([
    [
      "client_services",
      {
        readsGeneral: true,
        readsPrivateSale: true,
        canAssign: true,
        canReply: true,
        signatureTeam: "Client services",
      },
    ],
    [
      "administrator",
      {
        readsGeneral: true,
        readsPrivateSale: true,
        canAssign: true,
        canReply: true,
        signatureTeam: "Administrator",
      },
    ],
    [
      "specialist",
      {
        readsGeneral: false,
        readsPrivateSale: true,
        canAssign: true,
        canReply: true,
        signatureTeam: "Specialist",
      },
    ],
    [
      "sales_manager",
      {
        readsGeneral: false,
        readsPrivateSale: true,
        canAssign: true,
        canReply: true,
        signatureTeam: "Sales manager",
      },
    ],
  ] as const)("%s", async (role, expected) => {
    const { app, marketingEnquiries } = createApp([role]);
    const res = await app.request("http://test/enquiries/E-1042");
    expect(res.status).toBe(200);
    expect(marketingEnquiries.detail).toHaveBeenCalledWith(
      { userId: "staff-1", ...expected },
      "E-1042",
    );
  });
});

describe("GET /enquiries search and sort", () => {
  it("passes the search and arrival order to the desk", async () => {
    const { app, marketingEnquiries } = createApp(["client_services"]);
    const res = await app.request("http://test/enquiries?q=%20riley%20&sort=oldest");
    expect(res.status).toBe(200);
    expect(marketingEnquiries.list).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ q: "riley", sort: "oldest" }),
    );
    expect((await app.request("http://test/enquiries?sort=name")).status).toBe(400);
  });
});

describe("GET /enquiries/:ref/history and attachment links", () => {
  const FILE = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

  it("reads the history as the signed-in person, and answers 404 when the desk has none to show", async () => {
    const { app, marketingEnquiries } = createApp(["client_services"]);
    const res = await app.request("http://test/enquiries/E-1042/history");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { entries: [] } });
    expect(marketingEnquiries.history).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "staff-1" }),
      "E-1042",
    );
    marketingEnquiries.history.mockResolvedValue(null);
    expect((await app.request("http://test/enquiries/E-1042/history")).status).toBe(404);
  });

  it("hands out a signed link that must not be cached, for the viewer's own capabilities", async () => {
    const { app, marketingEnquiries } = createApp(["specialist"]);
    const res = await app.request(`http://test/enquiries/E-1042/attachments/${FILE}/link`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(marketingEnquiries.attachmentLink).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "staff-1", readsPrivateSale: true }),
      "E-1042",
      FILE,
    );
  });

  it("answers 404 without a link when the desk finds no such file, and 400 for a malformed id", async () => {
    const { app, marketingEnquiries } = createApp(["client_services"]);
    marketingEnquiries.attachmentLink.mockResolvedValue(null);
    const missing = await app.request(`http://test/enquiries/E-1042/attachments/${FILE}/link`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "attachment_not_found" });
    expect((await app.request("http://test/enquiries/E-1042/attachments/nope/link")).status).toBe(
      400,
    );
  });
});

describe("GET /enquiries", () => {
  it("lists a view with its filters and passes the cursor on", async () => {
    const { app, marketingEnquiries } = createApp(["client_services"]);
    const res = await app.request(
      "http://test/enquiries?view=private_sales&kind=private_sale_sell&department=paintings&limit=10&cursor=abc",
    );
    expect(res.status).toBe(200);
    expect(marketingEnquiries.list).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "staff-1" }),
      expect.objectContaining({
        view: "private_sales",
        kind: "private_sale_sell",
        department: "paintings",
        limit: 10,
        cursor: "abc",
      }),
    );
  });

  it("rejects a view that does not exist", async () => {
    const { app, marketingEnquiries } = createApp(["administrator"]);
    expect((await app.request("http://test/enquiries?view=mine")).status).toBe(400);
    expect(marketingEnquiries.list).not.toHaveBeenCalled();
  });
});

describe("GET /enquiries/:ref", () => {
  it("opens by reference or id", async () => {
    const { app, marketingEnquiries } = createApp(["client_services"]);
    expect((await app.request(`http://test/enquiries/${ID}`)).status).toBe(200);
    expect(marketingEnquiries.detail).toHaveBeenCalledWith(expect.anything(), ID);
  });

  it("answers 404 for an enquiry that does not exist or may not be seen", async () => {
    const { app, marketingEnquiries } = createApp(["administrator"]);
    marketingEnquiries.detail.mockResolvedValue(null);
    expect((await app.request("http://test/enquiries/E-1042")).status).toBe(404);
  });

  it("rejects a reference that is neither E-number nor id", async () => {
    const { app } = createApp(["administrator"]);
    expect((await app.request("http://test/enquiries/not-an-id")).status).toBe(400);
  });
});

describe("PATCH /enquiries/:ref", () => {
  it("applies the change as the signed-in person", async () => {
    const { app, marketingEnquiries } = createApp(["specialist"]);
    const res = await app.request(
      "http://test/enquiries/E-1042",
      json({ version: 3, status: "in_progress", note: "Called." }),
    );
    expect(res.status).toBe(200);
    expect(marketingEnquiries.update).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "staff-1" }),
      "staff-1",
      "E-1042",
      { version: 3, status: "in_progress", note: "Called." },
    );
  });

  it("answers 409 with the current version for a stale write", async () => {
    const { app, marketingEnquiries } = createApp(["specialist"]);
    marketingEnquiries.update.mockResolvedValue({
      ok: false,
      error: "stale_version",
      currentVersion: 4,
    });
    const res = await app.request("http://test/enquiries/E-1042", json({ version: 3, note: "x" }));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "stale_version", currentVersion: 4 });
  });

  it.each([
    ["enquiry_not_found", 404],
    ["assign_forbidden", 403],
    ["close_reason_required", 422],
    ["not_allowed", 422],
  ])("answers %s with %i", async (error, status) => {
    const { app, marketingEnquiries } = createApp(["specialist"]);
    marketingEnquiries.update.mockResolvedValue({ ok: false, error });
    const res = await app.request(
      "http://test/enquiries/E-1042",
      json({ version: 1, status: "closed" }),
    );
    expect(res.status).toBe(status);
  });

  it.each([
    ["no version", { status: "closed", closeReason: "spam" }],
    ["nothing to change", { version: 1 }],
    ["an unknown status", { version: 1, status: "done" }],
    ["an unknown close reason", { version: 1, status: "closed", closeReason: "bored" }],
  ])("rejects %s", async (_label, body) => {
    const { app, marketingEnquiries } = createApp(["administrator"]);
    expect((await app.request("http://test/enquiries/E-1042", json(body))).status).toBe(400);
    expect(marketingEnquiries.update).not.toHaveBeenCalled();
  });
});

const OWN_WORK = { notInRegister: { reason: "sellers_own_work" } } as const;

describe("POST /enquiries/:ref/convert", () => {
  const post = (body: unknown) => ({
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  it("turns the enquiry into a deal as the signed-in person and returns its reference", async () => {
    const { app, enquiryConversion } = createApp(["specialist"]);
    const res = await app.request("http://test/enquiries/E-1042/convert", post(OWN_WORK));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ data: { reference: "PS-0012" } });
    expect(enquiryConversion.convert).toHaveBeenCalledWith(
      { userId: "staff-1", readsPrivateSale: true },
      "E-1042",
      OWN_WORK,
    );
  });

  it("passes the work a buy enquiry is about", async () => {
    const { app, enquiryConversion } = createApp(["sales_manager"]);
    await app.request(
      "http://test/enquiries/E-1042/convert",
      post({ workReference: "C-1042", ...OWN_WORK }),
    );
    expect(enquiryConversion.convert).toHaveBeenCalledWith(expect.anything(), "E-1042", {
      workReference: "C-1042",
      ...OWN_WORK,
    });
  });

  it("is for those who run deals: client services can read the enquiry but not convert it", async () => {
    const { app, enquiryConversion } = createApp(["client_services"]);
    expect((await app.request("http://test/enquiries/E-1042/convert", post({}))).status).toBe(403);
    expect(enquiryConversion.convert).not.toHaveBeenCalled();
  });

  it.each([
    ["enquiry_not_found", 404],
    ["already_converted", 409],
    ["stale_version", 409],
    ["account_required", 422],
    ["work_required", 422],
    ["not_ready", 422],
  ] as const)("answers %s with %i", async (error, status) => {
    const { app, enquiryConversion } = createApp(["specialist"]);
    enquiryConversion.convert.mockResolvedValueOnce({ ok: false, error });
    const res = await app.request("http://test/enquiries/E-1042/convert", post(OWN_WORK));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
  });

  it("answers an artwork the register will not hold with the lock's reason, words and link", async () => {
    const { app, enquiryConversion } = createApp(["specialist"]);
    const lock = {
      reason: "live_on_lax_art",
      message: "This artwork is live on lax.art. Take it off lax.art first.",
      link: { label: "Open on lax.art", target: "lax_art_listing" },
    };
    enquiryConversion.convert.mockResolvedValueOnce({
      ok: false,
      error: "artwork_unavailable",
      message: lock.message,
      lock,
    });
    const res = await app.request(
      "http://test/enquiries/E-1042/convert",
      post({ artworkRegisterId: "5b1c1b9e-3a2f-4f6e-9c1d-2f7a8e9d0c11" }),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "artwork_unavailable", message: lock.message, lock });
  });

  it("passes the artwork chosen from the register", async () => {
    const { app, enquiryConversion } = createApp(["specialist"]);
    const artworkRegisterId = "5b1c1b9e-3a2f-4f6e-9c1d-2f7a8e9d0c11";
    await app.request("http://test/enquiries/E-1042/convert", post({ artworkRegisterId }));
    expect(enquiryConversion.convert).toHaveBeenCalledWith(expect.anything(), "E-1042", {
      artworkRegisterId,
    });
  });

  it.each([
    ["neither the artwork nor a reason", {}],
    ["both", { artworkRegisterId: "5b1c1b9e-3a2f-4f6e-9c1d-2f7a8e9d0c11", ...OWN_WORK }],
  ])(
    "answers %s with 422 artwork_choice_required, from the conversion's own rule",
    async (_label, body) => {
      const { app, enquiryConversion } = createApp(["specialist"]);
      enquiryConversion.convert.mockResolvedValueOnce({
        ok: false,
        error: "artwork_choice_required",
      });
      const res = await app.request("http://test/enquiries/E-1042/convert", post(body));
      expect(res.status).toBe(422);
      expect(await res.json()).toEqual({ error: "artwork_choice_required" });
      expect(enquiryConversion.convert).toHaveBeenCalledWith(expect.anything(), "E-1042", body);
    },
  );

  it("rejects a reason that is not offered as a malformed request", async () => {
    const { app, enquiryConversion } = createApp(["specialist"]);
    const res = await app.request(
      "http://test/enquiries/E-1042/convert",
      post({ notInRegister: { reason: "lost" } }),
    );
    expect(res.status).toBe(400);
    expect(enquiryConversion.convert).not.toHaveBeenCalled();
  });

  it("answers a missing artwork choice from the service with 422", async () => {
    const { app, enquiryConversion } = createApp(["specialist"]);
    enquiryConversion.convert.mockResolvedValueOnce({
      ok: false,
      error: "artwork_choice_required",
    });
    const res = await app.request("http://test/enquiries/E-1042/convert", post(OWN_WORK));
    expect(res.status).toBe(422);
  });

  it("rejects a work reference that is not one", async () => {
    const { app, enquiryConversion } = createApp(["specialist"]);
    const res = await app.request(
      "http://test/enquiries/E-1042/convert",
      post({ workReference: "hello", ...OWN_WORK }),
    );
    expect(res.status).toBe(400);
    expect(enquiryConversion.convert).not.toHaveBeenCalled();
  });
});

describe("POST /enquiries/:id/handled", () => {
  it("marks handled as the signed-in person", async () => {
    const { app, marketingEnquiries } = createApp(["client_services"]);
    const res = await app.request(`http://test/enquiries/${ID}/handled`, { method: "POST" });
    expect(res.status).toBe(200);
    expect(marketingEnquiries.markHandled).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "staff-1" }),
      ID,
      "staff-1",
    );
  });

  it("answers 409 when it was already handled and 404 when it is gone", async () => {
    const { app, marketingEnquiries } = createApp(["administrator"]);
    marketingEnquiries.markHandled.mockResolvedValueOnce({ ok: false, error: "already_handled" });
    expect(
      (await app.request(`http://test/enquiries/${ID}/handled`, { method: "POST" })).status,
    ).toBe(409);
    marketingEnquiries.markHandled.mockResolvedValueOnce({ ok: false, error: "enquiry_not_found" });
    expect(
      (await app.request(`http://test/enquiries/${ID}/handled`, { method: "POST" })).status,
    ).toBe(404);
  });
});

describe("enquiry routing", () => {
  const rules = { rules: [{ departmentSlug: "paintings", assignedToUserId: "sofia" }] };
  const put = (body: unknown) => ({
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  it("is readable by everyone who works enquiries", async () => {
    for (const role of [
      "client_services",
      "specialist",
      "sales_manager",
      "administrator",
    ] as const) {
      const { app } = createApp([role]);
      expect((await app.request("http://test/enquiry-routing")).status).toBe(200);
    }
  });

  it("is changed by administrators and sales managers, as the signed-in person", async () => {
    for (const role of ["administrator", "sales_manager"] as const) {
      const { app, enquiryRouting } = createApp([role]);
      expect((await app.request("http://test/enquiry-routing", put(rules))).status).toBe(200);
      expect(enquiryRouting.replace).toHaveBeenCalledWith("staff-1", rules.rules);
    }
  });

  it.each([["client_services"], ["specialist"]] as const)(
    "cannot be changed by %s",
    async (role) => {
      const { app, enquiryRouting } = createApp([role]);
      expect((await app.request("http://test/enquiry-routing", put(rules))).status).toBe(403);
      expect(enquiryRouting.replace).not.toHaveBeenCalled();
    },
  );

  it("refuses a table that names a department twice, and a specialist who is not staff", async () => {
    const { app, enquiryRouting } = createApp(["administrator"]);
    const twice = { rules: [...rules.rules, ...rules.rules] };
    expect((await app.request("http://test/enquiry-routing", put(twice))).status).toBe(400);
    enquiryRouting.replace.mockResolvedValue({ ok: false, error: "assignee_invalid", userId: "x" });
    expect((await app.request("http://test/enquiry-routing", put(rules))).status).toBe(422);
  });
});

describe("GET /enquiry-assignees", () => {
  it("names the staff an enquiry may be given to, for everyone who opens the desk", async () => {
    for (const role of [
      "administrator",
      "sales_manager",
      "specialist",
      "client_services",
    ] as const) {
      const { app } = createApp([role]);
      const res = await app.request("http://test/enquiry-assignees");
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        data: { assignees: [{ id: "u1", name: "Sofia Okafor" }] },
      });
    }
  });
});

describe("who may open the Enquiries routes", () => {
  it.each([
    ["finance"],
    ["read_only"],
    ["cataloguer"],
    ["fulfilment"],
    ["compliance"],
    ["saleroom_clerk"],
  ] as const)("refuses %s everywhere", async (role) => {
    const { app, marketingEnquiries, enquiryRouting } = createApp([role]);
    for (const [path, init] of [
      ["/enquiries", undefined],
      [`/enquiries/${ID}`, undefined],
      ["/enquiries/E-1042", json({ version: 1, note: "x" })],
      [`/enquiries/${ID}/handled`, { method: "POST" }],
      ["/enquiry-routing", undefined],
      ["/enquiry-assignees", undefined],
    ] as const) {
      expect((await app.request(`http://test${path}`, init)).status).toBe(403);
    }
    expect(marketingEnquiries.list).not.toHaveBeenCalled();
    expect(marketingEnquiries.update).not.toHaveBeenCalled();
    expect(marketingEnquiries.markHandled).not.toHaveBeenCalled();
    expect(enquiryRouting.rules).not.toHaveBeenCalled();
    expect(enquiryRouting.assignees).not.toHaveBeenCalled();
  });
});

describe("POST /enquiries/:id/replies", () => {
  const MESSAGE_ID = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a1";
  const body = { messageId: MESSAGE_ID, lastSeenMessageId: null, body: "Thank you." };

  function replyApp(
    staffRoles: StaffRoles | undefined,
    send: ReturnType<typeof vi.fn> | null = vi.fn(),
  ) {
    const app = new Hono<{
      Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
    }>();
    app.use("*", async (c, next) => {
      c.set("userId", "staff-1");
      c.set("userRole", "staff");
      c.set("userStaffRoles", staffRoles);
      await next();
    });
    attachAdminMarketingEnquiryRoutes(
      app as never,
      { admin: { enquiryReplies: send ? { send } : null } } as never,
    );
    return app;
  }
  const post = (app: ReturnType<typeof replyApp>, payload: unknown = body, id = ID) =>
    app.request(`http://test/enquiries/${id}/replies`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  const ok = { ok: true, messageId: MESSAGE_ID, outboxId: "o1", status: "waiting_on_client" };

  it("is not found while the flag is off, for everyone", async () => {
    const res = await post(replyApp(["administrator"], null));
    expect(res.status).toBe(404);
  });

  it("queues the reply and answers 201 with ids and the status, no address or text", async () => {
    const send = vi.fn().mockResolvedValue({ ...ok, replayed: false });
    const res = await post(replyApp(["client_services"], send));
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      data: { messageId: MESSAGE_ID, outboxId: "o1", status: "waiting_on_client", replayed: false },
    });
  });

  it("answers 200 when the send had already been made", async () => {
    const send = vi.fn().mockResolvedValue({ ...ok, replayed: true });
    expect((await post(replyApp(["client_services"], send))).status).toBe(200);
  });

  it("tells the service who is sending from the session: viewer, user id and team", async () => {
    const send = vi.fn().mockResolvedValue({ ...ok, replayed: false });
    await post(replyApp(["specialist"], send));
    expect(send).toHaveBeenCalledWith(
      {
        userId: "staff-1",
        readsGeneral: false,
        readsPrivateSale: true,
        canAssign: true,
        canReply: true,
        signatureTeam: "Specialist",
      },
      { userId: "staff-1", signatureTeam: "Specialist" },
      ID,
      body,
    );
  });

  it("signs a client services reply as client services", async () => {
    const send = vi.fn().mockResolvedValue({ ...ok, replayed: false });
    await post(replyApp(["client_services"], send));
    expect(send.mock.calls[0]?.[1]).toEqual({
      userId: "staff-1",
      signatureTeam: "Client services",
    });
  });

  it("refuses a role without the reply capability before the service is reached", async () => {
    for (const roles of [["read_only"], ["finance"], ["cataloguer"], undefined] as const) {
      const send = vi.fn();
      const res = await post(replyApp(roles as never, send));
      expect(res.status).toBe(403);
      expect(send).not.toHaveBeenCalled();
    }
  });

  it("refuses a recipient, header or any other field the request has no place for", async () => {
    for (const extra of [{ to: "x@example.com" }, { cc: "y@example.com" }, { subject: "Hi" }]) {
      const send = vi.fn();
      const res = await post(replyApp(["client_services"], send), { ...body, ...extra });
      expect(res.status).toBe(400);
      expect(send).not.toHaveBeenCalled();
    }
  });

  it("refuses an empty or over-long reply and a malformed id", async () => {
    const send = vi.fn();
    const app = replyApp(["client_services"], send);
    expect((await post(app, { ...body, body: "  " })).status).toBe(400);
    expect((await post(app, { ...body, body: "a".repeat(5001) })).status).toBe(400);
    expect((await post(app, body, "not-a-uuid")).status).toBe(400);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    ["enquiry_not_found", 404],
    ["reply_forbidden", 403],
    ["enquiry_closed", 409],
    ["enquiry_erased", 409],
    ["thread_changed", 409],
    ["message_id_in_use", 409],
    ["rate_limited", 429],
    ["rate_limit_unavailable", 503],
    ["reply_address_unavailable", 503],
  ] as const)("maps %s to %i", async (error, status) => {
    const send = vi.fn().mockResolvedValue({ ok: false, error });
    const res = await post(replyApp(["client_services"], send));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
  });

  it("tells the page which message is now newest, and how long to wait", async () => {
    const changed = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "thread_changed", newestMessageId: "m9" });
    const res = await post(replyApp(["client_services"], changed));
    expect(await res.json()).toEqual({ error: "thread_changed", newestMessageId: "m9" });

    const limited = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "rate_limited", retryAfterSec: 120 });
    const wait = await post(replyApp(["client_services"], limited));
    expect(wait.status).toBe(429);
    expect(wait.headers.get("retry-after")).toBe("120");
  });
});

describe("POST /enquiries/:id/replies/:messageId/retry", () => {
  const MESSAGE_ID = "5b1d3c1e-7b4d-4e0a-9d1f-0000000000a1";
  const ok = {
    ok: true,
    messageId: MESSAGE_ID,
    outboxId: "o1",
    status: "waiting_on_client",
    replayed: false,
  };

  function retryApp(staffRoles: StaffRoles | undefined, retry: ReturnType<typeof vi.fn> | null) {
    const app = new Hono<{
      Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
    }>();
    app.use("*", async (c, next) => {
      c.set("userId", "staff-1");
      c.set("userRole", "staff");
      c.set("userStaffRoles", staffRoles);
      await next();
    });
    attachAdminMarketingEnquiryRoutes(
      app as never,
      { admin: { enquiryReplies: retry ? { retry } : null } } as never,
    );
    return app;
  }
  const post = (
    app: ReturnType<typeof retryApp>,
    id = ID,
    messageId = MESSAGE_ID,
    init: RequestInit = {},
  ) =>
    app.request(`http://test/enquiries/${id}/replies/${messageId}/retry`, {
      method: "POST",
      ...init,
    });

  it("is not found while the flag is off, for everyone", async () => {
    expect((await post(retryApp(["administrator"], null))).status).toBe(404);
  });

  it("answers 200 with ids and the status, no address or text", async () => {
    const retry = vi.fn().mockResolvedValue(ok);
    const res = await post(retryApp(["client_services"], retry));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({
      data: { messageId: MESSAGE_ID, outboxId: "o1", status: "waiting_on_client", replayed: false },
    });
  });

  it("answers a repeated retry with the same 200 and replayed true", async () => {
    const retry = vi.fn().mockResolvedValue({ ...ok, replayed: true });
    const res = await post(retryApp(["client_services"], retry));
    expect(res.status).toBe(200);
    expect(((await res.json()) as { data: { replayed: boolean } }).data.replayed).toBe(true);
  });

  it("tells the service who is asking from the session, and passes only the two ids", async () => {
    const retry = vi.fn().mockResolvedValue(ok);
    await post(retryApp(["specialist"], retry), ID, MESSAGE_ID, {
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: "x@example.com", body: "Other words" }),
    });
    expect(retry).toHaveBeenCalledWith(
      {
        userId: "staff-1",
        readsGeneral: false,
        readsPrivateSale: true,
        canAssign: true,
        canReply: true,
        signatureTeam: "Specialist",
      },
      { userId: "staff-1" },
      ID,
      MESSAGE_ID,
    );
  });

  it("refuses a role without the reply capability before the service is reached", async () => {
    for (const roles of [["read_only"], ["finance"], ["cataloguer"], undefined] as const) {
      const retry = vi.fn();
      const res = await post(retryApp(roles as never, retry));
      expect(res.status).toBe(403);
      expect(retry).not.toHaveBeenCalled();
    }
  });

  it("refuses an id that is not a uuid", async () => {
    const retry = vi.fn();
    const app = retryApp(["client_services"], retry);
    expect((await post(app, "not-a-uuid")).status).toBe(400);
    expect((await post(app, ID, "not-a-uuid")).status).toBe(400);
    expect(retry).not.toHaveBeenCalled();
  });

  it.each([
    ["enquiry_not_found", 404],
    ["reply_forbidden", 403],
    ["enquiry_closed", 409],
    ["enquiry_erased", 409],
    ["reply_not_found", 404],
    ["reply_not_retryable", 409],
    ["rate_limited", 429],
    ["rate_limit_unavailable", 503],
    ["reply_address_unavailable", 503],
  ] as const)("maps %s to %i", async (error, status) => {
    const retry = vi.fn().mockResolvedValue({ ok: false, error });
    const res = await post(retryApp(["client_services"], retry));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
  });

  it("tells the page how long to wait when limited", async () => {
    const retry = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "rate_limited", retryAfterSec: 90 });
    const res = await post(retryApp(["client_services"], retry));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("90");
  });
});

describe("GET and PUT /enquiries/:id/reply-draft", () => {
  const view = {
    draft: { body: "Hello Alex,", savedAt: "2026-12-12T11:00:00.000Z" },
    others: [{ userId: "staff-2", name: "Sam", savedAt: "2026-12-12T10:58:00.000Z" }],
  };

  function draftApp(
    staffRoles: StaffRoles | undefined,
    drafts: { read?: ReturnType<typeof vi.fn>; save?: ReturnType<typeof vi.fn> } | null,
  ) {
    const app = new Hono<{
      Variables: { userId?: string; userRole?: string; userStaffRoles?: StaffRoles | undefined };
    }>();
    app.use("*", async (c, next) => {
      c.set("userId", "staff-1");
      c.set("userRole", "staff");
      c.set("userStaffRoles", staffRoles);
      await next();
    });
    attachAdminMarketingEnquiryRoutes(
      app as never,
      { admin: { enquiryReplyDrafts: drafts } } as never,
    );
    return app;
  }
  const get = (app: ReturnType<typeof draftApp>, id = ID) =>
    app.request(`http://test/enquiries/${id}/reply-draft`);
  const put = (app: ReturnType<typeof draftApp>, payload: unknown, id = ID) =>
    app.request(`http://test/enquiries/${id}/reply-draft`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

  it("is not found while staff replies are off, for everyone", async () => {
    const app = draftApp(["administrator"], null);
    expect((await get(app)).status).toBe(404);
    expect((await put(app, { body: "x" })).status).toBe(404);
  });

  it("reads the person's own draft and who else is writing, uncached", async () => {
    const read = vi.fn().mockResolvedValue({ ok: true, view });
    const res = await get(draftApp(["client_services"], { read }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ data: view });
    expect(read).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "staff-1", canReply: true }),
      ID,
    );
  });

  it("saves the text as typed, keeping the spaces at its end", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, view });
    const res = await put(draftApp(["client_services"], { save }), { body: "Hello Alex, " });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: view });
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "staff-1" }),
      ID,
      "Hello Alex, ",
    );
  });

  it("takes an empty text, and refuses an over-long one, other fields and a malformed id", async () => {
    const save = vi.fn().mockResolvedValue({ ok: true, view: { draft: null, others: [] } });
    const app = draftApp(["client_services"], { save });
    expect((await put(app, { body: "" })).status).toBe(200);
    expect((await put(app, { body: "a".repeat(5001) })).status).toBe(400);
    expect((await put(app, { body: "a", to: "x@example.com" })).status).toBe(400);
    expect((await put(app, { body: "a\u0000" })).status).toBe(400);
    expect((await put(app, { body: "a" }, "not-a-uuid")).status).toBe(400);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["enquiry_not_found", 404],
    ["reply_forbidden", 403],
    ["enquiry_closed", 409],
    ["enquiry_erased", 409],
  ] as const)("maps %s to %i", async (error, status) => {
    const save = vi.fn().mockResolvedValue({ ok: false, error });
    const res = await put(draftApp(["client_services"], { save }), { body: "x" });
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error });
  });

  it("refuses a role without the reply capability before the service is reached", async () => {
    for (const roles of [["read_only"], ["finance"], ["cataloguer"], undefined] as const) {
      const read = vi.fn();
      const save = vi.fn();
      const app = draftApp(roles as never, { read, save });
      expect((await get(app)).status).toBe(403);
      expect((await put(app, { body: "x" })).status).toBe(403);
      expect(read).not.toHaveBeenCalled();
      expect(save).not.toHaveBeenCalled();
    }
  });
});
