"""File-level safety rules: path validation, binary/sensitive/vendored filters, language detection.

RepoWatch never executes repository code. Files are only fetched as text,
size-limited, and referenced by validated relative paths.
"""
import posixpath
import re
from pathlib import PurePosixPath

LANGUAGE_BY_EXT: dict[str, str] = {
    ".py": "Python", ".js": "JavaScript", ".jsx": "JavaScript", ".mjs": "JavaScript", ".cjs": "JavaScript",
    ".ts": "TypeScript", ".tsx": "TypeScript", ".java": "Java", ".go": "Go", ".rb": "Ruby",
    ".php": "PHP", ".cs": "C#", ".c": "C", ".h": "C", ".cpp": "C++", ".cc": "C++", ".hpp": "C++",
    ".rs": "Rust", ".kt": "Kotlin", ".swift": "Swift", ".scala": "Scala", ".sh": "Shell",
    ".sql": "SQL", ".vue": "Vue", ".svelte": "Svelte", ".dart": "Dart",
}
# Analyzable but not "source" languages (configs that often leak secrets / misconfig)
CONFIG_LANGS: dict[str, str] = {
    ".yml": "YAML", ".yaml": "YAML", ".json": "JSON", ".toml": "TOML", ".ini": "INI",
    ".tf": "Terraform", ".xml": "XML",
}
SPECIAL_FILES = {"dockerfile": "Dockerfile", "makefile": "Makefile"}

BINARY_EXT = {
    ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".ico", ".webp", ".svg", ".pdf", ".zip", ".gz", ".tar",
    ".tgz", ".7z", ".rar", ".jar", ".war", ".class", ".exe", ".dll", ".so", ".dylib", ".o", ".a",
    ".bin", ".pyc", ".pyo", ".whl", ".mp3", ".mp4", ".mov", ".avi", ".wav", ".woff", ".woff2",
    ".ttf", ".eot", ".otf", ".psd", ".sqlite", ".db", ".parquet", ".pkl", ".npy", ".h5", ".onnx",
    ".pt", ".lock", ".map",
}
# Never fetch these: they are likely to contain real secrets.
SENSITIVE_PATTERNS = [
    re.compile(p, re.I) for p in (
        r"(^|/)\.env(\..*)?$", r"\.pem$", r"\.key$", r"\.p12$", r"\.pfx$", r"\.keystore$", r"\.jks$",
        r"(^|/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$", r"(^|/)\.npmrc$", r"(^|/)\.pypirc$",
        r"(^|/)\.netrc$", r"(^|/)credentials(\.json)?$", r"(^|/)secrets?\.(ya?ml|json|toml)$",
        r"(^|/)\.htpasswd$", r"(^|/)\.aws/", r"(^|/)\.ssh/",
    )
]
VENDORED_DIRS = {
    "node_modules", "vendor", "dist", "build", ".git", "__pycache__", ".venv", "venv", "env",
    ".next", ".nuxt", "coverage", "target", "bin", "obj", ".idea", ".vscode", "site-packages",
    "bower_components", ".tox", ".mypy_cache", ".pytest_cache", "third_party",
}
MINIFIED = re.compile(r"\.min\.(js|css)$|-bundle\.js$|\.bundle\.js$", re.I)


class UnsafePathError(ValueError):
    pass


def normalize_repo_path(path: str) -> str:
    """Return a clean, relative POSIX path or raise UnsafePathError (prevents path traversal)."""
    if not path or len(path) > 1000 or "\x00" in path:
        raise UnsafePathError("Invalid path")
    p = path.replace("\\", "/").strip()
    if p.startswith("/") or re.match(r"^[a-zA-Z]:", p):
        raise UnsafePathError("Absolute paths are not allowed")
    norm = posixpath.normpath(p)
    if norm.startswith("..") or "/../" in f"/{norm}/" or norm in (".", ""):
        raise UnsafePathError("Path traversal is not allowed")
    if any(part in ("..",) for part in PurePosixPath(norm).parts):
        raise UnsafePathError("Path traversal is not allowed")
    return norm


def detect_language(path: str) -> str | None:
    name = PurePosixPath(path).name.lower()
    if name in SPECIAL_FILES:
        return SPECIAL_FILES[name]
    ext = PurePosixPath(path).suffix.lower()
    return LANGUAGE_BY_EXT.get(ext) or CONFIG_LANGS.get(ext)


def is_sensitive(path: str) -> bool:
    return any(p.search(path) for p in SENSITIVE_PATTERNS)


def classify_file(path: str, size: int, max_size: int) -> tuple[bool, str | None]:
    """Decide whether a repository file may be analysed. Returns (analyzable, skip_reason)."""
    if is_sensitive(path):
        return False, "sensitive"
    lower = path.lower()
    parts = lower.split("/")
    if any(part in VENDORED_DIRS for part in parts[:-1]) or MINIFIED.search(lower):
        return False, "vendored"
    ext = PurePosixPath(lower).suffix
    if ext in BINARY_EXT:
        return False, "binary"
    if detect_language(path) is None:
        return False, "unsupported"
    if size > max_size:
        return False, "too_large"
    if ext == ".json" and size > 50_000:  # large JSON is almost always data, not code
        return False, "too_large"
    return True, None


def looks_binary(content: bytes) -> bool:
    return b"\x00" in content[:8000]
