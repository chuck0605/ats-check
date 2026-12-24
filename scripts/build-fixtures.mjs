// Rebuilds the PDFs in test/fixtures. The PDFs are committed, so the tests
// never need this script. Run it only to add or change a fixture:
//
//   npm install
//   node scripts/build-fixtures.mjs
//
// It needs these on the PATH: google-chrome (or set CHROME), pdflatex,
// pdftoppm, and qpdf. Every resume in here is made up.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'test', 'fixtures');
const work = mkdtempSync(join(tmpdir(), 'ats-check-fixtures-'));
const chrome = process.env.CHROME ?? 'google-chrome';

function htmlToPdf(name, html) {
  const source = join(work, `${name}.html`);
  writeFileSync(source, html);
  execFileSync(
    chrome,
    ['--headless', '--disable-gpu', '--no-sandbox', '--disable-background-networking', '--disable-component-update', '--no-first-run', '--no-pdf-header-footer', `--print-to-pdf=${join(out, `${name}.pdf`)}`, pathToFileURL(source).href],
    { stdio: 'ignore' },
  );
}

function texToPdf(name, tex) {
  writeFileSync(join(work, `${name}.tex`), tex);
  execFileSync('pdflatex', ['-interaction=batchmode', `-output-directory=${work}`, join(work, `${name}.tex`)], { stdio: 'ignore' });
  writeFileSync(join(out, `${name}.pdf`), readFileSync(join(work, `${name}.pdf`)));
}

const page = (style, body) => `<!doctype html><html><head><meta charset="utf-8"><title>Alex Rivera</title><style>${style}</style></head><body>${body}</body></html>`;

const BASE = `
@page { size: letter; margin: 0.6in; }
body { font: 10.5pt/1.35 Arial, Helvetica, sans-serif; margin: 0; }
h1 { font-size: 20pt; margin: 0; }
h2 { font-size: 11pt; border-bottom: 1px solid #000; margin: 10pt 0 4pt; text-transform: uppercase; }
.row { display: flex; justify-content: space-between; }
ul { margin: 2pt 0 6pt 16pt; padding: 0; }
p { margin: 0; }
table { border-collapse: collapse; width: 100%; }
td { vertical-align: top; padding: 1pt 6pt 1pt 0; }`;

const HEADER = `<h1>Alex Rivera</h1>
<p>alex.rivera@example.com | (555) 010-0199 | <a href="https://www.linkedin.com/in/alexrivera">linkedin.com/in/alexrivera</a> | Raleigh, NC</p>`;

const JOBS = [
  ['Manufacturing Intern, Northwind Fabrication', 'May 2025 \u2013 Aug 2025', [
    'Redesigned a drill fixture in SolidWorks, cutting setup time from 14 minutes to 5',
    'Inspected 200 incoming parts a week against drawings and filed 30 defect reports',
    'Wrote a setup guide that the second shift adopted for all 4 drill stations',
  ]],
  ['Shop Assistant, Riverbend Makerspace', 'Sep 2024 \u2013 Present', [
    'Train 12 new members a month on the laser cutter and the 3D printers',
    'Keep 6 printers running with a weekly maintenance checklist',
  ]],
];
const PROJECT = ['Belt-Driven Lift', 'Jan 2025 \u2013 May 2025', [
  'Designed a belt-driven lift rated for 75 lb and ran 40 load cycles without a failure',
  'Machined the motor mount on a manual mill and welded the frame',
]];
const SKILLS = ['SolidWorks', 'AutoCAD', 'Python', 'C++', 'Laser cutting', '3D printing', 'Manual mill'];

const entry = ([title, dates, bullets]) =>
  `<div class="row"><strong>${title}</strong><span>${dates}</span></div><ul>${bullets.map((b) => `<li>${b}</li>`).join('')}</ul>`;

// --- A clean single-column resume: the baseline every check should pass. ---
htmlToPdf('single-column', page(BASE, `${HEADER}
<h2>Experience</h2>${JOBS.map(entry).join('')}
<h2>Projects</h2>${entry(PROJECT)}
<h2>Education</h2><div class="row"><strong>State University, B.S. Mechanical Engineering</strong><span>Aug 2024 \u2013 May 2028</span></div>
<h2>Skills</h2><p>${SKILLS.join(', ')}</p>`));

