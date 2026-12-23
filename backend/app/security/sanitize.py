"""Sanitisation of LLM / analyser output before it is stored or shown.

LLM output is untrusted: enums are clamped, lengths limited, control characters
stripped, file paths restricted to files that were actually analysed, and line
numbers clamped to the real file length. The frontend renders everything as
text (no raw HTML).
"""
import math
import re
from typing import Any

from app.schemas import CATEGORIES, SEVERITIES

_CTRL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_SCRIPT = re.compile(r"<\s*/?\s*(script|iframe|object|embed|style)[^>]*>", re.I)

SEVERITY_ALIASES = {"crit": "critical", "severe": "critical", "major": "high", "moderate": "medium",
                    "minor": "low", "informational": "info", "information": "info", "warning": "medium"}
CATEGORY_ALIASES = {"vulnerability": "security", "logic": "bug", "error": "bug", "perf": "performance",
                    "efficiency": "performance", "readability": "maintainability", "refactor": "maintainability",
                    "complexity": "maintainability", "test": "testing", "tests": "testing", "coverage": "testing",
                    "formatting": "style", "convention": "style"}


def clean_text(value: Any, max_len: int = 4000) -> str:
    if value is None:
        return ""
    s = str(value)
    s = _CTRL.sub("", s)
    s = _SCRIPT.sub("", s)
    if len(s) > max_len:
        s = s[: max_len - 1] + "…"
    return s.strip()


def clean_code(value: Any, max_len: int = 6000) -> str | None:
    if value is None:
        return None
    s = _CTRL.sub("", str(value))
    s = s.strip("\n")
    if not s.strip():
        return None
    return s[:max_len]


def normalize_severity(value: Any, default: str = "medium") -> str:
    v = str(value or "").strip().lower()
    v = SEVERITY_ALIASES.get(v, v)
    return v if v in SEVERITIES else default


def normalize_category(value: Any, default: str = "bug") -> str:
    v = str(value or "").strip().lower()
    v = CATEGORY_ALIASES.get(v, v)
    return v if v in CATEGORIES else default


def clamp_confidence(value: Any) -> float | None:
    try:
        f = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(f):
        return None
    if f > 1:  # model answered as a percentage
        f = f / 100
    return round(min(max(f, 0.0), 1.0), 2)


def clamp_line(value: Any, max_line: int) -> int | None:
    try:
        n = int(value)
    except (TypeError, ValueError):
        return None
    if max_line <= 0:
        return None
    return min(max(n, 1), max_line)


def resolve_path(candidate: Any, known_paths: set[str]) -> str | None:
    """Map an LLM-supplied path onto one of the analysed files, or None if it isn't one."""
    p = re.sub(r"^(?:\./|/+)+", "", clean_text(candidate, 1000).replace("\\", "/"))
    if p in known_paths:
        return p
    matches = [k for k in known_paths if k.endswith("/" + p) or p.endswith("/" + k)]
    return matches[0] if len(matches) == 1 else None


def clean_cwe(value: Any) -> str | None:
    m = re.search(r"(\d{1,4})", str(value or ""))
    return f"CWE-{m.group(1)}" if m else None
