"""Language-agnostic, regex-based static rules for languages without an AST analyser here
(JavaScript/TypeScript, Java, Go, PHP, Ruby, configs...). Also scans every file for
leaked secrets with high-signal token formats.
"""
import re
from dataclasses import dataclass

from app.analysis.types import Finding, SourceFile


@dataclass(frozen=True)
class Rule:
    id: str
    pattern: re.Pattern
    languages: frozenset[str] | None  # None = all languages
    title: str
    severity: str
    category: str
    description: str
    fix: str
    cwe: str | None = None


JS = frozenset({"JavaScript", "TypeScript", "Vue", "Svelte"})
ALL_CODE = None


def R(id, pattern, langs, title, sev, cat, desc, fix, cwe=None, flags=re.I):
    return Rule(id, re.compile(pattern, flags), langs, title, sev, cat, desc, fix, cwe)


RULES: list[Rule] = [
    # ---- secrets (all files) ----
    R("secret.aws", r"\bAKIA[0-9A-Z]{16}\b", ALL_CODE, "AWS access key committed", "critical", "security",
      "An AWS access key ID is present in the source. Combined with its secret it grants access to the AWS account.",
      "Revoke the key in IAM, remove it from history and load credentials from the environment.", "CWE-798", 0),
    R("secret.privatekey", r"-----BEGIN (RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----", ALL_CODE, "Private key committed",
      "critical", "security", "A private key is embedded in the repository.", "Remove it, rotate the key pair and store it in a secret manager.", "CWE-321", 0),
    R("secret.github", r"\b(ghp|gho|ghs|ghu)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{50,}\b", ALL_CODE,
      "GitHub token committed", "critical", "security", "A GitHub access token is present in the source.",
      "Revoke the token on GitHub and use environment variables.", "CWE-798", 0),
    R("secret.google", r"\bAIza[0-9A-Za-z_\-]{35}\b", ALL_CODE, "Google API key committed", "high", "security",
      "A Google API key is present in the source and can be abused for billing or data access.",
      "Restrict and rotate the key; load it from configuration.", "CWE-798", 0),
    R("secret.slack", r"\bxox[baprs]-[0-9A-Za-z-]{10,}\b", ALL_CODE, "Slack token committed", "critical", "security",
      "A Slack token is present in the source.", "Revoke it and use a secret store.", "CWE-798", 0),
    R("secret.stripe", r"\bsk_live_[0-9a-zA-Z]{20,}\b", ALL_CODE, "Stripe live secret key committed", "critical", "security",
      "A live Stripe secret key allows charges and refunds on the account.", "Roll the key in the Stripe dashboard.", "CWE-798", 0),
    R("secret.anthropic", r"\bsk-ant-api03-[A-Za-z0-9_-]{40,}\b", ALL_CODE, "Anthropic API key committed", "critical", "security",
      "An Anthropic API key is embedded in the source and can be abused for unauthorized billing.",
      "Revoke the key in the Anthropic console and load it from environment variables.", "CWE-798", 0),
    R("secret.openai", r"\bsk-(?!ant-)(?:proj-)?[A-Za-z0-9_-]{32,}\b", ALL_CODE, "OpenAI API key committed", "critical", "security",
      "An OpenAI API key is embedded in the source and can be abused for unauthorized billing.",
      "Revoke the key in your OpenAI dashboard and load it from environment variables.", "CWE-798", 0),
    R("secret.resend", r"\bre_[A-Za-z0-9_]{24,}\b", ALL_CODE, "Resend API key committed", "high", "security",
      "A Resend API key is embedded in the source and could allow unauthorized email sending.",
      "Revoke the key in Resend and move it to environment variables.", "CWE-798", 0),
    R("secret.generic",
      r"""(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret)["']?\s*[:=]\s*["'](?!\s*$)(?!.*(?:\$\{|process\.env|os\.environ|getenv|<|your[_-]|changeme|example|xxxx))[^"'\s]{8,}["']""",
      frozenset({"JavaScript", "TypeScript", "Java", "Go", "PHP", "Ruby", "C#", "Kotlin", "YAML", "JSON", "TOML", "INI", "Shell", "Dockerfile", "Terraform", "Vue", "Svelte"}),
      "Hard-coded credential", "high", "security",
      "A value that looks like a password or API key is written directly in the code or config.",
      "Move it to an environment variable or secret manager and rotate it.", "CWE-798"),

    # ---- JavaScript / TypeScript ----
    R("js.eval", r"(?<![\w.])(eval|new\s+Function)\s*\(", JS, "Dynamic code evaluation", "high", "security",
      "`eval` / `new Function` run strings as code; user-controlled input leads to code injection.",
      "Use JSON.parse for data or an explicit lookup table instead of evaluating strings.", "CWE-95"),
    R("js.innerhtml", r"\.(innerHTML|outerHTML)\s*=(?!=)|insertAdjacentHTML\s*\(|document\.write\s*\(", JS,
      "Unsanitised HTML injection (XSS risk)", "high", "security",
      "Assigning HTML strings to the DOM executes any markup they contain, including attacker-supplied scripts.",
      "Use `textContent`, or sanitise with DOMPurify before inserting HTML.", "CWE-79"),
    R("js.dangerously", r"dangerouslySetInnerHTML", JS, "dangerouslySetInnerHTML used", "medium", "security",
      "React's escape hatch renders raw HTML; unsanitised content causes XSS.",
      "Render text normally or sanitise the HTML with DOMPurify first.", "CWE-79"),
    R("js.childprocess", r"\b(exec|execSync)\s*\(\s*(`[^`]*\$\{|['\"][^'\"]*['\"]\s*\+)", JS,
      "Shell command built from dynamic input", "critical", "security",
      "`child_process.exec` runs through a shell; interpolated values allow command injection.",
      "Use `execFile`/`spawn` with an argument array and validate input.", "CWE-78"),
    R("js.sqlconcat", r"""\b(query|execute|raw)\s*\(\s*(`[^`]*\b(SELECT|INSERT|UPDATE|DELETE)\b[^`]*\$\{|["'][^"']*\b(SELECT|INSERT|UPDATE|DELETE)\b[^"']*["']\s*\+)""",
      JS, "SQL query built with string interpolation", "critical", "security",
      "Interpolating values into SQL lets attackers change the query (SQL injection).",
      "Use parameterised queries / placeholders provided by the driver or ORM.", "CWE-89"),
    R("js.loose", r"[^=!]==[^=]|!=[^=]", JS, "Loose equality comparison", "low", "bug",
      "`==` performs type coercion (`'0' == 0` is true), which causes subtle logic errors.",
      "Use strict equality `===` / `!==`.", None, 0),
    R("js.tls", r"rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['\"]?0", JS,
      "TLS verification disabled", "high", "security", "Disabling certificate checks enables man-in-the-middle attacks.",
      "Remove the override and trust the proper CA.", "CWE-295"),
    R("js.jwtnone", r"algorithms?\s*:\s*\[?\s*['\"]none['\"]", JS, "JWT 'none' algorithm accepted", "critical", "security",
      "Accepting `none` lets anyone forge tokens without a signature.", "Pin the expected algorithm, e.g. ['HS256'].", "CWE-347"),
    R("js.mathrandom", r"Math\.random\(\).*(token|secret|password|key|id)|(token|secret|password|key)\w*\s*=.*Math\.random\(\)",
      JS, "Math.random used for a security value", "medium", "security",
      "Math.random is predictable and unsuitable for tokens.", "Use `crypto.randomUUID()` or `crypto.getRandomValues`.", "CWE-338"),
    R("js.console", r"^\s*console\.log\(", JS, "Leftover console.log", "info", "style",
      "Debug logging left in code can leak data and clutters output.", "Remove it or use a logger with levels.", None),

    # ---- Other languages ----
    R("java.sql", r"(createStatement\(\)|Statement)\b.*execute(Query|Update)?\s*\(\s*\"[^\"]*\"\s*\+", frozenset({"Java", "Kotlin"}),
      "SQL injection via string concatenation", "critical", "security",
      "The SQL statement is concatenated with variables.", "Use PreparedStatement with `?` placeholders.", "CWE-89"),
    R("java.runtime", r"Runtime\.getRuntime\(\)\.exec\(", frozenset({"Java", "Kotlin"}), "Runtime.exec command execution",
      "high", "security", "Executing system commands with external input can lead to command injection.",
      "Use ProcessBuilder with fixed arguments and validate input.", "CWE-78"),
    R("go.sql", r"\.(Query|Exec|QueryRow)\(\s*(fmt\.Sprintf|\"[^\"]*\"\s*\+)", frozenset({"Go"}),
      "SQL built with fmt.Sprintf / concatenation", "critical", "security",
      "Formatting values into SQL enables injection.", "Use `db.Query(\"... WHERE id = $1\", id)` placeholders.", "CWE-89"),
    R("php.exec", r"\b(eval|system|shell_exec|passthru|exec|popen)\s*\(\s*\$", frozenset({"PHP"}),
      "Command/code execution with variable input", "critical", "security",
      "Passing variables to eval/system allows remote code execution.", "Avoid these functions or strictly whitelist input; use escapeshellarg.", "CWE-78"),
    R("php.sql", r"(mysql_query|mysqli_query|->query)\s*\(.*\$_(GET|POST|REQUEST)", frozenset({"PHP"}),
      "SQL injection from request parameters", "critical", "security",
      "Request input flows straight into a SQL query.", "Use PDO prepared statements.", "CWE-89"),
    R("docker.root", r"^\s*USER\s+root\s*$", frozenset({"Dockerfile"}), "Container runs as root", "medium", "security",
      "Running as root inside the container increases impact of a compromise.", "Create and switch to an unprivileged user.", "CWE-250", re.I | re.M),
    R("docker.latest", r"^\s*FROM\s+[^\s:@]+(?::latest)?\s*$", frozenset({"Dockerfile"}), "Unpinned base image tag", "low", "maintainability",
      "Using `:latest` or omitting a tag makes builds non-reproducible and can pull breaking changes.",
      "Pin an explicit version tag or digest, e.g. `python:3.12-slim`.", None, re.I | re.M),
    R("js.settimeout_str", r"\b(setTimeout|setInterval)\s*\(\s*['\"`]", JS, "String passed to setTimeout/setInterval", "high", "security",
      "Passing a string to `setTimeout` or `setInterval` evaluates it like `eval()`.",
      "Pass a function reference instead of a code string.", "CWE-95"),
    R("js.localstorage_secret", r"localStorage\.setItem\s*\(\s*['\"][^'\"]*(password|secret|private_key)[^'\"]*['\"]", JS,
      "Sensitive credential stored in localStorage", "medium", "security",
      "`localStorage` is readable by any script on the page (XSS can exfiltrate it).",
      "Never store passwords or long-lived secrets in `localStorage`; use `HttpOnly` cookies where possible.", "CWE-922"),
    R("go.http_plain", r"\bhttp\.ListenAndServe\s*\(", frozenset({"Go"}), "Plaintext HTTP server (ListenAndServe)", "low", "security",
      "`http.ListenAndServe` serves unencrypted HTTP unless terminated behind TLS.",
      "Use `http.ListenAndServeTLS` or ensure TLS termination at a reverse proxy.", "CWE-319"),
    R("any.todo", r"\b(TODO|FIXME|HACK|XXX)\b", frozenset({"JavaScript", "TypeScript", "Java", "Go", "PHP", "Ruby", "C#", "C", "C++", "Rust", "Kotlin", "Swift"}),
      "Unresolved TODO/FIXME", "info", "maintainability", "Marked unfinished work is still present.",
      "Resolve it or track it in the issue tracker.", None, 0),
]

