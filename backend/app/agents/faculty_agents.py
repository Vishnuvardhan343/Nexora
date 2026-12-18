import base64
import io
import json
import os
import re
import zipfile
from typing import Any, Dict, List, Optional, Tuple

from pydantic import BaseModel, Field

from app.agents.base import BaseAgent
from app.models.faculty_models import AgentLog


def log_faculty_agent_run(
    db,
    agent_name: str,
    user_id: int,
    input_data: Dict[str, Any],
    output_data: Dict[str, Any],
    status: str = "success",
    error_message: str = "",
) -> None:
    """Persist every faculty agent invocation in agent_logs."""
    try:
        db.add(
            AgentLog(
                agent_name=agent_name,
                user_id=user_id,
                input_json=json.dumps(input_data, default=str)[:8000],
                output_json=json.dumps(output_data, default=str)[:8000],
                status=status,
                error_message=error_message or None,
            )
        )
        db.commit()
    except Exception:
        db.rollback()


class ParsedLesson(BaseModel):
    lesson_title: str
    hours: str = ""
    topics: List[str] = Field(default_factory=list)
    key_concepts: List[str] = Field(default_factory=list)


class ParsedUnit(BaseModel):
    unit: str
    lessons: List[ParsedLesson] = Field(default_factory=list)
    topics: List[str] = Field(default_factory=list)


class DocumentParseOutput(BaseModel):
    course_title: Optional[str] = None
    course_code: Optional[str] = None
    credits: Optional[int] = None
    outcomes: List[str] = Field(min_length=1)
    units: List[ParsedUnit] = Field(min_length=1)
    labs: List[str] = Field(default_factory=list)
    references: List[str] = Field(default_factory=list)


class SemesterSubjectOut(BaseModel):
    course_code: str
    course_title: str
    domain: str = "Computer Science"
    credits: int = 4
    skills: List[str] = Field(default_factory=list)
    outcomes: List[str] = Field(default_factory=list)
    units: List[ParsedUnit] = Field(default_factory=list)
    labs: List[str] = Field(default_factory=list)
    references: List[str] = Field(default_factory=list)


class SemesterSyllabusBundleOutput(BaseModel):
    semester: int
    department_summary: str = ""
    subjects: List[SemesterSubjectOut] = Field(min_length=1)


def _dedupe_preserve(items: List[str]) -> List[str]:
    seen = set()
    out: List[str] = []
    for x in items:
        clean = (x or "").strip()
        key = clean.lower()
        if clean and key not in seen:
            seen.add(key)
            out.append(clean)
    return out


def normalize_parsed_units(units: List[Any]) -> List[Dict[str, Any]]:
    """Ensure every unit keeps both structured lessons (lesson -> topics) and a flattened topics list."""
    normalized: List[Dict[str, Any]] = []
    for idx, raw_u in enumerate(units, start=1):
        u_dict = raw_u.model_dump() if hasattr(raw_u, "model_dump") else dict(raw_u or {})
        unit_title = (u_dict.get("unit") or u_dict.get("title") or f"Unit {idx}").strip()
        raw_lessons = u_dict.get("lessons") or []
        lessons_out: List[Dict[str, Any]] = []
        merged_topics: List[str] = list(u_dict.get("topics") or [])

        for l_idx, raw_l in enumerate(raw_lessons, start=1):
            l_dict = raw_l if isinstance(raw_l, dict) else (raw_l.model_dump() if hasattr(raw_l, "model_dump") else {})
            l_title = (l_dict.get("lesson_title") or l_dict.get("title") or f"Lesson {l_idx}").strip()
            l_topics = _dedupe_preserve([str(t) for t in (l_dict.get("topics") or [])])
            l_concepts = _dedupe_preserve([str(c) for c in (l_dict.get("key_concepts") or [])])
            if l_title or l_topics:
                lessons_out.append(
                    {
                        "lesson_title": l_title,
                        "hours": str(l_dict.get("hours") or "").strip(),
                        "topics": l_topics,
                        "key_concepts": l_concepts,
                    }
                )
                merged_topics.extend(l_topics)

        flat_topics = _dedupe_preserve([str(t) for t in merged_topics])
        if not lessons_out and flat_topics:
            lessons_out.append(
                {
                    "lesson_title": unit_title,
                    "hours": "",
                    "topics": flat_topics,
                    "key_concepts": [],
                }
            )
        normalized.append({"unit": unit_title, "lessons": lessons_out, "topics": flat_topics})
    return normalized


