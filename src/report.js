// Turns a report into text for the terminal.

const LABEL = { pass: 'PASS', info: 'NOTE', warn: 'WARN', fail: 'FAIL' };
const COLOR = { pass: 32, info: 36, warn: 33, fail: 31 };

function size(bytes) {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function count(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * @param {string} fileName
 * @param {import('./index.js').CheckReport} report
 * @param {{ color?: boolean }} [options]
 * @returns {string}
 */
export function formatReport(fileName, report, { color = false } = {}) {
  const paint = (code, text) => (color ? `\u001b[${code}m${text}\u001b[0m` : text);
  const out = [];

  const facts = [];
  if (report.file.pages > 0) facts.push(count(report.file.pages, 'page'));
  facts.push(size(report.file.bytes));
  if (report.file.producer) facts.push(`made with ${report.file.producer}`);
  out.push('', `${paint(1, fileName)}  ${paint(2, facts.join(', '))}`, '');

  const width = Math.max(...report.checks.map((check) => check.title.length));
  for (const check of report.checks) {
    out.push(`  ${paint(COLOR[check.status], LABEL[check.status])}  ${check.title.padEnd(width)}  ${check.summary}`);
    if (check.status === 'pass') continue;
    const indent = ' '.repeat(8);
    for (const detail of check.details) out.push(`${indent}${paint(2, detail)}`);
    if (check.fix) out.push(`${indent}Fix: ${check.fix}`);
    if (check.details.length > 0 || check.fix) out.push('');
  }
  if (out.at(-1) !== '') out.push('');

  const { fail, warn } = report.counts;
  if (fail === 0 && warn === 0) {
    out.push('No problems found.');
  } else {
    const parts = [];
    if (fail > 0) parts.push(count(fail, 'failure'));
    if (warn > 0) parts.push(count(warn, 'warning'));
    out.push(paint(1, `${parts.join(', ')}.`));
  }
  out.push('');
  return out.join('\n');
}
