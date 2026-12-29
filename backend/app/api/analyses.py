"""Analysis creation, demo analysis, snippet scanner, polling, issues/tests sub-resources, and deletion."""
from collections import defaultdict
import os
import time
from typing import Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.agents.graph import _convert_issue
from app.agents.llm import generate_structured
from app.agents.schemas import IssueBatchOutput
from app.analysis.patterns import analyze_patterns
from app.analysis.pipeline import run_analysis_job
from app.analysis.python_ast import analyze_python
from app.analysis.scoring import deduplicate, make_patch, quality_score
from app.analysis.types import SourceFile
from app.api.serializers import serialize_analysis_detail, serialize_analysis_summary, serialize_issue
from app.authentication.dependencies import get_current_user
from app.authentication.security import decrypt_secret
from app.core.config import get_settings
from app.core.rate_limit import analysis_limiter
from app.database.models import Analysis, CodeChunk, GeneratedTest, Issue, Repository, User
from app.database.session import get_db
from app.github.client import GitHubClient, parse_github_url
from app.schemas import (
    ALL_AGENTS, AnalysisCreate, AnalysisDetail, AnalysisSummary,
    GeneratedTestOut, IssueOut, SnippetScanRequest, SnippetScanResponse,
)
from app.security.file_safety import normalize_repo_path
from app.testing.demo_repo import DEMO_FILES, DEMO_LANGUAGE, DEMO_REPO_NAME, DEMO_REPO_URL

router = APIRouter(prefix="/analyses", tags=["Analyses"])

_SNIPPET_EXT = {
    "Python": "snippet.py",
    "JavaScript": "snippet.js",
    "TypeScript": "snippet.ts",
    "Java": "Snippet.java",
    "Go": "snippet.go",
    "PHP": "snippet.php",
    "Ruby": "snippet.rb",
    "Dockerfile": "Dockerfile",
    "YAML": "config.yml",
}


def _owned_analysis(db: Session, analysis_id: int, user_id: int) -> tuple[Analysis, Repository]:
    row = db.get(Analysis, analysis_id)
    if not row:
        raise HTTPException(status_code=404, detail="Analysis not found")
    repo = db.get(Repository, row.repository_id)
    if not repo or repo.user_id != user_id:
        raise HTTPException(status_code=404, detail="Analysis not found")
    return row, repo


@router.post("", response_model=AnalysisDetail, status_code=status.HTTP_202_ACCEPTED,
             dependencies=[Depends(analysis_limiter)])
