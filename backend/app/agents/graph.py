"""Four specialized AI agents orchestrated with LangGraph.

Agents:
1. Bug Detection Agent      -> logical errors, null refs, conditions, inefficient code
2. Security Analysis Agent  -> SQLi, hardcoded secrets, unsafe input, auth, RCE + CWE
3. Test Generation Agent    -> unit tests, edge cases, missing coverage (never executed)
4. Code Explanation Agent   -> maintainability, refactoring, why issues matter

When Gemini is not configured, each requested agent is cleanly marked `skipped`
and the pipeline relies on the deterministic static + Semgrep analysers.
"""
import operator
import time
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph

from app.agents.llm import generate_structured
from app.agents.schemas import IssueBatchOutput, TestBatchOutput
from app.analysis.types import AgentResult, Finding, SourceFile, TestSuggestion
from app.core.config import get_settings
from app.core.logging import get_logger
from app.security.sanitize import (
    clamp_confidence, clamp_line, clean_code, clean_cwe, clean_text,
    normalize_category, normalize_severity, resolve_path,
)

log = get_logger(__name__)


class ReviewState(TypedDict):
    files: list[SourceFile]
    requested_agents: list[str]
    static_findings: list[Finding]
    api_key: str | None
    agent_results: Annotated[list[AgentResult], operator.add]
    summary_parts: Annotated[list[str], operator.add]


def _build_batches(files: list[SourceFile], max_files: int, max_chars: int) -> list[list[SourceFile]]:
    """Pack source files into prompt-sized batches with line numbers."""
    selected = files[:max_files]
    batches: list[list[SourceFile]] = []
    cur: list[SourceFile] = []
    cur_len = 0
    for f in selected:
        numbered_len = len(f.content) + len(f.path) + 200
        if cur and cur_len + numbered_len > max_chars:
            batches.append(cur)
            cur = []
            cur_len = 0
        cur.append(f)
        cur_len += numbered_len
    if cur:
        batches.append(cur)
    return batches


def _format_files_for_prompt(files: list[SourceFile]) -> str:
    parts: list[str] = []
    for f in files:
        numbered = "\n".join(f"{i:4d} | {line}" for i, line in enumerate(f.lines, start=1))
        parts.append(f"=== FILE: {f.path} (language: {f.language or 'Unknown'}) ===\n{numbered}")
    return "\n\n".join(parts)


def _format_static_context(static_findings: list[Finding], files: list[SourceFile]) -> str:
    paths = {f.path for f in files}
    relevant = [x for x in static_findings if x.file_path in paths][:20]
    if not relevant:
        return "None."
    return "\n".join(f"- [{x.severity}] {x.file_path}:{x.line_number or '?'} {x.title}" for x in relevant)


def _convert_issue(raw, by_path: dict[str, SourceFile], agent: str, default_category: str) -> Finding | None:
    path = resolve_path(raw.file_path, set(by_path))
    if not path:
        return None
    src = by_path[path]
    line = clamp_line(raw.line_number, len(src.lines))
    end_line = clamp_line(raw.end_line, len(src.lines)) if raw.end_line else None
    if end_line is not None and line is not None and end_line < line:
        end_line = line
    conf = clamp_confidence(raw.confidence)
    return Finding(
        title=clean_text(raw.title, 280) or "Code issue",
        file_path=path,
        line_number=line,
        end_line=end_line,
        severity=normalize_severity(raw.severity, "medium"),
        category=normalize_category(raw.category, default_category),
        description=clean_text(raw.description, 3500),
        suggested_fix=clean_text(raw.suggested_fix, 2000) or None,
        fixed_code=clean_code(raw.fixed_code, 4000),
        code_snippet=src.snippet(line, end_line, context=2),
        language=src.language,
        source="ai",
        agent=agent,
        confidence=conf if conf is not None else 0.75,
        cwe=clean_cwe(raw.cwe),
    )


def _run_issue_agent(
    agent_name: str,
    system_prompt: str,
    default_category: str,
    state: ReviewState,
) -> dict:
    if agent_name not in state["requested_agents"]:
        return {"agent_results": [AgentResult(agent=agent_name, status="skipped")], "summary_parts": []}

    settings = get_settings()
    key = state.get("api_key") or settings.gemini_api_key
    if not (key or "").strip():
        return {"agent_results": [AgentResult(agent=agent_name, status="skipped", error="No Gemini API key")], "summary_parts": []}

    t0 = time.monotonic()
    files = state["files"]
    by_path = {f.path: f for f in files}
    batches = _build_batches(files, settings.max_ai_files, settings.max_ai_chars_per_batch)
    findings: list[Finding] = []
    notes: list[str] = []

    try:
        for batch in batches:
            user_prompt = (
                f"Static analysis already flagged:\n{_format_static_context(state['static_findings'], batch)}\n\n"
                f"Analyse the following source files. Cite exact file_path and 1-based line_number from the numbered lines.\n\n"
                f"{_format_files_for_prompt(batch)}"
            )
            out = generate_structured(system_prompt, user_prompt, IssueBatchOutput, api_key=key)
            for raw in out.issues:
                f = _convert_issue(raw, by_path, agent_name, default_category)
                if f:
                    findings.append(f)
            if out.summary_notes:
                notes.append(clean_text(out.summary_notes, 600))
        res = AgentResult(
            agent=agent_name,
            status="completed",
            findings=findings,
            duration_ms=int((time.monotonic() - t0) * 1000),
            notes=" ".join(notes) if notes else None,
        )
    except Exception as exc:
        log.exception("Agent %s failed: %s", agent_name, exc)
        res = AgentResult(
            agent=agent_name,
            status="failed",
            duration_ms=int((time.monotonic() - t0) * 1000),
            error=clean_text(str(exc), 400),
        )

    summary_parts = [f"**{agent_name.title()} Agent:** {res.notes}"] if res.notes else []
    return {"agent_results": [res], "summary_parts": summary_parts}


