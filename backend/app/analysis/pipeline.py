"""Background repository analysis pipeline.

Coordinates:
1. Fetching source files from GitHub (or loading the bundled demo project)
2. Running Python AST + pattern static analysers + optional Semgrep
3. Running the 4-agent LangGraph workflow (when Gemini is configured)
4. Deduplicating findings, computing quality score, persisting Issues + GeneratedTests
5. Indexing code chunks for the repository-aware RAG assistant
"""
from collections import Counter
from datetime import datetime, timezone
import time

from app.agents.graph import run_agents_graph
from app.analysis.patterns import analyze_patterns
from app.analysis.python_ast import analyze_python
from app.analysis.scoring import deduplicate, quality_score
from app.analysis.semgrep_runner import run_semgrep, semgrep_available
from app.analysis.types import AgentResult, Finding, SourceFile, TestSuggestion
from app.authentication.security import decrypt_secret
from app.core.config import get_settings
from app.core.logging import get_logger
from app.database.models import Analysis, GeneratedTest, Issue, Repository, User
from app.database.session import SessionLocal
from app.github.client import GitHubClient, parse_github_url
from app.rag.retriever import index_repository_chunks
from app.schemas import ALL_AGENTS
from app.testing.demo_repo import DEMO_FILES

log = get_logger(__name__)


_CONFIG_LANGS = {"JSON", "YAML", "TOML", "INI", "XML", "Other"}


def _update_stage(db, analysis_id: int, status: str, progress: int, stage: str) -> bool:
    row = db.get(Analysis, analysis_id)
    if not row:
        return False
    row.status = status
    row.progress = progress
    row.stage = stage
    db.commit()
    return True


def _fetch_github_files(
    github_url: str,
    branch: str | None,
    requested_files: list[str],
    github_token: str | None,
) -> tuple[list[SourceFile], str, str | None]:
    settings = get_settings()
    ref = parse_github_url(github_url)
    with GitHubClient(token=github_token) as gh:
        archive_texts: dict[str, str] | None = None
        try:
            repo_meta = gh.get_repo(ref)
            size_kb = int(repo_meta.get("size") or 0)
            if size_kb > settings.max_repo_size_kb:
                raise ValueError(f"Repository size ({size_kb} KB) exceeds limit ({settings.max_repo_size_kb} KB)")
            target_branch = branch or repo_meta.get("default_branch") or "main"
            primary_lang = repo_meta.get("language")
            is_private = bool(repo_meta.get("private"))
            tree_files, _ = gh.get_tree(ref, target_branch, allow_archive_fallback=False)
        except Exception as exc:
            from app.github.client import GitHubError
            if not (isinstance(exc, GitHubError) and exc.status_code == 429):
                raise
            target_branch, tree_files, archive_texts = gh.get_archive_files(ref, branch)
            primary_lang = None
            is_private = False

        analyzable = [f for f in tree_files if f.analyzable]
        if requested_files:
            wanted = set(requested_files)
            analyzable = [f for f in analyzable if f.path in wanted]

        # Prioritise core code files over configs when capping
        analyzable.sort(key=lambda f: (f.language in ("JSON", "YAML", "TOML", "INI", "XML"), f.size))
        selected = analyzable[: settings.max_files_per_analysis]

        files: list[SourceFile] = []
        total_bytes = 0
        for item in selected:
            if total_bytes + item.size > settings.max_total_bytes:
                break
            text = archive_texts.get(item.path) if archive_texts is not None else None
            if text is None and not is_private:
                text = gh.get_raw_file_text(ref, target_branch, item.path)
            if text is None and archive_texts is None:
                text = gh.get_blob_text(ref, item.sha)
            if text is None:
                continue
            total_bytes += len(text.encode("utf-8", errors="ignore"))
            files.append(SourceFile(path=item.path, language=item.language, content=text))
    return files, target_branch, primary_lang


