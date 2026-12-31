# RepoWatch

AI-powered code review, security analysis, unit test generation, and repository-aware assistant platform.

## Architecture

- **Frontend** (`frontend/`): React 18, Vite, Tailwind CSS v4, Lucide icons, Recharts, Axios.
- **Backend** (`backend/`): FastAPI, Pydantic v2, SQLAlchemy 2.0, PostgreSQL (with zero-setup SQLite fallback for local dev), JWT auth + bcrypt + Fernet-encrypted GitHub PAT and per-user Gemini API key storage.
- **Static & AST Analysis** (`backend/app/analysis/`): Python AST visitor (SQLi, `eval`/`exec`, `pickle`, `yaml.load`, shell injection, hardcoded secrets, mutable defaults, cyclomatic complexity), language-aware regex rules (JS/TS, Java, Go, PHP, Docker, configs), and optional Semgrep CLI integration.
- **Multi-Agent AI Review** (`backend/app/agents/`): Four specialized LangGraph agents powered by Gemini (`gemini-3.5-flash` structured JSON outputs with automatic fallback to `gemini-3.5-flash-lite`):
  1. **Bug Detection Agent** — logic errors, null/None dereferences, resource leaks, performance issues.
  2. **Security Analysis Agent** — injections, hardcoded credentials, unsafe auth, CWE classification.
  3. **Test Generation Agent** — unit tests & edge cases (never executed automatically).
  4. **Code Explanation Agent** — maintainability, refactoring suggestions, architecture summary.
- **Repository-Aware RAG Assistant** (`backend/app/rag/`): Line-bounded chunking with hybrid BM25 + Gemini embedding retrieval so only top-ranked code chunks and findings are sent to the LLM.
- **Human-in-the-Loop Approval**: Confirm / False Positive / Mark Fixed triage, unified diff patch copy, automatic quality score recalculation, and explicit test approval — RepoWatch never writes to repositories or executes untrusted code.
- **Quick Snippet Scanner** (`/app/quick-scan` & `POST /api/analyses/snippet`): Instant in-memory static or optional Gemini AI scan for pasted snippets with presets and `Ctrl+Enter` / `⌘+Enter` run shortcut.
- **Quality Gate & Exports**: Passing/Warning/Failing gate badge, copyable Shields.io README score badge, interactive run-to-run diff comparison, and exports to SARIF 2.1.0, Markdown, and JSON.
- **Workspace Productivity**: macOS Spotlight-style `⌘K` / `Ctrl+K` command palette, issue search/sort, bulk triage, **Ask AI** deep-links from any finding, and clickable RAG source inspection with highlighted lines.

## Running Locally (Development)

### 1. Backend
```powershell
cd backend
cp .env.example .env
# Optionally set GEMINI_API_KEY in .env (without it, RepoWatch runs in Static-Only + Retrieval-Only mode)
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```
API docs: `http://localhost:8000/docs`

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` in your browser.

### 3. Run Backend Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

## Running with Docker Compose (PostgreSQL + Semgrep + Nginx)

```bash
cp .env.example .env
# Edit .env and set GEMINI_API_KEY and SECRET_KEY
docker compose up --build
```
- Frontend: `http://localhost:3000`
- Backend API & Swagger docs: `http://localhost:8000/docs`

## API Documentation

See [docs/API.md](docs/API.md) for the complete REST API specification, enumerations, and request/response schemas.

## Email OTP Registration

New account sign-up uses a 2-step **6-digit Email OTP** flow (`POST /api/auth/register/request-otp` → `POST /api/auth/register/verify-otp`) with 10-minute expiry, 30-second resend cooldown, single-use replay protection, and 5-attempt lockout.

Configure either provider in `backend/.env` or Vercel Environment Variables:
- **Resend API:** `RESEND_API_KEY`, `EMAIL_FROM`, `OTP_ALLOW_DEV_PREVIEW=false`
- **SMTP (e.g. Gmail App Password):** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USE_TLS`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`, `OTP_ALLOW_DEV_PREVIEW=false`

If neither provider is configured and `OTP_ALLOW_DEV_PREVIEW=true`, the registration screen shows a clearly labelled **Preview OTP Mode** code for local testing.

## Deploying on Vercel

[vercel.json](vercel.json) configures **Vercel Services (Beta)** so both the Vite React frontend (`/*`) and FastAPI backend (`/api/*`) deploy together under one URL with anti-framing security headers.

Set `ENVIRONMENT=production` and a random 32+ char `SECRET_KEY` in Vercel Project Environment Variables. Attach a **Neon Postgres** database in Vercel Storage (`POSTGRES_URL` is auto-detected) for persistent storage across serverless cold starts.

## Author & License

- **Author:** Dhruv Saldi ([@Dhruv5911](https://github.com/Dhruv5911))
- **Canonical live deployment:** https://repowatch-alpha.vercel.app
- **License:** Copyright © 2026 Dhruv Saldi — **All Rights Reserved** (see [LICENSE](LICENSE)). Viewing is allowed for portfolio/evaluation purposes; copying, redistributing, or redeploying without written permission is prohibited.
