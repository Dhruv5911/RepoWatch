"""Pydantic request/response models (API contract: docs/API.md)."""
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

Severity = Literal["critical", "high", "medium", "low", "info"]
Category = Literal["bug", "security", "performance", "maintainability", "testing", "style"]
AgentName = Literal["bug", "security", "tests", "explain"]
Verification = Literal["unverified", "confirmed", "false_positive", "fixed"]
Approval = Literal["pending", "approved", "rejected"]

SEVERITIES: tuple[str, ...] = ("critical", "high", "medium", "low", "info")
CATEGORIES: tuple[str, ...] = ("bug", "security", "performance", "maintainability", "testing", "style")
ALL_AGENTS: tuple[str, ...] = ("bug", "security", "tests", "explain")


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- auth ----------
class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    otp: str | None = Field(default=None, min_length=6, max_length=6)
    otp_token: str | None = Field(default=None, min_length=10, max_length=2048)

    @field_validator("name")
    @classmethod
    def strip_name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Name cannot be blank")
        return v


class RegisterOTPResponse(BaseModel):
    otp_token: str
    email: str
    expires_in: int
    resend_in: int
    delivery_mode: Literal["email", "preview"]
    dev_otp: str | None = None
    message: str


class VerifyRegisterOTPRequest(RegisterRequest):
    otp: str = Field(min_length=6, max_length=6)
    otp_token: str = Field(min_length=10, max_length=2048)

    @field_validator("otp")
    @classmethod
    def validate_otp_digits(cls, v: str) -> str:
        s = v.strip()
        if len(s) != 6 or not s.isascii() or not s.isdigit():
            raise ValueError("Verification code must be 6 digits")
        return s


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(ORMModel):
    id: int
    name: str
    email: str
    created_at: datetime
    has_github_token: bool = False
    has_gemini_key: bool = False
    email_verified: bool = False


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class GitHubTokenRequest(BaseModel):
    token: str = Field(min_length=10, max_length=255)

    @field_validator("token")
    @classmethod
    def validate_token(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 10:
            raise ValueError("Token must be at least 10 characters")
        if any(c.isspace() for c in s):
            raise ValueError("Token cannot contain whitespace")
        if not s.isascii():
            raise ValueError("Token must contain only ASCII characters")
        return s


class GeminiKeyRequest(BaseModel):
    key: str = Field(min_length=20, max_length=255)

    @field_validator("key")
    @classmethod
    def validate_key(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 20:
            raise ValueError("API key must be at least 20 characters")
        if any(c.isspace() for c in s):
            raise ValueError("API key cannot contain whitespace")
        if not s.isascii():
            raise ValueError("API key must contain only ASCII characters")
        return s


# ---------- github ----------
class RepoUrlRequest(BaseModel):
    url: str = Field(min_length=10, max_length=500)


class RepoInfo(BaseModel):
    owner: str
    name: str
    full_name: str
    html_url: str
    description: str | None = None
    default_branch: str
    primary_language: str | None = None
    languages: dict[str, int] = {}
    stars: int = 0
    forks: int = 0
    private: bool = False
    size_kb: int = 0
    branches: list[str] = []


class TreeFile(BaseModel):
    path: str
    size: int
    language: str | None
    analyzable: bool
    skip_reason: str | None = None


class TreeResponse(BaseModel):
    branch: str
    truncated: bool
    total_files: int
    analyzable_files: int
    files: list[TreeFile]


class FileContent(BaseModel):
    path: str
    language: str | None
    size: int
    content: str


# ---------- analysis ----------
class AnalysisCreate(BaseModel):
    github_url: str = Field(min_length=10, max_length=500)
    branch: str | None = Field(default=None, max_length=255)
    file_paths: list[str] = Field(default_factory=list, max_length=500)
    agents: list[AgentName] = Field(default_factory=lambda: list(ALL_AGENTS))


class AnalysisSummary(BaseModel):
    id: int
    repository_id: int
    repository_name: str
    branch: str | None
    status: str
    mode: str
    progress: int
    quality_score: float | None
    total_issues: int
    created_at: datetime
    completed_at: datetime | None


class AgentRun(BaseModel):
    agent: str
    status: str
    issues_found: int = 0
    duration_ms: int = 0
    error: str | None = None


class AnalysisDetail(AnalysisSummary):
    stage: str | None
    error: str | None
    summary: str | None
    files_analyzed: int
    severity_counts: dict[str, int]
    category_counts: dict[str, int]
    language_counts: dict[str, int]
    agent_runs: list[AgentRun]


class IssueOut(BaseModel):
    id: int
    analysis_id: int
    repository_id: int
    repository_name: str
    title: str
    file_path: str
    line_number: int | None
    end_line: int | None
    severity: str
    category: str
    description: str
    code_snippet: str | None
    suggested_fix: str | None
    fixed_code: str | None
    patch: str | None
    language: str | None
    source: str
    agent: str
    confidence: float | None
    cwe: str | None
    verification_status: str
    ai_generated: bool


class IssueUpdate(BaseModel):
    verification_status: Verification


class GeneratedTestOut(ORMModel):
    id: int
    analysis_id: int
    file_path: str
    target_file: str | None
    language: str | None
    framework: str | None
    description: str | None
    test_code: str
    approval_status: str
    created_at: datetime


class TestUpdate(BaseModel):
    approval_status: Approval


class RepositoryOut(BaseModel):
    id: int
    github_url: str
    repository_name: str
    primary_language: str | None
    created_at: datetime
    is_demo: bool
    analysis_count: int
    last_analysis: AnalysisSummary | None


# ---------- dashboard ----------
class DashboardStats(BaseModel):
    total_repositories: int
    total_analyses: int
    total_issues: int
    critical_security_issues: int
    average_quality_score: float | None
    severity_distribution: list[dict]
    category_distribution: list[dict]
    language_distribution: list[dict]
    issues_over_time: list[dict]
    recent_analyses: list[AnalysisSummary]


# ---------- snippet scanner ----------
class SnippetScanRequest(BaseModel):
    code: str = Field(min_length=1, max_length=60000)
    language: str = Field(default="Python", min_length=1, max_length=40)
    filename: str | None = Field(default=None, max_length=120)
    use_ai: bool = False


class SnippetScanResponse(BaseModel):
    filename: str
    language: str
    lines: int
    mode: str
    quality_score: float
    duration_ms: int
    issues: list[dict]


# ---------- chat ----------
class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=12000)


class ChatRequest(BaseModel):
    repository_id: int
    analysis_id: int | None = None
    message: str = Field(min_length=1, max_length=4000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)


class ChatSource(BaseModel):
    file_path: str
    start_line: int
    end_line: int
    score: float


class ChatResponse(BaseModel):
    answer: str
    mode: str
    sources: list[ChatSource]
    related_issues: list[dict]
