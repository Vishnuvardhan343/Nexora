"""CLI utility to create the first real Institution Admin / University Head account."""
import getpass
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from app.auth.security import get_password_hash
from app.database import Base, SessionLocal, engine
from app.models.admin_models import ensure_admin_columns
from app.models.models import User


def main() -> None:
    Base.metadata.create_all(bind=engine)
    ensure_admin_columns(engine)

    print("=== NEXORA Institutional Account Provisioner ===")
    full_name = input("Full Name: ").strip()
    email = input("Official Email: ").strip().lower()
    college_id = input("Official ID (e.g. ADM-001): ").strip()
    institution = input("Institution Name: ").strip()
    role = input("Role [admin / university] (default: admin): ").strip().lower() or "admin"
    if role not in {"admin", "university"}:
        print("Role must be 'admin' or 'university'.")
        sys.exit(1)
    password = getpass.getpass("Password (min 8 chars): ")
    if len(password) < 8:
        print("Password must be at least 8 characters.")
        sys.exit(1)

    db = SessionLocal()
    try:
        if db.query(User).filter((User.email == email) | (User.college_id == college_id)).first():
            print("A user with that email or ID already exists.")
            sys.exit(1)
        u = User(
            full_name=full_name,
            email=email,
            college_id=college_id,
            password_hash=get_password_hash(password),
            role=role,
            institution=institution,
            department="Administration" if role == "admin" else "Academic Affairs",
            must_change_password=False,
            status="Active",
        )
        db.add(u)
        db.commit()
        print(f"Created {role} account for {full_name} ({email}).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
