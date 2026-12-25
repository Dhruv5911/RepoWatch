# RepoWatch

AI-powered code review, security analysis, unit test generation, and repository-aware assistant platform.

## Architecture

- **Frontend** (`frontend/`): React 18, Vite, Tailwind CSS v4, Lucide icons, Recharts, Axios.
- **Backend** (`backend/`): FastAPI, Pydantic v2, SQLAlchemy 2.0, PostgreSQL (with zero-setup SQLite fallback for local dev), JWT auth + bcrypt + Fernet-encrypted GitHub PAT storage.
- **Static & AST Analysis** (`backend/app/analysis/`): Python AST visitor (SQLi, `eval`/`exec`, `pickle`, `yaml.load`, shell injection, hardcoded secrets, mutable defaults, cyclomatic complexity), language-aware regex rules (JS/TS, Java, Go, PHP, Docker, configs), and optional Semgrep CLI integration.
- **Multi-Agent AI Review** (`backend/app/agents/`): Four specialized LangGraph agents powered by Gemini (`gemini-2.5-flash` structured JSON outputs):
  1. **Bug Detection Agent** — logic errors, null/None dereferences, resource leaks, performance issues.
  2. **Security Analysis Agent** — injections, hardcoded credentials, unsafe auth, CWE classification.
  3. **Test Generation Agent** — unit tests & edge cases (never executed automatically).
  4. **Code Explanation Agent** — maintainability, refactoring suggestions, architecture summary.
- **Repository-Aware RAG Assistant** (`backend/app/rag/`): Line-bounded chunking with hybrid BM25 + Gemini embedding retrieval so only top-ranked code chunks and findings are sent to the LLM.
- **Human-in-the-Loop Approval**: Confirm / False Positive / Mark Fixed triage, unified diff patch copy, and explicit test approval — RepoWatch never writes to repositories or executes untrusted code.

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

## Quick Scan
Use `/app/quick-scan` to inspect pasted snippets in memory. Supports Python, JavaScript, TypeScript, Go, Java, PHP, Ruby, Dockerfile, and YAML.