class DocumentProcessingAgent(BaseAgent):
    """Extracts text/images from digital PDFs, scanned/handwritten PDFs, DOCX, DOC, and photos via Multimodal LLM."""

    agent_type = "document_processing_agent"

    IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}

    @staticmethod
    def _encode_pil_to_data_url(img: Any, max_dim: int = 1800) -> str:
        from PIL import ImageOps

        img = ImageOps.exif_transpose(img)
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        elif img.mode == "L":
            img = img.convert("RGB")
        img.thumbnail((max_dim, max_dim))
        buf = io.BytesIO()
        img.save(buf, format="PNG", optimize=True)
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return f"data:image/png;base64,{b64}"

    @staticmethod
    def _strip_rtf(raw_text: str) -> str:
        cleaned = re.sub(r"\\par[d]?|\\line", "\n", raw_text)
        cleaned = re.sub(r"\\'[0-9a-fA-F]{2}", " ", cleaned)
        cleaned = re.sub(r"\\[a-zA-Z]+-?\d* ?", "", cleaned)
        cleaned = re.sub(r"[{}]", "", cleaned)
        return re.sub(r"\n{3,}", "\n\n", cleaned).strip()

    @staticmethod
    def _extract_docx_text(file_path: str) -> str:
        try:
            import docx
            from docx.document import Document as _DocxDoc
            from docx.oxml.table import CT_Tbl
            from docx.oxml.text.paragraph import CT_P
            from docx.table import Table
            from docx.text.paragraph import Paragraph

            doc: _DocxDoc = docx.Document(file_path)
            parts: List[str] = []
            for child in doc.element.body.iterchildren():
                if isinstance(child, CT_P):
                    txt = Paragraph(child, doc).text.strip()
                    if txt:
                        parts.append(txt)
                elif isinstance(child, CT_Tbl):
                    tbl = Table(child, doc)
                    for row in tbl.rows:
                        cells = [c.text.strip().replace("\n", "; ") for c in row.cells]
                        if any(cells):
                            parts.append(" | ".join(cells))
            if parts:
                return "\n".join(parts)
        except Exception:
            pass

        # Pure-stdlib XML fallback
        try:
            import xml.etree.ElementTree as ET

            with zipfile.ZipFile(file_path) as zf:
                xml_bytes = zf.read("word/document.xml")
            root = ET.fromstring(xml_bytes)
            texts = [el.text for el in root.iter() if el.tag.endswith("}t") and el.text]
            return " ".join(texts)
        except Exception:
            return ""

    @classmethod
    def _extract_doc_legacy_text(cls, file_path: str) -> str:
        try:
            with open(file_path, "rb") as f:
                raw = f.read()
        except Exception:
            return ""

        head = raw[:512]
        if head.startswith(b"PK"):
            return cls._extract_docx_text(file_path)
        text_head = head.decode("latin-1", errors="ignore").lower()
        if text_head.lstrip().startswith("{\\rtf"):
            return cls._strip_rtf(raw.decode("utf-8", errors="ignore"))
        if "<html" in text_head or "<?xml" in text_head:
            txt = raw.decode("utf-8", errors="ignore")
            return re.sub(r"<[^>]+>", " ", txt)

        # Binary OLE2 .doc: extract UTF-16LE runs and printable ASCII runs
        chunks: List[str] = []
        try:
            u16 = raw.decode("utf-16-le", errors="ignore")
            u16_runs = [r.strip() for r in re.findall(r"[A-Za-z0-9][A-Za-z0-9 ,.:;()\-/&+\n\t]{12,}", u16)]
            chunks.extend(u16_runs)
        except Exception:
            pass
        ascii_txt = raw.decode("latin-1", errors="ignore")
        ascii_runs = [
            r.strip()
            for r in re.findall(r"[A-Za-z0-9][A-Za-z0-9 ,.:;()\-/&+\r\n\t]{16,}", ascii_txt)
            if "Microsoft Word" not in r and "Root Entry" not in r
        ]
        chunks.extend(ascii_runs)
        return "\n".join(_dedupe_preserve(chunks))

    def _transcribe_images_with_vision(self, image_urls: List[str], context_hint: str) -> str:
        if not image_urls:
            return ""
        instruction = (
            f"You are reading uploaded academic syllabus pages/images ({context_hint}). "
            "Carefully transcribe ALL handwritten or printed text verbatim into clean Markdown, preserving every:\n"
            "- Subject / Course code & Course title\n"
            "- Semester number, credits, prerequisites\n"
            "- Every Unit / Module title\n"
            "- Every Lesson / Sub-module title and ALL detailed topics & hours\n"
            "- Course Outcomes (COs), Lab Experiments, and Reference Textbooks\n"
            "Do NOT summarize away topics; transcribe every single lesson and topic you see."
        )
        transcripts: List[str] = []
        # Batch up to 4 page images per vision call to stay fast and accurate
        for i in range(0, len(image_urls), 4):
            batch = image_urls[i : i + 4]
            page_txt = self.invoke_vision_text(batch, instruction, max_tokens=4000)
            if page_txt:
                transcripts.append(page_txt)
        return "\n\n".join(transcripts)

    def extract_document_content(self, file_path: str, file_name: str) -> Dict[str, Any]:
        """Extract text from PDF (digital + scanned/handwritten), DOCX, DOC, Images, or TXT/RTF."""
        if not file_path or not os.path.exists(file_path):
            return {"raw_text": "", "extraction_method": "missing", "pages_processed": 0, "vision_pages_used": 0}

        ext = os.path.splitext((file_name or file_path).lower())[1]

        if ext in {".txt", ".md", ".csv"}:
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                return {"raw_text": f.read().strip(), "extraction_method": "text", "pages_processed": 1, "vision_pages_used": 0}

        if ext == ".rtf":
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                return {"raw_text": self._strip_rtf(f.read()), "extraction_method": "rtf", "pages_processed": 1, "vision_pages_used": 0}

        if ext == ".docx":
            txt = self._extract_docx_text(file_path)
            return {"raw_text": txt, "extraction_method": "docx", "pages_processed": 1, "vision_pages_used": 0}

        if ext == ".doc":
            txt = self._extract_doc_legacy_text(file_path)
            return {"raw_text": txt, "extraction_method": "doc", "pages_processed": 1, "vision_pages_used": 0}

        if ext in self.IMAGE_EXTS:
            from PIL import Image

            with Image.open(file_path) as img:
                data_url = self._encode_pil_to_data_url(img)
            vision_txt = self._transcribe_images_with_vision([data_url], f"image file '{file_name}'")
            return {
                "raw_text": vision_txt,
                "extraction_method": "vision_image_ocr",
                "pages_processed": 1,
                "vision_pages_used": 1,
            }

        if ext == ".pdf":
            import pymupdf
            from PIL import Image

            doc = pymupdf.open(file_path)
            total_pages = len(doc)
            digital_sections: List[str] = []
            vision_image_urls: List[Tuple[int, str]] = []

            for page_idx in range(min(total_pages, 40)):
                page = doc[page_idx]
                txt = (page.get_text("text") or "").strip()
                alnum_count = sum(1 for ch in txt if ch.isalnum())
                # Also catch mojibake/broken-font PDFs or handwritten/scanned pages with sparse digital text
                if alnum_count >= 80:
                    digital_sections.append(f"[Page {page_idx + 1}]\n{txt}")
                elif len(vision_image_urls) < 12:
                    pix = page.get_pixmap(dpi=165, alpha=False)
                    pil_img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                    vision_image_urls.append((page_idx + 1, self._encode_pil_to_data_url(pil_img)))

            vision_used = 0
            if vision_image_urls:
                vision_used = len(vision_image_urls)
                urls_only = [u for _, u in vision_image_urls]
                ocr_txt = self._transcribe_images_with_vision(
                    urls_only,
                    f"scanned/handwritten PDF pages from '{file_name}'",
                )
                if ocr_txt:
                    digital_sections.append(f"[Scanned / Handwritten OCR Pages]\n{ocr_txt}")

            combined = "\n\n".join(digital_sections).strip()
            method = (
                "pdf_hybrid_vision"
                if (vision_used and len(digital_sections) > 1)
                else ("pdf_vision_ocr" if vision_used else "pdf_digital")
            )
            return {
                "raw_text": combined,
                "extraction_method": method,
                "pages_processed": total_pages,
                "vision_pages_used": vision_used,
            }

        # Generic fallback: try UTF-8 text read
        try:
            with open(file_path, "r", encoding="utf-8", errors="ignore") as f:
                return {"raw_text": f.read().strip(), "extraction_method": "fallback_text", "pages_processed": 1, "vision_pages_used": 0}
        except Exception:
            return {"raw_text": "", "extraction_method": "unsupported", "pages_processed": 0, "vision_pages_used": 0}

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        file_path = input_data.get("file_path", "")
        file_name = input_data.get("file_name", "Syllabus.pdf")
        course_title = input_data.get("course_title", "Course Syllabus")
        course_code = input_data.get("course_code", "CS601")

        extracted = self.extract_document_content(file_path, file_name)
        raw_text = extracted["raw_text"]

        system_prompt = (
            "You are NEXORA's Syllabus Document Processing Agent. "
            "Extract and structure Course Outcomes (CO1..CO4+), Units/Modules broken down into granular Lessons and Topics, "
            "Laboratory experiments, and Reference Textbooks from the provided syllabus document. "
            "Preserve EVERY lesson title and topic listed in the source."

        )
        user_prompt = (
            f"Course Title: {course_title}\n"
            f"Course Code: {course_code}\n"
            f"File Name: {file_name}\n"
            f"Extraction Method: {extracted['extraction_method']}\n"
            f"Extracted Document Content:\n{raw_text[:10000] if raw_text else '(No raw text extracted; infer standard syllabus units and lessons from course title/code)'}\n\n"
            "Return structured outcomes, units (with lessons -> topics & key_concepts AND flattened topics), labs, and references."
        )

        parsed = self.invoke_structured_llm(system_prompt, user_prompt, DocumentParseOutput, max_tokens=4000)
        norm_units = normalize_parsed_units(parsed.units)
        confidence = {
            "course_meta": 0.95 if raw_text else 0.82,
            "outcomes": 0.92 if raw_text else 0.80,
            "units": 0.94 if raw_text else 0.82,
            "labs": 0.90 if raw_text else 0.80,
            "references": 0.89 if raw_text else 0.80,
        }

        return {
            "course_title": parsed.course_title or course_title,
            "course_code": parsed.course_code or course_code,
            "credits": parsed.credits or input_data.get("credits", 4),
            "outcomes": parsed.outcomes,
            "units": norm_units,
            "labs": parsed.labs or ["Course Mini-Project / Practical Implementation"],
            "references": parsed.references or ["Department Prescribed Textbook & Documentation"],
            "assessment_structure": {"internal_cie": "30%", "lab_practical": "20%", "end_semester_exam": "50%"},
            "confidence": confidence,
            "extraction_method": extracted["extraction_method"],
            "vision_pages_used": extracted["vision_pages_used"],
        }


