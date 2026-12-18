import os
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.auth.security import get_password_hash
from app.database import Base, SessionLocal, engine
from app.models.learning_models import ExamBlueprint, LearningResource
from app.models.models import (
    Certification,
    Course,
    Job,
    Skill,
    User,
)


def _seed_learning_resources_and_blueprints(db: Session) -> None:
    """Idempotently populate curated verified LearningResources and ExamBlueprints."""
    if db.query(LearningResource).first() is None:
        resources = [
            LearningResource(
                title="PyTorch Official 60-Minute Blitz",
                resource_type="Interactive Lab",
                learning_style="Hands-on",
                domain="Artificial Intelligence",
                skill_tag="PyTorch",
                level="Beginner",
                url="https://pytorch.org/tutorials/beginner/deep_learning_60min_blitz.html",
                description="Interactive tensor, autograd, and neural network quickstart straight from PyTorch docs.",
                is_verified=True,
                source_scope="curated",
            ),
            LearningResource(
                title="3Blue1Brown: Neural Networks Visual Series",
                resource_type="Video",
                learning_style="Visual",
                domain="Artificial Intelligence",
                skill_tag="Deep Learning",
                level="Beginner",
                url="https://www.3blue1brown.com/topics/neural-networks",
                description="Crystal-clear visual intuition for gradient descent, backpropagation, and attention.",
                is_verified=True,
                source_scope="curated",
            ),
            LearningResource(
                title="Hugging Face Open-Source LLM & RAG Course",
                resource_type="Interactive Lab",
                learning_style="Hands-on",
                domain="Artificial Intelligence",
                skill_tag="RAG",
                level="Intermediate",
                url="https://huggingface.co/learn/nlp-course/chapter1/1",
                description="Transformers, embeddings, and modern NLP retrieval workflows.",
                is_verified=True,
                source_scope="curated",
            ),
            LearningResource(
                title="FastAPI Official Tutorial & API Sandbox",
                resource_type="Documentation",
                learning_style="Hands-on",
                domain="Web Development",
                skill_tag="FastAPI",
                level="Beginner",
                url="https://fastapi.tiangolo.com/tutorial/",
                description="Build typed REST APIs with automatic OpenAPI docs and Pydantic validation.",
                is_verified=True,
                source_scope="curated",
            ),
            LearningResource(
                title="React Official Interactive Docs",
                resource_type="Documentation",
                learning_style="Hands-on",
                domain="Web Development",
                skill_tag="React",
                level="Beginner",
                url="https://react.dev/learn",
                description="Modern component state, effects, and interactive sandboxes.",
                is_verified=True,
                source_scope="curated",
            ),
            LearningResource(
                title="PostgreSQL & Relational SQL Interactive Playground",
                resource_type="Interactive Lab",
                learning_style="Problem-Solving",
                domain="Data Science",
                skill_tag="SQL",
                level="Beginner",
                url="https://www.postgresql.org/docs/current/tutorial.html",
                description="Master joins, window functions, indexing, and normalization.",
                is_verified=True,
                source_scope="curated",
            ),
            LearningResource(
                title="Docker Getting Started & Container Labs",
                resource_type="Interactive Lab",
                learning_style="Hands-on",
                domain="Cloud Computing",
                skill_tag="Docker",
                level="Beginner",
                url="https://docs.docker.com/get-started/",
                description="Containerize apps step by step with Dockerfiles and Compose.",
                is_verified=True,
                source_scope="curated",
            ),
            LearningResource(
                title="NeetCode / Visualgo Data Structures & Algorithms",
                resource_type="Interactive Lab",
                learning_style="Visual",
                domain="Software Engineering",
                skill_tag="Data Structures",
                level="Intermediate",
                url="https://visualgo.net/en",
                description="Animated algorithm visualization for trees, graphs, sorting, and shortest paths.",
                is_verified=True,
                source_scope="curated",
            ),
            LearningResource(
                title="OWASP Web Security Testing Cheatsheets",
                resource_type="Cheatsheet",
                learning_style="Reading",
                domain="Cybersecurity",
                skill_tag="Cybersecurity",
                level="Intermediate",
                url="https://cheatsheetseries.owasp.org/",
                description="Industry-standard secure coding checklists for authentication and APIs.",
                is_verified=True,
                source_scope="curated",
            ),
        ]
        db.add_all(resources)

    if db.query(ExamBlueprint).first() is None:
        blueprints = [
            ExamBlueprint(
                title="University Core & Industry Bridge Pattern",
                domain="Artificial Intelligence",
                duration_minutes=20,
                description="Fixed pattern (4 Conceptual 1M + 3 Code/Trace 2M + 1 Architecture Order 3M) with freshly generated non-repeating questions on every attempt.",
                pattern_spec_json='[{"section_name":"Part A: Conceptual Recall","question_count":4,"difficulty":"Beginner","question_format":"mcq","marks_per_question":1,"topic_hint":"Core theory & definitions"},{"section_name":"Part B: Applied & Code Trace","question_count":3,"difficulty":"Intermediate","question_format":"code_trace","marks_per_question":2,"topic_hint":"Real Python/PyTorch debugging & output prediction"},{"section_name":"Part C: Workflow Sequencing","question_count":1,"difficulty":"Advanced","question_format":"ordering","marks_per_question":3,"topic_hint":"End-to-end ML/RAG pipeline order"}]',
            ),
            ExamBlueprint(
                title="Full-Stack Engineering Placement Pattern",
                domain="Web Development",
                duration_minutes=20,
                description="Consistent interview-grade pattern mixing API debugging, React state tracing, and deployment step ordering — new questions each retake.",
                pattern_spec_json='[{"section_name":"Part A: Web Fundamentals","question_count":3,"difficulty":"Beginner","question_format":"mcq","marks_per_question":1,"topic_hint":"HTTP, REST, TypeScript types"},{"section_name":"Part B: React & API Code Trace","question_count":3,"difficulty":"Intermediate","question_format":"code_trace","marks_per_question":2,"topic_hint":"Component bugs, async fetch & SQL edge cases"},{"section_name":"Part C: System Flow Match & Order","question_count":2,"difficulty":"Intermediate","question_format":"ordering","marks_per_question":2,"topic_hint":"Auth flow & CI/CD deployment stages"}]',
            ),
            ExamBlueprint(
                title="Data Structures & Algorithms Lab Pattern",
                domain="Software Engineering",
                duration_minutes=20,
                description="Fixed algorithmic pattern (Complexity MCQs + Code Bug/Trace + Step-by-Step Algorithm Ordering) with fresh variants every run.",
                pattern_spec_json='[{"section_name":"Part A: Complexity & Theory","question_count":3,"difficulty":"Beginner","question_format":"mcq","marks_per_question":1,"topic_hint":"Big-O, Trees, Hashing"},{"section_name":"Part B: Code Trace & Bug Spotter","question_count":3,"difficulty":"Intermediate","question_format":"code_trace","marks_per_question":2,"topic_hint":"Recursion, Graph traversals, Edge-case bugs"},{"section_name":"Part C: Concept Mapping","question_count":2,"difficulty":"Intermediate","question_format":"matching","marks_per_question":2,"topic_hint":"Algorithm vs Optimal Data Structure"}]',
            ),
            ExamBlueprint(
                title="Cloud, Containers & SQL Reliability Pattern",
                domain="Cloud Computing",
                duration_minutes=15,
                description="Fixed DevOps & Database reliability pattern testing Docker, Kubernetes, AWS, and query optimization with varying scenarios.",
                pattern_spec_json='[{"section_name":"Part A: Cloud Concepts","question_count":3,"difficulty":"Beginner","question_format":"mcq","marks_per_question":1,"topic_hint":"Containers, VPC, Indexing"},{"section_name":"Part B: Incident & Config Trace","question_count":3,"difficulty":"Intermediate","question_format":"code_trace","marks_per_question":2,"topic_hint":"Dockerfile/K8s/SQL query troubleshooting"},{"section_name":"Part C: Troubleshooting Order","question_count":1,"difficulty":"Advanced","question_format":"ordering","marks_per_question":3,"topic_hint":"Blue-green deployment & DB recovery order"}]',
            ),
        ]
        db.add_all(blueprints)
    db.commit()


