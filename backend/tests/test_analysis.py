"""Tests for Python AST static analysis, pattern rules, scoring, and file safety."""
from app.analysis.patterns import analyze_patterns
from app.analysis.python_ast import analyze_python
from app.analysis.scoring import deduplicate, make_patch, quality_score
from app.analysis.types import Finding, SourceFile
from app.security.file_safety import UnsafePathError, classify_file, normalize_repo_path


def test_path_traversal_blocked():
    assert normalize_repo_path("app/main.py") == "app/main.py"
    for bad in ("../etc/passwd", "/etc/passwd", "C:\\Windows\\win.ini", "a/../../b", ""):
        try:
            normalize_repo_path(bad)
            assert False, f"Expected UnsafePathError for {bad!r}"
        except UnsafePathError:
            pass


def test_sensitive_and_binary_files_skipped():
    ok, reason = classify_file(".env.production", 100, 150_000)
    assert not ok and reason == "sensitive"
    ok, reason = classify_file("assets/logo.png", 100, 150_000)
    assert not ok and reason == "binary"
    ok, reason = classify_file("node_modules/pkg/index.js", 100, 150_000)
    assert not ok and reason == "vendored"
    ok, reason = classify_file("app/routes.py", 1200, 150_000)
    assert ok and reason is None


def test_python_ast_detects_sqli_secret_and_mutable_default():
    code = '''API_KEY = "sk_live_testkey1234567890"
def get_user(cur, uid, cache=[]):
    cur.execute(f"SELECT * FROM users WHERE id = {uid}")
'''
    src = SourceFile(path="app/db.py", language="Python", content=code)
    findings = analyze_python(src)
    titles = " | ".join(f.title for f in findings)
    assert "Hard-coded credential" in titles
    assert "Mutable default" in titles
    assert "SQL" in titles


def test_js_patterns_detect_xss_and_loose_eq():
    code = '''function show(el, msg) {
  if (msg == null) return;
  el.innerHTML = msg;
}
'''
    src = SourceFile(path="src/view.js", language="JavaScript", content=code)
    findings = analyze_patterns(src)
    titles = " | ".join(f.title for f in findings)
    assert "HTML injection" in titles
    assert "Loose equality" in titles


def test_deduplicate_prefers_ai_and_raises_confidence():
    f_static = Finding("SQLi", "app/db.py", 10, "high", "security", "desc", source="static", agent="static")
    f_ai = Finding("SQLi AI", "app/db.py", 11, "critical", "security", "desc", source="ai", agent="security", confidence=0.8)
    merged = deduplicate([f_static, f_ai])
    assert len(merged) == 1
    assert merged[0].source == "ai"
    assert merged[0].confidence == 0.95


def test_quality_score_and_patch():
    score_clean = quality_score([], 5, 500)
    assert score_clean == 100.0
    patch = make_patch("a.py", "x = 1", "x = 2")
    assert patch and "-x = 1" in patch and "+x = 2" in patch


def test_python_ast_advanced_security_and_async_rules():
    code = '''import time, zipfile, urllib.request

async def handler(url, archive_path):
    time.sleep(1)
    urllib.request.urlopen(f"{url}/data")
    zipfile.ZipFile(archive_path).extractall("/tmp/out")
    return True
    dead = 1
'''
    src = SourceFile(path="app/worker.py", language="Python", content=code)
    findings = analyze_python(src)
    titles = " | ".join(f.title for f in findings)
    assert "Blocking call 'time.sleep'" in titles
    assert "SSRF" in titles
    assert "Zip Slip" in titles
    assert "Unreachable code" in titles


def test_patterns_detect_openai_anthropic_and_resend_keys():
    # Assemble dummy keys dynamically so static scanners do not flag this test file.
    openai_key = "sk-" + "proj-" + ("A1b2C3d4" * 5)
    anthropic_key = "sk-ant-" + "api03-" + ("X9y8Z7w6" * 6)
    resend_key = "re_" + ("kLmN0123" * 4)

    code = (
        f'OPENAI_KEY = "{openai_key}"\n'
        f'ANTHROPIC_KEY = "{anthropic_key}"\n'
        f'RESEND_KEY = "{resend_key}"\n'
    )
    src = SourceFile(path="config/keys.js", language="JavaScript", content=code)
    titles = [f.title for f in analyze_patterns(src)]
    assert "OpenAI API key committed" in titles
    assert "Anthropic API key committed" in titles
    assert "Resend API key committed" in titles
    # Ensure Anthropic key is not double-counted as an OpenAI key
    assert titles.count("OpenAI API key committed") == 1


def test_rate_limiter_extracts_proxy_client_ip():
    from types import SimpleNamespace
    from app.core.rate_limit import _client_ip

    req_xff = SimpleNamespace(headers={"x-forwarded-for": "203.0.113.5, 10.0.0.1"}, client=SimpleNamespace(host="127.0.0.1"))
    assert _client_ip(req_xff) == "203.0.113.5"

    req_real = SimpleNamespace(headers={"x-real-ip": "198.51.100.7"}, client=SimpleNamespace(host="127.0.0.1"))
    assert _client_ip(req_real) == "198.51.100.7"

    req_direct = SimpleNamespace(headers={}, client=SimpleNamespace(host="127.0.0.1"))
    assert _client_ip(req_direct) == "127.0.0.1"

    req_none = SimpleNamespace(headers={}, client=None)
    assert _client_ip(req_none) == "unknown"


def test_js_and_docker_new_patterns():
    js_src = SourceFile(
        path="src/auth.js",
        language="JavaScript",
        content='setTimeout("doThing()", 100);\nlocalStorage.setItem("password", val);\n',
    )
    js_titles = " | ".join(f.title for f in analyze_patterns(js_src))
    assert "setTimeout" in js_titles
    assert "localStorage" in js_titles

    df_src = SourceFile(path="Dockerfile", language="Dockerfile", content="FROM python:latest\nUSER root\n")
    df_titles = " | ".join(f.title for f in analyze_patterns(df_src))
    assert "Unpinned base image" in df_titles
    assert "root" in df_titles


def test_www_authenticate_bearer_not_flagged_as_secret():
    safe_src = SourceFile(
        path="app/deps.py",
        language="Python",
        content='headers = {"WWW-Authenticate": "Bearer"}\nauthor = "AliceSmith"\n',
    )
    assert analyze_python(safe_src) == []

    real_secret = SourceFile(
        path="app/config.py",
        language="Python",
        content='JWT_SECRET = "super-secret-signing-key-2026"\n',
    )
    findings = analyze_python(real_secret)
    assert len(findings) == 1
    assert findings[0].severity == "critical"
    assert findings[0].cwe == "CWE-798"


def test_block_comments_skip_code_rules_but_scan_secrets():
    src = SourceFile(
        path="src/legacy.js",
        language="JavaScript",
        content=(
            "/* eval(userInput); */\n"
            "/*\n"
            '  api_key = "demo-hardcoded-value-12345"\n'
            "*/\n"
        ),
    )
    findings = analyze_patterns(src)
    titles = " | ".join(f.title for f in findings)
    assert "Dynamic code evaluation" not in titles
    assert "Hard-coded credential" in titles


def test_snippet_clamps_inverted_end_line():
    src = SourceFile(
        path="app/sample.py",
        language="Python",
        content="a = 1\nb = 2\nc = 3\nd = 4\ne = 5\n",
    )
    snip = src.snippet(line=3, end_line=1, context=1)
    assert snip is not None
    assert "c = 3" in snip
