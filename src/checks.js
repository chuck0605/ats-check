// The checks. Each one looks at the extracted text for a single way that
// reading a resume PDF goes wrong, and reports what it found in plain words.

import { buildLines, findColumns, readingOrder, storedLines } from './layout.js';

/**
 * @typedef {'pass'|'info'|'warn'|'fail'} Status
 *
 * @typedef {object} CheckResult
 * @property {string} id
 * @property {string} title
 * @property {Status} status
 * @property {string} summary   One sentence.
 * @property {string[]} details Evidence: what was found and why it matters.
 * @property {string|null} fix  What to change. Null when nothing needs changing.
 */

const plural = (count, word, many = `${word}s`) => (count === 1 ? word : many);
const quote = (text, limit = 80) => `"${text.length > limit ? `${text.slice(0, limit - 1)}\u2026` : text}"`;
const list = (items) => new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(items);

/** Text as a forgiving parser would see it: ligatures expanded, odd spaces made plain. */
export function plain(text) {
  return text.normalize('NFKC').replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, ' ');
}

const LIGATURE = /[\ufb00-\ufb06]/;
const LIGATURE_ALL = /[\ufb00-\ufb06]/g;

function checkTextLayer(pdf) {
  const id = 'text-layer';
  const title = 'Text layer';
  const counts = pdf.pages.map((page) => page.items.reduce((sum, item) => sum + item.str.replace(/\s/g, '').length, 0));
  const total = counts.reduce((sum, count) => sum + count, 0);
  const emptyPages = pdf.pages.filter((_, index) => counts[index] < 30).map((page) => page.number);
  const exportAdvice = 'Export the resume from the program you wrote it in (Save as PDF or Export to PDF). Do not scan it or print it to an image.';

  if (emptyPages.length === pdf.pages.length) {
    const covered = Math.round(Math.max(...pdf.pages.map((page) => page.imageCoverage)) * 100);
    return {
      id,
      title,
      status: 'fail',
      summary: 'No selectable text. Software has nothing to read.',
      details: [covered > 0 ? `Images cover ${covered}% of the page, so this looks like a scan or a picture of a resume.` : 'The file has pages but no text on them.'],
      fix: exportAdvice,
    };
  }
  if (emptyPages.length > 0) {
    return {
      id,
      title,
      status: 'warn',
      summary: `${plural(emptyPages.length, 'Page')} ${list(emptyPages.map(String))} ${plural(emptyPages.length, 'has', 'have')} no selectable text.`,
      details: ['Anything on those pages is invisible to a parser.'],
      fix: exportAdvice,
    };
  }

  const invisible = pdf.pages.reduce((sum, page) => sum + page.invisibleChars, 0);
  const scanned = pdf.pages.some((page) => page.imageCoverage > 0.5);
  if (invisible > 0.5 * total && scanned) {
    return {
      id,
      title,
      status: 'warn',
      summary: 'The text is an invisible layer over a scanned image.',
      details: ['A parser reads that layer, including any mistakes the text recognition made. You cannot see those mistakes on the page.'],
      fix: exportAdvice,
    };
  }
  if (invisible > 20) {
    return {
      id,
      title,
      status: 'warn',
      summary: `${invisible.toLocaleString('en-US')} characters are invisible on the page but present in the text.`,
      details: ['A parser reads them. A person looking at the page does not.'],
      fix: 'Remove the hidden text, or make it visible.',
    };
  }
  return { id, title, status: 'pass', summary: `${total.toLocaleString('en-US')} characters of selectable text.`, details: [], fix: null };
}

function checkLigatures(pdf, rawText) {
  const id = 'ligatures';
  const title = 'Ligatures';
  const words = [...new Set(rawText.split(/\s+/).filter((word) => LIGATURE.test(word)))];
  if (words.length === 0) {
    return { id, title, status: 'pass', summary: 'No ligature characters. Every letter is stored as its own character.', details: [], fix: null };
  }
  const count = (rawText.match(LIGATURE_ALL) ?? []).length;
  const example = words[0].replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
  const producer = `${pdf.info.producer ?? ''} ${pdf.info.creator ?? ''}`;
  const fix = /tex/i.test(producer)
    ? 'Add these two lines to the LaTeX preamble and rebuild: \\input{glyphtounicode} and \\pdfgentounicode=1'
    : 'Turn off ligatures in the font or export settings of the program you used, then export again.';
  return {
    id,
    title,
    status: 'warn',
    summary: `${count} ligature ${plural(count, 'character')} in ${words.length} ${plural(words.length, 'word')}, such as ${quote(example)}.`,
    details: [
      `In ${quote(example)} two or three letters are stored as one joined character. A search for ${quote(plain(example))} only matches if the parser splits it back into letters.`,
      'Some parsers do that and some do not.',
      `Affected: ${words.slice(0, 8).map((word) => word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')).join(', ')}${words.length > 8 ? ', \u2026' : ''}`,
    ],
    fix,
  };
}

