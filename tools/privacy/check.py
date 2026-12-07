#!/usr/bin/env python3
"""Privacy and secrets gate for git hooks.

pre-commit: scans the staged blobs (not the worktree) and the identity the commit will carry.
pre-push:   scans the tree of every pushed ref and the metadata of every outgoing commit
            (reads lefthook/git pre-push stdin).
range:      CI form of pre-push for BASE..HEAD (whole history when BASE is empty or zeros).

Each scan runs Bearer (SAST + secrets) on a normalized export, then a literal PII guard
for what Bearer does not cover: hard-coded e-mail addresses, home/temp paths, and
author/committer e-mails. Findings print file:line and a category, never the value.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = subprocess.run(["git", "rev-parse", "--show-toplevel"], capture_output=True, text=True, check=True).stdout.strip()
ZERO = "0" * 40

# GitHub noreply users, GitHub's own committer for web merges, and RFC 2606 example domains.
ALLOWED_EMAIL = re.compile(r"(@users\.noreply\.github\.com|^noreply@github\.com|@example\.(com|org|net))$", re.I)
EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
PATHS = [
    ("home-path", re.compile(r"/Users/(?!<|\$|\{)[A-Za-z0-9._-]+|/home/(?!<|\$|\{)[A-Za-z0-9._-]+|[A-Za-z]:\\Users\\[A-Za-z0-9._-]+")),
    ("temp-path", re.compile(r"/private/(tmp|var)/[A-Za-z0-9._-]+/|/var/folders/[A-Za-z0-9_]{2}/")),
]
BINARY = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".pdf", ".zip", ".gz")


def git(*args, stdin=None):
    return subprocess.run(["git", *args], capture_output=True, text=True, check=True, input=stdin, cwd=ROOT).stdout


def normalize(tree):
    """Bearer reads .js but not .mjs or inline <script>; give it both."""
    for dirpath, _, names in os.walk(tree):
        for n in names:
            p = os.path.join(dirpath, n)
            if n.endswith(".mjs"):
                shutil.copy(p, p[:-4] + ".js")
            elif n.endswith(".html"):
                with open(p, errors="replace") as f:
                    js = "\n".join(re.findall(r"<script[^>]*>(.*?)</script>", f.read(), re.S | re.I))
                if js.strip():
                    with open(p + ".inline.js", "w") as f:
                        f.write(js)


def bearer(tree):
    if not shutil.which("bearer"):
        return ["bearer: not installed (brew install bearer/tap/bearer)"]
    normalize(tree)
    report = os.path.join(tempfile.mkdtemp(prefix="bearer-report-"), "report.json")
    # bearer:disable python_lang_os_command_injection
    proc = subprocess.run(
        ["bearer", "scan", tree, "--scanner", "sast,secrets", "--format", "json", "--output", report,
         "--quiet", "--hide-progress-bar"],
        capture_output=True, text=True,
    )
    try:
        with open(report) as f:
            findings = json.load(f)
    except (OSError, ValueError):
        tail = (proc.stderr or proc.stdout).strip().splitlines()[-1:] or ["no output"]
        return [f"bearer: scan failed (exit {proc.returncode}): {tail[0]}"]
    finally:
        shutil.rmtree(os.path.dirname(report), ignore_errors=True)
    return [f"bearer {sev}: {i['id']} at {os.path.relpath(i['full_filename'], tree) if os.path.isabs(i['full_filename']) else i['filename']}:{i['line_number']} (fingerprint {i['fingerprint']})"
            for sev, items in findings.items() for i in items]


def literal_pii(tree):
    problems = []
    for dirpath, _, names in os.walk(tree):
        for n in names:
            if n.endswith(BINARY) or n.endswith(".inline.js") or (n.endswith(".js") and os.path.exists(os.path.join(dirpath, n[:-3] + ".mjs"))):
                continue
            p = os.path.join(dirpath, n)
            rel = os.path.relpath(p, tree)
            with open(p, errors="replace") as f:
                for no, line in enumerate(f, 1):
                    if any(not ALLOWED_EMAIL.search(m.group(0)) for m in EMAIL.finditer(line)):
                        problems.append(f"pii email-address at {rel}:{no}")
                    for cat, rx in PATHS:
                        if rx.search(line):
                            problems.append(f"pii {cat} at {rel}:{no}")
    return problems


def identity_problem(label, ident):
    m = re.search(r"<([^>]*)>", ident)
    email = m.group(1) if m else ""
    if not ALLOWED_EMAIL.search(email):
        domain = email.split("@")[-1] if "@" in email else "?"
        return f"pii {label} e-mail is not a GitHub noreply address (domain {domain}); set a repo-local user.email"
    return None


def scan_tree(export):
    tree = tempfile.mkdtemp(prefix="privacy-scan-")
    try:
        export(tree)
        return literal_pii(tree) + bearer(tree)
    finally:
        shutil.rmtree(tree, ignore_errors=True)


def pre_commit():
    problems = scan_tree(lambda t: git("checkout-index", "--all", f"--prefix={t}/"))
    for label, var in (("author", "GIT_AUTHOR_IDENT"), ("committer", "GIT_COMMITTER_IDENT")):
        p = identity_problem(label, git("var", var))
        if p:
            problems.append(p)
    return problems


def scan_push(head, commits):
    """The tree at head plus the metadata of each outgoing commit."""

    def export(t):
        # bearer:disable python_lang_os_command_injection
        archive = subprocess.run(["git", "archive", head], capture_output=True, check=True, cwd=ROOT).stdout
        # bearer:disable python_lang_os_command_injection
        subprocess.run(["tar", "-x", "-C", t], input=archive, check=True)

    problems = scan_tree(export)
    for sha in commits:
        meta = git("show", "-s", "--format=%an <%ae>%n%cn <%ce>%n%B", sha)
        author, committer, body = meta.split("\n", 2)
        for label, ident in (("author", author), ("committer", committer)):
            p = identity_problem(label, ident)
            if p:
                problems.append(f"commit {sha[:8]}: {p}")
        if any(not ALLOWED_EMAIL.search(m.group(0)) for m in EMAIL.finditer(body)) or any(rx.search(body) for _, rx in PATHS):
            problems.append(f"commit {sha[:8]}: pii in commit message")
    return problems


def pre_push(stdin):
    problems = []
    for line in stdin.splitlines():
        parts = line.split()
        if len(parts) != 4 or parts[1] == ZERO:
            continue
        commits = git("rev-list", parts[1], "--not", "--remotes").split()
        problems += [f"{parts[2]}: {p}" for p in scan_push(parts[1], commits)]
    return problems


def ci_range(base, head):
    """CI: base is the PR base or the previous push tip. Empty, all-zero, or not fetched
    (the old tip after a force-push) scans the whole history instead of skipping."""
    known = False
    if re.fullmatch(r"[0-9a-f]{40}", base or "") and base != ZERO:
        try:
            git("cat-file", "-e", f"{base}^{{commit}}")
            known = True
        except subprocess.CalledProcessError:
            pass
    rev = [f"{base}..{head}"] if known else [head]
    return scan_push(head, git("rev-list", *rev).split())


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else ""
    if mode == "pre-commit":
        problems = pre_commit()
    elif mode == "pre-push":
        problems = pre_push(sys.stdin.read())
    elif mode == "range" and len(sys.argv) in (3, 4):
        problems = ci_range(sys.argv[2] if len(sys.argv) == 4 else "", sys.argv[-1])
    else:
        print("usage: check.py pre-commit | pre-push < refs | range [BASE] HEAD", file=sys.stderr)
        return 2
    for p in problems:
        print(f"privacy-check: {p}", file=sys.stderr)
    if problems:
        print("privacy-check: blocked. Fix the findings; silence a justified Bearer finding with a `bearer:disable <rule>` comment on the line above.", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
