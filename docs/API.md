# RepoWatch REST API

Base URL: `/api` (dev: `http://localhost:8000/api`, proxied by Vite / nginx at the same path).
Interactive OpenAPI docs are served by FastAPI at `/docs` (Swagger UI) and `/redoc`.

All endpoints except `/health`, `/auth/register`, `/auth/register/request-otp`,
`/auth/register/verify-otp` and `/auth/login` require
`Authorization: Bearer <JWT>`.

Errors always have the shape:

```json
{ "detail": "Human readable message" }
```

Validation errors (422) use FastAPI's default `detail: [ {loc, msg, type} ]` list.
Rate-limited requests return `429` with `detail` and a `Retry-After` header.

## Enumerations

| Name | Values |
|---|---|
| severity | `critical`, `high`, `medium`, `low`, `info` |
| category | `bug`, `security`, `performance`, `maintainability`, `testing`, `style` |
| analysis status | `queued`, `fetching`, `analyzing`, `completed`, `failed` |
| analysis mode | `ai` (Gemini agents + static), `static_only` (no API key: real static analysis only), `demo` (bundled sample repo, clearly labelled) |
| issue source | `ai`, `static`, `semgrep` |
| agent | `bug`, `security`, `tests`, `explain`, `static` |
| verification_status | `unverified`, `confirmed`, `false_positive`, `fixed` |
| test approval_status | `pending`, `approved`, `rejected` |

## System

### `GET /health`
```json
{ "status": "ok", "version": "1.0.0", "ai_enabled": true, "model": "gemini-3.5-flash",
  "fallback_model": "gemini-3.5-flash-lite", "semgrep_available": false,
  "langgraph_available": true, "database": "postgresql",
  "otp_required": true, "email_delivery_configured": false,
  "author": "Dhruv Saldi (@Dhruv5911)",
  "canonical_url": "https://repowatch-alpha.vercel.app" }
```

## Authentication

### `POST /auth/register/request-otp`
Body `{ "name": "Ada", "email": "ada@example.com", "password": "min 8 chars" }`
→ `200` `RegisterOTPResponse` (10-minute code expiry, 30s resend cooldown)

```json
// RegisterOTPResponse
{ "otp_token": "signed-jwt", "email": "ada@example.com", "expires_in": 600,
  "resend_in": 30, "delivery_mode": "email | preview", "dev_otp": null,
  "message": "Verification code sent to ada@example.com." }
```
When no email provider (`RESEND_API_KEY` or SMTP) is configured and
`OTP_ALLOW_DEV_PREVIEW=true`, `delivery_mode` is `"preview"` and `dev_otp` carries
the 6-digit code for local/demo testing.

### `POST /auth/register/verify-otp`
Body `{ "name": "Ada", "email": "ada@example.com", "password": "min 8 chars", "otp": "123456", "otp_token": "signed-jwt" }`
→ `201` `TokenResponse` (creates the account with `email_verified: true`; single-use token, locked out with `429` after 5 wrong attempts)

### `POST /auth/register`
Body `{ "name": "Ada", "email": "ada@example.com", "password": "min 8 chars", "otp": "123456", "otp_token": "signed-jwt" }`
→ `201` `TokenResponse`

When `REQUIRE_EMAIL_OTP=true` (default), requests without a verified `otp` and
`otp_token` are rejected with `400`.

### `POST /auth/login`
Body `{ "email": "...", "password": "..." }` → `200` `TokenResponse`

```json
// TokenResponse
{ "access_token": "jwt", "token_type": "bearer", "expires_in": 86400, "user": User }
// User
{ "id": 1, "name": "Ada", "email": "ada@example.com", "created_at": "ISO8601",
  "has_github_token": false, "has_gemini_key": false, "email_verified": true }
```

