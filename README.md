# ats-check

Shows what a resume PDF looks like to the software that reads it.

Most companies run resumes through an applicant tracking system (ATS) before a person sees them. The first thing that software does is pull the text out of your PDF. A resume can look perfect on screen and still come out of that step scrambled, missing words, or empty. `ats-check` runs the same kind of extraction on your file and tells you what went wrong and how to fix it.

It runs on your machine. The PDF is not uploaded anywhere.

```
$ ats-check resume.pdf

resume.pdf  1 page, 36 KB, made with Skia/PDF m159

  PASS  Text layer        814 characters of selectable text.
  PASS  Ligatures         No ligature characters. Every letter is stored as its own character.
  PASS  Characters        No unreadable characters in the text.
  PASS  Letter spacing    No words broken apart by letter spacing.
  WARN  Columns           Text sits in side-by-side columns.
        Parsers do not agree on how to read columns. Some read one column and then the other. Some read straight across the page.
        Read straight across, these come out as single lines:
          "Raleigh, NC minutes to 5"
          "SolidWorks Wrote a setup guide that the second shift adopted for all 4 drill stations"
          "Laser cutting Keep 6 printers running with a weekly maintenance checklist"
        Fix: Use one column. Give skills and contact details their own sections above or below your experience.

  NOTE  Reading order     Not checked, because every page has columns.
  PASS  Contact details   Found alex.rivera@example.com and (555) 010-0199.
  PASS  Section headings  Found Experience, Education, Skills, and Projects.
  PASS  Dates             5 dates with a month and year, such as "May 2025".
  PASS  Copy protection   No restrictions on reading the text.

1 warning.
```

That is the real output for [`test/fixtures/two-column.pdf`](test/fixtures/two-column.pdf).

## Why this is worth checking

The same PDF reads differently depending on which library pulls the text out. These are results from three widely used extractors on the files in [`test/fixtures`](test/fixtures), run with pdfminer.six 20260107, pypdf 6.21.4, and pdftotext 24.02.0:

| File | pdfminer.six | pypdf | pdftotext |
| --- | --- | --- | --- |
| `latex-ligatures.pdf` | "Certified" is not found. The file stores "fi" as one character. | Not found, same reason. | Found. It converts the character back. |
| `two-column.pdf` | Starts with the main column: "EXPERIENCE". The name comes later. | Starts with the sidebar: "Alex Rivera". | Sidebar first by default. With `-layout`, both columns on one line. |
| `letter-spaced.pdf` | Name reads "A L E X   R I V E R A". | Same. | Name reads "ALEX RIVERA", but the heading reads "E XP E RI E NCE". |

You cannot know which extractor a given company's system uses. You can make a file that all of them read the same way, and that is what the checks are for.

## Install

You need Node.js 22 or newer.

Run it without installing:

```sh
npx github:chuck0605/ats-check resume.pdf
```

Or add it to a project:

```sh
npm install --save-dev github:chuck0605/ats-check
npx ats-check resume.pdf
```

## Usage

```
ats-check [options] <resume.pdf ...>

      --job <file>   Text file with a job description. Adds a list of its
                     main terms that are, and are not, in the resume.
      --text         Print the text in the order the file stores it
      --text-visual  Print the text top to bottom as it appears on the page
      --json         Print the full result as JSON
      --strict       Exit with an error on warnings too
      --no-color     Plain output
```

Exit codes: `0` when nothing failed, `1` when a check failed (or warned, with `--strict`), `2` when the tool could not run.

## What it checks

| Check | What it looks for | Why it matters |
| --- | --- | --- |
| Text layer | Pages with no selectable text, text hidden behind a scanned image, invisible text | A picture of a resume has nothing to read. |
| Ligatures | Letter pairs like "fi" and "fl" stored as one joined character | "certified" stops matching a search for "certified". Common in LaTeX files. |
| Characters | Shapes with no letter behind them, mixed in with words: a font embedded without its character table | The page looks right and the text comes out as symbols. List bullets and icons are not counted. |
| Letter spacing | Words stored as "E X P E R I E N C E" | Wide tracking on a heading turns one word into single letters. |
| Columns | Two blocks of running text side by side | Extractors disagree on the order, and some glue the columns together line by line. |
| Reading order | Text stored in a different order than it appears | Text boxes and edited PDFs can store the name last and the skills first. |
| Contact details | An email address and phone number as plain text | An address behind an icon or inside a link is not in the text. |
| Section headings | Lines that say Experience, Education, Skills, and so on | Parsers use headings to split a resume into parts. |
| Dates | Dates with a four-digit year | "Summer '24" is harder to place than "Jun 2024". |
| Copy protection | A file set to forbid copying text, or locked with a password | Software that honors the setting reads nothing. |

A check that passes prints one line. A check that does not pass prints what it found, why it matters, and what to change.

Three things can look like columns and are not flagged: dates lined up down the right margin, dates in a narrow column on the left, and a grid of short cells such as a skills table.

### The LaTeX fix