def bug_agent_node(state: ReviewState) -> dict:
    prompt = (
        "You are the Bug Detection Agent in RepoWatch. "
        "Identify logical errors, off-by-one/incorrect conditions, possible null/None/undefined dereferences, "
        "unhandled exceptions, race conditions, resource leaks, and inefficient algorithms. "
        "Only report genuine issues visible in the provided code with accurate file_path and line_number. "
        "Provide a clear description, concrete suggested_fix, and fixed_code replacement where possible."
    )
    return _run_issue_agent("bug", prompt, "bug", state)


def security_agent_node(state: ReviewState) -> dict:
    prompt = (
        "You are the Security Analysis Agent in RepoWatch. "
        "Detect SQL injection, XSS, command/code injection, hardcoded credentials/secrets, unsafe deserialisation, "
        "path traversal, insecure authentication/JWT/session handling, SSRF, and missing authorisation. "
        "Assign severity accurately (critical, high, medium, low) and include the CWE identifier (e.g. CWE-89). "
        "Provide a concrete suggested_fix and fixed_code snippet."
    )
    return _run_issue_agent("security", prompt, "security", state)


def explanation_agent_node(state: ReviewState) -> dict:
    prompt = (
        "You are the Code Explanation & Maintainability Agent in RepoWatch. "
        "Identify overly complex or hard-to-maintain functions, tight coupling, duplicated logic, unclear naming, "
        "and explain why each maintainability or architectural issue matters. "
        "Suggest practical refactoring with improved code snippets in fixed_code."
    )
    return _run_issue_agent("explain", prompt, "maintainability", state)


def test_agent_node(state: ReviewState) -> dict:
    agent_name = "tests"
    if agent_name not in state["requested_agents"]:
        return {"agent_results": [AgentResult(agent=agent_name, status="skipped")], "summary_parts": []}

    settings = get_settings()
    key = state.get("api_key") or settings.gemini_api_key
    if not (key or "").strip():
        return {"agent_results": [AgentResult(agent=agent_name, status="skipped", error="No Gemini API key")], "summary_parts": []}

    prompt = (
        "You are the Test Generation Agent in RepoWatch. "
        "Generate high-value unit tests covering normal behaviour, boundary/edge cases, and error paths "
        "for the provided source files. Use the idiomatic framework for each language (pytest for Python, "
        "jest/vitest for JS/TS, etc.). Also note any major untested areas in coverage_gaps."
    )
    t0 = time.monotonic()
    files = state["files"]
    by_path = {f.path: f for f in files}
    batches = _build_batches(files, min(settings.max_ai_files, 12), settings.max_ai_chars_per_batch)
    tests: list[TestSuggestion] = []
    findings: list[Finding] = []

    try:
        for batch in batches:
            user_prompt = (
                "Generate unit tests for these files (for human review; they will never be executed automatically):\n\n"
                f"{_format_files_for_prompt(batch)}"
            )
            out = generate_structured(prompt, user_prompt, TestBatchOutput, api_key=key)
            for rt in out.tests:
                target = resolve_path(rt.target_file, set(by_path)) or clean_text(rt.target_file, 1000) or None
                code = clean_code(rt.test_code, 12000)
                if not code:
                    continue
                fallback_name = f"tests/test_{target.split('/')[-1]}" if target else "tests/test_generated.py"
                tests.append(TestSuggestion(
                    file_path=clean_text(rt.file_path, 300) or fallback_name,
                    target_file=target,
                    language=clean_text(rt.language, 40) or (by_path[target].language if target and target in by_path else None),
                    framework=clean_text(rt.framework, 40) or "pytest",
                    description=clean_text(rt.description, 1000),
                    test_code=code,
                ))
            for raw in out.coverage_gaps:
                f = _convert_issue(raw, by_path, agent_name, "testing")
                if f:
                    findings.append(f)
        res = AgentResult(
            agent=agent_name,
            status="completed",
            findings=findings,
            tests=tests,
            duration_ms=int((time.monotonic() - t0) * 1000),
        )
    except Exception as exc:
        log.exception("Test agent failed: %s", exc)
        res = AgentResult(
            agent=agent_name,
            status="failed",
            duration_ms=int((time.monotonic() - t0) * 1000),
            error=clean_text(str(exc), 400),
        )

    return {"agent_results": [res], "summary_parts": []}


def build_review_graph():
    """Fan-out all four specialized agents in parallel and merge via Annotated reducers."""
    graph = StateGraph(ReviewState)
    graph.add_node("bug_agent", bug_agent_node)
    graph.add_node("security_agent", security_agent_node)
    graph.add_node("explain_agent", explanation_agent_node)
    graph.add_node("test_agent", test_agent_node)

    for node in ("bug_agent", "security_agent", "explain_agent", "test_agent"):
        graph.add_edge(START, node)
        graph.add_edge(node, END)
    return graph.compile()


_COMPILED_GRAPH = build_review_graph()


def run_agents_graph(
    files: list[SourceFile],
    requested_agents: list[str],
    static_findings: list[Finding],
    api_key: str | None = None,
) -> tuple[list[AgentResult], list[str]]:
    """Execute the LangGraph multi-agent workflow and return (agent_results, summary_parts)."""
    initial: ReviewState = {
        "files": files,
        "requested_agents": requested_agents,
        "static_findings": static_findings,
        "api_key": api_key,
        "agent_results": [],
        "summary_parts": [],
    }
    final = _COMPILED_GRAPH.invoke(initial)
    return final["agent_results"], final["summary_parts"]
