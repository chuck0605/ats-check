import assert from 'node:assert/strict';
import { test } from 'node:test';

import { buildLines, findColumns, isMarginNote, readingOrder, storedLines } from '../src/layout.js';
import { run } from './helpers.js';

test('buildLines groups runs on one baseline and reads them left to right', () => {
  const lines = buildLines([
    run('May 2025', 480, 700),
    run('Intern,', 50, 700.4),
    run('Northwind', 90, 699.8),
    run('Built a jig', 62, 686),
    run('Alex Rivera', 50, 730, { height: 20 }),
  ]);
  assert.deepEqual(lines.map((line) => line.text), ['Alex Rivera', 'Intern, Northwind May 2025', 'Built a jig']);
  assert.deepEqual(lines[1].segments.map((segment) => segment.text), ['Intern, Northwind', 'May 2025']);
  assert.equal(lines[1].x0, 50);
  assert.equal(lines[1].x1, 520);
});

test('buildLines only adds a space where there is a gap', () => {
  const [line] = buildLines([run('Solid', 50, 700, { width: 25 }), run('Works', 75, 700, { width: 25 }), run('2024', 104, 700, { width: 20 })]);
  assert.equal(line.text, 'SolidWorks 2024');
});

test('storedLines follows the order in the file, not the position on the page', () => {
  const body = run('Built a jig', 50, 600);
  const name = run('Alex Rivera', 50, 730);
  const date = run('May 2025', 480, 600);
  assert.deepEqual(storedLines([body, name, date]), ['Built a jig', 'Alex Rivera', 'May 2025']);
  assert.deepEqual(buildLines([body, name, date]).map((line) => line.text), ['Alex Rivera', 'Built a jig May 2025']);
});

test('isMarginNote recognizes dates and places, whole or wrapped', () => {
  for (const text of ['May 2025 \u2013 Aug 2025', '2024 - 2028', 'Sep 2024 \u2013 Present', '05/2025', 'Jun 2021 \u2013 Aug', '2021', 'Raleigh, NC', 'Remote', "Sept. '23"]) {
    assert.ok(isMarginNote(text), text);
  }
  for (const text of ['SolidWorks', 'Built 3 fixtures in May 2025', 'Experience', 'alex.rivera@example.com', '']) {
    assert.ok(!isMarginNote(text), text);
  }
});

function twoColumnPage({ rightStart = 220, rows = 20 } = {}) {
  const items = [];
  for (let i = 0; i < rows; i++) {
    const y = 740 - i * 14;
    items.push(run(i % 5 === 0 ? 'SKILLS' : `Skill number ${i}`, 50, y));
    items.push(run(`Redesigned fixture ${i} in SolidWorks, cutting setup time a lot`, rightStart, y - 0.6));
  }
  return items;
}

test('findColumns sees two blocks of text side by side', () => {
  const split = findColumns(buildLines(twoColumnPage()));
  assert.ok(split);
  assert.ok(split.x > 120 && split.x < 220, `split at ${split.x}`);
  assert.equal(split.mixedLines.length, 3);
  // Each example joins a sidebar entry to the main-column line beside it.
  for (const line of split.mixedLines) assert.match(line, /^Skill number (\d+) Redesigned fixture \1 in SolidWorks/);
});

test('findColumns reports columns whose lines do not share a baseline', () => {
  const items = [];
  for (let i = 0; i < 20; i++) {
    items.push(run(`Skill number ${i}`, 50, 740 - i * 14));
    items.push(run(`Redesigned fixture ${i} in SolidWorks, cutting setup time a lot`, 220, 733 - i * 14));
  }
  const split = findColumns(buildLines(items));
  assert.ok(split);
  assert.equal(split.mixedLines.length, 0);
  assert.equal(split.alternatingLines.length, 4);
});

test('findColumns ignores dates lined up down the right margin', () => {
  const items = [];
  for (let i = 0; i < 8; i++) {
    const y = 740 - i * 28;
    items.push(run(`Role ${i}, Company ${i}`, 50, y));
    items.push(run(`Jun 202${i} \u2013 Aug 202${i}`, 470, y, { width: 92 }));
    items.push(run(`Built ${i + 2} fixtures for the shop`, 62, y - 14));
  }
  assert.equal(findColumns(buildLines(items)), null);
});

test('findColumns ignores a grid of short cells', () => {
  const items = [];
  for (let i = 0; i < 12; i++) {
    const y = 740 - i * 14;
    items.push(run(`Skill A${i}`, 50, y), run(`Skill B${i}`, 230, y), run(`Skill C${i}`, 410, y));
  }
  assert.equal(findColumns(buildLines(items)), null);
});

test('findColumns ignores a single column and a nearly empty page', () => {
  const column = Array.from({ length: 30 }, (_, i) => run(`Line ${i} of a resume that runs most of the way across the page width`, 50, 740 - i * 14));
  assert.equal(findColumns(buildLines(column)), null);
  assert.equal(findColumns(buildLines(column.slice(0, 4))), null);
});

test('readingOrder counts the places where stored order moves back up the page', () => {
  const inOrder = buildLines([run('Name', 50, 730), run('Experience', 50, 700), run('Built a jig', 50, 686), run('Education', 50, 660)]);
  assert.deepEqual(readingOrder(inOrder), { lines: 4, jumps: 0, examples: [] });

  const shuffled = buildLines([run('Education', 50, 660), run('Experience', 50, 700), run('Built a jig', 50, 686), run('Name', 50, 730)]);
  const report = readingOrder(shuffled);
  assert.equal(report.jumps, 2);
  assert.deepEqual(report.examples[0], { line: 'Experience', storedAfter: 'Education' });
});

test('readingOrder treats a date drawn after its line as part of that line', () => {
  const lines = buildLines([run('Intern, Northwind', 50, 700), run('Built a jig', 62, 686), run('Wrote a guide', 62, 672), run('May 2025', 480, 700)]);
  assert.equal(readingOrder(lines).jumps, 0);
});