const UNREADABLE = /[\ue000-\uf8ff\ufffd]|[\udb80-\udbff][\udc00-\udfff]/gu;

function checkUnreadable(pdf) {
  const id = 'unreadable-characters';
  const title = 'Characters';
  const items = pdf.pages.flatMap((page) => page.items);
  const total = items.reduce((sum, item) => sum + item.str.replace(/\s/g, '').length, 0) || 1;

  // A symbol that sits alone in its own run is decoration: a list bullet or
  // an icon. Word and LibreOffice draw bullets with a symbol font, so the
  // same shape repeated down the page is a bullet and needs no comment.
  // Symbols mixed into a run of words are different. That is text gone wrong.
  const alone = new Map();
  let mixed = 0;
  for (const item of items) {
    const symbols = item.str.match(UNREADABLE) ?? [];
    if (symbols.length === 0) continue;
    const rest = item.str.replace(UNREADABLE, '').trim();
    if (rest === '' && symbols.length <= 2) {
      for (const symbol of symbols) alone.set(symbol, (alone.get(symbol) ?? 0) + 1);
    } else {
      mixed += symbols.length;
    }
  }
  const icons = [...alone.values()].filter((count) => count === 1).length;
  const fontAdvice = 'Use a standard text font, and export again so the font is embedded with its character table.';

  if (mixed / total > 0.2) {
    return {
      id,
      title,
      status: 'fail',
      summary: `${Math.round((mixed / total) * 100)}% of the characters cannot be read as text.`,
      details: ['The page looks right, but the file does not say which letter each shape stands for. A parser gets symbols instead of words.'],
      fix: fontAdvice,
    };
  }
  if (mixed > 0) {
    return {
      id,
      title,
      status: 'warn',
      summary: `${mixed} ${plural(mixed, 'character')} inside the text cannot be read as ${plural(mixed, 'a letter', 'letters')}.`,
      details: ['These are shapes with no letter behind them, mixed in with words. A font embedded without its character table causes this.'],
      fix: fontAdvice,
    };
  }
  if (icons > 0) {
    return {
      id,
      title,
      status: 'info',
      summary: `${icons} ${plural(icons, 'icon')} drawn with an icon font. Harmless when the text beside each one says the same thing.`,
      details: [],
      fix: null,
    };
  }
  return { id, title, status: 'pass', summary: 'No unreadable characters in the text.', details: [], fix: null };
}

const SPACED_WORD = /^(?:\p{L} ){3,}\p{L}$/u;
const SPACED_RUN = /(?<![\p{L}\p{N}])(?:\p{L} ){3,}\p{L}(?![\p{L}\p{N}])/gu;

/**
 * Find words stored with a space between every letter, the result of wide
 * letter spacing. Returns the line's text with those words closed up, and the
 * words themselves as stored.
 */
export function closeUpSpacedWords(line) {
  const spaced = [];
  const pieces = line.items.map((item) =>
    plain(item.str)
      .split(/ {2,}/)
      .map((part) => {
        const word = part.trim();
        if (!SPACED_WORD.test(word)) return part;
        spaced.push(word);
        return word.replace(/ /g, '');
      })
      .join(' '),
  );
  if (spaced.length === 0) {
    // Some files store every letter as its own run. Then only the joined line shows the pattern.
    const whole = plain(line.text);
    const runs = whole.match(SPACED_RUN) ?? [];
    if (runs.length > 0) {
      return { text: whole.replace(SPACED_RUN, (run) => run.replace(/ /g, '')), spaced: runs };
    }
  }
  return { text: pieces.join(' ').replace(/\s+/g, ' ').trim(), spaced };
}

function checkLetterSpacing(lines) {
  const id = 'letter-spacing';
  const title = 'Letter spacing';
  const unique = [...new Set(lines.flatMap((line) => closeUpSpacedWords(line).spaced))];
  if (unique.length === 0) {
    return { id, title, status: 'pass', summary: 'No words broken apart by letter spacing.', details: [], fix: null };
  }
  const example = unique[0];
  const letters = example.replace(/ /g, '');
  return {
    id,
    title,
    status: 'warn',
    summary: `${unique.length} ${plural(unique.length, 'word')} stored with a space between every letter, such as ${quote(example)}.`,
    details: [
      `Read as text, that is ${letters.length} separate letters, not the word ${quote(letters)}.`,
      `Affected: ${unique.slice(0, 6).map((entry) => quote(entry)).join(', ')}${unique.length > 6 ? ', \u2026' : ''}`,
    ],
    fix: 'Remove the extra letter spacing (tracking) from those words. Use a larger or bolder font for emphasis instead.',
  };
}

