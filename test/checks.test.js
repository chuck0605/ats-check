import assert from 'node:assert/strict';
import { test } from 'node:test';

import { plain, runChecks } from '../src/checks.js';
import { pdfOf, run, simpleResume } from './helpers.js';

function check(pdf, id) {
  const found = runChecks(pdf).checks.find((entry) => entry.id === id);
  assert.ok(found, `check "${id}" ran`);
  return found;
}

test('a plain single-column resume passes every check', () => {
  const { checks, text } = runChecks(pdfOf(simpleResume()));
  assert.deepEqual(checks.map((entry) => [entry.id, entry.status]), [
    ['text-layer', 'pass'],
    ['ligatures', 'pass'],
    ['unreadable-characters', 'pass'],
    ['letter-spacing', 'pass'],
    ['columns', 'pass'],
    ['reading-order', 'pass'],
    ['contact', 'pass'],
    ['sections', 'pass'],
    ['dates', 'pass'],
    ['protection', 'pass'],
  ]);
  for (const entry of checks) {
    assert.deepEqual(entry.details, []);
    assert.equal(entry.fix, null);
  }
  assert.equal(text.stored, text.visual);
  assert.match(text.visual, /^Alex Rivera\nalex\.rivera@example\.com/);
});

test('text-layer fails when there is no text and stops the other checks', () => {
  const { checks } = runChecks(pdfOf([], { imageCoverage: 1 }));
  assert.deepEqual(checks.map((entry) => entry.id), ['text-layer', 'protection']);
  assert.equal(checks[0].status, 'fail');
  assert.match(checks[0].details[0], /Images cover 100% of the page/);
  assert.match(checks[0].fix, /Export the resume/);
});

test('text-layer warns about a page with no text, an OCR layer, and hidden text', () => {
  const twoPages = pdfOf(simpleResume());
  twoPages.pages.push({ number: 2, width: 612, height: 792, items: [], links: [], imageCoverage: 1, invisibleChars: 0 });
  assert.equal(check(twoPages, 'text-layer').status, 'warn');
  assert.match(check(twoPages, 'text-layer').summary, /^Page 2 has no selectable text/);

  const scanned = check(pdfOf(simpleResume(), { imageCoverage: 0.95, invisibleChars: 400 }), 'text-layer');
  assert.match(scanned.summary, /invisible layer over a scanned image/);

  const hidden = check(pdfOf(simpleResume(), { invisibleChars: 120 }), 'text-layer');
  assert.equal(hidden.status, 'warn');
  assert.match(hidden.summary, /^120 characters are invisible/);
});

test('ligatures are reported with the words they break and a fix for the tool that made the file', () => {
  const items = simpleResume(['Certi\ufb01ed 200 parts in an e\ufb03cient work\ufb02ow']);
  const fromLatex = check(pdfOf(items, { producer: 'pdfTeX-1.40.25' }), 'ligatures');
  assert.equal(fromLatex.status, 'warn');
  assert.match(fromLatex.summary, /^3 ligature characters in 3 words, such as "Certi\ufb01ed"/);
  assert.match(fromLatex.details[0], /A search for "Certified"/);
  assert.match(fromLatex.fix, /\\input\{glyphtounicode\} and \\pdfgentounicode=1/);

  const fromWord = check(pdfOf(items, { producer: 'Microsoft Word' }), 'ligatures');
  assert.match(fromWord.fix, /Turn off ligatures/);
});

test('unreadable-characters tells bullets and icons from broken text', () => {
  // The bullet Word and LibreOffice draw with a symbol font, once per list item.
  const bullets = [0, 1, 2, 3].map((n) => run('\uf0b7', 40, 500 - n * 14, { width: 5 }));
  assert.equal(check(pdfOf([...simpleResume(), ...bullets]), 'unreadable-characters').status, 'pass');

  // One-off symbols in runs of their own: icons next to contact details.
  const icons = [run('\uf095', 40, 300, { width: 8 }), run('(555) 010-0199', 52, 300), run('\uf0e0', 140, 300, { width: 8 }), run('a@b.co', 152, 300)];
  const withIcons = check(pdfOf([...simpleResume(), ...bullets, ...icons]), 'unreadable-characters');
  assert.equal(withIcons.status, 'info');
  assert.match(withIcons.summary, /^2 icons drawn with an icon font/);

  // Symbols mixed into words: a font without its character table.
  const mixed = check(pdfOf(simpleResume(['Man\ue001factur\ufffdng intern'])), 'unreadable-characters');
  assert.equal(mixed.status, 'warn');
  assert.match(mixed.summary, /^2 characters inside the text cannot be read as letters/);

  const garbage = check(pdfOf([run(`${'\ue001\ue002\ue003'.repeat(12)} some real words here`, 50, 700)]), 'unreadable-characters');
  assert.equal(garbage.status, 'fail');
  assert.match(garbage.summary, /^68% of the characters cannot be read as text/);
});