class SemesterSyllabusBundleAgent(BaseAgent):
    """Parses a full Semester syllabus file (all subjects, units, lessons, topics) across PDF/DOCX/DOC/Images."""

    agent_type = "semester_syllabus_bundle_agent"

    @staticmethod
    def _chunk_text(text: str, chunk_size: int = 10500, overlap: int = 600, max_chunks: int = 4) -> List[str]:
        if len(text) <= chunk_size:
            return [text]
        chunks: List[str] = []
        start = 0
        while start < len(text) and len(chunks) < max_chunks:
            end = min(len(text), start + chunk_size)
            chunks.append(text[start:end])
            if end >= len(text):
                break
            start = max(start + 1, end - overlap)
        return chunks

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        file_path = input_data.get("file_path", "")
        file_name = input_data.get("file_name", "Semester_Syllabus.pdf")
        semester = int(input_data.get("semester") or 1)
        department_name = input_data.get("department_name") or "Computer Science and Engineering"
        academic_year = input_data.get("academic_year") or "2026-2027"

        extractor = DocumentProcessingAgent()
        extracted = extractor.extract_document_content(file_path, file_name)
        raw_text = extracted["raw_text"]
        if not raw_text or len(raw_text.strip()) < 20:
            raise ValueError(
                f"Could not extract readable text or image text from '{file_name}'. "
                "Please upload a clearer PDF, DOCX, DOC, TXT, or syllabus image."
            )

        chunks = self._chunk_text(raw_text)
        merged_subjects: Dict[str, Dict[str, Any]] = {}
        summaries: List[str] = []

        system_prompt = (
            "You are NEXORA's Semester Syllabus Bundle Agent. "
            "Given a university syllabus booklet or handwritten notes for an entire semester, extract EVERY subject/course in that semester.\n"
            "For EACH subject, capture:\n"
            "- course_code (e.g. CS301; infer concise code if omitted)\n"
            "- course_title\n"
            "- domain (e.g. Core Computing, Artificial Intelligence, Data Science, Cloud & DevOps, Cybersecurity, Software Engineering, Electronics & Embedded)\n"
            "- credits (integer, default 4)\n"
            "- skills (5-8 concrete technical skills taught)\n"
            "- outcomes (CO1..CO4)\n"
            "- units: break each Unit/Module down into detailed `lessons` (`lesson_title`, `hours`, `topics`, `key_concepts`) AND a complete flattened `topics` list\n"
            "- labs and references\n"
            "Never collapse or skip lessons or topics present in the document."
        )

        for idx, chunk in enumerate(chunks, start=1):
            user_prompt = (
                f"Department: {department_name}\n"
                f"Target Semester: Semester {semester} (Academic Year {academic_year})\n"
                f"File: {file_name} (Chunk {idx} of {len(chunks)}, Method: {extracted['extraction_method']})\n\n"
                f"Document Text:\n{chunk}\n\n"
                "Extract all complete subjects, units, lessons, topics, labs, and skills visible in this section."
            )
            bundle = self.invoke_structured_llm(
                system_prompt,
                user_prompt,
                SemesterSyllabusBundleOutput,
                temperature=0.15,
                max_tokens=4500,
            )
            if bundle.department_summary:
                summaries.append(bundle.department_summary)

            for subj in bundle.subjects:
                s_dict = subj.model_dump()
                norm_units = normalize_parsed_units(s_dict.get("units") or [])
                key = (s_dict.get("course_code") or s_dict.get("course_title") or "").strip().lower()
                if not key:
                    key = s_dict["course_title"].strip().lower()
                if key in merged_subjects:
                    prev = merged_subjects[key]
                    prev["skills"] = _dedupe_preserve(prev["skills"] + s_dict.get("skills", []))
                    prev["outcomes"] = _dedupe_preserve(prev["outcomes"] + s_dict.get("outcomes", []))
                    prev["labs"] = _dedupe_preserve(prev["labs"] + s_dict.get("labs", []))
                    prev["references"] = _dedupe_preserve(prev["references"] + s_dict.get("references", []))
                    existing_unit_names = {u["unit"].lower() for u in prev["units"]}
                    for u in norm_units:
                        if u["unit"].lower() not in existing_unit_names:
                            prev["units"].append(u)
                else:
                    merged_subjects[key] = {
                        "course_code": s_dict.get("course_code") or f"SEM{semester}-{len(merged_subjects)+1}",
                        "course_title": s_dict["course_title"].strip(),
                        "domain": s_dict.get("domain") or "Core Computing",
                        "credits": int(s_dict.get("credits") or 4),
                        "skills": _dedupe_preserve(s_dict.get("skills") or []),
                        "outcomes": _dedupe_preserve(s_dict.get("outcomes") or ["Understand core course principles"]),
                        "units": norm_units,
                        "labs": _dedupe_preserve(s_dict.get("labs") or ["Course Lab & Practical Project"]),
                        "references": _dedupe_preserve(s_dict.get("references") or ["Standard University Reference"]),
                        "confidence": {
                            "course_meta": 0.94,
                            "outcomes": 0.91,
                            "units": 0.93,
                            "labs": 0.89,
                            "references": 0.88,
                        },
                    }

        return {
            "semester": semester,
            "department_name": department_name,
            "academic_year": academic_year,
            "extraction_method": extracted["extraction_method"],
            "vision_pages_used": extracted["vision_pages_used"],
            "pages_processed": extracted["pages_processed"],
            "department_summary": " ".join(_dedupe_preserve(summaries)),
            "subjects": list(merged_subjects.values()),
        }


