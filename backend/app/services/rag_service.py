import hashlib
import ipaddress
import json
import re
import socket
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import httpx
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.faculty_models import IndustryRequirement, SyllabusDocument
from app.models.learning_models import KnowledgeChunk, LearningResource

# Sites known to serve login walls, JS shells, or video players rather than scrapeable doc text
NON_SCRAPE_HOSTS = {
    "www.coursera.org",
    "coursera.org",
    "www.udemy.com",
    "udemy.com",
    "www.youtube.com",
    "youtube.com",
    "youtu.be",
    "www.linkedin.com",
    "linkedin.com",
    "internshala.com",
    "frontendmasters.com",
}


def ensure_fts5_index(db: Session) -> None:
    """Guarantee FTS5 virtual table exists on the active SQLite connection."""
    db.execute(
        text(
            """
            CREATE VIRTUAL TABLE IF NOT EXISTS knowledge_chunks_fts USING fts5(
                chunk_id UNINDEXED,
                source_title,
                unit_title,
                skill_tag,
                chunk_text
            )
            """
        )
    )


def _is_safe_public_url(url: str) -> bool:
    """Reject non-HTTP(S), localhost, private, loopback, link-local, and reserved IPs (SSRF guard)."""
    try:
        parsed = urlparse((url or "").strip())
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            return False
        host = (parsed.hostname or "").lower()
        if not host or host in {"localhost", "127.0.0.1", "::1"} or host.endswith((".local", ".internal")):
            return False
        infos = socket.getaddrinfo(host, None)
        for info in infos:
            ip_str = info[4][0]
            ip_obj = ipaddress.ip_address(ip_str)
            if not ip_obj.is_global:
                return False
        return True
    except Exception:
        return False


def _clean_html_or_pdf(content: bytes, content_type: str) -> str:
    ct = (content_type or "").lower()
    if "pdf" in ct or content[:4] == b"%PDF":
        try:
            import pymupdf

            doc = pymupdf.open(stream=content, filetype="pdf")
            pages = [doc[i].get_text("text") or "" for i in range(min(len(doc), 12))]
            return "\n".join(pages).strip()
        except Exception:
            return ""
    raw = content.decode("utf-8", errors="ignore")
    # Strip boilerplate tags
    cleaned = re.sub(r"<(script|style|noscript|nav|footer|header|svg)[\s\S]*?</\1>", " ", raw, flags=re.I)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    if any(wall in cleaned.lower() for wall in ("please enable javascript", "enable cookies", "access denied", "cloudflare")):
        return ""
    return cleaned


def _split_text_chunks(text_body: str, max_chars: int = 1200, overlap: int = 150) -> List[str]:
    text_clean = re.sub(r"\s+", " ", (text_body or "")).strip()
    if len(text_clean) < 30:
        return []
    if len(text_clean) <= max_chars:
        return [text_clean]
    chunks: List[str] = []
    start = 0
    while start < len(text_clean) and len(chunks) < 6:
        end = min(len(text_clean), start + max_chars)
        chunks.append(text_clean[start:end])
        if end >= len(text_clean):
            break
        start = max(start + 1, end - overlap)
    return chunks


def _upsert_chunk(
    db: Session,
    *,
    source_type: str,
    source_title: str,
    source_url: str,
    department_id: Optional[int],
    course_id: Optional[int],
    domain: str,
    unit_title: str,
    skill_tag: str,
    chunk_text: str,
) -> Optional[KnowledgeChunk]:
    clean_body = (chunk_text or "").strip()
    if len(clean_body) < 25:
        return None
    digest = hashlib.sha256(
        f"{source_type}|{source_title}|{unit_title}|{clean_body[:400]}".encode("utf-8", errors="ignore")
    ).hexdigest()
    existing = db.query(KnowledgeChunk).filter(KnowledgeChunk.content_hash == digest).first()
    if existing:
        return existing

    kc = KnowledgeChunk(
        source_type=source_type,
        source_title=source_title[:220],
        source_url=(source_url or "")[:500],
        department_id=department_id,
        course_id=course_id,
        domain=(domain or "General")[:100],
        unit_title=(unit_title or "")[:200],
        skill_tag=(skill_tag or "")[:100],
        content_hash=digest,
        chunk_text=clean_body,
    )
    db.add(kc)
    db.flush()

    ensure_fts5_index(db)
    db.execute(
        text(
            "INSERT INTO knowledge_chunks_fts (chunk_id, source_title, unit_title, skill_tag, chunk_text) "
            "VALUES (:cid, :st, :ut, :sk, :txt)"
        ),
        {
            "cid": kc.id,
            "st": kc.source_title,
            "ut": kc.unit_title,
            "sk": kc.skill_tag,
            "txt": kc.chunk_text,
        },
    )
    return kc


