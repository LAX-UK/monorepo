/** Longest first name shown beside the avatar before it is cut. */
export const ACCOUNT_ENTRY_NAME_MAX = 12;

/** Cuts a name to `max` characters, ending in an ellipsis when it was cut. */
export function cutAccountEntryName(name: string, max?: number): string {
  // `??` rather than a default parameter: the transpiled default is a longer `arguments` check in
  // every page that ships the account entry.
  const limit = max ?? ACCOUNT_ENTRY_NAME_MAX;
  const chars = [...name];
  return chars.length <= limit ? name : `${chars.slice(0, limit).join("")}…`;
}
