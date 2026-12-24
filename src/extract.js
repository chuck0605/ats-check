// Opens a PDF and pulls out what a text parser has to work with: every run
// of text with its position, in the order the file stores it, plus links,
// document properties, and how much of each page is covered by images.

import { getDocumentProxy, inspectPages } from 'unpdf';

/** Raised when the file cannot be read as a PDF at all. */
export class PdfError extends Error {
  /**
   * @param {'invalid'|'password'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'PdfError';
    this.code = code;
  }
}

// PDF permission bit for "copy or extract text" (PDF 32000-1, table 22).
const PERMISSION_COPY = 0x10;

/**
 * @typedef {object} TextItem
 * @property {string} str     Text exactly as stored, before any clean-up.
 * @property {number} x       Left edge in points, from the left of the page.
 * @property {number} y       Baseline in points, from the bottom of the page.
 * @property {number} width
 * @property {number} height  Font size in points.
 * @property {number} order   Position in the file's own order, starting at 0.
 *
 * @typedef {object} PageData
 * @property {number} number
 * @property {number} width
 * @property {number} height
 * @property {TextItem[]} items
 * @property {string[]} links          Targets of clickable links.
 * @property {number} imageCoverage    Share of the page covered by images, 0 to 1.
 * @property {number} invisibleChars   Characters drawn in the invisible text mode.
 *
 * @typedef {object} PdfData
 * @property {PageData[]} pages
 * @property {{title: string|null, author: string|null, producer: string|null, creator: string|null}} info
 * @property {boolean} copyRestricted  True when the file is set to forbid copying text.
 */

function clean(value) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/**
 * Read a PDF.
 *
 * @param {Uint8Array} bytes
 * @returns {Promise<PdfData>}
 * @throws {PdfError} when the bytes are not a PDF, or the PDF needs a password.
 */
export async function readPdf(bytes) {
  let pdf;
  try {
    // PDF.js takes ownership of the buffer it is given, so hand it a copy.
    pdf = await getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
  } catch (error) {
    if (error?.name === 'PasswordException') {
      throw new PdfError('password', 'The PDF needs a password to open.');
    }
    throw new PdfError('invalid', `Not a readable PDF: ${error?.message ?? 'unknown error'}`);
  }

  try {
    const metadata = await pdf.getMetadata().catch(() => null);
    const info = metadata?.info ?? {};
    const permissions = await pdf.getPermissions().catch(() => null);
    const inspection = await inspectPages(pdf).catch(() => null);

    const pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const [left, bottom, right, top] = page.view;
      // disableNormalization keeps ligatures and other odd characters as they
      // are stored. Spotting those is one of the things this tool is for.
      const content = await page.getTextContent({ disableNormalization: true });
      const items = [];
      content.items.forEach((item, order) => {
        if (typeof item.str !== 'string' || item.str.trim() === '') return;
        const [, , c, d, e, f] = item.transform;
        items.push({
          str: item.str,
          x: e - left,
          y: f - bottom,
          width: item.width,
          height: item.height || Math.hypot(c, d) || 10,
          order,
        });
      });

      const annotations = await page.getAnnotations().catch(() => []);
      const links = annotations
        .filter((annotation) => annotation.subtype === 'Link' && typeof annotation.url === 'string')
        .map((annotation) => annotation.url);

      const measured = inspection?.pages?.[number - 1];
      pages.push({
        number,
        width: right - left,
        height: top - bottom,
        items,
        links,
        imageCoverage: measured?.imageCoverage ?? 0,
        invisibleChars: measured?.invisibleTextLength ?? 0,
      });
    }

    return {
      pages,
      info: {
        title: clean(info.Title),
        author: clean(info.Author),
        producer: clean(info.Producer),
        creator: clean(info.Creator),
      },
      copyRestricted: permissions !== null && !Array.from(permissions).includes(PERMISSION_COPY),
    };
  } finally {
    await pdf.loadingTask.destroy().catch(() => {});
  }
}
