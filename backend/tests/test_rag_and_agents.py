"""Tests for parallel LangGraph 4-agent orchestration and RAG chunking/retrieval."""
from unittest.mock import patch

from app.agents import graph as agent_graph
from app.agents.schemas import IssueBatchOutput, RawIssue, RawTest, TestBatchOutput
from app.analysis.types import SourceFile
from app.core.config import get_settings
from app.rag.retriever import chunk_files


def test_chunk_files_overlapping_windows():
    lines = "\n".join(f"line_{i}" for i in range(1, 130))
    chunks = chunk_files([SourceFile("app/mod.py", "Python", lines)], window=50, overlap=10)
    assert len(chunks) == 3
    assert chunks[0]["start_line"] == 1 and chunks[0]["end_line"] == 50
    assert chunks[1]["start_line"] == 41 and chunks[1]["end_line"] == 90


def test_langgraph_parallel_agents_with_mocked_llm(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key-for-mocked-graph")
    get_settings.cache_clear()

    def fake_structured(system_prompt, user_prompt, schema, api_key=None):
        if schema is TestBatchOutput:
            return TestBatchOutput(
                tests=[RawTest(
                    file_path="tests/test_app.py",
                    target_file="app.py",
                    language="Python",
                    framework="pytest",
                    description="Edge cases",
                    test_code="def test_ok(): assert True",
                )]
            )
        return IssueBatchOutput(
            issues=[RawIssue(
                title="Mocked finding",
                file_path="app.py",
                line_number=999,  # should be clamped to real file length
                severity="high",
                category="bug",
                description="Details <script>alert(1)</script>",
                suggested_fix="Fix it",
                fixed_code="x = 1",
                confidence=95,  # percentage should normalize to 0.95
                cwe="89",
            )],
            summary_notes="Checked batch.",
        )

    try:
        with patch.object(agent_graph, "generate_structured", side_effect=fake_structured):
            files = [SourceFile("app.py", "Python", "x = 0\ny = 1\n")]
            results, notes = agent_graph.run_agents_graph(
                files, ["bug", "security", "explain", "tests"], []
            )
        by_agent = {r.agent: r for r in results}
        assert set(by_agent) == {"bug", "security", "explain", "tests"}
        assert all(r.status == "completed" for r in results)
        # Sanitization checks: line clamped to 2, <script> stripped, confidence normalized, CWE prefixed
        f = by_agent["security"].findings[0]
        assert f.line_number == 2
        assert "<script>" not in f.description
        assert f.confidence == 0.95
        assert f.cwe == "CWE-89"
        assert len(by_agent["tests"].tests) == 1
        assert len(notes) == 3
    finally:
        monkeypatch.delenv("GEMINI_API_KEY", raising=False)
        get_settings.cache_clear()
