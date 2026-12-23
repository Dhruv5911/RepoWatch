"""Repository-aware RAG: chunking, hybrid BM25 + cosine retrieval, and chat answering.

Never sends the whole repository to the LLM — only the top-ranked code chunks
and relevant findings. Works even without a Gemini API key in `retrieval_only` mode.
"""
import math
import re
from collections import Counter

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.agents.llm import embed_texts, generate_text
from app.analysis.types import SourceFile
from app.core.config import get_settings
from app.database.models import Analysis, CodeChunk, Issue, Repository
from app.schemas import ChatSource, ChatTurn
from app.security.sanitize import clean_text

_TOKEN_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]{1,}")


def _tokenize(text: str) -> list[str]:
    return [t.lower() for t in _TOKEN_RE.findall(text)]


def chunk_files(files: list[SourceFile], window: int = 75, overlap: int = 15) -> list[dict]:
    """Split source files into overlapping line-bounded chunks."""
    chunks: list[dict] = []
    step = max(1, window - overlap)
    for f in files:
        lines = f.lines
        if not lines:
            continue
        for start_idx in range(0, len(lines), step):
            end_idx = min(len(lines), start_idx + window)
            body = "\n".join(lines[start_idx:end_idx])
            if body.strip():
                chunks.append({
                    "file_path": f.path,
                    "start_line": start_idx + 1,
                    "end_line": end_idx,
                    "content": body,
                })
            if end_idx >= len(lines):
                break
    return chunks


def index_repository_chunks(
    db: Session,
    repository_id: int,
    analysis_id: int,
    files: list[SourceFile],
    api_key: str | None = None,
    commit: bool = True,
) -> int:
    """Replace stored chunks for the repository with fresh ones from this analysis.

    Computes embeddings before acquiring the DB delete/write lock so external HTTP
    latency never locks SQLite or Postgres connections.
    """
    chunks = chunk_files(files)[:300]
    if not chunks:
        db.execute(delete(CodeChunk).where(CodeChunk.repository_id == repository_id))
        if commit:
            db.commit()
        return 0

    embeddings: list[list[float]] | None = None
    effective_key = (api_key or get_settings().gemini_api_key or "").strip()
    if effective_key:
        texts = [f"{c['file_path']} lines {c['start_line']}-{c['end_line']}\n{c['content'][:1500]}" for c in chunks[:60]]
        vecs = embed_texts(texts, api_key=effective_key)
        if vecs and len(vecs) == len(texts):
            embeddings = vecs

    db.execute(delete(CodeChunk).where(CodeChunk.repository_id == repository_id))
    for idx, c in enumerate(chunks):
        emb = embeddings[idx] if embeddings and idx < len(embeddings) else None
        db.add(CodeChunk(
            repository_id=repository_id,
            analysis_id=analysis_id,
            file_path=c["file_path"],
            start_line=c["start_line"],
            end_line=c["end_line"],
            content=c["content"],
            embedding=emb,
        ))
    if commit:
        db.commit()
    return len(chunks)


def _cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    return dot / (na * nb) if na and nb else 0.0


def retrieve_chunks(
    db: Session,
    repository_id: int,
    query: str,
    top_k: int = 6,
    api_key: str | None = None,
) -> list[tuple[CodeChunk, float]]:
    chunks = list(db.scalars(select(CodeChunk).where(CodeChunk.repository_id == repository_id)))
    if not chunks:
        return []

    q_tokens = _tokenize(query)
    doc_tokens = [_tokenize(f"{c.file_path} {c.content}") for c in chunks]
    n_docs = len(chunks)
    avg_dl = sum(len(d) for d in doc_tokens) / max(n_docs, 1)

    df: Counter[str] = Counter()
    for d in doc_tokens:
        for t in set(d):
            df[t] += 1

    # BM25 scoring
    k1, b = 1.5, 0.75
    bm25_scores: list[float] = []
    for d in doc_tokens:
        tf = Counter(d)
        dl = len(d)
        score = 0.0
        for qt in q_tokens:
            if qt not in tf:
                continue
            idf = math.log((n_docs - df[qt] + 0.5) / (df[qt] + 0.5) + 1.0)
            freq = tf[qt]
            denom = freq + k1 * (1 - b + b * (dl / max(avg_dl, 1.0)))
            score += idf * (freq * (k1 + 1)) / max(denom, 1e-6)
        bm25_scores.append(score)

    max_bm25 = max(bm25_scores) or 1.0
    norm_bm25 = [s / max_bm25 for s in bm25_scores]

    # Optional vector similarity boost
    q_vec: list[float] | None = None
    effective_key = (api_key or get_settings().gemini_api_key or "").strip()
    if effective_key and any(c.embedding for c in chunks):
        vecs = embed_texts([query], api_key=effective_key)
        if vecs:
            q_vec = vecs[0]

    scored: list[tuple[CodeChunk, float]] = []
    for idx, c in enumerate(chunks):
        s = norm_bm25[idx]
        if q_vec:
            if c.embedding:
                vec_s = max(0.0, _cosine(q_vec, c.embedding))
                s = 0.55 * s + 0.45 * vec_s
            else:
                s = 0.55 * s
        # Boost if query mentions the file name directly
        if c.file_path.split("/")[-1].lower() in query.lower():
            s += 0.25
        scored.append((c, round(min(s, 1.0), 2)))

    scored.sort(key=lambda pair: pair[1], reverse=True)
    return scored[:top_k]