function checkColumns(pageLayouts) {
  const id = 'columns';
  const title = 'Columns';
  const split = pageLayouts.filter((layout) => layout.columns !== null);
  if (split.length === 0) return { id, title, status: 'pass', summary: 'One column.', details: [], fix: null };
  const mixed = split.flatMap((layout) => layout.columns.mixedLines).slice(0, 3);
  const alternating = split.flatMap((layout) => layout.columns.alternatingLines).slice(0, 4);
  const pages = split.map((layout) => String(layout.page.number));
  const evidence = [];
  if (mixed.length > 0) {
    evidence.push('Read straight across, these come out as single lines:', ...mixed.map((line) => `  ${quote(line, 110)}`));
  } else if (alternating.length > 0) {
    evidence.push('Read down the page, the two columns take turns line by line:', ...alternating.map((line) => `  ${quote(line, 110)}`));
  }
  return {
    id,
    title,
    status: 'warn',
    summary: `Text sits in side-by-side columns${pageLayouts.length > 1 ? ` on ${plural(pages.length, 'page')} ${list(pages)}` : ''}.`,
    details: [
      'Parsers do not agree on how to read columns. Some read one column and then the other. Some read straight across the page.',
      ...evidence,
    ],
    fix: 'Use one column. Give skills and contact details their own sections above or below your experience.',
  };
}

function checkReadingOrder(pageLayouts) {
  const id = 'reading-order';
  const title = 'Reading order';
  const checked = pageLayouts.filter((layout) => layout.columns === null && layout.lines.length > 0);
  if (checked.length === 0) {
    return { id, title, status: 'info', summary: 'Not checked, because every page has columns.', details: [], fix: null };
  }
  const reports = checked.map((layout) => readingOrder(layout.lines));
  const jumps = reports.reduce((sum, report) => sum + report.jumps, 0);
  const lines = reports.reduce((sum, report) => sum + report.lines, 0);
  if (jumps < 2 || (jumps < 3 && jumps / lines <= 0.08)) {
    return { id, title, status: 'pass', summary: `Stored in the order it reads, top to bottom (${lines} lines).`, details: [], fix: null };
  }
  const examples = reports.flatMap((report) => report.examples).slice(0, 3);
  return {
    id,
    title,
    status: 'warn',
    summary: `The file stores text out of order in ${jumps} places.`,
    details: [
      'A parser that follows the stored order reads these lines in the wrong place:',
      ...examples.map((example) => `  ${quote(example.line, 60)} comes after ${quote(example.storedAfter, 60)}, which is lower on the page.`),
    ],
    fix: 'This usually comes from text boxes or from editing the PDF directly. Rebuild the page as normal flowing text and export again.',
  };
}

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const EMAIL_SPLIT = /[A-Za-z0-9._%+-]+ ?@ ?[A-Za-z0-9-]+(?: ?\. ?[A-Za-z0-9-]+)* ?\. ?[A-Za-z]{2,}/g;
const PHONE = /(?<![\d/.-])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}(?![\d/-])/g;
const LINKEDIN = /linkedin\.com\/in\/[A-Za-z0-9\-_%]+/i;
const GITHUB = /github\.com\/[A-Za-z0-9-]+/i;

