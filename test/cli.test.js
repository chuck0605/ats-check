import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const bin = join(here, '..', 'bin', 'ats-check.js');
const fixture = (name) => join(here, 'fixtures', `${name}.pdf`);

function run(args) {
  const result = spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

test('prints a report and exits 0 for a clean resume', () => {
  const { status, stdout } = run([fixture('single-column')]);
  assert.equal(status, 0);
  assert.match(stdout, /single-column\.pdf {2}1 page, \d+ KB, made with Skia/);
  assert.match(stdout, /PASS {2}Text layer +\d+ characters of selectable text\./);
  assert.match(stdout, /No problems found\.\n/);
  assert.doesNotMatch(stdout, /\u001b\[/);
});

test('warnings exit 0, or 1 with --strict', () => {
  const relaxed = run([fixture('two-column')]);
  assert.equal(relaxed.status, 0);
  assert.match(relaxed.stdout, /WARN {2}Columns +Text sits in side-by-side columns\./);
  assert.match(relaxed.stdout, /Fix: Use one column\./);
  assert.match(relaxed.stdout, /\n1 warning\.\n/);
  assert.equal(run(['--strict', fixture('two-column')]).status, 1);
  assert.equal(run(['--strict', fixture('single-column')]).status, 0);
});

test('failures exit 1', () => {
  const { status, stdout } = run([fixture('image-only')]);
  assert.equal(status, 1);
  assert.match(stdout, /FAIL {2}Text layer +No selectable text\./);
  assert.match(stdout, /\n1 failure\.\n/);
  assert.equal(run([fixture('password')]).status, 1);
});

test('--text and --text-visual print the two readings', () => {
  const stored = run(['--text', fixture('out-of-order')]).stdout;
  assert.match(stored, /--- Text in the order the file stores it ---\nSkills\n/);
  const visual = run(['--text-visual', fixture('out-of-order')]).stdout;
  assert.match(visual, /--- Text top to bottom as it appears ---\nAlex Rivera\n/);
});

test('--json prints one result per file', () => {
  const { status, stdout } = run(['--json', fixture('single-column'), fixture('latex-ligatures')]);
  assert.equal(status, 0);
  const results = JSON.parse(stdout);
  assert.equal(results.length, 2);
  assert.deepEqual(Object.keys(results[0]), ['file', 'checks', 'counts', 'text']);
  assert.equal(results[1].checks.find((check) => check.id === 'ligatures').status, 'warn');
});

test('--job adds the keyword note', () => {
  const { stdout } = run(['--job', join(here, '..', 'examples', 'job.txt'), fixture('single-column')]);
  assert.match(stdout, /NOTE {2}Job description terms +\d+ of the \d+ most prominent terms/);
  assert.match(stdout, /Not in the resume: .*GD&T/);
});

test('exits 2 with a plain message when it cannot run', () => {
  const cases = [
    [[], /No file given/],
    [[join(here, 'missing.pdf')], /Could not read file .*missing\.pdf: no such file/],
    [[join(here, 'cli.test.js')], /cli\.test\.js: Not a readable PDF/],
    [['--job'], /--job needs a file/],
    [['--job', join(here, 'missing.txt'), fixture('single-column')], /Could not read job description/],
    [['--wat'], /Unknown option --wat/],
  ];
  for (const [args, pattern] of cases) {
    const { status, stderr, stdout } = run(args);
    assert.equal(status, 2, args.join(' '));
    assert.match(stderr, pattern);
    assert.equal(stdout, '');
  }
});

test('--help and --version print and exit 0', () => {
  assert.match(run(['--help']).stdout, /^Usage: ats-check/);
  assert.match(run(['--version']).stdout, /^\d+\.\d+\.\d+\n$/);
});
