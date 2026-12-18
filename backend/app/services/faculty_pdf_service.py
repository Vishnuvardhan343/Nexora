from io import BytesIO
from typing import Any, Dict, List

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import HRFlowable, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def generate_faculty_report_pdf(
    title: str,
    report_type: str,
    faculty_name: str,
    department: str,
    academic_year: str,
    generated_at: str,
    summary_points: List[str],
    rows: List[List[str]],
    headers: List[str],
) -> bytes:
    """Generate a formal Faculty Department Review PDF report using ReportLab."""
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.6 * inch,
        leftMargin=0.6 * inch,
        topMargin=0.55 * inch,
        bottomMargin=0.55 * inch,
    )

    styles = getSampleStyleSheet()
    navy = colors.HexColor("#0B1F3A")
    teal = colors.HexColor("#0F766E")
    slate = colors.HexColor("#475569")

    title_style = ParagraphStyle("Title", parent=styles["Heading1"], fontSize=18, textColor=navy, spaceAfter=4)
    meta_style = ParagraphStyle("Meta", parent=styles["Normal"], fontSize=9.5, textColor=slate, spaceAfter=8)
    section_style = ParagraphStyle("Section", parent=styles["Heading2"], fontSize=11.5, textColor=navy, spaceBefore=10, spaceAfter=5)
    body_style = ParagraphStyle("Body", parent=styles["Normal"], fontSize=9.5, textColor=colors.HexColor("#1E293B"), leading=13, spaceAfter=4)

    story: List[Any] = [
        Paragraph(f"NEXORA — {title}", title_style),
        Paragraph(
            f"Report Type: {report_type}  |  Faculty: {faculty_name}  |  Department: {department}  |  "
            f"Academic Year: {academic_year}  |  Generated: {generated_at}",
            meta_style,
        ),
        HRFlowable(width="100%", thickness=1.2, color=navy, spaceAfter=10),
        Paragraph("EXECUTIVE SUMMARY", section_style),
    ]

    for pt in summary_points:
        story.append(Paragraph(f"• {pt}", body_style))

    if headers and rows:
        story.append(Spacer(1, 8))
        story.append(Paragraph("DETAILED DATA TABLE", section_style))
        table_data = [headers] + rows[:25]
        t = Table(table_data, repeatRows=1)
        t.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), navy),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.2),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                    ("VALIGN", (0, 0), (-1, -1), "TOP"),
                    ("TOPPADDING", (0, 0), (-1, -1), 5),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(t)

    story.append(Spacer(1, 14))
    story.append(
        Paragraph(
            "Governance Note: AI-generated insights in this report are decision-support artifacts reviewed by faculty. "
            "Official curriculum changes require management approval.",
            ParagraphStyle("Footer", parent=styles["Normal"], fontSize=8.5, textColor=teal),
        )
    )

    doc.build(story)
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes


def generate_credentials_pdf(
    title: str,
    institution: str,
    department: str,
    issued_by: str,
    generated_at: str,
    credentials: List[Dict[str, Any]],
) -> bytes:
    """Generate a formal printable PDF credential sheet for newly provisioned Faculty & Students."""
    buffer = BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.45 * inch,
        leftMargin=0.45 * inch,
        topMargin=0.5 * inch,
        bottomMargin=0.5 * inch,
    )

    styles = getSampleStyleSheet()
    navy = colors.HexColor("#0B1F3A")
    teal = colors.HexColor("#0F766E")
    slate = colors.HexColor("#475569")

    title_style = ParagraphStyle("CredTitle", parent=styles["Heading1"], fontSize=16, textColor=navy, spaceAfter=4)
    meta_style = ParagraphStyle("CredMeta", parent=styles["Normal"], fontSize=9, textColor=slate, spaceAfter=6)
    note_style = ParagraphStyle("CredNote", parent=styles["Normal"], fontSize=9, textColor=teal, spaceAfter=10)
    cell_style = ParagraphStyle("CredCell", parent=styles["Normal"], fontSize=7.8, leading=10, textColor=colors.HexColor("#0F172A"))
    hdr_style = ParagraphStyle("CredHdr", parent=styles["Normal"], fontSize=8, leading=10, textColor=colors.white, fontName="Helvetica-Bold")

    story: List[Any] = [
        Paragraph(f"NEXORA — {title}", title_style),
        Paragraph(
            f"Institution: {institution or 'University Campus'}  |  Department: {department}  |  "
            f"Issued By: {issued_by}  |  Generated: {generated_at}",
            meta_style,
        ),
        HRFlowable(width="100%", thickness=1.2, color=navy, spaceAfter=8),
        Paragraph(
            "Instructions: Sign in using your Institutional Email or College ID and the Temporary Password below. "
            "Every user will be prompted to set a personal password on first login.",
            note_style,
        ),
    ]

    headers = ["Role", "Full Name", "College ID", "Email", "Batch / Info", "Temp Password"]
    table_data: List[List[Any]] = [[Paragraph(h, hdr_style) for h in headers]]
    for c in credentials:
        table_data.append([
            Paragraph(str(c.get("role", "")), cell_style),
            Paragraph(str(c.get("full_name", "")), cell_style),
            Paragraph(str(c.get("college_id", "")), cell_style),
            Paragraph(str(c.get("email", "")), cell_style),
            Paragraph(str(c.get("batch", "")), cell_style),
            Paragraph(str(c.get("temp_password", "")), cell_style),
        ])

    col_widths = [0.65 * inch, 1.35 * inch, 0.95 * inch, 1.95 * inch, 1.3 * inch, 1.1 * inch]
    t = Table(table_data, colWidths=col_widths, repeatRows=1)
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), navy),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(t)

    doc.build(story)
    pdf_bytes = buffer.getvalue()
    buffer.close()
    return pdf_bytes
