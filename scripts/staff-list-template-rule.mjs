/**
 * What counts as a kit list screen for the staff list template check. The kit's finance subpath
 * (`@auction/staff-ui/finance`) holds list screens built on `ListPage` (`AccountingQueueList`),
 * but also types, copy and view-model helpers, which build nothing. Only a value import of a
 * component named `…List` counts; any other import from the subpath does not.
 */

const KIT_SUBPATH_IMPORT =
  /import\s*(type\s+)?\{([^}]*)\}\s*from\s*["']@auction\/staff-ui\/finance["']/g;
const KIT_LIST_SCREEN_NAME = /^[A-Z]\w*List$/;

/** True when `text` imports a list screen of the kit: a value import of a `…List` component. */
export function importsKitListScreen(text) {
  for (const match of text.matchAll(KIT_SUBPATH_IMPORT)) {
    if (match[1]) continue; // `import type { … }` brings in no screen
    for (const part of match[2].split(",")) {
      const name = part.trim();
      if (!name || /^type\s/.test(name)) continue;
      const imported = name.split(/\s+as\s+/)[0]?.trim() ?? "";
      if (KIT_LIST_SCREEN_NAME.test(imported)) return true;
    }
  }
  return false;
}
