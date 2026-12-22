"""Repository listing and deletion endpoints."""
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.serializers import serialize_analysis_summary
from app.authentication.dependencies import get_current_user
from app.database.models import Repository, User
from app.database.session import get_db
from app.schemas import RepositoryOut

router = APIRouter(prefix="/repositories", tags=["Repositories"])


@router.get("", response_model=list[RepositoryOut])
def list_repositories(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    repos = list(
        db.scalars(
            select(Repository)
            .where(Repository.user_id == user.id)
            .order_by(Repository.created_at.desc())
        )
    )
    out: list[RepositoryOut] = []
    for r in repos:
        analyses = r.analyses
        last = serialize_analysis_summary(analyses[0], r.repository_name) if analyses else None
        out.append(RepositoryOut(
            id=r.id,
            github_url=r.github_url,
            repository_name=r.repository_name,
            primary_language=r.primary_language,
            created_at=r.created_at,
            is_demo=r.is_demo,
            analysis_count=len(analyses),
            last_analysis=last,
        ))
    return out


@router.delete("/{repo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_repository(repo_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    repo = db.get(Repository, repo_id)
    if not repo or repo.user_id != user.id:
        raise HTTPException(status_code=404, detail="Repository not found")
    db.delete(repo)
    db.commit()
