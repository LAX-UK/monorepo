/**
 * Classes for a button or link placed in a title's `actions`, so it reads on every look. Pass them
 * as the `className` of the kit's `ButtonLink`. While a photo is on screen the primary action is
 * white and the other is outlined in white; on a plain title or an object cover they keep the
 * kit's own colours. When the photo cannot load the band turns plain and the kit's colours return.
 */
const ON_PHOTO = "group-has-[[data-title-picture=cover]]/title";

export const TITLE_ACTION_CLASS = {
  primary: `${ON_PHOTO}:border-transparent ${ON_PHOTO}:bg-white ${ON_PHOTO}:text-[#191919] ${ON_PHOTO}:hover:bg-[#ececec] ${ON_PHOTO}:active:bg-[#dddddd]`,
  outline: `${ON_PHOTO}:border-white/70 ${ON_PHOTO}:bg-transparent ${ON_PHOTO}:text-white ${ON_PHOTO}:hover:bg-white/15`,
} as const;