def create_analysis(
    body: AnalysisCreate,
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ref = parse_github_url(body.github_url)
    clean_paths: list[str] = []
    for p in body.file_paths:
        try:
            clean_paths.append(normalize_repo_path(p))
        except ValueError:
            raise HTTPException(status_code=422, detail=f"Invalid file path: {p}")

    repo = db.scalar(
        select(Repository).where(Repository.user_id == user.id, Repository.github_url == ref.url)
    )
    if not repo:
        repo = Repository(
            user_id=user.id,
            github_url=ref.url,
            repository_name=ref.full_name,
            is_demo=False,
        )
        db.add(repo)
        try:
            db.commit()
            db.refresh(repo)
        except IntegrityError:
            db.rollback()
            repo = db.scalar(
                select(Repository).where(Repository.user_id == user.id, Repository.github_url == ref.url)
            )
            if not repo:
                raise

    settings = get_settings()
    ai_ready = bool((decrypt_secret(user.gemini_key_encrypted) or settings.gemini_api_key or "").strip())
    analysis = Analysis(
        repository_id=repo.id,
        status="queued",
        mode="ai" if ai_ready else "static_only",
        branch=body.branch,
        requested_files=clean_paths,
        requested_agents=list(body.agents or ALL_AGENTS),
        progress=5,
        stage="Queued",
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)
    if os.getenv("VERCEL"):
        analysis_id = analysis.id
        repo_name = repo.repository_name
        db.expire_all()
        run_analysis_job(analysis_id)
        analysis = db.get(Analysis, analysis_id)
        return serialize_analysis_detail(analysis, repo_name)
    background_tasks.add_task(run_analysis_job, analysis.id)
    return serialize_analysis_detail(analysis, repo.repository_name)


@router.post("/demo", response_model=AnalysisDetail, status_code=status.HTTP_202_ACCEPTED,
             dependencies=[Depends(analysis_limiter)])
def create_demo_analysis(
    background_tasks: BackgroundTasks,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    repo = db.scalar(
        select(Repository).where(Repository.user_id == user.id, Repository.github_url == DEMO_REPO_URL)
    )
    if not repo:
        repo = Repository(
            user_id=user.id,
            github_url=DEMO_REPO_URL,
            repository_name=DEMO_REPO_NAME,
            primary_language=DEMO_LANGUAGE,
            is_demo=True,
        )
        db.add(repo)
        try:
            db.commit()
            db.refresh(repo)
        except IntegrityError:
            db.rollback()
            repo = db.scalar(
                select(Repository).where(Repository.user_id == user.id, Repository.github_url == DEMO_REPO_URL)
            )
            if not repo:
                raise

    analysis = Analysis(
        repository_id=repo.id,
        status="queued",
        mode="demo",
        branch="main",
        requested_files=[],
        requested_agents=list(ALL_AGENTS),
        progress=5,
        stage="Queued (demo sample)",
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)
    if os.getenv("VERCEL"):
        analysis_id = analysis.id
        repo_name = repo.repository_name
        db.expire_all()
        run_analysis_job(analysis_id)
        analysis = db.get(Analysis, analysis_id)
        return serialize_analysis_detail(analysis, repo_name)
    background_tasks.add_task(run_analysis_job, analysis.id)
    return serialize_analysis_detail(analysis, repo.repository_name)


@router.post("/snippet", response_model=SnippetScanResponse, dependencies=[Depends(analysis_limiter)])
def scan_snippet(
    body: SnippetScanRequest,
    user: User = Depends(get_current_user),
):
    """Run an instant in-memory static (+ optional Gemini AI) scan on a pasted code snippet.

    Never persists snippet contents to disk and never executes submitted code.
    """
    t0 = time.monotonic()
    language = body.language.strip() or "Python"
    default_name = _SNIPPET_EXT.get(language, "snippet.txt")
    raw_name = (body.filename or "").strip()
    if raw_name:
        try:
            filename = normalize_repo_path(raw_name)
        except ValueError:
            filename = default_name
    else:
        filename = default_name

    src = SourceFile(path=filename, language=language, content=body.code)
    findings = []
    if language == "Python":
        findings.extend(analyze_python(src))
    findings.extend(analyze_patterns(src))

    settings = get_settings()
    effective_key = (decrypt_secret(user.gemini_key_encrypted) or settings.gemini_api_key or "").strip()
    mode = "static_only"
    if body.use_ai and effective_key:
        try:
            numbered = "\n".join(f"{i:4d} | {line}" for i, line in enumerate(src.lines, start=1))
            sys_prompt = (
                "You are RepoWatch's fast inline code reviewer. Identify real bugs, logic errors, "
                "and security vulnerabilities (with CWE when applicable) in the provided snippet. "
                "Cite accurate 1-based line_number and provide concrete suggested_fix and fixed_code."
            )
            usr_prompt = f"=== FILE: {src.path} (language: {src.language}) ===\n{numbered}"
            out = generate_structured(sys_prompt, usr_prompt, IssueBatchOutput, api_key=effective_key)
            by_path = {src.path: src}
            for raw in out.issues:
                converted = _convert_issue(raw, by_path, "security", "security")
                if converted:
                    findings.append(converted)
            mode = "ai"
        except Exception:
            mode = "static_only"

    deduped = deduplicate(findings)
    total_lines = len(src.lines)
    score = quality_score(deduped, 1, total_lines)
    duration_ms = int((time.monotonic() - t0) * 1000)

    serialized = [
        {
            "title": f.title,
            "file_path": f.file_path,
            "line_number": f.line_number,
            "end_line": f.end_line,
            "severity": f.severity,
            "category": f.category,
            "description": f.description,
            "code_snippet": f.code_snippet,
            "suggested_fix": f.suggested_fix,
            "fixed_code": f.fixed_code,
            "patch": make_patch(f.file_path, f.code_snippet, f.fixed_code),
            "language": f.language,
            "source": f.source,
            "agent": f.agent,
            "confidence": f.confidence,
            "cwe": f.cwe,
            "ai_generated": f.source == "ai",
        }
        for f in deduped
    ]
    return SnippetScanResponse(
        filename=filename,
        language=language,
        lines=total_lines,
        mode=mode,
        quality_score=score,
        duration_ms=duration_ms,
        issues=serialized,
    )


@router.get("", response_model=list[AnalysisSummary])
def list_analyses(
    repository_id: int | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Analysis, Repository.repository_name)
        .join(Repository, Analysis.repository_id == Repository.id)
        .where(Repository.user_id == user.id)
        .order_by(Analysis.created_at.desc())
    )
    if repository_id is not None:
        stmt = stmt.where(Analysis.repository_id == repository_id)
    rows = db.execute(stmt).all()
    return [serialize_analysis_summary(a, name) for a, name in rows]


@router.get("/{analysis_id}", response_model=AnalysisDetail)
def get_analysis(
    analysis_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a, repo = _owned_analysis(db, analysis_id, user.id)
    return serialize_analysis_detail(a, repo.repository_name)


@router.get("/{analysis_id}/issues", response_model=list[IssueOut])
def get_analysis_issues(
    analysis_id: int,
    severity: str | None = Query(default=None),
    category: str | None = Query(default=None),
    language: str | None = Query(default=None),
    source: str | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a, repo = _owned_analysis(db, analysis_id, user.id)
    stmt = select(Issue).where(Issue.analysis_id == a.id)
    if severity:
        stmt = stmt.where(Issue.severity == severity)
    if category:
        stmt = stmt.where(Issue.category == category)
    if language:
        stmt = stmt.where(Issue.language == language)
    if source:
        stmt = stmt.where(Issue.source == source)
    return [serialize_issue(iss, repo) for iss in db.scalars(stmt)]


@router.get("/{analysis_id}/tests", response_model=list[GeneratedTestOut])
def get_analysis_tests(
    analysis_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a, _ = _owned_analysis(db, analysis_id, user.id)
    return list(db.scalars(select(GeneratedTest).where(GeneratedTest.analysis_id == a.id)))


@router.get("/{analysis_id}/export")
def export_analysis(
    analysis_id: int,
    format: Literal["json", "markdown", "sarif"] = Query(default="json"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Export an analysis as JSON, Markdown report, or SARIF 2.1.0."""
    a, repo = _owned_analysis(db, analysis_id, user.id)
    detail = serialize_analysis_detail(a, repo.repository_name)
    issues = [serialize_issue(iss, repo) for iss in a.issues]

    if format == "json":
        return {"analysis": detail.model_dump(mode="json"), "issues": [i.model_dump(mode="json") for i in issues]}

    if format == "markdown":
        lines = [
            f"# RepoWatch Report — {repo.repository_name}",
            f"- **Branch:** `{a.branch or 'main'}`",
            f"- **Mode:** `{a.mode}`",
            f"- **Quality score:** {a.quality_score if a.quality_score is not None else '—'}/100",
            f"- **Total issues:** {a.total_issues}",
            "",
            a.summary or "",
            "",
            "## Findings",
        ]
        for i in issues:
            loc = f"{i.file_path}:{i.line_number}" if i.line_number else i.file_path
            lines.append(f"### [{i.severity.upper()}] {i.title} (`{loc}`)")
            lines.append(f"- **Category:** {i.category} · **Source:** {i.source} · **Status:** {i.verification_status}")
            if i.cwe:
                lines.append(f"- **CWE:** {i.cwe}")
            lines.append(f"\n{i.description}\n")
            if i.suggested_fix:
                lines.append(f"**Suggested fix:** {i.suggested_fix}\n")
        return Response(
            content="\n".join(lines),
            media_type="text/markdown; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="repowatch-{analysis_id}.md"'},
        )

    # SARIF 2.1.0
    level_map = {"critical": "error", "high": "error", "medium": "warning", "low": "note", "info": "note"}
    sarif = {
        "$schema": "https://json.schemastore.org/sarif-2.1.0.json",
        "version": "2.1.0",
        "runs": [{
            "tool": {"driver": {"name": "RepoWatch", "version": "1.0.0"}},
            "results": [
                {
                    "ruleId": i.cwe or f"{i.source}.{i.category}",
                    "level": level_map.get(i.severity, "warning"),
                    "message": {"text": f"{i.title}: {i.description}"},
                    "locations": [{
                        "physicalLocation": {
                            "artifactLocation": {"uri": i.file_path},
                            "region": {"startLine": i.line_number or 1},
                        }
                    }],
                }
                for i in issues
            ],
        }],
    }
    return sarif


@router.get("/{analysis_id}/source")
def get_analysis_source_file(
    analysis_id: int,
    path: str = Query(..., min_length=1),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch a single source file from this analysis (demo bundle or GitHub)."""
    a, repo = _owned_analysis(db, analysis_id, user.id)
    try:
        clean_path = normalize_repo_path(path)
    except ValueError:
        raise HTTPException(status_code=422, detail="Invalid file path")

    if repo.is_demo:
        for df in DEMO_FILES:
            if df.path == clean_path:
                return {"path": df.path, "language": df.language, "size": len(df.content), "content": df.content}
        raise HTTPException(status_code=404, detail="File not found in demo repository")

    ref = parse_github_url(repo.github_url)
    token = decrypt_secret(user.github_token_encrypted)
    with GitHubClient(token=token) as gh:
        return gh.get_file(ref, a.branch or "main", clean_path)


@router.get("/{analysis_id}/compare")
def compare_analysis(
    analysis_id: int,
    against_id: int | None = Query(default=None),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Compare an analysis against a previous completed analysis of the same repository."""
    current, repo = _owned_analysis(db, analysis_id, user.id)
    if against_id is not None:
        baseline, base_repo = _owned_analysis(db, against_id, user.id)
        if base_repo.id != repo.id:
            raise HTTPException(status_code=400, detail="Can only compare analyses of the same repository")
    else:
        baseline = db.scalar(
            select(Analysis)
            .where(
                Analysis.repository_id == repo.id,
                Analysis.status == "completed",
                Analysis.id < current.id,
            )
            .order_by(Analysis.id.desc())
        )

    if not baseline:
        return {"has_baseline": False}

    def sig(iss: Issue) -> tuple[str, str, str]:
        return (iss.file_path, iss.title, iss.category)

    cur_groups: dict[tuple[str, str, str], list[Issue]] = defaultdict(list)
    base_groups: dict[tuple[str, str, str], list[Issue]] = defaultdict(list)
    for i in sorted(current.issues, key=lambda x: x.line_number or 0):
        cur_groups[sig(i)].append(i)
    for i in sorted(baseline.issues, key=lambda x: x.line_number or 0):
        base_groups[sig(i)].append(i)

    new_issues: list[Issue] = []
    resolved_issues: list[Issue] = []
    unchanged = 0
    for k in set(cur_groups) | set(base_groups):
        c_list = cur_groups.get(k, [])
        b_list = base_groups.get(k, [])
        common = min(len(c_list), len(b_list))
        unchanged += common
        if len(c_list) > common:
            new_issues.extend(c_list[common:])
        if len(b_list) > common:
            resolved_issues.extend(b_list[common:])

    score_delta = None
    if current.quality_score is not None and baseline.quality_score is not None:
        score_delta = round(current.quality_score - baseline.quality_score, 1)

    return {
        "has_baseline": True,
        "baseline_id": baseline.id,
        "baseline_created_at": baseline.created_at,
        "baseline_score": baseline.quality_score,
        "score_delta": score_delta,
        "new_count": len(new_issues),
        "resolved_count": len(resolved_issues),
        "unchanged_count": unchanged,
        "new_issues": [serialize_issue(i, repo) for i in new_issues[:20]],
        "resolved_issues": [serialize_issue(i, repo) for i in resolved_issues[:20]],
    }


@router.delete("/{analysis_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_analysis(
    analysis_id: int,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    a, _ = _owned_analysis(db, analysis_id, user.id)
    db.execute(delete(CodeChunk).where(CodeChunk.analysis_id == a.id))
    db.delete(a)
    db.commit()
