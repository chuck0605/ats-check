// Optional: compare a resume against a job description by plain word match.
// It finds the terms a job description repeats and says which ones the resume
// text contains. It knows nothing about meaning, and says so in its output.

import { plain } from './checks.js';

// Words that carry no skill: ordinary English plus the stock phrases of job ads.
const STOPWORDS = new Set(`
a about above across after again against all also am an and any are as at be because been before being
below between both but by can could did do does doing down during each either else every few for from
further had has have having he her here hers him his how however i if in into is it its itself just
may me might more most must my no nor not now of off on once one only or other our ours out over own
per same shall she should so some such than that the their theirs them then there these they this those
through to too under until up upon us very was we were what when where which while who whom why will
with within without would you your yours yourself
ability able accommodation accommodations across applicant applicants application applications apply
applying area areas based benefit benefits best candidate candidates career company company's
compensation competitive culture currently day days degree demonstrated description desired diverse
diversity duties eeo e.g eg eligible employee employees employer employment ensure environment equal
equivalent etc excellent experience experienced expertise field full-time fully good great help high
highly hire hiring hour hours i.e ideal include included includes including individual individuals
industry join job knowledge level like location looking make making member members minimum mission
month months must need needed needs new offer offers opportunities opportunity other others part
part-time pay people plus position positions preferred proficiency proficient program provide provided
provides providing qualification qualifications qualified range related relevant require required
requirement requirements requires responsibilities responsibility responsible role roles salary seeking
similar skill skills status strong success successful team teams time title understanding use used
using variety various want week weeks well work working works year years
`.split(/\s+/).filter(Boolean));

// Names of common tools and methods that are written with one capital letter,
// so they look like any other word when they start a sentence.
const KNOWN_NAMES = new Set(`
abaqus access agile airflow angular ansible ansys arduino azure bash confluence creo django docker excel
figma flask fusion git go hadoop illustrator inventor java jenkins jira kafka kanban kotlin kubernetes
lean linux looker matlab minitab notion oracle outlook pandas perl photoshop postgres python react redis
revit ruby rust salesforce scala scrum simulink slack snowflake spark swift tableau terraform visio vue
windows word workday
`.split(/\s+/).filter(Boolean));

