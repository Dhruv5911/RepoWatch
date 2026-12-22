"""Python AST-based static analyser.

Parses (never executes) Python source and reports common bugs, security
issues and maintainability problems with exact line numbers.
"""
import ast
import re

from app.analysis.types import Finding, SourceFile

SECRET_NAME = re.compile(r"(pass(word|wd)?|secret|api[_-]?key|access[_-]?key|token|private[_-]?key|auth[_-]?(token|key|secret|pass))", re.I)
PLACEHOLDER = re.compile(r"^(|x+|\*+|changeme|change[-_]me|your[-_].*|<.*>|\$\{.*\}|example|test|dummy|none|null|bearer|basic|digest|jwt|oauth)$", re.I)
SQL_KEYWORDS = re.compile(r"\b(select|insert|update|delete|drop|create|alter)\b\s", re.I)


def _call_name(node: ast.AST) -> str:
    """Dotted name for a call target, e.g. 'subprocess.run' or 'cursor.execute'."""
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        base = _call_name(node.value)
        return f"{base}.{node.attr}" if base else node.attr
    if isinstance(node, ast.Call):
        return _call_name(node.func)
    return ""


def _kw(call: ast.Call, name: str) -> ast.expr | None:
    for k in call.keywords:
        if k.arg == name:
            return k.value
    return None


def _is_true(node: ast.AST | None) -> bool:
    return isinstance(node, ast.Constant) and node.value is True


def _is_dynamic_string(node: ast.AST) -> bool:
    """f-string, '%' formatting, .format() or '+' concatenation involving non-constants."""
    if isinstance(node, ast.JoinedStr):
        return any(isinstance(v, ast.FormattedValue) for v in node.values)
    if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Mod, ast.Add)):
        return not (isinstance(node.left, ast.Constant) and isinstance(node.right, ast.Constant))
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "format":
        return True
    return False


def _string_text(node: ast.AST) -> str:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.JoinedStr):
        return "".join(v.value for v in node.values if isinstance(v, ast.Constant) and isinstance(v.value, str))
    if isinstance(node, ast.BinOp):
        return _string_text(node.left) + _string_text(node.right)
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
        return _string_text(node.func.value)
    return ""


def _complexity(fn: ast.AST) -> int:
    score = 1
    for n in ast.walk(fn):
        if isinstance(n, (ast.If, ast.For, ast.While, ast.AsyncFor, ast.IfExp, ast.ExceptHandler,
                          ast.With, ast.AsyncWith, ast.Assert, ast.comprehension)):
            score += 1
        elif isinstance(n, ast.BoolOp):
            score += len(n.values) - 1
        elif isinstance(n, ast.Match):
            score += len(n.cases)
    return score


