"""Rebuilds test/fixtures/word-bullets.pdf.

This one fixture comes from a word processor, because Word and LibreOffice
draw list bullets with a symbol font and that is worth testing against.

    pip install python-docx
    python3 scripts/build-word-fixture.py

It needs LibreOffice (the `soffice` command) on the PATH. The resume is made up.
"""

import pathlib
import subprocess
import tempfile

from docx import Document
from docx.enum.text import WD_TAB_ALIGNMENT
from docx.shared import Inches, Pt

OUT = pathlib.Path(__file__).resolve().parent.parent / "test" / "fixtures"

JOBS = [
    (
        "Manufacturing Intern, Northwind Fabrication",
        "May 2025 \u2013 Aug 2025",
        [
            "Redesigned a drill fixture in SolidWorks, cutting setup time from 14 minutes to 5",
            "Inspected 200 incoming parts a week against drawings and filed 30 defect reports",
            "Certified the first lot in an efficient workflow for the office",
        ],
    ),
    (
        "Shop Assistant, Riverbend Makerspace",
        "Sep 2024 \u2013 Present",
        [
            "Train 12 new members a month on the laser cutter and the 3D printers",
            "Keep 6 printers running with a weekly maintenance checklist",
        ],
    ),
]


def dated(document, title, dates):
    paragraph = document.add_paragraph()
    paragraph.paragraph_format.tab_stops.add_tab_stop(Inches(7.1), WD_TAB_ALIGNMENT.RIGHT)
    paragraph.add_run(title).bold = True
    paragraph.add_run("\t" + dates)


document = Document()
for section in document.sections:
    section.left_margin = section.right_margin = Inches(0.7)
    section.top_margin = section.bottom_margin = Inches(0.6)
document.styles["Normal"].font.size = Pt(10.5)

document.add_heading("Alex Rivera", 0)
document.add_paragraph("alex.rivera@example.com | (555) 010-0199 | linkedin.com/in/alexrivera | Raleigh, NC")
document.add_heading("Experience", 1)
for title, dates, bullets in JOBS:
    dated(document, title, dates)
    for bullet in bullets:
        document.add_paragraph(bullet, style="List Bullet")
document.add_heading("Education", 1)
dated(document, "State University, B.S. Mechanical Engineering", "Aug 2024 \u2013 May 2028")
document.add_heading("Skills", 1)
document.add_paragraph("SolidWorks, AutoCAD, Python, C++, laser cutting, 3D printing, manual mill")

with tempfile.TemporaryDirectory() as work:
    source = pathlib.Path(work) / "word-bullets.docx"
    document.save(source)
    subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", str(OUT), str(source)], check=True, capture_output=True)

print(f"Wrote {OUT / 'word-bullets.pdf'}")
