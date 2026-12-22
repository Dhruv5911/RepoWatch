"""Bundled intentionally-vulnerable sample project for Demo Mode.

When a user triggers `POST /analyses/demo`, RepoWatch runs its REAL static
and (if configured) AI pipeline against these files — never fabricated results.
"""
from app.analysis.types import SourceFile

DEMO_REPO_URL = "https://github.com/repowatch-demo/flask-shop-sample"
DEMO_REPO_NAME = "repowatch-demo/flask-shop-sample (demo)"
DEMO_LANGUAGE = "Python"

DEMO_FILES: list[SourceFile] = [
    SourceFile(
        path="app/auth.py",
        language="Python",
        content='''import hashlib
import sqlite3

JWT_SECRET = "super-secret-signing-key-2026"
API_SECRET_TOKEN = "demo-hardcoded-api-secret-998877"


def hash_password(password: str) -> str:
    return hashlib.md5(password.encode()).hexdigest()


def authenticate_user(db_path: str, email: str, password: str):
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()
    query = f"SELECT id, email, role FROM users WHERE email = '{email}' AND password_hash = '{hash_password(password)}'"
    cur.execute(query)
    row = cur.fetchone()
    conn.close()
    return row
''',
    ),
    SourceFile(
        path="app/orders.py",
        language="Python",
        content='''import pickle
import subprocess
import yaml


def import_order_manifest(raw_yaml: str):
    return yaml.load(raw_yaml)


def restore_cart_session(payload: bytes):
    return pickle.loads(payload)


def generate_invoice_pdf(invoice_id: str, output_dir: str, extra_flags: list = []):
    cmd = f"wkhtmltopdf /tmp/{invoice_id}.html {output_dir}/{invoice_id}.pdf"
    subprocess.run(cmd, shell=True)
    extra_flags.append(invoice_id)
    return extra_flags


def parse_discount_expression(expr: str):
    try:
        return eval(expr)
    except:
        return 0
''',
    ),
    SourceFile(
        path="frontend/cart.js",
        language="JavaScript",
        content='''export function renderCartBanner(username, note) {
  const banner = document.getElementById("cart-banner");
  if (username == null) {
    console.log("Anonymous visitor");
  }
  banner.innerHTML = "Welcome back, " + username + " — Note: " + note;
}

export async function fetchOrderTotal(orderId) {
  const token = Math.random().toString(36).slice(2);
  const res = await fetch(`/api/orders/${orderId}?trace=${token}`);
  return res.json();
}
''',
    ),
]
