#!/usr/bin/env node
// Command line entry point: reads arguments and files, prints the report,
// and sets the exit code. The checks themselves are in ../src.

import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

// The PDF reader needs language features that arrived in Node.js 22. Say so
// plainly here, before importing it, instead of failing later with a cryptic error.
if (Number(process.versions.node.split('.')[0]) < 22) {
  process.stderr.write(`ats-check needs Node.js 22 or newer. This is Node.js ${process.versions.node}.\n`);
  process.exit(2);
}

const { PdfError, checkPdf, formatReport } = await import('../src/index.js');

const HELP = `Usage: ats-check [options] <resume.pdf ...>

Reads a resume PDF the way resume-screening software does and reports what
would go wrong: no text layer, ligatures, columns, text stored out of order,
missing contact details or headings.

Options:
      --job <file>   Text file with a job description. Adds a list of its
                     main terms that are, and are not, in the resume.
      --text         Print the text in the order the file stores it
      --text-visual  Print the text top to bottom as it appears on the page
      --json         Print the full result as JSON
      --strict       Exit with an error on warnings too
      --no-color     Plain output
  -v, --version      Print the version
  -h, --help         Print this message

Exit codes: 0 no failures, 1 failures (or warnings with --strict), 2 could not run.
`;

class UsageError extends Error {}

function parseArgs(argv) {
  const options = { files: [], job: null, text: false, textVisual: false, json: false, strict: false, color: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '-h':
      case '--help':
        options.help = true;
        break;
      case '-v':
      case '--version':
        options.version = true;
        break;
      case '--job':
        if (argv[i + 1] === undefined) throw new UsageError('--job needs a file.');
        options.job = argv[++i];
        break;
      case '--text':
        options.text = true;
        break;
      case '--text-visual':
        options.textVisual = true;
        break;
      case '--json':
        options.json = true;
        break;
      case '--strict':
        options.strict = true;
        break;
      case '--no-color':
        options.color = false;
        break;
      case '--color':
        options.color = true;
        break;
      default:
        if (arg.startsWith('-')) throw new UsageError(`Unknown option ${arg}.`);
        options.files.push(arg);
    }
  }
  return options;
}

function read(path, what) {
  try {
    return readFileSync(path);
  } catch (error) {
    throw new UsageError(`Could not read ${what} ${path}: ${error.code === 'ENOENT' ? 'no such file' : error.message}`);
  }
}

async function main(argv) {
  const options = parseArgs(argv);
  if (options.help) {
    process.stdout.write(HELP);
    return 0;
  }
  if (options.version) {
    const pkg = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'));
    process.stdout.write(`${pkg.version}\n`);
    return 0;
  }
  if (options.files.length === 0) throw new UsageError('No file given. Try: ats-check resume.pdf');

  const jobDescription = options.job ? read(options.job, 'job description').toString('utf8') : undefined;
  const useColor = options.color ?? (process.stdout.isTTY === true && !process.env.NO_COLOR);
  const results = [];
  let failures = 0;
  let warnings = 0;

  for (const file of options.files) {
    const bytes = new Uint8Array(read(file, 'file'));
    let report;
    try {
      report = await checkPdf(bytes, { jobDescription });
    } catch (error) {
      if (error instanceof PdfError) throw new UsageError(`${file}: ${error.message}`);
      throw error;
    }
    failures += report.counts.fail;
    warnings += report.counts.warn;
    results.push({ file, ...report });

    if (options.json) continue;
    process.stdout.write(formatReport(basename(file), report, { color: useColor }));
    if (options.text) process.stdout.write(`--- Text in the order the file stores it ---\n${report.text.stored}\n\n`);
    if (options.textVisual) process.stdout.write(`--- Text top to bottom as it appears ---\n${report.text.visual}\n\n`);
  }

  if (options.json) process.stdout.write(`${JSON.stringify(results, null, 2)}\n`);
  if (failures > 0) return 1;
  if (options.strict && warnings > 0) return 1;
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`ats-check: ${error.message}\n`);
    process.exitCode = 2;
  } else {
    throw error;
  }
}