class GapItemOut(BaseModel):
    skill_name: str
    gap_type: str  # Missing, Outdated, Partially Covered
    severity: str  # Critical, High, Medium, Low
    confidence_score: float = Field(ge=0.0, le=1.0)
    evidence_source: str
    current_coverage: str
    expected_coverage: str
    recommended_action_type: str  # Add Lab, Add Theory, Update Existing Unit


class CurriculumGapOutput(BaseModel):
    gap_items: List[GapItemOut]


class CurriculumGapAgent(BaseAgent):
    """LLM-powered agent that compares confirmed syllabus skills against industry requirements."""

    agent_type = "curriculum_gap_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        parsed_syllabus = input_data.get("parsed_syllabus", {})
        mapped_skills = input_data.get("mapped_skills", [])
        industry_reqs: List[Dict[str, Any]] = input_data.get("industry_requirements", [])
        course_title = input_data.get("course_title", "Course")

        system_prompt = (
            "You are NEXORA's Curriculum Gap Analysis Agent. "
            "Compare a college course's syllabus and mapped skills against current industry requirements. "
            "Identify up to 8 concrete skill gaps (Missing, Outdated, or Partially Covered), assign severity (Critical, High, Medium, Low), "
            "cite the evidence_source, and recommend an advisory action (Add Lab, Add Theory, or Update Existing Unit)."
        )
        user_prompt = (
            f"Course: {course_title}\n"
            f"Mapped Skills: {json.dumps(mapped_skills)}\n"
            f"Parsed Syllabus:\n{json.dumps(parsed_syllabus, indent=2)[:3000]}\n\n"
            f"Industry Requirements:\n{json.dumps(industry_reqs[:15], indent=2)[:3000]}\n\n"
            "Return the structured curriculum gap items."
        )

        result = self.invoke_structured_llm(system_prompt, user_prompt, CurriculumGapOutput)
        severity_order = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}
        items = [g.model_dump() for g in result.gap_items[:8]]
        items.sort(key=lambda g: severity_order.get(g["severity"], 4))
        return {"gap_items": items, "total_gaps": len(items)}


