import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { checkKeywords, extractTerms, matchTerms } from '../src/keywords.js';

const JOB = readFileSync(new URL('../examples/job.txt', import.meta.url), 'utf8');
const terms = (text, options) => extractTerms(text, options).map((entry) => entry.term);

test('picks out tool names, acronyms, and repeated words from a posting', () => {
  const found = terms(JOB);
  for (const expected of ['SolidWorks', 'GD&T', 'CNC machines', 'PDM', 'AutoCAD', 'Python', 'Excel', 'Mechanical Engineering', 'fixtures']) {
    assert.ok(found.includes(expected), `expected "${expected}" in ${found.join(', ')}`);
  }
  // Ordinary words that appear once, and stock job-ad words, are left out.
  for (const unwanted of ['Responsibilities', 'Qualifications', 'Design', 'Create', 'Strong', 'role', 'Experience', 'plus']) {
    assert.ok(!found.some((term) => term.toLowerCase() === unwanted.toLowerCase()), `did not expect "${unwanted}"`);
  }
});

test('counts repeats and puts the most prominent terms first', () => {
  const result = extractTerms('We use Rust. You will write Rust daily. Rust and Kotlin services. Testing matters, and testing is shared.');
  assert.deepEqual(result[0], { term: 'Rust', count: 3 });
  assert.deepEqual(result.slice(1).sort((a, b) => a.term.localeCompare(b.term)), [{ term: 'Kotlin', count: 1 }, { term: 'testing', count: 2 }]);
});

test('a phrase replaces its words only when it accounts for all of them', () => {
  const covered = terms('Lean manufacturing is our method. We teach lean manufacturing.');
  assert.ok(covered.some((term) => term.toLowerCase() === 'lean manufacturing'));
  assert.ok(!covered.includes('manufacturing'));

  const separate = terms('Lean manufacturing here. Manufacturing there. More manufacturing and lean manufacturing.');
  assert.ok(separate.some((term) => term.toLowerCase() === 'manufacturing'));
});

test('a capital at the start of a sentence or in a heading is not taken for a name', () => {
  assert.deepEqual(terms('Design parts. Build things. Ship daily.'), []);
  assert.deepEqual(terms('Senior Mechanical Designer\nAbout The Team'), []);
  assert.deepEqual(terms('Tableau is required.'), ['Tableau']);
  assert.deepEqual(terms('You will model parts in Creo.'), ['Creo']);
});

test('respects the limit', () => {
  const text = Array.from({ length: 40 }, (_, i) => `We use ToolName${i} here.`).join(' ');
  assert.equal(extractTerms(text).length, 25);
  assert.equal(extractTerms(text, { limit: 5 }).length, 5);
});

test('matches whole words, ignoring case and plurals', () => {
  const resume = 'Designed a fixture in SOLIDWORKS. Wrote Python scripts. Used GD&T on 12 drawings. Ran C++ tests on CNC machine 4.';
  const list = ['SolidWorks', 'fixtures', 'Python', 'GD&T', 'C++', 'CNC machines', 'drawing', 'Java', 'C', 'script', 'PDM'].map((term) => ({ term, count: 1 }));
  const { matched, missing } = matchTerms(list, resume);
  assert.deepEqual(matched, ['SolidWorks', 'fixtures', 'Python', 'GD&T', 'C++', 'CNC machines', 'drawing', 'script']);
  assert.deepEqual(missing, ['Java', 'C', 'PDM']);
});

test('matching sees through ligatures in the resume text', () => {
  assert.deepEqual(matchTerms([{ term: 'workflow', count: 1 }], 'An e\ufb03cient work\ufb02ow').matched, ['workflow']);
});

test('the keyword check is a note, lists both groups, and states its limits', () => {
  const result = checkKeywords(JOB, 'Redesigned a drill fixture in SolidWorks. Python scripts. Mechanical Engineering student.');
  assert.equal(result.status, 'info');
  assert.match(result.summary, /^\d+ of the \d+ most prominent terms in the job description appear in the resume\.$/);
  assert.match(result.details[0], /^Not in the resume: .*GD&T/);
  assert.match(result.details[1], /^In the resume: .*SolidWorks/);
  assert.match(result.details.at(-1), /plain word match/);
  assert.equal(checkKeywords('the and of to', 'anything').summary, 'The job description has no repeated or specific terms to compare.');
});
