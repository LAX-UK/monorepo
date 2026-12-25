import "./contract-formats.js";
import { type Static, Type } from "@sinclair/typebox";

/**
 * LAX's code registries in LAX Admin (design zoho-catalogue-master 10.2): the artist codes, each
 * artist's collection codes and the maker codes that LAX's stock codes are built from. Append
 * only: an Administrator adds an entry; nothing is renamed, moved or removed, because numbers have
 * been, or may be, issued under it. Codes are checked again by the shared rules in
 * `artwork-register-contracts` (`checkNewArtistCode`…); the lengths here only stop an oversized body.
 */

export const AdminCodeRegistryArtistSchema = Type.Object({
  code: Type.String(),
  name: Type.String(),
  zohoArtistId: Type.String(),
  addedAt: Type.String({ format: "date-time" }),
});

export const AdminCodeRegistryCollectionSchema = Type.Object({
  artistCode: Type.String(),
  /** The artist's name, from the artist registry. */
  artistName: Type.String(),
  code: Type.String(),
  name: Type.String(),
  addedAt: Type.String({ format: "date-time" }),
});

export const AdminCodeRegistryMakerSchema = Type.Object({
  code: Type.String(),
  name: Type.String(),
  addedAt: Type.String({ format: "date-time" }),
});

/** An artist the register knows from Zoho that has no code yet: the choices for "Add artist code". */
export const AdminCodeRegistryUncodedArtistSchema = Type.Object({
  zohoArtistId: Type.String(),
  name: Type.String(),
});

export const AdminCodeRegistrySchema = Type.Object({
  artists: Type.Array(AdminCodeRegistryArtistSchema),
  collections: Type.Array(AdminCodeRegistryCollectionSchema),
  makers: Type.Array(AdminCodeRegistryMakerSchema),
  uncodedArtists: Type.Array(AdminCodeRegistryUncodedArtistSchema),
});

const Code = Type.String({ maxLength: 16 });
const Name = Type.String({ maxLength: 400 });

export const AdminCodeRegistryArtistBodySchema = Type.Object({
  zohoArtistId: Type.String({ minLength: 1, maxLength: 64 }),
  code: Code,
});

export const AdminCodeRegistryCollectionBodySchema = Type.Object({
  artistCode: Code,
  code: Code,
  name: Name,
});

export const AdminCodeRegistryMakerBodySchema = Type.Object({
  code: Code,
  name: Name,
});

export const AdminCodeRegistryWriteResultSchema = Type.Object({
  registry: AdminCodeRegistrySchema,
});

/** 400 or 409 from a registry write: `issues` names the field at fault, as forms show it. */
export const AdminCodeRegistryErrorSchema = Type.Object({
  code: Type.String(),
  message: Type.String(),
  requestId: Type.Optional(Type.String()),
  issues: Type.Optional(Type.Array(Type.Object({ field: Type.String(), message: Type.String() }))),
});

export type AdminCodeRegistry = Static<typeof AdminCodeRegistrySchema>;
export type AdminCodeRegistryArtist = Static<typeof AdminCodeRegistryArtistSchema>;
export type AdminCodeRegistryCollection = Static<typeof AdminCodeRegistryCollectionSchema>;
export type AdminCodeRegistryMaker = Static<typeof AdminCodeRegistryMakerSchema>;
export type AdminCodeRegistryUncodedArtist = Static<typeof AdminCodeRegistryUncodedArtistSchema>;
export type AdminCodeRegistryArtistBody = Static<typeof AdminCodeRegistryArtistBodySchema>;
export type AdminCodeRegistryCollectionBody = Static<typeof AdminCodeRegistryCollectionBodySchema>;
export type AdminCodeRegistryMakerBody = Static<typeof AdminCodeRegistryMakerBodySchema>;
export type AdminCodeRegistryWriteResult = Static<typeof AdminCodeRegistryWriteResultSchema>;
