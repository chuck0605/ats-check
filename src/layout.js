// Geometry: turns positioned text into lines, then asks the two questions
// that decide whether a page reads cleanly. Is the text in side-by-side
// columns? Is it stored in the order it appears?

/**
 * @typedef {import('./extract.js').TextItem} TextItem
 *
 * @typedef {object} Segment  A run of text on a line with no wide gap inside it.
 * @property {number} x0
 * @property {number} x1
 * @property {string} text
 *
 * @typedef {object} Line  Everything that shares one baseline.
 * @property {number} y        Baseline, in points from the bottom of the page.
 * @property {number} height   Largest font size on the line.
 * @property {number} x0
 * @property {number} x1
 * @property {number} order    Earliest position, in the file's order, of anything on the line.
 * @property {TextItem[]} items  Left to right.
 * @property {Segment[]} segments
 * @property {string} text
 */

function joinItems(items) {
  let text = '';
  let previous = null;
  for (const item of items) {
    if (previous) {
      const gap = item.x - (previous.x + previous.width);
      const touching = /\s$/.test(text) || /^\s/.test(item.str);
      if (gap > 0.2 * Math.min(item.height, previous.height) && !touching) text += ' ';
    }
    text += item.str;
    previous = item;
  }
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Group text into lines the way a reader's eye does: things on the same
 * baseline belong together, left to right, wherever the file stores them.
 *
 * @param {TextItem[]} items
 * @returns {Line[]} Top of the page first.
 */
export function buildLines(items) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const groups = [];
  for (const item of sorted) {
    const group = groups.at(-1);
    const tolerance = Math.max(2, 0.35 * Math.min(item.height, group?.height ?? item.height));
    if (group && Math.abs(group.y - item.y) <= tolerance) {
      group.items.push(item);
      group.height = Math.max(group.height, item.height);
    } else {
      groups.push({ y: item.y, height: item.height, items: [item] });
    }
  }

  return groups.map((group) => {
    const ordered = group.items.sort((a, b) => a.x - b.x);
    const segments = [];
    let run = [];
    for (const item of ordered) {
      const last = run.at(-1);
      if (last && item.x - (last.x + last.width) > Math.max(18, 2.5 * group.height)) {
        segments.push(run);
        run = [];
      }
      run.push(item);
    }
    segments.push(run);
    return {
      y: group.y,
      height: group.height,
      x0: ordered[0].x,
      x1: Math.max(...ordered.map((item) => item.x + item.width)),
      order: Math.min(...ordered.map((item) => item.order)),
      items: ordered,
      segments: segments.map((part) => ({
        x0: part[0].x,
        x1: Math.max(...part.map((item) => item.x + item.width)),
        text: joinItems(part),
      })),
      text: joinItems(ordered),
    };
  });
}

/**
 * The page's text in the order the file stores it. A new line starts whenever
 * the baseline changes. This is what a parser that trusts the file's order reads.
 *
 * @param {TextItem[]} items
 * @returns {string[]}
 */
