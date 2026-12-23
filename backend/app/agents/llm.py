"""Gemini API client wrapper for structured JSON outputs and chat, with transient retries."""
import json
import re
import time
from typing import Any, TypeVar

from pydantic import BaseModel

from app.core.config import get_settings
from app.core.logging import get_logger

log = get_logger(__name__)
T = TypeVar("T", bound=BaseModel)

_FENCE = re.compile(r"^```(?:json)?\s*|\s*```$", re.I | re.S)


def _client(api_key: str | None = None, strict_key: bool = False):
    settings = get_settings()
    key = (api_key if strict_key else (api_key or settings.gemini_api_key) or "").strip()
    if not key:
        return None
    from google import genai
    from google.genai import types
    return genai.Client(
        api_key=key,
        http_options=types.HttpOptions(timeout=settings.llm_timeout_seconds * 1000),
    )


def _call_with_fallback(client, primary_model: str, fallback_model: str, call_fn):
    try:
        return _with_retry(lambda: call_fn(primary_model), attempts=2)
    except Exception as exc:
        msg = str(exc).lower()
        if fallback_model and fallback_model != primary_model and any(
            k in msg
            for k in (
                "404", "not_found", "no longer available",
                "429", "quota", "resource_exhausted",
                "503", "unavailable", "high demand", "overloaded",
            )
        ):
            log.warning("Model %s failed (%s); falling back to %s", primary_model, exc, fallback_model)
            return _with_retry(lambda: call_fn(fallback_model), attempts=3)
        raise


def validate_api_key(api_key: str) -> None:
    """Verify that a Gemini API key is accepted by the API."""
    settings = get_settings()
    client = _client(api_key, strict_key=True)
    if client is None:
        raise ValueError("Empty API key")
    _call_with_fallback(
        client,
        settings.gemini_model,
        settings.gemini_fallback_model,
        lambda m: client.models.generate_content(model=m, contents="OK"),
    )


def generate_structured(system_prompt: str, user_prompt: str, schema: type[T], api_key: str | None = None) -> T:
    """Call Gemini with a Pydantic response_schema and return a validated instance."""
    settings = get_settings()
    client = _client(api_key)
    if client is None:
        raise RuntimeError("Gemini API key is not configured")

    from google.genai import types
    config = types.GenerateContentConfig(
        system_instruction=system_prompt,
        response_mime_type="application/json",
        response_schema=schema,
        temperature=0.2,
    )
    resp = _call_with_fallback(
        client,
        settings.gemini_model,
        settings.gemini_fallback_model,
        lambda m: client.models.generate_content(
            model=m,
            contents=user_prompt,
            config=config,
        ),
    )
    text = (resp.text or "").strip()
    text = _FENCE.sub("", text).strip()
    try:
        return schema.model_validate_json(text)
    except Exception:
        data = json.loads(text)
        return schema.model_validate(data)


def generate_text(system_prompt: str, contents: list[dict[str, Any]], api_key: str | None = None) -> str:
    """Call Gemini for conversational responses (used by the RAG assistant)."""
    settings = get_settings()
    client = _client(api_key)
    if client is None:
        raise RuntimeError("Gemini API key is not configured")

    from google.genai import types
    formatted = [
        types.Content(
            role="user" if m["role"] == "user" else "model",
            parts=[types.Part.from_text(text=m["content"])],
        )
        for m in contents
    ]
    config = types.GenerateContentConfig(
        system_instruction=system_prompt,
        temperature=0.3,
    )
    resp = _call_with_fallback(
        client,
        settings.gemini_model,
        settings.gemini_fallback_model,
        lambda m: client.models.generate_content(
            model=m,
            contents=formatted,
            config=config,
        ),
    )
    return (resp.text or "").strip()


def _with_retry(fn, attempts: int = 3):
    delay = 1.0
    for i in range(attempts):
        try:
            return fn()
        except Exception as exc:
            msg = str(exc).lower()
            transient = any(k in msg for k in ("429", "503", "rate", "timeout", "temporarily", "unavailable"))
            if i == attempts - 1 or not transient:
                raise
            log.warning("Transient Gemini error (%s); retrying in %.1fs", exc, delay)
            time.sleep(delay)
            delay *= 2


def embed_texts(texts: list[str], api_key: str | None = None) -> list[list[float]] | None:
    """Generate embeddings via Gemini if configured; return None on failure or missing key."""
    settings = get_settings()
    client = _client(api_key)
    if client is None or not texts:
        return None
    try:
        resp = client.models.embed_content(
            model=settings.gemini_embedding_model,
            contents=texts,
        )
        return [list(e.values) for e in resp.embeddings]
    except Exception as exc:
        log.warning("Gemini embedding failed, falling back to BM25 only: %s", exc)
        return None
