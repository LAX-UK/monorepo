import {
  type ArtistCodeEntry,
  type CodeRegistry,
  type CollectionCodeEntry,
  EMPTY_CODE_REGISTRY,
  type MakerCodeEntry,
  type RegistryRefusal,
  checkNewArtistCode,
  checkNewCollectionCode,
  checkNewMakerCode,
} from "@auction/artwork-register-contracts";
import {
  type AdminCodeRegistry,
  type AdminCodeRegistryWriteResult,
  SHOP_API_ERROR_CODES,
} from "@auction/shop-contracts";
import type { ShopStaffCapability } from "@auction/shop-domain";
import { FieldValidationError } from "../../errors/field-validation-error.js";
import { ShopApiError } from "../../errors/shop-api-error.js";
import { withAdminIdempotency } from "../admin/with-admin-idempotency.js";
import type {
  CodeRegistryReads,
  CodeRegistryWritesFor,
  DatedCodeRegistry,
} from "../ports/code-registry.ports.js";
import type { ShopUnitOfWorkFactory } from "../ports/shop-unit-of-work.js";

const MANAGE: ShopStaffCapability = "artwork_code_registry.manage";
/** A collection or maker name: what staff call it, kept short enough for a picklist label. */
export const REGISTRY_NAME_MAX = 80;

type Actor = { actorSubjectId: string; idempotencyKey: string };

export type CodeRegistryServiceDeps = {
  uow: ShopUnitOfWorkFactory;
  reads: CodeRegistryReads;
  writesFor: CodeRegistryWritesFor;
  clock?: () => Date;
};

const iso = (date: Date) => date.toISOString();

/** Codes are typed in capitals; a lower-case entry is read as meant. */
const normaliseCode = (code: string) => code.trim().toUpperCase();

function presentRegistry(
  registry: DatedCodeRegistry,
  uncoded: readonly { zohoArtistId: string; name: string }[],
): AdminCodeRegistry {
  const artistName = new Map(registry.artists.map((a) => [a.code, a.name]));
  return {
    artists: registry.artists.map((a) => ({
      code: a.code,
      name: a.name,
      zohoArtistId: a.zohoArtistId,
      addedAt: iso(a.addedAt),
    })),
    collections: registry.collections.map((c) => ({
      artistCode: c.artistCode,
      artistName: artistName.get(c.artistCode) ?? c.artistCode,
      code: c.code,
      name: c.name,
      addedAt: iso(c.addedAt),
    })),
    makers: registry.makers.map((m) => ({ code: m.code, name: m.name, addedAt: iso(m.addedAt) })),
    uncodedArtists: [...uncoded],
  };
}

/** A refusal from the shared rules, in the words the dialog shows beside the field. */
function refuse(field: string, refusal: RegistryRefusal): never {
  if (refusal.reason === "code_taken" || refusal.reason === "artist_already_coded") {
    throw new ShopApiError(SHOP_API_ERROR_CODES.CONFLICT, refusal.message, 409);
  }
  const target = refusal.reason === "unknown_artist" ? "artistCode" : field;
  throw new FieldValidationError([{ field: target, message: refusal.message }]);
}

function parseName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) throw new FieldValidationError([{ field: "name", message: "Give it a name." }]);
  if ([...name].length > REGISTRY_NAME_MAX) {
    throw new FieldValidationError([
      { field: "name", message: `Keep the name to ${REGISTRY_NAME_MAX} characters or fewer.` },
    ]);
  }
  return name;
}

type Addition =
  | { kind: "artist"; entry: ArtistCodeEntry }
  | { kind: "collection"; entry: CollectionCodeEntry }
  | { kind: "maker"; entry: MakerCodeEntry };

const ADDED_KEY = { artist: "artists", collection: "collections", maker: "makers" } as const;

/**
 * LAX's code registries in LAX Admin (design zoho-catalogue-master 10.2). Anyone who can open From
 * Zoho reads them; an Administrator adds an entry, with a recent sign-in. Entries are append-only:
 * there is no rename, move or remove, because stock codes are, or may be, issued under them. Each
 * add runs in one unit of work with its idempotency record and its audit row; the shared rules
 * (`checkNew…`) are checked against the registry as read in that transaction, and the table's
 * unique keys stop two people adding the same code at once.
 */
export function createCodeRegistryService(deps: CodeRegistryServiceDeps) {
  const now = deps.clock ?? (() => new Date());

  async function read(): Promise<AdminCodeRegistry> {
    const [registry, uncoded] = await Promise.all([
      deps.reads.registry(),
      deps.reads.uncodedArtists(),
    ]);
    return presentRegistry(registry, uncoded);
  }

  async function add(
    command: Actor,
    commandType: string,
    build: (registry: CodeRegistry, writes: ReturnType<CodeRegistryWritesFor>) => Promise<Addition>,
    payload: Record<string, unknown>,
  ): Promise<AdminCodeRegistryWriteResult> {
    await deps.uow.run((tx) =>
      withAdminIdempotency({
        tx,
        commandType,
        idempotencyKey: command.idempotencyKey,
        actorSubjectId: command.actorSubjectId,
        requestPayload: payload,
        run: async () => {
          const writes = deps.writesFor(tx);
          const addition = await build(await writes.read(), writes);
          const entries: CodeRegistry = {
            ...EMPTY_CODE_REGISTRY,
            [ADDED_KEY[addition.kind]]: [addition.entry],
          };
          const added = await writes.add(entries, `staff:${command.actorSubjectId}`, now());
          if (added[ADDED_KEY[addition.kind]] !== 1) {
            // Someone added the same code (or coded the same artist) a moment ago.
            throw new ShopApiError(
              SHOP_API_ERROR_CODES.CONFLICT,
              "Someone has just added this code. Reload to see it.",
              409,
            );
          }
          await tx.audit.append({
            actorSubjectId: command.actorSubjectId,
            capability: MANAGE,
            action: commandType,
            targetType: "artwork_code_registry",
            targetId:
              addition.kind === "collection"
                ? `${addition.entry.artistCode}-${addition.entry.code}`
                : addition.entry.code,
            afterJson: { kind: addition.kind, ...addition.entry },
          });
          return { added: addition.kind };
        },
      }),
    );
    return { registry: await read() };
  }

  return {
    read,

    async addArtist(command: Actor & { zohoArtistId: string; code: string }) {
      const code = normaliseCode(command.code);
      const zohoArtistId = command.zohoArtistId.trim();
      return add(
        command,
        "artwork_code_registry.add_artist",
        async (registry, writes) => {
          const name = await writes.registerArtistName(zohoArtistId);
          if (!name) {
            throw new FieldValidationError([
              {
                field: "zohoArtistId",
                message: "Choose an artist whose work has come in from Zoho.",
              },
            ]);
          }
          const entry = { code, zohoArtistId, name };
          const refusal = checkNewArtistCode(registry, entry);
          if (refusal) refuse("code", refusal);
          return { kind: "artist", entry };
        },
        { zohoArtistId, code },
      );
    },

    async addCollection(command: Actor & { artistCode: string; code: string; name: string }) {
      const entry = {
        artistCode: normaliseCode(command.artistCode),
        code: normaliseCode(command.code),
        name: parseName(command.name),
      };
      return add(
        command,
        "artwork_code_registry.add_collection",
        async (registry) => {
          const refusal = checkNewCollectionCode(registry, entry);
          if (refusal) refuse("code", refusal);
          return { kind: "collection", entry };
        },
        entry,
      );
    },

    async addMaker(command: Actor & { code: string; name: string }) {
      const entry = { code: normaliseCode(command.code), name: parseName(command.name) };
      return add(
        command,
        "artwork_code_registry.add_maker",
        async (registry) => {
          const refusal = checkNewMakerCode(registry, entry);
          if (refusal) refuse("code", refusal);
          return { kind: "maker", entry };
        },
        entry,
      );
    },
  };
}

export type CodeRegistryService = ReturnType<typeof createCodeRegistryService>;