// --- A sidebar on the left and the main text on the right. ---
const stacked = ([title, dates, bullets]) => `<p><strong>${title}</strong><br>${dates}</p><ul>${bullets.map((b) => `<li>${b}</li>`).join('')}</ul>`;
htmlToPdf('two-column', page(`${BASE} h2 { border: 0; } .wrap { display: grid; grid-template-columns: 2.1in 1fr; gap: 0.3in; } .side { background: #eef2f6; padding: 10pt; } p { margin: 0 0 3pt; }`, `<div class="wrap">
<div class="side"><h1>Alex Rivera</h1><p>alex.rivera@example.com</p><p>(555) 010-0199</p><p>Raleigh, NC</p>
<h2>Skills</h2>${SKILLS.map((s) => `<p>${s}</p>`).join('')}
<h2>Education</h2><p>State University</p><p>B.S. Mechanical Engineering</p><p>2024 \u2013 2028</p>
<h2>Languages</h2><p>English</p><p>Spanish</p><h2>Interests</h2><p>Cycling</p><p>Woodworking</p><p>Robotics club</p></div>
<div><h2>Experience</h2>${JOBS.map(stacked).join('')}<h2>Projects</h2>${stacked(PROJECT)}</div>
</div>`));

// --- The main text on the left and a sidebar on the right. ---
htmlToPdf('right-sidebar', page(`${BASE} h2 { border: 0; } p { margin: 0 0 2pt; }`, `<h1>Alex Rivera</h1>
<div style="display:grid;grid-template-columns:1fr 2in;gap:0.3in">
<div><h2>Experience</h2>${JOBS.map(stacked).join('')}<h2>Projects</h2>${stacked(PROJECT)}</div>
<div><p>alex.rivera@example.com</p><p>(555) 010-0199</p><p>Raleigh, NC</p><h2>Skills</h2>${SKILLS.map((s) => `<p>${s}</p>`).join('')}
<h2>Education</h2><p>State University</p><p>B.S. Mechanical Engineering</p><p>2024 \u2013 2028</p></div>
</div>`));

// --- Name and headings with wide letter spacing. ---
htmlToPdf('letter-spaced', page(`${BASE} body { font-family: Georgia, serif; } h1 { letter-spacing: 0.35em; text-transform: uppercase; } h2 { border: 0; letter-spacing: 0.4em; }`, `<h1>Alex Rivera</h1><p>alex.rivera@example.com | (555) 010-0199</p>
<h2>Experience</h2><p><strong>${JOBS[0][0]}</strong> ${JOBS[0][1]}</p><ul>${JOBS[0][2].slice(0, 2).map((b) => `<li>${b}</li>`).join('')}</ul>
<h2 style="letter-spacing:0">E D U C A T I O N</h2><p>State University, B.S. Mechanical Engineering, 2024 \u2013 2028</p>
<h2 style="letter-spacing:0">S K I L L S</h2><p>SolidWorks, AutoCAD, Python</p>`));

// --- Layouts that look a little like columns and are not. ---
const short = (i) => `<div class="row"><strong>Role ${i}, Company ${i}</strong><span>Jun 202${i} \u2013 Aug 202${i}</span></div><ul><li>Built ${i + 2} fixtures for the shop</li></ul>`;
htmlToPdf('margin-dates', page(BASE, `${HEADER}<h2>Experience</h2>${[1, 2, 3, 4, 5, 6, 7].map(short).join('')}
<h2>Education</h2><div class="row"><strong>State University, B.S. Mechanical Engineering</strong><span>Aug 2024 \u2013 May 2028</span></div>`));

const dated = (i) => `<tr><td style="width:1.3in">Jun 202${i} \u2013 Aug 202${i}</td><td><strong>Role ${i}, Company ${i}</strong><br>Built ${i + 2} fixtures for the shop and wrote the setup guide for each one<br>Trained ${i} new hires on the drill stations</td></tr>`;
htmlToPdf('date-column', page(BASE, `${HEADER}<h2>Experience</h2><table>${[1, 2, 3, 4, 5, 6].map(dated).join('')}</table>
<h2>Education</h2><table><tr><td style="width:1.3in">2024 \u2013 2028</td><td>State University, B.S. Mechanical Engineering</td></tr></table>`));

const grid = `<table>${[1, 2, 3, 4, 5, 6].map((i) => `<tr><td>Skill A${i}</td><td>Skill B${i}</td><td>Skill C${i}</td></tr>`).join('')}</table>`;
htmlToPdf('skills-grid', page(BASE, `${HEADER}<h2>Skills</h2>${grid}<h2>Experience</h2>${JOBS.map(entry).join('')}${JOBS.map(entry).join('')}
<h2>Education</h2><p>State University, B.S. Mechanical Engineering, 2024 \u2013 2028</p>`));

