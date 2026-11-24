import type {
  AdminCodeRegistry,
  AdminCodeRegistryArtist,
  AdminCodeRegistryCollection,
  AdminCodeRegistryMaker,
} from "@auction/shop-contracts";

/** The three registries, as From Zoho › Codes shows them, one at a time. */
export const CODE_REGISTRY_KINDS = ["artists", "collections", "makers"] as const;
export type CodeRegistryKind = (typeof CODE_REGISTRY_KINDS)[number];

export const CODE_REGISTRY_KIND_LABEL: Record<CodeRegistryKind, string> = {
  artists: "Artists",
  collections: "Collections",
  makers: "Makers",
};

export const CODE_REGISTRY_ADD_LABEL: Record<CodeRegistryKind, string> = {
  artists: "Add artist code",
  collections: "Add collection code",
  makers: "Add maker code",
};

export const CODE_REGISTRY_DESCRIPTION =
  "The codes LAX builds stock codes from. An Administrator adds a code; it is never renamed or reused, because stock codes are issued under it. Zoho offers these codes in its picklists.";

/** What each registry's empty state says, for those who may add and those who may not. */
export const CODE_REGISTRY_EMPTY: Record<
  CodeRegistryKind,
  { title: string; canAdd: string; cannotAdd: string }
> = {
  artists: {
    title: "No artist codes yet",
    canAdd:
      "Give each artist from Zoho a code of 2 to 3 capital letters, such as MP. Their stock codes start with it.",
    cannotAdd: "An Administrator gives each artist a code. They appear here.",
  },
  collections: {
    title: "No collection codes yet",
    canAdd:
      "Add an artist's collections, each a code of 2 to 4 capitals or digits, such as GAC. Zoho offers them in Collection_Code.",
    cannotAdd: "An Administrator adds each artist's collections. They appear here.",
  },
  makers: {
    title: "No maker codes yet",
    canAdd:
      "Add the brands and houses of watches, jewellery and objects, each a code of 2 to 4 capitals or digits. Items with no maker use GEN.",
    cannotAdd: "An Administrator adds maker codes. They appear here.",
  },
};

export type CodeRegistryRow =
  | ({ kind: "artists"; id: string } & AdminCodeRegistryArtist)
  | ({ kind: "collections"; id: string } & AdminCodeRegistryCollection)
  | ({ kind: "makers"; id: string } & AdminCodeRegistryMaker);

/** One registry's rows, keyed so a collection code shared by two artists stays two rows. */
export function codeRegistryRows(
  registry: AdminCodeRegistry,
  kind: CodeRegistryKind,
): CodeRegistryRow[] {
  switch (kind) {
    case "artists":
      return registry.artists.map((row) => ({ kind, id: row.code, ...row }));
    case "collections":
      return registry.collections.map((row) => ({
        kind,
        id: `${row.artistCode}-${row.code}`,
        ...row,
      }));
    case "makers":
      return registry.makers.map((row) => ({ kind, id: row.code, ...row }));
  }
}

/**
 * The rows a search keeps: any whose code or name contains what was typed, ignoring case (for a
 * collection, its artist's name and code too; for an artist, the Zoho artist ID).
 */
export function searchCodeRegistryRows(
  rows: readonly CodeRegistryRow[],
  query: string,
): CodeRegistryRow[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [...rows];
  return rows.filter((row) => {
    const words = [row.code, row.name];
    if (row.kind === "collections") words.push(row.artistName, row.artistCode);
    if (row.kind === "artists") words.push(row.zohoArtistId);
    return words.some((word) => word.toLowerCase().includes(needle));
  });
}

export type CodeFormField = "zohoArtistId" | "artistCode" | "code" | "name";

export const CODE_FIELD_LABEL: Record<CodeFormField, string> = {
  zohoArtistId: "Artist",
  artistCode: "Artist",
  code: "Code",
  name: "Name",
};

/** Which fields each dialog asks for, in order. */
export const CODE_FORM_FIELDS: Record<CodeRegistryKind, readonly CodeFormField[]> = {
  artists: ["zohoArtistId", "code"],
  collections: ["artistCode", "code", "name"],
  makers: ["code", "name"],
};

export type CodeFormValues = Record<CodeFormField, string>;

export const EMPTY_CODE_FORM: CodeFormValues = {
  zohoArtistId: "",
  artistCode: "",
  code: "",
  name: "",
};

/** The shape each registry's code takes, as the shared rules check it. */
export const CODE_HINT: Record<CodeRegistryKind, string> = {
  artists: "2 to 3 capital letters, for example MP. It cannot be changed later.",
  collections: "2 to 4 capitals or digits, for example GAC. It cannot be changed later.",
  makers:
    "2 to 4 capitals or digits, for example ROL. GEN is kept for items with no maker. It cannot be changed later.",
};

/**
 * What is missing, checked on submit (FRM rules): each empty field the dialog asks for. The shape
 * of a code is checked by shop-api with the shared rules, so the message is the same everywhere.
 */
export function missingCodeFields(
  kind: CodeRegistryKind,
  values: CodeFormValues,
): Partial<Record<CodeFormField, string>> {
  const missing: Partial<Record<CodeFormField, string>> = {};
  const say: Record<CodeFormField, string> = {
    zohoArtistId: "Choose the artist.",
    artistCode: "Choose the artist.",
    code: "Enter the code.",
    name: "Enter the name.",
  };
  for (const field of CODE_FORM_FIELDS[kind]) {
    if (!values[field].trim()) missing[field] = say[field];
  }
  return missing;
}

/** Codes are capitals; what is typed is shown as it will be saved. */
export const normaliseCodeInput = (value: string) => value.toUpperCase().replace(/\s+/g, "");
