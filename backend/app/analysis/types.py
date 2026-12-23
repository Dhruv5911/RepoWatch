"""Common data types shared by the static analysers, the AI agents and the pipeline."""
from dataclasses import dataclass, field


@dataclass
class SourceFile:
    path: str
    language: str | None
    content: str

    @property
    def lines(self) -> list[str]:
        return self.content.splitlines()

    def snippet(self, line: int | None, end_line: int | None = None, context: int = 2) -> str | None:
        """Return the lines around `line` (1-based) — the 'original code' shown in the UI."""
        if not line:
            return None
        lines = self.lines
        if not lines:
            return None
        if end_line is not None and end_line < line:
            end_line = line
        start = max(1, line - context)
        end = min(len(lines), (end_line or line) + context)
        return "\n".join(lines[start - 1:end])


@dataclass
class Finding:
    title: str
    file_path: str
    line_number: int | None
    severity: str
    category: str
    description: str
    source: str = "static"      # static | semgrep | ai
    agent: str = "static"       # static | bug | security | tests | explain
    end_line: int | None = None
    code_snippet: str | None = None
    suggested_fix: str | None = None
    fixed_code: str | None = None
    language: str | None = None
    confidence: float | None = None
    cwe: str | None = None
    rule_id: str | None = None

    def key(self) -> tuple:
        """Deduplication key: same file, nearby line, same category."""
        bucket = (self.line_number or 0) // 3
        return (self.file_path, bucket, self.category)


@dataclass
class TestSuggestion:
    file_path: str
    target_file: str | None
    language: str | None
    framework: str | None
    description: str
    test_code: str


@dataclass
class AgentResult:
    agent: str
    status: str = "completed"  # completed | failed | skipped
    findings: list[Finding] = field(default_factory=list)
    tests: list[TestSuggestion] = field(default_factory=list)
    duration_ms: int = 0
    error: str | None = None
    notes: str | None = None
