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


def test_retrieve_chunks_and_history_normalization(tmp_path):
    from app.database.models import Analysis, Repository, User
    from app.database.session import SessionLocal, configure_engine, init_db
    from app.rag import retriever
    from app.schemas import ChatTurn

    db_file = tmp_path / "rag_test.db"
    configure_engine(f"sqlite:///{db_file}")
    init_db()

    db = SessionLocal()
    try:
        user = User(name="RAG Tester", email="rag@example.com", password_hash="hashed")
        db.add(user)
        db.flush()
        repo = Repository(
            user_id=user.id,
            github_url="https://github.com/test/rag-repo",
            repository_name="test/rag-repo",
            primary_language="Python",
        )
        db.add(repo)
        db.flush()
        analysis = Analysis(repository_id=repo.id, status="completed", mode="static_only")
        db.add(analysis)
        db.commit()
        db.refresh(repo)
        db.refresh(analysis)

        files = [
            SourceFile("app/billing.py", "Python", "def charge_card(amount):\n    return amount * 100\n"),
            SourceFile("app/utils.py", "Python", "def helper(value):\n    return str(value).strip()\n"),
        ]
        assert retriever.index_repository_chunks(db, repo.id, analysis.id, files, api_key="") == 2

        ranked = retriever.retrieve_chunks(db, repo.id, "Explain billing.py", top_k=2, api_key="")
        assert ranked[0][0].file_path == "app/billing.py"

        captured: list[dict] = []

        def fake_generate_text(_system_prompt, contents, api_key=None):
            captured.extend(contents)
            return "Normalized OK"

        history = [
            ChatTurn(role="assistant", content="Leading assistant should be dropped"),
            ChatTurn(role="user", content="First question"),
            ChatTurn(role="user", content="Follow-up detail"),
            ChatTurn(role="assistant", content="Prior answer"),
        ]
        with patch.object(retriever, "generate_text", side_effect=fake_generate_text):
            res = retriever.answer_question(
                db, repo, analysis, "Final question", history, api_key="mock-key-for-test"
            )

        assert res["mode"] == "ai"
        assert [t["role"] for t in captured] == ["user", "assistant", "user"]
        assert "First question" in captured[0]["content"]
        assert "Follow-up detail" in captured[0]["content"]
        assert captured[2]["content"] == "Final question"
    finally:
        db.close()