function checkContact(pdf, text) {
  const id = 'contact';
  const title = 'Contact details';
  const emails = [...new Set(text.match(EMAIL) ?? [])];
  const phones = (text.match(PHONE) ?? []).filter((candidate) => {
    const digits = candidate.replace(/\D/g, '').length;
    return digits >= 10 && digits <= 15;
  });
  const links = pdf.pages.flatMap((page) => page.links);
  const linkedEmails = links.filter((link) => link.toLowerCase().startsWith('mailto:')).map((link) => link.slice(7).split('?')[0]);
  const linkedin = text.match(LINKEDIN)?.[0] ?? null;
  const github = text.match(GITHUB)?.[0] ?? null;

  const found = [];
  if (emails.length > 0) found.push(`Email: ${emails[0]}`);
  if (phones.length > 0) found.push(`Phone: ${phones[0].trim()}`);
  if (linkedin) found.push(`LinkedIn: ${linkedin}`);
  if (github) found.push(`GitHub: ${github}`);
  if (phones.length === 0) found.push('No phone number found in the text.');

  if (emails.length > 0) {
    const values = [emails[0], phones[0]?.trim(), linkedin, github].filter(Boolean);
    return {
      id,
      title,
      status: 'pass',
      summary: `Found ${list(values)}${phones.length === 0 ? '. No phone number' : ''}.`,
      details: [],
      fix: null,
    };
  }

  const split = (text.match(EMAIL_SPLIT) ?? []).find((candidate) => candidate.includes(' '));
  if (split) {
    return {
      id,
      title,
      status: 'warn',
      summary: `The email address is broken up by spaces: ${quote(split)}.`,
      details: ['A parser looking for an email address will not recognize it.', ...found],
      fix: 'Check the spacing and font of the email address, then export again.',
    };
  }
  if (linkedEmails.length > 0) {
    return {
      id,
      title,
      status: 'warn',
      summary: 'The email address is only inside a link, not in the text.',
      details: [`The link points to ${linkedEmails[0]}, but the words on the page do not include it. Many parsers read the words and ignore links.`, ...found],
      fix: 'Write the email address out as text.',
    };
  }
  return {
    id,
    title,
    status: 'fail',
    summary: 'No email address found in the text.',
    details: ['If yours is shown as an icon or an image, a parser cannot see it.', ...found],
    fix: 'Write your email address as plain text near the top of the first page.',
  };
}

// Headings parsers look for, and the wording each one is commonly given.
const SECTIONS = {
  Experience: ['experience', 'work experience', 'professional experience', 'relevant experience', 'employment', 'employment history', 'work history', 'career history', 'internships', 'internship experience', 'research experience', 'engineering experience', 'industry experience'],
  Education: ['education', 'academic background', 'education and training', 'academics', 'academic history'],
  Skills: ['skills', 'technical skills', 'core competencies', 'skills and interests', 'technologies', 'tools', 'technical proficiencies', 'skills and tools', 'languages and tools', 'relevant skills'],
  Projects: ['projects', 'personal projects', 'selected projects', 'academic projects', 'engineering projects', 'side projects', 'technical projects', 'relevant projects'],
  Summary: ['summary', 'professional summary', 'profile', 'objective', 'career objective', 'about', 'about me'],
  Certifications: ['certifications', 'certificates', 'licenses and certifications', 'licenses', 'certifications and licenses'],
  Awards: ['awards', 'honors', 'honours', 'honors and awards', 'awards and honors', 'achievements', 'scholarships', 'awards and achievements'],
  Leadership: ['leadership', 'activities', 'extracurricular activities', 'leadership and activities', 'involvement', 'campus involvement', 'volunteer experience', 'volunteering', 'volunteer work', 'community service', 'leadership experience', 'extracurriculars'],
  Publications: ['publications', 'papers', 'patents', 'publications and patents'],
};
const HEADING_LOOKUP = new Map(Object.entries(SECTIONS).flatMap(([name, phrases]) => phrases.map((phrase) => [phrase, name])));

function headingName(text) {
  const key = plain(text)
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return HEADING_LOOKUP.get(key) ?? null;
}

function checkSections(lines, storedText) {
  const id = 'sections';
  const title = 'Section headings';
  const found = new Set();
  const spaced = new Map();
  for (const line of lines) {
    const text = line.text.trim();
    if (text.length > 48) continue;
    const name = headingName(text);
    if (name) {
      found.add(name);
      continue;
    }
    // "E D U C A T I O N": a heading a person can read and a parser cannot.
    const closed = closeUpSpacedWords(line);
    if (closed.spaced.length > 0) {
      const hidden = headingName(closed.text);
      if (hidden) spaced.set(hidden, text);
    }
  }
  // With columns, reading across glues a heading to the text beside it. The
  // stored order often keeps it on its own line, so look there as well.
  for (const text of storedText.split('\n')) {
    if (text.length > 48) continue;
    const name = headingName(text);
    if (name) found.add(name);
  }
  for (const name of found) spaced.delete(name);

  const names = Object.keys(SECTIONS).filter((name) => found.has(name));
  const missing = ['Experience', 'Education'].filter((name) => !found.has(name));
  const details = [];
  if (names.length > 0) details.push(`Headings found: ${names.join(', ')}`);
  for (const [name, text] of spaced) details.push(`${quote(text)} would be the ${name} heading, but the spaces between its letters hide it.`);

  if (missing.length === 0) {
    return { id, title, status: 'pass', summary: `Found ${list(names)}.`, details: [], fix: null };
  }
  const quoted = missing.map((name) => `"${name}"`);
  return {
    id,
    title,
    status: 'warn',
    summary: `No standard ${missing.join(' or ')} heading found.`,
    details: [
      ...details,
      'Parsers use headings to tell where each part of a resume starts. A heading counts when it is on its own line and uses common wording.',
    ],
    fix: spaced.size > 0
      ? 'Remove the letter spacing from the headings so each one is stored as a word.'
      : `Add a line that says only ${quoted.join(' or ')} above ${plural(missing.length, 'that part', 'those parts')} of the resume.`,
  };
}

