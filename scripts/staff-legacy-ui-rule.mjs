/**
 * Which files must build on `@auction/staff-ui` instead of the public-site `@auction/ui` controls.
 *
 * - Bid admin: every file under app/admin and components/admin, for `@auction/ui/components/*`.
 * - LAX Admin: every source file, for any `@auction/ui` import (the package root and its
 *   subpaths). Tests are exempt, since they stub the primitives the kit is built on.
 */
const BID_ADMIN_DIRS = ["app/admin", "components/admin"];

const RULES = {
  web: {
    pattern: /["']@auction\/ui\/components\/[^"']+["']/,
    applies: (rel) => BID_ADMIN_DIRS.some((dir) => rel.startsWith(`${dir}/`)),
    message: "imports @auction/ui/components — build admin screens with @auction/staff-ui",
  },
  "shop-admin": {
    pattern: /["']@auction\/ui(?:\/[^"']*)?["']/,
    applies: (rel) => !/\.test\.tsx?$/.test(rel) && !rel.startsWith("test/"),
    message: "imports @auction/ui — build LAX Admin screens with @auction/staff-ui",
  },
};

/**
 * The violation message for one source file, or null when it is allowed.
 * @param {"web" | "shop-admin"} app
 * @param {string} rel path relative to the app's src directory
 * @param {string} text file contents
 */
export function legacyUiViolation(app, rel, text) {
  const rule = RULES[app];
  if (!rule?.applies(rel) || !rule.pattern.test(text)) return null;
  return rule.message;
}

/**
 * The public-site `@auction/ui/lax` controls in Bid admin. Admin screens use the same controls
 * through `@auction/staff-ui` (`Notice`, `StaffButton` and the rest), so a direct import is a
 * screen that skipped the kit. It is a ratchet: files that import it today are listed in
 * `staff-legacy-ui-allowlist.json`; a new file may not, and an entry goes as soon as its file
 * stops importing it. Tests are exempt.
 */
const LAX_IMPORT = /["']@auction\/ui\/lax(?:\/[^"']*)?["']/;

/** Whether the file is Bid admin source that the lax-import ratchet covers. */
export function isRatchetedAdminFile(rel) {
  return (
    BID_ADMIN_DIRS.some((dir) => rel.startsWith(`${dir}/`)) &&
    !/\.test\.tsx?$/.test(rel) &&
    /\.tsx?$/.test(rel)
  );
}

/**
 * Violations of the lax-import ratchet, as messages.
 * @param {ReadonlyArray<{ rel: string, text: string }>} files Bid admin files, rel to src
 * @param {readonly string[]} allowed files allowed to import it today
 */
export function laxImportViolations(files, allowed) {
  const allowedSet = new Set(allowed);
  const importing = new Set(
    files.filter((f) => isRatchetedAdminFile(f.rel) && LAX_IMPORT.test(f.text)).map((f) => f.rel),
  );
  const messages = [];
  for (const rel of [...importing].sort()) {
    if (!allowedSet.has(rel)) {
      messages.push(
        `${rel}: imports @auction/ui/lax — use the same control from @auction/staff-ui (new files may not)`,
      );
    }
  }
  for (const rel of [...allowedSet].sort()) {
    if (!importing.has(rel)) {
      messages.push(
        `staff-legacy-ui-allowlist.json: "${rel}" no longer imports @auction/ui/lax — remove the entry`,
      );
    }
  }
  return messages;
}
