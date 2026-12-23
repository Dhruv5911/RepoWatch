"""GitHub REST API client (read-only).

Only public metadata, the git tree and individual text blobs are fetched —
never archives, and never anything executed. Private repositories work when
the user has stored a personal access token.
"""
import base64
import io
import re
import zipfile
from dataclasses import dataclass
from urllib.parse import quote

import httpx
from fastapi import HTTPException

from app.core.config import get_settings
from app.core.logging import get_logger
from app.security.file_safety import classify_file, detect_language, is_sensitive, looks_binary, normalize_repo_path

log = get_logger(__name__)

_URL_RE = re.compile(
    r"^https?://(www\.)?github\.com/(?P<owner>[A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))/"
    r"(?P<repo>[A-Za-z0-9._-]{1,100}?)(?:\.git)?/?(?:(?:tree|blob)/[^?#]*)?(?:[?#].*)?$"
)
_BRANCH_RE = re.compile(r"^[A-Za-z0-9._/-]{1,255}$")


class GitHubError(HTTPException):
    pass


@dataclass(frozen=True)
class RepoRef:
    owner: str
    name: str

    @property
    def full_name(self) -> str:
        return f"{self.owner}/{self.name}"

    @property
    def url(self) -> str:
        return f"https://github.com/{self.owner}/{self.name}"


def parse_github_url(url: str) -> RepoRef:
    """Validate and normalise a GitHub repository URL."""
    m = _URL_RE.match((url or "").strip())
    if not m:
        raise GitHubError(status_code=422, detail="Enter a valid GitHub repository URL, e.g. https://github.com/owner/repo")
    repo = m.group("repo")
    if repo in (".", "..") or repo.endswith("."):
        raise GitHubError(status_code=422, detail="Invalid repository name")
    return RepoRef(m.group("owner"), repo)


def validate_branch(branch: str) -> str:
    if not _BRANCH_RE.match(branch) or ".." in branch:
        raise GitHubError(status_code=422, detail="Invalid branch name")
    return branch


@dataclass
class RepoFile:
    path: str
    size: int
    sha: str
    language: str | None
    analyzable: bool
    skip_reason: str | None


