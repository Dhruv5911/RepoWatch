"""Generated unit test approval endpoint (tests are never executed by the server)."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.authentication.dependencies import get_current_user
from app.database.models import Analysis, GeneratedTest, Repository, User
from app.database.session import get_db
from app.schemas import GeneratedTestOut, TestUpdate

router = APIRouter(prefix="/tests", tags=["Tests"])


@router.patch("/{test_id}", response_model=GeneratedTestOut)
def update_test_approval(
    test_id: int,
    body: TestUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    test = db.scalar(
        select(GeneratedTest)
        .join(Analysis, GeneratedTest.analysis_id == Analysis.id)
        .join(Repository, Analysis.repository_id == Repository.id)
        .where(GeneratedTest.id == test_id, Repository.user_id == user.id)
    )
    if not test:
        raise HTTPException(status_code=404, detail="Generated test not found")
    test.approval_status = body.approval_status
    db.commit()
    db.refresh(test)
    return test
