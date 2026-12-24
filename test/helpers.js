// Builders for made-up page content, so layout rules can be tested without a PDF.

let order = 0;

/** A run of text at a position. Width defaults to about 5 points per character. */
export function run(str, x, y, { width = str.length * 5, height = 10 } = {}) {
  return { str, x, y, width, height, order: order++ };
}

/** One page of content wrapped in the shape readPdf returns. */
export function pdfOf(items, { links = [], imageCoverage = 0, invisibleChars = 0, producer = null, copyRestricted = false } = {}) {
  return {
    pages: [{ number: 1, width: 612, height: 792, items, links, imageCoverage, invisibleChars }],
    info: { title: null, author: null, producer, creator: null },
    copyRestricted,
  };
}

/** A plain single-column resume, top to bottom, as a list of runs. */
export function simpleResume(extra = []) {
  const lines = [
    'Alex Rivera',
    'alex.rivera@example.com | (555) 010-0199',
    'Experience',
    'Manufacturing Intern, Northwind Fabrication, May 2025 - Aug 2025',
    'Redesigned a drill fixture in SolidWorks, cutting setup time from 14 minutes to 5',
    'Inspected 200 incoming parts a week against drawings',
    'Education',
    'State University, B.S. Mechanical Engineering, Aug 2024 - May 2028',
    'Skills',
    'SolidWorks, AutoCAD, Python',
    ...extra,
  ];
  return lines.map((text, index) => run(text, 50, 740 - index * 14));
}
