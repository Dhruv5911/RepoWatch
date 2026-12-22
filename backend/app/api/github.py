"""GitHub repository inspection, file tree and file viewer endpoints."""
from fastapi import APIRouter, Depends, Query

from app.authentication.dependencies import get_current_user
from app.authentication.security import decrypt_secret
from app.core.rate_limit import github_limiter
from app.database.models import User
from app.github.client import GitHubClient, parse_github_url
from app.schemas import FileContent, RepoInfo, RepoUrlRequest, TreeFile, TreeResponse

router = APIRouter(prefix="/github", tags=["GitHub"], dependencies=[Depends(github_limiter)])


@router.post("/inspect", response_model=RepoInfo)
def inspect_repo(body: RepoUrlRequest, user: User = Depends(get_current_user)):
    ref = parse_github_url(body.url)
    token = decrypt_secret(user.github_token_encrypted)
    with GitHubClient(token=token) as gh:
        return gh.inspect(ref)


@router.get("/tree", response_model=TreeResponse)
def get_tree(
    url: str = Query(..., min_length=10),
    branch: str = Query(..., min_length=1),
    user: User = Depends(get_current_user),
):
    ref = parse_github_url(url)
    token = decrypt_secret(user.github_token_encrypted)
    with GitHubClient(token=token) as gh:
        files, truncated = gh.get_tree(ref, branch)
    return TreeResponse(
        branch=branch,
        truncated=truncated,
        total_files=len(files),
        analyzable_files=sum(1 for f in files if f.analyzable),
        files=[
            TreeFile(
                path=f.path,
                size=f.size,
                language=f.language,
                analyzable=f.analyzable,
                skip_reason=f.skip_reason,
            )
            for f in files
        ],
    )


@router.get("/file", response_model=FileContent)
def get_file(
    url: str = Query(..., min_length=10),
    branch: str = Query(..., min_length=1),
    path: str = Query(..., min_length=1),
    user: User = Depends(get_current_user),
):
    ref = parse_github_url(url)
    token = decrypt_secret(user.github_token_encrypted)
    with GitHubClient(token=token) as gh:
        return gh.get_file(ref, branch, path)