def seed_database(db: Session) -> None:
    """Populate neutral reference catalogs (Skills, Courses, Certifications, Jobs) without demo users."""
    # Optional one-time Admin bootstrap via environment variables (no hardcoded demo users)
    admin_email = (os.getenv("BOOTSTRAP_ADMIN_EMAIL") or "").strip().lower()
    admin_pass = (os.getenv("BOOTSTRAP_ADMIN_PASSWORD") or "").strip()
    admin_name = (os.getenv("BOOTSTRAP_ADMIN_NAME") or "Platform Administrator").strip()
    admin_cid = (os.getenv("BOOTSTRAP_ADMIN_COLLEGE_ID") or "ADM-001").strip()
    if admin_email and admin_pass and db.query(User).first() is None:
        db.add(
            User(
                full_name=admin_name,
                email=admin_email,
                college_id=admin_cid,
                password_hash=get_password_hash(admin_pass),
                role="admin",
                department="Administration",
                must_change_password=False,
                status="Active",
            )
        )
        db.commit()

    if db.query(Course).first() is not None:
        _seed_learning_resources_and_blueprints(db)
        return

    # 1. Neutral Skill Taxonomy
    skill_catalog = [
        ("Python", "Programming"),
        ("SQL", "Databases"),
        ("Data Structures", "Core CS"),
        ("Machine Learning", "AI & Data"),
        ("React", "Web Development"),
        ("Git", "Tools"),
        ("FastAPI", "Backend"),
        ("Docker", "Cloud & DevOps"),
        ("PyTorch", "AI & Data"),
        ("NLP", "AI & Data"),
        ("AWS", "Cloud & DevOps"),
        ("TypeScript", "Web Development"),
        ("Cybersecurity", "Security"),
        ("System Design", "Software Engineering"),
    ]
    for name, category in skill_catalog:
        if not db.query(Skill).filter(Skill.name == name).first():
            db.add(Skill(name=name, category=category))
    db.flush()

    # 2. Reference Courses (Syllabus & External)
    courses_data = [
        # Syllabus Courses
        Course(
            title="CS601: Machine Learning & Pattern Recognition",
            provider="Department of CSE — University Syllabus",
            description="Core undergraduate course covering supervised/unsupervised learning, regression, SVMs, decision trees, and model evaluation.",
            domain="Artificial Intelligence",
            level="Intermediate",
            duration="14 Weeks",
            price_type="free",
            price=0.0,
            url="https://ocw.mit.edu/courses/6-867-machine-learning-fall-2006/",
            thumbnail_url="https://images.unsplash.com/photo-1555949963-aa79dcee981c?auto=format&fit=crop&w=800&q=80",
            skills_csv="Python,Machine Learning,Scikit-learn,Statistics",
            source_type="syllabus",
            rating=4.7,
        ),
        Course(
            title="CS502: Database Management Systems & SQL",
            provider="Department of CSE — University Syllabus",
            description="Relational algebra, normalization, indexing, transaction management, and analytical SQL querying.",
            domain="Data Science",
            level="Intermediate",
            duration="12 Weeks",
            price_type="free",
            price=0.0,
            url="https://www.postgresql.org/docs/current/tutorial.html",
            thumbnail_url="https://images.unsplash.com/photo-1544383835-bda2bc66a55d?auto=format&fit=crop&w=800&q=80",
            skills_csv="SQL,Database Design,Indexing,PostgreSQL",
            source_type="syllabus",
            rating=4.6,
        ),
        Course(
            title="CS504: Software Engineering & Agile Systems",
            provider="Department of CSE — University Syllabus",
            description="SDLC, requirements engineering, design patterns, automated testing, and version control workflows.",
            domain="Software Engineering",
            level="Intermediate",
            duration="12 Weeks",
            price_type="free",
            price=0.0,
            url="https://www.atlassian.com/agile",
            thumbnail_url="https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=800&q=80",
            skills_csv="Git,System Design,Testing,Agile",
            source_type="syllabus",
            rating=4.5,
        ),
        Course(
            title="CS603: Cloud Computing & Virtualization Lab",
            provider="Department of CSE — University Syllabus",
            description="Distributed cloud architectures, containerization fundamentals, virtual machines, and scalable deployment.",
            domain="Cloud Computing",
            level="Intermediate",
            duration="10 Weeks",
            price_type="free",
            price=0.0,
            url="https://aws.amazon.com/training/",
            thumbnail_url="https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=800&q=80",
            skills_csv="AWS,Docker,Linux,Networking",
            source_type="syllabus",
            rating=4.6,
        ),
        Course(
            title="CS605: Network & Information Security",
            provider="Department of CSE — University Syllabus",
            description="Applied cryptography, network defense, OWASP Top 10 web security, and vulnerability assessment.",
            domain="Cybersecurity",
            level="Intermediate",
            duration="12 Weeks",
            price_type="free",
            price=0.0,
            url="https://owasp.org/www-project-top-ten/",
            thumbnail_url="https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=800&q=80",
            skills_csv="Cybersecurity,OWASP,Cryptography,Linux",
            source_type="syllabus",
            rating=4.5,
        ),
        Course(
            title="CS401: Web Application Engineering",
            provider="Department of CSE — University Syllabus",
            description="Modern frontend architecture, RESTful APIs, authentication, and responsive web engineering.",
            domain="Web Development",
            level="Beginner",
            duration="12 Weeks",
            price_type="free",
            price=0.0,
            url="https://developer.mozilla.org/en-US/docs/Learn",
            thumbnail_url="https://images.unsplash.com/photo-1547658719-da2b51169166?auto=format&fit=crop&w=800&q=80",
            skills_csv="React,TypeScript,REST API,HTML/CSS",
            source_type="syllabus",
            rating=4.6,
        ),
        # External Courses
        Course(
            title="Deep Learning & PyTorch Specialization",
            provider="DeepLearning.AI / Coursera",
            description="Build neural networks, CNNs, transformers, and deploy production PyTorch models with real-world datasets.",
            domain="Artificial Intelligence",
            level="Intermediate",
            duration="8 Weeks",
            price_type="paid",
            price=49.0,
            url="https://www.coursera.org/specializations/deep-learning",
            thumbnail_url="https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=800&q=80",
            skills_csv="PyTorch,Deep Learning,NLP,Python",
            source_type="external",
            rating=4.9,
        ),
        Course(
            title="Applied NLP & Retrieval-Augmented Generation",
            provider="Hugging Face Learn",
            description="Hands-on transformers, embeddings, vector search, and RAG pipelines for enterprise AI applications.",
            domain="Artificial Intelligence",
            level="Advanced",
            duration="6 Weeks",
            price_type="free",
            price=0.0,
            url="https://huggingface.co/learn/nlp-course",
            thumbnail_url="https://images.unsplash.com/photo-1620712943543-bcc4688e7485?auto=format&fit=crop&w=800&q=80",
            skills_csv="NLP,Python,Embeddings,RAG",
            source_type="external",
            rating=4.8,
        ),
        Course(
            title="Production Docker, Kubernetes & MLOps",
            provider="Udemy Engineering",
            description="Containerize Python and FastAPI microservices, automate CI/CD pipelines, and deploy ML models on Kubernetes.",
            domain="Cloud Computing",
            level="Intermediate",
            duration="24 Hours",
            price_type="paid",
            price=29.0,
            url="https://www.udemy.com/topic/docker/",
            thumbnail_url="https://images.unsplash.com/photo-1667372393119-3d4c48d07fc9?auto=format&fit=crop&w=800&q=80",
            skills_csv="Docker,Kubernetes,CI/CD,FastAPI",
            source_type="external",
            rating=4.7,
        ),
        Course(
            title="Data Science & Feature Engineering Bootcamp",
            provider="Kaggle Learn",
            description="Master Pandas, exploratory data analysis, feature engineering, and gradient boosting pipelines.",
            domain="Data Science",
            level="Beginner",
            duration="4 Weeks",
            price_type="free",
            price=0.0,
            url="https://www.kaggle.com/learn",
            thumbnail_url="https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=800&q=80",
            skills_csv="Python,Pandas,NumPy,Data Visualization",
            source_type="external",
            rating=4.8,
        ),
        Course(
            title="Full-Stack TypeScript & React Architecture",
            provider="Frontend Masters",
            description="Scalable React 18 patterns, TypeScript type systems, state management, and performance optimization.",
            domain="Web Development",
            level="Intermediate",
            duration="18 Hours",
            price_type="paid",
            price=39.0,
            url="https://frontendmasters.com/",
            thumbnail_url="https://images.unsplash.com/photo-1593720213428-28a5b9e94613?auto=format&fit=crop&w=800&q=80",
            skills_csv="React,TypeScript,Tailwind CSS,REST API",
            source_type="external",
            rating=4.8,
        ),
        Course(
            title="Practical Ethical Hacking & SOC Fundamentals",
            provider="Cisco Networking Academy",
            description="Threat detection, SIEM log analysis, network defense, and incident response labs.",
            domain="Cybersecurity",
            level="Beginner",
            duration="6 Weeks",
            price_type="free",
            price=0.0,
            url="https://www.netacad.com/",
            thumbnail_url="https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=800&q=80",
            skills_csv="Cybersecurity,SIEM,Linux,Networking",
            source_type="external",
            rating=4.6,
        ),
    ]
    db.add_all(courses_data)

    # 5. Certifications (4 Free + 4 Paid)
    certs_data = [
        Certification(
            title="Machine Learning Foundations Certificate",
            provider="Kaggle Credentials",
            skill_area="Machine Learning",
            level="Beginner",
            duration="20 Hours",
            price_type="free",
            price=0.0,
            url="https://www.kaggle.com/learn/intro-to-machine-learning",
            badge_url="https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=600&q=80",
        ),
        Certification(
            title="NLP & Transformer Models Certificate",
            provider="Hugging Face",
            skill_area="NLP & Generative AI",
            level="Intermediate",
            duration="30 Hours",
            price_type="free",
            price=0.0,
            url="https://huggingface.co/learn/nlp-course",
            badge_url="https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=600&q=80",
        ),
        Certification(
            title="Responsive Web & TypeScript Foundations",
            provider="freeCodeCamp",
            skill_area="Web Development",
            level="Beginner",
            duration="40 Hours",
            price_type="free",
            price=0.0,
            url="https://www.freecodecamp.org/learn/",
            badge_url="https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=600&q=80",
        ),
        Certification(
            title="Introduction to Cybersecurity Credential",
            provider="Cisco Skills for All",
            skill_area="Cybersecurity",
            level="Beginner",
            duration="15 Hours",
            price_type="free",
            price=0.0,
            url="https://skillsforall.com/",
            badge_url="https://images.unsplash.com/photo-1555949963-ff9fe0c870eb?auto=format&fit=crop&w=600&q=80",
        ),
        Certification(
            title="AWS Certified Cloud Practitioner",
            provider="Amazon Web Services",
            skill_area="Cloud Computing",
            level="Beginner",
            duration="45 Hours",
            price_type="paid",
            price=100.0,
            url="https://aws.amazon.com/certification/certified-cloud-practitioner/",
            badge_url="https://images.unsplash.com/photo-1451187580459-43490279c0fa?auto=format&fit=crop&w=600&q=80",
        ),
        Certification(
            title="TensorFlow / PyTorch Deep Learning Professional",
            provider="Coursera / DeepLearning.AI",
            skill_area="Deep Learning",
            level="Intermediate",
            duration="60 Hours",
            price_type="paid",
            price=49.0,
            url="https://www.coursera.org/professional-certificates/tensorflow-in-practice",
            badge_url="https://images.unsplash.com/photo-1620712943543-bcc4688e7485?auto=format&fit=crop&w=600&q=80",
        ),
        Certification(
            title="Certified Kubernetes Application Developer (CKAD)",
            provider="Cloud Native Computing Foundation",
            skill_area="Docker & Kubernetes",
            level="Advanced",
            duration="50 Hours",
            price_type="paid",
            price=195.0,
            url="https://training.linuxfoundation.org/certification/certified-kubernetes-application-developer-ckad/",
            badge_url="https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=600&q=80",
        ),
        Certification(
            title="Data Analytics & SQL Professional Certificate",
            provider="Coursera Career Academy",
            skill_area="Data Science & SQL",
            level="Intermediate",
            duration="40 Hours",
            price_type="paid",
            price=49.0,
            url="https://www.coursera.org/",
            badge_url="https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=600&q=80",
        ),
    ]
    db.add_all(certs_data)

    # 4. Jobs & Internships (verified links)
    now = datetime.now(timezone.utc)
    # Jobs & Internships catalog
    jobs_data = [
        Job(
            title="Junior AI/ML Engineer",
            company="Aetheris Analytics",
            location="Hyderabad, India (Hybrid)",
            employment_type="Full-time",
            salary_range="₹8–12 LPA",
            description="Build and evaluate ML pipelines, NLP classifiers, and FastAPI inference services.",
            required_skills_csv="Python,Machine Learning,PyTorch,SQL,FastAPI,Git",
            apply_url="https://www.linkedin.com/jobs/search/?keywords=Junior%20AI%20ML%20Engineer&location=Hyderabad",
            posted_at=now - timedelta(days=2),
        ),
        Job(
            title="AI & RAG Engineering Intern",
            company="CortexGrid Systems",
            location="Bengaluru, India",
            employment_type="Internship",
            salary_range="₹35,000 / month",
            description="Assist in building document processing, vector embeddings, and LangGraph evaluation workflows.",
            required_skills_csv="Python,NLP,FastAPI,SQL,Git,Docker",
            apply_url="https://internshala.com/internships/artificial-intelligence-internship-in-bangalore/",
            posted_at=now - timedelta(days=1),
        ),
        Job(
            title="Associate Data Scientist",
            company="QuantPulse Insights",
            location="Remote",
            employment_type="Full-time",
            salary_range="₹7–10 LPA",
            description="Analyze large datasets, build predictive models, and present insights to product teams.",
            required_skills_csv="Python,SQL,Machine Learning,Pandas,Data Visualization",
            apply_url="https://www.linkedin.com/jobs/search/?keywords=Associate%20Data%20Scientist&f_WT=2",
            posted_at=now - timedelta(days=3),
        ),
        Job(
            title="Full Stack Software Engineer (React + Python)",
            company="Veridian Cloud Tech",
            location="Hyderabad, India",
            employment_type="Full-time",
            salary_range="₹7.5–11 LPA",
            description="Develop responsive TypeScript/React interfaces backed by FastAPI microservices.",
            required_skills_csv="React,TypeScript,Python,FastAPI,SQL,Git",
            apply_url="https://www.linkedin.com/jobs/search/?keywords=Full%20Stack%20React%20Python&location=Hyderabad",
            posted_at=now - timedelta(days=4),
        ),
        Job(
            title="Backend Python & API Developer",
            company="FinStack Solutions",
            location="Pune, India",
            employment_type="Full-time",
            salary_range="₹6.5–9.5 LPA",
            description="Design secure REST APIs, optimize SQL queries, and maintain containerized deployments.",
            required_skills_csv="Python,FastAPI,SQL,Docker,Git",
            apply_url="https://www.linkedin.com/jobs/search/?keywords=Backend%20Python%20FastAPI&location=Pune",
            posted_at=now - timedelta(days=5),
        ),
        Job(
            title="Machine Learning Research Intern",
            company="DeepSense Labs",
            location="Remote",
            employment_type="Internship",
            salary_range="₹30,000 / month",
            description="Experiment with transformer fine-tuning, benchmark datasets, and evaluation metrics.",
            required_skills_csv="Python,PyTorch,Machine Learning,NLP,Data Structures",
            apply_url="https://internshala.com/internships/machine-learning-internship/",
            posted_at=now - timedelta(days=2),
        ),
        Job(
            title="Cloud & DevOps Associate",
            company="SkyScale Infrastructure",
            location="Bengaluru, India (Hybrid)",
            employment_type="Full-time",
            salary_range="₹6–9 LPA",
            description="Automate container builds, manage AWS environments, and monitor service reliability.",
            required_skills_csv="AWS,Docker,Linux,CI/CD,Python,Git",
            apply_url="https://www.linkedin.com/jobs/search/?keywords=Cloud%20DevOps%20Associate&location=Bengaluru",
            posted_at=now - timedelta(days=6),
        ),
        Job(
            title="Software Engineer — Data Platforms",
            company="NexaStream Data",
            location="Chennai, India",
            employment_type="Full-time",
            salary_range="₹8–11.5 LPA",
            description="Build reliable ETL pipelines and analytical SQL data models for enterprise reporting.",
            required_skills_csv="Python,SQL,Data Structures,Docker,AWS",
            apply_url="https://www.linkedin.com/jobs/search/?keywords=Data%20Platform%20Engineer&location=Chennai",
            posted_at=now - timedelta(days=7),
        ),
        Job(
            title="Frontend Engineer (React & TypeScript)",
            company="BrightPath EdTech",
            location="Remote",
            employment_type="Full-time",
            salary_range="₹6–8.5 LPA",
            description="Craft accessible, data-rich learning dashboards using React 18, TypeScript, and Tailwind CSS.",
            required_skills_csv="React,TypeScript,Tailwind CSS,Git,REST API",
            apply_url="https://www.linkedin.com/jobs/search/?keywords=Frontend%20React%20TypeScript&f_WT=2",
            posted_at=now - timedelta(days=3),
        ),
        Job(
            title="Junior Cybersecurity Analyst",
            company="SentinelCore Defense",
            location="Hyderabad, India",
            employment_type="Full-time",
            salary_range="₹5.5–8 LPA",
            description="Monitor SIEM alerts, conduct vulnerability scans, and support web application security audits.",
            required_skills_csv="Cybersecurity,Linux,SIEM,Networking,Python",
            apply_url="https://www.linkedin.com/jobs/search/?keywords=Junior%20Cybersecurity%20Analyst&location=Hyderabad",
            posted_at=now - timedelta(days=8),
        ),
    ]
    db.add_all(jobs_data)
    db.commit()
    _seed_learning_resources_and_blueprints(db)


if __name__ == "__main__":
    from app.models.admin_models import ensure_admin_columns
    from app.seed.admin_seed import seed_admin_data
    from app.seed.faculty_seed import seed_faculty_data
    from app.seed.university_seed import seed_university_data

    Base.metadata.create_all(bind=engine)
    ensure_admin_columns(engine)
    session = SessionLocal()
    try:
        seed_database(session)
        seed_faculty_data(session)
        seed_university_data(session)
        seed_admin_data(session)
        print("NEXORA database seeded successfully.")
    finally:
        session.close()
