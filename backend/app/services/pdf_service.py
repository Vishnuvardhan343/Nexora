from io import BytesIO
from typing import Any, Dict, List
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer


_UNICODE_REPLACEMENTS = {
    "\u2010": "-",   # hyphen
    "\u2011": "-",   # non-breaking hyphen (common in LLM output)
    "\u2012": "-",   # figure dash
    "\u2013": "-",   # en dash
    "\u2014": "--",  # em dash
    "\u2015": "--",  # horizontal bar
    "\u2212": "-",   # minus sign
    "\u00ad": "",    # soft hyphen
    "\u00a0": " ",   # non-breaking space
    "\u202f": " ",   # narrow no-break space
    "\u200b": "",    # zero-width space
    "\u200c": "",    # zero-width non-joiner
    "\u200d": "",    # zero-width joiner
    "\ufeff": "",    # BOM
    "\u2018": "'",
    "\u2019": "'",
    "\u201c": '"',
    "\u201d": '"',
    "\u2026": "...",
    "\u2192": "->",
    "\u2713": "*",
    "\u2714": "*",
}


def _pdf_text(val: Any) -> str:
    """Normalize Unicode punctuation to WinAnsi-safe text, escape XML, and preserve line breaks."""
    text = str(val or "")
    for src, dst in _UNICODE_REPLACEMENTS.items():
        text = text.replace(src, dst)
    # Ensure every remaining character is supported by ReportLab's built-in Helvetica (cp1252)
    text = text.encode("cp1252", errors="replace").decode("cp1252")
    return escape(text).replace("\r\n", "\n").replace("\n", "<br/>")


def generate_resume_pdf(target_role: str, content: Dict[str, Any]) -> bytes:
    """Generate a clean, ATS-friendly PDF resume using ReportLab."""
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.65 * inch,
        leftMargin=0.65 * inch,
        topMargin=0.55 * inch,
        bottomMargin=0.55 * inch,
    )

    styles = getSampleStyleSheet()
    navy = colors.HexColor("#0B1F3A")
    teal = colors.HexColor("#0F766E")
    slate = colors.HexColor("#334155")

    name_style = ParagraphStyle("Name", parent=styles["Heading1"], fontSize=20, textColor=navy, spaceAfter=2)
    role_style = ParagraphStyle("Role", parent=styles["Normal"], fontSize=11, textColor=teal, spaceAfter=4, fontName="Helvetica-Bold")
    contact_style = ParagraphStyle("Contact", parent=styles["Normal"], fontSize=9.5, textColor=slate, spaceAfter=8)
    section_style = ParagraphStyle("Section", parent=styles["Heading2"], fontSize=11.5, textColor=navy, spaceBefore=10, spaceAfter=4)
    body_style = ParagraphStyle("Body", parent=styles["Normal"], fontSize=9.8, textColor=colors.HexColor("#1E293B"), leading=13.5, spaceAfter=4)
    item_title_style = ParagraphStyle("ItemTitle", parent=styles["Normal"], fontSize=10, textColor=navy, fontName="Helvetica-Bold", spaceAfter=1)

    story: List[Any] = []
    personal = content.get("personal", {})

    full_name = _pdf_text(personal.get("full_name") or "NEXORA Student")
    story.append(Paragraph(full_name, name_style))
    if target_role:
        story.append(Paragraph(f"Target Role: {_pdf_text(target_role)}", role_style))

    contact_parts = [
        _pdf_text(personal.get("email", "")),
        _pdf_text(personal.get("phone", "")),
        _pdf_text(personal.get("location", "")),
        _pdf_text(personal.get("linkedin", "")),
        _pdf_text(personal.get("github", "")),
    ]
    contact_line = "  |  ".join([p for p in contact_parts if p])
    if contact_line:
        story.append(Paragraph(contact_line, contact_style))

    story.append(HRFlowable(width="100%", thickness=1, color=navy, spaceAfter=6))

    summary = personal.get("summary")
    if summary:
        story.append(Paragraph("PROFESSIONAL SUMMARY", section_style))
        story.append(Paragraph(_pdf_text(summary), body_style))

    skills = content.get("skills", [])
    if skills:
        story.append(Paragraph("TECHNICAL & CORE SKILLS", section_style))
        story.append(Paragraph(_pdf_text(", ".join([str(s) for s in skills])), body_style))

    education = content.get("education", [])
    if education:
        story.append(Paragraph("EDUCATION", section_style))
        for edu in education:
            degree = _pdf_text(edu.get("degree", ""))
            inst = _pdf_text(edu.get("institution", ""))
            year = _pdf_text(edu.get("year", ""))
            gpa = _pdf_text(edu.get("gpa", ""))
            header = f"{degree} — {inst}" if inst else degree
            if year:
                header += f" ({year})"
            story.append(Paragraph(header, item_title_style))
            if gpa:
                story.append(Paragraph(f"CGPA / Grade: {gpa}", body_style))

    experience = content.get("experience", [])
    if experience:
        story.append(Paragraph("EXPERIENCE & INTERNSHIPS", section_style))
        for exp in experience:
            title = _pdf_text(exp.get("role", ""))
            org = _pdf_text(exp.get("company", ""))
            duration = _pdf_text(exp.get("duration", ""))
            header = f"{title} — {org}" if org else title
            if duration:
                header += f" ({duration})"
            story.append(Paragraph(header, item_title_style))
            if exp.get("description"):
                story.append(Paragraph(_pdf_text(exp["description"]), body_style))

    projects = content.get("projects", [])
    if projects:
        story.append(Paragraph("PROJECTS", section_style))
        for proj in projects:
            pname = _pdf_text(proj.get("title", ""))
            tech = _pdf_text(proj.get("tech_stack", ""))
            header = f"{pname} | {tech}" if tech else pname
            story.append(Paragraph(header, item_title_style))
            if proj.get("description"):
                story.append(Paragraph(_pdf_text(proj["description"]), body_style))

    certifications = content.get("certifications", [])
    if certifications:
        story.append(Paragraph("CERTIFICATIONS", section_style))
        for cert in certifications:
            cname = _pdf_text(cert.get("name", ""))
            issuer = _pdf_text(cert.get("issuer", ""))
            year = _pdf_text(cert.get("year", ""))
            line = f"• {cname}"
            if issuer:
                line += f" — {issuer}"
            if year:
                line += f" ({year})"
            story.append(Paragraph(line, body_style))

    doc.build(story)
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes
