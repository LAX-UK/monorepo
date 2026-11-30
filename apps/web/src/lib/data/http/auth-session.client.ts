import type { SessionUser } from "@/lib/data/contracts";

/** What the session read said: a person, a real signed-out answer, or nothing reliable (5xx, 429). */
export type BffSessionAnswer =
  | { kind: "user"; user: SessionUser }
  | { kind: "signed-out" }
  | { kind: "unknown" };

export async function fetchBffSessionAnswer(): Promise<BffSessionAnswer> {
  const response = await fetch("/api/bff/users/me", {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (response.status === 401) return { kind: "signed-out" };
  if (!response.ok) return { kind: "unknown" };
  const body = (await response.json()) as { data?: SessionUser };
  return body.data ? { kind: "user", user: body.data } : { kind: "signed-out" };
}

export async function fetchCurrentBffSession(): Promise<SessionUser | null> {
  const answer = await fetchBffSessionAnswer();
  return answer.kind === "user" ? answer.user : null;
}

export async function requestBffLogout(): Promise<{ ok: boolean; redirectTo?: string }> {
  const response = await fetch("/api/auth/logout", { method: "POST" });
  if (!response.ok) return { ok: false };
  return { ok: true, ...((await response.json()) as { redirectTo?: string }) };
}
