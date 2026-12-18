import os
import time
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.database import Base, SessionLocal, engine
from app.agents.base import BaseAgent
from app.models.admin_models import ApiLog, FeatureFlag, ensure_admin_columns
from app.routes import admin_routes, auth_routes, faculty_routes, hod_routes, student_interactive_routes, student_routes, support_routes, university_routes
from app.seed.admin_seed import seed_admin_data
from app.seed.faculty_seed import seed_faculty_data
from app.seed.seed_data import seed_database
from app.seed.university_seed import seed_university_data

from pathlib import Path
_ENV_FILE = Path(__file__).resolve().parents[1] / ".env"
if _ENV_FILE.exists():
    load_dotenv(_ENV_FILE, override=False)
load_dotenv(override=False)


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    ensure_admin_columns(engine)
    db = SessionLocal()
    try:
        seed_database(db)
        seed_faculty_data(db)
        seed_university_data(db)
        seed_admin_data(db)
        BaseAgent.sync_db_keys(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="NEXORA Agentic AI Platform API",
    description="Phase 1 API connecting university curricula with industry readiness.",
    version="1.0.0",
    lifespan=lifespan,
)

cors_origins_raw = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
cors_origins = [origin.strip() for origin in cors_origins_raw.split(",") if origin.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_routes.router)
app.include_router(student_interactive_routes.router)
app.include_router(student_routes.router)
app.include_router(faculty_routes.router)
app.include_router(hod_routes.router)
app.include_router(university_routes.router)
app.include_router(admin_routes.router)
app.include_router(support_routes.router)


@app.middleware("http")
async def api_telemetry_and_maintenance_middleware(request: Request, call_next):
    path = request.url.path
    if not path.startswith("/api"):
        return await call_next(request)

    # Check Maintenance Mode (never block health, auth, or admin routes)
    exempt_prefixes = ("/api/health", "/api/auth", "/api/admin")
    if not path.startswith(exempt_prefixes) and request.method != "OPTIONS":
        db = SessionLocal()
        try:
            maint_flag = db.query(FeatureFlag).filter(FeatureFlag.flag_key == "maintenance_mode").first()
            if maint_flag and maint_flag.flag_value:
                return JSONResponse(
                    status_code=503,
                    content={"detail": "NEXORA is currently in maintenance mode. Please try again shortly."},
                )
        except Exception:
            pass
        finally:
            db.close()

    start = time.perf_counter()
    response = await call_next(request)
    latency_ms = int((time.perf_counter() - start) * 1000)

    # Record API telemetry (skip noisy polling on /api/health and /api/admin/apis)
    if not path.startswith("/api/health") and request.method != "OPTIONS":
        db = SessionLocal()
        try:
            db.add(
                ApiLog(
                    method=request.method,
                    path=path,
                    status_code=response.status_code,
                    latency_ms=latency_ms,
                    error_detail=f"HTTP {response.status_code}" if response.status_code >= 400 else None,
                )
            )
            db.commit()
        except Exception:
            db.rollback()
        finally:
            db.close()

    return response


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "nexora-backend", "phase": 1}
