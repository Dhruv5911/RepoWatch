"""Structured Pydantic output schemas for the four specialized LangGraph agents."""
from pydantic import BaseModel, Field


class RawIssue(BaseModel):
    title: str = Field(description="Concise 4-10 word issue title")
    file_path: str = Field(description="Exact relative path of the file from the input")
    line_number: int = Field(description="1-based starting line number")
    end_line: int | None = Field(default=None, description="1-based ending line number if multi-line")
    severity: str = Field(description="One of: critical, high, medium, low, info")
    category: str = Field(description="One of: bug, security, performance, maintainability, testing, style")
    description: str = Field(description="Clear explanation of what is wrong and why it matters")
    suggested_fix: str = Field(description="Concrete, actionable fix description")
    fixed_code: str | None = Field(default=None, description="Corrected code snippet to replace the problematic lines")
    confidence: float = Field(default=0.8, description="Confidence score between 0.0 and 1.0")
    cwe: str | None = Field(default=None, description="CWE identifier e.g. CWE-89 if security-related")


class IssueBatchOutput(BaseModel):
    issues: list[RawIssue] = Field(default_factory=list)
    summary_notes: str = Field(default="", description="Brief agent observation about the analysed files")


class RawTest(BaseModel):
    file_path: str = Field(description="Suggested test file path e.g. tests/test_auth.py")
    target_file: str = Field(description="Source file being tested")
    language: str = Field(description="Programming language")
    framework: str = Field(description="Testing framework e.g. pytest, jest, junit")
    description: str = Field(description="What edge cases and behaviours these tests cover")
    test_code: str = Field(description="Complete, runnable unit test code")


class TestBatchOutput(BaseModel):
    __test__ = False

    tests: list[RawTest] = Field(default_factory=list)
    coverage_gaps: list[RawIssue] = Field(
        default_factory=list,
        description="Optional findings noting critical untested functions or missing edge-case coverage",
    )