def run_analysis_job(analysis_id: int) -> None:
    """Entry point executed by FastAPI BackgroundTasks."""
    db = SessionLocal()
    try:
        analysis = db.get(Analysis, analysis_id)
        if not analysis:
            return
        repo = db.get(Repository, analysis.repository_id)
        user = db.get(User, repo.user_id) if repo else None
        if not repo or not user:
            return

        is_demo = repo.is_demo
        settings = get_settings()
        user_gemini_key = decrypt_secret(user.gemini_key_encrypted)
        ai_active = bool((user_gemini_key or settings.gemini_api_key or "").strip())
        analysis.mode = "demo" if is_demo else ("ai" if ai_active else "static_only")
        db.commit()

        # 1. Fetch files
        if not _update_stage(db, analysis_id, "fetching", 15, "Fetching repository source files"):
            return
        if is_demo:
            files = DEMO_FILES
            branch = analysis.branch or "main"
        else:
            token = decrypt_secret(user.github_token_encrypted)
            files, branch, primary_lang = _fetch_github_files(
                repo.github_url, analysis.branch, analysis.requested_files or [], token
            )
            analysis.branch = branch
            if primary_lang and not repo.primary_language:
                repo.primary_language = primary_lang
            db.commit()

        if not files:
            raise ValueError("No analyzable source files were found in the selected scope.")

        # 2. Static analysis (Python AST + patterns + optional Semgrep)
        if not _update_stage(db, analysis_id, "analyzing", 35, "Running static & AST analysis"):
            return
        t_static = time.monotonic()
        static_findings: list[Finding] = []
        for f in files:
            if f.language == "Python":
                static_findings.extend(analyze_python(f))
            static_findings.extend(analyze_patterns(f))

        if semgrep_available():
            if not _update_stage(db, analysis_id, "analyzing", 45, "Running Semgrep security rules"):
                return
            static_findings.extend(run_semgrep(files))
        static_duration_ms = int((time.monotonic() - t_static) * 1000)

        # 3. Multi-agent LangGraph AI review
        requested_agents = analysis.requested_agents or list(ALL_AGENTS)
        if not _update_stage(db, analysis_id, "analyzing", 60, "Running LangGraph AI agents"):
            return
        agent_results, summary_parts = run_agents_graph(
            files, requested_agents, static_findings, api_key=user_gemini_key
        )

        # 4. Aggregate, deduplicate, score
        if not _update_stage(db, analysis_id, "analyzing", 85, "Scoring findings & indexing RAG context"):
            return
        all_findings: list[Finding] = list(static_findings)
        all_tests: list[TestSuggestion] = []
        agent_runs_json: list[dict] = [
            {"agent": "static", "status": "completed", "issues_found": len(static_findings), "duration_ms": static_duration_ms, "error": None}
        ]
        for ar in agent_results:
            all_findings.extend(ar.findings)
            all_tests.extend(ar.tests)
            agent_runs_json.append({
                "agent": ar.agent,
                "status": ar.status,
                "issues_found": len(ar.findings),
                "duration_ms": ar.duration_ms,
                "error": ar.error,
            })

        deduped = deduplicate(all_findings)
        total_lines = sum(len(f.lines) for f in files)
        score = quality_score(deduped, len(files), total_lines)
        lang_counts = dict(Counter(f.language or "Other" for f in files))

        if not repo.primary_language and lang_counts:
            code_langs = [(k, v) for k, v in lang_counts.items() if k not in _CONFIG_LANGS]
            top_pool = code_langs or list(lang_counts.items())
            repo.primary_language = max(top_pool, key=lambda kv: kv[1])[0]

        # Index chunks (embedding HTTP call happens before DB write lock) and commit atomically below.
        index_repository_chunks(db, repo.id, analysis.id, files, api_key=user_gemini_key, commit=False)

        for f in deduped:
            db.add(Issue(
                analysis_id=analysis.id,
                title=f.title,
                file_path=f.file_path,
                line_number=f.line_number,
                end_line=f.end_line,
                severity=f.severity,
                category=f.category,
                description=f.description,
                code_snippet=f.code_snippet,
                suggested_fix=f.suggested_fix,
                fixed_code=f.fixed_code,
                language=f.language,
                source=f.source,
                agent=f.agent,
                confidence=f.confidence,
                cwe=f.cwe,
                verification_status="unverified",
            ))

        for t in all_tests:
            db.add(GeneratedTest(
                analysis_id=analysis.id,
                file_path=t.file_path,
                target_file=t.target_file,
                language=t.language,
                framework=t.framework,
                description=t.description,
                test_code=t.test_code,
                approval_status="pending",
            ))

        # Build summary
        sev_counts = Counter(f.severity for f in deduped)
        info_cnt = sev_counts.get("info", 0)
        info_part = f", {info_cnt} info" if info_cnt else ""
        header = (
            f"Analysed **{len(files)}** file(s) ({total_lines:,} lines) on branch `{branch}` "
            f"and found **{len(deduped)}** issue(s) "
            f"({sev_counts.get('critical', 0)} critical, {sev_counts.get('high', 0)} high, "
            f"{sev_counts.get('medium', 0)} medium, {sev_counts.get('low', 0)} low{info_part})."
        )
        if not ai_active:
            header += "\n\n*Static-only mode: Gemini API key is not configured, so AI agents were skipped.*"
        elif is_demo:
            header += "\n\n*Demo mode: Analysed the bundled intentionally-vulnerable sample project using the live pipeline.*"
        if summary_parts:
            header += "\n\n" + "\n\n".join(summary_parts)

        analysis.status = "completed"
        analysis.progress = 100
        analysis.stage = "Completed"
        analysis.quality_score = score
        analysis.total_issues = len(deduped)
        analysis.files_analyzed = len(files)
        analysis.total_lines = total_lines
        analysis.language_counts = lang_counts
        analysis.agent_runs = agent_runs_json
        analysis.summary = header
        analysis.completed_at = datetime.now(timezone.utc)
        db.commit()
    except Exception as exc:
        log.exception("Analysis %s failed: %s", analysis_id, exc)
        db.rollback()
        row = db.get(Analysis, analysis_id)
        if row:
            row.status = "failed"
            row.progress = 100
            row.stage = "Failed"
            row.error = str(exc)[:1000]
            row.completed_at = datetime.now(timezone.utc)
            db.commit()
    finally:
        db.close()
