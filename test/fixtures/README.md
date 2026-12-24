# Test fixtures

Real PDFs the tests read. Every resume in them is made up.

| File | Made with | What it is |
| --- | --- | --- |
| `single-column.pdf` | Chrome | A clean resume. Every check passes. |
| `two-column.pdf` | Chrome | Sidebar on the left, main text on the right. |
| `right-sidebar.pdf` | Chrome | Main text on the left, sidebar on the right. |
| `letter-spaced.pdf` | Chrome | Name and headings with wide letter spacing. |
| `margin-dates.pdf` | Chrome | One column with dates down the right margin. Must not count as columns. |
| `date-column.pdf` | Chrome | Dates in a narrow left column. Must not count as columns. |
| `skills-grid.pdf` | Chrome | One column with a three-column grid of skills. Must not count as columns. |
| `two-pages.pdf` | Chrome | A two-page resume. |
| `latex-ligatures.pdf` | pdfLaTeX | Built with `\pdfgentounicode=0`, so "fi" and "fl" are single ligature characters. |
| `latex-ligatures-fixed.pdf` | pdfLaTeX | The same resume with `glyphtounicode` loaded. |
| `image-only.pdf` | pdf-lib | A picture of `single-column.pdf`. No text. |
| `out-of-order.pdf` | pdf-lib | Looks normal, but the body is stored before the name. |
| `word-bullets.pdf` | LibreOffice | A resume from a .docx file. Its list bullets are drawn with a symbol font, which must not count as unreadable text. |
| `copy-protected.pdf` | qpdf | `single-column.pdf` with text copying forbidden. |
| `password.pdf` | qpdf | `single-column.pdf` behind a password. |

To rebuild them, run `npm run fixtures`. That needs Chrome, pdfLaTeX, pdftoppm, and qpdf on your PATH. `word-bullets.pdf` is built separately by `scripts/build-word-fixture.py`, which needs python-docx and LibreOffice. The tests do not need any of those.