### `POST /auth/logout` → `204` (revokes the current token server-side)
### `GET /auth/me` → `User`
### `PUT /auth/github-token`
Body `{ "token": "ghp_..." }` → `User`. The token is validated against GitHub, encrypted at rest (Fernet) and never returned.
### `DELETE /auth/github-token` → `User`
### `PUT /auth/gemini-key`
Body `{ "key": "..." }` → `User`. Validated live against Gemini, encrypted at rest (Fernet) and never returned.
### `DELETE /auth/gemini-key` → `User`

## GitHub

### `POST /github/inspect`
Body `{ "url": "https://github.com/owner/repo" }`
```json
{ "owner": "owner", "name": "repo", "full_name": "owner/repo", "html_url": "...",
  "description": "...", "default_branch": "main", "primary_language": "Python",
  "languages": { "Python": 12345, "JavaScript": 2345 }, "stars": 10, "forks": 2,
  "private": false, "size_kb": 1200, "branches": ["main", "dev"] }
```

### `GET /github/tree?url=<repo url>&branch=<branch>`
```json
{ "branch": "main", "truncated": false, "total_files": 120, "analyzable_files": 80,
  "files": [ { "path": "app/main.py", "size": 2048, "language": "Python",
               "analyzable": true, "skip_reason": null } ] }
```
`skip_reason` examples: `"binary"`, `"sensitive"`, `"too_large"`, `"vendored"`, `"unsupported"`.

### `GET /github/file?url=...&branch=...&path=...`
```json
{ "path": "app/main.py", "language": "Python", "size": 2048, "content": "..." }
```

## Repositories

### `GET /repositories`
```json
[ { "id": 1, "github_url": "...", "repository_name": "owner/repo", "primary_language": "Python",
    "created_at": "ISO", "is_demo": false, "analysis_count": 3,
    "last_analysis": AnalysisSummary | null } ]
```
### `DELETE /repositories/{id}` → `204` (cascades analyses, issues, tests)

## Analyses

### `POST /analyses` → `202` `AnalysisDetail`
```json
{ "github_url": "https://github.com/owner/repo", "branch": "main",
  "file_paths": ["app/main.py"],          // empty or omitted = repository-wide
  "agents": ["bug", "security", "tests", "explain"] }   // optional, default all
```

### `POST /analyses/demo` → `202` `AnalysisDetail`
Analyses the bundled intentionally-vulnerable sample project. Mode is `demo`
and the repository name is suffixed with `(demo)`. Results are produced by the
real pipeline, never fabricated.

### `POST /analyses/snippet` → `200` `SnippetScanResponse`
Runs an instant in-memory static (and optional single-shot Gemini AI) scan on a pasted code snippet. Code is never written to disk or executed.
```json
// Request
{ "code": "def f(x): ...", "language": "Python", "filename": "auth.py", "use_ai": false }

// Response
{ "filename": "auth.py", "language": "Python", "lines": 12, "mode": "static_only",
  "quality_score": 78.4, "duration_ms": 14, "issues": [ /* Issue-shaped objects with patch */ ] }
```

### `GET /analyses?repository_id=` → `AnalysisSummary[]`
```json
// AnalysisSummary
{ "id": 7, "repository_id": 1, "repository_name": "owner/repo", "branch": "main",
  "status": "completed", "mode": "ai", "progress": 100, "quality_score": 72.5,
  "total_issues": 18, "created_at": "ISO", "completed_at": "ISO" }
```

### `GET /analyses/{id}` → `AnalysisDetail`
`AnalysisSummary` plus:
```json
{ "stage": "Running security agent", "error": null, "summary": "markdown text",
  "files_analyzed": 23, "severity_counts": { "critical": 1, "high": 3, "medium": 6, "low": 8, "info": 0 },
  "category_counts": { "security": 5, "bug": 7, ... },
  "language_counts": { "Python": 15, "JavaScript": 3 },
  "agent_runs": [ { "agent": "security", "status": "completed|failed|skipped",
                    "issues_found": 5, "duration_ms": 4120, "error": null } ] }
```
Poll every ~2 s while `status` is `queued|fetching|analyzing`.