def index_syllabus_document(db: Session, doc: SyllabusDocument) -> int:
    """Chunk & index a ParsedSyllabus into KnowledgeChunk + FTS5 for zero-cost grounded RAG."""
    ps = doc.parsed_syllabus
    if not ps:
        return 0
    course = doc.course
    domain = course.domain if course else "Core Computing"
    title = ps.course_title or (course.title if course else doc.file_name)
    src_url = f"/faculty/syllabus/{doc.id}"
    added = 0

    try:
        outcomes = json.loads(ps.outcomes_json or "[]")
        if outcomes:
            chunk = _upsert_chunk(
                db,
                source_type="syllabus",
                source_title=f"{ps.course_code}: {title} (Outcomes)",
                source_url=src_url,
                department_id=doc.department_id,
                course_id=doc.course_id,
                domain=domain,
                unit_title="Course Outcomes & Labs",
                skill_tag=ps.course_code,
                chunk_text="Course Outcomes: " + "; ".join(str(o) for o in outcomes) + ". Labs: " + "; ".join(json.loads(ps.labs_json or "[]")),
            )
            if chunk:
                added += 1
    except Exception:
        pass

    try:
        units = json.loads(ps.units_json or "[]")
        for u in units:
            u_name = u.get("unit_title") or u.get("unit") or u.get("title") or "Syllabus Unit"
            lessons = u.get("lessons") or []
            if lessons:
                lines = []
                for l in lessons:
                    topics_s = ", ".join(l.get("topics") or [])
                    concepts_s = ", ".join(l.get("key_concepts") or [])
                    lines.append(f"{l.get('lesson_title', '')}: {topics_s} {concepts_s}".strip())
                body = f"{title} — {u_name}. " + " | ".join(lines)
            else:
                body = f"{title} — {u_name}. Topics: " + ", ".join(str(t) for t in (u.get("topics") or []))
            for part in _split_text_chunks(body):
                chunk = _upsert_chunk(
                    db,
                    source_type="syllabus",
                    source_title=f"{ps.course_code}: {title}",
                    source_url=src_url,
                    department_id=doc.department_id,
                    course_id=doc.course_id,
                    domain=domain,
                    unit_title=u_name,
                    skill_tag=ps.course_code,
                    chunk_text=part,
                )
                if chunk:
                    added += 1
    except Exception:
        pass

    db.commit()
    return added


def index_curated_resource(db: Session, res: LearningResource, fetch_remote: bool = True) -> int:
    """Index a LearningResource description + SSRF-safe public doc chunks (skips login/video walls cleanly)."""
    added = 0
    meta_body = f"{res.title} ({res.resource_type}, {res.learning_style}). Skill: {res.skill_tag}. {res.description}"
    if _upsert_chunk(
        db,
        source_type="curated_doc",
        source_title=res.title,
        source_url=res.url,
        department_id=res.department_id,
        course_id=res.course_id,
        domain=res.domain,
        unit_title=res.unit_title or res.skill_tag,
        skill_tag=res.skill_tag,
        chunk_text=meta_body,
    ):
        added += 1

    if fetch_remote:
        host = (urlparse(res.url).hostname or "").lower()
        if not any(host == h or host.endswith("." + h) for h in NON_SCRAPE_HOSTS) and _is_safe_public_url(res.url):
            try:
                with httpx.Client(timeout=4.0, follow_redirects=True) as client:
                    resp = client.get(res.url, headers={"User-Agent": "NEXORA-Academic-Indexer/1.0"})
                    if resp.status_code < 400 and len(resp.content) <= 250_000:
                        extracted = _clean_html_or_pdf(resp.content, resp.headers.get("content-type", ""))
                        for part in _split_text_chunks(extracted[:6000]):
                            if _upsert_chunk(
                                db,
                                source_type="curated_doc",
                                source_title=res.title,
                                source_url=res.url,
                                department_id=res.department_id,
                                course_id=res.course_id,
                                domain=res.domain,
                                unit_title=res.unit_title or res.skill_tag,
                                skill_tag=res.skill_tag,
                                chunk_text=part,
                            ):
                                added += 1
            except Exception:
                pass
    db.commit()
    return added


