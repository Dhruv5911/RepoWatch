"""Cross-repository issue explorer & human verification status endpoint."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from pydantic import BaseModel, Field

from app.analysis.scoring import recompute_quality_score
from app.api.serializers import serialize_issue
from app.authentication.dependencies import get_current_user
from app.database.models import Analysis, Issue, Repository, User
from app.database.session import get_db
from app.schemas import IssueOut, IssueUpdate, Verification

router = APIRouter(prefix="/issues", tags=["Issues"])


def _recalc_analyses(db: Session, analysis_ids: set[int]) -> None:
    if not analysis_ids:
        return
    for aid in analysis_ids:
        a = db.get(Analysis, aid)
        if not a or a.status != "completed":
            continue
        lines = a.total_lines or (a.files_analyzed * 120)
        a.quality_score = recompute_quality_score(a.issues, a.files_analyzed, lines)


class BulkIssueUpdate(BaseModel):
    issue_ids: list[int] = Field(min_length=1, max_length=200)
    verification_status: Verification


@router.get("", response_model=list[IssueOut])
def list_issues(
    severity: str | None = Query(default=None),
    category: str | None = Query(default=None),
    language: str | None = Query(default=None),
    repository_id: int | None = Query(default=None),
    analysis_id: int | None = Query(default=None),
    source: str | None = Query(default=None),
    verification_status: str | None = Query(default=None),
    latest_only: bool = Query(default=True),
    limit: int = Query(default=200, ge=1, le=500),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Issue, Repository)
        .join(Analysis, Issue.analysis_id == Analysis.id)
        .join(Repository, Analysis.repository_id == Repository.id)
        .where(Repository.user_id == user.id)
        .order_by(Issue.id.desc())
        .limit(limit)
    )
    if analysis_id is None and latest_only:
        latest_ids = list(
            db.scalars(
                select(func.max(Analysis.id))
                .join(Repository, Analysis.repository_id == Repository.id)
                .where(Repository.user_id == user.id, Analysis.status == "completed")
                .group_by(Analysis.repository_id)
            )
        )
        if not latest_ids:
            return []
        stmt = stmt.where(Analysis.id.in_(latest_ids))
    if severity:
        stmt = stmt.where(Issue.severity == severity)
    if category:
        stmt = stmt.where(Issue.category == category)
    if language:
        stmt = stmt.where(Issue.language == language)
    if repository_id is not None:
        stmt = stmt.where(Repository.id == repository_id)
    if analysis_id is not None:
        stmt = stmt.where(Analysis.id == analysis_id)
    if source:
        stmt = stmt.where(Issue.source == source)
    if verification_status:
        stmt = stmt.where(Issue.verification_status == verification_status)

    rows = db.execute(stmt).all()
    return [serialize_issue(iss, repo) for iss, repo in rows]


@router.patch("/bulk")
def bulk_update_issues(
    body: BulkIssueUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Issue)
        .join(Analysis, Issue.analysis_id == Analysis.id)
        .join(Repository, Analysis.repository_id == Repository.id)
        .where(Issue.id.in_(body.issue_ids), Repository.user_id == user.id)
    ).scalars().all()
    affected: set[int] = set()
    for iss in rows:
        iss.verification_status = body.verification_status
        affected.add(iss.analysis_id)
    db.flush()
    _recalc_analyses(db, affected)
    db.commit()
    return {"updated": len(rows), "verification_status": body.verification_status}


@router.patch("/{issue_id}", response_model=IssueOut)
def update_issue_verification(
    issue_id: int,
    body: IssueUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.execute(
        select(Issue, Repository)
        .join(Analysis, Issue.analysis_id == Analysis.id)
        .join(Repository, Analysis.repository_id == Repository.id)
        .where(Issue.id == issue_id, Repository.user_id == user.id)
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Issue not found")
    iss, repo = row
    iss.verification_status = body.verification_status
    db.flush()
    _recalc_analyses(db, {iss.analysis_id})
    db.commit()
    db.refresh(iss)
    return serialize_issue(iss, repo)
