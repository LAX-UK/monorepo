/** What a form knows once a save was refused because someone else changed the record first. */
export type StaleEdit = { currentUpdatedAt?: string | undefined };