export function storedLines(items) {
  const lines = [];
  let run = [];
  for (const item of [...items].sort((a, b) => a.order - b.order)) {
    const last = run.at(-1);
    if (last && Math.abs(last.y - item.y) > Math.max(2, 0.35 * Math.min(item.height, last.height))) {
      lines.push(run);
      run = [];
    }
    run.push(item);
  }
  if (run.length > 0) lines.push(run);
  // Within a stored line keep the stored sequence: that is the point.
  return lines.map((part) => part.map((item) => item.str).join(' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
}

const DATE_WORD = /^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?|(?:19|20)\d\d|['\u2019]\d\d|\d{1,2}\/(?:19|20)?\d\d|present|current|now|ongoing|expected|to)$/i;
const PLACE_LIKE = /^[A-Z][A-Za-z.' -]+,\s*[A-Z]{2}$|^remote$/i;

/**
 * True for the short things resumes put in a margin: dates and places.
 * A date that wraps onto two lines ("Jun 2021 -" then "Aug 2021") still counts,
 * because every word in each piece is a date word.
 */
export function isMarginNote(text) {
  const value = text.trim();
  if (PLACE_LIKE.test(value)) return true;
  const words = value.split(/[\s,\u2013\u2014-]+/).filter(Boolean);
  return words.length > 0 && words.length <= 6 && words.every((word) => DATE_WORD.test(word));
}

function share(values, tolerance) {
  if (values.length === 0) return 0;
  let best = 0;
  for (const value of values) {
    const near = values.filter((other) => Math.abs(other - value) <= tolerance).length;
    if (near > best) best = near;
  }
  return best / values.length;
}

// Height covered when each line paints one line's worth of the page.
function covered(lines, top, bottom) {
  const spans = lines
    .map((line) => [Math.max(bottom, line.y - 0.4 * line.height), Math.min(top, line.y + 1.2 * line.height)])
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let reach = -Infinity;
  for (const [from, to] of spans) {
    if (to <= reach) continue;
    total += to - Math.max(from, reach);
    reach = to;
  }
  return total;
}

/**
 * @typedef {object} ColumnSplit
 * @property {number} x            Where the gap between the columns sits.
 * @property {number} leftLines
 * @property {number} rightLines
 * @property {string[]} mixedLines        Lines as they come out when read straight across.
 * @property {string[]} alternatingLines  Lines in top-to-bottom order where the two columns take turns.
 */

// When the two columns' baselines do not line up, reading down the page hops
// between them. Return the first few lines from the point where that starts.
function alternating(stretch) {
  const sideOf = (entry) => (entry.left !== null && entry.right === null ? 'left' : entry.right !== null && entry.left === null ? 'right' : null);
  for (let i = 0; i + 1 < stretch.length; i++) {
    const here = sideOf(stretch[i]);
    const next = sideOf(stretch[i + 1]);
    if (here && next && here !== next) return stretch.slice(i, i + 4).map((entry) => entry.line.text);
  }
  return [];
}

/**
 * Look for two blocks of text sitting side by side.
 *
 * A column split is a vertical strip no text crosses, with real text on both
 * sides of it for a good part of the page. Two things look similar and are
 * ruled out: dates and places lined up down a margin, and a grid of short
 * cells such as a skills table.
 *
 * @param {Line[]} lines
 * @returns {ColumnSplit|null}
 */
export function findColumns(lines) {
  if (lines.length < 8) return null;
  const minX = Math.min(...lines.map((line) => line.x0));
  const maxX = Math.max(...lines.map((line) => line.x1));
  const span = maxX - minX;
  const top = Math.max(...lines.map((line) => line.y + line.height));
  const bottom = Math.min(...lines.map((line) => line.y));
  const textHeight = top - bottom;
  if (span < 200 || textHeight < 120) return null;

  // A column has to start somewhere: try each left edge that sits inside the text block.
  const starts = new Map();
  for (const line of lines) {
    for (const item of line.items) {
      if (item.x < minX + 0.15 * span || item.x > maxX - 0.1 * span) continue;
      const key = Math.round(item.x);
      starts.set(key, (starts.get(key) ?? 0) + 1);
    }
  }
  const candidates = [...starts].filter(([, count]) => count >= 3).sort((a, b) => b[1] - a[1]);

  const describe = (items) =>
    items.length === 0
      ? null
      : { x0: items[0].x, x1: Math.max(...items.map((item) => item.x + item.width)), text: joinItems(items) };
  const noteShare = (parts) => parts.filter((part) => isMarginNote(part.text)).length / parts.length;
  const typicalLength = (parts) => parts.reduce((sum, part) => sum + part.text.length, 0) / parts.length;

  let best = null;
  for (const [start] of candidates) {
    const gutter = start - 3;
    const sides = lines.map((line) => ({
      line,
      crosses: line.items.some((item) => item.x < gutter - 1 && item.x + item.width > gutter + 1),
      left: describe(line.items.filter((item) => item.x + item.width <= gutter + 1)),
      right: describe(line.items.filter((item) => item.x >= gutter - 1)),
    }));

    // Walk down the page in stretches where nothing crosses the strip.
    let run = [];
    const runs = [];
    for (const side of sides) {
      if (side.crosses) {
        if (run.length > 0) runs.push(run);
        run = [];
      } else {
        run.push(side);
      }
    }
    if (run.length > 0) runs.push(run);

    for (const stretch of runs) {
      const leftSide = stretch.filter((side) => side.left !== null);
      const rightSide = stretch.filter((side) => side.right !== null);
      if (leftSide.length < 4 || rightSide.length < 4) continue;
      const runTop = stretch[0].line.y + stretch[0].line.height;
      const runBottom = stretch.at(-1).line.y;
      const runHeight = runTop - runBottom;
      if (runHeight < Math.max(80, 0.25 * textHeight)) continue;
      const leftCover = covered(leftSide.map((side) => side.line), runTop, runBottom) / runHeight;
      const rightCover = covered(rightSide.map((side) => side.line), runTop, runBottom) / runHeight;
      if (leftCover < 0.4 || rightCover < 0.4) continue;

      const leftParts = leftSide.map((side) => side.left);
      const rightParts = rightSide.map((side) => side.right);
      // Dates or places in a margin are notes on the main text, not a column.
      if (noteShare(rightParts) >= 0.6 || noteShare(leftParts) >= 0.6) continue;
      // A grid of short cells (a skills table) reads fine straight across.
      // Columns only matter when at least one side is running text.
      if (Math.max(typicalLength(leftParts), typicalLength(rightParts)) < 30) continue;
      // So is anything flush against the right margin with a ragged left edge.
      const flushRight = share(rightParts.map((part) => part.x1), 2);
      const flushLeft = share(rightParts.map((part) => part.x0), 2);
      if (flushRight >= 0.7 && flushLeft < 0.5) continue;

      const score = runHeight * Math.min(leftCover, rightCover);
      if (best && best.score >= score) continue;
      best = {
        score,
        x: gutter,
        leftLines: leftSide.length,
        rightLines: rightSide.length,
        // Show the lines where both columns have the most to say: they make the problem plain.
        mixedLines: stretch
          .map((side, index) => ({ side, index }))
          .filter(({ side }) => side.left !== null && side.right !== null)
          .sort((a, b) => Math.min(b.side.left.text.length, b.side.right.text.length) - Math.min(a.side.left.text.length, a.side.right.text.length))
          .slice(0, 3)
          .sort((a, b) => a.index - b.index)
          .map(({ side }) => `${side.left.text} ${side.right.text}`),
        alternatingLines: alternating(stretch),
      };
    }
  }

  if (!best) return null;
  const { score: _score, ...split } = best;
  return split;
}

/**
 * @typedef {object} OrderReport
 * @property {number} lines
 * @property {number} jumps   Times the stored order moves back up the page.
 * @property {Array<{line: string, storedAfter: string}>} examples
 */

/**
 * Compare the order text is stored in with the order it appears on the page.
 * A page that reads top to bottom never moves upward. Each time the stored
 * order does, a parser that follows it reads something out of place.
 *
 * @param {Line[]} lines  Top of the page first.
 * @returns {OrderReport}
 */
export function readingOrder(lines) {
  const byStored = [...lines].sort((a, b) => a.order - b.order);
  const examples = [];
  let jumps = 0;
  for (let i = 1; i < byStored.length; i++) {
    const previous = byStored[i - 1];
    const current = byStored[i];
    if (current.y > previous.y + Math.max(2, 0.35 * current.height)) {
      jumps++;
      if (examples.length < 3) examples.push({ line: current.text, storedAfter: previous.text });
    }
  }
  return { lines: lines.length, jumps, examples };
}
