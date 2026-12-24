import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The README quotes real output. These checks fail if the tool stops producing it.

const here = dirname(fileURLToPath(import.meta.url));
const readme = readFileSync(join(here, '..', 'README.md'), 'utf8');
const fixture = (name) => join(here, 'fixtures', `${name}.pdf`);

function cli(...args) {
  return spawnSync(process.execPath, [join(here, '..', 'bin', 'ats-check.js'), '--no-color', ...args], { encoding: 'utf8' }).stdout;
}

test('the opening example is the real report for two-column.pdf', () => {
  const quoted = /```\n\$ ats-check resume\.pdf\n([\s\S]*?)```/.exec(readme)[1];
  const actual = cli(fixture('two-column')).replace('two-column.pdf', 'resume.pdf');
  assert.equal(quoted.trim(), actual.trim());
});

test('the side-by-side text example shows the real first lines of each reading', () => {
  const block = /```\n\$ ats-check --text two-column\.pdf[^\n]*\n([\s\S]*?)```/.exec(readme)[1];
  const rows = block.trimEnd().split('\n').map((row) => [row.slice(0, 43).trim(), row.slice(43).trim()]);
  const stored = cli('--text', fixture('two-column')).split('--- Text in the order the file stores it ---\n')[1].split('\n');
  const visual = cli('--text-visual', fixture('two-column')).split('--- Text top to bottom as it appears ---\n')[1].split('\n');
  assert.deepEqual(rows.map((row) => row[0]), stored.slice(0, rows.length));
  assert.deepEqual(rows.map((row) => row[1]), visual.slice(0, rows.length));
});

test('the job description example is the real note for the clean resume', () => {
  const quoted = /```\n( {2}NOTE {2}Job description terms[\s\S]*?)```/.exec(readme)[1].trimEnd().split('\n');
  const actual = cli('--job', join(here, '..', 'examples', 'job.txt'), fixture('single-column')).split('\n');
  for (const line of quoted) assert.ok(actual.includes(line), `README line not in the output: ${line}`);
});

test('the usage block matches --help', () => {
  const help = cli('--help');
  const quoted = /```\nats-check \[options\] <resume\.pdf \.\.\.>\n\n([\s\S]*?)```/.exec(readme)[1];
  for (const line of quoted.trimEnd().split('\n')) assert.ok(help.includes(line), `not in --help: ${line}`);
});

test('every check named in the README table exists, and none is left out', async () => {
  const { checkPdf } = await import('../src/index.js');
  const report = await checkPdf(new Uint8Array(readFileSync(fixture('single-column'))));
  const titles = report.checks.map((check) => check.title);
  const rows = [...readme.matchAll(/^\| ([A-Z][a-z]+(?: [a-z]+)*) \| /gm)].map((match) => match[1]).filter((name) => name !== 'Check' && name !== 'File');
  assert.deepEqual(rows, titles);
});
