import os
import smtplib
from email.message import EmailMessage

from dotenv import load_dotenv

load_dotenv()


def send_password_reset_email(to_email: str, full_name: str, reset_link: str) -> None:
    """Send a password reset email containing a one-time reset link via configured SMTP."""
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_password = os.getenv("SMTP_PASSWORD", "").replace(" ", "").strip()
    from_email = os.getenv("SMTP_FROM_EMAIL", smtp_user).strip() or smtp_user

    if not smtp_user or not smtp_password:
        raise RuntimeError("SMTP credentials are not configured in backend/.env.")

    msg = EmailMessage()
    msg["Subject"] = "NEXORA — Reset Your Password"
    msg["From"] = f"NEXORA Support <{from_email}>"
    msg["To"] = to_email

    text_body = (
        f"Hello {full_name},\n\n"
        f"We received a request to reset your NEXORA password.\n"
        f"Click the link below to set a new password (valid for 15 minutes):\n\n"
        f"{reset_link}\n\n"
        f"If you did not request this, you can safely ignore this email.\n"
    )
    html_body = f"""
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
      <h2 style="color: #0B1F3A; margin-top: 0;">Reset Your NEXORA Password</h2>
      <p style="color: #334155; font-size: 14px;">Hello <strong>{full_name}</strong>,</p>
      <p style="color: #334155; font-size: 14px;">
        We received a request to reset your account password. Click the button below to choose a new password. This link expires in <strong>15 minutes</strong>.
      </p>
      <p style="margin: 24px 0;">
        <a href="{reset_link}" style="background-color: #0F766E; color: #ffffff; padding: 12px 22px; text-decoration: none; border-radius: 8px; font-weight: bold; font-size: 14px; display: inline-block;">
          Reset Password
        </a>
      </p>
      <p style="color: #64748b; font-size: 12px;">
        Or copy and paste this URL into your browser:<br />
        <a href="{reset_link}" style="color: #1E3A8A;">{reset_link}</a>
      </p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 20px 0;" />
      <p style="color: #94a3b8; font-size: 11px; margin-bottom: 0;">
        If you did not request a password reset, no action is needed.
      </p>
    </div>
    """

    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.ehlo()
        server.starttls()
        server.ehlo()
        server.login(smtp_user, smtp_password)
        server.send_message(msg)