class _Visitor(ast.NodeVisitor):
    def __init__(self, src: SourceFile):
        self.src = src
        self.findings: list[Finding] = []
        self._in_async = False
        self._in_with = False

    def add(self, node: ast.AST, title: str, severity: str, category: str, description: str,
            fix: str | None = None, cwe: str | None = None, rule: str = "", fixed_code: str | None = None):
        line = getattr(node, "lineno", None)
        end = getattr(node, "end_lineno", None)
        self.findings.append(Finding(
            title=title, file_path=self.src.path, line_number=line, end_line=end,
            severity=severity, category=category, description=description, suggested_fix=fix,
            fixed_code=fixed_code, cwe=cwe, rule_id=f"py.{rule}", language="Python",
            code_snippet=self.src.snippet(line, min(end or line or 0, (line or 0) + 6) if line else None, 1),
            source="static", agent="static", confidence=None,
        ))

    # ---- calls ----
    def visit_Call(self, node: ast.Call):
        name = _call_name(node.func)
        short = name.split(".")[-1]

        if name in ("eval", "exec", "builtins.eval", "builtins.exec"):
            self.add(node, f"Use of {short}() enables arbitrary code execution", "high", "security",
                     f"`{short}()` executes any Python expression it receives. If any part of the input can be influenced by a user, an attacker can run code on the server.",
                     "Avoid dynamic evaluation. For literals use `ast.literal_eval`; otherwise map allowed operations explicitly.",
                     "CWE-95", "eval")
        elif name in ("pickle.loads", "pickle.load", "cPickle.loads", "dill.loads", "marshal.loads", "shelve.open"):
            self.add(node, "Deserialisation of untrusted data with pickle", "high", "security",
                     "Unpickling data can execute arbitrary code. Never unpickle data that could come from users, the network or shared storage.",
                     "Use a data-only format such as JSON, or sign and verify the payload before loading.", "CWE-502", "pickle")
        elif name in ("yaml.load", "yaml.load_all") and not _kw(node, "Loader"):
            self.add(node, "yaml.load without a safe Loader", "high", "security",
                     "`yaml.load` without `Loader=SafeLoader` can construct arbitrary Python objects from YAML tags.",
                     "Use `yaml.safe_load(data)`.", "CWE-502", "yaml", fixed_code="yaml.safe_load(data)")
        elif name in ("os.system", "os.popen", "commands.getoutput") or (
            name.startswith("subprocess.") and _is_true(_kw(node, "shell"))
        ):
            sev = "critical" if node.args and _is_dynamic_string(node.args[0]) else "high"
            self.add(node, "Shell command execution (command injection risk)", sev, "security",
                     "Commands run through a shell interpret metacharacters such as `;` and `&&`. If any argument contains user input, attackers can run arbitrary commands.",
                     "Call `subprocess.run([...], shell=False)` with an argument list and validate inputs.",
                     "CWE-78", "shell")
        elif short in ("execute", "executemany", "raw", "executescript") and node.args and _is_dynamic_string(node.args[0]) \
                and SQL_KEYWORDS.search(_string_text(node.args[0]) + " "):
            self.add(node, "SQL query built from dynamic strings (SQL injection)", "critical", "security",
                     "The query is assembled with string formatting or concatenation. Values that contain quotes or SQL fragments change the meaning of the query.",
                     "Use parameterised queries, e.g. `cursor.execute(\"SELECT * FROM users WHERE id = %s\", (user_id,))`, or the ORM's query builder.",
                     "CWE-89", "sql")
        elif short in ("md5", "sha1") and name.startswith("hashlib"):
            self.add(node, f"Weak hash algorithm ({short.upper()})", "medium", "security",
                     f"{short.upper()} is broken for collision resistance and too fast for password hashing.",
                     "Use `hashlib.sha256` for integrity and bcrypt/argon2 for passwords.", "CWE-328", "weakhash")
        elif short in ("get", "post", "put", "delete", "patch", "request") and name.split(".")[0] in ("requests", "httpx") \
                and isinstance(_kw(node, "verify"), ast.Constant) and _kw(node, "verify").value is False:
            self.add(node, "TLS certificate verification disabled", "high", "security",
                     "`verify=False` accepts any certificate, allowing man-in-the-middle attacks.",
                     "Remove `verify=False` or point `verify` at a trusted CA bundle.", "CWE-295", "tls")
        elif name in ("random.random", "random.randint", "random.choice", "random.randrange") and self._in_security_context(node):
            self.add(node, "Non-cryptographic random used for security value", "medium", "security",
                     "The `random` module is predictable. Tokens, passwords or keys generated with it can be guessed.",
                     "Use the `secrets` module, e.g. `secrets.token_urlsafe(32)`.", "CWE-338", "random")
        elif name.endswith("app.run") or name == "run":
            if _is_true(_kw(node, "debug")):
                self.add(node, "Flask debug mode enabled", "high", "security",
                         "The Werkzeug debugger allows arbitrary code execution if it is reachable in production.",
                         "Read debug from configuration and keep it off in production.", "CWE-489", "debug")
        elif name == "tempfile.mktemp":
            self.add(node, "Insecure temporary file (mktemp)", "medium", "security",
                     "`mktemp` has a race condition between name creation and file creation.",
                     "Use `tempfile.NamedTemporaryFile` or `mkstemp`.", "CWE-377", "mktemp")
        elif name == "urllib.request.urlopen" and node.args and _is_dynamic_string(node.args[0]):
            self.add(node, "Dynamic URL passed to urllib.request.urlopen (SSRF risk)", "high", "security",
                     "`urlopen` supports `file://` and internal network URLs. Dynamic input can expose local files or internal services.",
                     "Validate the URL scheme (`https` only) and host allow-list, or use `httpx` with explicit redirects/timeouts.",
                     "CWE-918", "ssrf")
        elif short == "extractall" and any(k in name for k in ("tar", "zip")):
            self.add(node, "Archive extractall() without member path validation (Zip Slip)", "high", "security",
                     "Extracting archives without checking member paths allows `../` entries to overwrite files outside the target directory.",
                     "Validate each member's resolved path stays inside the destination directory before extracting (or pass `filter='data'` on Python 3.12+).",
                     "CWE-22", "zipslip")
        elif name == "jwt.decode" and (
            isinstance(_kw(node, "verify"), ast.Constant) and _kw(node, "verify").value is False
        ):
            self.add(node, "JWT signature verification disabled", "critical", "security",
                     "Disabling JWT verification allows attackers to forge arbitrary tokens.",
                     "Verify signatures with a trusted key and pin `algorithms=[...]`.", "CWE-347", "jwt")
        elif name == "open" and node.args and _is_dynamic_string(node.args[0]):
            self.add(node, "Dynamic file path passed to open() (path traversal risk)", "medium", "security",
                     "Building file paths directly from formatted strings can allow `../` traversal if any segment comes from user input.",
                     "Resolve the path with `Path(base, name).resolve()` and verify `base in target.parents`.",
                     "CWE-22", "pathtraversal")
        elif self._in_async and (
            name == "time.sleep" or (name.split(".")[0] == "requests" and short in ("get", "post", "put", "delete", "patch", "request"))
        ):
            self.add(node, f"Blocking call '{name}' inside async function", "medium", "performance",
                     f"`{name}` blocks the asyncio event loop and stalls all concurrent requests.",
                     "Use `await asyncio.sleep(...)` or `async with httpx.AsyncClient()` instead.",
                     rule="asyncblock")
        elif not self._in_with and name in ("open", "sqlite3.connect"):
            self.add(node, f"Resource '{name}()' opened without a context manager", "low", "bug",
                     f"Calling `{name}()` outside a `with` block risks leaking file descriptors or DB connections on exceptions.",
                     f"Wrap the call in `with {name}(...) as ...:`.", rule="resourceleak")
        self.generic_visit(node)

    def _in_security_context(self, node: ast.AST) -> bool:
        line = self.src.lines[node.lineno - 1] if node.lineno <= len(self.src.lines) else ""
        return bool(re.search(r"token|password|secret|otp|key|salt|nonce", line, re.I))

    # ---- assignments: hardcoded secrets ----
    def _check_secret(self, target: ast.AST, value: ast.AST, node: ast.AST):
        name = target.id if isinstance(target, ast.Name) else target.attr if isinstance(target, ast.Attribute) else \
            (target.value if isinstance(target, ast.Constant) and isinstance(target.value, str) else "")
        if not name or not SECRET_NAME.search(name):
            return
        if isinstance(value, ast.Constant) and isinstance(value.value, str):
            v = value.value.strip()
            if len(v) >= 8 and not PLACEHOLDER.match(v) and " " not in v:
                self.add(node, f"Hard-coded credential in '{name}'", "critical", "security",
                         "A secret is committed to source code. Anyone with repository access (or its history) can use it, and rotating it requires a code change.",
                         "Load it from an environment variable or secret manager, e.g. `os.environ[\"" + name.upper() + "\"]`, and rotate the exposed value.",
                         "CWE-798", "secret", fixed_code=f'{name} = os.environ["{name.upper()}"]')

    def visit_Assign(self, node: ast.Assign):
        for t in node.targets:
            self._check_secret(t, node.value, node)
        self.generic_visit(node)

    def visit_AnnAssign(self, node: ast.AnnAssign):
        if node.value is not None:
            self._check_secret(node.target, node.value, node)
        self.generic_visit(node)

    def visit_Dict(self, node: ast.Dict):
        for k, v in zip(node.keys, node.values):
            if k is not None:
                self._check_secret(k, v, v)
        self.generic_visit(node)

    # ---- bugs ----
    def visit_ExceptHandler(self, node: ast.ExceptHandler):
        if node.type is None:
            self.add(node, "Bare except clause", "medium", "bug",
                     "`except:` also catches `KeyboardInterrupt` and `SystemExit` and hides real errors, which makes failures silent and hard to debug.",
                     "Catch specific exceptions, or at least `except Exception:` and log the error.", rule="bareexcept")
        elif len(node.body) == 1 and isinstance(node.body[0], ast.Pass):
            self.add(node, "Exception silently ignored", "low", "bug",
                     "The exception is swallowed with `pass`, so failures disappear without a trace.",
                     "Log the exception or handle it explicitly.", rule="swallow")
        self.generic_visit(node)

    def visit_Compare(self, node: ast.Compare):
        for op, comp in zip(node.ops, node.comparators):
            if isinstance(op, (ast.Eq, ast.NotEq)) and isinstance(comp, ast.Constant) and comp.value is None:
                self.add(node, "Comparison to None with ==", "low", "bug",
                         "`== None` can be overridden by `__eq__` and gives surprising results for some objects.",
                         "Use `is None` / `is not None`.", rule="eqnone")
            if isinstance(op, (ast.Is, ast.IsNot)) and isinstance(comp, ast.Constant) and isinstance(comp.value, (str, int, float)) \
                    and not isinstance(comp.value, bool):
                self.add(node, "Identity comparison with a literal", "medium", "bug",
                         "`is` compares object identity, not value. It may work by accident for small ints or interned strings and then fail.",
                         "Use `==` for value comparison.", rule="isliteral")
        self.generic_visit(node)

    def visit_Assert(self, node: ast.Assert):
        if isinstance(node.test, ast.Tuple) and node.test.elts:
            self.add(node, "Assert on a tuple is always true", "high", "bug",
                     "`assert (cond, msg)` asserts a non-empty tuple, which is always truthy, so the check never fails.",
                     "Write `assert cond, msg`.", rule="asserttuple")
        self.generic_visit(node)

    def _check_function(self, node):
        for d in node.args.defaults + node.args.kw_defaults:
            if isinstance(d, (ast.List, ast.Dict, ast.Set)) or (isinstance(d, ast.Call) and _call_name(d.func) in ("list", "dict", "set")):
                self.add(d, f"Mutable default argument in '{node.name}'", "medium", "bug",
                         "Default values are created once at definition time, so the same list/dict is shared between calls and state leaks across them.",
                         "Use `None` as the default and create the object inside the function.", rule="mutabledefault")
        cc = _complexity(node)
        length = (node.end_lineno or node.lineno) - node.lineno + 1
        if cc > 12:
            self.add(node, f"High cyclomatic complexity in '{node.name}' ({cc})", "medium" if cc < 20 else "high",
                     "maintainability",
                     f"`{node.name}` has {cc} independent paths. Complex functions are harder to test and more likely to hide bugs.",
                     "Split it into smaller functions with single responsibilities and use early returns.", rule="complexity")
        elif length > 80:
            self.add(node, f"Very long function '{node.name}' ({length} lines)", "low", "maintainability",
                     "Long functions mix concerns and are hard to review and test.",
                     "Extract cohesive blocks into helper functions.", rule="longfunc")

    def _check_unreachable(self, stmts: list[ast.stmt]):
        for idx, stmt in enumerate(stmts[:-1]):
            if isinstance(stmt, (ast.Return, ast.Raise, ast.Break, ast.Continue)):
                nxt = stmts[idx + 1]
                self.add(nxt, "Unreachable code after control-flow statement", "low", "bug",
                         "Statements immediately following `return`, `raise`, `break`, or `continue` in the same block never execute.",
                         "Remove the dead code or fix the control flow.", rule="unreachable")
                break

    def visit_With(self, node: ast.With):
        prev = self._in_with
        self._in_with = True
        for item in node.items:
            self.visit(item)
        self._in_with = prev
        self._check_unreachable(node.body)
        for s in node.body:
            self.visit(s)

    visit_AsyncWith = visit_With

    def visit_If(self, node: ast.If):
        self._check_unreachable(node.body)
        self._check_unreachable(node.orelse)
        self.generic_visit(node)

    def visit_FunctionDef(self, node):
        self._check_function(node)
        self._check_unreachable(node.body)
        prev = self._in_async
        self._in_async = isinstance(node, ast.AsyncFunctionDef)
        self.generic_visit(node)
        self._in_async = prev

    visit_AsyncFunctionDef = visit_FunctionDef


def analyze_python(src: SourceFile) -> list[Finding]:
    try:
        tree = ast.parse(src.content, filename=src.path)
    except SyntaxError as exc:
        return [Finding(
            title="Syntax error — file cannot be parsed", file_path=src.path, line_number=exc.lineno,
            severity="high", category="bug", language="Python",
            description=f"Python could not parse this file: {exc.msg}. Nothing in it can run.",
            code_snippet=src.snippet(exc.lineno), suggested_fix="Fix the syntax error.", rule_id="py.syntax",
        )]
    except (ValueError, RecursionError):
        return []
    v = _Visitor(src)
    v.visit(tree)
    return v.findings