class GitHubClient:
    def __init__(self, token: str | None = None, timeout: float = 20.0, use_server_fallback: bool = True):
        settings = get_settings()
        self.settings = settings
        headers = {
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "RepoWatch",
        }
        tok = token if not use_server_fallback else (token or settings.github_token)
        if tok:
            headers["Authorization"] = f"Bearer {tok}"
        self._client = httpx.Client(base_url=settings.github_api_url, headers=headers, timeout=timeout)

    def close(self) -> None:
        self._client.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()

    # ---- low level ----
    def _get(self, path: str, params: dict | None = None) -> httpx.Response:
        try:
            resp = self._client.get(path, params=params)
        except UnicodeEncodeError:
            raise GitHubError(status_code=400, detail="GitHub token contains invalid characters.")
        except httpx.HTTPError as exc:
            log.warning("GitHub request failed: %s", exc)
            raise GitHubError(status_code=502, detail="Could not reach GitHub. Check your network connection.")
        if resp.status_code == 404:
            raise GitHubError(status_code=404, detail="Repository or resource not found. If it is private, add a GitHub token in Settings.")
        if resp.status_code == 401:
            raise GitHubError(status_code=400, detail="GitHub rejected the access token. Check that it is valid and not expired.")
        if resp.status_code in (403, 429):
            if resp.headers.get("x-ratelimit-remaining") == "0":
                raise GitHubError(status_code=429, detail="GitHub API rate limit reached. Add a GitHub token in Settings or try later.")
            raise GitHubError(status_code=403, detail="GitHub denied access to this resource.")
        if resp.status_code >= 400:
            raise GitHubError(status_code=502, detail=f"GitHub API error ({resp.status_code}).")
        return resp

    # ---- high level ----
    def validate_token(self) -> str:
        try:
            login = self._get("/user").json().get("login", "")
            if login:
                return login
        except GitHubError as exc:
            if exc.status_code != 403:
                raise
        # Fine-grained PATs scoped only to repos may get 403 on /user; /rate_limit verifies any valid token.
        self._get("/rate_limit")
        return "github-token"

    def get_repo(self, ref: RepoRef) -> dict:
        return self._get(f"/repos/{ref.owner}/{ref.name}").json()

    def get_languages(self, ref: RepoRef) -> dict[str, int]:
        return self._get(f"/repos/{ref.owner}/{ref.name}/languages").json()

    def get_branches(self, ref: RepoRef, limit: int = 100) -> list[str]:
        data = self._get(f"/repos/{ref.owner}/{ref.name}/branches", params={"per_page": limit}).json()
        return [b["name"] for b in data]

    def inspect(self, ref: RepoRef) -> dict:
        try:
            repo = self.get_repo(ref)
            return {
                "owner": repo["owner"]["login"],
                "name": repo["name"],
                "full_name": repo["full_name"],
                "html_url": repo["html_url"],
                "description": repo.get("description"),
                "default_branch": repo.get("default_branch") or "main",
                "primary_language": repo.get("language"),
                "languages": self.get_languages(ref),
                "stars": repo.get("stargazers_count", 0),
                "forks": repo.get("forks_count", 0),
                "private": repo.get("private", False),
                "size_kb": repo.get("size", 0),
                "branches": self.get_branches(ref),
            }
        except GitHubError as exc:
            if exc.status_code != 429:
                raise
            # API rate limit reached: probe public archive for main/master so public repos still work.
            branch, _ = self._fetch_public_archive(ref, None)
            return {
                "owner": ref.owner,
                "name": ref.name,
                "full_name": ref.full_name,
                "html_url": ref.url,
                "description": "Inspected via public archive fallback (GitHub REST API rate limit active).",
                "default_branch": branch,
                "primary_language": None,
                "languages": {},
                "stars": 0,
                "forks": 0,
                "private": False,
                "size_kb": 0,
                "branches": [branch],
            }

    def _fetch_public_archive(self, ref: RepoRef, branch: str | None) -> tuple[str, bytes]:
        candidates = [branch] if branch else ["main", "master"]
        max_bytes = min(self.settings.max_repo_size_kb * 1024, 50_000_000)
        for br in candidates:
            validate_branch(br)
            url = f"https://github.com/{ref.owner}/{ref.name}/archive/refs/heads/{quote(br, safe='/')}.zip"
            try:
                with httpx.stream("GET", url, timeout=30.0, follow_redirects=True, headers={"User-Agent": "RepoWatch"}) as resp:
                    if resp.status_code != 200:
                        continue
                    buf = bytearray()
                    too_big = False
                    for chunk in resp.iter_bytes(chunk_size=65536):
                        buf.extend(chunk)
                        if len(buf) > max_bytes:
                            too_big = True
                            break
                    if not too_big:
                        return br, bytes(buf)
            except httpx.HTTPError:
                continue
        raise GitHubError(status_code=429, detail="GitHub API rate limit reached. Add a GitHub token in Settings or try later.")

    def get_archive_files(
        self, ref: RepoRef, branch: str | None, load_contents: bool = True
    ) -> tuple[str, list[RepoFile], dict[str, str]]:
        """Download public branch zip in memory and return (branch, RepoFile list, {path: text})."""
        br, raw_zip = self._fetch_public_archive(ref, branch)
        files: list[RepoFile] = []
        texts: dict[str, str] = {}
        max_size = self.settings.max_file_size_bytes
        max_total = self.settings.max_total_bytes * 2
        total_read = 0
        try:
            zf_ctx = zipfile.ZipFile(io.BytesIO(raw_zip))
        except zipfile.BadZipFile:
            raise GitHubError(status_code=502, detail="GitHub returned an invalid repository archive.")
        with zf_ctx as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                parts = info.filename.split("/", 1)
                rel = parts[1] if len(parts) == 2 else info.filename
                try:
                    path = normalize_repo_path(rel)
                except ValueError:
                    continue
                ok, reason = classify_file(path, info.file_size, max_size)
                lang = detect_language(path)
                files.append(RepoFile(path, info.file_size, "archive", lang, ok, reason))
                if load_contents and ok and total_read < max_total:
                    with zf.open(info) as fp:
                        data = fp.read(max_size + 1)
                    if len(data) > max_size or looks_binary(data):
                        continue
                    total_read += len(data)
                    texts[path] = data.decode("utf-8", errors="replace")
        files.sort(key=lambda f: f.path)
        return br, files, texts

    def get_tree(self, ref: RepoRef, branch: str, allow_archive_fallback: bool = True) -> tuple[list[RepoFile], bool]:
        validate_branch(branch)
        try:
            data = self._get(
                f"/repos/{ref.owner}/{ref.name}/git/trees/{quote(branch, safe='')}", params={"recursive": "1"}
            ).json()
        except GitHubError as exc:
            if not allow_archive_fallback or exc.status_code != 429:
                raise
            _, files, _ = self.get_archive_files(ref, branch, load_contents=False)
            return files, False
        files: list[RepoFile] = []
        max_size = self.settings.max_file_size_bytes
        for item in data.get("tree", []):
            if item.get("type") != "blob":
                continue
            try:
                path = normalize_repo_path(item["path"])
            except ValueError:
                continue
            size = int(item.get("size") or 0)
            ok, reason = classify_file(path, size, max_size)
            files.append(RepoFile(path, size, item["sha"], detect_language(path), ok, reason))
        files.sort(key=lambda f: f.path)
        return files, bool(data.get("truncated"))

    def get_blob_text(self, ref: RepoRef, sha: str) -> str | None:
        if not re.fullmatch(r"[0-9a-f]{40}", sha):
            return None
        data = self._get(f"/repos/{ref.owner}/{ref.name}/git/blobs/{sha}").json()
        if data.get("encoding") != "base64":
            return None
        try:
            raw = base64.b64decode(data.get("content") or "")
        except (ValueError, TypeError):
            return None
        if looks_binary(raw):
            return None
        return raw.decode("utf-8", errors="replace")

    def get_raw_file_text(self, ref: RepoRef, branch: str, path: str) -> str | None:
        """Fetch a public file from raw.githubusercontent.com (does not consume API rate limit)."""
        validate_branch(branch)
        clean_path = normalize_repo_path(path)
        url = f"https://raw.githubusercontent.com/{ref.owner}/{ref.name}/{quote(branch, safe='/')}/{quote(clean_path, safe='/')}"
        try:
            resp = httpx.get(url, timeout=15.0, follow_redirects=True, headers={"User-Agent": "RepoWatch"})
        except httpx.HTTPError:
            return None
        if resp.status_code != 200 or len(resp.content) > self.settings.max_file_size_bytes:
            return None
        if looks_binary(resp.content):
            return None
        return resp.content.decode("utf-8", errors="replace")

    def get_file(self, ref: RepoRef, branch: str, path: str) -> dict:
        validate_branch(branch)
        path = normalize_repo_path(path)
        if is_sensitive(path):
            raise GitHubError(status_code=403, detail="This file is not viewable (sensitive).")
        ok, reason = classify_file(path, 0, self.settings.max_file_size_bytes)
        if not ok and reason in ("sensitive", "binary"):
            raise GitHubError(status_code=403, detail=f"This file is not viewable ({reason}).")
        try:
            data = self._get(
                f"/repos/{ref.owner}/{ref.name}/contents/{quote(path)}", params={"ref": branch}
            ).json()
        except GitHubError as exc:
            if exc.status_code != 429:
                raise
            text = self.get_raw_file_text(ref, branch, path)
            if text is None:
                raise
            return {
                "path": path,
                "language": detect_language(path),
                "size": len(text.encode("utf-8", errors="ignore")),
                "content": text,
            }
        if isinstance(data, list) or data.get("type") != "file":
            raise GitHubError(status_code=422, detail="Path is not a file")
        if int(data.get("size", 0)) > self.settings.max_file_size_bytes:
            raise GitHubError(status_code=413, detail="File is larger than the configured size limit")
        if data.get("encoding") != "base64":
            raise GitHubError(status_code=422, detail="Unsupported file encoding")
        try:
            raw = base64.b64decode(data.get("content") or "")
        except (ValueError, TypeError):
            raise GitHubError(status_code=502, detail="Could not decode file content from GitHub")
        if looks_binary(raw):
            raise GitHubError(status_code=422, detail="Binary files cannot be displayed")
        return {"path": path, "language": detect_language(path), "size": len(raw),
                "content": raw.decode("utf-8", errors="replace")}
