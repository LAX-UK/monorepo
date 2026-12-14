"use server";

import type { AdminCodeRegistryWriteResult } from "@auction/shop-contracts";
import type { AdminMutationResult } from "./admin-mutation-result";
import { forwardAdminJsonMutation } from "./forward-admin-mutation";

/*
 * lax admin's calls for the code registries (design zoho-catalogue-master 10.2): an Administrator
 * adds an artist, collection or maker code, with a recent sign-in. There is no rename or remove.
 * shop-api checks the capability, the sign-in and the shared code rules again.
 */

export async function addArtistCode(input: {
  zohoArtistId: string;
  code: string;
  idempotencyKey: string;
}): Promise<AdminMutationResult<AdminCodeRegistryWriteResult>> {
  return forwardAdminJsonMutation<AdminCodeRegistryWriteResult>({
    bffPath: "artwork-code-registry/artists",
    method: "POST",
    jsonBody: { zohoArtistId: input.zohoArtistId, code: input.code },
    idempotencyKey: input.idempotencyKey,
  });
}

export async function addCollectionCode(input: {
  artistCode: string;
  code: string;
  name: string;
  idempotencyKey: string;
}): Promise<AdminMutationResult<AdminCodeRegistryWriteResult>> {
  return forwardAdminJsonMutation<AdminCodeRegistryWriteResult>({
    bffPath: "artwork-code-registry/collections",
    method: "POST",
    jsonBody: { artistCode: input.artistCode, code: input.code, name: input.name },
    idempotencyKey: input.idempotencyKey,
  });
}

export async function addMakerCode(input: {
  code: string;
  name: string;
  idempotencyKey: string;
}): Promise<AdminMutationResult<AdminCodeRegistryWriteResult>> {
  return forwardAdminJsonMutation<AdminCodeRegistryWriteResult>({
    bffPath: "artwork-code-registry/makers",
    method: "POST",
    jsonBody: { code: input.code, name: input.name },
    idempotencyKey: input.idempotencyKey,
  });
}
