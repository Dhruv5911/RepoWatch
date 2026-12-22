"""Shared ORM -> Pydantic serialisers for analyses, issues and repositories."""
from collections import Counter

from app.analysis.scoring import make_patch
from app.database.models import Analysis, Issue, Repository
from app.schemas import AnalysisDetail, AnalysisSummary, IssueOut, SEVERITIES


def serialize_analysis_summary(a: Analysis, repo_name: str) -> AnalysisSummary:
    return AnalysisSummary(
        id=a.id,
        repository_id=a.repository_id,
        repository_name=repo_name,
        branch=a.branch,
        status=a.status,
        mode=a.mode,
        progress=a.progress,
        quality_score=a.quality_score,
        total_issues=a.total_issues,
        created_at=a.created_at,
        completed_at=a.completed_at,
    )


def serialize_analysis_detail(a: Analysis, repo_name: str) -> AnalysisDetail:
    sev_counts = {s: 0 for s in SEVERITIES}
    cat_counts: Counter[str] = Counter()
    for iss in a.issues:
        if iss.severity in sev_counts:
            sev_counts[iss.severity] += 1
        cat_counts[iss.category] += 1
    return AnalysisDetail(
        id=a.id,
        repository_id=a.repository_id,
        repository_name=repo_name,
        branch=a.branch,
        status=a.status,
        mode=a.mode,
        progress=a.progress,
        quality_score=a.quality_score,
        total_issues=a.total_issues,
        created_at=a.created_at,
        completed_at=a.completed_at,
        stage=a.stage,
        error=a.error,
        summary=a.summary,
        files_analyzed=a.files_analyzed,
        severity_counts=sev_counts,
        category_counts=dict(cat_counts),
        language_counts=a.language_counts or {},
        agent_runs=a.agent_runs or [],
    )


def serialize_issue(iss: Issue, repo: Repository) -> IssueOut:
    return IssueOut(
        id=iss.id,
        analysis_id=iss.analysis_id,
        repository_id=repo.id,
        repository_name=repo.repository_name,
        title=iss.title,
        file_path=iss.file_path,
        line_number=iss.line_number,
        end_line=iss.end_line,
        severity=iss.severity,
        category=iss.category,
        description=iss.description,
        code_snippet=iss.code_snippet,
        suggested_fix=iss.suggested_fix,
        fixed_code=iss.fixed_code,
        patch=make_patch(iss.file_path, iss.code_snippet, iss.fixed_code),
        language=iss.language,
        source=iss.source,
        agent=iss.agent,
        confidence=iss.confidence,
        cwe=iss.cwe,
        verification_status=iss.verification_status,
        ai_generated=(iss.source == "ai"),
    )