def answer_question(
    db: Session,
    repo: Repository,
    analysis: Analysis | None,
    message: str,
    history: list[ChatTurn],
    api_key: str | None = None,
) -> dict:
    ranked = retrieve_chunks(db, repo.id, message, top_k=6, api_key=api_key)
    sources = [
        ChatSource(file_path=c.file_path, start_line=c.start_line, end_line=c.end_line, score=score)
        for c, score in ranked
    ]

    # Related issues from the selected or latest analysis
    target_analysis_id = analysis.id if analysis else None
    if target_analysis_id is None:
        latest = db.scalar(
            select(Analysis)
            .where(Analysis.repository_id == repo.id, Analysis.status == "completed")
            .order_by(Analysis.created_at.desc())
        )
        target_analysis_id = latest.id if latest else None

    related_issues: list[dict] = []
    if target_analysis_id is not None:
        all_issues = list(db.scalars(select(Issue).where(Issue.analysis_id == target_analysis_id)))
        source_paths = {c.file_path for c, _ in ranked}
        q_words = set(_tokenize(message))
        scored_issues = []
        for iss in all_issues:
            sc = 2 if iss.file_path in source_paths else 0
            sc += len(q_words & set(_tokenize(f"{iss.title} {iss.description} {iss.category}")))
            scored_issues.append((sc, iss))
        scored_issues.sort(key=lambda x: x[0], reverse=True)
        for _, iss in scored_issues[:5]:
            related_issues.append({
                "id": iss.id,
                "title": iss.title,
                "severity": iss.severity,
                "file_path": iss.file_path,
                "line_number": iss.line_number,
            })

    settings = get_settings()
    effective_key = (api_key or settings.gemini_api_key or "").strip()
    if not effective_key:
        if not ranked:
            answer = (
                "No indexed code chunks were found for this repository yet. "
                "Run an analysis first, then ask questions about specific files or findings."
            )
        else:
            lines = [
                f"**Retrieval-only mode** (no Gemini API key configured). "
                f"Here are the most relevant sections in `{repo.repository_name}` for your question:\n"
            ]
            for c, score in ranked[:3]:
                lines.append(f"- `{c.file_path}` (lines {c.start_line}–{c.end_line}, relevance {score})")
            if related_issues:
                lines.append("\n**Related findings:**")
                for ri in related_issues[:3]:
                    lines.append(f"- [{ri['severity']}] `{ri['file_path']}:{ri['line_number'] or '?'}` — {ri['title']}")
            answer = "\n".join(lines)
        return {"answer": answer, "mode": "retrieval_only", "sources": sources, "related_issues": related_issues}

    context_blocks = [
        f"### {c.file_path} (lines {c.start_line}-{c.end_line})\n```\n{c.content}\n```"
        for c, _ in ranked
    ]
    issue_lines = [
        f"- [{ri['severity']}] {ri['file_path']}:{ri['line_number'] or '?'} — {ri['title']}"
        for ri in related_issues
    ]
    system_prompt = (
        f"You are RepoWatch's repository-aware engineering assistant for `{repo.repository_name}`. "
        "Answer using ONLY the retrieved code chunks and findings below. Cite exact file paths and line numbers. "
        "If the retrieved context does not contain enough information, say so clearly rather than guessing. "
        "Never claim to modify files or execute tests.\n\n"
        "RETRIEVED CODE CONTEXT:\n" + ("\n\n".join(context_blocks) or "None.") + "\n\n"
        "RELATED FINDINGS:\n" + ("\n".join(issue_lines) or "None.")
    )
    # Normalize turns for Gemini: drop empty content, strip leading assistant turns, merge consecutive roles.
    raw_turns = [{"role": t.role, "content": clean_text(t.content, 4000)} for t in history[-10:]]
    raw_turns.append({"role": "user", "content": clean_text(message, 4000)})
    contents: list[dict] = []
    for turn in raw_turns:
        if not turn["content"]:
            continue
        if not contents and turn["role"] != "user":
            continue
        if contents and contents[-1]["role"] == turn["role"]:
            contents[-1]["content"] += "\n\n" + turn["content"]
        else:
            contents.append(turn)

    try:
        answer = clean_text(generate_text(system_prompt, contents, api_key=effective_key), 12000)
        mode = "ai"
    except Exception as exc:
        answer = f"Gemini request failed ({clean_text(str(exc), 200)}). Showing retrieved context sources on the right."
        mode = "retrieval_only"

    return {"answer": answer, "mode": mode, "sources": sources, "related_issues": related_issues}
