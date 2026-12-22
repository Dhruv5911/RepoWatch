"""Repository-aware AI chat assistant endpoint."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.authentication.dependencies import get_current_user
from app.authentication.security import decrypt_secret
from app.core.rate_limit import chat_limiter
from app.database.models import Analysis, Repository, User
from app.database.session import get_db
from app.rag.retriever import answer_question
from app.schemas import ChatRequest, ChatResponse

router = APIRouter(prefix="/chat", tags=["Assistant"], dependencies=[Depends(chat_limiter)])


@router.post("", response_model=ChatResponse)
def chat(
    body: ChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    repo = db.get(Repository, body.repository_id)
    if not repo or repo.user_id != user.id:
        raise HTTPException(status_code=404, detail="Repository not found")
    analysis: Analysis | None = None
    if body.analysis_id is not None:
        analysis = db.get(Analysis, body.analysis_id)
        if not analysis or analysis.repository_id != repo.id:
            raise HTTPException(status_code=404, detail="Analysis not found")
    return answer_question(
        db, repo, analysis, body.message, body.history,
        api_key=decrypt_secret(user.gemini_key_encrypted),
    )
