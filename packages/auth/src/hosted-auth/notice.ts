import { escapeHostedHtml } from "./escape.js";

const INFO_ICON = `<svg class="notice-icon" xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`;

/**
 * The info tone of the kit's client `Notice` (`@auction/ui/lax`) as static HTML, for hosted pages,
 * which ship no React: the surface with a hairline, a blue icon, a title and one line of detail.
 */
export function hostedInfoNotice(notice: { title: string; detail: string }): string {
  return `<div class="notice" role="status">
      ${INFO_ICON}
      <div class="notice-text">
        <p class="notice-title">${escapeHostedHtml(notice.title)}</p>
        <p class="notice-detail">${escapeHostedHtml(notice.detail)}</p>
      </div>
    </div>`;
}