test('letter-spacing finds spaced words inside a run and across single-letter runs', () => {
  const inside = check(pdfOf(simpleResume(['S K I L L S', 'W O R K   H I S T O R Y'])), 'letter-spacing');
  assert.equal(inside.status, 'warn');
  assert.match(inside.summary, /^3 words stored with a space between every letter, such as "S K I L L S"/);
  assert.match(inside.details[0], /6 separate letters, not the word "SKILLS"/);

  const letters = 'PROFILE'.split('').map((letter, index) => run(letter, 50 + index * 14, 400, { width: 7 }));
  const across = check(pdfOf([...simpleResume(), ...letters]), 'letter-spacing');
  assert.match(across.summary, /"P R O F I L E"/);

  assert.equal(check(pdfOf(simpleResume(['Grades: A B C', 'a b c d e f items'])), 'letter-spacing').status, 'warn');
  assert.equal(check(pdfOf(simpleResume(['B.S. in M.E. at U S A'])), 'letter-spacing').status, 'pass');
});

test('columns and reading-order work together', () => {
  const items = [];
  for (let i = 0; i < 20; i++) {
    items.push(run(i === 0 ? 'alex.rivera@example.com' : `Skill number ${i}`, 50, 740 - i * 14));
    items.push(run(`Redesigned fixture ${i} in SolidWorks, cutting setup time a lot`, 220, 740 - i * 14));
  }
  const columns = check(pdfOf(items), 'columns');
  assert.equal(columns.status, 'warn');
  assert.ok(columns.details.some((line) => line.includes('alex.rivera@example.com Redesigned fixture 0')));
  assert.equal(check(pdfOf(items), 'reading-order').status, 'info');
});

test('reading-order warns when the file stores lines out of sequence', () => {
  const lines = simpleResume();
  const shuffled = [...lines.slice(6), ...lines.slice(2, 6), ...lines.slice(0, 2)].map((item, order) => ({ ...item, order }));
  const result = check(pdfOf(shuffled), 'reading-order');
  assert.equal(result.status, 'warn');
  assert.match(result.summary, /out of order in 2 places/);
  assert.ok(result.details.some((line) => line.includes('"Experience" comes after "SolidWorks, AutoCAD, Python"')));
});

test('reading-order allows one stray line such as a footer drawn first', () => {
  const lines = simpleResume(['Page 1']);
  const footerFirst = [lines.at(-1), ...lines.slice(0, -1)].map((item, order) => ({ ...item, order }));
  assert.equal(check(pdfOf(footerFirst), 'reading-order').status, 'pass');
});

test('contact covers found, split, link-only, and missing email', () => {
  const found = check(pdfOf(simpleResume(['linkedin.com/in/alexrivera github.com/alexrivera'])), 'contact');
  assert.equal(found.status, 'pass');
  assert.equal(found.summary, 'Found alex.rivera@example.com, (555) 010-0199, linkedin.com/in/alexrivera, and github.com/alexrivera.');

  const without = simpleResume().filter((item) => !item.str.includes('@'));
  const split = check(pdfOf([...without, run('alex.rivera @ example . com', 50, 300)]), 'contact');
  assert.equal(split.status, 'warn');
  assert.match(split.summary, /broken up by spaces: "alex\.rivera @ example \. com"/);

  const linkOnly = check(pdfOf(without, { links: ['mailto:alex.rivera@example.com?subject=Hi'] }), 'contact');
  assert.equal(linkOnly.status, 'warn');
  assert.match(linkOnly.details[0], /points to alex\.rivera@example\.com,/);

  const missing = check(pdfOf(without), 'contact');
  assert.equal(missing.status, 'fail');
  assert.ok(missing.details.includes('No phone number found in the text.'));
});