const MONTH_NAME = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
const MONTH_YEAR = new RegExp(`\\b${MONTH_NAME}\\.?,? (?:19|20)\\d{2}\\b`, 'g');
const NUMERIC_DATE = /\b(?:0?[1-9]|1[0-2])\/(?:19|20)\d{2}\b/g;
const YEAR = /\b(?:19|20)\d{2}\b/g;
const SEASON = /\b(?:Spring|Summer|Fall|Autumn|Winter) (?:19|20)\d{2}\b/g;
const SHORT_YEAR = /['\u2019]\d{2}\b/g;

function checkDates(text) {
  const id = 'dates';
  const title = 'Dates';
  const monthYear = text.match(MONTH_YEAR) ?? [];
  const numeric = text.match(NUMERIC_DATE) ?? [];
  const years = text.match(YEAR) ?? [];
  const seasons = text.match(SEASON) ?? [];
  const shortYears = text.match(SHORT_YEAR) ?? [];

  if (years.length === 0) {
    const detail = shortYears.length > 0
      ? `Found ${quote(shortYears[0])}, a two-digit year. Parsers look for four digits.`
      : 'Parsers use dates to work out where you worked and for how long.';
    return { id, title, status: 'warn', summary: 'No dates with a four-digit year found.', details: [detail], fix: 'Write dates with a month and a four-digit year, such as May 2025 or 05/2025.' };
  }
  const details = [];
  if (seasons.length > 0) details.push(`${quote(seasons[0])} names a season. A month and year is easier for a parser to place.`);
  if (monthYear.length > 0 && numeric.length > 0) details.push(`Two styles are mixed: ${quote(monthYear[0])} and ${quote(numeric[0])}. One style is easier to read.`);
  const sample = monthYear[0] ?? numeric[0] ?? years[0];
  const withMonth = monthYear.length + numeric.length;
  const summary = withMonth > 0
    ? `${withMonth} ${plural(withMonth, 'date')} with a month and year, such as ${quote(sample)}.`
    : `${years.length} ${plural(years.length, 'year')} found, such as ${quote(sample)}. None has a month.`;
  return { id, title, status: details.length > 0 ? 'info' : 'pass', summary, details, fix: null };
}

function checkProtection(pdf) {
  const id = 'protection';
  const title = 'Copy protection';
  if (!pdf.copyRestricted) return { id, title, status: 'pass', summary: 'No restrictions on reading the text.', details: [], fix: null };
  return {
    id,
    title,
    status: 'warn',
    summary: 'The file is set to block copying text.',
    details: ['Software that honors that setting will not extract anything from the file.'],
    fix: 'Export again with no security or permission settings.',
  };
}

/**
 * Run every check.
 *
 * @param {import('./extract.js').PdfData} pdf
 * @returns {{ checks: CheckResult[], text: { stored: string, visual: string } }}
 */
export function runChecks(pdf) {
  const pageLayouts = pdf.pages.map((page) => {
    const lines = buildLines(page.items);
    return { page, lines, columns: findColumns(lines) };
  });
  const lines = pageLayouts.flatMap((layout) => layout.lines);
  const rawText = pdf.pages.map((page) => page.items.map((item) => item.str).join(' ')).join('\n');
  const visual = pageLayouts.map((layout) => layout.lines.map((line) => line.text).join('\n')).join('\n\n');
  const stored = pdf.pages.map((page) => storedLines(page.items).join('\n')).join('\n\n');

  const textLayer = checkTextLayer(pdf);
  if (textLayer.status === 'fail') {
    // With no text there is nothing for the other checks to look at.
    return { checks: [textLayer, checkProtection(pdf)], text: { stored, visual } };
  }

  return {
    checks: [
      textLayer,
      checkLigatures(pdf, rawText),
      checkUnreadable(pdf),
      checkLetterSpacing(lines),
      checkColumns(pageLayouts),
      checkReadingOrder(pageLayouts),
      // Search both readings for contact details, so one that a reading
      // mangles can still be found in the other.
      checkContact(pdf, plain(`${visual}\n${stored}`)),
      checkSections(lines, plain(stored)),
      checkDates(plain(visual)),
      checkProtection(pdf),
    ],
    text: { stored, visual },
  };
}