class AdvisoryRecommendationOutput(BaseModel):
    title: str
    recommendation_type: str
    priority: str
    problem_statement: str
    proposed_change: str
    estimated_effort: str
    impact_summary: str
    ai_confidence: float = Field(ge=0.0, le=1.0)


class RecommendationAgent(BaseAgent):
    """LLM-powered agent converting accepted gap items into advisory faculty curriculum insights (no approval gate)."""

    agent_type = "recommendation_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        gap = input_data.get("gap_item", {})
        course_title = input_data.get("course_title", "Course")

        system_prompt = (
            "You are NEXORA's Faculty Curriculum Advisory Agent. "
            "Convert a skill gap item into a practical, self-contained syllabus enhancement or lab update "
            "that the faculty member can adopt directly without needing Board of Studies approval."
        )
        user_prompt = (
            f"Course: {course_title}\n"
            f"Gap Item:\n{json.dumps(gap, indent=2)}\n\n"
            "Generate an actionable advisory curriculum recommendation."
        )

        result = self.invoke_structured_llm(system_prompt, user_prompt, AdvisoryRecommendationOutput)
        return result.model_dump()


class ImpactSimLLMOutput(BaseModel):
    note: str
    improved_skills: List[str]
    remaining_gaps: List[str]
    student_readiness_gain_summary: str