If the Ligatures check fires on a file made with pdfLaTeX, add these two lines to the preamble and rebuild:

```latex
\input{glyphtounicode}
\pdfgentounicode=1
```

TeX Live 2023 turns this on by default. Older installations may not. [`latex-ligatures.pdf`](test/fixtures/latex-ligatures.pdf) and [`latex-ligatures-fixed.pdf`](test/fixtures/latex-ligatures-fixed.pdf) are the same resume without and with the fix.

## See the text for yourself

A parser can read a PDF two ways: in the order the file stores the text, or top to bottom by position. `--text` prints the first and `--text-visual` prints the second. For a clean single-column resume they are identical. For the two-column example they are not (the two outputs are shown side by side here):

```
$ ats-check --text two-column.pdf          $ ats-check --text-visual two-column.pdf
Alex Rivera                                EXPERIENCE
alex.rivera@example.com                    Alex Rivera
(555) 010-0199                             Manufacturing Intern, Northwind Fabrication
Raleigh, NC                                alex.rivera@example.com
SKILLS                                     May 2025 – Aug 2025
SolidWorks                                 (555) 010-0199
```

If the two differ for your resume, some system somewhere is reading it in an order you did not intend.

## Compare with a job description

```sh
ats-check --job posting.txt resume.pdf
```

This adds one note to the report: the main terms in the posting (names of tools and methods, and words it repeats) split into the ones your resume contains and the ones it does not.

```
  NOTE  Job description terms  8 of the 16 most prominent terms in the job description appear in the resume.
        Not in the resume: Manufacturing Engineering, GD&T, CNC machines, support, PDM, analysis, lean, Excel
        In the resume: Manufacturing, Engineering, SolidWorks, Mechanical Engineering, fixtures, setup, AutoCAD, Python
```

It is a plain word match. It allows a plural for a singular and ignores capitals. It does not know that two different words can mean the same thing, so read the list before acting on it. It never changes the exit code.

## Use it in CI

If you build your resume from source, this stops a broken PDF from being published:

```yaml
- uses: actions/setup-node@v7
  with:
    node-version: 22
- run: npx github:chuck0605/ats-check --strict resume.pdf
```

## Use it from code

```js
import { readFile } from 'node:fs/promises';
import { checkPdf } from 'ats-check';

const report = await checkPdf(await readFile('resume.pdf'));

for (const check of report.checks) {
  console.log(check.status, check.title, check.summary);
}
console.log(report.counts); // { pass, info, warn, fail }
console.log(report.text.stored); // the text in the file's own order
```

Each check has `id`, `title`, `status` (`pass`, `info`, `warn`, or `fail`), `summary`, `details`, and `fix`. Pass `{ jobDescription: '...' }` as a second argument to add the keyword note. A file that is not a PDF rejects with a `PdfError`. A password-protected PDF resolves with a failed check, because that is a finding about the resume.

## What it does not do

- It does not know how any one company's system behaves, and it gives no score. It checks for the causes of bad text extraction that are common to all of them.
- It does not read images. A scanned resume fails the first check and stops there.
- It cannot see text hidden by color, such as white text on a white page.
- Section headings and dates are recognized in English only.
- It reads PDFs. Convert a Word file to PDF first.

## Other tools

You may not need this one.

- [Reactive Resume](https://docs.rxresu.me/guides/using-the-ats-checker) has an ATS checker that runs in the browser and shows the text a parser gets out of your PDF.
- `pdftotext -layout resume.pdf -`, from Poppler, prints a PDF's text with nothing to install beyond Poppler itself.

`ats-check` is for when you want the cause named and the fix spelled out, both readings of the file side by side, or a check that can fail a build.

## How it works

Text extraction uses [unpdf](https://github.com/unjs/unpdf), which wraps Mozilla's [PDF.js](https://mozilla.github.io/pdf.js/). `ats-check` asks it for every run of text with its position and its place in the file's own order, with character clean-up turned off so that ligatures and odd characters stay visible. Everything after that is geometry: grouping runs into lines, looking for a vertical strip that no text crosses, and comparing stored order with position. The code is in [`src/layout.js`](src/layout.js) and [`src/checks.js`](src/checks.js).

## Contributing

Issues and pull requests are welcome. The most useful report is a PDF that the tool gets wrong, in either direction. Remove anything personal from it first.

- `npm install`, then `npm test`. The tests read the PDFs in [`test/fixtures`](test/fixtures).
- Layout rules are tested with made-up page content in `test/layout.test.js` and `test/checks.test.js`, so a new case does not need a new PDF.
- `npm run fixtures` rebuilds the PDFs. See [`test/fixtures/README.md`](test/fixtures/README.md) for what it needs.

## Related

- [resume-lint](https://github.com/chuck0605/resume-lint) checks the wording: weak bullets, mixed tense, filler, missing numbers.
- [jsonresume-theme-dense](https://github.com/chuck0605/jsonresume-theme-dense) is a JSON Resume theme whose sample PDF passes every check here.

## License

[MIT](LICENSE)

Built with Claude.
