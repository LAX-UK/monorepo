/** Detect Postgres unique violation on sale paddle assignment. */
export function isPaddleUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String((error as { code?: string }).code) : "";
  if (code !== "23505") return false;
  const msg = "message" in error ? String((error as { message?: string }).message) : "";
  return msg.includes("sale_registration_sale_paddle") || msg.includes("paddle");
}