class ImpactSimulationAgent(BaseAgent):
    """LLM-powered simulator predicting before-and-after curriculum coverage and readiness."""

    agent_type = "impact_simulation_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        current_skills: List[str] = input_data.get("current_skills", [])
        missing_skills: List[str] = input_data.get("missing_skills", [])
        change_type: str = input_data.get("change_type", "Add Lab")
        target_skill: str = input_data.get("target_skill", "")
        credits_impact: str = input_data.get("credits_impact", "0 credits (within existing lab hours)")

        before_total = max(len(current_skills) + len(missing_skills), 1)
        before_pct = round((len(current_skills) / before_total) * 100)

        system_prompt = (
            "You are NEXORA's Curriculum Impact Simulation Agent. "
            "Evaluate how adopting a proposed topic or lab affects skill coverage and student readiness. "
            "Note that faculty can implement these syllabus enhancements directly without formal approval gates."
        )
        user_prompt = (
            f"Current Covered Skills: {json.dumps(current_skills)}\n"
            f"Current Missing Skills: {json.dumps(missing_skills)}\n"
            f"Proposed Change Type: {change_type}\n"
            f"Target Skill to Add/Update: {target_skill or 'Top missing skill'}\n"
            f"Credits Impact: {credits_impact}\n\n"
            "Predict improved_skills, remaining_gaps, and write an informative simulation note."
        )

        llm_out = self.invoke_structured_llm(system_prompt, user_prompt, ImpactSimLLMOutput)

        improved = llm_out.improved_skills or ([target_skill] if target_skill else missing_skills[:1])
        improved_lower = {s.lower() for s in improved}
        remaining = [s for s in missing_skills if s.lower() not in improved_lower]
        after_covered = list(dict.fromkeys(current_skills + improved))
        after_pct = min(98, round((len(after_covered) / max(len(after_covered) + len(remaining), 1)) * 100))

        return {
            "is_simulation": True,
            "note": llm_out.note,
            "before_coverage": {
                "coverage_pct": before_pct,
                "covered_skills": current_skills,
                "student_readiness_est": max(45, before_pct - 4),
            },
            "after_coverage": {
                "coverage_pct": after_pct,
                "covered_skills": after_covered,
                "improved_skills": improved,
                "student_readiness_est": min(96, after_pct + 3),
                "credits_impact": credits_impact,
            },
            "remaining_gaps": remaining,
        }


