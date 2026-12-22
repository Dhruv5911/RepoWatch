"""Dashboard analytics endpoint."""
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.serializers import serialize_analysis_summary
from app.authentication.dependencies import get_current_user
from app.database.models import Analysis, Issue, Repository, User
from app.database.session import get_db
from app.schemas import DashboardStats, SEVERITIES

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/stats", response_model=DashboardStats)
def get_dashboard_stats(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    repos = list(db.scalars(select(Repository).where(Repository.user_id == user.id)))
    all_analyses = list(
        db.execute(
            select(Analysis, Repository.repository_name)
            .join(Repository, Analysis.repository_id == Repository.id)
            .where(Repository.user_id == user.id)
            .order_by(Analysis.created_at.desc())
        ).all()
    )

    # Latest completed analysis per repository
    latest_by_repo: dict[int, Analysis] = {}
    for a, _ in all_analyses:
        if a.status == "completed" and a.repository_id not in latest_by_repo:
            latest_by_repo[a.repository_id] = a

    sev_counter: Counter[str] = Counter({s: 0 for s in SEVERITIES})
    cat_counter: Counter[str] = Counter()
    lang_counter: Counter[str] = Counter()
    critical_security = 0
    total_issues = 0

    latest_ids = [a.id for a in latest_by_repo.values()]
    if latest_ids:
        issues = list(db.scalars(select(Issue).where(Issue.analysis_id.in_(latest_ids))))
        for iss in issues:
            total_issues += 1
            sev_counter[iss.severity] += 1
            cat_counter[iss.category] += 1
            if iss.language:
                lang_counter[iss.language] += 1
            if iss.category == "security" and iss.severity == "critical":
                critical_security += 1

    scores = [a.quality_score for a in latest_by_repo.values() if a.quality_score is not None]
    avg_score = round(sum(scores) / len(scores), 1) if scores else None

    # Issues over time (last 30 days across all completed analyses)
    cutoff = datetime.now(timezone.utc) - timedelta(days=30)
    by_day: dict[str, dict[str, int]] = defaultdict(lambda: {"bugs": 0, "security": 0, "total": 0})
    recent_completed_ids = [
        a.id for a, _ in all_analyses
        if a.status == "completed" and a.created_at.replace(tzinfo=a.created_at.tzinfo or timezone.utc) >= cutoff
    ]
    if recent_completed_ids:
        rows = db.execute(
            select(Analysis.created_at, Issue.category)
            .join(Issue, Issue.analysis_id == Analysis.id)
            .where(Analysis.id.in_(recent_completed_ids))
        ).all()
        for dt, cat in rows:
            day = dt.strftime("%Y-%m-%d")
            by_day[day]["total"] += 1
            if cat == "bug":
                by_day[day]["bugs"] += 1
            elif cat == "security":
                by_day[day]["security"] += 1

    issues_over_time = [
        {"date": d, "bugs": v["bugs"], "security": v["security"], "total": v["total"]}
        for d, v in sorted(by_day.items())
    ]

    return DashboardStats(
        total_repositories=len(repos),
        total_analyses=len(all_analyses),
        total_issues=total_issues,
        critical_security_issues=critical_security,
        average_quality_score=avg_score,
        severity_distribution=[{"severity": s, "count": sev_counter[s]} for s in SEVERITIES],
        category_distribution=[{"category": k, "count": v} for k, v in cat_counter.most_common()],
        language_distribution=[{"language": k, "count": v} for k, v in lang_counter.most_common()],
        issues_over_time=issues_over_time,
        recent_analyses=[serialize_analysis_summary(a, name) for a, name in all_analyses[:8]],
    )
