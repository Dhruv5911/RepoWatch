"""Optional Semgrep integration.

If the `semgrep` CLI is installed (it is in the Docker image), fetched files are
written to an isolated temporary directory using validated relative paths and
scanned with the bundled offline rule set (`semgrep_rules.yml`). Semgrep only
parses files; nothing is executed. If Semgrep is missing, this step is skipped.
"""
import json
import shutil
import subprocess
import tempfile
from pathlib import Path

from app.analysis.types import Finding, SourceFile
from app.core.logging import get_logger
from app.security.file_safety import normalize_repo_path
from app.security.sanitize import clean_cwe, clean_text, normalize_category, normalize_severity

log = get_logger(__name__)
RULES_FILE = Path(__file__).with_name("semgrep_rules.yml")
_SEVERITY = {"ERROR": "high", "WARNING": "medium", "INFO": "low"}


def semgrep_available() -> bool:
    return shutil.which("semgrep") is not None


def run_semgrep(files: list[SourceFile], timeout: int = 180) -> list[Finding]:
    if not files or not semgrep_available():
        return []
    by_path = {f.path: f for f in files}
    with tempfile.TemporaryDirectory(prefix="cg-semgrep-") as tmp:
        root = Path(tmp).resolve()
        for f in files:
            rel = normalize_repo_path(f.path)
            target = (root / rel).resolve()
            if root not in target.parents:  # defence in depth against traversal
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(f.content, encoding="utf-8")
        cmd = ["semgrep", "scan", "--config", str(RULES_FILE), "--json", "--quiet",
               "--metrics=off", "--disable-version-check", "--timeout", "20", str(root)]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, shell=False)
        except (subprocess.TimeoutExpired, OSError) as exc:
            log.warning("Semgrep failed: %s", exc)
            return []
        try:
            data = json.loads(proc.stdout or "{}")
        except json.JSONDecodeError:
            log.warning("Semgrep returned invalid JSON (exit %s)", proc.returncode)
            return []

        raw_results = []
        for r in data.get("results", []):
            raw_path = Path(r.get("path", ""))
            candidate = raw_path if raw_path.is_absolute() else (root / raw_path)
            try:
                rel = candidate.resolve().relative_to(root).as_posix()
            except ValueError:
                rel = raw_path.as_posix()
            raw_results.append((rel, r))

    findings: list[Finding] = []
    for rel, r in raw_results:
        src = by_path.get(rel)
        if src is None:
            continue
        extra = r.get("extra", {})
        meta = extra.get("metadata", {})
        line = r.get("start", {}).get("line")
        cwe = meta.get("cwe")
        findings.append(Finding(
            title=clean_text(meta.get("title") or r.get("check_id", "Semgrep finding").split(".")[-1], 200),
            file_path=rel, line_number=line, end_line=r.get("end", {}).get("line"),
            severity=normalize_severity(meta.get("severity") or _SEVERITY.get(extra.get("severity", ""), "medium")),
            category=normalize_category(meta.get("category", "security"), "security"),
            description=clean_text(extra.get("message", ""), 2000),
            suggested_fix=clean_text(meta.get("fix_hint", ""), 1000) or None,
            cwe=clean_cwe(cwe[0] if isinstance(cwe, list) and cwe else cwe),
            code_snippet=src.snippet(line, context=1), language=src.language,
            source="semgrep", agent="static", rule_id=r.get("check_id"),
        ))
    return findings
