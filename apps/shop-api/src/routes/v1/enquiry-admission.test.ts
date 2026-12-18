import type { FastifyReply, FastifyRequest } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { createEnquiryRateLimiter } from "../../application/enquiry-rate-limit.js";
import { createInMemoryFixedWindowCounter } from "../../infrastructure/in-memory-fixed-window-counter.js";
import { admitContactlessEnquiry, admitEnquiry } from "./enquiry-admission.js";

const reply = { header: vi.fn() } as unknown as FastifyReply;

function request(shopAuth: unknown): FastifyRequest {
  return {
    shopAuth,
    ip: "203.0.113.9",
    headers: {},
    log: { info: vi.fn(), warn: vi.fn() },
  } as unknown as FastifyRequest;
}

const SIGNED_IN = { kind: "user", subject: "subject-1", scopes: ["shop.write"] };
const limiter = () => createEnquiryRateLimiter(createInMemoryFixedWindowCounter());

describe("admitEnquiry", () => {
  it("never takes a signed-in sender's email from the body", async () => {
    const identityOf = vi.fn(async () => ({ name: "Account Holder", email: "Holder@Example.com" }));
    const admission = await admitEnquiry(
      request(SIGNED_IN),
      reply,
      limiter(),
      { name: "Someone Else", email: "forged@example.com" },
      { identityOf },
    );
    expect(admission).toEqual({
      kind: "admitted",
      sender: {
        kind: "account",
        identitySubjectId: "subject-1",
        contactName: "Account Holder",
        contactEmail: "holder@example.com",
      },
    });
  });

  it("refuses a signed-in sender the directory cannot confirm", async () => {
    await expect(
      admitEnquiry(
        request(SIGNED_IN),
        reply,
        limiter(),
        { name: "Ada", email: "forged@example.com" },
        { identityOf: async () => null },
      ),
    ).rejects.toMatchObject({ statusCode: 403, code: "shop.account_not_confirmed" });
  });
});

describe("admitContactlessEnquiry", () => {
  it("admits the signed-in account by subject, keeping no contact details", async () => {
    const admission = await admitContactlessEnquiry(request(SIGNED_IN), reply, limiter());
    expect(admission).toEqual({
      kind: "admitted",
      sender: {
        kind: "account",
        identitySubjectId: "subject-1",
        contactName: null,
        contactEmail: null,
      },
    });
  });

  it("refuses a request that is not signed in", async () => {
    await expect(
      admitContactlessEnquiry(request({ kind: "bff", scopes: ["shop.write"] }), reply, limiter()),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