### `GET /analyses/{id}/issues?severity=&category=&language=&source=` → `Issue[]`
### `GET /analyses/{id}/tests` → `GeneratedTest[]`
### `GET /analyses/{id}/source?path=` → `FileContent`
### `GET /analyses/{id}/compare?against_id=`
Compares the analysis against the previous completed run (or `against_id`) of the same repository, returning `score_delta`, `new_count`, `resolved_count`, and `unchanged_count`.
### `GET /analyses/{id}/export?format=json|markdown|sarif`
Exports the analysis report as JSON, Markdown (`text/markdown`), or SARIF 2.1.0.
### `DELETE /analyses/{id}` → `204`

## Issues (across all of the user's repositories)

### `GET /issues?severity=&category=&language=&repository_id=&analysis_id=&source=&verification_status=&latest_only=true&limit=200`
```json
// Issue
{ "id": 1, "analysis_id": 7, "repository_id": 1, "repository_name": "owner/repo",
  "title": "SQL query built with string formatting", "file_path": "app/db.py",
  "line_number": 42, "end_line": 44, "severity": "critical", "category": "security",
  "description": "Why it matters ...", "code_snippet": "cursor.execute(f\"...\")",
  "suggested_fix": "Use parameterised queries ...", "fixed_code": "cursor.execute(\"... %s\", (x,))",
  "patch": "--- a/app/db.py\n+++ b/app/db.py\n@@ ...",   // unified diff or null
  "language": "Python", "source": "ai", "agent": "security", "confidence": 0.86,
  "cwe": "CWE-89", "verification_status": "unverified", "ai_generated": true }
```

### `PATCH /issues/{id}`
Body `{ "verification_status": "confirmed" }` → `Issue`. This is the human-approval
step; RepoWatch never writes to repositories. Marking an issue `false_positive` or
`fixed` automatically recalculates the parent analysis's `quality_score`.

### `PATCH /issues/bulk`
Body `{ "issue_ids": [1, 2], "verification_status": "confirmed" }` → `{ "updated": 2, "verification_status": "confirmed" }`.
Also recalculates `quality_score` for affected completed analyses.

## Generated tests

```json
// GeneratedTest
{ "id": 1, "analysis_id": 7, "file_path": "tests/test_db.py", "target_file": "app/db.py",
  "language": "Python", "framework": "pytest", "description": "...", "test_code": "...",
  "approval_status": "pending", "created_at": "ISO" }
```
### `PATCH /tests/{id}` Body `{ "approval_status": "approved" }` → `GeneratedTest`
Tests are never executed by the server.

## Dashboard

### `GET /dashboard/stats`
```json
{ "total_repositories": 3, "total_analyses": 9, "total_issues": 120,
  "critical_security_issues": 4, "average_quality_score": 74.2,
  "severity_distribution": [ { "severity": "critical", "count": 4 } ],
  "category_distribution": [ { "category": "security", "count": 30 } ],
  "language_distribution": [ { "language": "Python", "count": 80 } ],
  "issues_over_time": [ { "date": "2026-12-01", "bugs": 4, "security": 2, "total": 9 } ],
  "recent_analyses": [ AnalysisSummary ] }
```
Statistics are computed from the latest completed analysis per repository
(`total_issues`, distributions) and from all analyses (`issues_over_time`, last 30 days).

## AI assistant

### `POST /chat`
```json
{ "repository_id": 1, "analysis_id": 7, "message": "How do I fix the SQL injection in db.py?",
  "history": [ { "role": "user", "content": "..." }, { "role": "assistant", "content": "..." } ] }
```
→
```json
{ "answer": "markdown", "mode": "ai | retrieval_only",
  "sources": [ { "file_path": "app/db.py", "start_line": 30, "end_line": 60, "score": 0.82 } ],
  "related_issues": [ { "id": 3, "title": "...", "severity": "critical", "file_path": "app/db.py", "line_number": 42 } ] }
```
Only the top-ranked code chunks and findings (retrieved via hybrid BM25 / embedding
search) are sent to the model — never the whole repository.
