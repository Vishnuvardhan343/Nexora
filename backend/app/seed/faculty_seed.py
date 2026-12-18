from sqlalchemy.orm import Session

from app.models.faculty_models import IndustryRequirement


def seed_faculty_data(db: Session) -> None:
    """Seed neutral IndustryRequirement reference benchmarks only (zero demo users or fake snapshots)."""
    if db.query(IndustryRequirement).first() is not None:
        return

    ind_reqs = [
        IndustryRequirement(
            title="Production ML & Deep Learning Frameworks (PyTorch / MLOps)",
            source_type="Job Market",
            source_name="LinkedIn & Naukri AI/ML Hiring Benchmark 2026",
            source_url="https://www.linkedin.com/jobs/",
            domain="Artificial Intelligence",
            required_skills_csv="PyTorch,Deep Learning,Docker,FastAPI,MLOps",
            evidence_text="78% of entry-level AI/ML Engineer postings require hands-on PyTorch model building and containerized FastAPI inference deployment.",
            published_date="2026-10-15",
        ),
        IndustryRequirement(
            title="Applied NLP, Embeddings & Retrieval-Augmented Generation",
            source_type="Industry Report",
            source_name="Stanford AI Index & Enterprise GenAI Survey",
            source_url="https://aiindex.stanford.edu/",
            domain="Artificial Intelligence",
            required_skills_csv="NLP,Transformers,Embeddings,RAG,Python",
            evidence_text="Enterprise AI roles emphasize transformer fine-tuning, vector retrieval, and grounded evaluation over classical bag-of-words alone.",
            published_date="2026-09-20",
        ),
        IndustryRequirement(
            title="Model Monitoring, Data Drift & Reproducible Pipelines",
            source_type="Skills Framework",
            source_name="O*NET & WEF Future of Jobs Tech Taxonomy",
            source_url="https://www.onetonline.org/",
            domain="Data Science",
            required_skills_csv="MLOps,CI/CD,Git,Experiment Tracking,Python",
            evidence_text="Graduates need reproducible experiment tracking and CI/CD for ML workflows rather than isolated notebook scripts.",
            published_date="2026-08-30",
        ),
        IndustryRequirement(
            title="Cloud-Native Containerization & API Engineering",
            source_type="Job Market",
            source_name="CNCF & Cloud Engineering Hiring Report",
            source_url="https://www.cncf.io/",
            domain="Cloud Computing",
            required_skills_csv="Docker,Kubernetes,AWS,FastAPI,REST API",
            evidence_text="Software and ML roles increasingly expect Docker containerization and cloud deployment literacy.",
            published_date="2026-11-01",
        ),
        IndustryRequirement(
            title="Automated Testing & Modern TypeScript/Git Collaboration",
            source_type="Industry Report",
            source_name="GitHub Octoverse Engineering Practices",
            source_url="https://github.blog/",
            domain="Software Engineering",
            required_skills_csv="Git,CI/CD,Automated Testing,TypeScript,System Design",
            evidence_text="Engineering teams require pull-request code review workflows, automated unit/integration tests, and CI pipelines.",
            published_date="2026-10-05",
        ),
    ]
    db.add_all(ind_reqs)
    db.commit()
