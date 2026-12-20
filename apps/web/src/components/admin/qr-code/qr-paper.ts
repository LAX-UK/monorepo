import { readLaxColour } from "@auction/ui/lax/read-colour";

/** The colours a QR code is printed or saved with, as literals a new window or a canvas can use. */
export type PaperColours = { ink: string; line: string; paper: string };

/**
 * A print window is a blank page that carries none of this page's styles, a saved PNG has no page
 * at all, and both end up on white paper. So the kit's ink, hairline and surface are read as
 * literals, in the light scheme whatever theme the page is in: light text on paper would not
 * print, and a dark surface would put a dark ground behind the code. The root's `color-scheme` is
 * set to light only while the colours are read, in one synchronous step with no paint between.
 */
export function readPaperColours(): PaperColours {
  const root = document.documentElement;
  const before = root.style.colorScheme;
  root.style.colorScheme = "light";
  try {
    return {
      ink: readLaxColour("fg", "black"),
      line: readLaxColour("line", "gainsboro"),
      paper: readLaxColour("surface", "white"),
    };
  } finally {
    root.style.colorScheme = before;
  }
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** One QR code with its title and short link; `svg` is the code's own markup. */
export function qrCodePrintDocument(
  { title, shortUrl, svg }: { title: string; shortUrl: string; svg: string },
  { ink, line }: PaperColours,
): string {
  return `<!doctype html><html><head><title>QR code</title><style>
      body{font-family:Arial,sans-serif;margin:32px;text-align:center;color:${ink}}
      .qr{display:inline-block;border:1px solid ${line};padding:24px;margin:24px auto}
      h1{font-size:20px;margin:0 0 8px} p{margin:6px 0}
    </style></head><body><h1>Scan to view</h1><p>${escapeHtml(title)}</p><div class="qr">${svg}</div><p>${escapeHtml(shortUrl)}</p></body></html>`;
}

/** A sheet of lot labels; `labels` is the markup of the `<section class="label">` blocks. */
export function lotQrLabelsPrintDocument(labels: string, { ink, line }: PaperColours): string {
  return `<!doctype html><html><head><title>Lot QR labels</title><style>
        body{font-family:Arial,sans-serif;color:${ink};margin:24px}
        .grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
        .label{break-inside:avoid;border:1px solid ${line};padding:16px;text-align:center}
        h2{margin:0 0 4px;font-size:16px} p{min-height:36px;margin:0 0 10px;font-size:13px}
        small{display:block;margin-top:6px;word-break:break-all;font-size:9px}
        @media print{body{margin:12mm}.grid{gap:10mm}}
      </style></head><body><h1>Scan to view</h1><div class="grid">${labels}</div></body></html>`;
}
