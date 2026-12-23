/**
 * The first word of a person's name, for greeting them ("Good afternoon, Alex"), or null when
 * there is no name to greet. Shared by every staff dashboard so each greets the same way.
 */
export function staffFirstName(name: string | null | undefined): string | null {
  return name?.trim().split(/\s+/)[0] || null;
}
