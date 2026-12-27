import {
  LAX_THEME_COOKIE,
  LAX_THEME_COOKIE_MAX_AGE_SEC,
  LAX_THEME_INIT_SNIPPET,
  LAX_THEME_STORAGE_KEY,
} from "@auction/marketing-ui/theme/lax-theme";

/** The storage key lax account used before the shared theme. Read once, moved, then removed. */
export const ACCOUNT_LEGACY_THEME_STORAGE_KEY = "lax-account-theme";

/**
 * Moves an earlier lax account choice to the shared `lax_theme` (cookie and storage), once, so
 * nobody loses their theme. A choice already under the shared name wins. Storage can be blocked,
 * in which case nothing is moved and the shared reading order carries on.
 */
const MIGRATE_LEGACY_THEME = `(function(){try{var o=${JSON.stringify(ACCOUNT_LEGACY_THEME_STORAGE_KEY)},k=${JSON.stringify(LAX_THEME_STORAGE_KEY)},c=${JSON.stringify(LAX_THEME_COOKIE)},v=localStorage.getItem(o);if(v===null)return;var has=localStorage.getItem(k)||document.cookie.split(";").some(function(p){return p.trim().indexOf(c+"=")===0});if(!has&&(v==="light"||v==="dark")){localStorage.setItem(k,v);document.cookie=c+"="+v+";path=/;max-age=${LAX_THEME_COOKIE_MAX_AGE_SEC};SameSite=Lax"}localStorage.removeItem(o)}catch(e){}})();`;

/** Runs before first paint: migrates the old choice, then the shared bootstrap sets `html.dark`. */
export const ACCOUNT_THEME_INIT_SNIPPET = MIGRATE_LEGACY_THEME + LAX_THEME_INIT_SNIPPET;
