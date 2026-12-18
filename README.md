# NEXORA — Phase 1 (Agentic AI Curriculum & Career Readiness Platform)

NEXORA connects university curricula with industry requirements through specialized AI orchestration agents, explainable student skill diagnostics, ATS resume tooling, and role-based institutional governance.

## Project Structure

```text
nexora/
  frontend/                 # React 18 + Vite + TypeScript + Tailwind CSS
    src/
      components/           # Logo, ProtectedRoute, loading/empty/error states
      pages/                # Home, Login, 7 Student pages, Role placeholders
      layouts/              # Collapsible Student Sidebar layout
      services/             # Axios API client with JWT interceptor
      hooks/                # AuthProvider & useAuth
      types/                # TypeScript domain interfaces
  backend/                  # Python FastAPI + SQLAlchemy + SQLite
    app/
      main.py               # FastAPI app, CORS, startup DB init & seeding
      database.py           # SQLite engine & SessionLocal
      models/               # 13 SQLAlchemy models
      schemas/              # Pydantic request/response schemas
      routes/               # Auth, Student, and Role placeholder endpoints
      services/             # ReportLab ATS PDF generator & profile service
      agents/               # BaseAgent + 5 orchestration agents (LangGraph + fallback)
      auth/                 # JWT & passlib bcrypt authentication + RBAC guards
      seed/                 # Idempotent demo data seeder
    requirements.txt
  .env.example
  README.md
```

## Demo Credentials (No Self-Registration)

Accounts are provisioned by college faculty/administrators. Use any of the seeded accounts on `/login`:

| Role       | Email                    | College ID    | Password   | Redirect Route          |
|------------|--------------------------|---------------|------------|-------------------------|
| Student    | `student@nexora.edu`     | `23281A0511`  | `Demo@123` | `/student/dashboard`    |
| Faculty    | `faculty@nexora.edu`     | `FAC-CSE-101` | `Demo@123` | `/faculty/dashboard`    |
| University | `university@nexora.edu`  | `UNI-KITS-001`| `Demo@123` | `/university/dashboard` |
| Admin      | `admin@nexora.edu`       | `ADM-NEX-001` | `Demo@123` | `/admin/dashboard`      |

## Local Setup & Run Commands

### 1. Environment Variables (Optional)
Copy `.env.example` to `.env` if you want to customize `SECRET_KEY` or provide an optional `OPENAI_API_KEY` / `OPENROUTER_API_KEY`. The platform runs deterministically without any LLM API key.

### 2. Backend (FastAPI + SQLite + Uvicorn)
```powershell
cd nexora/backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m app.seed.seed_data
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 0.0.0.0 --port 8000
```
API docs available at `http://localhost:8000/docs`.

### 3. Frontend (React 18 + Vite)
```powershell
cd nexora/frontend
npm install
npm run dev
```
Frontend available at `http://localhost:5173`.
