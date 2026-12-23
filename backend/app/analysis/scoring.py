"""Quality score, deduplication and unified-diff patch generation."""
import difflib
import math

from app.analysis.types import Finding

SEVERITY_WEIGHT = {"critical": 12.0, "high": 6.0, "medium": 2.5, "low": 0.8, "info": 0.1}
SEVERITY_RANK = {"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}
SOURCE_RANK = {"ai": 0, "semgrep": 1, "static": 2}


def quality_score(findings: list[Finding], files: int, total_lines: int) -> float:
    """0–100 score. Penalty is normalised by code size so large repos aren't punished for size alone.

    score = 100 * exp(-penalty / capacity), where capacity grows with sqrt(KLOC) and file count.
    """
    if files == 0:
        return 0.0
    penalty = sum(SEVERITY_WEIGHT.get(f.severity, 1.0) for f in findings if f.verification_status_ok())
    kloc = max(total_lines / 1000, 0.2)
    capacity = 25 + 30 * math.sqrt(kloc) + 2 * files
    return round(100 * math.exp(-penalty / capacity), 1)


def _verification_ok(self: Finding) -> bool:  # findings marked as false positive or fixed don't count
    return getattr(self, "verification_status", "unverified") not in ("false_positive", "fixed")


Finding.verification_status_ok = _verification_ok  # type: ignore[attr-defined]


def recompute_quality_score(issues: list, files: int, total_lines: int) -> float:
    """Recompute the 0–100 score directly from persisted ORM Issue rows."""
    if files == 0:
        return 0.0
    penalty = sum(
        SEVERITY_WEIGHT.get(iss.severity, 1.0)
        for iss in issues
        if getattr(iss, "verification_status", "unverified") not in ("false_positive", "fixed")
    )
    kloc = max(total_lines / 1000, 0.2)
    capacity = 25 + 30 * math.sqrt(kloc) + 2 * files
    return round(100 * math.exp(-penalty / capacity), 1)


def deduplicate(findings: list[Finding]) -> list[Finding]:
    """Merge findings that point at the same place/category; prefer AI (richer) then Semgrep, then static.

    When an AI finding duplicates a static one, the static rule corroborates it, so confidence is raised.
    """
    best: dict[tuple, Finding] = {}
    for f in sorted(findings, key=lambda x: (SOURCE_RANK.get(x.source, 3), SEVERITY_RANK.get(x.severity, 5))):
        k = f.key()
        if k not in best:
            best[k] = f
            continue
        kept = best[k]
        if kept.source == "ai" and f.source != "ai":
            kept.confidence = round(min(1.0, (kept.confidence or 0.6) + 0.15), 2)
            kept.cwe = kept.cwe or f.cwe
            if SEVERITY_RANK.get(f.severity, 5) < SEVERITY_RANK.get(kept.severity, 5):
                kept.severity = f.severity
    return sorted(best.values(), key=lambda x: (SEVERITY_RANK.get(x.severity, 5), x.file_path, x.line_number or 0))


def make_patch(file_path: str, original: str | None, fixed: str | None) -> str | None:
    """Unified diff between the original snippet and the AI/static suggested replacement.

    Shown to the user to copy — RepoWatch never applies it.
    """
    if not original or not fixed or original.strip() == fixed.strip():
        return None
    diff = difflib.unified_diff(
        original.splitlines(), fixed.splitlines(),
        fromfile=f"a/{file_path}", tofile=f"b/{file_path}", lineterm="",
    )
    text = "\n".join(diff)
    return text or None
