import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { PdfError, checkPdf } from '../src/index.js';

// Real PDFs, made by scripts/build-fixtures.mjs with Chrome, pdfLaTeX, pdf-lib, and qpdf.
const load = (name) => new Uint8Array(readFileSync(new URL(`./fixtures/${name}.pdf`, import.meta.url)));

async function statuses(name) {
  const report = await checkPdf(load(name));
  return { report, byId: Object.fromEntries(report.checks.map((check) => [check.id, check])) };
}

const flagged = (report) => report.checks.filter((check) => check.status === 'warn' || check.status === 'fail').map((check) => check.id);

test('a clean single-column resume has no findings', async () => {
  const { report, byId } = await statuses('single-column');
  assert.deepEqual(flagged(report), []);
  assert.deepEqual(report.counts, { pass: 10, info: 0, warn: 0, fail: 0 });
  assert.equal(report.file.pages, 1);
  assert.match(report.file.producer, /Skia/);
  assert.equal(byId.contact.summary, 'Found alex.rivera@example.com, (555) 010-0199, and linkedin.com/in/alexrivera.');
  assert.equal(byId.sections.summary, 'Found Experience, Education, Skills, and Projects.');
  assert.match(report.text.visual, /^Alex Rivera\n/);
  assert.match(report.text.visual, /Manufacturing Intern, Northwind Fabrication May 2025 \u2013 Aug 2025/);
});

test('layouts that only resemble columns are left alone', async () => {
  for (const name of ['margin-dates', 'date-column', 'skills-grid', 'two-pages', 'latex-ligatures-fixed']) {
    const { report } = await statuses(name);
    assert.deepEqual(flagged(report), [], name);
  }
});

test('list bullets drawn with a symbol font are not reported as unreadable text', async () => {
  const { report, byId } = await statuses('word-bullets');
  assert.match(report.file.producer, /LibreOffice/);
  assert.match(report.text.stored, /\uf0b7/, 'the bullets really are private-use characters');
  assert.equal(byId['unreadable-characters'].status, 'pass');
  assert.deepEqual(report.counts, { pass: 10, info: 0, warn: 0, fail: 0 });
});

test('a two-page resume reports both pages', async () => {
  assert.equal((await statuses('two-pages')).report.file.pages, 2);
});

test('side-by-side columns are reported with the lines they would produce', async () => {
  const left = await statuses('two-column');
  assert.deepEqual(flagged(left.report), ['columns']);
  assert.ok(left.byId.columns.details.includes('Read straight across, these come out as single lines:'));
  // A sidebar entry and a bullet from the main column, glued into one line.
  assert.ok(left.byId.columns.details.includes('  "SolidWorks Wrote a setup guide that the second shift adopted for all 4 drill stations"'));
  assert.equal(left.byId['reading-order'].status, 'info');
  // Headings are still found, because the stored order keeps each column together.
  assert.equal(left.byId.sections.status, 'pass');

  const right = await statuses('right-sidebar');
  assert.deepEqual(flagged(right.report), ['columns']);
  assert.ok(right.byId.columns.details.length >= 3, 'shows example lines');
});

test('the two readings of a two-column page differ, which is the problem', async () => {
  const { report } = await statuses('two-column');
  const stored = report.text.stored.split('\n');
  const visual = report.text.visual.split('\n');
  // Stored order finishes the sidebar before starting the main column.
  assert.ok(stored.indexOf('Robotics club') < stored.indexOf('EXPERIENCE'));
  // Read across, the first heading of the main column lands above the name.
  assert.ok(visual.indexOf('EXPERIENCE') < visual.findIndex((line) => line.startsWith('Alex Rivera')));
});

test('ligatures from LaTeX are caught, and gone after the documented fix', async () => {
  const broken = await statuses('latex-ligatures');
  assert.deepEqual(flagged(broken.report), ['ligatures']);
  assert.match(broken.byId.ligatures.summary, /^8 ligature characters in 8 words, such as "Certi\ufb01ed"/);
  assert.match(broken.byId.ligatures.fix, /glyphtounicode/);
  assert.match(broken.report.file.producer, /pdfTeX/);

  const fixed = await statuses('latex-ligatures-fixed');
  assert.equal(fixed.byId.ligatures.status, 'pass');
  assert.match(fixed.report.text.visual, /Certified 200 parts a week against drawings in an efficient workflow/);
});

test('letter-spaced headings are caught and tied to the missing sections', async () => {
  const { report, byId } = await statuses('letter-spaced');
  assert.deepEqual(flagged(report), ['letter-spacing', 'sections']);
  assert.match(byId['letter-spacing'].details[1], /"A L E X", "R I V E R A", "E X P E R I E N C E", "E D U C A T I O N", "S K I L L S"/);
  assert.match(byId.sections.summary, /No standard Experience or Education heading/);
});

test('text stored out of order is caught with examples', async () => {
  const { report, byId } = await statuses('out-of-order');
  assert.deepEqual(flagged(report), ['reading-order']);
  assert.match(byId['reading-order'].summary, /out of order in 3 places/);
  assert.match(report.text.stored, /^Skills\n/);
  assert.match(report.text.visual, /^Alex Rivera\n/);
});

test('a picture of a resume fails, and only the checks that still apply run', async () => {
  const { report } = await statuses('image-only');
  assert.deepEqual(report.checks.map((check) => [check.id, check.status]), [['text-layer', 'fail'], ['protection', 'pass']]);
  assert.match(report.checks[0].details[0], /Images cover 100% of the page/);
});

test('a copy-protected file is flagged and still read', async () => {
  const { report, byId } = await statuses('copy-protected');
  assert.deepEqual(flagged(report), ['protection']);
  assert.equal(byId.contact.status, 'pass');
});

test('a password-protected file is a failure, not a crash', async () => {
  const report = await checkPdf(load('password'));
  assert.deepEqual(report.counts, { pass: 0, info: 0, warn: 0, fail: 1 });
  assert.match(report.checks[0].summary, /needs a password/);
});

test('bytes that are not a PDF raise PdfError', async () => {
  await assert.rejects(checkPdf(new TextEncoder().encode('not a pdf')), (error) => error instanceof PdfError && error.code === 'invalid');
  await assert.rejects(checkPdf(new Uint8Array(0)), PdfError);
});

test('checkPdf leaves the caller\'s bytes usable', async () => {
  const bytes = load('single-column');
  const first = await checkPdf(bytes);
  const second = await checkPdf(bytes);
  assert.equal(bytes.length, first.file.bytes);
  assert.deepEqual(second.counts, first.counts);
});

test('a job description adds a keyword note without changing the other checks', async () => {
  const job = readFileSync(new URL('../examples/job.txt', import.meta.url), 'utf8');
  const report = await checkPdf(load('single-column'), { jobDescription: job });
  const keywords = report.checks.at(-1);
  assert.equal(keywords.id, 'keywords');
  assert.equal(keywords.status, 'info');
  assert.match(keywords.details[1], /In the resume: .*SolidWorks/);
  assert.deepEqual(report.counts, { pass: 10, info: 1, warn: 0, fail: 0 });
});
