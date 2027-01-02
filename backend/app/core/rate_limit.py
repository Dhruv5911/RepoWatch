"""In-memory sliding-window rate limiter.

Good enough for a single-process deployment. For multiple workers, swap the
store for Redis — the `RateLimiter` interface stays the same.
"""
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status


class RateLimiter:
    def __init__(self, limit: int, window_seconds: int, scope: str):
        self.limit = limit
        self.window = window_seconds
        self.scope = scope
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        now = time.monotonic()
        with self._lock:
            # Periodically prune expired keys to avoid unbounded memory growth
            if len(self._hits) > 512:
                stale = [k for k, q in self._hits.items() if not q or now - q[-1] > self.window]
                for k in stale:
                    del self._hits[k]
            hits = self._hits[key]
            while hits and now - hits[0] > self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                retry = int(self.window - (now - hits[0])) + 1
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=f"Rate limit exceeded for {self.scope}. Try again in {retry}s.",
                    headers={"Retry-After": str(retry)},
                )
            hits.append(now)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()

    async def __call__(self, request: Request) -> None:
        self.check(_client_ip(request))


def _client_ip(request: Request) -> str:
    """Resolve client IP behind reverse proxies (Vercel/Nginx) with safe fallback."""
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        first = forwarded.split(",", 1)[0].strip()
        if first:
            return first
    real_ip = request.headers.get("x-real-ip", "").strip()
    if real_ip:
        return real_ip
    return request.client.host if request.client else "unknown"


# Shared limiters used as FastAPI dependencies.
auth_limiter = RateLimiter(limit=10, window_seconds=60, scope="authentication")
analysis_limiter = RateLimiter(limit=10, window_seconds=60, scope="analysis creation")
chat_limiter = RateLimiter(limit=30, window_seconds=60, scope="assistant")
github_limiter = RateLimiter(limit=60, window_seconds=60, scope="GitHub requests")

ALL_LIMITERS = [auth_limiter, analysis_limiter, chat_limiter, github_limiter]