test('contact does not mistake dates or ID numbers for a phone number', () => {
  const noPhone = simpleResume(['2024-2028 and 05/2025-08/2025', 'Order 12345678']).filter((item) => !item.str.includes('(555)'));
  const result = check(pdfOf([...noPhone, run('alex.rivera@example.com', 50, 300)]), 'contact');
  assert.equal(result.summary, 'Found alex.rivera@example.com. No phone number.');
  for (const phone of ['+1 555 010 0199', '555-010-0199', '555.010.0199', '5550100199', '+44 20 7946 0958']) {
    const withPhone = check(pdfOf([...noPhone, run(`alex@example.com ${phone}`, 50, 300)]), 'contact');
    assert.equal(withPhone.summary, `Found alex@example.com and ${phone}.`, phone);
  }
});

test('sections accepts common wording and explains what is missing', () => {
  const variants = simpleResume().map((item) =>
    item.str === 'Experience' ? { ...item, str: 'PROFESSIONAL EXPERIENCE:' } : item.str === 'Skills' ? { ...item, str: 'Skills & Interests' } : item,
  );
  assert.match(check(pdfOf(variants), 'sections').summary, /^Found Experience, Education, and Skills\.$/);

  const unusual = simpleResume().map((item) => (item.str === 'Experience' ? { ...item, str: 'Where I Have Been' } : item));
  const result = check(pdfOf(unusual), 'sections');
  assert.equal(result.status, 'warn');
  assert.match(result.summary, /No standard Experience heading/);
  assert.match(result.fix, /says only "Experience"/);
});

test('sections explains a heading hidden by letter spacing', () => {
  const spaced = simpleResume().map((item) => (item.str === 'Education' ? { ...item, str: 'E D U C A T I O N' } : item));
  const result = check(pdfOf(spaced), 'sections');
  assert.equal(result.status, 'warn');
  assert.ok(result.details.some((line) => line.startsWith('"E D U C A T I O N" would be the Education heading')));
  assert.match(result.fix, /Remove the letter spacing/);
});

test('sections does not treat a long sentence that mentions a heading as a heading', () => {
  const prose = simpleResume()
    .filter((item) => item.str !== 'Experience')
    .concat(run('My experience', 50, 200), run('Experience with CAD tools and five years of experience in shops', 50, 186));
  assert.equal(check(pdfOf(prose), 'sections').status, 'warn');
});

test('dates covers missing, two-digit, seasonal, and mixed styles', () => {
  const undated = simpleResume().map((item) => ({ ...item, str: item.str.replace(/,? ?[A-Z][a-z]{2} \d{4} - [A-Z][a-z]{2} \d{4}/, '').replace(/\d{4}/g, '') }));
  const none = check(pdfOf(undated), 'dates');
  assert.equal(none.status, 'warn');

  const short = check(pdfOf([...undated, run("Intern, Summer '24", 50, 200)]), 'dates');
  assert.match(short.details[0], /two-digit year/);

  const seasonal = check(pdfOf(simpleResume(['Summer 2025 research'])), 'dates');
  assert.equal(seasonal.status, 'info');
  assert.match(seasonal.details[0], /"Summer 2025" names a season/);

  const mixed = check(pdfOf(simpleResume(['Club lead 09/2024 to now'])), 'dates');
  assert.match(mixed.details[0], /Two styles are mixed: "May 2025" and "09\/2024"/);

  const yearsOnly = check(pdfOf([...undated, run('State University 2024 - 2028', 50, 200)]), 'dates');
  assert.equal(yearsOnly.status, 'pass');
  assert.match(yearsOnly.summary, /2 years found.*None has a month/);
});

test('protection warns when copying text is blocked', () => {
  assert.equal(check(pdfOf(simpleResume(), { copyRestricted: true }), 'protection').status, 'warn');
});

test('plain expands ligatures and odd spaces', () => {
  assert.equal(plain('certi\ufb01ed\u00a0work\ufb02ow'), 'certified workflow');
});
