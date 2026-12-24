// Public API.
//
//   import { readFile } from 'node:fs/promises';
//   import { checkPdf } from 'ats-check';
//
//   const result = await checkPdf(await readFile('resume.pdf'));
//   for (const check of result.checks) console.log(check.status, check.title, check.summary);

import { runChecks } from './checks.js';
import { PdfError, readPdf } from './extract.js';
import { checkKeywords } from './keywords.js';

export { PdfError } from './extract.js';
export { extractTerms, matchTerms } from './keywords.js';
export { formatReport } from './report.js';

/**
 * @typedef {object} CheckReport
 * @property {{ pages: number, bytes: number, title: string|null, producer: string|null, creator: string|null }} file
 * @property {import('./checks.js').CheckResult[]} checks
 * @property {{ pass: number, info: number, warn: number, fail: number }} counts
 * @property {{ stored: string, visual: string }} text
 *   The resume's text read two ways: in the order the file stores it, and top to bottom as it appears.
 */

/**
 * Check a resume PDF.
 *
 * @param {Uint8Array} bytes  The PDF file.
 * @param {{ jobDescription?: string }} [options]
 *   `jobDescription`: text of a job posting. Adds a comparison of its terms with the resume.
 * @returns {Promise<CheckReport>}
 * @throws {PdfError} with `code: 'invalid'` when the bytes are not a PDF.
 */
export async function checkPdf(bytes, { jobDescription } = {}) {
  let pdf;
  try {
    pdf = await readPdf(bytes);
  } catch (error) {
    if (!(error instanceof PdfError) || error.code !== 'password') throw error;
    // A locked file is a finding, not a crash: a parser cannot open it either.
    const locked = {
      id: 'text-layer',
      title: 'Text layer',
      status: 'fail',
      summary: 'The PDF needs a password to open.',
      details: ['Software that screens resumes does not have the password, so it cannot read the file at all.'],
      fix: 'Export the resume again without a password.',
    };
    return {
      file: { pages: 0, bytes: bytes.length, title: null, producer: null, creator: null },
      checks: [locked],
      counts: { pass: 0, info: 0, warn: 0, fail: 1 },
      text: { stored: '', visual: '' },
    };
  }

  const { checks, text } = runChecks(pdf);
  if (typeof jobDescription === 'string' && jobDescription.trim() !== '' && checks[0].status !== 'fail') {
    checks.push(checkKeywords(jobDescription, `${text.visual}\n${text.stored}`));
  }
  const counts = { pass: 0, info: 0, warn: 0, fail: 0 };
  for (const check of checks) counts[check.status]++;
  return {
    file: { pages: pdf.pages.length, bytes: bytes.length, title: pdf.info.title, producer: pdf.info.producer, creator: pdf.info.creator },
    checks,
    counts,
    text,
  };
}