// --- Two pages. ---
const many = Array.from({ length: 9 }, (_, i) => entry([`Role ${i + 1}, Company ${i + 1}`, `May 20${11 + i} \u2013 Aug 20${11 + i}`, Array.from({ length: 5 }, (__, j) => `Redesigned fixture ${j + 1} in SolidWorks, cutting setup time from 14 minutes to 5 on every station`)]));
htmlToPdf('two-pages', page(BASE, `${HEADER}<h2>Experience</h2>${many.join('')}<h2>Education</h2><p>State University, B.S. Mechanical Engineering, 2024 \u2013 2028</p>`));

// --- LaTeX, with and without the table that maps ligatures back to letters. ---
const latex = (preamble) => String.raw`\documentclass[10pt]{article}
\usepackage[margin=0.7in]{geometry}
${preamble}
\pagestyle{empty}
\begin{document}
\noindent{\LARGE\bfseries Alex Rivera}\\
alex.rivera@example.com \quad (555) 010-0199 \quad linkedin.com/in/alexrivera

\section*{Experience}
\noindent\textbf{Manufacturing Intern}, Northwind Fabrication \hfill May 2025 -- Aug 2025
\begin{itemize}
  \item Certified 200 parts a week against drawings in an efficient workflow
  \item Redesigned a drill fixture, cutting setup time from 14 minutes to 5
  \item Filed 30 defect reports and flagged the first affected lot in the office
\end{itemize}
\section*{Education}
\noindent\textbf{State University}, B.S. Mechanical Engineering \hfill 2024 -- 2028
\section*{Skills}
SolidWorks, AutoCAD, Python, laser cutting, 3D printing
\end{document}
`;
texToPdf('latex-ligatures', latex(String.raw`\pdfgentounicode=0`));
texToPdf('latex-ligatures-fixed', latex(String.raw`\input{glyphtounicode}\pdfgentounicode=1`));

// --- A picture of a resume: the clean resume turned into an image. ---
execFileSync('pdftoppm', ['-r', '60', '-png', '-singlefile', join(out, 'single-column.pdf'), join(work, 'scan')]);
{
  const doc = await PDFDocument.create();
  const png = await doc.embedPng(readFileSync(join(work, 'scan.png')));
  doc.addPage([612, 792]).drawImage(png, { x: 0, y: 0, width: 612, height: 792 });
  writeFileSync(join(out, 'image-only.pdf'), await doc.save());
}

// --- Looks normal, but the file stores the body first and the name last. ---
{
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const sheet = doc.addPage([612, 792]);
  const lines = [
    ['Skills', 50, 470, 12, bold],
    ['SolidWorks, AutoCAD, Python, C++, laser cutting, 3D printing', 50, 454, 10.5, regular],
    ['Education', 50, 520, 12, bold],
    ['State University, B.S. Mechanical Engineering, Aug 2024 - May 2028', 50, 504, 10.5, regular],
    ['Experience', 50, 680, 12, bold],
    ['Manufacturing Intern, Northwind Fabrication, May 2025 - Aug 2025', 50, 664, 10.5, bold],
    ['Redesigned a drill fixture in SolidWorks, cutting setup time from 14 minutes to 5', 62, 650, 10.5, regular],
    ['Inspected 200 incoming parts a week against drawings and filed 30 defect reports', 62, 636, 10.5, regular],
    ['Shop Assistant, Riverbend Makerspace, Sep 2024 - Present', 50, 614, 10.5, bold],
    ['Train 12 new members a month on the laser cutter and the 3D printers', 62, 600, 10.5, regular],
    ['Keep 6 printers running with a weekly maintenance checklist', 62, 586, 10.5, regular],
    ['Alex Rivera', 50, 730, 20, bold],
    ['alex.rivera@example.com | (555) 010-0199 | Raleigh, NC', 50, 712, 10.5, regular],
  ];
  for (const [text, x, y, size, font] of lines) sheet.drawText(text, { x, y, size, font, color: rgb(0, 0, 0) });
  writeFileSync(join(out, 'out-of-order.pdf'), await doc.save());
}

// --- Protected files: one that forbids copying text, one that needs a password. ---
execFileSync('qpdf', ['--encrypt', '', 'owner', '256', '--extract=n', '--', join(out, 'single-column.pdf'), join(out, 'copy-protected.pdf')]);
execFileSync('qpdf', ['--encrypt', 'user', 'owner', '256', '--', join(out, 'single-column.pdf'), join(out, 'password.pdf')]);

rmSync(work, { recursive: true, force: true });
console.log(`Fixtures written to ${out}`);