class FacultyInsightLLMOutput(BaseModel):
    top_weak_skill: str
    summary: str


class FacultyInsightAgent(BaseAgent):
    """Summarizes cohort performance, at-risk students, and LLM-guided interventions."""

    agent_type = "faculty_insight_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        snapshots: List[Dict[str, Any]] = input_data.get("snapshots", [])
        total = len(snapshots)
        if total == 0:
            return {
                "average_score": 0,
                "pass_rate": 0,
                "at_risk_count": 0,
                "top_weak_skill": "None",
                "summary": "No assessment snapshots available yet for this cohort.",
            }

        avg_score = round(sum(s["average_score"] for s in snapshots) / total, 1)
        at_risk = [s for s in snapshots if s["average_score"] < 60 or s.get("pass_status") == "At Risk"]
        pass_rate = round(((total - len(at_risk)) / total) * 100, 1)

        system_prompt = (
            "You are NEXORA's Faculty Cohort Insight Agent. "
            "Analyze the student performance snapshots, identify the top_weak_skill, and write a concise 1-2 sentence "
            "actionable summary recommending whether a targeted student session or mentoring intervention is needed."
        )
        user_prompt = (
            f"Cohort Size: {total}, Avg Score: {avg_score}%, Pass Rate: {pass_rate}%, At-Risk Count: {len(at_risk)}\n"
            f"Snapshots:\n{json.dumps(snapshots[:30], indent=2)}\n\n"
            "Identify top_weak_skill and generate the cohort summary."
        )

        llm_out = self.invoke_structured_llm(system_prompt, user_prompt, FacultyInsightLLMOutput)
        return {
            "average_score": avg_score,
            "pass_rate": pass_rate,
            "at_risk_count": len(at_risk),
            "top_weak_skill": llm_out.top_weak_skill,
            "summary": llm_out.summary,
        }


class IndustryTrendItem(BaseModel):
    skill: str
    domain: str
    demand_level: str  # High, Emerging
    coverage_status: str  # Covered, Gap Identified
    source_name: str
    source_url: str
    published_date: str
    evidence: str


class IndustryTrendOutput(BaseModel):
    trends: List[IndustryTrendItem]


class IndustryTrendAgent(BaseAgent):
    """LLM-powered agent synthesizing department-relevant industry trends against covered syllabus skills."""

    agent_type = "industry_trend_agent"

    def _execute(self, input_data: Dict[str, Any]) -> Dict[str, Any]:
        requirements: List[Dict[str, Any]] = input_data.get("requirements", [])
        covered_skills: List[str] = input_data.get("covered_skills", [])

        if not requirements:
            return {"trends": [], "total": 0}

        system_prompt = (
            "You are NEXORA's Industry Trend Synthesis Agent. "
            "Map the provided verified industry requirements into individual skill trend items, "
            "marking each skill as 'Covered' or 'Gap Identified' based on the department's covered_skills, "
            "and preserve exact source_name, source_url, and published_date from the input records."
        )
        user_prompt = (
            f"Department Covered Skills: {json.dumps(covered_skills)}\n"
            f"Verified Industry Requirements:\n{json.dumps(requirements[:15], indent=2)}\n\n"
            "Return the structured industry trends list."
        )

        result = self.invoke_structured_llm(system_prompt, user_prompt, IndustryTrendOutput)
        trends = [t.model_dump() for t in result.trends]
        return {"trends": trends, "total": len(trends)}