# Python is covered by the AST analyser, except for token-format secret rules.
SECRET_ONLY = {r.id for r in RULES if r.id.startswith("secret.") and r.id != "secret.generic"}


def analyze_patterns(src: SourceFile, max_per_rule: int = 5) -> list[Finding]:
    findings: list[Finding] = []
    lines = src.lines
    for rule in RULES:
        if src.language == "Python" and rule.id not in SECRET_ONLY:
            continue
        if rule.languages is not None and src.language not in rule.languages:
            continue
        hits = 0
        in_block_comment = False
        for i, line in enumerate(lines, start=1):
            if len(line) > 1000:  # minified / generated line
                continue
            stripped = line.strip()
            is_comment = False
            if in_block_comment:
                is_comment = True
                if "*/" in stripped:
                    in_block_comment = False
            elif stripped.startswith("/*"):
                is_comment = True
                if "*/" not in stripped:
                    in_block_comment = True
            elif stripped.startswith(("//", "#", "*")):
                is_comment = True
            # Skip comment lines for code rules (secrets still count in comments)
            if is_comment and not rule.id.startswith(("secret.", "any.")):
                continue
            if rule.pattern.search(line):
                findings.append(Finding(
                    title=rule.title, file_path=src.path, line_number=i, severity=rule.severity,
                    category=rule.category, description=rule.description, suggested_fix=rule.fix,
                    cwe=rule.cwe, rule_id=rule.id, language=src.language, code_snippet=src.snippet(i, context=1),
                    source="static", agent="static",
                ))
                hits += 1
                if hits >= max_per_rule:
                    break
    return findings