def sync_rag_corpus_baseline(db: Session) -> int:
    """Idempotently index active SyllabusDocuments, IndustryRequirements, and top curated docs."""
    total = 0
    for doc in db.query(SyllabusDocument).filter(SyllabusDocument.is_active.is_(True)).all():
        total += index_syllabus_document(db, doc)
    for req in db.query(IndustryRequirement).all():
        if _upsert_chunk(
            db,
            source_type="industry",
            source_title=f"{req.title} ({req.source_name})",
            source_url=req.source_url,
            department_id=None,
            course_id=None,
            domain=req.domain,
            unit_title="Industry Benchmark",
            skill_tag=req.required_skills_csv[:100],
            chunk_text=f"{req.title}. Required Skills: {req.required_skills_csv}. {req.evidence_text}",
        ):
            total += 1
    for res in db.query(LearningResource).filter(LearningResource.status == "Active", LearningResource.source_scope.in_(["curated", "faculty"])).all():
        # Index metadata quickly without blocking request latency on external HTTP
        total += index_curated_resource(db, res, fetch_remote=False)
    db.commit()
    return total


def search_knowledge_chunks(
    db: Session,
    query_text: str,
    department_id: Optional[int] = None,
    domain: Optional[str] = None,
    course_id: Optional[int] = None,
    limit: int = 4,
) -> List[Dict[str, Any]]:
    """Retrieve grounded chunks via native SQLite FTS5 BM25 + metadata scoping."""
    ensure_fts5_index(db)
    if db.query(KnowledgeChunk).first() is None:
        sync_rag_corpus_baseline(db)

    tokens = [t for t in re.findall(r"[A-Za-z0-9]{2,}", query_text or "") if t.lower() not in {"the", "and", "for", "with", "how", "what", "why"}]
    matched_chunks: List[KnowledgeChunk] = []

    if tokens:
        fts_expr = " OR ".join(tokens[:10])
        try:
            rows = db.execute(
                text(
                    "SELECT chunk_id FROM knowledge_chunks_fts "
                    "WHERE knowledge_chunks_fts MATCH :q ORDER BY bm25(knowledge_chunks_fts) LIMIT 20"
                ),
                {"q": fts_expr},
            ).fetchall()
            ids = [r[0] for r in rows]
            if ids:
                q = db.query(KnowledgeChunk).filter(KnowledgeChunk.id.in_(ids))
                if department_id is not None:
                    q = q.filter((KnowledgeChunk.department_id == department_id) | (KnowledgeChunk.department_id.is_(None)))
                candidates = q.all()
                id_pos = {cid: idx for idx, cid in enumerate(ids)}
                # Boost exact course_id or domain matches on top of BM25 rank
                candidates.sort(
                    key=lambda c: (
                        0 if (course_id and c.course_id == course_id) else (1 if (domain and domain.lower() in (c.domain or "").lower()) else 2),
                        id_pos.get(c.id, 999),
                    )
                )
                matched_chunks = candidates[:limit]
        except Exception:
            matched_chunks = []

    if len(matched_chunks) < limit:
        fb_q = db.query(KnowledgeChunk)
        if department_id is not None:
            fb_q = fb_q.filter((KnowledgeChunk.department_id == department_id) | (KnowledgeChunk.department_id.is_(None)))
        if course_id:
            fb_q = fb_q.filter((KnowledgeChunk.course_id == course_id) | (KnowledgeChunk.course_id.is_(None)))
        elif domain:
            fb_q = fb_q.filter(KnowledgeChunk.domain.ilike(f"%{domain}%"))
        existing_ids = {c.id for c in matched_chunks}
        for c in fb_q.limit(limit * 2).all():
            if c.id not in existing_ids:
                matched_chunks.append(c)
                existing_ids.add(c.id)
                if len(matched_chunks) >= limit:
                    break

    return [
        {
            "chunk_id": c.id,
            "source_type": c.source_type,
            "source_title": c.source_title,
            "source_url": c.source_url,
            "unit_title": c.unit_title,
            "skill_tag": c.skill_tag,
            "excerpt": c.chunk_text[:650],
        }
        for c in matched_chunks
    ]