const TOKEN = /[A-Za-z0-9][A-Za-z0-9+#./&-]*[A-Za-z0-9+#]|[A-Za-z0-9]/g;

function tokenize(line) {
  const tokens = [];
  for (const match of line.matchAll(TOKEN)) {
    const original = match[0].replace(/\.+$/, '');
    if (original === '' || /^\d[\d.,/-]*$/.test(original)) {
      tokens.push(null);
      continue;
    }
    tokens.push({ original, lower: original.toLowerCase(), index: match.index });
  }
  return tokens;
}

function isKeyword(token) {
  return token != null && token.lower.length >= 2 && !STOPWORDS.has(token.lower);
}

// Written like a name whatever its position: "SolidWorks", "C++", "GD&T", "CNC".
function looksSpecific(original) {
  return /[A-Z].*[A-Z]|[0-9+#/&]/.test(original);
}

/**
 * Pick the terms a job description leans on: names of tools and methods,
 * and ordinary words it repeats.
 *
 * @param {string} jobText
 * @param {{ limit?: number }} [options]
 * @returns {Array<{ term: string, count: number }>} Most prominent first.
 */
export function extractTerms(jobText, { limit = 25 } = {}) {
  const seen = new Map();
  let position = 0;
  const note = (key, display, specific, weight) => {
    const entry = seen.get(key) ?? { term: display, count: 0, specific: false, weight, first: position++ };
    entry.count++;
    // Prefer the spelling from a place where the word was clearly a name.
    if (specific && !entry.specific) entry.term = display;
    entry.specific ||= specific;
    seen.set(key, entry);
  };

  // Phrases do not run across punctuation or line breaks.
  for (const chunk of plain(jobText).split(/[\n\r.,;:()[\]{}!?|\u2022\u00b7\u2013\u2014]+(?:\s|$)|\s[-*]\s/)) {
    const tokens = tokenize(chunk);
    const words = tokens.filter((token) => token !== null && token.lower.length >= 4);
    // In a heading every word is capitalized, so a capital there means nothing.
    const isHeading = words.length > 0 && words.every((token) => /^[A-Z]/.test(token.original));
    // A capital in the middle of a sentence marks a name. At the start it does
    // not, unless the word is a name we know.
    const isName = (token, index) =>
      looksSpecific(token.original) ||
      (/^[A-Z]/.test(token.original) && !isHeading && index > 0) ||
      KNOWN_NAMES.has(token.lower);

    // Names keep their capitals. Ordinary words are shown in lowercase.
    const shown = (token, index) => (isName(token, index) ? token.original : token.lower);

    tokens.forEach((token, index) => {
      if (!isKeyword(token)) return;
      note(token.lower, shown(token, index), isName(token, index), 1);
      const next = tokens[index + 1];
      if (isKeyword(next)) {
        const bothNames = isName(token, index) && isName(next, index + 1);
        note(`${token.lower} ${next.lower}`, `${shown(token, index)} ${shown(next, index + 1)}`, bothNames, 1.4);
      }
    });
  }

  const scored = [...seen.entries()].map(([key, entry]) => ({
    key,
    ...entry,
    score: entry.count * entry.weight * (entry.specific ? 2 : 1),
  }));
  // A single mention of an ordinary word says little about the job.
  const kept = scored.filter((entry) => entry.count > 1 || entry.specific);
  kept.sort((a, b) => b.score - a.score || a.first - b.first);

  // A phrase stands in for its words when it accounts for every use of them.
  const coveredBy = (entry, others) =>
    !entry.key.includes(' ') && others.some((other) => other !== entry && other.key.split(' ').includes(entry.key) && other.count >= entry.count);
  const chosen = [];
  for (const entry of kept) {
    if (chosen.length >= limit) break;
    if (coveredBy(entry, kept)) continue;
    chosen.push(entry);
  }
  return chosen.map(({ term, count }) => ({ term, count }));
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function variants(word) {
  const forms = new Set([word]);
  if (word.endsWith('ies')) forms.add(`${word.slice(0, -3)}y`);
  else if (word.endsWith('es')) forms.add(word.slice(0, -2));
  if (word.endsWith('s')) forms.add(word.slice(0, -1));
  else forms.add(`${word}s`);
  if (word.endsWith('y')) forms.add(`${word.slice(0, -1)}ies`);
  return [...forms].filter((form) => form.length > 0);
}

/**
 * Report which terms appear in the resume text. Matching ignores case and
 * allows a plural for a singular. It does not know synonyms or abbreviations.
 *
 * @param {Array<{ term: string, count: number }>} terms
 * @param {string} resumeText
 * @returns {{ matched: string[], missing: string[] }}
 */
export function matchTerms(terms, resumeText) {
  const haystack = plain(resumeText).toLowerCase();
  const matched = [];
  const missing = [];
  for (const { term } of terms) {
    const words = term.toLowerCase().split(' ');
    const last = words.pop();
    const head = words.map(escapeRegExp).join('\\s+');
    const tail = `(?:${variants(last).map(escapeRegExp).join('|')})`;
    const pattern = new RegExp(`(?<![a-z0-9+#&])${head ? `${head}\\s+` : ''}${tail}(?![a-z0-9+#&])`);
    (pattern.test(haystack) ? matched : missing).push(term);
  }
  return { matched, missing };
}

/**
 * Build the keyword check shown in the report.
 *
 * @param {string} jobText
 * @param {string} resumeText
 * @returns {import('./checks.js').CheckResult}
 */
export function checkKeywords(jobText, resumeText) {
  const id = 'keywords';
  const title = 'Job description terms';
  const terms = extractTerms(jobText);
  if (terms.length === 0) {
    return { id, title, status: 'info', summary: 'The job description has no repeated or specific terms to compare.', details: [], fix: null };
  }
  const { matched, missing } = matchTerms(terms, resumeText);
  const details = [];
  if (missing.length > 0) details.push(`Not in the resume: ${missing.join(', ')}`);
  if (matched.length > 0) details.push(`In the resume: ${matched.join(', ')}`);
  details.push('This is a plain word match. It does not know that two different words can mean the same thing, so read the list before acting on it.');
  return {
    id,
    title,
    status: 'info',
    summary: `${matched.length} of the ${terms.length} most prominent terms in the job description appear in the resume.`,
    details,
    fix: null,
  };
}
