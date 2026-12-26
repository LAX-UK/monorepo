/** What a form knows once a save was refused because someone else changed the record first. */
export type StaleEdit = { currentUpdatedAt?: string | undefined };

/** What a save needs to refuse a change over someone else's: the loaded token, and where to say so. */
export type StaleEditSave = {
  expectedUpdatedAt: () => string | undefined;
  markStale: (stale: StaleEdit) => void;
};
